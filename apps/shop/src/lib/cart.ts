// Carrito de la clienta: vive en una cookie propia con solo { slug, sku, units }. Sin datos personales ni precios.
export const CART_COOKIE = 'carrito';
export const CART_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax',
  path: '/',
  maxAge: 604800,
} as const;

export const MAX_STORED_LINES = 50;
export const MAX_STORED_UNITS = 50;

export interface CartLine {
  slug: string;
  sku: string;
  units: number;
}

export interface CartRules {
  maxPairs: number;
  maxLines: number;
}

export type CartOutcome = 'added' | 'over-pairs' | 'over-lines' | 'unchanged';

export interface CartChange {
  lines: CartLine[];
  outcome: CartOutcome;
}

function isLine(value: unknown): value is CartLine {
  const line = value as CartLine | null;
  return (
    typeof line === 'object' &&
    line !== null &&
    typeof line.slug === 'string' &&
    typeof line.sku === 'string' &&
    Number.isInteger(line.units) &&
    line.units >= 1 &&
    line.units <= MAX_STORED_UNITS
  );
}

function parseList(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

// Una cookie ilegible, de otra forma o con valores inválidos es un carrito vacío.
export function readCart(raw: string | undefined): CartLine[] {
  if (!raw) return [];
  const list = parseList(raw);
  if (!Array.isArray(list) || list.length > MAX_STORED_LINES || !list.every(isLine)) return [];
  return list.map(({ slug, sku, units }) => ({ slug, sku, units }));
}

export function writeCart(lines: readonly CartLine[]): string {
  return JSON.stringify(lines.map(({ slug, sku, units }) => ({ slug, sku, units })));
}

export function cartPairs(lines: readonly CartLine[]): number {
  return lines.reduce((total, line) => total + line.units, 0);
}

const unchanged = (lines: CartLine[]): CartChange => ({ lines, outcome: 'unchanged' });

function replaceUnits(lines: CartLine[], sku: string, units: number): CartLine[] {
  if (units <= 0) return lines.filter((line) => line.sku !== sku);
  return lines.map((line) => (line.sku === sku ? { ...line, units } : line));
}

// Suma 1 unidad a un SKU que ya está, o agrega la línea nueva.
export function addLine(
  lines: CartLine[],
  item: { slug: string; sku: string },
  rules: CartRules
): CartChange {
  const current = lines.find((line) => line.sku === item.sku);
  if (!current && lines.length >= rules.maxLines) return { lines, outcome: 'over-lines' };
  if (cartPairs(lines) + 1 > rules.maxPairs) return { lines, outcome: 'over-pairs' };
  if (current) return { lines: replaceUnits(lines, item.sku, current.units + 1), outcome: 'added' };
  return { lines: [...lines, { ...item, units: 1 }], outcome: 'added' };
}

export function setUnits(
  lines: CartLine[],
  sku: string,
  units: number,
  rules: CartRules
): CartChange {
  const current = lines.find((line) => line.sku === sku);
  if (!current || !Number.isInteger(units) || units === current.units) return unchanged(lines);
  const next = replaceUnits(lines, sku, units);
  if (cartPairs(next) > rules.maxPairs) return { lines, outcome: 'over-pairs' };
  return { lines: next, outcome: 'added' };
}

export function removeLine(lines: CartLine[], sku: string): CartChange {
  if (!lines.some((line) => line.sku === sku)) return unchanged(lines);
  return { lines: lines.filter((line) => line.sku !== sku), outcome: 'added' };
}
