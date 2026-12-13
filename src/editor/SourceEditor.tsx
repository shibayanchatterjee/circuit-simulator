import { useEffect, useMemo, useState } from 'react';
import type { Component, SimSettings } from '../model/types';
import { validateValue } from '../model/values';
import {
  DEFAULT_PWL,
  SHAPES,
  fieldError,
  formatSource,
  parseSource,
  presetPulse,
  sampleWaveform,
  type FieldUnit,
  type Shape,
  type SourceSpec,
} from '../model/waveforms';
import { Plot } from '../results/Plot';
import { TRACE_COLORS } from '../results/ResultsPanel';

type ShapeChoice = Shape | 'square' | 'triangle';

const CHOICES: { value: ShapeChoice; label: string }[] = [
  { value: 'dc', label: 'DC' },
  { value: 'sin', label: 'Sine' },
  { value: 'pulse', label: 'Pulse' },
  { value: 'square', label: 'Square (pulse preset)' },
  { value: 'triangle', label: 'Triangle (pulse preset)' },
  { value: 'pwl', label: 'Piecewise linear (PWL)' },
  { value: 'exp', label: 'Exponential' },
  { value: 'sffm', label: 'FM (SFFM)' },
];

/** One number input that commits on blur or Enter. */
function Field({
  label,
  unit,
  value,
  required,
  placeholder,
  onChange,
  onCommit,
}: {
  label: string;
  unit: string;
  value: string;
  required?: boolean;
  placeholder?: string;
  onChange: (v: string) => void;
  onCommit: () => void;
}) {
  const err = fieldError(value, required);
  return (
    <label className="sg-field" title={err ? `${label}: ${err}` : undefined}>
      <span>
        {label}
        {unit && <em> {unit}</em>}
      </span>
      <input
        value={value}
        placeholder={placeholder}
        className={err ? 'invalid' : ''}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onCommit}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
    </label>
  );
}

/**
 * Function-generator style editor for voltage and current sources. The part's
 * value stays a SPICE string; this parses it into fields and writes it back.
 */
