import { PickupTime } from './pickup-time.vo.js';

// 17/12 a las 16:10 de La Paz (UTC-4).
const NOW = new Date('2026-12-17T20:10:00Z');
const parse = (iso: string): PickupTime | null => PickupTime.parse(new Date(iso), NOW);

describe('PickupTime, horario de atención en La Paz', () => {
  it('las 7:59 no valen', () => {
    expect(parse('2026-12-18T11:59:00Z')).toBeNull();
  });

  it('las 8:00 valen', () => {
    expect(parse('2026-12-18T12:00:00Z')?.value).toEqual(new Date('2026-12-18T12:00:00Z'));
  });

  it('las 22:00 valen', () => {
    expect(parse('2026-12-19T02:00:00Z')?.value).toEqual(new Date('2026-12-19T02:00:00Z'));
  });

  it('las 22:01 no valen', () => {
    expect(parse('2026-12-19T02:01:00Z')).toBeNull();
  });

  it('las 22:00 y un segundo no valen', () => {
    expect(parse('2026-12-19T02:00:01Z')).toBeNull();
  });
});

describe('PickupTime, hasta 14 días después', () => {
  it('las 22:00 del 31/12 valen', () => {
    expect(parse('2027-01-01T02:00:00Z')).not.toBeNull();
  });

  it('las 8:00 del 1/1 no valen', () => {
    expect(parse('2027-01-01T12:00:00Z')).toBeNull();
  });

  it('el día de hoy vale si cae en el horario', () => {
    expect(parse('2026-12-17T22:00:00Z')).not.toBeNull();
  });

  it('cuenta el día de La Paz, no el de UTC', () => {
    // Para UTC ya es 18/12 y el 1/1 estaría a 14 días; en La Paz todavía es 17/12.
    const lateNight = new Date('2026-12-18T03:00:00Z');

    expect(PickupTime.parse(new Date('2027-01-01T12:00:00Z'), lateNight)).toBeNull();
  });
});

describe('PickupTime, otras entradas', () => {
  it.each([null, undefined, new Date('no es una fecha')])('rechaza %s', (raw) => {
    expect(PickupTime.parse(raw, NOW)).toBeNull();
  });

  it('el valor es una copia: cambiarla no cambia la cita', () => {
    const time = parse('2026-12-18T20:00:00Z');
    time?.value.setUTCFullYear(2000);

    expect(time?.value).toEqual(new Date('2026-12-18T20:00:00Z'));
  });
});
