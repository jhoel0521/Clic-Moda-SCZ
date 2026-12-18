import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  FieldValidationError,
  type FieldIssue,
} from '../../../shared/domain/errors/domain.error.js';
import { CartCode } from '../../domain/value-objects/cart-code.vo.js';
import { OrderLinkCode } from '../../domain/value-objects/order-link-code.vo.js';
import { Order } from '../../domain/entities/order.entity.js';
import { CARTS_REPOSITORY, type CartsRepository } from '../../domain/carts.repository.port.js';
import {
  CartCodeConsumedError,
  CartCodeExpiredError,
  CartCodeNotFoundError,
  InvalidCartCodeError,
} from '../../domain/errors/order.errors.js';
import { ORDERS_REPOSITORY, type OrdersRepository } from '../../domain/orders.repository.port.js';
import type { DeliveryMode } from '../../domain/value-objects/order-values.js';
import { Ref } from '../../domain/value-objects/ref.vo.js';
import type { PlaceOrderCommand, PlaceOrderLine, PlaceOrderResult } from '../dtos/order.dtos.js';
import { toOrderResult } from '../dtos/order.dtos.js';
import {
  CATALOG_PRICING,
  type CatalogPricingPort,
  type VariantPricing,
} from '../ports/catalog-pricing.port.js';
import {
  CUSTOMER_DIRECTORY,
  type CustomerDirectoryPort,
} from '../ports/customer-directory.port.js';
import {
  ORDER_RESERVATIONS,
  type OrderReservationsPort,
} from '../ports/order-reservations.port.js';
import { ORDER_SETTINGS, type OrderSettings } from '../ports/order-settings.js';
import { SETTLE_WAITER, type SettleWaiterPort } from '../ports/settle-waiter.port.js';
import { requestHashOf, validatePlaceOrder } from '../support/order-request.js';

// Una línea ya con el precio y la variante que el catálogo leyó.
// De dónde salen las líneas y el `ref` del pedido: el carrito (si llegó código) o el comando.
interface LineSource {
  readonly cartCode: CartCode | null;
  readonly lines: readonly PlaceOrderLine[];
  readonly ref: string | null;
  readonly field: 'lines' | 'cartLines';
}

interface PricedLine extends PlaceOrderLine {
  readonly pricing: VariantPricing;
}

// Crea un pedido (D8). Cada paso es una función privada: valida, registra a la clienta, lee los
// precios, crea el pedido con sus guardas y espera a que salga de `RESERVING` (D7).
@Injectable()
export class PlaceOrderUseCase implements UseCase<PlaceOrderCommand, PlaceOrderResult> {
  constructor(
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepository,
    @Inject(CARTS_REPOSITORY) private readonly carts: CartsRepository,
    @Inject(CUSTOMER_DIRECTORY) private readonly directory: CustomerDirectoryPort,
    @Inject(CATALOG_PRICING) private readonly pricing: CatalogPricingPort,
    @Inject(ORDER_RESERVATIONS) private readonly reservations: OrderReservationsPort,
    @Inject(SETTLE_WAITER) private readonly waiter: SettleWaiterPort,
    @Inject(CLOCK) private readonly clock: ClockPort,
    @Inject(ORDER_SETTINGS) private readonly settings: OrderSettings
  ) {}

  async execute(command: PlaceOrderCommand): Promise<PlaceOrderResult> {
    this.validate(command);
    const replayed = await this.replay(command);
    if (replayed) return replayed;
    const source = await this.readSource(command);
    const customerId = await this.register(command);
    const priced = await this.price(source);
    const created = await this.create(command, customerId, source, priced);
    return this.settle(command, created);
  }

  // Paso 1: lo que no necesita leer nada.
  private validate(command: PlaceOrderCommand): void {
    const { cartMaxLines, cartMaxUnits } = this.settings;
    validatePlaceOrder(command, { cartMaxLines, cartMaxUnits });
  }

  // Paso 2: la clave ya usada con el mismo contenido devuelve su pedido, sin registrar a la clienta ni
  // llamar a `create`; con otro contenido el repositorio lanza el conflicto.
  private async replay(command: PlaceOrderCommand): Promise<PlaceOrderResult | null> {
    const key = command.idempotencyKey as string;
    const existing = await this.orders.findByIdempotencyKey(key, requestHashOf(command));
    return existing ? this.settle(command, { order: existing, replayed: true }) : null;
  }

