import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  ORDER_DESK_READER,
  type DeskRow,
  type OrderDeskReader,
} from '../../domain/order-desk.reader.port.js';
import { chatOrderFrom, type ChatOrderResult } from '../support/chat-order.js';
import { DescribeOrderLinesUseCase } from './describe-order-lines.use-case.js';

export const CHAT_ORDERS_LIMIT = 5;
// Cuántas filas se leen del teléfono antes de filtrar: la búsqueda por dígitos también acepta números que
// lo contienen, y el filtro exacto se hace después.
const SCAN_SIZE = 50;
const MIN_PHONE_DIGITS = 5;
const OPEN = new Set(['RESERVING', 'RESERVED', 'CONFIRMING', 'PAID']);

// Un pedido cuenta si está abierto o pagado, o si venció con un pago ya anotado.
const counts = (row: DeskRow): boolean =>
  OPEN.has(row.status) || (row.status === 'EXPIRED' && row.paymentClaimedAt !== null);

// Los pedidos más nuevos de un teléfono para el agente (sales-agent D9): hasta 5, abiertos o pagados, o
// vencidos con pago anotado. Devuelve la vista del chat, sin `id`, teléfono ni nombres.
@Injectable()
export class ListChatOrdersUseCase implements UseCase<
  { readonly phone: string },
  ChatOrderResult[]
> {
  constructor(
    @Inject(ORDER_DESK_READER) private readonly desk: OrderDeskReader,
    private readonly describeLines: DescribeOrderLinesUseCase
  ) {}

  async execute(query: { readonly phone: string }): Promise<ChatOrderResult[]> {
    const digits = query.phone.replace(/\D/g, '');
    if (digits.length < MIN_PHONE_DIGITS) return [];
    const filter = {
      ...{ group: 'all' as const, onlyPaid: false, delivery: null, page: 1, pageSize: SCAN_SIZE },
      search: { kind: 'phone' as const, digits },
    };
    const { rows } = await this.desk.list(filter);
    const mine = rows.filter((row) => row.customerPhone === query.phone && counts(row));
    const newest = mine.slice(0, CHAT_ORDERS_LIMIT);
    const described = await this.describeLines.execute(newest.flatMap((row) => row.lines));
    return newest.map((row) => chatOrderFrom(row, described));
  }
}
