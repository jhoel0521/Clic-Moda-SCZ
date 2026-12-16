import { MAX_STORED_LINES, cartPairs, type CartLine, type CartRules } from './cart';

export interface MergeResult {
  lines: CartLine[];
  /** Líneas de la cookie que no entraron. */
  dropped: CartLine[];
}

interface Limits {
  pairs: number;
  lines: number;
}

const limitsOf = (rules: CartRules | null): Limits =>
  rules
    ? { pairs: rules.maxPairs, lines: Math.min(rules.maxLines, MAX_STORED_LINES) }
    : { pairs: Number.POSITIVE_INFINITY, lines: MAX_STORED_LINES };

// Con el mismo SKU queda la cantidad mayor, si cabe; con otro SKU se suma la línea si cabe.
function fit(lines: CartLine[], incoming: CartLine, limits: Limits): CartLine[] | null {
  const index = lines.findIndex((line) => line.sku === incoming.sku);
  if (index < 0) {
    const fits = lines.length < limits.lines && cartPairs(lines) + incoming.units <= limits.pairs;
    return fits ? [...lines, incoming] : null;
  }
  const current = lines[index]!;
  if (incoming.units <= current.units) return lines;
  const rise = incoming.units - current.units;
  if (cartPairs(lines) + rise > limits.pairs) return null;
  return lines.map((line, at) => (at === index ? { ...line, units: incoming.units } : line));
}

// Junta el carrito de la cuenta con el de la cookie: primero las líneas de la cuenta.
export function mergeCarts(
  saved: readonly CartLine[],
  cookie: readonly CartLine[],
  rules: CartRules | null
): MergeResult {
  const limits = limitsOf(rules);
  let lines = [...saved];
  const dropped: CartLine[] = [];
  for (const incoming of cookie) {
    const next = fit(lines, incoming, limits);
    if (next) lines = next;
    else dropped.push(incoming);
  }
  return { lines, dropped };
}