  // Paso 3: si llegó código, lee el carrito antes de registrar a la clienta. Un código mal formado, que
  // no existe, venció o ya se consumió lanza su error; si sirve, el `ref` del carrito manda.
  private async readSource(command: PlaceOrderCommand): Promise<LineSource> {
    if (command.cartCode === null) {
      return { cartCode: null, lines: command.lines ?? [], ref: command.ref, field: 'lines' };
    }
    const cartCode = parseCode(command.cartCode);
    const cart = await this.carts.findByCode(cartCode);
    if (!cart) throw new CartCodeNotFoundError();
    const status = cart.statusAt(this.clock.now());
    if (status === 'EXPIRED') throw new CartCodeExpiredError();
    if (status === 'CONSUMED') throw new CartCodeConsumedError();
    const ref = cart.ref?.value ?? command.ref;
    return { cartCode, lines: cart.lines, ref, field: 'cartLines' };
  }

  // Paso 4: registra a la clienta (idempotente, en su propia transacción).
  private register(command: PlaceOrderCommand): Promise<string> {
    return this.directory.register(command.customer.phone, command.customer.name);
  }

  // Paso 5: lee precios y publicación. Una variante ausente, inactiva o no publicada da 422.
  private async price(source: LineSource): Promise<PricedLine[]> {
    const { lines, field } = source;
    const found = await this.pricing.price(lines.map((line) => line.variantId));
    const issues: FieldIssue[] = [];
    const priced: PricedLine[] = [];
    lines.forEach((line, index) => {
      const pricing = found.get(line.variantId);
      if (pricing?.published) priced.push({ ...line, pricing });
      else issues.push(unavailable(`${field}[${index}].variantId`));
    });
    if (issues.length > 0) throw new FieldValidationError(issues);
    return priced;
  }

  // Paso 6: arma el pedido y lo crea con sus guardas. El tope por teléfono vale para todo origen salvo `STAFF`; el global de la web, solo para `WEB`.
  private async create(
    command: PlaceOrderCommand,
    customerId: string,
    source: LineSource,
    priced: PricedLine[]
  ) {
    const now = this.clock.now();
    const order = this.build(command, customerId, source, priced, now);
    const guard = {
      idempotency: { key: command.idempotencyKey as string, requestHash: requestHashOf(command) },
      pairLimit: command.source === 'STAFF' ? null : this.settings.maxPairsPerCustomer,
      account: this.accountGuard(command),
      webHoldLimit: command.source === 'WEB' ? this.settings.webHoldPairsLimit : null,
      cartCode: source.cartCode,
    };
    return this.orders.create(order, guard, now);
  }

  // El tope de pares de la cuenta vale solo para un pedido `WEB` hecho con sesión (D11).
  private accountGuard(command: PlaceOrderCommand) {
    if (command.source !== 'WEB' || !command.accountId) return null;
    return { id: command.accountId, pairLimit: this.settings.maxPairsPerCustomer };
  }

  private build(
    command: PlaceOrderCommand,
    customerId: string,
    lineSource: LineSource,
    priced: PricedLine[],
    now: Date
  ) {
    const lines = priced.map((line, index) => ({
      ...{ lineNo: index + 1, variantId: line.variantId, units: line.units },
      ...{ sku: line.pricing.sku, priceCents: line.pricing.priceCents },
      reservationId: randomUUID(),
    }));
    const { source, recipientName, createdBy } = command;
    const ref = lineSource.ref === null ? null : Ref.of(lineSource.ref);
    const deliveryMode = command.deliveryMode as DeliveryMode;
    const input = { id: randomUUID(), customerId, source, deliveryMode, ref, recipientName };
    const linkCode = OrderLinkCode.generate();
    return Order.place(
      { ...input, cartCode: lineSource.cartCode, linkCode, createdBy, lines },
      now
    );
  }

  // Espera hasta salir de `RESERVING` (como mucho `settleWaitMs`), lee las reservas y arma el resultado.
  private async settle(
    command: PlaceOrderCommand,
    created: { order: Order; replayed: boolean }
  ): Promise<PlaceOrderResult> {
    const { settleWaitMs } = this.settings;
    const wait = Math.min(command.maxWaitMs ?? settleWaitMs, settleWaitMs);
    const waited = await this.waiter.waitUntil(
      created.order.id,
      (status) => status !== 'RESERVING',
      wait
    );
    const snapshots = await this.reservations.listByHolder(waited.id);
    return { order: toOrderResult(waited, snapshots), replayed: created.replayed };
  }
}

const unavailable = (field: string): FieldIssue => ({
  field,
  message: 'La variante no existe o no está disponible',
});

// Un código que `CartCode.parse` no acepta se trata como inexistente, sin leer la base.
function parseCode(raw: string): CartCode {
  try {
    return CartCode.parse(raw);
  } catch (error) {
    if (error instanceof InvalidCartCodeError) throw new CartCodeNotFoundError();
    throw error;
  }
}
