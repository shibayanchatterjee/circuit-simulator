/// <reference lib="webworker" />
import { Simulation } from 'eecircuit-engine';

// ngspice (compiled to WebAssembly) runs here so the UI stays responsive.
let sim: Simulation | null = null;
let ready: Promise<void> | null = null;

self.onmessage = async (e: MessageEvent<{ id: number; netlist: string }>) => {
  const { id, netlist } = e.data;
  try {
    if (!ready) {
      sim = new Simulation();
      ready = sim.start();
    }
    await ready;
    sim!.setNetList(netlist);
    const result = await sim!.runSim();
    const log = sim!.getError().filter((l) => l.trim());
    self.postMessage({ id, ok: true, result, log });
  } catch (err) {
    self.postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
