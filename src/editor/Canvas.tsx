import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Connectivity } from '../model/connectivity';
import { componentBounds, key, onSegment, pinPositions, rotatePoint, routeL } from '../model/geometry';
import { PARTS } from '../model/parts';
import type { Component, Point, Schematic } from '../model/types';
import { SymbolShape } from './Symbol';
import type { Action, Tool } from './state';

const GRID_PX = 20;

export interface View {
  x: number;
  y: number;
  zoom: number;
}

interface Props {
  schematic: Schematic;
  selection: string[];
  tool: Tool;
  conn: Connectivity;
  dispatch: (a: Action) => void;
  view: View;
  setView: (v: View | ((v: View) => View)) => void;
  onCursor: (p: Point | null) => void;
  /** Parts and wires to outline in red (from a clicked issue). */
  highlight: Set<string>;
  /** Operating-point voltages drawn on the schematic. */
  opLabels: { x: number; y: number; text: string }[];
  /** Probe tool clicked a net or a part. */
  onProbe: (target: { net?: string; compId?: string }) => void;
}

type Drag =
  | { kind: 'move'; start: Point; applied: Point; moved: boolean }
  | { kind: 'box'; start: Point; current: Point; additive: boolean }
  | { kind: 'pan'; startClient: Point; startView: View };

/** Put labels above/below wide parts and to the right of tall ones, whatever the rotation. */
function labelLayout(c: Component) {
  const b = componentBounds(c);
  const wide = b.x2 - b.x1 >= b.y2 - b.y1;
  const cx = (b.x1 + b.x2) / 2;
  const cy = (b.y1 + b.y2) / 2;
  return wide
    ? { anchor: 'middle' as const, name: { x: cx, y: b.y1 - 0.55 }, value: { x: cx, y: b.y2 + 0.65 } }
    : { anchor: 'start' as const, name: { x: b.x2 + 0.4, y: cy - 0.45 }, value: { x: b.x2 + 0.4, y: cy + 0.55 } };
}

function ComponentView({
  c,
  selected,
  highlighted,
  netOf,
}: {
  c: Component;
  selected: boolean;
  highlighted: boolean;
  netOf: (pin: string) => string | undefined;
}) {
  const def = PARTS[c.type];
  const labelPos = rotatePoint({ x: 1.6, y: 0 }, c.rotation);
  const lab = labelLayout(c);
  const b = def.bbox;
  return (
    <g className={`component${selected ? ' selected' : ''}${highlighted ? ' highlighted' : ''} type-${c.type}`} data-id={c.id}>
      <g transform={`translate(${c.x} ${c.y}) rotate(${c.rotation * 90})`}>
        <rect className="hit" x={b.x1 - 0.2} y={b.y1 - 0.2} width={b.x2 - b.x1 + 0.4} height={b.y2 - b.y1 + 0.4} data-id={c.id} />
        <g className="symbol">
          <SymbolShape type={c.type} />
        </g>
      </g>
      {c.type === 'netlabel' && (
        <text className="label netlabel-text" x={c.x + labelPos.x} y={c.y + labelPos.y} textAnchor="middle" dominantBaseline="central">
          {c.value}
        </text>
      )}
      {c.type !== 'ground' && c.type !== 'netlabel' && (
        <>
          <text className="label name" x={lab.name.x} y={lab.name.y} textAnchor={lab.anchor} dominantBaseline="middle">
            {c.name}
          </text>
          <text className="label value" x={lab.value.x} y={lab.value.y} textAnchor={lab.anchor} dominantBaseline="middle">
            {c.value}
          </text>
        </>
      )}
      {pinPositions(c).map((p) => (
        <circle key={p.pin} className="pin" cx={p.x} cy={p.y} r={0.12}>
          <title>{`${c.name} pin ${p.pin}${netOf(p.pin) ? ` (net ${netOf(p.pin)})` : ''}`}</title>
        </circle>
      ))}
    </g>
  );
}

