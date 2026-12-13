import type { Connectivity } from '../model/connectivity';
import { PARTS } from '../model/parts';
import { defaultSimSettings, type Schematic } from '../model/types';
import { parseSpiceNumber, validateValue } from '../model/values';
import { findModel, modelsFor } from './models';
import { elementName, isElement } from './netlist';

export interface Issue {
  severity: 'error' | 'warning';
  message: string;
  /** Components or wires to highlight when the user clicks the issue. */
  ids: string[];
}

/** Find problems that would make the simulation fail or mislead, before running it. */
export function checkCircuit(s: Schematic, conn: Connectivity): Issue[] {
  const issues: Issue[] = [];
  const err = (message: string, ids: string[] = []) => issues.push({ severity: 'error', message, ids });
  const warn = (message: string, ids: string[] = []) => issues.push({ severity: 'warning', message, ids });
  const sim = s.sim ?? defaultSimSettings();
  const elements = s.components.filter(isElement);
  const byId = new Map(s.components.map((c) => [c.id, c]));

  if (!elements.length) {
    err('The circuit is empty. Place some parts first.');
    return issues;
  }
  if (!s.components.some((c) => c.type === 'ground') && !conn.nets.some((n) => n.name === '0')) {
    err('Add a ground symbol. SPICE measures every voltage from ground (node 0).');
  }

  // Unconnected pins, grouped by component.
  const open = new Map<string, string[]>();
  for (const p of conn.unconnectedPins) {
    const c = byId.get(p.compId)!;
    if (c.type === 'netlabel') {
      warn(`Net label "${c.value}" isn't touching a wire or pin.`, [c.id]);
      continue;
    }
    if (!open.has(c.id)) open.set(c.id, []);
    open.get(c.id)!.push(p.pin);
  }
  for (const [id, pins] of open) {
    const c = byId.get(id)!;
    err(`${c.name} pin${pins.length > 1 ? 's' : ''} ${pins.join(', ')} ${pins.length > 1 ? 'are' : 'is'} not connected.`, [id]);
  }

  // Values, models, names.
  const names = new Map<string, string[]>();
  for (const c of elements) {
    const v = validateValue(c.type, c.value);
    if (v) err(`${c.name}: ${v}`, [c.id]);
    const def = PARTS[c.type];
    if (def.valueKind === 'model' && !v) {
      const m = c.value.trim().split(/\s+/)[0];
      const model = findModel(m);
      if (!model) {
        err(`${c.name}: no built-in model "${m}". Try ${modelsFor(c.type).map((x) => x.name).join(', ')}.`, [c.id]);
      } else if (!model.parts.includes(c.type)) {
        err(`${c.name}: "${model.name}" is a model for a different kind of part.`, [c.id]);
      }
    }
    const el = elementName(c).toLowerCase();
    names.set(el, [...(names.get(el) ?? []), c.id]);
  }
  for (const [el, ids] of names) {
    if (ids.length > 1) err(`${ids.length} parts share the name ${el.toUpperCase()}. Names must be unique.`, ids);
  }

  // Shorted sources and nets with a single connection.
  for (const c of elements) {
    if (c.type !== 'vsource' && c.type !== 'inductor') continue;
    const a = conn.pinNet.get(`${c.id}:${PARTS[c.type].pins[0].name}`);
    const b = conn.pinNet.get(`${c.id}:${PARTS[c.type].pins[1].name}`);
    if (a && a === b) {
      if (c.type === 'vsource') err(`${c.name} is shorted: both terminals are on the same net.`, [c.id]);
      else warn(`${c.name} is shorted: both ends are on the same net.`, [c.id]);
    }
  }
  for (const n of conn.nets) {
    const real = n.pins.filter((p) => isElement(byId.get(p.compId)!));
    if (n.name !== '0' && real.length === 1 && !conn.unconnectedPins.some((u) => u.compId === real[0].compId && u.pin === real[0].pin)) {
      const c = byId.get(real[0].compId)!;
      warn(`Net ${n.name} only reaches ${c.name} pin ${real[0].pin}, so nothing else is connected there.`, [c.id]);
    }
  }

  // Islands with no path to ground.
  if (conn.nets.some((n) => n.name === '0')) {
    const adj = new Map<string, Set<string>>();
    for (const c of elements) {
      const nets = PARTS[c.type].pins.map((p) => conn.pinNet.get(`${c.id}:${p.name}`)).filter(Boolean) as string[];
      for (const a of nets) for (const b of nets) {
        if (!adj.has(a)) adj.set(a, new Set());
        adj.get(a)!.add(b);
      }
    }
    const seen = new Set<string>(['0']);
    const stack = ['0'];
    while (stack.length) for (const nb of adj.get(stack.pop()!) ?? []) if (!seen.has(nb)) (seen.add(nb), stack.push(nb));
    // Nets made only of unconnected pins are already reported above.
    const isOpen = (p: { compId: string; pin: string }) => conn.unconnectedPins.some((u) => u.compId === p.compId && u.pin === p.pin);
    const floating = conn.nets.filter((n) => !seen.has(n.name) && !n.pins.every(isOpen));
    if (floating.length) {
      const ids = [...new Set(floating.flatMap((n) => n.pins.map((p) => p.compId)))];
      err(`Part of the circuit has no connection to ground (${floating.map((n) => n.name).join(', ')}).`, ids);
    }
  }

  // Analysis settings.
  const num = (label: string, v: string, positive = true) => {
    const n = parseSpiceNumber(v);
    if (n === null) err(`${label} "${v}" is not a number.`);
    else if (positive && n <= 0) err(`${label} must be greater than zero.`);
    return n;
  };
  if (sim.analysis === 'tran') {
    const stop = num('Stop time', sim.tran.stop);
    const step = num('Time step', sim.tran.step);
    if (stop && step && stop / step > 2_000_000) err('Time step is too small for that stop time (over 2 million points).');
    if (stop && step && step >= stop) err('Time step must be smaller than the stop time.');
  } else if (sim.analysis === 'ac') {
    const src = byId.get(sim.ac.sourceId);
    if (!src || (src.type !== 'vsource' && src.type !== 'isource')) err('Pick the source to drive the AC sweep.');
    const a = num('Start frequency', sim.ac.start);
    const b = num('Stop frequency', sim.ac.stop);
    num('Points per decade', sim.ac.pointsPerDecade);
    if (a && b && a >= b) err('Start frequency must be below the stop frequency.');
  } else if (sim.analysis === 'dc') {
    const src = byId.get(sim.dc.sourceId);
    if (!src || (src.type !== 'vsource' && src.type !== 'isource')) err('Pick the source to sweep.');
    const a = num('Sweep start', sim.dc.start, false);
    const b = num('Sweep stop', sim.dc.stop, false);
    const st = num('Sweep step', sim.dc.step);
    if (a !== null && b !== null && st && Math.abs(b - a) / st > 100_000) err('Sweep step is too small (over 100,000 points).');
  }

  return issues;
}
