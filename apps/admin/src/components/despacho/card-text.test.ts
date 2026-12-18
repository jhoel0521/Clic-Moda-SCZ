import { expect, it } from 'vitest';
import { firstPairText, pairsText, receiverOf, shelfText, variantLine } from './card-text';
import { item } from './dispatch-fixtures';

const BASE = { productName: 'Bota', size: '38', color: 'negro', sku: 'B', photo: null, location: null };
const line = (units: number, over = {}) => ({ ...BASE, units, ...over });

it("DB The board looks balanced on the team's phones — «37 · beige» y «+1 par» por los demás", () => {
  const target = item({ lines: [line(1, { size: '37', color: 'beige' }), line(1)] });

  expect(variantLine(target)).toBe('37 · beige · +1 par');
  expect(variantLine(item({ lines: [line(2)] }))).toBe('38 · negro · 2 pares');
  expect(variantLine(item({ lines: [line(1, { color: null })] }))).toBe('38');
});

it('DB Each board item carries what the warehouse needs — estante, quién recibe y el primer par', () => {
  expect(shelfText(line(1, { location: 'B-3' }))).toBe('Estante B-3');
  expect(shelfText(line(1))).toBeNull();
  expect(receiverOf(item())).toBe('Ana');
  expect(receiverOf(item({ contact: { name: 'Ana', phone: '1', recipientName: 'Eva', city: null } }))).toBe('Eva');
  expect(firstPairText(item({ lines: [line(1, { location: 'A-1' })] }))).toBe('Bota 38 · A-1');
  expect(pairsText(1)).toBe('1 par');
});
