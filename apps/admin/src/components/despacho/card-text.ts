import type { DispatchItem, DispatchLine } from '../../lib/dispatch';

// Los textos de una tarjeta que no vienen de `lib/` (D8): talla y color, más pares, estante y quién recibe.

export const pairsText = (count: number): string => (count === 1 ? '1 par' : `${count} pares`);

export const totalUnits = (item: Pick<DispatchItem, 'lines'>): number =>
  item.lines.reduce((sum, line) => sum + line.units, 0);

// «37 · beige», con «2 pares» si el primer producto son dos y «+1 par» por los demás.
export function variantLine(item: Pick<DispatchItem, 'lines'>): string {
  const first = item.lines[0];
  if (!first) return '';
  const own = first.units > 1 ? pairsText(first.units) : null;
  const rest = totalUnits(item) - first.units;
  const more = rest > 0 ? `+${pairsText(rest)}` : null;
  return [first.size, first.color, own, more].filter(Boolean).join(' · ');
}

export const shelfText = (line: Pick<DispatchLine, 'location'> | undefined): string | null =>
  line?.location ? `Estante ${line.location}` : null;

// Quién recibe: el nombre de quien recibe, o el de la clienta.
export const receiverOf = (item: Pick<DispatchItem, 'contact'>): string =>
  item.contact.recipientName ?? item.contact.name ?? 'Sin nombre';

// El primer par de un pedido de terminal: «Sandalia Mía 37 · B-3».
export function firstPairText(item: Pick<DispatchItem, 'lines'>): string {
  const first = item.lines[0];
  if (!first) return '';
  return [[first.productName, first.size].filter(Boolean).join(' '), first.location].filter(Boolean).join(' · ');
}
