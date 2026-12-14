import type { DescribedLine, OrderLineResult, OrderResult } from '../dtos/order.dtos.js';
import type { PublicOrderLineResult, PublicOrderResult } from '../dtos/public-order.dtos.js';
import { publicPhoto } from './public-photo.js';

// El menor vencimiento de las reservas `ACTIVE` de las líneas, o nulo (D5).
export function earliestActiveExpiry(lines: readonly OrderLineResult[]): Date | null {
  const times = lines.flatMap((line) =>
    line.reservationStatus === 'ACTIVE' && line.expiresAt ? [line.expiresAt.getTime()] : []
  );
  return times.length > 0 ? new Date(Math.min(...times)) : null;
}

function publicLine(line: OrderLineResult, described: DescribedLine | undefined) {
  const { lineNo, sku, units, priceCents, status } = line;
  const text = described ?? { productName: sku, slug: null, size: null, color: null, photo: null };
  const { productName, slug, size, color } = text;
  return {
    ...{ lineNo, productName, slug, size, color, sku, units, priceCents, status },
    photo: publicPhoto(text.photo),
  } satisfies PublicOrderLineResult;
}

// La vista pública del pedido: copia campo por campo, de modo que un dato nuevo del resultado no
// aparezca solo en la respuesta (D5).
export function toPublicOrder(
  order: OrderResult,
  descriptions: ReadonlyMap<string, DescribedLine>
): PublicOrderResult {
  const { id, code, status, deliveryMode, totalCents, createdAt } = order;
  return {
    ...{ id, code, status, deliveryMode, totalCents },
    ...{ expiresAt: earliestActiveExpiry(order.lines), createdAt },
    lines: order.lines.map((line) => publicLine(line, descriptions.get(line.variantId))),
  };
}
