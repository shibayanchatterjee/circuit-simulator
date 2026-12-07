/// <reference lib="webworker" />
import { Simulation } from 'eecircuit-engine';

// ngspice (compiled to WebAssembly) runs here so the UI stays responsive.
let sim: Simulation | null = null;
let ready: Promise<void> | null = null;
let loaded = false;

/** Tell the page which step a run has reached, so slow or stuck steps can be seen. */
const event = (id: number, stage: string, detail?: string) => self.postMessage({ id, event: { stage, detail } });

self.onmessage = async (e: MessageEvent<{ id: number; netlist: string }>) => {
  const { id, netlist } = e.data;
  try {
    event(id, 'Worker received the netlist', `${netlist.split('\n').length} lines`);
    if (!ready) {
      event(id, 'Loading ngspice', 'download and compile the WebAssembly engine');
      const t = performance.now();
      sim = new Simulation();
      ready = sim.start().then(() => {
        loaded = true;
        event(id, 'ngspice loaded', `${Math.round(performance.now() - t)} ms`);
      });
    }
    await ready;
    sim!.setNetList(netlist);
    event(id, 'Running ngspice');
    const t = performance.now();
    const result = await sim!.runSim();
    event(id, 'ngspice finished', `${Math.round(performance.now() - t)} ms, ${result.numVariables} vectors`);
    const log = sim!.getError().filter((l) => l.trim());
    self.postMessage({ id, ok: true, result, log });
  } catch (err) {
    // If loading failed, let the next run try again.
    if (!loaded) ready = null;
    self.postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
