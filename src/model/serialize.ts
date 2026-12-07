import { PARTS } from './parts';
import { defaultSimSettings, type Component, type Rotation, type Schematic, type SimSettings, type Wire } from './types';

export function toJSON(s: Schematic): string {
  return JSON.stringify(s, null, 2);
}

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/** Parse and validate a saved schematic. Throws with a readable message on bad input. */
export function fromJSON(text: string): Schematic {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('The file is not valid JSON.');
  }
  const d = data as Partial<Schematic>;
  if (!d || d.version !== 1 || !Array.isArray(d.components) || !Array.isArray(d.wires)) {
    throw new Error('This does not look like a schematic file.');
  }
  const components: Component[] = d.components.map((c, i) => {
    if (!c || typeof c.id !== 'string' || !(c.type in PARTS) || !isNum(c.x) || !isNum(c.y)) {
      throw new Error(`Component ${i + 1} is malformed.`);
    }
    const rotation = ([0, 1, 2, 3].includes(c.rotation) ? c.rotation : 0) as Rotation;
    return {
      id: c.id,
      type: c.type,
      name: String(c.name ?? ''),
      value: String(c.value ?? PARTS[c.type].defaultValue),
      x: c.x,
      y: c.y,
      rotation,
    };
  });
  const wires: Wire[] = d.wires.map((w, i) => {
    if (!w || typeof w.id !== 'string' || !Array.isArray(w.points) || w.points.length < 2) {
      throw new Error(`Wire ${i + 1} is malformed.`);
    }
    return {
      id: w.id,
      points: w.points.map((p) => {
        if (!p || !isNum(p.x) || !isNum(p.y)) throw new Error(`Wire ${i + 1} has a bad point.`);
        return { x: p.x, y: p.y };
      }),
    };
  });
  const out: Schematic = { version: 1, components, wires };
  if (d.sim && typeof d.sim === 'object') {
    const def = defaultSimSettings();
    const raw = d.sim as Partial<SimSettings>;
    out.sim = {
      analysis: (['op', 'tran', 'ac', 'dc'] as const).includes(raw.analysis as never) ? raw.analysis! : 'op',
      tran: { ...def.tran, ...raw.tran },
      ac: { ...def.ac, ...raw.ac },
      dc: { ...def.dc, ...raw.dc },
    };
  }
  return out;
}
