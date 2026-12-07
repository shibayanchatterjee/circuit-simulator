import { key, onSegment, pinPositions, type PlacedPin } from './geometry';
import type { Point, Schematic } from './types';

export interface Net {
  /** SPICE node name: "0" for ground, otherwise N001, N002, ... */
  name: string;
  pins: PlacedPin[];
}

export interface Connectivity {
  nets: Net[];
  /** Map from `${compId}:${pin}` to net name. */
  pinNet: Map<string, string>;
  /** Points where three or more connections meet; drawn as dots. */
  junctions: Point[];
  /** Pins that touch nothing. */
  unconnectedPins: PlacedPin[];
  /** Net of each wire that reaches at least one pin. */
  wireNet: Map<string, string>;
}

class UnionFind {
  private parent = new Map<string, string>();
  find(a: string): string {
    if (!this.parent.has(a)) this.parent.set(a, a);
    let r = a;
    while (this.parent.get(r) !== r) r = this.parent.get(r)!;
    let c = a;
    while (this.parent.get(c) !== r) {
      const n = this.parent.get(c)!;
      this.parent.set(c, r);
      c = n;
    }
    return r;
  }
  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

/**
 * Work out which pins are electrically joined. Wires connect at their own
 * points, and any wire point or pin that lands on another wire's segment
 * (a T junction) joins that wire too. Pins that share a location connect.
 */
export function computeConnectivity(s: Schematic): Connectivity {
  const uf = new UnionFind();
  const pins = s.components.flatMap(pinPositions);

  // Every point that can make contact with a segment.
  const contactPoints = new Map<string, Point>();
  for (const p of pins) contactPoints.set(key(p), p);
  for (const w of s.wires) for (const p of w.points) contactPoints.set(key(p), p);

  // Degree counts the number of wire arms plus pins meeting at a point.
  const degree = new Map<string, number>();
  const bump = (k: string, n: number) => degree.set(k, (degree.get(k) ?? 0) + n);

  for (const w of s.wires) {
    for (let i = 0; i < w.points.length - 1; i++) {
      const a = w.points[i];
      const b = w.points[i + 1];
      const ka = key(a);
      uf.union(ka, key(b));
      bump(ka, 1);
      bump(key(b), 1);
      for (const [k, p] of contactPoints) {
        if (k === ka || k === key(b)) continue;
        if (onSegment(p, a, b)) {
          uf.union(k, ka);
          bump(k, 2);
        }
      }
    }
  }

  for (const p of pins) {
    uf.find(key(p));
    bump(key(p), 1);
  }

  // Ground symbols are all node 0, and net labels with the same name are one net,
  // even when no wire joins them. Virtual keys make the union-find do the merge.
  const compById = new Map(s.components.map((c) => [c.id, c]));
  const labelText = new Map<string, string>(); // lower-case -> first spelling
  for (const p of pins) {
    const c = compById.get(p.compId)!;
    if (c.type === 'ground') uf.union(key(p), '#gnd');
    if (c.type === 'netlabel') {
      const name = c.value.trim();
      const lower = name.toLowerCase();
      if (!name) continue;
      if (lower === '0' || lower === 'gnd') {
        uf.union(key(p), '#gnd');
        continue;
      }
      if (!labelText.has(lower)) labelText.set(lower, name);
      uf.union(key(p), `#label:${lower}`);
    }
  }

  // Group pins by root.
  const groups = new Map<string, PlacedPin[]>();
  for (const p of pins) {
    const r = uf.find(key(p));
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r)!.push(p);
  }

  const groundRoot = uf.find('#gnd');
  const merged: Net[] = [];
  const used = new Set<string>();
  let counter = 1;
  const nextAuto = () => {
    let n: string;
    do n = `N${String(counter++).padStart(3, '0')}`;
    while (used.has(n.toLowerCase()));
    return n;
  };
  for (const n of labelText.keys()) used.add(n);
  const rootName = new Map<string, string>();
  for (const [root, group] of groups) {
    let name: string;
    if (root === groundRoot) name = '0';
    else {
      const labelled = [...labelText.keys()].find((l) => uf.find(`#label:${l}`) === root);
      name = labelled ? labelText.get(labelled)! : nextAuto();
    }
    rootName.set(root, name);
    const net = { name, pins: group };
    if (name === '0') merged.unshift(net);
    else merged.push(net);
  }

  const pinNet = new Map<string, string>();
  for (const n of merged) for (const p of n.pins) pinNet.set(`${p.compId}:${p.pin}`, n.name);

  const junctions: Point[] = [];
  for (const [k, d] of degree) {
    if (d >= 3) {
      const [x, y] = k.split(',').map(Number);
      junctions.push({ x, y });
    }
  }

  const unconnectedPins = pins.filter((p) => (degree.get(key(p)) ?? 0) <= 1);

  const wireNet = new Map<string, string>();
  for (const w of s.wires) {
    const n = rootName.get(uf.find(key(w.points[0])));
    if (n) wireNet.set(w.id, n);
  }

  return { nets: merged, pinNet, junctions, unconnectedPins, wireNet };
}
