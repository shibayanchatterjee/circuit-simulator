import { PART_ORDER, PARTS } from '../model/parts';
import type { PartType } from '../model/types';
import { PaletteIcon } from './Symbol';
import type { Action, Tool } from './state';

export function Palette({ tool, dispatch }: { tool: Tool; dispatch: (a: Action) => void }) {
  const groups = new Map<string, PartType[]>();
  for (const t of PART_ORDER) {
    const cat = PARTS[t].category;
    if (!groups.has(cat)) groups.set(cat, []);
    groups.get(cat)!.push(t);
  }
  return (
    <aside className="palette">
      {[...groups].map(([cat, types]) => (
        <section key={cat}>
          <h3>{cat}</h3>
          <div className="palette-grid">
            {types.map((t) => {
              const active = tool.kind === 'place' && tool.part === t;
              return (
                <button
                  key={t}
                  className={`palette-item${active ? ' active' : ''}`}
                  title={`Place ${PARTS[t].label.toLowerCase()}`}
                  onClick={() => dispatch({ type: 'setTool', tool: { kind: 'place', part: t, rotation: 0 } })}
                >
                  <PaletteIcon type={t} />
                  <span>{PARTS[t].label}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </aside>
  );
}
