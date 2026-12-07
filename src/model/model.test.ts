import { describe, expect, it } from 'vitest';
import { computeConnectivity } from './connectivity';
import { rcLowPass } from './examples';
import { pinPositions, rotatePoint, simplifyPolyline } from './geometry';
import { fromJSON, toJSON } from './serialize';
import { parseSpiceNumber, validateValue } from './values';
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

describe('serialize', () => {
  it('round trips', () => {
    expect(fromJSON(toJSON(rcLowPass))).toEqual(rcLowPass);
  });
  it('rejects junk', () => {
    expect(() => fromJSON('nope')).toThrow();
    expect(() => fromJSON('{"version":2}')).toThrow();
  });
});
