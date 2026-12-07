import { parseSpiceNumber, toSpiceNumber } from './numbers';
import type { SimSettings } from './types';

/**
 * Structured form of a SPICE independent source value, so it can be edited
 * as a function generator. Values stay as text (the user's own spelling).
 */
export type Shape = 'dc' | 'sin' | 'pulse' | 'pwl' | 'exp' | 'sffm';

export interface SourceSpec {
  /** DC (operating point) value; '' when not given. */
  dc: string;
  /** AC magnitude and phase; '' when not given. */
  acMag: string;
  acPhase: string;
  shape: Shape;
  /** Positional arguments of the function, aligned with SHAPES[shape].fields. '' = not given. */
  params: string[];
  /** PWL (time, value) pairs. */
  pwl: [string, string][];
}

/** 'level' is volts or amps depending on the source. */
export type FieldUnit = 'level' | 's' | 'Hz' | '1/s' | '°' | '';

export interface FieldDef {
  label: string;
  unit: FieldUnit;
  required?: boolean;
  /** Written in place of an empty field when a later field is set. Without it, such a gap is an error. */
  fill?: string;
}

export interface ShapeDef {
  label: string;
  keyword: string;
  fields: FieldDef[];
  /** Values used when switching to this shape. */
  defaults: string[];
}

export const SHAPES: Record<Exclude<Shape, 'dc' | 'pwl'>, ShapeDef> = {
  sin: {
    label: 'Sine',
    keyword: 'SIN',
    fields: [
      { label: 'Offset', unit: 'level', required: true },
      { label: 'Amplitude', unit: 'level', required: true },
      { label: 'Frequency', unit: 'Hz' },
      { label: 'Delay', unit: 's', fill: '0' },
      { label: 'Damping', unit: '1/s', fill: '0' },
      { label: 'Phase', unit: '°', fill: '0' },
    ],
    defaults: ['0', '1', '1k'],
  },
  pulse: {
    label: 'Pulse',
    keyword: 'PULSE',
    fields: [
      { label: 'Initial', unit: 'level', required: true },
      { label: 'Pulsed', unit: 'level', required: true },
      { label: 'Delay', unit: 's', fill: '0' },
      { label: 'Rise time', unit: 's', fill: '0' },
      { label: 'Fall time', unit: 's', fill: '0' },
      { label: 'Width', unit: 's' },
      { label: 'Period', unit: 's' },
    ],
    defaults: ['0', '5', '0', '1u', '1u', '0.5m', '1m'],
  },
  exp: {
    label: 'Exponential',
    keyword: 'EXP',
    fields: [
      { label: 'Initial', unit: 'level', required: true },
      { label: 'Pulsed', unit: 'level', required: true },
      { label: 'Rise delay', unit: 's', fill: '0' },
      { label: 'Rise tau', unit: 's' },
      { label: 'Fall delay', unit: 's' },
      { label: 'Fall tau', unit: 's' },
    ],
    defaults: ['0', '1', '0', '1m', '5m', '1m'],
  },
  sffm: {
    label: 'FM (SFFM)',
    keyword: 'SFFM',
    fields: [
      { label: 'Offset', unit: 'level', required: true },
      { label: 'Amplitude', unit: 'level', required: true },
      { label: 'Carrier freq', unit: 'Hz' },
      { label: 'Mod index', unit: '', fill: '0' },
      { label: 'Signal freq', unit: 'Hz' },
    ],
    defaults: ['0', '1', '10k', '5', '1k'],
  },
};

export const DEFAULT_PWL: [string, string][] = [
  ['0', '0'],
  ['1m', '1'],
  ['2m', '0'],
];

const FN = /\b(sin|pulse|pwl|exp|sffm)\s*\(([^)]*)\)/i;
const isNum = (t: string | undefined) => t !== undefined && parseSpiceNumber(t) !== null;

