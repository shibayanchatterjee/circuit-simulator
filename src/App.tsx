import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Canvas, GRID_PX, type View } from './editor/Canvas';
import { Inspector } from './editor/Inspector';
import { Palette } from './editor/Palette';
import { reducer, type EditorState } from './editor/state';
import { computeConnectivity } from './model/connectivity';
import { EXAMPLES, rcLowPass } from './model/examples';
import { componentBounds } from './model/geometry';
import { fromJSON, toJSON } from './model/serialize';
import { defaultSimSettings, emptySchematic, type Component, type Point, type Schematic, type Wire } from './model/types';
import { NetlistDialog } from './results/NetlistDialog';
import { defaultVisible, ResultsPanel, type RunState } from './results/ResultsPanel';
import { SimBar } from './results/SimBar';
import { checkCircuit } from './sim/checks';
import { engineWarm, logEvent, runNetlist, type RunEvent } from './sim/engine';
import { formatSI } from './sim/format';
import { buildNetlist } from './sim/netlist';
import { fatalErrors, normaliseResult, notableWarnings } from './sim/results';

const STORAGE_KEY = 'circuit-simulator:autosave';

function loadInitial(): Schematic {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return fromJSON(saved);
  } catch {
    /* storage unavailable or corrupt: fall back to the example */
  }
  return rcLowPass;
}

const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');
};

