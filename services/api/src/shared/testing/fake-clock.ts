import type { ClockPort } from '../application/clock.port.js';

// Reloj controlable: las pruebas avanzan el tiempo a mano.
export class FakeClock implements ClockPort {
  constructor(private current: Date = new Date('2026-11-10T10:00:00Z')) {}

  now(): Date {
    return new Date(this.current);
  }

  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}
