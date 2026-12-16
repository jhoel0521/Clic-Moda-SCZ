import { ValidationError } from '../../../shared/domain/errors/domain.error.js';
import { RetentionCutoffs } from './retention-cutoffs.vo.js';

const NOW = new Date('2027-06-01T12:00:00Z');

describe('RetentionCutoffs', () => {
  it('90 y 365 días desde 2027-06-01 dan los dos cortes', () => {
    const cutoffs = RetentionCutoffs.fromDays(NOW, 90, 365);

    expect(cutoffs.orders.toISOString()).toBe('2027-03-03T12:00:00.000Z');
    expect(cutoffs.accounts.toISOString()).toBe('2026-06-01T12:00:00.000Z');
  });

  it.each([0, 1.5, -3, Number.NaN])('un plazo de %s de pedidos lanza ValidationError', (days) => {
    expect(() => RetentionCutoffs.fromDays(NOW, days, 365)).toThrow(ValidationError);
  });

  it.each([0, 1.5])('un plazo de %s de cuentas lanza ValidationError', (days) => {
    expect(() => RetentionCutoffs.fromDays(NOW, 90, days)).toThrow(ValidationError);
  });

  it('dos cortes con las mismas fechas son iguales', () => {
    expect(
      RetentionCutoffs.fromDays(NOW, 90, 365).equals(RetentionCutoffs.fromDays(NOW, 90, 365))
    ).toBe(true);
  });
});
