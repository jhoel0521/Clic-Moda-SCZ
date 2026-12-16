import { CatalogUnavailableError, catalog, type Product, type VariantOption } from './catalog';
import type { CartLine } from './cart';
import { centsToDecimal } from './order-message';

// `ok` se puede pedir; `out` está agotada; `gone` ya no está publicada; `error` no se pudo leer ahora.
export type LineState = 'ok' | 'out' | 'gone' | 'error';

export interface ViewLine {
  line: CartLine;
  state: LineState;
  product: Product | null;
  variant: VariantOption | null;
}

// "349.90" -> 34990, sin pasar por decimales binarios.
export function decimalToCents(decimal: string): number {
  const [whole = '0', fraction = ''] = decimal.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0').slice(0, 2));
}

export const variantLabel = (name: string, variant: VariantOption): string =>
  `${name}, talla ${variant.size}${variant.color ? `, ${variant.color.toLowerCase()}` : ''}`;

function stateOf(variant: VariantOption | null): LineState {
  if (!variant) return 'gone';
  return variant.availability === 'out' ? 'out' : 'ok';
}

// Cada línea se pinta con el catálogo de ahora (precio y disponibilidad), no con lo que había al agregarla.
export async function resolveLine(line: CartLine): Promise<ViewLine> {
  try {
    const product = await catalog.product(line.slug);
    const variant = product?.variants.find((item) => item.sku === line.sku) ?? null;
    return { line, state: stateOf(variant), product, variant };
  } catch (error) {
    if (!(error instanceof CatalogUnavailableError)) throw error;
    return { line, state: 'error', product: null, variant: null };
  }
}

export const resolveCart = (lines: readonly CartLine[]): Promise<ViewLine[]> =>
  Promise.all(lines.map(resolveLine));

// Solo suman las líneas que se pueden pedir.
export function totalCents(view: readonly ViewLine[]): number {
  return view.reduce(
    (sum, { line, state, variant }) =>
      state === 'ok' && variant ? sum + decimalToCents(variant.price) * line.units : sum,
    0
  );
}

export const totalDecimal = (view: readonly ViewLine[]): string => centsToDecimal(totalCents(view));