/** Parse "5", "DC 5", "AC 1 90", "DC 0 AC 1 SIN(0 1 1k)", in any order. Null when it is not a source value. */
export function parseSource(text: string): SourceSpec | null {
  const spec: SourceSpec = { dc: '', acMag: '', acPhase: '', shape: 'dc', params: [], pwl: [] };
  let rest = text.trim();
  const fn = FN.exec(rest);
  if (fn) {
    rest = rest.slice(0, fn.index) + ' ' + rest.slice(fn.index + fn[0].length);
    const args = fn[2].split(/[\s,]+/).filter(Boolean);
    const shape = fn[1].toLowerCase() as Shape;
    spec.shape = shape;
    if (shape === 'pwl') {
      if (args.length < 2 || args.length % 2) return null;
      for (let i = 0; i < args.length; i += 2) spec.pwl.push([args[i], args[i + 1]]);
    } else {
      const def = SHAPES[shape as keyof typeof SHAPES];
      if (args.length > def.fields.length) return null;
      spec.params = args;
    }
  }
  const toks = rest.split(/\s+/).filter(Boolean);
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i].toLowerCase();
    if (t === 'dc') {
      if (spec.dc || !toks[i + 1]) return null;
      spec.dc = toks[++i];
    } else if (t === 'ac') {
      if (spec.acMag || !toks[i + 1]) return null;
      spec.acMag = toks[++i];
      // A second number after AC is its phase, as in SPICE.
      if (isNum(toks[i + 1])) spec.acPhase = toks[++i];
    } else if (!spec.dc && isNum(toks[i])) {
      spec.dc = toks[i];
    } else {
      return null;
    }
  }
  if (!fn && !spec.dc && !spec.acMag) return null;
  return spec;
}

/** Function arguments with trailing empties dropped and gaps filled. */
function argList(spec: SourceSpec): string[] {
  const def = SHAPES[spec.shape as keyof typeof SHAPES];
  const args = spec.params.map((p) => p.trim());
  while (args.length && !args[args.length - 1]) args.pop();
  return args.map((a, i) => a || def.fields[i].fill || a);
}

/** Canonical SPICE text: "[DC x] [AC m [p]] [FN(args)]"; a DC-only source is a bare number. */
export function formatSource(spec: SourceSpec): string {
  const out: string[] = [];
  const dc = spec.dc.trim();
  const ac = spec.acMag.trim();
  if (spec.shape === 'dc' && !ac) return dc || '0';
  if (dc) out.push(`DC ${dc}`);
  if (ac) out.push(`AC ${ac}${spec.acPhase.trim() ? ` ${spec.acPhase.trim()}` : ''}`);
  if (spec.shape === 'pwl') {
    out.push(`PWL(${spec.pwl.map(([t, v]) => `${t.trim()} ${v.trim()}`).join(' ')})`);
  } else if (spec.shape !== 'dc') {
    out.push(`${SHAPES[spec.shape].keyword}(${argList(spec).join(' ')})`);
  }
  return out.join(' ');
}

/** Error for one field's text, or null. */
export function fieldError(text: string, required = false): string | null {
  const t = text.trim();
  if (!t) return required ? 'required' : null;
  return parseSpiceNumber(t) === null ? 'not a number' : null;
}

/** First problem with a parsed source, naming the field, or null. */
export function sourceError(spec: SourceSpec): string | null {
  const check = (label: string, text: string, required = false) => {
    const e = fieldError(text, required);
    return e ? `${label}: ${e}.` : null;
  };
  const errs: (string | null)[] = [check('DC', spec.dc), check('AC magnitude', spec.acMag), check('AC phase', spec.acPhase)];
  if (spec.shape === 'pwl') {
    let last = -Infinity;
    spec.pwl.forEach(([t, v], i) => {
      errs.push(check(`Point ${i + 1} time`, t, true), check(`Point ${i + 1} value`, v, true));
      const tn = parseSpiceNumber(t);
      if (tn !== null) {
        if (tn < last) errs.push(`Point ${i + 1}: times must not go backwards.`);
        last = tn;
      }
    });
    if (!spec.pwl.length) errs.push('PWL needs at least one point.');
  } else if (spec.shape !== 'dc') {
    const def = SHAPES[spec.shape];
    const args = spec.params.map((p) => p.trim());
    let lastSet = -1;
    args.forEach((a, i) => a && (lastSet = i));
    def.fields.forEach((f, i) => {
      const a = args[i] ?? '';
      errs.push(check(f.label, a, f.required));
      if (!a && i < lastSet && !f.fill && !f.required) errs.push(`${f.label}: needed when later fields are set.`);
    });
  }
  return errs.find(Boolean) ?? null;
}

