import { type PriceBracket, parsePriceRange, priceBrackets } from './price-brackets.js';

describe('parsePriceRange', () => {
  it('lee bolivianos con hasta dos decimales y los pasa a centavos', () => {
    expect(parsePriceRange('100-250')).toEqual({ minCents: 10000, maxCents: 25000 });
    expect(parsePriceRange('99.9-150.50')).toEqual({ minCents: 9990, maxCents: 15050 });
    expect(parsePriceRange('0-0')).toEqual({ minCents: 0, maxCents: 0 });
  });

  it.each(['', 'abc', '10', '-5', '10-', '20-10', '1.234-5', '1e3-2e3', '1-2-3', "1-2'"])(
    'rechaza "%s"',
    (raw) => {
      expect(parsePriceRange(raw)).toBeNull();
    }
  );
});

const everyPriceCovered = (prices: number[], brackets: PriceBracket[]): boolean =>
  prices.every(
    (price) => brackets.filter((b) => price >= b.minCents && price <= b.maxCents).length === 1
  );

describe('priceBrackets', () => {
  it('sin precios no hay tramos', () => {
    expect(priceBrackets([])).toEqual([]);
  });

  it('con 5 precios distintos o menos, un tramo por precio', () => {
    const brackets = priceBrackets([10000, 10000, 15000, 9000]);

    expect(brackets).toEqual([
      { minCents: 9000, maxCents: 9000, prices: 1 },
      { minCents: 10000, maxCents: 10000, prices: 2 },
      { minCents: 15000, maxCents: 15000, prices: 1 },
    ]);
  });
});

describe('priceBrackets: más de 5 precios', () => {
  it.each([
    [[5000, 7990, 9990, 12000, 15050, 19900, 25000, 34990, 45000]],
    [Array.from({ length: 60 }, (_, i) => 3000 + i * 997)],
    [[10000, 10001, 10002, 10003, 10004, 10005, 10006]],
    [[10000, 10001, 10002, 10003, 10004, 10005, 500000]],
    [[100, 200, 300, 400, 500, 600, 99999999 > 10_000_000 ? 10_000_000 : 1]],
  ])('con más de 5 precios: hasta 5 tramos, sin pisarse, sin vacíos y cubriendo todo', (prices) => {
    const brackets = priceBrackets(prices);

    expect(brackets.length).toBeGreaterThan(0);
    expect(brackets.length).toBeLessThanOrEqual(5);
    expect(brackets.every((bracket) => bracket.prices > 0)).toBe(true);
    expect(everyPriceCovered(prices, brackets)).toBe(true);
    for (const [index, bracket] of brackets.entries()) {
      expect(bracket.minCents).toBeLessThanOrEqual(bracket.maxCents);
      const next = brackets[index + 1];
      if (next) expect(next.minCents).toBe(bracket.maxCents + 1);
    }
  });

  it('los límites inferiores son redondos', () => {
    const brackets = priceBrackets(Array.from({ length: 40 }, (_, i) => 8000 + i * 1234));

    expect(brackets.every((bracket) => bracket.minCents % 100 === 0)).toBe(true);
  });
});
