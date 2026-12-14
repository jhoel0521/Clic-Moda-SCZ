import { describe, expect, it } from 'vitest';
import { centsToDecimal, orderMessage, type MessageOrder } from './order-message';

const SANDALIA = { productName: 'Sandalia Mia', size: '37', color: 'Beige', units: 1 };
const BOTA = { productName: 'Bota Andes', size: '38', color: null, units: 2 };
const order = (lines: MessageOrder['lines'], totalCents = 28000): MessageOrder => ({
  code: 'A-0012',
  totalCents,
  lines,
});

describe('orderMessage', () => {
  it('SK Message for one pair', () => {
    expect(orderMessage(order([SANDALIA]))).toBe(
      'Pedido A-0012\nSandalia Mia, talla 37, beige\nTotal: Bs 280,00\nQuiero pagar.'
    );
  });

  it('SK Two units and no color', () => {
    const text = orderMessage(order([BOTA], 69980));
    expect(text.split('\n')[1]).toBe('Bota Andes, talla 38 (2 pares)');
    expect(text).toContain('Total: Bs 699,80');
  });

  it('una línea por cada línea del pedido', () => {
    const lines = orderMessage(order([SANDALIA, BOTA])).split('\n');
    expect(lines).toHaveLength(5);
  });
});

describe('centsToDecimal', () => {
  it.each([
    [28000, '280.00'],
    [5, '0.05'],
    [34990, '349.90'],
    [0, '0.00'],
  ])('%i -> %s', (cents, expected) => {
    expect(centsToDecimal(cents)).toBe(expected);
  });
});
