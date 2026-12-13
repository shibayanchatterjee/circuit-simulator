import { useEffect, useMemo, useRef, useState } from 'react';
import { formatSI, logTicks, niceTicks } from '../sim/format';

export interface Series {
  id: string;
  label: string;
  color: string;
  unit: string;
  values: number[];
}

interface Props {
  xs: number[];
  xUnit: string;
  logX?: boolean;
  series: Series[];
  height: number;
  /** Shared x range so stacked plots (AC magnitude and phase) zoom together. */
  xRange: [number, number] | null;
  onXRange: (r: [number, number] | null) => void;
  title?: string;
}

const M = { left: 62, right: 62, top: 12, bottom: 26 };

/** First index with xs[i] >= x (xs ascending). */
function lowerBound(xs: number[], x: number) {
  let lo = 0;
  let hi = xs.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function Plot({ xs, xUnit, logX, series, height, xRange, onXRange, title }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [hover, setHover] = useState<number | null>(null);
  const [sel, setSel] = useState<[number, number] | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const units = [...new Set(series.map((s) => s.unit))];
  const leftUnit = units[0] ?? '';
  const rightUnit = units[1];
  const plotW = Math.max(50, width - M.left - (rightUnit ? M.right : 16));
  const plotH = Math.max(40, height - M.top - M.bottom);

  const fullX: [number, number] = [xs[0] ?? 0, xs[xs.length - 1] ?? 1];
  const [x0, x1] = xRange ?? fullX;
  const tx = (x: number) =>
    logX ? ((Math.log10(x) - Math.log10(x0)) / (Math.log10(x1) - Math.log10(x0))) * plotW : ((x - x0) / (x1 - x0 || 1)) * plotW;
  const ix = (px: number) =>
    logX ? 10 ** (Math.log10(x0) + (px / plotW) * (Math.log10(x1) - Math.log10(x0))) : x0 + (px / plotW) * (x1 - x0);

  const i0 = Math.max(0, lowerBound(xs, x0) - 1);
  const i1 = Math.min(xs.length, lowerBound(xs, x1) + 1);

  const yRange = (unit: string): [number, number] => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const s of series) {
      if (s.unit !== unit) continue;
      for (let i = i0; i < i1; i++) {
        const v = s.values[i];
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
    if (!Number.isFinite(lo)) return [0, 1];
    if (hi - lo < 1e-12 * Math.max(1, Math.abs(hi))) {
      const d = Math.abs(hi) * 0.1 || 1;
      return [lo - d, hi + d];
    }
    const pad = (hi - lo) * 0.06;
    return [lo - pad, hi + pad];
  };

  const ranges = useMemo(() => {
    const r: Record<string, { lo: number; hi: number; ticks: number[] }> = {};
    for (const u of units) {
      const [lo, hi] = yRange(u);
      const ticks = niceTicks(lo, hi, Math.max(3, Math.round(plotH / 45)));
      r[u] = { lo: Math.min(lo, ticks[0]), hi: Math.max(hi, ticks[ticks.length - 1]), ticks };
    }
    return r;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [series, x0, x1, plotH]);

  const ty = (v: number, unit: string) => {
    const r = ranges[unit];
    return plotH - ((v - r.lo) / (r.hi - r.lo || 1)) * plotH;
  };

  const paths = useMemo(
    () =>
      series.map((s) => {
        // Thin very long traces to about two points per pixel column (keeping min and max).
        const n = i1 - i0;
        const bucket = Math.max(1, Math.floor(n / (plotW * 2)));
        let d = '';
        for (let i = i0; i < i1; i += bucket) {
          if (bucket === 1) {
            d += `${d ? 'L' : 'M'}${tx(xs[i]).toFixed(1)} ${ty(s.values[i], s.unit).toFixed(1)}`;
            continue;
          }
          let lo = i;
          let hi = i;
          for (let j = i; j < Math.min(i1, i + bucket); j++) {
            if (s.values[j] < s.values[lo]) lo = j;
            if (s.values[j] > s.values[hi]) hi = j;
          }
          for (const j of lo < hi ? [lo, hi] : [hi, lo]) d += `${d ? 'L' : 'M'}${tx(xs[j]).toFixed(1)} ${ty(s.values[j], s.unit).toFixed(1)}`;
        }
        return { s, d };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [series, ranges, plotW, x0, x1],
  );

  const xticks = logX ? logTicks(x0, x1) : niceTicks(x0, x1, Math.max(3, Math.round(plotW / 90)));

  const localX = (e: React.PointerEvent) => {
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    return Math.min(plotW, Math.max(0, e.clientX - r.left - M.left));
  };

  const hoverIdx = hover === null ? null : Math.min(xs.length - 1, Math.max(0, lowerBound(xs, ix(hover))));

  return (
    <div className="plot" ref={wrap}>
      {title && <div className="plot-title">{title}</div>}
      <svg
        width={width}
        height={height}
        onPointerMove={(e) => {
          const px = localX(e);
          setHover(px);
          if (sel) setSel([sel[0], px]);
        }}
        onPointerLeave={() => setHover(null)}
        onPointerDown={(e) => {
          (e.currentTarget as SVGElement).setPointerCapture(e.pointerId);
          const px = localX(e);
          setSel([px, px]);
        }}
        onPointerUp={() => {
          if (sel && Math.abs(sel[1] - sel[0]) > 6) {
            const a = ix(Math.min(sel[0], sel[1]));
            const b = ix(Math.max(sel[0], sel[1]));
            onXRange([a, b]);
          }
          setSel(null);
        }}
        onDoubleClick={() => onXRange(null)}
      >
        <g transform={`translate(${M.left} ${M.top})`}>
          <rect className="plot-bg" width={plotW} height={plotH} />
          {xticks.map((t) => (
            <g key={`x${t}`} transform={`translate(${tx(t)} 0)`}>
              <line className="grid-line" y2={plotH} />
              <text className="tick" y={plotH + 16} textAnchor="middle">
                {formatSI(t, xUnit)}
              </text>
            </g>
          ))}
          {leftUnit &&
            ranges[leftUnit].ticks.map((t) => (
              <g key={`y${t}`} transform={`translate(0 ${ty(t, leftUnit)})`}>
                <line className="grid-line" x2={plotW} />
                <text className="tick" x={-6} dy="0.32em" textAnchor="end">
                  {formatSI(t, leftUnit)}
                </text>
              </g>
            ))}
          {rightUnit &&
            ranges[rightUnit].ticks.map((t) => (
              <text key={`r${t}`} className="tick" x={plotW + 6} y={ty(t, rightUnit)} dy="0.32em">
                {formatSI(t, rightUnit)}
              </text>
            ))}
          <g>
            <svg width={plotW} height={plotH} overflow="hidden">
              {paths.map(({ s, d }) => (
                <path key={s.id} d={d} className="trace" stroke={s.color} strokeDasharray={s.unit === rightUnit ? '5 3' : undefined} />
              ))}
            </svg>
          </g>
          {sel && (
            <rect className="zoom-sel" x={Math.min(sel[0], sel[1])} width={Math.abs(sel[1] - sel[0])} height={plotH} />
          )}
          {hoverIdx !== null && hover !== null && (
            <g>
              <line className="hover-line" x1={tx(xs[hoverIdx])} x2={tx(xs[hoverIdx])} y2={plotH} />
              {series.map((s) => (
                <circle key={s.id} cx={tx(xs[hoverIdx])} cy={ty(s.values[hoverIdx], s.unit)} r={3} fill={s.color} />
              ))}
            </g>
          )}
        </g>
      </svg>
      {hoverIdx !== null && hover !== null && (
        <div className="plot-tip" style={{ left: Math.min(width - 190, M.left + tx(xs[hoverIdx]) + 12) }}>
          <div className="tip-x">{formatSI(xs[hoverIdx], xUnit, 4)}</div>
          {series.map((s) => (
            <div key={s.id}>
              <span className="swatch" style={{ background: s.color }} />
              {s.label}: <b>{formatSI(s.values[hoverIdx], s.unit, 4)}</b>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
