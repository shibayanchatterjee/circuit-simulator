import type { Connectivity } from '../model/connectivity';
import { PARTS } from '../model/parts';
import { defaultSimSettings, type Component, type Schematic, type SimSettings } from '../model/types';
import { findModel } from './models';

/** Components that become SPICE elements (ground and labels do not). */
export const isElement = (c: Component) => c.type !== 'ground' && c.type !== 'netlabel';

/** SPICE element name: the reference designator, with the type letter added if missing. */
export function elementName(c: Component): string {
  const prefix = PARTS[c.type].prefix;
  const base = c.name.trim().replace(/[^A-Za-z0-9_]/g, '_') || c.id;
  return base.toUpperCase().startsWith(prefix) ? base : `${prefix}${base}`;
}

/** Make a value safe for ngspice: µ becomes u, Ω and other non-ASCII are dropped. */
export function spiceValue(v: string): string {
  return v.trim().replace(/µ/g, 'u').replace(/[^\x20-\x7e]/g, '');
}

/** Device currents to save, per element, keyed by trace suffix. */
function currentSaves(c: Component, el: string): string[] {
  const n = el.toLowerCase();
  switch (c.type) {
    case 'resistor':
    case 'capacitor':
    case 'inductor':
      return [`@${n}[i]`];
    case 'diode':
      return [`@${n}[id]`];
    case 'npn':
    case 'pnp':
      return [`@${n}[ic]`, `@${n}[ib]`];
    case 'nmos':
    case 'pmos':
      return [`@${n}[id]`];
    default:
      return []; // V sources are saved by "all"; I sources are known.
  }
}

export interface NetlistResult {
  text: string;
  /** element name (lower case) -> component id, for mapping results back. */
  elementToComp: Map<string, string>;
  /** lower-case net name -> display name. */
  netNames: Map<string, string>;
}

export function analysisLine(sim: SimSettings, s: Schematic): string {
  switch (sim.analysis) {
    case 'op':
      return '.op';
    case 'tran':
      return `.tran ${spiceValue(sim.tran.step)} ${spiceValue(sim.tran.stop)} 0 ${spiceValue(sim.tran.step)}`;
    case 'ac':
      return `.ac dec ${spiceValue(sim.ac.pointsPerDecade)} ${spiceValue(sim.ac.start)} ${spiceValue(sim.ac.stop)}`;
    case 'dc': {
      const src = s.components.find((c) => c.id === sim.dc.sourceId);
      const name = src ? elementName(src) : '?';
      return `.dc ${name} ${spiceValue(sim.dc.start)} ${spiceValue(sim.dc.stop)} ${spiceValue(sim.dc.step)}`;
    }
  }
}

/** Source spec, with "AC 1" added to the chosen AC source when it has no AC part. */
function sourceSpec(c: Component, sim: SimSettings): string {
  let v = spiceValue(c.value);
  if (sim.analysis === 'ac' && c.id === sim.ac.sourceId && !/\bac\b/i.test(v)) {
    // A bare number or "DC x" keeps its DC value; a function like SIN(...) gets DC 0.
    v = /^[\d.+-]/.test(v) || /^dc\b/i.test(v) ? `${v} AC 1` : `DC 0 AC 1 ${v}`;
  }
  return v;
}

/**
 * Turn the schematic into an ngspice netlist. Assumes checkCircuit() found no
 * errors; it still produces text for an imperfect circuit so the user can read it.
 */
export function buildNetlist(s: Schematic, conn: Connectivity, title = 'Circuit'): NetlistResult {
  const sim = s.sim ?? defaultSimSettings();
  const lines: string[] = [`* ${title.replace(/\n/g, ' ')}`];
  const elementToComp = new Map<string, string>();
  const netNames = new Map<string, string>();
  for (const n of conn.nets) netNames.set(n.name.toLowerCase(), n.name);

  const node = (c: Component, pin: string) => conn.pinNet.get(`${c.id}:${pin}`) ?? `NC_${elementName(c)}_${pin}`;
  const usedModels = new Set<string>();
  const saves: string[] = [];

  for (const c of s.components) {
    if (!isElement(c)) continue;
    const el = elementName(c);
    elementToComp.set(el.toLowerCase(), c.id);
    const n = (pin: string) => node(c, pin);
    switch (c.type) {
      case 'resistor':
      case 'capacitor':
      case 'inductor':
        lines.push(`${el} ${n('1')} ${n('2')} ${spiceValue(c.value)}`);
        break;
      case 'vsource':
      case 'isource':
        lines.push(`${el} ${n('+')} ${n('-')} ${sourceSpec(c, sim)}`);
        break;
      case 'diode': {
        const m = spiceValue(c.value);
        usedModels.add(m.toUpperCase());
        lines.push(`${el} ${n('A')} ${n('K')} ${m}`);
        break;
      }
      case 'npn':
      case 'pnp': {
        const m = spiceValue(c.value);
        usedModels.add(m.toUpperCase());
        lines.push(`${el} ${n('C')} ${n('B')} ${n('E')} ${m}`);
        break;
      }
      case 'nmos':
      case 'pmos': {
        const [m, ...params] = spiceValue(c.value).split(/\s+/);
        usedModels.add(m.toUpperCase());
        const inst = params.length ? params.join(' ') : (findModel(m)?.instanceDefaults ?? '');
        // Bulk tied to source (3-terminal symbol).
        lines.push(`${el} ${n('D')} ${n('G')} ${n('S')} ${n('S')} ${m}${inst ? ` ${inst}` : ''}`);
        break;
      }
    }
    // Device current vectors break AC analysis in ngspice; AC shows voltages and source currents only.
    if (sim.analysis !== 'ac') saves.push(...currentSaves(c, el));
  }

  const cards = [...usedModels].map((m) => findModel(m)?.card).filter(Boolean) as string[];
  if (cards.length) lines.push('', ...cards);
  lines.push('', `.save all${saves.length ? ' ' + saves.join(' ') : ''}`);
  lines.push(analysisLine(sim, s), '.end', '');
  return { text: lines.join('\n'), elementToComp, netNames };
}
