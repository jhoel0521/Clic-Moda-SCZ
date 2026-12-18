import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  FieldValidationError,
  type FieldIssue,
} from '../../../shared/domain/errors/domain.error.js';
import type { Order } from '../../domain/entities/order.entity.js';
import type { DeliveryInput } from '../../domain/entities/order-delivery.js';
import { OrderNotFoundError } from '../../domain/errors/order.errors.js';
import { ORDERS_REPOSITORY, type OrdersRepository } from '../../domain/orders.repository.port.js';
import { DeliveryAddress } from '../../domain/value-objects/delivery-address.vo.js';
import { DestinationCity } from '../../domain/value-objects/destination-city.vo.js';
import { DispatchText, RECIPIENT_NAME_MAX } from '../../domain/value-objects/dispatch-text.vo.js';
import { DELIVERY_MODES, type DeliveryMode } from '../../domain/value-objects/order-values.js';
import { PickupTime } from '../../domain/value-objects/pickup-time.vo.js';
import { RecipientPhone } from '../../domain/value-objects/recipient-phone.vo.js';
import type { DeliveryResult, SetDeliveryCommand } from '../dtos/delivery.dtos.js';
import {
  ORDER_RESERVATIONS,
  type OrderReservationsPort,
} from '../ports/order-reservations.port.js';
import { raiseIfRefused } from '../support/delivery-refusals.js';
import { deliveryResultOf } from '../support/delivery-result.js';
import { mergeIssues, parseInstant, raiseIfInvalid } from '../support/dispatch-input.js';
import { isOrderId } from './reconcile-order.use-case.js';

const MODE_MESSAGE = 'La modalidad debe ser DELIVERY, PICKUP o TERMINAL';
const MESSAGES: Readonly<Record<string, string>> = {
  address: 'La dirección de entrega debe tener de 5 a 300 caracteres',
  city: 'Escribe la ciudad de destino (de 2 a 60 caracteres)',
  recipientName: 'Escribe quién recibe (de 1 a 80 caracteres)',
  recipientPhone: 'El teléfono de quien recibe debe llevar el código de país, como +59170000000',
  pickupAt: 'La cita debe ser de 8:00 a 22:00 (hora de La Paz), no pasada y dentro de 14 días',
};

// Lo que la forma saca del comando: el dato ya limpio de cada campo y los errores que no lanzan todavía.
interface Shape {
  readonly input: DeliveryInput;
  readonly issues: FieldIssue[];
}

const isMode = (raw: string | null | undefined): raw is DeliveryMode =>
  typeof raw === 'string' && (DELIVERY_MODES as readonly string[]).includes(raw);

const issueOf = (field: string): FieldIssue => ({ field, message: MESSAGES[field] as string });

// Un dato de la entrega: `undefined` no se toca, `null` borra y un texto se limpia con `parse`. Si el texto
// no vale, el error queda anotado y el dato se deja sin tocar, para que el dominio no lo dé por borrado.
function sent<V>(
  raw: string | null | undefined,
  parse: (raw: string) => V | null,
  field: string,
  issues: FieldIssue[]
): V | null | undefined {
  if (raw === undefined || raw === null) return raw;
  const parsed = parse(raw);
  if (parsed === null) issues.push(issueOf(field));
  return parsed ?? undefined;
}

const parsePickup = (raw: string, now: Date): PickupTime | null =>
  PickupTime.parse(parseInstant(raw), now);

// Solo se mira la forma de lo que el modo usa: `address` con `DELIVERY`, `city` con `TERMINAL` y `pickupAt`
// con `PICKUP`. Quién recibe y su teléfono valen en los tres modos.
function shapeOf(command: SetDeliveryCommand, mode: DeliveryMode, now: Date): Shape {
  const issues: FieldIssue[] = [];
  const name = (raw: string) => DispatchText.parse(raw, RECIPIENT_NAME_MAX);
  const input: DeliveryInput = {
    mode,
    recipientName: sent(command.recipientName, name, 'recipientName', issues),
    recipientPhone: sent(command.recipientPhone, RecipientPhone.parse, 'recipientPhone', issues),
  };
  if (mode === 'DELIVERY') {
    input.address = sent(command.address, DeliveryAddress.parse, 'address', issues);
  }
  if (mode === 'TERMINAL') input.city = sent(command.city, DestinationCity.parse, 'city', issues);
  if (mode === 'PICKUP') {
    input.pickupAt = sent(command.pickupAt, (raw) => parsePickup(raw, now), 'pickupAt', issues);
  }
  return { input, issues };
}

// Cambia la modalidad y los datos de la entrega (D1, D5). Lo ausente no se toca y null borra. Guarda en un
// solo `modify`; en el orden de D5: 404 de Despacho, un solo 422 con los errores de forma y los del dominio
// (uno por campo) y 409. El 422 se lanza dentro de `modify`, así que no se guarda nada.
@Injectable()
export class SetDeliveryUseCase implements UseCase<SetDeliveryCommand, DeliveryResult> {
  constructor(
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepository,
    @Inject(ORDER_RESERVATIONS) private readonly reservations: OrderReservationsPort,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(command: SetDeliveryCommand): Promise<DeliveryResult> {
    if (!isOrderId(command.orderId)) throw new OrderNotFoundError();
    if (!isMode(command.deliveryMode)) {
      throw new FieldValidationError([{ field: 'deliveryMode', message: MODE_MESSAGE }]);
    }
    const now = this.clock.now();
    const shape = shapeOf(command, command.deliveryMode, now);
    const apply = (order: Order) => this.apply(order, command, shape, now);
    const { order, result } = await this.orders.modify(command.orderId, apply, now);
    raiseIfRefused(result);
    return deliveryResultOf(order, this.reservations);
  }

  private apply(
    order: Order,
    command: SetDeliveryCommand,
    { input, issues }: Shape,
    now: Date
  ): 'DONE' | 'CONFLICT' | 'NOT_FOUND' {
    if (command.onlyPaid && order.status !== 'PAID') return 'NOT_FOUND';
    const { result, fields } = order.setDelivery(input, command.by, now);
    raiseIfInvalid(mergeIssues(issues, fields.map(issueOf)));
    return result === 'INVALID' ? 'CONFLICT' : result;
  }
}
