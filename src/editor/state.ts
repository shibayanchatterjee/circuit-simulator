import { pinPositions, samePoint, simplifyPolyline } from '../model/geometry';
import { PARTS } from '../model/parts';
import type { Component, PartType, Point, Rotation, Schematic, SimSettings, Wire } from '../model/types';

export type Tool =
  | { kind: 'select' }
  | { kind: 'wire' }
  | { kind: 'probe' }
  | { kind: 'place'; part: PartType; rotation: Rotation };

export interface EditorState {
  schematic: Schematic;
  selection: string[];
  tool: Tool;
  past: Schematic[];
  future: Schematic[];
}

export type Action =
  | { type: 'setTool'; tool: Tool }
  | { type: 'rotateGhost' }
  | { type: 'place'; part: PartType; at: Point; rotation: Rotation }
  | { type: 'addWire'; points: Point[] }
  | { type: 'select'; ids: string[]; additive?: boolean }
  | { type: 'snapshot' }
  | { type: 'dropSnapshot' }
  | { type: 'moveSelection'; dx: number; dy: number }
  | { type: 'rotateSelection' }
  | { type: 'deleteSelection' }
  | { type: 'updateComponent'; id: string; patch: Partial<Pick<Component, 'name' | 'value' | 'rotation'>> }
  | { type: 'load'; schematic: Schematic }
  | { type: 'setSim'; sim: SimSettings }
  | { type: 'paste'; components: Component[]; wires: Wire[]; offset: Point }
  | { type: 'undo' }
  | { type: 'redo' };

const HISTORY_LIMIT = 200;

let idCounter = 0;
export const newId = (p: string) => `${p}-${Date.now().toString(36)}-${(idCounter++).toString(36)}`;

