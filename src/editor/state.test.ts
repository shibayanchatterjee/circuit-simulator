import { describe, expect, it } from 'vitest';
import { rcLowPass } from '../model/examples';
import { computeConnectivity } from '../model/connectivity';
import { reducer, type EditorState } from './state';

const initial = (): EditorState => ({
  schematic: rcLowPass,
  selection: [],
  tool: { kind: 'select' },
  past: [],
  future: [],
});

describe('editor reducer', () => {
  it('names new parts with the next free number', () => {
    const s = reducer(initial(), { type: 'place', part: 'resistor', at: { x: 30, y: 30 }, rotation: 0 });
    expect(s.schematic.components.at(-1)!.name).toBe('R2');
  });

  it('undoes and redoes', () => {
    const n = rcLowPass.components.length;
    let s = reducer(initial(), { type: 'place', part: 'capacitor', at: { x: 30, y: 30 }, rotation: 0 });
    expect(s.schematic.components).toHaveLength(n + 1);
    s = reducer(s, { type: 'undo' });
    expect(s.schematic.components).toHaveLength(n);
    s = reducer(s, { type: 'redo' });
    expect(s.schematic.components).toHaveLength(n + 1);
  });

  it('keeps wires attached when a part moves', () => {
    let s = reducer(initial(), { type: 'select', ids: ['c-r1'] });
    s = reducer(s, { type: 'snapshot' });
    s = reducer(s, { type: 'moveSelection', dx: 0, dy: -3 });
    const c = computeConnectivity(s.schematic);
    expect(c.unconnectedPins).toHaveLength(0);
    expect(c.pinNet.get('c-v1:+')).toBe(c.pinNet.get('c-r1:1'));
    expect(c.pinNet.get('c-r1:2')).toBe(c.pinNet.get('c-c1:1'));
    for (const w of s.schematic.wires) {
      for (let i = 1; i < w.points.length; i++) {
        const a = w.points[i - 1];
        const b = w.points[i];
        expect(a.x === b.x || a.y === b.y).toBe(true);
      }
    }
  });

  it('deletes the selection', () => {
    let s = reducer(initial(), { type: 'select', ids: ['c-r1', 'w-1'] });
    s = reducer(s, { type: 'deleteSelection' });
    expect(s.schematic.components.find((c) => c.id === 'c-r1')).toBeUndefined();
    expect(s.schematic.wires.find((w) => w.id === 'w-1')).toBeUndefined();
    expect(s.selection).toEqual([]);
  });
});
