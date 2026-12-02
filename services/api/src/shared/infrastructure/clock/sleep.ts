import { setTimeout as wait } from 'node:timers/promises';

// Espera `ms`. Si la señal se aborta, resuelve sin error: quien espera solo mira `signal.aborted` al volver.
export type Sleep = (ms: number, signal?: AbortSignal) => Promise<void>;
export const SLEEP = Symbol('Sleep');

export const sleep: Sleep = async (ms, signal) => {
  try {
    await wait(ms, undefined, { signal });
  } catch (error) {
    if ((error as Error).name !== 'AbortError') throw error;
  }
};
