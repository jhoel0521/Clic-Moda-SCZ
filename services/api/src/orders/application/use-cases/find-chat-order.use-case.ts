import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import { ORDER_DESK_READER, type OrderDeskReader } from '../../domain/order-desk.reader.port.js';
import { OrderCode } from '../../domain/value-objects/order-code.vo.js';
import { chatOrderFrom, type ChatOrderResult } from '../support/chat-order.js';
import { DescribeOrderLinesUseCase } from './describe-order-lines.use-case.js';

// El pedido de un código que pide la clienta de un chat (sales-agent D9). Un código que no se lee, uno que
// no existe y uno de otro teléfono dan el mismo `null`: no se dice que el pedido existe. Vale para pedidos
// de cualquier origen y no escribe nada.
@Injectable()
export class FindChatOrderUseCase implements UseCase<
  { readonly code: string; readonly phone: string },
  ChatOrderResult | null
> {
  constructor(
    @Inject(ORDER_DESK_READER) private readonly desk: OrderDeskReader,
    private readonly describeLines: DescribeOrderLinesUseCase
  ) {}

  async execute(query: { readonly code: string; readonly phone: string }) {
    const code = OrderCode.parse(query.code);
    if (!code) return null;
    const filter = {
      ...{ group: 'all' as const, onlyPaid: false, delivery: null, page: 1, pageSize: 1 },
      search: { kind: 'code' as const, number: code.toNumber() },
    };
    const { rows } = await this.desk.list(filter);
    const row = rows.find((candidate) => candidate.customerPhone === query.phone);
    if (!row) return null;
    return chatOrderFrom(row, await this.describeLines.execute(row.lines));
  }
}