export default function App() {
  const [state, dispatch] = useReducer(reducer, undefined, (): EditorState => ({
    schematic: loadInitial(),
    selection: [],
    tool: { kind: 'select' },
    past: [],
    future: [],
  }));
  const [view, setView] = useState<View>({ x: 80, y: 60, zoom: 1.6 });
  const [cursor, setCursor] = useState<Point | null>(null);
  const [fileName, setFileName] = useState('circuit.json');
  const [message, setMessage] = useState<string | null>(null);
  const [run, setRun] = useState<RunState>({ status: 'idle' });
  const [visible, setVisible] = useState<string[]>([]);
  const [resultsOpen, setResultsOpen] = useState(false);
  const [resultsHeight, setResultsHeight] = useState(320);
  const [highlight, setHighlight] = useState<Set<string>>(new Set());
  const [showNetlist, setShowNetlist] = useState(false);
  const [examplesOpen, setExamplesOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const canvasWrap = useRef<HTMLDivElement>(null);
  const clipboard = useRef<{ components: Component[]; wires: Wire[]; pasteCount: number } | null>(null);
  const lastRunCircuit = useRef<string>('');

  const schematic = state.schematic;
  const conn = useMemo(() => computeConnectivity(schematic), [schematic]);
  // The circuit without its analysis settings, used to tell when results go stale.
  const circuitKey = useMemo(() => JSON.stringify({ c: schematic.components, w: schematic.wires }), [schematic]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, toJSON(schematic));
    } catch {
      /* ignore */
    }
  }, [schematic]);

  useEffect(() => {
    setHighlight(new Set());
    setRun((r) => (r.status === 'done' ? { ...r, stale: circuitKey !== lastRunCircuit.current } : r));
  }, [circuitKey]);

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 4500);
    return () => clearTimeout(t);
  }, [message]);

  const fit = useCallback(
    (s: Schematic = schematic) => {
      const el = canvasWrap.current;
      if (!el) return;
      const pts = [
        ...s.components.flatMap((c) => {
          const b = componentBounds(c);
          return [
            { x: b.x1, y: b.y1 - 1.5 },
            { x: b.x2 + 3, y: b.y2 + 1.5 },
          ];
        }),
        ...s.wires.flatMap((w) => w.points),
      ];
      if (!pts.length) {
        setView({ x: 80, y: 60, zoom: 1.6 });
        return;
      }
      const x1 = Math.min(...pts.map((p) => p.x));
      const x2 = Math.max(...pts.map((p) => p.x));
      const y1 = Math.min(...pts.map((p) => p.y));
      const y2 = Math.max(...pts.map((p) => p.y));
      const w = el.clientWidth;
      const h = el.clientHeight;
      const zoom = Math.min(3, Math.max(0.2, Math.min(w / ((x2 - x1 + 4) * GRID_PX), h / ((y2 - y1 + 4) * GRID_PX))));
      const s2 = zoom * GRID_PX;
      setView({ zoom, x: w / 2 - ((x1 + x2) / 2) * s2, y: h / 2 - ((y1 + y2) / 2) * s2 });
    },
    [schematic],
  );

  useEffect(() => {
    // Refit when the results panel opens or closes, since the canvas changes size.
    requestAnimationFrame(() => fit());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resultsOpen]);

  const loadSchematic = (s: Schematic, name: string) => {
    dispatch({ type: 'load', schematic: s });
    setFileName(name);
    setRun({ status: 'idle' });
    setVisible([]);
    setResultsOpen(false);
    requestAnimationFrame(() => fit(s));
  };

  const save = useCallback(() => {
    const blob = new Blob([toJSON(schematic)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(a.href);
    setMessage(`Saved ${fileName} to your downloads`);
  }, [schematic, fileName]);

  const open = () => fileInput.current?.click();

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      loadSchematic(fromJSON(await f.text()), f.name);
      setMessage(`Opened ${f.name}`);
    } catch (err) {
      setMessage(`Could not open ${f.name}: ${(err as Error).message}`);
    }
  };

  const simulate = useCallback(async () => {
    if (run.status === 'running') return;
    setResultsOpen(true);
    const all = checkCircuit(schematic, conn);
    const errors = all.filter((i) => i.severity === 'error');
    if (errors.length) {
      setRun({ status: 'blocked', issues: all });
      return;
    }
    const nl = buildNetlist(schematic, conn, fileName.replace(/\.json$/, ''));
    const analysis = (schematic.sim ?? defaultSimSettings()).analysis;
    const key = circuitKey;
    // Every step of the run, shown in the results panel and the browser console.
    const events: RunEvent[] = [];
    const first: RunEvent = {
      t: 0,
      stage: `${analysis.toUpperCase()} run requested`,
      detail: `${all.length} warnings from checks, netlist ${nl.text.split('\n').length} lines`,
    };
    logEvent(first);
    events.push(first);
    setRun({ status: 'running', loading: !engineWarm(), events: [...events] });
    const t0 = performance.now();
    const onEvent = (e: RunEvent) => {
      events.push(e);
      setRun((prev) => (prev.status === 'running' ? { ...prev, loading: !engineWarm(), events: [...events] } : prev));
    };
    try {
      const { result, log } = await runNetlist(nl.text, { onEvent });
      const fatal = fatalErrors(log);
      if (fatal.length || !result.numVariables) {
        setRun({ status: 'failed', message: 'ngspice could not simulate this circuit. Its messages are below.', log: fatal.length ? log : log.concat('(no data returned)'), events });
        return;
      }
      const names = (id: string) => schematic.components.find((c) => c.id === id)?.name ?? id;
      const res = normaliseResult(result, analysis, nl, names);
      const warnings = [
        ...all,
        ...notableWarnings(log).map((m) => ({ severity: 'warning' as const, message: `ngspice: ${m}`, ids: [] })),
      ];
      lastRunCircuit.current = key;
      setRun({ status: 'done', result: res, warnings, log, stale: false, ms: Math.round(performance.now() - t0), events });
      const labelled = new Set(schematic.components.filter((c) => c.type === 'netlabel').map((c) => c.value.trim().toLowerCase()));
      setVisible((prev) => {
        const keep = prev.filter((id) => res.traces.some((t) => t.id === id));
        return keep.length ? keep : defaultVisible(res, labelled);
      });
    } catch (err) {
      setRun({ status: 'failed', message: (err as Error).message, log: [], events });
    }
  }, [run.status, schematic, conn, fileName, circuitKey]);

  const onProbe = ({ net, compId }: { net?: string; compId?: string }) => {
    if (run.status !== 'done' || run.result.analysis === 'op') {
      setMessage('Run a transient, AC or DC sweep first, then probe to add signals to the plot.');
      return;
    }
    const res = run.result;
    const trace = net ? res.traces.find((t) => t.net === net) : res.traces.find((t) => t.compId === compId);
    if (!trace) {
      setMessage(net === '0' ? 'That is ground: it is always 0 V.' : 'No result for that. Run the simulation again if you changed the circuit.');
      return;
    }
    setResultsOpen(true);
    setVisible((v) => (v.includes(trace.id) ? v.filter((x) => x !== trace.id) : [...v, trace.id]));
  };

  const opLabels = useMemo(() => {
    if (run.status !== 'done' || run.stale || run.result.analysis !== 'op') return [];
    const out: { x: number; y: number; text: string }[] = [];
    for (const t of run.result.traces) {
      if (t.kind !== 'voltage' || !t.net || t.net === '0') continue;
      const wire = schematic.wires.find((w) => conn.wireNet.get(w.id) === t.net);
      let at: Point | undefined;
      if (wire) {
        // Middle of the wire's longest segment.
        let best = 0;
        for (let i = 1; i < wire.points.length; i++) {
          const a = wire.points[i - 1];
          const b = wire.points[i];
          const len = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
          if (len > best) (best = len), (at = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        }
      } else {
        at = conn.nets.find((n) => n.name === t.net)?.pins[0];
      }
      if (at) out.push({ x: at.x + 0.2, y: at.y, text: formatSI(t.values[0], 'V', 4) });
    }
    return out;
  }, [run, schematic.wires, conn]);

  const copySelection = useCallback(
    (cut = false, quiet = false) => {
      const sel = new Set(state.selection);
      const components = schematic.components.filter((c) => sel.has(c.id));
      const wires = schematic.wires.filter((w) => sel.has(w.id));
      if (!components.length && !wires.length) return false;
      clipboard.current = { components, wires, pasteCount: 0 };
      if (cut) dispatch({ type: 'deleteSelection' });
      if (!quiet) setMessage(`${cut ? 'Cut' : 'Copied'} ${components.length} part${components.length === 1 ? '' : 's'} and ${wires.length} wire${wires.length === 1 ? '' : 's'}`);
      return true;
    },
    [state.selection, schematic],
  );

  const paste = useCallback(() => {
    const cb = clipboard.current;
    if (!cb) return;
    cb.pasteCount++;
    const d = 2 * cb.pasteCount;
    dispatch({ type: 'paste', components: cb.components, wires: cb.wires, offset: { x: d, y: d } });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === 's') return e.preventDefault(), save();
      if (mod && k === 'o') return e.preventDefault(), open();
      if (mod && k === 'enter') return e.preventDefault(), void simulate();
      if (isTyping(e.target)) return;
      if (mod && k === 'z') return e.preventDefault(), dispatch({ type: e.shiftKey ? 'redo' : 'undo' });
      if (mod && k === 'y') return e.preventDefault(), dispatch({ type: 'redo' });
      if (mod && k === 'c') return void (copySelection() && e.preventDefault());
      if (mod && k === 'x') return void (copySelection(true) && e.preventDefault());
      if (mod && k === 'v') return e.preventDefault(), paste();
      if (mod && k === 'd') {
        e.preventDefault();
        if (copySelection(false, true)) paste();
        return;
      }
      if (mod && k === 'a') {
        e.preventDefault();
        dispatch({ type: 'select', ids: [...schematic.components.map((c) => c.id), ...schematic.wires.map((w) => w.id)] });
        return;
      }
      if (mod || e.altKey) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        dispatch({ type: 'deleteSelection' });
      } else if (k === 'r') {
        if (state.tool.kind === 'place') dispatch({ type: 'rotateGhost' });
        else dispatch({ type: 'rotateSelection' });
      } else if (k === 'w') dispatch({ type: 'setTool', tool: { kind: 'wire' } });
      else if (k === 'p') dispatch({ type: 'setTool', tool: { kind: 'probe' } });
      else if (k === 'f') fit();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [save, fit, simulate, copySelection, paste, state.tool.kind, schematic]);

  // Close the examples menu on outside click.
  useEffect(() => {
    if (!examplesOpen) return;
    const close = () => setExamplesOpen(false);
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [examplesOpen]);

  const startResize = (e: React.PointerEvent) => {
    const startY = e.clientY;
    const startH = resultsHeight;
    const move = (ev: PointerEvent) => setResultsHeight(Math.min(window.innerHeight - 200, Math.max(160, startH + startY - ev.clientY)));
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const tool = state.tool;
  const toolHint =
    tool.kind === 'place'
      ? 'Click to place. R rotates. Esc to stop placing.'
      : tool.kind === 'wire'
        ? 'Click to start, click to add corners. Ends on a pin or wire, or double-click. / flips the corner. Esc to finish.'
        : tool.kind === 'probe'
          ? 'Click a wire or pin to plot its voltage, or a part to plot its current. Click again to remove. Esc to stop.'
          : 'Click to select, drag to move, drag on empty space to box-select. Ctrl+C / Ctrl+V to copy and paste.';

  const netlistText = useMemo(() => (showNetlist ? buildNetlist(schematic, conn, fileName.replace(/\.json$/, '')).text : ''), [showNetlist, schematic, conn, fileName]);

  return (
    <div className="app">
      <header className="toolbar">
        <div className="brand">Circuit Simulator</div>
        <div className="group">
          <button onClick={() => (loadSchematic(emptySchematic(), 'circuit.json'), setMessage('New circuit. Undo brings the previous one back.'))}>New</button>
          <button onClick={open}>Open</button>
          <button onClick={save}>Save</button>
          <div className="menu" onPointerDown={(e) => e.stopPropagation()}>
            <button onClick={() => setExamplesOpen((o) => !o)} className={examplesOpen ? 'active' : ''}>
              Examples ▾
            </button>
            {examplesOpen && (
              <ul className="menu-list">
                {EXAMPLES.map((ex) => (
                  <li key={ex.name}>
                    <button
                      onClick={() => {
                        setExamplesOpen(false);
                        loadSchematic(ex.schematic, `${ex.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`);
                        setMessage(`Loaded "${ex.name}". Press Run to simulate it.`);
                      }}
                    >
                      <strong>{ex.name}</strong>
                      <span>{ex.description}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        <div className="group">
          <button onClick={() => dispatch({ type: 'undo' })} disabled={!state.past.length} title="Undo (Ctrl+Z)">
            ↶
          </button>
          <button onClick={() => dispatch({ type: 'redo' })} disabled={!state.future.length} title="Redo (Ctrl+Y)">
            ↷
          </button>
        </div>
        <div className="group">
          {(
            [
              ['select', 'Select', 'Select (Esc)'],
              ['wire', 'Wire', 'Wire (W)'],
              ['probe', 'Probe', 'Probe a net or part to plot it (P)'],
            ] as const
          ).map(([k, label, title]) => (
            <button key={k} className={tool.kind === k ? 'active' : ''} onClick={() => dispatch({ type: 'setTool', tool: { kind: k } })} title={title}>
              {label}
            </button>
          ))}
          <button onClick={() => fit()} title="Zoom to fit (F)">
            Fit
          </button>
        </div>
        <SimBar schematic={schematic} onChange={(sim) => dispatch({ type: 'setSim', sim })} onRun={simulate} running={run.status === 'running'} />
        {!resultsOpen && run.status !== 'idle' && (
          <button onClick={() => setResultsOpen(true)} title="Show the results panel">
            Show results
          </button>
        )}
        <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={onFile} />
      </header>
      <Palette tool={tool} dispatch={dispatch} />
      <main className="center">
        <div className="canvas-wrap" ref={canvasWrap}>
          <Canvas
            schematic={schematic}
            selection={state.selection}
            tool={tool}
            conn={conn}
            dispatch={dispatch}
            view={view}
            setView={setView}
            onCursor={setCursor}
            highlight={highlight}
            opLabels={opLabels}
            onProbe={onProbe}
          />
          {message && <div className="toast">{message}</div>}
        </div>
        {resultsOpen && (
          <>
            <div className="resize-handle" onPointerDown={startResize} title="Drag to resize" />
            <ResultsPanel
              run={run}
              visible={visible}
              setVisible={setVisible}
              height={resultsHeight}
              onClose={() => setResultsOpen(false)}
              onShowNetlist={() => setShowNetlist(true)}
              onIssueClick={(ids) => {
                dispatch({ type: 'select', ids });
                setHighlight(new Set(ids));
              }}
            />
          </>
        )}
      </main>
      <Inspector schematic={schematic} selection={state.selection} conn={conn} dispatch={dispatch} />
      <footer className="status">
        <span>{toolHint}</span>
        <span className="spacer" />
        <span>{fileName}</span>
        <span>{conn.nets.length} nets</span>
        <span>{Math.round(view.zoom * 100)}%</span>
        <span>{cursor ? `x ${cursor.x}, y ${cursor.y}` : ''}</span>
      </footer>
      {showNetlist && <NetlistDialog text={netlistText} fileName={fileName.replace(/\.json$/, '.cir')} onClose={() => setShowNetlist(false)} />}
    </div>
  );
}
