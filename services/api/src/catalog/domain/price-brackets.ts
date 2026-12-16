// Precios en centavos enteros. Los tramos y los rangos incluyen sus dos límites.
export interface PriceRange {
  readonly minCents: number;
  readonly maxCents: number;
}

export interface PriceBracket extends PriceRange {
  // Cuántos precios del catálogo caen en el tramo.
  readonly prices: number;
}

const MAX_BRACKETS = 5;
const MAX_RANGE_CENTS = 100_000_00;
const RANGE_FORMAT = /^(\d{1,6}(?:\.\d{1,2})?)-(\d{1,6}(?:\.\d{1,2})?)$/;

const toCents = (decimal: string): number => {
  const [whole = '0', fraction = ''] = decimal.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
};

// "100-250" o "99.90-150.50" en bolivianos -> rango en centavos; null si está mal escrito o min > max.
export function parsePriceRange(raw: string): PriceRange | null {
  const match = RANGE_FORMAT.exec(raw.trim());
  if (!match) return null;
  const [minCents, maxCents] = [toCents(match[1] ?? ''), toCents(match[2] ?? '')];
  if (minCents > maxCents || maxCents > MAX_RANGE_CENTS) return null;
  return { minCents, maxCents };
}

// Pasos "redondos" en bolivianos, de menor a mayor.
const STEPS_BS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];

const distinct = (prices: readonly number[]): number[] =>
  [...new Set(prices)].sort((a, b) => a - b);

// Tramos de precio de un catálogo (sus precios en centavos), sin depender de ningún filtro:
// con 5 precios distintos o menos, uno por precio; con más, hasta 5 tramos con límites redondos que no se
// pisan, cubren todo precio dado y no dejan ninguno vacío.
export function priceBrackets(prices: readonly number[]): PriceBracket[] {
  const sorted = distinct(prices);
  if (sorted.length === 0) return [];
  if (sorted.length <= MAX_BRACKETS) {
    return sorted.map((cents) => ({
      minCents: cents,
      maxCents: cents,
      prices: prices.filter((price) => price === cents).length,
    }));
  }
  return dropEmpty(countPrices(roundBrackets(sorted), prices));
}

// Escalón redondo más chico con el que los precios caben en MAX_BRACKETS tramos.
function roundStep(low: number, high: number): number {
  const step =
    STEPS_BS.find(
      (candidate) =>
        Math.ceil((high + 1) / (candidate * 100)) - Math.floor(low / (candidate * 100)) <=
        MAX_BRACKETS
    ) ??
    STEPS_BS[STEPS_BS.length - 1] ??
    1;
  return step * 100;
}

// Tramos con límites redondos que cubren de `sorted[0]` al último precio.
function roundBrackets(sorted: readonly number[]): { minCents: number; maxCents: number }[] {
  const [low, high] = [sorted[0] ?? 0, sorted[sorted.length - 1] ?? 0];
  const stepCents = roundStep(low, high);
  const first = Math.floor(low / stepCents);
  const last = Math.max(Math.ceil(high / stepCents), first + 1);
  const bounds = Array.from(
    { length: last - first + 1 },
    (_, index) => (first + index) * stepCents
  );
  // Cada tramo es [límite, siguiente - 0,01]; el último llega al límite superior.
  return bounds.slice(0, -1).map((minCents, index) => ({
    minCents,
    maxCents:
      index === bounds.length - 2 ? (bounds[index + 1] ?? minCents) : (bounds[index + 1] ?? 0) - 1,
  }));
}

function countPrices(
  raw: readonly { minCents: number; maxCents: number }[],
  prices: readonly number[]
): PriceBracket[] {
  return raw.map((range) => ({
    ...range,
    prices: prices.filter((price) => price >= range.minCents && price <= range.maxCents).length,
  }));
}

// Un tramo vacío se funde con el anterior (o con el siguiente si es el primero): no quedan huecos.
function dropEmpty(brackets: PriceBracket[]): PriceBracket[] {
  const merged: PriceBracket[] = [];
  let pendingMin: number | null = null;
  for (const bracket of brackets) {
    if (bracket.prices === 0) {
      const previous = merged[merged.length - 1];
      if (previous) merged[merged.length - 1] = { ...previous, maxCents: bracket.maxCents };
      else pendingMin ??= bracket.minCents;
      continue;
    }
    merged.push({ ...bracket, minCents: pendingMin ?? bracket.minCents });
    pendingMin = null;
  }
  return merged;
}
