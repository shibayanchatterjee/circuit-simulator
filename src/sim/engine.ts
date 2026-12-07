import type { ResultType } from 'eecircuit-engine';

export interface EngineOutput {
  result: ResultType;
  log: string[];
}

let worker: Worker | null = null;
let nextId = 1;
let warm = false;

function getWorker(): Worker {
  if (!worker) worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  return worker;
}

/** True once ngspice has loaded at least once (the first load fetches ~20 MB). */
export const engineWarm = () => warm;

/**
 * Run a netlist in the ngspice worker. Rejects on a crash or when it takes
 * longer than the timeout; the worker is then restarted for the next run.
 */
export function runNetlist(netlist: string, timeoutMs = 60_000): Promise<EngineOutput> {
  const w = getWorker();
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      w.terminate();
      worker = null;
      warm = false;
      reject(new Error(`The simulation took longer than ${timeoutMs / 1000} s and was stopped. Try a larger time step or a shorter run.`));
    }, timeoutMs);
    const onMessage = (e: MessageEvent) => {
      if (e.data?.id !== id) return;
      cleanup();
      warm = true;
      if (e.data.ok) resolve({ result: e.data.result, log: e.data.log });
      else reject(new Error(e.data.error));
    };
    const onError = (e: ErrorEvent) => {
      cleanup();
      w.terminate();
      worker = null;
      warm = false;
      reject(new Error(e.message || 'The simulator crashed.'));
    };
    const cleanup = () => {
      clearTimeout(timer);
      w.removeEventListener('message', onMessage);
      w.removeEventListener('error', onError);
    };
    w.addEventListener('message', onMessage);
    w.addEventListener('error', onError);
    w.postMessage({ id, netlist });
  });
}
