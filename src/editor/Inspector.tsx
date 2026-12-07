import { useEffect, useState } from 'react';
import type { Connectivity } from '../model/connectivity';
import { PARTS } from '../model/parts';
import type { Component, Schematic, SimSettings } from '../model/types';
import { validateValue } from '../model/values';
import { modelsFor } from '../sim/models';
import { SourceEditor } from './SourceEditor';
import type { Action } from './state';

function ComponentEditor({
  c,
  conn,
  sim,
  dispatch,
}: {
  c: Component;
  conn: Connectivity;
  sim?: SimSettings;
  dispatch: (a: Action) => void;
}) {
  const def = PARTS[c.type];
  const [name, setName] = useState(c.name);
  const [value, setValue] = useState(c.value);
  useEffect(() => {
    setName(c.name);
    setValue(c.value);
  }, [c.id, c.name, c.value]);

  const valueError = validateValue(c.type, value);
  const commitName = () => {
    const n = name.trim();
    if (n && n !== c.name) dispatch({ type: 'updateComponent', id: c.id, patch: { name: n } });
    else setName(c.name);
  };
  const commitValue = () => {
    if (value !== c.value) dispatch({ type: 'updateComponent', id: c.id, patch: { value: value.trim() } });
  };

  return (
    <div className="inspector-body">
      <div className="kind">{def.label}</div>
      {c.type !== 'ground' && (
        <>
          <label hidden={c.type === 'netlabel'}>
            Name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={commitName}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            />
          </label>
          {def.valueKind === 'source' ? (
            <SourceEditor
              key={c.id}
              c={c}
              sim={sim}
              hint={def.valueHint}
              onCommit={(v) => dispatch({ type: 'updateComponent', id: c.id, patch: { value: v } })}
            />
          ) : (
            <>
              <label>
                {c.type === 'netlabel' ? 'Net name' : def.valueKind === 'model' ? 'Model' : 'Value'}
                <input
                  list={def.valueKind === 'model' ? `models-${c.type}` : undefined}
                  value={value}
                  className={valueError ? 'invalid' : ''}
                  onChange={(e) => setValue(e.target.value)}
                  onBlur={commitValue}
                  onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                />
              </label>
              <p className={valueError ? 'hint error' : 'hint'}>{valueError ?? def.valueHint}</p>
            </>
          )}
          {def.valueKind === 'model' && (
            <>
              <datalist id={`models-${c.type}`}>
                {modelsFor(c.type).map((m) => (
                  <option key={m.name} value={m.name}>
                    {m.description}
                  </option>
                ))}
              </datalist>
              <ul className="model-list">
                {modelsFor(c.type).map((m) => (
                  <li key={m.name}>
                    <button
                      className={`link${c.value.split(/\s+/)[0].toUpperCase() === m.name.toUpperCase() ? ' current' : ''}`}
                      onClick={() => {
                        setValue(m.name);
                        dispatch({ type: 'updateComponent', id: c.id, patch: { value: m.name } });
                      }}
                    >
                      <b>{m.name}</b> {m.description}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
      <div className="row">
        <span>Rotation</span>
        <button onClick={() => dispatch({ type: 'rotateSelection' })}>{c.rotation * 90}° ↻</button>
      </div>
      <h4>Pins</h4>
      <table className="pins">
        <tbody>
          {def.pins.map((p) => {
            const net = conn.pinNet.get(`${c.id}:${p.name}`);
            const open = conn.unconnectedPins.some((u) => u.compId === c.id && u.pin === p.name);
            return (
              <tr key={p.name}>
                <td>{p.name}</td>
                <td className={open ? 'warn' : ''}>{open ? 'not connected' : net === '0' ? 'ground (0)' : net}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <button className="danger" onClick={() => dispatch({ type: 'deleteSelection' })}>
        Delete
      </button>
    </div>
  );
}

export function Inspector({
  schematic,
  selection,
  conn,
  dispatch,
}: {
  schematic: Schematic;
  selection: string[];
  conn: Connectivity;
  dispatch: (a: Action) => void;
}) {
  const selComps = schematic.components.filter((c) => selection.includes(c.id));
  const selWires = schematic.wires.filter((w) => selection.includes(w.id));
  const problems = schematic.components.flatMap((c) =>
    c.type === 'ground' ? [] : validateValue(c.type, c.value) ? [`${c.name}: bad value "${c.value}"`] : [],
  );
  const hasGround = schematic.components.some((c) => c.type === 'ground');

  return (
    <aside className="inspector">
      <h3>Properties</h3>
      {selComps.length === 1 && selWires.length === 0 ? (
        <ComponentEditor c={selComps[0]} conn={conn} sim={schematic.sim} dispatch={dispatch} />
      ) : selection.length ? (
        <div className="inspector-body">
          <p>
            {selComps.length} part{selComps.length === 1 ? '' : 's'}, {selWires.length} wire
            {selWires.length === 1 ? '' : 's'} selected.
          </p>
          <div className="row">
            <button onClick={() => dispatch({ type: 'rotateSelection' })} disabled={!selComps.length}>
              Rotate ↻
            </button>
            <button className="danger" onClick={() => dispatch({ type: 'deleteSelection' })}>
              Delete
            </button>
          </div>
        </div>
      ) : (
        <div className="inspector-body">
          <p className="muted">Select a part to edit its name and value.</p>
          <h4>Circuit</h4>
          <ul className="summary">
            <li>{schematic.components.length} parts, {schematic.wires.length} wires</li>
            <li>{conn.nets.length} nets</li>
            <li className={conn.unconnectedPins.length ? 'warn' : ''}>
              {conn.unconnectedPins.length
                ? `${conn.unconnectedPins.length} unconnected pin${conn.unconnectedPins.length === 1 ? '' : 's'} (red squares)`
                : 'All pins connected'}
            </li>
            {!hasGround && schematic.components.length > 0 && <li className="warn">No ground symbol yet</li>}
            {problems.map((p) => (
              <li key={p} className="warn">
                {p}
              </li>
            ))}
          </ul>
        </div>
      )}
      <h4>Shortcuts</h4>
      <ul className="shortcuts">
        <li><kbd>W</kbd> draw wire, <kbd>/</kbd> flip corner</li>
        <li><kbd>P</kbd> probe a net or part after a run</li>
        <li><kbd>Ctrl</kbd>+<kbd>Enter</kbd> run simulation</li>
        <li><kbd>Ctrl</kbd>+<kbd>C</kbd> / <kbd>V</kbd> / <kbd>D</kbd> copy, paste, duplicate</li>
        <li><kbd>R</kbd> rotate</li>
        <li><kbd>Del</kbd> delete</li>
        <li><kbd>Esc</kbd> finish or cancel</li>
        <li><kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd> undo / redo</li>
        <li><kbd>Ctrl</kbd>+<kbd>S</kbd> save, <kbd>Ctrl</kbd>+<kbd>O</kbd> open</li>
        <li>Scroll to zoom, right-drag to pan</li>
      </ul>
    </aside>
  );
}