export function Canvas({ schematic, selection, tool, conn, dispatch, view, setView, onCursor, highlight, opLabels, onProbe }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [cursor, setCursor] = useState<Point | null>(null);
  const [drag, setDragState] = useState<Drag | null>(null);
  // Pointer events can arrive faster than React re-renders, so handlers read the ref.
  const dragRef = useRef<Drag | null>(null);
  const setDrag = (d: Drag | null) => {
    dragRef.current = d;
    setDragState(d);
  };
  const [wirePts, setWirePts] = useState<Point[]>([]);
  const [verticalFirst, setVerticalFirst] = useState(false);
  const scale = GRID_PX * view.zoom;
  const selected = useMemo(() => new Set(selection), [selection]);

  // Leave wire mode cleanly.
  useEffect(() => {
    if (tool.kind !== 'wire') setWirePts([]);
  }, [tool.kind]);

  const toWorld = useCallback(
    (clientX: number, clientY: number): Point => {
      const r = svgRef.current!.getBoundingClientRect();
      return { x: (clientX - r.left - view.x) / scale, y: (clientY - r.top - view.y) / scale };
    },
    [view, scale],
  );
  const snap = (p: Point): Point => ({ x: Math.round(p.x), y: Math.round(p.y) });

  const finishWire = useCallback(
    (pts: Point[]) => {
      if (pts.length >= 2) dispatch({ type: 'addWire', points: pts });
      setWirePts([]);
    },
    [dispatch],
  );

  /** Does this grid point touch an existing pin or wire? Then a wire can end there. */
  const isConnectable = useCallback(
    (p: Point) => {
      const k = key(p);
      if (schematic.components.some((c) => pinPositions(c).some((q) => key(q) === k))) return true;
      return schematic.wires.some((w) => w.points.some((q, i) => i > 0 && onSegment(p, w.points[i - 1], q)));
    },
    [schematic],
  );

  // Keyboard handling for canvas-specific keys.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      if (e.key === 'Escape') {
        if (tool.kind === 'wire' && wirePts.length) {
          finishWire(wirePts);
        } else {
          dispatch({ type: 'setTool', tool: { kind: 'select' } });
          dispatch({ type: 'select', ids: [] });
        }
      } else if (e.key === '/' && tool.kind === 'wire') {
        setVerticalFirst((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tool, wirePts, finishWire, dispatch]);

  const onWheel = (e: React.WheelEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    const mx = e.clientX - r.left;
    const my = e.clientY - r.top;
    setView((v) => {
      const zoom = Math.min(5, Math.max(0.2, v.zoom * Math.exp(-e.deltaY * 0.0015)));
      const k = zoom / v.zoom;
      return { zoom, x: mx - (mx - v.x) * k, y: my - (my - v.y) * k };
    });
  };

  const hitId = (e: React.PointerEvent): string | null => {
    const el = (e.target as Element).closest('[data-id]');
    return el ? el.getAttribute('data-id') : null;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    svgRef.current!.setPointerCapture(e.pointerId);
    const world = toWorld(e.clientX, e.clientY);
    const p = snap(world);

    if (e.button === 1 || e.button === 2) {
      setDrag({ kind: 'pan', startClient: { x: e.clientX, y: e.clientY }, startView: view });
      return;
    }
    if (e.button !== 0) return;

    if (tool.kind === 'place') {
      dispatch({ type: 'place', part: tool.part, at: p, rotation: tool.rotation });
      return;
    }

    if (tool.kind === 'probe') {
      const k = key(p);
      for (const c of schematic.components) {
        const pin = pinPositions(c).find((q) => key(q) === k);
        if (pin) {
          const net = conn.pinNet.get(`${c.id}:${pin.pin}`);
          if (net) return onProbe({ net });
        }
      }
      const id = hitId(e);
      if (id && conn.wireNet.has(id)) return onProbe({ net: conn.wireNet.get(id) });
      if (id && schematic.components.some((c) => c.id === id)) return onProbe({ compId: id });
      return;
    }

    if (tool.kind === 'wire') {
      if (!wirePts.length) {
        setWirePts([p]);
        return;
      }
      const last = wirePts[wirePts.length - 1];
      if (last.x === p.x && last.y === p.y) {
        // Clicking the same spot twice ends the wire.
        finishWire(wirePts);
        return;
      }
      const next = [...wirePts, ...routeL(last, p, verticalFirst)];
      if (isConnectable(p)) finishWire(next);
      else setWirePts(next);
      return;
    }

    // Select tool.
    const id = hitId(e);
    if (id) {
      if (!selected.has(id) || e.shiftKey) dispatch({ type: 'select', ids: [id], additive: e.shiftKey });
      dispatch({ type: 'snapshot' });
      setDrag({ kind: 'move', start: p, applied: { x: 0, y: 0 }, moved: false });
    } else {
      setDrag({ kind: 'box', start: world, current: world, additive: e.shiftKey });
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const world = toWorld(e.clientX, e.clientY);
    const p = snap(world);
    setCursor(p);
    onCursor(p);
    const drag = dragRef.current;
    if (!drag) return;
    if (drag.kind === 'pan') {
      setView({
        ...drag.startView,
        x: drag.startView.x + e.clientX - drag.startClient.x,
        y: drag.startView.y + e.clientY - drag.startClient.y,
      });
    } else if (drag.kind === 'move') {
      const dx = p.x - drag.start.x - drag.applied.x;
      const dy = p.y - drag.start.y - drag.applied.y;
      if (dx || dy) {
        dispatch({ type: 'moveSelection', dx, dy });
        setDrag({ ...drag, applied: { x: drag.applied.x + dx, y: drag.applied.y + dy }, moved: true });
      }
    } else if (drag.kind === 'box') {
      setDrag({ ...drag, current: world });
    }
  };

  const onPointerUp = () => {
    const drag = dragRef.current;
    if (drag?.kind === 'move' && !drag.moved) dispatch({ type: 'dropSnapshot' });
    if (drag?.kind === 'box') {
      const x1 = Math.min(drag.start.x, drag.current.x);
      const x2 = Math.max(drag.start.x, drag.current.x);
      const y1 = Math.min(drag.start.y, drag.current.y);
      const y2 = Math.max(drag.start.y, drag.current.y);
      const tiny = x2 - x1 < 0.2 && y2 - y1 < 0.2;
      if (tiny) {
        if (!drag.additive) dispatch({ type: 'select', ids: [] });
      } else {
        const inside = (p: Point) => p.x >= x1 && p.x <= x2 && p.y >= y1 && p.y <= y2;
        const ids = [
          ...schematic.components.filter((c) => {
            const b = componentBounds(c);
            return inside({ x: b.x1, y: b.y1 }) && inside({ x: b.x2, y: b.y2 });
          }),
          ...schematic.wires.filter((w) => w.points.every(inside)),
        ].map((x) => x.id);
        dispatch({ type: 'select', ids, additive: drag.additive });
      }
    }
    setDrag(null);
  };

  const onDoubleClick = () => {
    if (tool.kind === 'wire' && wirePts.length >= 2) finishWire(wirePts);
  };

  const preview: Point[] =
    tool.kind === 'wire' && wirePts.length && cursor
      ? [...wirePts, ...routeL(wirePts[wirePts.length - 1], cursor, verticalFirst)]
      : [];

  const netOfFor = (c: Component) => (pin: string) => conn.pinNet.get(`${c.id}:${pin}`);
  const gridSize = scale;
  const showGrid = gridSize >= 6;

  return (
    <svg
      ref={svgRef}
      className={`canvas tool-${tool.kind}`}
      onWheel={onWheel}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={() => {
        setCursor(null);
        onCursor(null);
      }}
      onDoubleClick={onDoubleClick}
      onContextMenu={(e) => e.preventDefault()}
    >
      <defs>
        <pattern
          id="grid"
          width={gridSize}
          height={gridSize}
          patternUnits="userSpaceOnUse"
          x={view.x % gridSize}
          y={view.y % gridSize}
        >
          <circle cx={0.5} cy={0.5} r={Math.max(0.7, view.zoom * 0.8)} className="grid-dot" />
        </pattern>
      </defs>
      {showGrid && <rect width="100%" height="100%" fill="url(#grid)" />}
      <g transform={`translate(${view.x} ${view.y}) scale(${scale})`}>
        {schematic.wires.map((w) => (
          <g key={w.id} className={`wire${selected.has(w.id) ? ' selected' : ''}${highlight.has(w.id) ? ' highlighted' : ''}`}>
            <polyline className="wire-hit" points={w.points.map((p) => `${p.x},${p.y}`).join(' ')} data-id={w.id} />
            <polyline className="wire-line" points={w.points.map((p) => `${p.x},${p.y}`).join(' ')} />
          </g>
        ))}
        {schematic.components.map((c) => (
          <ComponentView key={c.id} c={c} selected={selected.has(c.id)} highlighted={highlight.has(c.id)} netOf={netOfFor(c)} />
        ))}
        {conn.junctions.map((j) => (
          <circle key={key(j)} className="junction" cx={j.x} cy={j.y} r={0.2} />
        ))}
        {conn.unconnectedPins.map((p) => (
          <rect key={`${p.compId}:${p.pin}`} className="open-pin" x={p.x - 0.2} y={p.y - 0.2} width={0.4} height={0.4} />
        ))}

        {opLabels.map((l, i) => (
          <g key={i} className="op-label" transform={`translate(${l.x} ${l.y})`}>
            <rect x={-0.1} y={-0.95} width={l.text.length * 0.38 + 0.4} height={0.8} rx={0.2} />
            <text x={0.1} y={-0.55} dominantBaseline="central">
              {l.text}
            </text>
          </g>
        ))}
        {preview.length > 0 && (
          <polyline className="wire-preview" points={preview.map((p) => `${p.x},${p.y}`).join(' ')} />
        )}
        {tool.kind === 'place' && cursor && (
          <g className="ghost" transform={`translate(${cursor.x} ${cursor.y}) rotate(${tool.rotation * 90})`}>
            <g className="symbol">
              <SymbolShape type={tool.part} />
            </g>
          </g>
        )}
        {tool.kind === 'wire' && cursor && <circle className="cursor-dot" cx={cursor.x} cy={cursor.y} r={0.18} />}
        {drag?.kind === 'box' && (
          <rect
            className="box-select"
            x={Math.min(drag.start.x, drag.current.x)}
            y={Math.min(drag.start.y, drag.current.y)}
            width={Math.abs(drag.current.x - drag.start.x)}
            height={Math.abs(drag.current.y - drag.start.y)}
          />
        )}
      </g>
    </svg>
  );
}

export { GRID_PX };
