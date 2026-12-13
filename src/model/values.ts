import { parseSpiceNumber } from './numbers';
import { PARTS } from './parts';
import type { PartType } from './types';
import { parseSource, sourceError } from './waveforms';

export { parseSpiceNumber } from './numbers';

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
      // Accepts "5", "DC 5", "AC 1", "DC 0 AC 1 SIN(0 1 1k)" and so on.
      const spec = parseSource(v);
      if (!spec) return `Not a recognised source. ${def.valueHint}`;
      return sourceError(spec);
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
