import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import type { ChatOrderResult } from '../../../orders/application/support/chat-order.js';
import { FindChatOrderUseCase } from '../../../orders/application/use-cases/find-chat-order.use-case.js';
import { ListChatOrdersUseCase } from '../../../orders/application/use-cases/list-chat-orders.use-case.js';
import { PlaceOrderUseCase } from '../../../orders/application/use-cases/place-order.use-case.js';
import { ReadCartUseCase } from '../../../orders/application/use-cases/read-cart.use-case.js';
import {
  CartCodeConsumedError,
  CartCodeExpiredError,
  CartCodeNotFoundError,
  InvalidCartCodeError,
  PairLimitExceededError,
} from '../../../orders/domain/errors/order.errors.js';
import type {
  HoldFailure,
  HoldOutcome,
  HoldRequest,
  OrderLookup,
} from '../../application/ports/order-lookup.port.js';
import type { AvailabilityState, CartView, OrderView } from '../../domain/tool-results.js';

// Cada error del pedido que el agente cuenta como «no se pudo apartar», con su motivo.
const FAILURES: readonly [new (...args: never[]) => Error, HoldFailure][] = [
  [PairLimitExceededError, 'PAIR_LIMIT'],
  [CartCodeNotFoundError, 'CART_INVALID'],
  [CartCodeExpiredError, 'CART_INVALID'],
  [CartCodeConsumedError, 'CART_INVALID'],
  [InvalidCartCodeError, 'CART_INVALID'],
  [FieldValidationError, 'CART_INVALID'],
];

const SKU_IDS = `SELECT lower(v.sku::text) AS sku, v.id FROM product_variants v
  WHERE lower(v.sku::text) = ANY($1)`;

// Hasta 3 unidades quedan «pocas», como en el catálogo público.
const stateOf = (available: number): AvailabilityState =>
  available <= 0 ? 'out' : available <= 3 ? 'low' : 'in_stock';

function viewOf(order: ChatOrderResult): OrderView {
  return {
    ...{ code: order.code, status: order.status, totalCents: order.totalCents },
    expiresAt: order.expiresAt?.toISOString() ?? null,
    lines: order.lines.map((line) => {
      const { productName, size, color, sku, units, priceCents } = line;
      return { productName, size, color, sku, units, priceCents };
    }),
  };
}

// Los pedidos y carritos como los lee y escribe el agente (D5), sobre los casos de uso exportados de
// `orders`. Solo conoce el teléfono de la conversación; el SKU se traduce a variante con una lectura.
@Injectable()
export class OrderLookupAdapter implements OrderLookup {
  constructor(
    private readonly findOrder: FindChatOrderUseCase,
    private readonly listOrders: ListChatOrdersUseCase,
    private readonly readCart: ReadCartUseCase,
    private readonly placeOrder: PlaceOrderUseCase,
    private readonly dataSource: DataSource
  ) {}

  async find(code: string, phone: string): Promise<OrderView | null> {
    const order = await this.findOrder.execute({ code, phone });
    return order ? viewOf(order) : null;
  }

  async list(phone: string): Promise<OrderView[]> {
    return (await this.listOrders.execute({ phone })).map(viewOf);
  }

  async cart(code: string): Promise<CartView | null> {
    const cart = await this.readCart.execute(code);
    if (cart.status !== 'VALID') return null;
    const lines = cart.lines.map((line) => {
      const { productName, size, color, sku, units, priceCents, available } = line;
      return { productName, size, color, sku, units, priceCents, availability: stateOf(available) };
    });
    return { code: cart.code, totalCents: cart.totalCents, lines };
  }

  async hold(request: HoldRequest): Promise<HoldOutcome> {
    try {
      const lines = await this.variantLines(request);
      if (lines === 'UNKNOWN') return { held: false, reason: 'CART_INVALID' };
      const placed = await this.placeOrder.execute(this.command(request, lines));
      if (placed.order.status === 'REJECTED') return { held: false, reason: 'NO_STOCK' };
      const order = await this.findOrder.execute({ code: placed.order.code, phone: request.phone });
      if (!order) return { held: false, reason: 'NO_STOCK' };
      // Solo `RESERVED` es un par apartado: `RESERVING` sigue en la cola y un pedido cerrado no apartó nada.
      if (order.status === 'RESERVED') return { held: true, order: viewOf(order) };
      if (order.status === 'RESERVING')
        return { held: false, reason: 'PENDING', order: viewOf(order) };
      return { held: false, reason: 'NO_STOCK' };
    } catch (error) {
      const failure = FAILURES.find(([type]) => error instanceof type);
      if (failure) return { held: false, reason: failure[1] };
      throw error;
    }
  }

  private command(request: HoldRequest, lines: { variantId: string; units: number }[] | null) {
    return {
      ...{ source: 'AGENT' as const, customer: { phone: request.phone, name: request.name } },
      ...{ cartCode: request.cartCode, lines, deliveryMode: 'PICKUP', ref: null },
      ...{ recipientName: null, idempotencyKey: request.key, createdBy: null },
    };
  }

  // Las líneas por SKU pasan a variantes; `null` si el pedido sale de un carrito; `UNKNOWN` si falta un SKU.
  private async variantLines(
    request: HoldRequest
  ): Promise<{ variantId: string; units: number }[] | null | 'UNKNOWN'> {
    if (request.cartCode !== null) return null;
    const wanted = request.lines ?? [];
    const rows: { sku: string; id: string }[] = await this.dataSource.query(SKU_IDS, [
      wanted.map((line) => line.sku.toLowerCase()),
    ]);
    const ids = new Map(rows.map((row) => [row.sku, row.id]));
    const lines = wanted.map((line) => ({
      variantId: ids.get(line.sku.toLowerCase()),
      units: line.units,
    }));
    const known = lines.every((line) => line.variantId !== undefined);
    return known && lines.length > 0
      ? (lines as { variantId: string; units: number }[])
      : 'UNKNOWN';
  }
}
