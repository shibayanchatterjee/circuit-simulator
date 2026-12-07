import { describe, expect, it, beforeAll } from 'vitest';
import { Simulation } from 'eecircuit-engine';
import { computeConnectivity } from '../model/connectivity';
import { EXAMPLES, rcLowPass } from '../model/examples';
import type { Schematic } from '../model/types';
import { checkCircuit } from './checks';
import { buildNetlist } from './netlist';
import { fatalErrors, normaliseResult, type SimResult } from './results';

const names = (s: Schematic) => (id: string) => s.components.find((c) => c.id === id)?.name ?? id;

describe('netlist', () => {
  it('writes the RC example', () => {
    const nl = buildNetlist(rcLowPass, computeConnectivity(rcLowPass));
    const lines = nl.text.split('\n');
    expect(lines).toContain('V1 N001 0 DC 0 AC 1 SIN(0 1 1k)');
    expect(lines).toContain('R1 N001 out 1k');
    expect(lines).toContain('C1 out 0 100n');
    expect(nl.text).toMatch(/^\.ac dec 20 10 1meg$/m);
    expect(nl.text).toMatch(/^\.save all$/m);
  });

  it('adds model cards only for models in use', () => {
    const ex = EXAMPLES.find((e) => e.name === 'Common-emitter amplifier')!.schematic;
    const nl = buildNetlist(ex, computeConnectivity(ex));
    expect(nl.text).toMatch(/^\.model 2N3904 NPN/m);
    expect(nl.text).not.toMatch(/1N4148/);
  });
});

describe('checks', () => {
  it.each(EXAMPLES.map((e) => [e.name, e.schematic] as const))('%s has no issues', (_n, s) => {
    expect(checkCircuit(s, computeConnectivity(s))).toEqual([]);
  });

  it('catches missing ground, open pins, bad models and shorts', () => {
    const s: Schematic = {
      version: 1,
      components: [
        { id: 'v', type: 'vsource', name: 'V1', value: '5', x: 0, y: 0, rotation: 0 },
        { id: 'd', type: 'diode', name: 'D1', value: 'NOPE', x: 10, y: 0, rotation: 0 },
      ],
      wires: [{ id: 'w', points: [{ x: 0, y: -2 }, { x: 0, y: -4 }, { x: 3, y: -4 }, { x: 3, y: 2 }, { x: 0, y: 2 }] }],
    };
    const msgs = checkCircuit(s, computeConnectivity(s)).map((i) => i.message).join('\n');
    expect(msgs).toMatch(/ground/);
    expect(msgs).toMatch(/D1 pins A, K are not connected/);
    expect(msgs).toMatch(/no built-in model "NOPE"/);
    expect(msgs).toMatch(/V1 is shorted/);
  });
});

describe('ngspice engine', () => {
  let sim: Simulation;
  beforeAll(async () => {
    sim = new Simulation();
    await sim.start();
  }, 60_000);

  const run = async (s: Schematic): Promise<SimResult> => {
    const conn = computeConnectivity(s);
    const nl = buildNetlist(s, conn);
    sim.setNetList(nl.text);
    const raw = await sim.runSim();
    const errors = fatalErrors(sim.getError());
    expect(errors).toEqual([]);
    return normaliseResult(raw, s.sim!.analysis, nl, names(s));
  };
  const ex = (n: string) => EXAMPLES.find((e) => e.name === n)!.schematic;
  const trace = (r: SimResult, id: string) => r.traces.find((t) => t.id === id)!;

  it('divider gives 5 V', async () => {
    const r = await run(ex('Voltage divider'));
    expect(trace(r, 'v:out').values[0]).toBeCloseTo(5, 6);
    expect(trace(r, 'i:dv-r1:i').values[0]).toBeCloseTo(0.5e-3, 9);
  });

  it('RC low-pass is -3 dB near 1.59 kHz', async () => {
    const r = await run(rcLowPass);
    const f = r.x!.values;
    const out = trace(r, 'v:out').values;
    const i = f.findIndex((x) => x >= 1591);
    expect(20 * Math.log10(out[i])).toBeGreaterThan(-4);
    expect(20 * Math.log10(out[i])).toBeLessThan(-2.5);
  });

  it('every example runs', async () => {
    for (const e of EXAMPLES) {
      const r = await run(e.schematic);
      expect(r.traces.length, e.name).toBeGreaterThan(0);
      for (const t of r.traces) expect(t.values.every(Number.isFinite), `${e.name} ${t.label}`).toBe(true);
    }
  });

  it('common-emitter amplifier has gain of about 4', async () => {
    const r = await run(ex('Common-emitter amplifier'));
    const out = trace(r, 'v:out').values;
    const half = out.slice(Math.floor(out.length / 2));
    const swing = Math.max(...half) - Math.min(...half);
    expect(swing / 0.04).toBeGreaterThan(3);
    expect(swing / 0.04).toBeLessThan(5.5);
  });

  it('CMOS inverter flips', async () => {
    const r = await run(ex('CMOS inverter'));
    const out = trace(r, 'v:out').values;
    expect(out[0]).toBeGreaterThan(4.9);
    expect(out[out.length - 1]).toBeLessThan(0.1);
  });
});
