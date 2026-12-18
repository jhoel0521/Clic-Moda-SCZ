import type { AccountOrderRow } from '../../domain/account-orders.reader.port.js';
import type { OrderRefund } from '../../domain/entities/order-refund.js';
import type { DeskRowLine } from '../../domain/order-desk.reader.port.js';
import { OrderCode } from '../../domain/value-objects/order-code.vo.js';
import type { DescribedLine, OrderLineResult, OrderResult } from '../dtos/order.dtos.js';
import type {
  PublicOrderLineResult,
  PublicOrderResult,
  PublicOrderView,
  PublicRefundResult,
} from '../dtos/public-order.dtos.js';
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

// Lo que una devolución del pedido deja ver a la clienta: su estado, y lo devuelto y cuándo solo si ya se
// devolvió. Lo que la vista pública lee de cada una; nada más.
export type PublicRefundSource = Pick<OrderRefund, 'no' | 'status' | 'returnedCents' | 'doneAt'>;

// Las devoluciones de la vista pública, en orden de `no` y sin las `VOID`, copiadas clave por clave: sin
// motivo, medio, notas ni personas (order-refunds D4).
export function publicRefunds(refunds: readonly PublicRefundSource[]): PublicRefundResult[] {
  return [...refunds]
    .sort((a, b) => a.no - b.no)
    .flatMap((refund): PublicRefundResult[] => {
      if (refund.status === 'DUE') return [{ status: 'DUE', cents: null, at: null }];
      if (refund.status !== 'DONE') return [];
      return [{ status: 'DONE', cents: refund.returnedCents, at: refund.doneAt }];
    });
}

// La vista pública del pedido: la misma lista blanca que `publicOrderFrom` (D5), más sus devoluciones
// (order-refunds D4). Un pedido recién creado las recibe vacías.
export function toPublicOrder(
  order: OrderResult,
  descriptions: ReadonlyMap<string, DescribedLine>,
  refunds: readonly PublicRefundSource[]
): PublicOrderView {
  const { id, number, linkCode, status, deliveryMode, deliveryStatus, createdAt, lines } = order;
  const expiresAt = earliestActiveExpiry(lines);
  const view = publicOrderFrom(
    {
      ...{ id, number, linkCode, status, deliveryMode, deliveryStatus },
      createdAt,
      expiresAt,
      lines,
    },
    descriptions
  );
  return { ...view, refunds: publicRefunds(refunds) };
}
