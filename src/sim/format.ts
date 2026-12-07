const PREFIXES: [number, string][] = [
  [1e12, 'T'],
  [1e9, 'G'],
  [1e6, 'M'],
  [1e3, 'k'],
  [1, ''],
  [1e-3, 'm'],
  [1e-6, 'µ'],
  [1e-9, 'n'],
  [1e-12, 'p'],
  [1e-15, 'f'],
];

/** 0.0025, "A" -> "2.5 mA". */
export function formatSI(v: number, unit = '', digits = 3): string {
  if (!Number.isFinite(v)) return '—';
  if (unit === 'dB' || unit === '°') return `${Number(v.toPrecision(digits))} ${unit}`;
  if (v === 0) return `0 ${unit}`.trim();
  const a = Math.abs(v);
  const [scale, p] = PREFIXES.find(([s]) => a >= s * 0.9995) ?? PREFIXES[PREFIXES.length - 1];
  const n = v / scale;
  const s = Number(n.toPrecision(digits)).toString();
  return `${s} ${p}${unit}`.trim();
}

/** "Nice" tick positions (1-2-5 steps) covering [min, max]. */
export function niceTicks(min: number, max: number, target = 6): number[] {
  if (!(max > min)) {
    const d = Math.abs(min) || 1;
    return niceTicks(min - d / 2, max + d / 2, target);
  }
  const raw = (max - min) / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const out: number[] = [];
  for (let t = Math.ceil(min / step) * step; t <= max + step * 1e-9; t += step) out.push(Math.abs(t) < step * 1e-9 ? 0 : t);
  return out;
}

/** Decade ticks for a log axis. */
export function logTicks(min: number, max: number): number[] {
  const out: number[] = [];
  for (let e = Math.floor(Math.log10(min)); e <= Math.ceil(Math.log10(max)); e++) {
    const t = 10 ** e;
    if (t >= min * 0.999 && t <= max * 1.001) out.push(t);
  }
  return out;
}
