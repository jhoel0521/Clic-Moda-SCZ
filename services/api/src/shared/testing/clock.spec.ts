import { setTimeout as wait } from 'node:timers/promises';
import { sleep } from '../infrastructure/clock/sleep.js';
import { SystemClock } from '../infrastructure/clock/system-clock.js';
import { clockContract } from './clock.contract.js';
import { FakeClock } from './fake-clock.js';
import { FakeSleep } from './fake-sleep.js';

clockContract('FakeClock', () => {
  const clock = new FakeClock();
  return { clock, pass: async (ms) => clock.advance(ms) };
});

clockContract('SystemClock', () => ({
  clock: new SystemClock(),
  pass: async (ms) => {
    await wait(ms);
  },
}));

describe('FakeClock', () => {
  it('sin advance la hora no cambia', () => {
    const clock = new FakeClock();

    expect(clock.now().getTime()).toBe(clock.now().getTime());
  });
});

describe('FakeSleep', () => {
  it('adelanta el reloj y anota la pausa', async () => {
    const clock = new FakeClock();
    const start = clock.now().getTime();
    const fake = new FakeSleep(clock);
    await fake.sleep(500);

    expect(clock.now().getTime() - start).toBe(500);
    expect(fake.pauses).toEqual([500]);
  });

  it('no espera si la señal ya está abortada', async () => {
    const clock = new FakeClock();
    const fake = new FakeSleep(clock);
    await fake.sleep(500, AbortSignal.abort());

    expect(fake.pauses).toEqual([]);
  });
});

describe('sleep de producción', () => {
  it('resuelve sin error cuando la señal se aborta', async () => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 10);
    const started = Date.now();
    await sleep(30_000, controller.signal);

    expect(Date.now() - started).toBeLessThan(1000);
  });
});
