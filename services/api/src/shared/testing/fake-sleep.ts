import type { Sleep } from '../infrastructure/clock/sleep.js';
import type { FakeClock } from './fake-clock.js';

// Espera de prueba: adelanta el reloj en `ms`, anota la pausa y resuelve enseguida.
export class FakeSleep {
  readonly pauses: number[] = [];

  constructor(private readonly clock: FakeClock) {}

  readonly sleep: Sleep = async (ms, signal) => {
    if (signal?.aborted) return;
    this.pauses.push(ms);
    this.clock.advance(ms);
  };
}
