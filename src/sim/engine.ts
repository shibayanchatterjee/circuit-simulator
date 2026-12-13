import type { ResultType } from 'eecircuit-engine';

export interface EngineOutput {
  result: ResultType;
  log: string[];
}

/** One step of a simulation run. t is milliseconds since the run started. */
export interface RunEvent {
  t: number;
  stage: string;
  detail?: string;
}

export interface RunOptions {
  timeoutMs?: number;
  /** Called for every step, as it happens. */
  onEvent?: (e: RunEvent) => void;
}

let worker: Worker | null = null;
let nextId = 1;
let warm = false;

function getWorker(emit: (stage: string, detail?: string) => void): Worker {
  if (!worker) {
    emit('Starting the simulator worker');
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  }
  return worker;
}

/** True once ngspice has loaded at least once (the first load fetches ~20 MB). */
export const engineWarm = () => warm;

/** Write a run step to the browser console, e.g. "[sim +1520 ms] ngspice loaded (1480 ms)". */
export function logEvent(e: RunEvent) {
  console.info(`[sim +${e.t} ms] ${e.stage}${e.detail ? ` (${e.detail})` : ''}`);
}

/**
 * Run a netlist in the ngspice worker. Rejects on a crash or when it takes
 * longer than the timeout; the worker is then restarted for the next run.
 */
export function runNetlist(netlist: string, { timeoutMs = 60_000, onEvent }: RunOptions = {}): Promise<EngineOutput> {
  const t0 = performance.now();
  let lastStage = 'starting';
  const emit = (stage: string, detail?: string) => {
    const e: RunEvent = { t: Math.round(performance.now() - t0), stage, detail };
    lastStage = stage;
    logEvent(e);
    onEvent?.(e);
  };
  const w = getWorker(emit);
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      w.terminate();
      worker = null;
      warm = false;
      emit('Timed out', `last step: ${lastStage}`);
      reject(
        new Error(
          `The simulation took longer than ${timeoutMs / 1000} s and was stopped while at "${lastStage}". ` +
            (warm || lastStage !== 'Loading ngspice'
              ? 'Try a larger time step or a shorter run.'
              : 'The simulator engine did not finish loading; check the network and reload the page.'),
        ),
      );
    }, timeoutMs);
    const onMessage = (e: MessageEvent) => {
      if (e.data?.id !== id) return;
      if (e.data.event) {
        emit(e.data.event.stage, e.data.event.detail);
        return;
      }
      cleanup();
      if (e.data.ok) {
        warm = true;
        emit('Results received');
        resolve({ result: e.data.result, log: e.data.log });
      } else {
        emit('Simulator error', e.data.error);
        reject(new Error(e.data.error));
      }
    };
    const onError = (e: ErrorEvent) => {
      cleanup();
      w.terminate();
      worker = null;
      warm = false;
      emit('Worker crashed', e.message || 'no message');
      reject(new Error(e.message || 'The simulator crashed.'));
    };
    const cleanup = () => {
      clearTimeout(timer);
      w.removeEventListener('message', onMessage);
      w.removeEventListener('error', onError);
    };
    w.addEventListener('message', onMessage);
    w.addEventListener('error', onError);
    emit('Sent netlist to the worker');
    w.postMessage({ id, netlist });
  });
}
