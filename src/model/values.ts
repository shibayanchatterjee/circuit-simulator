import { PARTS } from './parts';
import type { PartType } from './types';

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

const SOURCE_FN = /^(sin|pulse|pwl|exp|sffm)\s*\(.*\)\s*$/i;

/** Returns an error message, or null when the value is acceptable. */
export function validateValue(type: PartType, value: string): string | null {
  const def = PARTS[type];
  const v = value.trim();
  switch (def.valueKind) {
    case 'none':
      return null;
    case 'number': {
      const n = parseSpiceNumber(v);
      if (n === null) return `Not a number. ${def.valueHint}`;
      if (n <= 0) return 'Must be greater than zero.';
      return null;
    }
    case 'source': {
      if (!v) return 'Enter a value.';
      // Allow combinations like "DC 5 AC 1" or "SIN(0 1 1k)".
      const parts = v.replace(/^dc\s+/i, '');
      if (parseSpiceNumber(parts) !== null) return null;
      if (SOURCE_FN.test(parts)) return null;
      if (/^(dc\s+\S+\s+)?ac\s+\S+(\s+\S+)?$/i.test(v)) return null;
      return `Not a recognised source. ${def.valueHint}`;
    }
    case 'model':
      if (!/^[A-Za-z0-9_.-]+(\s+[A-Za-z]+\s*=\s*\S+)*$/.test(v))
        return 'Use a model name, optionally followed by parameters like W=10u L=1u.';
      return null;
    case 'netname':
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(v)) return 'Start with a letter; use letters, digits and _ only.';
      return null;
  }
}
