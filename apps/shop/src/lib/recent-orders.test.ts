import { describe, expect, it } from 'vitest';
import { addRecent, readRecent, RECENT_MAX } from './recent-orders';

const NOW = Date.UTC(2026, 11, 16, 12, 0, 0);
const SEC = NOW / 1000;
const DAY = 86_400;
const uuid = (n: number): string => `3f6c0a52-0000-4000-8000-${String(n).padStart(12, '0')}`;
const stamped = (n: number, ageDays: number): string => `${uuid(n)}~${String(SEC - ageDays * DAY)}`;

function oldCookieCases(): void {
  it('SK Browser with the old cookie: un id sin fecha vale y el pedido nuevo va primero', () => {
    expect(readRecent(uuid(1), NOW)).toEqual([uuid(1)]);
    const next = addRecent(uuid(1), uuid(2), NOW);
    expect(readRecent(next, NOW)).toEqual([uuid(2), uuid(1)]);
    expect(next).toBe(`${uuid(2)}~${String(SEC)}.${uuid(1)}~${String(SEC)}`);
  });

  it('lo que no es un uuid o trae una fecha rota se descarta', () => {
    const value = ['ped-1', `${uuid(1)}~abc`, stamped(2, 1)].join('.');
    expect(readRecent(value, NOW)).toEqual([uuid(2)]);
  });

  it('un texto roto o vacío da una lista vacía', () => {
    for (const value of ['', '...', '~', '%%%', undefined, null]) {
      expect(readRecent(value, NOW)).toEqual([]);
    }
  });
}

function limitCases(): void {
  it('SK More than 20 orders: con 20 recordados, el nuevo entra y el más viejo sale', () => {
    let value = '';
    for (let n = 1; n <= RECENT_MAX; n++) value = addRecent(value, uuid(n), NOW);
    expect(readRecent(value, NOW)).toHaveLength(RECENT_MAX);
    const next = readRecent(addRecent(value, uuid(99), NOW), NOW);
    expect(next).toHaveLength(RECENT_MAX);
    expect(next[0]).toBe(uuid(99));
    expect(next).not.toContain(uuid(1));
  });

  it('20 pedidos pesan menos de 1.000 bytes', () => {
    let value = '';
    for (let n = 1; n <= RECENT_MAX; n++) value = addRecent(value, uuid(n), NOW);
    expect(value.length).toBeLessThan(1000);
  });
}

function ageCases(): void {
  it('SK Each order has its own 30 days: el de 31 días sale y el de 10 se queda', () => {
    const value = [stamped(1, 10), stamped(2, 31)].join('.');
    const next = addRecent(value, uuid(3), NOW);
    expect(readRecent(next, NOW)).toEqual([uuid(3), uuid(1)]);
  });

  it('un pedido hecho hace exactamente 30 días todavía vale', () => {
    expect(readRecent(stamped(1, 30), NOW)).toEqual([uuid(1)]);
  });

  it('agregar uno nuevo no renueva la fecha de los anteriores', () => {
    const next = addRecent(stamped(1, 29), uuid(2), NOW);
    expect(next).toContain(stamped(1, 29));
    expect(readRecent(next, NOW + 2 * DAY * 1000)).toEqual([uuid(2)]);
  });
}

function repeatedCases(): void {
  it('un id repetido queda en su lugar y con su fecha', () => {
    const value = [stamped(2, 1), stamped(1, 5)].join('.');
    expect(addRecent(value, uuid(1), NOW)).toBe(value);
  });

  it('un id repetido en la cookie se lee una sola vez', () => {
    expect(readRecent([stamped(1, 1), stamped(1, 2)].join('.'), NOW)).toEqual([uuid(1)]);
  });
}

describe('recent-orders: cookie anterior', oldCookieCases);
describe('recent-orders: tope', limitCases);
describe('recent-orders: 30 días por pedido', ageCases);
describe('recent-orders: repetidos', repeatedCases);
