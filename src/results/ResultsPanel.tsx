import { useEffect, useMemo, useState } from 'react';
import type { RunEvent } from '../sim/engine';
import { formatSI } from '../sim/format';
import type { Issue } from '../sim/checks';
import type { SimResult, Trace } from '../sim/results';
import { Plot, type Series } from './Plot';

export const TRACE_COLORS = ['#2f7ef7', '#e8590c', '#2b9348', '#c2255c', '#7048e8', '#0c8599', '#b08800', '#e03131'];

export type RunState =
  | { status: 'idle' }
  | { status: 'running'; loading: boolean; events: RunEvent[] }
  | { status: 'blocked'; issues: Issue[] }
  | { status: 'failed'; message: string; log: string[]; events: RunEvent[] }
  | { status: 'done'; result: SimResult; warnings: Issue[]; log: string[]; stale: boolean; ms: number; events: RunEvent[] };

interface Props {
  run: RunState;
  visible: string[];
  setVisible: (ids: string[]) => void;
  onIssueClick: (ids: string[]) => void;
  onClose: () => void;
  onShowNetlist: () => void;
  height: number;
}

const TITLES = { op: 'Operating point', tran: 'Transient', ac: 'AC sweep', dc: 'DC sweep' };

function IssueList({ issues, onClick }: { issues: Issue[]; onClick: (ids: string[]) => void }) {
  return (
    <ul className="issues">
      {issues.map((i, k) => (
        <li key={k} className={i.severity}>
          <button className="link" onClick={() => onClick(i.ids)} disabled={!i.ids.length}>
            <span className="badge">{i.severity === 'error' ? 'Error' : 'Warning'}</span> {i.message}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Timed list of the steps of a run. */
function RunLog({ events, open }: { events: RunEvent[]; open?: boolean }) {
  if (!events.length) return null;
  return (
    <details className="run-log" open={open}>
      <summary>Run log ({events.length} steps)</summary>
      <table>
        <tbody>
          {events.map((e, i) => (
            <tr key={i}>
              <td className="t">+{e.t} ms</td>
              <td>
                {e.stage}
                {e.detail && <span className="muted"> {e.detail}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

function colorFor(id: string, order: string[]) {
  const i = order.indexOf(id);
  return TRACE_COLORS[(i < 0 ? 0 : i) % TRACE_COLORS.length];
}

function OpTable({ traces }: { traces: Trace[] }) {
  const v = traces.filter((t) => t.kind === 'voltage');
  const i = traces.filter((t) => t.kind === 'current');
  return (
    <div className="op-tables">
      <table>
        <thead>
          <tr>
            <th>Node</th>
            <th>Voltage</th>
          </tr>
        </thead>
        <tbody>
          {v.map((t) => (
            <tr key={t.id}>
              <td>{t.net}</td>
              <td className="num">{formatSI(t.values[0], 'V', 4)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <table>
        <thead>
          <tr>
            <th>Current</th>
            <th>Value</th>
          </tr>
        </thead>
        <tbody>
          {i.map((t) => (
            <tr key={t.id}>
              <td>{t.label}</td>
              <td className="num">{formatSI(t.values[0], 'A', 4)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">
        Node voltages are also shown on the schematic. Source currents follow the SPICE convention: negative means the
        source is delivering power.
      </p>
    </div>
  );
}

export function ResultsPanel({ run, visible, setVisible, onIssueClick, onClose, onShowNetlist, height }: Props) {
  const [xRange, setXRange] = useState<[number, number] | null>(null);
  const result = run.status === 'done' ? run.result : null;
  useEffect(() => setXRange(null), [result]);

  const header = (() => {
    switch (run.status) {
      case 'running':
        return run.loading ? 'Loading the simulator (first run downloads about 20 MB)…' : 'Simulating…';
      case 'blocked':
        return 'Fix these before simulating';
      case 'failed':
        return 'Simulation failed';
      case 'done':
        return `${TITLES[run.result.analysis]}${run.result.x ? `, ${run.result.x.values.length} points` : ''} in ${run.ms} ms${run.stale ? ' (circuit changed since this run)' : ''}`;
      default:
        return '';
    }
  })();

  const order = result?.traces.map((t) => t.id) ?? [];
  const shown = result?.traces.filter((t) => visible.includes(t.id)) ?? [];

  const plots = useMemo(() => {
    if (!result?.x) return null;
    const xs = result.x.values;
    if (result.analysis === 'ac') {
      const mag: Series[] = shown.map((t) => ({
        id: t.id,
        label: t.label,
        color: colorFor(t.id, order),
        unit: 'dB',
        values: t.values.map((v) => 20 * Math.log10(Math.max(v, 1e-30))),
      }));
      const phase: Series[] = shown.map((t) => ({
        id: t.id,
        label: t.label,
        color: colorFor(t.id, order),
        unit: '°',
        values: unwrap(t.re!.map((r, i) => (Math.atan2(t.im![i], r) * 180) / Math.PI)),
      }));
      return { xs, mag, phase };
    }
    const series: Series[] = shown.map((t) => ({ id: t.id, label: t.label, color: colorFor(t.id, order), unit: t.unit, values: t.values }));
    return { xs, series };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, visible]);

  const toggle = (id: string) => setVisible(visible.includes(id) ? visible.filter((v) => v !== id) : [...visible, id]);

  return (
    <section className="results" style={{ height }}>
      <header>
        <strong>Results</strong>
        <span className={`results-status ${run.status}`}>{header}</span>
        <span className="spacer" />
        {result?.x && <span className="muted small">Drag on the plot to zoom, double-click to reset. Probe tool (P) adds signals.</span>}
        <button onClick={onShowNetlist}>Netlist</button>
        <button onClick={onClose} title="Hide results">
          ✕
        </button>
      </header>
      <div className="results-body">
        {run.status === 'blocked' && <IssueList issues={run.issues} onClick={onIssueClick} />}
        {run.status === 'failed' && (
          <div className="failure">
            <p>{run.message}</p>
            {run.log.length > 0 && <pre>{run.log.join('\n')}</pre>}
            <RunLog events={run.events} open />
          </div>
        )}
        {run.status === 'running' && (
          <>
            <div className="spinner" />
            <RunLog events={run.events} open />
          </>
        )}
        {run.status === 'done' && result && (
          <>
            {run.warnings.length > 0 && <IssueList issues={run.warnings} onClick={onIssueClick} />}
            <RunLog events={run.events} />
            {result.analysis === 'op' ? (
              <OpTable traces={result.traces} />
            ) : (
              <div className="results-split">
                <ul className="trace-list">
                  {result.traces.map((t) => (
                    <li key={t.id}>
                      <label>
                        <input type="checkbox" checked={visible.includes(t.id)} onChange={() => toggle(t.id)} />
                        <span className="swatch" style={{ background: colorFor(t.id, order), opacity: visible.includes(t.id) ? 1 : 0.3 }} />
                        {t.label}
                      </label>
                    </li>
                  ))}
                </ul>
                <div className="plots">
                  {!shown.length && <p className="muted">Tick a signal on the left, or use the Probe tool on the schematic.</p>}
                  {plots && 'series' in plots && shown.length > 0 && (
                    <Plot xs={plots.xs} xUnit={result.x!.unit} series={plots.series!} height={height - 50} xRange={xRange} onXRange={setXRange} />
                  )}
                  {plots && 'mag' in plots && shown.length > 0 && (
                    <>
                      <Plot xs={plots.xs} xUnit="Hz" logX series={plots.mag!} height={(height - 60) * 0.58} xRange={xRange} onXRange={setXRange} title="Magnitude" />
                      <Plot xs={plots.xs} xUnit="Hz" logX series={plots.phase!} height={(height - 60) * 0.42} xRange={xRange} onXRange={setXRange} title="Phase" />
                    </>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}

/** Remove 360° jumps so phase plots are continuous. */
function unwrap(deg: number[]): number[] {
  const out = deg.slice();
  for (let i = 1; i < out.length; i++) {
    let d = out[i] - out[i - 1];
    while (d > 180) (out[i] -= 360), (d -= 360);
    while (d < -180) (out[i] += 360), (d += 360);
  }
  return out;
}

/** Pick which traces to show first: labelled nets, then other voltages, at most four. */
export function defaultVisible(result: SimResult, labelled: Set<string>): string[] {
  // Skip flat lines such as supply rails; they are rarely what you want to see first.
  const varies = (t: Trace) => Math.max(...t.values) - Math.min(...t.values) > 1e-9;
  const v = result.traces.filter((t) => t.kind === 'voltage' && varies(t));
  const lab = v.filter((t) => t.net && labelled.has(t.net.toLowerCase()));
  const pick = (lab.length ? lab : v).slice(0, 4);
  return pick.map((t) => t.id);
}
