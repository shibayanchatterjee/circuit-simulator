const SUFFIX: Record<string, number> = {
  f: 1e-15,
  p: 1e-12,
  n: 1e-9,
  u: 1e-6,
  'µ': 1e-6,
  m: 1e-3,
  k: 1e3,
  meg: 1e6,
  g: 1e9,
  t: 1e12,
};

/**
 * Parse a SPICE style number: "4.7k", "100n", "1meg", "2.2uF", "10kΩ".
 * Like SPICE, "m" and "M" both mean milli; use "meg" for mega.
 * Returns null when the text is not a number.
 */
export function parseSpiceNumber(text: string): number | null {
  const m = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(meg|[fpnuµmkgt])?([a-zΩ]*)\s*$/i.exec(text);
  if (!m) return null;
  const base = Number(m[1]);
  if (!Number.isFinite(base)) return null;
  const suffix = m[2]?.toLowerCase();
  return suffix ? base * SUFFIX[suffix] : base;
}

const OUT: [number, string][] = [
  [1e9, 'g'],
  [1e6, 'meg'],
  [1e3, 'k'],
  [1, ''],
  [1e-3, 'm'],
  [1e-6, 'u'],
  [1e-9, 'n'],
  [1e-12, 'p'],
  [1e-15, 'f'],
];

/** 0.0005 -> "500u", 2000 -> "2k". Text that parseSpiceNumber reads back. */
export function toSpiceNumber(v: number): string {
  if (!Number.isFinite(v) || v === 0) return '0';
  const a = Math.abs(v);
  const [scale, suffix] = OUT.find(([s]) => a >= s * 0.9995) ?? OUT[OUT.length - 1];
  return `${Number((v / scale).toPrecision(4))}${suffix}`;
}
