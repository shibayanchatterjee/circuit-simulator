import { describe, expect, it } from 'vitest';
import { computeConnectivity } from './connectivity';
import { rcLowPass } from './examples';
import { pinPositions, rotatePoint, simplifyPolyline } from './geometry';
import { fromJSON, toJSON } from './serialize';
import { parseSpiceNumber, validateValue } from './values';
import { evalWaveform, formatSource, parseSource, presetPulse, sampleWaveform } from './waveforms';
import { EXAMPLES } from './examples';
import type { Schematic } from './types';

describe('geometry', () => {
  it('rotates clockwise in screen space', () => {
    expect(rotatePoint({ x: 2, y: 0 }, 1)).toEqual({ x: 0, y: 2 });
    expect(rotatePoint({ x: 2, y: 0 }, 2)).toEqual({ x: -2, y: 0 });
    expect(rotatePoint({ x: 2, y: 0 }, 3)).toEqual({ x: 0, y: -2 });
  });
  it('places pins with rotation', () => {
    const pins = pinPositions({ id: 'a', type: 'resistor', name: 'R1', value: '1k', x: 5, y: 5, rotation: 1 });
    expect(pins.map((p) => [p.x, p.y])).toEqual([
      [5, 3],
      [5, 7],
    ]);
  });
  it('simplifies polylines', () => {
    expect(
      simplifyPolyline([
        { x: 0, y: 0 },
        { x: 0, y: 0 },
        { x: 2, y: 0 },
        { x: 4, y: 0 },
        { x: 4, y: 3 },
      ]),
    ).toEqual([
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 3 },
    ]);
  });
});

describe('connectivity', () => {
  it('finds the three nets of the RC example', () => {
    const c = computeConnectivity(rcLowPass);
    expect(c.nets.map((n) => n.name).sort()).toEqual(['0', 'N001', 'out']);
    expect(c.pinNet.get('c-v1:-')).toBe('0');
    expect(c.pinNet.get('c-c1:2')).toBe('0');
    expect(c.pinNet.get('c-v1:+')).toBe(c.pinNet.get('c-r1:1'));
    expect(c.pinNet.get('c-r1:2')).toBe(c.pinNet.get('c-c1:1'));
    expect(c.unconnectedPins).toHaveLength(0);
  });

  it('connects a pin landing in the middle of a wire (T junction)', () => {
    const s: Schematic = {
      version: 1,
      components: [
        { id: 'r1', type: 'resistor', name: 'R1', value: '1k', x: 2, y: 0, rotation: 0 },
        { id: 'r2', type: 'resistor', name: 'R2', value: '1k', x: 5, y: 2, rotation: 1 },
      ],
      // R1 pin 2 at (4,0); wire runs (4,0)->(8,0); R2 pin 1 at (5,0) sits on it.
      wires: [{ id: 'w', points: [{ x: 4, y: 0 }, { x: 8, y: 0 }] }],
    };
    const c = computeConnectivity(s);
    expect(c.pinNet.get('r1:2')).toBe(c.pinNet.get('r2:1'));
    expect(c.junctions).toContainEqual({ x: 5, y: 0 });
  });

  it('reports pins that touch nothing', () => {
    const s: Schematic = {
      version: 1,
      components: [{ id: 'r1', type: 'resistor', name: 'R1', value: '1k', x: 0, y: 0, rotation: 0 }],
      wires: [],
    };
    expect(computeConnectivity(s).unconnectedPins).toHaveLength(2);
  });

  it('does not connect wires that merely cross', () => {
    const s: Schematic = {
      version: 1,
      components: [],
      wires: [
        { id: 'a', points: [{ x: 0, y: 2 }, { x: 4, y: 2 }] },
        { id: 'b', points: [{ x: 2, y: 0 }, { x: 2, y: 4 }] },
      ],
    };
    expect(computeConnectivity(s).junctions).toHaveLength(0);
  });
});

describe('values', () => {
  it('parses SPICE numbers', () => {
    expect(parseSpiceNumber('4.7k')).toBeCloseTo(4700);
    expect(parseSpiceNumber('100n')).toBeCloseTo(1e-7);
    expect(parseSpiceNumber('1meg')).toBeCloseTo(1e6);
    expect(parseSpiceNumber('1M')).toBeCloseTo(1e-3);
    expect(parseSpiceNumber('2.2uF')).toBeCloseTo(2.2e-6);
    expect(parseSpiceNumber('1e3')).toBe(1000);
    expect(parseSpiceNumber('abc')).toBeNull();
  });
  it('validates by part kind', () => {
    expect(validateValue('resistor', '10k')).toBeNull();
    expect(validateValue('resistor', 'ten')).not.toBeNull();
    expect(validateValue('resistor', '0')).not.toBeNull();
    expect(validateValue('vsource', 'SIN(0 1 1k)')).toBeNull();
    expect(validateValue('vsource', 'DC 5')).toBeNull();
    expect(validateValue('vsource', 'AC 1')).toBeNull();
    expect(validateValue('vsource', 'banana')).not.toBeNull();
    expect(validateValue('npn', '2N3904')).toBeNull();
    expect(validateValue('npn', 'bad name!')).not.toBeNull();
  });
});

