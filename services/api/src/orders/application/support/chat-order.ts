import type { AccountOrderRow } from '../../domain/account-orders.reader.port.js';
import type { DescribedLine } from '../dtos/order.dtos.js';
import type { PublicOrderLineResult, PublicOrderResult } from '../dtos/public-order.dtos.js';
import { publicOrderBody } from './public-order.js';

// La línea de un pedido tal como la ve el agente (sales-agent D9): sin foto.
export type ChatOrderLineResult = Omit<PublicOrderLineResult, 'photo'>;

// El pedido tal como lo ve el agente: la vista pública sin su `id` ni su `linkCode` (los dos abren el
// pedido web) y sin fotos. Nunca lleva teléfono, nombres, `customerId` ni dirección (D8).
export type ChatOrderResult = Omit<PublicOrderResult, 'id' | 'linkCode' | 'lines'> & {
  readonly lines: readonly ChatOrderLineResult[];
};

function chatLine(line: PublicOrderLineResult): ChatOrderLineResult {
  const { lineNo, productName, slug, size, color, sku, units, priceCents, status } = line;
  return { lineNo, productName, slug, size, color, sku, units, priceCents, status };
}

// Copia campo por campo desde la vista pública: un dato nuevo de la vista no aparece solo aquí.
export function chatOrderFrom(
  row: Omit<AccountOrderRow, 'linkCode'>,
  descriptions: ReadonlyMap<string, DescribedLine>
): ChatOrderResult {
  const view = publicOrderBody(row, descriptions);
  const { code, status, deliveryMode, deliveryStatus, totalCents, expiresAt, createdAt } = view;
  return {
    ...{ code, status, deliveryMode, deliveryStatus, totalCents, expiresAt, createdAt },
    lines: view.lines.map(chatLine),
  };
}
