import { startOfLaPazDay } from './la-paz-day.js';

const iso = (value: Date): string => value.toISOString();

describe('startOfLaPazDay', () => {
  it('DB «Delivered today»: a las 00:30 del 18/12 en La Paz, el día empieza a las 04:00 UTC', () => {
    expect(iso(startOfLaPazDay(new Date('2026-12-18T04:30:00Z')))).toBe('2026-12-18T04:00:00.000Z');
  });

  it('un minuto antes de la medianoche de La Paz sigue en el día anterior', () => {
    expect(iso(startOfLaPazDay(new Date('2026-12-18T03:59:00Z')))).toBe('2026-12-17T04:00:00.000Z');
  });

  it('justo a las 00:00 de La Paz es el inicio de su propio día', () => {
    expect(iso(startOfLaPazDay(new Date('2026-12-18T04:00:00Z')))).toBe('2026-12-18T04:00:00.000Z');
  });

  it('a las 23:59 de La Paz el día empezó 24 horas menos un minuto antes', () => {
    expect(iso(startOfLaPazDay(new Date('2026-12-19T03:59:00Z')))).toBe('2026-12-18T04:00:00.000Z');
  });

  it('a media tarde en La Paz, ya de noche en UTC, sigue siendo el mismo día', () => {
    expect(iso(startOfLaPazDay(new Date('2026-12-17T23:00:00Z')))).toBe('2026-12-17T04:00:00.000Z');
  });
});
