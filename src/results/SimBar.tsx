import type { AnalysisKind, Schematic, SimSettings } from '../model/types';
import { defaultSimSettings } from '../model/types';

interface Props {
  schematic: Schematic;
  onChange: (s: SimSettings) => void;
  onRun: () => void;
  running: boolean;
}

function Field({ label, value, onChange, width = 56, title }: { label: string; value: string; onChange: (v: string) => void; width?: number; title?: string }) {
  return (
    <label className="sim-field" title={title}>
      <span>{label}</span>
      <input value={value} style={{ width }} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function SimBar({ schematic, onChange, onRun, running }: Props) {
  const sim = schematic.sim ?? defaultSimSettings();
  const sources = schematic.components.filter((c) => c.type === 'vsource' || c.type === 'isource');
  const set = (patch: Partial<SimSettings>) => onChange({ ...sim, ...patch });

  const sourcePicker = (value: string, onPick: (id: string) => void) => (
    <label className="sim-field">
      <span>Source</span>
      <select value={sources.some((s) => s.id === value) ? value : ''} onChange={(e) => onPick(e.target.value)}>
        <option value="">Choose…</option>
        {sources.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="group sim-bar">
      <select
        value={sim.analysis}
        onChange={(e) => {
          const analysis = e.target.value as AnalysisKind;
          // Pre-pick the first source so AC and DC sweeps work straight away.
          const first = sources[0]?.id ?? '';
          set({
            analysis,
            ac: { ...sim.ac, sourceId: sources.some((s) => s.id === sim.ac.sourceId) ? sim.ac.sourceId : first },
            dc: { ...sim.dc, sourceId: sources.some((s) => s.id === sim.dc.sourceId) ? sim.dc.sourceId : first },
          });
        }}
        title="Analysis type"
      >
        <option value="op">Operating point</option>
        <option value="tran">Transient</option>
        <option value="ac">AC sweep</option>
        <option value="dc">DC sweep</option>
      </select>
      {sim.analysis === 'tran' && (
        <>
          <Field label="Stop" value={sim.tran.stop} onChange={(v) => set({ tran: { ...sim.tran, stop: v } })} title="How long to simulate, e.g. 10m = 10 ms" />
          <Field label="Step" value={sim.tran.step} onChange={(v) => set({ tran: { ...sim.tran, step: v } })} title="Largest time step, e.g. 10u = 10 µs" />
        </>
      )}
      {sim.analysis === 'ac' && (
        <>
          {sourcePicker(sim.ac.sourceId, (id) => set({ ac: { ...sim.ac, sourceId: id } }))}
          <Field label="From" value={sim.ac.start} onChange={(v) => set({ ac: { ...sim.ac, start: v } })} title="Start frequency in Hz" />
          <Field label="To" value={sim.ac.stop} onChange={(v) => set({ ac: { ...sim.ac, stop: v } })} title="Stop frequency in Hz" />
          <Field label="Pts/dec" value={sim.ac.pointsPerDecade} width={40} onChange={(v) => set({ ac: { ...sim.ac, pointsPerDecade: v } })} />
        </>
      )}
      {sim.analysis === 'dc' && (
        <>
          {sourcePicker(sim.dc.sourceId, (id) => set({ dc: { ...sim.dc, sourceId: id } }))}
          <Field label="From" value={sim.dc.start} onChange={(v) => set({ dc: { ...sim.dc, start: v } })} />
          <Field label="To" value={sim.dc.stop} onChange={(v) => set({ dc: { ...sim.dc, stop: v } })} />
          <Field label="Step" value={sim.dc.step} onChange={(v) => set({ dc: { ...sim.dc, step: v } })} />
        </>
      )}
      <button className="primary" onClick={onRun} disabled={running} title="Run simulation (Ctrl+Enter)">
        {running ? 'Running…' : '▶ Run'}
      </button>
    </div>
  );
}
