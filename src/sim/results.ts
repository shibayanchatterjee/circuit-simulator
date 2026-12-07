import type { ResultType } from 'eecircuit-engine';
import type { AnalysisKind } from '../model/types';
import type { NetlistResult } from './netlist';

export interface Trace {
  /** Stable id, e.g. "v:out" or "i:R1:i". */
  id: string;
  /** Display label, e.g. "V(out)" or "I(R1)". */
  label: string;
  kind: 'voltage' | 'current';
  unit: 'V' | 'A';
  /** Net name for voltages, component id for currents. */
  net?: string;
  compId?: string;
  /** Real values (tran, dc, op), or magnitude for AC. */
  values: number[];
  /** AC only. */
  re?: number[];
  im?: number[];
}

export interface SimResult {
  analysis: AnalysisKind;
  x?: { label: string; unit: string; values: number[] };
  traces: Trace[];
}

const CURRENT_LABEL: Record<string, string> = { i: 'I', id: 'I', ic: 'Ic', ib: 'Ib', ie: 'Ie' };

/** Map ngspice's raw result into traces named the way the schematic names things. */
export function normaliseResult(raw: ResultType, analysis: AnalysisKind, nl: NetlistResult, compName: (id: string) => string): SimResult {
  const out: SimResult = { analysis, traces: [] };
  raw.data.forEach((d, idx) => {
    const name = d.name.toLowerCase();
    const reals =
      raw.dataType === 'complex'
        ? (d.values as { real: number; img: number }[]).map((c) => c.real)
        : (d.values as number[]);
    const imags = raw.dataType === 'complex' ? (d.values as { real: number; img: number }[]).map((c) => c.img) : undefined;

    // Sweep variable: first column for tran / ac / dc.
    if (idx === 0 && analysis !== 'op') {
      const unit = analysis === 'tran' ? 's' : analysis === 'ac' ? 'Hz' : name.startsWith('i') ? 'A' : 'V';
      const label = analysis === 'tran' ? 'Time' : analysis === 'ac' ? 'Frequency' : 'Sweep';
      out.x = { label, unit, values: reals };
      return;
    }

    let m = /^v\((.+)\)$/.exec(name);
    if (m) {
      const net = nl.netNames.get(m[1]);
      if (!net) return; // internal nodes such as v-sweep
      out.traces.push(makeTrace(`v:${net}`, `V(${net})`, 'voltage', reals, imags, { net }));
      return;
    }
    // Device currents: i(@r1[i]), @q1[ic], i(v1)
    m = /^(?:i\()?@([a-z0-9_]+)\[([a-z]+)\]\)?$/.exec(name);
    if (m) {
      const compId = nl.elementToComp.get(m[1]);
      if (!compId) return;
      const lab = CURRENT_LABEL[m[2]] ?? `I${m[2]}`;
      out.traces.push(makeTrace(`i:${compId}:${m[2]}`, `${lab}(${compName(compId)})`, 'current', reals, imags, { compId }));
      return;
    }
    m = /^i\(([a-z0-9_]+)\)$/.exec(name);
    if (m) {
      const compId = nl.elementToComp.get(m[1]);
      if (!compId) return;
      // Skip duplicates such as i(l1) when @l1[i] is also saved.
      if (out.traces.some((t) => t.compId === compId)) return;
      out.traces.push(makeTrace(`i:${compId}:i`, `I(${compName(compId)})`, 'current', reals, imags, { compId }));
    }
  });
  // Drop duplicate currents the other way round too.
  const seen = new Set<string>();
  out.traces = out.traces.filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true)));
  // Voltages first (named nets before N001...), then currents.
  const rank = (t: Trace) => (t.kind === 'voltage' ? (/^N\d+$/.test(t.net ?? '') ? 1 : 0) : 2);
  out.traces.sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label, undefined, { numeric: true }));
  return out;
}

function makeTrace(
  id: string,
  label: string,
  kind: 'voltage' | 'current',
  re: number[],
  im: number[] | undefined,
  extra: Partial<Trace>,
): Trace {
  const values = im ? re.map((r, i) => Math.hypot(r, im[i])) : re;
  return { id, label, kind, unit: kind === 'voltage' ? 'V' : 'A', values, re: im ? re : undefined, im, ...extra };
}

/** Error lines from ngspice that mean the run failed. */
export function fatalErrors(lines: string[]): string[] {
  return lines.filter((l) => /^\s*error\b|simulation interrupted|unknown (subckt|parameter|device)|can't find model|no circuit loaded/i.test(l));
}

/** Warnings worth showing even when the run succeeded. */
export function notableWarnings(lines: string[]): string[] {
  return [...new Set(lines.filter((l) => /singular matrix|timestep too small|gmin stepping failed|source stepping failed/i.test(l)).map((l) => l.trim()))];
}
