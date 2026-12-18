import { describe, expect, it } from 'vitest';
import { centsToDecimal, orderMessage, type MessageOrder } from './order-message';

const SANDALIA = { productName: 'Sandalia Mia', size: '37', color: 'Beige', units: 1 };
const BOTA = { productName: 'Bota Andes', size: '38', color: null, units: 2 };
const LINK = 'https://tienda.example.bo/pedido/7K3M9QX2AB';
const order = (lines: MessageOrder['lines'], totalCents = 28000): MessageOrder => ({
  code: 'A-0012',
  totalCents,
  lines,
});

describe('orderMessage', () => {
  it('SK Message for one pair', () => {
    expect(orderMessage(order([SANDALIA]), LINK)).toBe(
      `Pedido A-0012\nSandalia Mia, talla 37, beige\nTotal: Bs 280,00\nVer pedido: ${LINK}\nQuiero pagar.`
    );
  });

  it('SK Two units and no color', () => {
    const text = orderMessage(order([BOTA], 69980), LINK);
    expect(text.split('\n')[1]).toBe('Bota Andes, talla 38 (2 pares)');
    expect(text).toContain('Total: Bs 699,80');
  });

  it('una línea sin talla omite «, talla …»', () => {
    const line = { productName: 'MIA-37-BEI', size: null, color: null, units: 1 };
    expect(orderMessage(order([line]), LINK).split('\n')[1]).toBe('MIA-37-BEI');
    const withColor = { ...line, color: 'Beige', units: 2 };
    expect(orderMessage(order([withColor]), LINK).split('\n')[1]).toBe(
      'MIA-37-BEI, beige (2 pares)'
    );
  });

  it('una línea por cada línea del pedido', () => {
    const lines = orderMessage(order([SANDALIA, BOTA]), LINK).split('\n');
    expect(lines).toHaveLength(6);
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