export function SourceEditor({
  c,
  sim,
  hint,
  onCommit,
}: {
  c: Component;
  sim?: SimSettings;
  hint: string;
  onCommit: (value: string) => void;
}) {
  const level = c.type === 'isource' ? 'A' : 'V';
  const unitText = (u: FieldUnit) => (u === 'level' ? level : u);

  const parsed = useMemo(() => parseSource(c.value), [c.value]);
  const [spec, setSpec] = useState<SourceSpec | null>(parsed);
  const [textMode, setTextMode] = useState(!parsed);
  const [text, setText] = useState(c.value);
  const [showAc, setShowAc] = useState(!!parsed?.acMag);
  const [xRange, setXRange] = useState<[number, number] | null>(null);

  useEffect(() => {
    setSpec(parsed);
    setText(c.value);
    if (!parsed) setTextMode(true);
    if (parsed?.acMag) setShowAc(true);
  }, [c.id, c.value, parsed]);

  const commit = (next: SourceSpec | null = spec) => {
    if (!next) return;
    const v = formatSource(next);
    if (v !== c.value) onCommit(v);
  };
  const patch = (p: Partial<SourceSpec>, now = false) => {
    if (!spec) return;
    const next = { ...spec, ...p };
    setSpec(next);
    if (now) commit(next);
  };

  const changeShape = (choice: ShapeChoice) => {
    if (!spec) return;
    let next: SourceSpec;
    if (choice === 'square' || choice === 'triangle') next = { ...spec, shape: 'pulse', params: presetPulse(choice, spec) };
    else if (choice === 'pwl') next = { ...spec, shape: 'pwl', pwl: spec.pwl.length ? spec.pwl : DEFAULT_PWL.map((p) => [...p] as [string, string]) };
    else if (choice === 'dc') next = { ...spec, shape: 'dc', params: [], dc: spec.dc || '0' };
    else next = { ...spec, shape: choice, params: [...SHAPES[choice].defaults] };
    setXRange(null);
    setSpec(next);
    commit(next);
  };

  const preview = useMemo(() => (spec ? sampleWaveform(spec, sim) : null), [spec, sim]);
  const textError = validateValue(c.type, text);

  if (textMode || !spec) {
    return (
      <div className="sg">
        <label>
          Value (SPICE)
          <input
            value={text}
            className={textError ? 'invalid' : ''}
            onChange={(e) => setText(e.target.value)}
            onBlur={() => text.trim() !== c.value && onCommit(text.trim())}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
        </label>
        <p className={textError ? 'hint error' : 'hint'}>{textError ?? hint}</p>
        <button className="link" disabled={!parseSource(text)} onClick={() => setTextMode(false)}>
          Edit with the signal generator
        </button>
      </div>
    );
  }

  const shapeDef = spec.shape === 'dc' || spec.shape === 'pwl' ? null : SHAPES[spec.shape];
  const error = validateValue(c.type, formatSource(spec));

  return (
    <div className="sg">
      <label>
        Waveform
        <select value={spec.shape} onChange={(e) => changeShape(e.target.value as ShapeChoice)}>
          {CHOICES.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>

      <div className="sg-grid">
        <Field
          label={spec.shape === 'dc' ? 'Value' : 'DC (bias point)'}
          unit={level}
          value={spec.dc}
          placeholder={spec.shape === 'dc' ? '0' : 'optional'}
          onChange={(v) => patch({ dc: v })}
          onCommit={() => commit()}
        />
        {shapeDef?.fields.map((f, i) => (
          <Field
            key={`${spec.shape}-${i}`}
            label={f.label}
            unit={unitText(f.unit)}
            value={spec.params[i] ?? ''}
            required={f.required}
            placeholder={f.required ? '' : 'default'}
            onChange={(v) => {
              const params = [...spec.params];
              while (params.length <= i) params.push('');
              params[i] = v;
              patch({ params });
            }}
            onCommit={() => commit()}
          />
        ))}
      </div>

      {spec.shape === 'pwl' && (
        <table className="sg-pwl">
          <thead>
            <tr>
              <th>Time (s)</th>
              <th>Value ({level})</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {spec.pwl.map(([t, v], i) => {
              const set = (j: 0 | 1, val: string) => {
                const pwl = spec.pwl.map((p) => [...p] as [string, string]);
                pwl[i][j] = val;
                patch({ pwl });
              };
              const keys = (e: React.KeyboardEvent) => e.key === 'Enter' && (e.target as HTMLInputElement).blur();
              return (
                <tr key={i}>
                  <td>
                    <input value={t} className={fieldError(t, true) ? 'invalid' : ''} onChange={(e) => set(0, e.target.value)} onBlur={() => commit()} onKeyDown={keys} />
                  </td>
                  <td>
                    <input value={v} className={fieldError(v, true) ? 'invalid' : ''} onChange={(e) => set(1, e.target.value)} onBlur={() => commit()} onKeyDown={keys} />
                  </td>
                  <td>
                    <button
                      className="link"
                      title="Remove point"
                      disabled={spec.pwl.length <= 1}
                      onClick={() => patch({ pwl: spec.pwl.filter((_, j) => j !== i) }, true)}
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {spec.shape === 'pwl' && (
        <button className="link" onClick={() => patch({ pwl: [...spec.pwl, [spec.pwl[spec.pwl.length - 1]?.[0] ?? '0', '0']] }, true)}>
          + Add point
        </button>
      )}

      <button className="link sg-toggle" onClick={() => setShowAc(!showAc)}>
        {showAc ? '▾' : '▸'} AC analysis
      </button>
      {showAc && (
        <>
          <div className="sg-grid">
            <Field label="AC magnitude" unit={level} value={spec.acMag} placeholder="none" onChange={(v) => patch({ acMag: v })} onCommit={() => commit()} />
            <Field label="AC phase" unit="°" value={spec.acPhase} placeholder="0" onChange={(v) => patch({ acPhase: v })} onCommit={() => commit()} />
          </div>
          <p className="hint">Left empty, the source picked for the AC sweep gets AC 1 automatically.</p>
        </>
      )}

      {error && <p className="hint error">{error}</p>}

      {preview && spec.shape !== 'dc' && (
        <div className="sg-preview">
          <Plot
            xs={preview.xs}
            xUnit="s"
            series={[{ id: 'wave', label: c.name, color: TRACE_COLORS[0], unit: level, values: preview.ys }]}
            height={130}
            xRange={xRange}
            onXRange={setXRange}
            title={sim?.analysis === 'tran' ? 'Preview over the transient run' : 'Preview'}
          />
        </div>
      )}

      <p className="hint sg-spice">
        <code>{formatSource(spec)}</code>
      </p>
      <button className="link" onClick={() => setTextMode(true)}>
        Edit as text
      </button>
    </div>
  );
}