// ---- Evaluation, for the preview -------------------------------------------------

export interface TimeContext {
  /** Transient step and stop time, used for ngspice's defaults. */
  tstep: number;
  tstop: number;
}

export function timeContext(sim?: SimSettings): TimeContext {
  const tstep = parseSpiceNumber(sim?.tran.step ?? '') ?? 10e-6;
  const tstop = parseSpiceNumber(sim?.tran.stop ?? '') ?? 5e-3;
  return { tstep: tstep > 0 ? tstep : 10e-6, tstop: tstop > 0 ? tstop : 5e-3 };
}

/** Numeric params; undefined where empty or not a number. */
function nums(spec: SourceSpec): (number | undefined)[] {
  return spec.params.map((p) => parseSpiceNumber(p) ?? undefined);
}

/** Same defaults as ngspice for omitted arguments. */
function pulseArgs(spec: SourceSpec, ctx: TimeContext) {
  const [v1 = 0, v2 = 0, td = 0, tr0, tf0, pw0, per0] = nums(spec);
  const tr = tr0 || ctx.tstep;
  const tf = tf0 || ctx.tstep;
  const pw = pw0 ?? ctx.tstop;
  const per = per0 || ctx.tstop;
  return { v1, v2, td, tr, tf, pw, per };
}

/** Source value at time t (transient). Falls back to the DC value for a DC source. */
export function evalWaveform(spec: SourceSpec, t: number, ctx: TimeContext): number {
  const dc = parseSpiceNumber(spec.dc) ?? 0;
  switch (spec.shape) {
    case 'dc':
      return dc;
    case 'sin': {
      const [vo = 0, va = 0, f0, td = 0, theta = 0, phase = 0] = nums(spec);
      const f = f0 || 1 / ctx.tstop;
      const ph = (phase * Math.PI) / 180;
      if (t < td) return vo + va * Math.sin(ph);
      const tt = t - td;
      return vo + va * Math.exp(-tt * theta) * Math.sin(2 * Math.PI * f * tt + ph);
    }
    case 'pulse': {
      const { v1, v2, td, tr, tf, pw, per } = pulseArgs(spec, ctx);
      if (t < td) return v1;
      const tt = (t - td) % per;
      if (tt < tr) return v1 + ((v2 - v1) * tt) / tr;
      if (tt < tr + pw) return v2;
      if (tt < tr + pw + tf) return v2 + ((v1 - v2) * (tt - tr - pw)) / tf;
      return v1;
    }
    case 'exp': {
      const [v1 = 0, v2 = 0, td1 = 0, tau1a, td2a, tau2a] = nums(spec);
      const tau1 = tau1a || ctx.tstep;
      const td2 = td2a ?? td1 + ctx.tstep;
      const tau2 = tau2a || ctx.tstep;
      let v = v1;
      if (t >= td1) v += (v2 - v1) * (1 - Math.exp(-(t - td1) / tau1));
      if (t >= td2) v += (v1 - v2) * (1 - Math.exp(-(t - td2) / tau2));
      return v;
    }
    case 'sffm': {
      const [vo = 0, va = 0, fc0, mdi = 0, fs0] = nums(spec);
      const fc = fc0 || 1 / ctx.tstop;
      const fs = fs0 || 1 / ctx.tstop;
      return vo + va * Math.sin(2 * Math.PI * fc * t + mdi * Math.sin(2 * Math.PI * fs * t));
    }
    case 'pwl': {
      const pts = spec.pwl
        .map(([a, b]) => [parseSpiceNumber(a), parseSpiceNumber(b)] as const)
        .filter((p): p is readonly [number, number] => p[0] !== null && p[1] !== null);
      if (!pts.length) return 0;
      if (t <= pts[0][0]) return pts[0][1];
      for (let i = 1; i < pts.length; i++) {
        const [t0, y0] = pts[i - 1];
        const [t1, y1] = pts[i];
        if (t <= t1) return t1 === t0 ? y1 : y0 + ((y1 - y0) * (t - t0)) / (t1 - t0);
      }
      return pts[pts.length - 1][1];
    }
  }
}

