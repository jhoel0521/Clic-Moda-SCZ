import type { AccountOrderRow } from '../../domain/account-orders.reader.port.js';
import type { DeskRowLine } from '../../domain/order-desk.reader.port.js';
import { OrderCode } from '../../domain/value-objects/order-code.vo.js';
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

function publicLine(line: DeskRowLine, described: DescribedLine | undefined) {
  const { lineNo, sku, units, priceCents, status } = line;
  const text = described ?? { productName: sku, slug: null, size: null, color: null, photo: null };
  const { productName, slug, size, color } = text;
  return {
    ...{ lineNo, productName, slug, size, color, sku, units, priceCents, status },
    photo: publicPhoto(text.photo),
  } satisfies PublicOrderLineResult;
}

// La fila sin el código de enlace: lo que comparten la vista pública y la del agente de ventas, que
// nunca recibe el código (D8).
export type PublicOrderBody = Omit<PublicOrderResult, 'linkCode'>;

// La vista pública sin el código de enlace: copia campo por campo, de modo que un dato nuevo de la fila
// no aparezca solo en la respuesta (D5, D11). El total es la suma de unidades por precio.
export function publicOrderBody(
  row: Omit<AccountOrderRow, 'linkCode'>,
  descriptions: ReadonlyMap<string, DescribedLine>
): PublicOrderBody {
  const { id, status, deliveryMode, deliveryStatus, createdAt, expiresAt } = row;
  const totalCents = row.lines.reduce((sum, line) => sum + line.units * line.priceCents, 0);
  return {
    ...{ id, code: OrderCode.fromNumber(row.number).toString(), status, deliveryMode },
    ...{ deliveryStatus, totalCents, expiresAt, createdAt },
    lines: row.lines.map((line) => publicLine(line, descriptions.get(line.variantId))),
  };
}

// La vista pública de un pedido leído como fila, con su código de enlace (D5, D8, D11).
export function publicOrderFrom(
  row: AccountOrderRow,
  descriptions: ReadonlyMap<string, DescribedLine>
): PublicOrderResult {
  return { ...publicOrderBody(row, descriptions), linkCode: row.linkCode };
}

// La vista pública del pedido: la misma lista blanca que `publicOrderFrom` (D5).
export function toPublicOrder(
  order: OrderResult,
  descriptions: ReadonlyMap<string, DescribedLine>
): PublicOrderResult {
  const { id, number, linkCode, status, deliveryMode, deliveryStatus, createdAt, lines } = order;
  const expiresAt = earliestActiveExpiry(lines);
  return publicOrderFrom(
    {
      ...{ id, number, linkCode, status, deliveryMode, deliveryStatus },
      createdAt,
      expiresAt,
      lines,
    },
    descriptions
  );
}