/** Next free reference designator, e.g. R3 when R1 and R2 exist. */
export function nextName(s: Schematic, part: PartType): string {
  const prefix = PARTS[part].prefix;
  if (part === 'netlabel') return 'LABEL';
  if (!prefix) return 'GND';
  let max = 0;
  for (const c of s.components) {
    const m = new RegExp(`^${prefix}(\\d+)$`, 'i').exec(c.name);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}${max + 1}`;
}

function commit(state: EditorState, schematic: Schematic, extra: Partial<EditorState> = {}): EditorState {
  return {
    ...state,
    ...extra,
    schematic,
    past: [...state.past, state.schematic].slice(-HISTORY_LIMIT),
    future: [],
  };
}

/**
 * Move components and wires. Wire ends that were attached to a moved
 * component's pins follow it, and the neighbouring corner is adjusted so the
 * wire stays orthogonal.
 */
function moveItems(s: Schematic, ids: Set<string>, dx: number, dy: number): Schematic {
  const movedPins: Point[] = [];
  const components = s.components.map((c) => {
    if (!ids.has(c.id)) return c;
    movedPins.push(...pinPositions(c));
    return { ...c, x: c.x + dx, y: c.y + dy };
  });

  const wires = s.wires.map((w) => {
    if (ids.has(w.id)) return { ...w, points: w.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) };
    const pts = w.points.map((p) => ({ ...p }));
    let changed = false;
    const drag = (endIdx: number, nextIdx: number) => {
      const end = pts[endIdx];
      if (!movedPins.some((p) => samePoint(p, end))) return;
      const neighbour = pts[nextIdx];
      const wasHorizontal = neighbour.y === end.y;
      const wasVertical = neighbour.x === end.x;
      end.x += dx;
      end.y += dy;
      changed = true;
      if (pts.length > 2 && !(nextIdx === 0 || nextIdx === pts.length - 1)) {
        if (wasHorizontal) neighbour.y = end.y;
        else if (wasVertical) neighbour.x = end.x;
      }
    };
    drag(0, 1);
    drag(pts.length - 1, pts.length - 2);
    if (!changed) return w;
    // Re-orthogonalise any diagonal segments by inserting a corner.
    const fixed: Point[] = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const a = fixed[fixed.length - 1];
      const b = pts[i];
      if (a.x !== b.x && a.y !== b.y) fixed.push({ x: b.x, y: a.y });
      fixed.push(b);
    }
    return { ...w, points: simplifyPolyline(fixed) };
  });

  return { ...s, components, wires: wires.filter((w) => w.points.length >= 2) };
}

export function reducer(state: EditorState, action: Action): EditorState {
  const s = state.schematic;
  switch (action.type) {
    case 'setTool':
      return { ...state, tool: action.tool, selection: action.tool.kind === 'select' ? state.selection : [] };

    case 'rotateGhost':
      if (state.tool.kind !== 'place') return state;
      return { ...state, tool: { ...state.tool, rotation: ((state.tool.rotation + 1) % 4) as Rotation } };

    case 'place': {
      const comp: Component = {
        id: newId('c'),
        type: action.part,
        name: nextName(s, action.part),
        value: PARTS[action.part].defaultValue,
        x: action.at.x,
        y: action.at.y,
        rotation: action.rotation,
      };
      return commit(state, { ...s, components: [...s.components, comp] });
    }

    case 'addWire': {
      const points = simplifyPolyline(action.points);
      if (points.length < 2) return state;
      const wire: Wire = { id: newId('w'), points };
      return commit(state, { ...s, wires: [...s.wires, wire] });
    }

    case 'select': {
      const ids = action.additive
        ? [...new Set([...state.selection.filter((id) => !action.ids.includes(id)), ...action.ids.filter((id) => !state.selection.includes(id))])]
        : action.ids;
      return { ...state, selection: ids };
    }

    case 'snapshot':
      return { ...state, past: [...state.past, s].slice(-HISTORY_LIMIT), future: [] };

    case 'dropSnapshot':
      return { ...state, past: state.past.slice(0, -1) };

    case 'moveSelection': {
      if (!state.selection.length || (action.dx === 0 && action.dy === 0)) return state;
      return { ...state, schematic: moveItems(s, new Set(state.selection), action.dx, action.dy) };
    }

    case 'rotateSelection': {
      const sel = new Set(state.selection);
      if (!s.components.some((c) => sel.has(c.id))) return state;
      return commit(state, {
        ...s,
        components: s.components.map((c) =>
          sel.has(c.id) ? { ...c, rotation: ((c.rotation + 1) % 4) as Rotation } : c,
        ),
      });
    }

    case 'deleteSelection': {
      if (!state.selection.length) return state;
      const sel = new Set(state.selection);
      return commit(
        state,
        { ...s, components: s.components.filter((c) => !sel.has(c.id)), wires: s.wires.filter((w) => !sel.has(w.id)) },
        { selection: [] },
      );
    }

    case 'updateComponent':
      return commit(state, {
        ...s,
        components: s.components.map((c) => (c.id === action.id ? { ...c, ...action.patch } : c)),
      });

    case 'load':
      return commit(state, action.schematic, { selection: [] });

    case 'setSim':
      // Analysis settings are saved with the file but are not part of undo history.
      return { ...state, schematic: { ...s, sim: action.sim } };

    case 'paste': {
      if (!action.components.length && !action.wires.length) return state;
      const idMap = new Map<string, string>();
      let working: Schematic = s;
      const comps: Component[] = [];
      for (const c of action.components) {
        const id = newId('c');
        idMap.set(c.id, id);
        // Keep labels and ground names; renumber everything else.
        const keepName = c.type === 'ground' || c.type === 'netlabel';
        const comp = { ...c, id, x: c.x + action.offset.x, y: c.y + action.offset.y, name: keepName ? c.name : nextName(working, c.type) };
        comps.push(comp);
        working = { ...working, components: [...working.components, comp] };
      }
      const wires = action.wires.map((w) => ({
        id: newId('w'),
        points: w.points.map((p) => ({ x: p.x + action.offset.x, y: p.y + action.offset.y })),
      }));
      return commit(state, { ...working, wires: [...s.wires, ...wires] }, { selection: [...comps.map((c) => c.id), ...wires.map((w) => w.id)] });
    }

    case 'undo': {
      if (!state.past.length) return state;
      const prev = { ...state.past[state.past.length - 1], sim: s.sim };
      return { ...state, schematic: prev, past: state.past.slice(0, -1), future: [s, ...state.future], selection: [] };
    }

    case 'redo': {
      if (!state.future.length) return state;
      const [nextRaw, ...rest] = state.future;
      const next = { ...nextRaw, sim: s.sim };
      return { ...state, schematic: next, past: [...state.past, s], future: rest, selection: [] };
    }
  }
}