describe('waveforms', () => {
  const ctx = { tstep: 1e-6, tstop: 1e-3 };
  const spec = (t: string) => {
    const s = parseSource(t);
    if (!s) throw new Error(`did not parse: ${t}`);
    return s;
  };

  it('round trips every example source unchanged', () => {
    const values = EXAMPLES.flatMap((e) => e.schematic.components)
      .filter((c) => c.type === 'vsource' || c.type === 'isource')
      .map((c) => c.value);
    expect(values.length).toBeGreaterThan(3);
    for (const v of values) expect(formatSource(spec(v))).toBe(v);
  });

  it('round trips each shape', () => {
    for (const v of [
      'SIN(0 1 1k 1m 10 90)',
      'PULSE(0 5 0 1u 1u 5m 10m)',
      'EXP(0 1 0 1m 5m 1m)',
      'SFFM(0 1 10k 5 1k)',
      'PWL(0 0 1m 1 2m 0)',
      'DC 1 AC 1 90 SIN(1 2 50)',
      'AC 1',
    ])
      expect(formatSource(spec(v))).toBe(v);
  });

  it('parses parts in any order and writes canonical order', () => {
    expect(formatSource(spec('SIN(0 1 1k) AC 1'))).toBe('AC 1 SIN(0 1 1k)');
    expect(formatSource(spec('sin(0, 1, 1k) dc 2'))).toBe('DC 2 SIN(0 1 1k)');
    expect(formatSource(spec('DC 5'))).toBe('5');
  });

  it('drops trailing empty fields and fills gaps', () => {
    const s = spec('SIN(0 1 1k)');
    s.params = ['0', '1', '1k', '', '', ''];
    expect(formatSource(s)).toBe('SIN(0 1 1k)');
    s.params = ['0', '1', '1k', '', '', '45'];
    expect(formatSource(s)).toBe('SIN(0 1 1k 0 0 45)');
  });

  it('rejects things that are not sources', () => {
    expect(parseSource('banana')).toBeNull();
    expect(parseSource('SIN(1 2 3 4 5 6 7)')).toBeNull();
    expect(parseSource('PWL(0 1 2)')).toBeNull();
    expect(parseSource('')).toBeNull();
  });

  it('evaluates sine', () => {
    const s = spec('SIN(1 2 1k)');
    expect(evalWaveform(s, 0, ctx)).toBeCloseTo(1);
    expect(evalWaveform(s, 0.25e-3, ctx)).toBeCloseTo(3);
    expect(evalWaveform(s, 0.75e-3, ctx)).toBeCloseTo(-1);
    expect(evalWaveform(spec('SIN(0 1 1k 1m)'), 0.5e-3, ctx)).toBeCloseTo(0);
  });

  it('evaluates pulse', () => {
    const s = spec('PULSE(0 5 1m 1u 1u 2m 5m)');
    expect(evalWaveform(s, 0.5e-3, ctx)).toBe(0);
    expect(evalWaveform(s, 1e-3 + 0.5e-6, ctx)).toBeCloseTo(2.5);
    expect(evalWaveform(s, 2e-3, ctx)).toBe(5);
    expect(evalWaveform(s, 4e-3, ctx)).toBe(0);
    expect(evalWaveform(s, 7e-3, ctx)).toBe(5); // second period
  });

  it('evaluates PWL and EXP', () => {
    const p = spec('PWL(0 0 1m 1 2m 0)');
    expect(evalWaveform(p, 0.5e-3, ctx)).toBeCloseTo(0.5);
    expect(evalWaveform(p, 1.5e-3, ctx)).toBeCloseTo(0.5);
    expect(evalWaveform(p, 5e-3, ctx)).toBe(0);
    const e = spec('EXP(0 1 0 1m 10m 1m)');
    expect(evalWaveform(e, 1e-3, ctx)).toBeCloseTo(1 - Math.exp(-1));
  });

  it('samples with sharp pulse corners', () => {
    const { xs, ys } = sampleWaveform(spec('PULSE(0 5 0 1u 1u 0.5m 1m)'));
    expect(xs).toContain(1e-6);
    expect(xs.every((x, i) => i === 0 || x > xs[i - 1])).toBe(true);
    expect(Math.max(...ys)).toBe(5);
  });

  it('builds square and triangle presets from a sine', () => {
    const sq = presetPulse('square', spec('SIN(0 1 1k)'));
    expect(sq.slice(0, 2)).toEqual(['-1', '1']);
    expect(parseSpiceNumber(sq[6])).toBeCloseTo(1e-3);
    const tri = presetPulse('triangle', spec('SIN(0 1 1k)'));
    expect(parseSpiceNumber(tri[3])).toBeCloseTo(0.5e-3);
  });

  it('validates fields by name', () => {
    expect(validateValue('vsource', 'DC 0 AC 1 SIN(0 1 1k)')).toBeNull();
    expect(validateValue('vsource', 'SIN(0 x 1k)')).toMatch(/Amplitude/);
    expect(validateValue('vsource', 'SIN(0)')).toMatch(/Amplitude: required/);
    expect(validateValue('vsource', 'PWL(0 0 2m 1 1m 0)')).toMatch(/backwards/);
  });
});

describe('serialize', () => {
  it('round trips', () => {
    expect(fromJSON(toJSON(rcLowPass))).toEqual(rcLowPass);
  });
  it('rejects junk', () => {
    expect(() => fromJSON('nope')).toThrow();
    expect(() => fromJSON('{"version":2}')).toThrow();
  });
});