/** Time span to preview: the transient stop time when that analysis is chosen, otherwise a few periods. */
export function previewWindow(spec: SourceSpec, sim?: SimSettings): number {
  const ctx = timeContext(sim);
  if (sim?.analysis === 'tran') return ctx.tstop;
  const n = nums(spec);
  let w: number;
  switch (spec.shape) {
    case 'sin':
      w = (n[3] ?? 0) + 3 / (n[2] || 1 / ctx.tstop);
      break;
    case 'pulse': {
      const { td, tr, tf, pw, per } = pulseArgs(spec, ctx);
      w = td + (n[6] ? 2 * per : 1.5 * (tr + pw + tf));
      break;
    }
    case 'exp': {
      const td2 = n[4] ?? (n[2] ?? 0) + ctx.tstep;
      w = td2 + 5 * (n[5] || ctx.tstep);
      break;
    }
    case 'sffm':
      w = 2 / (n[4] || 1 / ctx.tstop);
      break;
    case 'pwl': {
      const last = parseSpiceNumber(spec.pwl[spec.pwl.length - 1]?.[0] ?? '') ?? 0;
      w = last * 1.1;
      break;
    }
    default:
      w = ctx.tstop;
  }
  return Number.isFinite(w) && w > 0 ? w : ctx.tstop;
}

/** Sampled waveform for plotting, with exact PULSE/PWL corners so edges stay sharp. */
export function sampleWaveform(spec: SourceSpec, sim?: SimSettings, n = 1000): { xs: number[]; ys: number[] } {
  const ctx = timeContext(sim);
  const w = previewWindow(spec, sim);
  const ts: number[] = [];
  for (let i = 0; i <= n; i++) ts.push((w * i) / n);
  if (spec.shape === 'pulse') {
    const { td, tr, tf, pw, per } = pulseArgs(spec, ctx);
    for (let k = 0; k < 2000; k++) {
      const s = td + k * per;
      if (s > w) break;
      ts.push(s, s + tr, s + tr + pw, s + tr + pw + tf);
    }
  } else if (spec.shape === 'pwl') {
    for (const [a] of spec.pwl) {
      const x = parseSpiceNumber(a);
      if (x !== null) ts.push(x);
    }
  }
  const xs = [...new Set(ts.filter((t) => t >= 0 && t <= w))].sort((a, b) => a - b);
  return { xs, ys: xs.map((t) => evalWaveform(spec, t, ctx)) };
}

/** PULSE params for a square wave (50% duty) or triangle, keeping the levels and period of the current spec. */
export function presetPulse(kind: 'square' | 'triangle', spec: SourceSpec): string[] {
  let lo = '0';
  let hi = '1';
  let per = 1e-3;
  const n = nums(spec);
  if (spec.shape === 'pulse') {
    lo = spec.params[0] || lo;
    hi = spec.params[1] || hi;
    per = n[6] || per;
  } else if (spec.shape === 'sin' && n[1] !== undefined) {
    const vo = n[0] ?? 0;
    lo = toSpiceNumber(vo - n[1]);
    hi = toSpiceNumber(vo + n[1]);
    if (n[2]) per = 1 / n[2];
  }
  const half = toSpiceNumber(per / 2);
  const edge = toSpiceNumber(per / 1000);
  return kind === 'square'
    ? [lo, hi, '0', edge, edge, toSpiceNumber(per / 2 - per / 1000), toSpiceNumber(per)]
    : [lo, hi, '0', half, half, '0', toSpiceNumber(per)];
}
