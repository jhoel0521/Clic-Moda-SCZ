import { restockState } from './restock-state.js';

const RETURNED_AT = new Date('2026-12-17T10:00:00Z');
const after = (minutes: number, seconds = 0): Date =>
  new Date(RETURNED_AT.getTime() + (minutes * 60 + seconds) * 1000);

describe('restockState', () => {
  it('OD «Back in stock»: un ingreso aplicado es APPLIED, a la hora que sea', () => {
    expect(restockState('APPLIED', RETURNED_AT, after(0))).toBe('APPLIED');
    expect(restockState('APPLIED', RETURNED_AT, after(60))).toBe('APPLIED');
  });

  it('OD «Rejected»: un ingreso rechazado es FAILED de inmediato', () => {
    expect(restockState('REJECTED', RETURNED_AT, after(0))).toBe('FAILED');
  });

  it('un ingreso en cola es PENDING, también pasados los 10 minutos', () => {
    expect(restockState('PENDING', RETURNED_AT, after(1))).toBe('PENDING');
    expect(restockState('PENDING', RETURNED_AT, after(30))).toBe('PENDING');
  });
});

describe('restockState, sin ingreso todavía', () => {
  it('OD «On its way»: a los 3 minutos es PENDING', () => {
    expect(restockState(null, RETURNED_AT, after(3))).toBe('PENDING');
  });

  it('un segundo antes de los 10 minutos es PENDING y justo a los 10 es FAILED', () => {
    expect(restockState(null, RETURNED_AT, after(9, 59))).toBe('PENDING');
    expect(restockState(null, RETURNED_AT, after(10))).toBe('FAILED');
  });

  it('recién cerrado es PENDING', () => {
    expect(restockState(null, RETURNED_AT, RETURNED_AT)).toBe('PENDING');
  });
});
