import { describe, expect, it } from 'vitest';
import type { CartLine } from './cart';
import { mergeCarts } from './cart-merge';

const line = (sku: string, units = 1): CartLine => ({ slug: sku.toLowerCase(), sku, units });
const RULES = { maxPairs: 2, maxLines: 5 };

function sameCases(): void {
  it('SC Same SKU in both: queda la cantidad mayor', () => {
    const result = mergeCarts([line('SAN-37-BEI', 1)], [line('SAN-37-BEI', 2)], {
      maxPairs: 5,
      maxLines: 5,
    });
    expect(result).toEqual({ lines: [line('SAN-37-BEI', 2)], dropped: [] });
  });

  it('un SKU con menos unidades en la cookie no baja el de la cuenta', () => {
    const result = mergeCarts([line('SAN-37-BEI', 2)], [line('SAN-37-BEI', 1)], RULES);
    expect(result.lines).toEqual([line('SAN-37-BEI', 2)]);
  });
}

function limitCases(): void {
  it('SC Over the limit: la línea que pasa maxPairs queda en dropped', () => {
    const result = mergeCarts([line('SAN-37-BEI', 2)], [line('BOT-38-NEG')], RULES);
    expect(result.lines).toEqual([line('SAN-37-BEI', 2)]);
    expect(result.dropped).toEqual([line('BOT-38-NEG')]);
  });

  it('una línea de más que maxLines queda en dropped', () => {
    const result = mergeCarts([line('A-1'), line('B-1')], [line('C-1')], {
      maxPairs: 10,
      maxLines: 2,
    });
    expect(result.dropped).toEqual([line('C-1')]);
  });
}

function rulesCases(): void {
  it('SC Rules unavailable at sign-in: sin reglas valen las dos líneas', () => {
    const result = mergeCarts([line('SAN-37-BEI', 2)], [line('BOT-38-NEG')], null);
    expect(result.lines).toEqual([line('SAN-37-BEI', 2), line('BOT-38-NEG')]);
    expect(result.dropped).toEqual([]);
  });

  it('sin reglas junta hasta 50 líneas', () => {
    const saved = Array.from({ length: 49 }, (_, i) => line(`S-${String(i)}`));
    const result = mergeCarts(saved, [line('X-1'), line('X-2')], null);
    expect(result.lines).toHaveLength(50);
    expect(result.dropped).toEqual([line('X-2')]);
  });

  it('dos carritos vacíos dan vacío', () => {
    expect(mergeCarts([], [], RULES)).toEqual({ lines: [], dropped: [] });
  });
}

describe('mergeCarts', () => {
  sameCases();
  limitCases();
  rulesCases();
});
