import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  OrderNotFoundError,
  OrderTransitionConflictError,
} from '../../domain/errors/order.errors.js';
import { ORDER_DESK_READER, type OrderDeskReader } from '../../domain/order-desk.reader.port.js';
import { ORDERS_REPOSITORY, type OrdersRepository } from '../../domain/orders.repository.port.js';
import { toOrderResult, type OrderResult } from '../dtos/order.dtos.js';
import {
  ORDER_RESERVATIONS,
  type OrderReservationsPort,
} from '../ports/order-reservations.port.js';
import { isOrderId } from './reconcile-order.use-case.js';

export interface ChatOrdersCommand {
  // WhatsApp de la clienta en E.164.
  readonly phone: string;
}

const MAX_ORDERS = 50;

// Los pedidos `RESERVED` de un teléfono: lo único que «en cobro» alarga desde un chat.
async function reservedOrderIds(desk: OrderDeskReader, phone: string): Promise<string[]> {
  const digits = phone.replace(/\D/g, '');
  const { rows } = await desk.list({
    ...{ group: 'awaiting', onlyPaid: false, delivery: null },
    ...{ search: { kind: 'phone', digits }, page: 1, pageSize: MAX_ORDERS },
  });
  return rows
    .filter((row) => row.status === 'RESERVED' && row.customerPhone === phone)
    .map((row) => row.id);
}

// Aplica una escritura de «en cobro» a cada pedido `RESERVED` del teléfono y suma las reservas que
// cambió. Las `FROZEN` de una venta retenida no entran: inventario solo toca `ACTIVE`.
async function forEachReserved(
  desk: OrderDeskReader,
  phone: string,
  write: (orderId: string) => Promise<number>
): Promise<number> {
  let changed = 0;
  for (const orderId of await reservedOrderIds(desk, phone)) changed += await write(orderId);
  return changed;
}

// Una persona toma el caso de la clienta: alarga las reservas de sus pedidos `RESERVED`.
@Injectable()
export class HoldChatOrdersUseCase implements UseCase<ChatOrdersCommand, number> {
  constructor(
    @Inject(ORDER_DESK_READER) private readonly desk: OrderDeskReader,
    @Inject(ORDER_RESERVATIONS) private readonly reservations: OrderReservationsPort
  ) {}

  execute({ phone }: ChatOrdersCommand): Promise<number> {
    return forEachReserved(this.desk, phone, (id) => this.reservations.holdForCollection(id));
  }
}

// El caso se devolvió o se cerró: las reservas tomadas vuelven al plazo normal.
@Injectable()
export class ReleaseChatOrdersHoldUseCase implements UseCase<ChatOrdersCommand, number> {
  constructor(
    @Inject(ORDER_DESK_READER) private readonly desk: OrderDeskReader,
    @Inject(ORDER_RESERVATIONS) private readonly reservations: OrderReservationsPort
  ) {}

  execute({ phone }: ChatOrdersCommand): Promise<number> {
    return forEachReserved(this.desk, phone, (id) => this.reservations.releaseCollectionHold(id));
  }
}

// Llegó un adjunto de la clienta: una prórroga corta por reserva.
@Injectable()
export class ExtendChatOrdersForAttachmentUseCase implements UseCase<ChatOrdersCommand, number> {
  constructor(
    @Inject(ORDER_DESK_READER) private readonly desk: OrderDeskReader,
    @Inject(ORDER_RESERVATIONS) private readonly reservations: OrderReservationsPort
  ) {}

  execute({ phone }: ChatOrdersCommand): Promise<number> {
    return forEachReserved(this.desk, phone, (id) => this.reservations.extendForAttachment(id));
  }
}

export interface HoldOrderCommand {
  readonly orderId: string;
}

// «Comprobante recibido» sobre un pedido: solo uno `RESERVED`; otro estado es un conflicto.
@Injectable()
export class HoldOrderForCollectionUseCase implements UseCase<HoldOrderCommand, OrderResult> {
  constructor(
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepository,
    @Inject(ORDER_RESERVATIONS) private readonly reservations: OrderReservationsPort
  ) {}

  async execute({ orderId }: HoldOrderCommand): Promise<OrderResult> {
    if (!isOrderId(orderId)) throw new OrderNotFoundError();
    const order = await this.orders.findById(orderId);
    if (!order) throw new OrderNotFoundError();
    if (order.status !== 'RESERVED') throw new OrderTransitionConflictError();
    await this.reservations.holdForCollection(order.id);
    return toOrderResult(order, await this.reservations.listByHolder(order.id));
  }
}
