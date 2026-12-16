import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  FieldValidationError,
  type FieldIssue,
} from '../../../shared/domain/errors/domain.error.js';
import type { Order } from '../../domain/entities/order.entity.js';
import {
  OrderNotFoundError,
  OrderTransitionConflictError,
} from '../../domain/errors/order.errors.js';
import { ORDERS_REPOSITORY, type OrdersRepository } from '../../domain/orders.repository.port.js';
import { DeliveryAddress } from '../../domain/value-objects/delivery-address.vo.js';
import { DELIVERY_MODES, type DeliveryMode } from '../../domain/value-objects/order-values.js';
import type { DeliveryResult, SetDeliveryCommand } from '../dtos/delivery.dtos.js';
import {
  ORDER_RESERVATIONS,
  type OrderReservationsPort,
} from '../ports/order-reservations.port.js';
import { deliveryResultOf } from '../support/delivery-result.js';
import { isOrderId } from './reconcile-order.use-case.js';

const MODE_MESSAGE = 'La modalidad debe ser DELIVERY o PICKUP';
const ADDRESS_MESSAGE = 'Escribe la dirección de entrega (de 5 a 300 caracteres)';

// Lo que la validación saca del comando: la modalidad y, a domicilio, la dirección ya limpia.
interface Checked {
  readonly mode: DeliveryMode;
  readonly address: DeliveryAddress | null;
}

const isMode = (raw: string | null): raw is DeliveryMode =>
  raw !== null && (DELIVERY_MODES as readonly string[]).includes(raw);

// Cambia la modalidad y la dirección de entrega (D3). Valida antes de tocar nada y guarda en un solo
// `modify`. De recojo no mira `address`: queda nula.
@Injectable()
export class SetDeliveryUseCase implements UseCase<SetDeliveryCommand, DeliveryResult> {
  constructor(
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepository,
    @Inject(ORDER_RESERVATIONS) private readonly reservations: OrderReservationsPort,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(command: SetDeliveryCommand): Promise<DeliveryResult> {
    if (!isOrderId(command.orderId)) throw new OrderNotFoundError();
    const { mode, address } = this.validate(command);
    const now = this.clock.now();
    const apply = (order: Order) => this.apply(order, command.onlyPaid, [mode, address], now);
    const { order, result } = await this.orders.modify(command.orderId, apply, now);
    if (result === 'NOT_FOUND') throw new OrderNotFoundError();
    if (result === 'CONFLICT') throw new OrderTransitionConflictError();
    return deliveryResultOf(order, this.reservations);
  }

  // Los problemas de la modalidad y de la dirección salen juntos.
  private validate(command: SetDeliveryCommand): Checked {
    const issues: FieldIssue[] = [];
    const mode = isMode(command.deliveryMode) ? command.deliveryMode : null;
    if (mode === null) issues.push({ field: 'deliveryMode', message: MODE_MESSAGE });
    const address = mode === 'DELIVERY' ? DeliveryAddress.parse(command.address) : null;
    if (mode === 'DELIVERY' && address === null)
      issues.push({ field: 'address', message: ADDRESS_MESSAGE });
    if (issues.length > 0) throw new FieldValidationError(issues);
    return { mode: mode as DeliveryMode, address };
  }

  private apply(
    order: Order,
    onlyPaid: boolean,
    [mode, address]: readonly [DeliveryMode, DeliveryAddress | null],
    now: Date
  ): 'DONE' | 'CONFLICT' | 'NOT_FOUND' {
    if (onlyPaid && order.status !== 'PAID') return 'NOT_FOUND';
    return order.setDelivery(mode, address, now);
  }
}
