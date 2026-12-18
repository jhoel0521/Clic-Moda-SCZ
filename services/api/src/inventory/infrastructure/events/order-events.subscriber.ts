import { Injectable } from '@nestjs/common';
import type {
  DomainEventRecord,
  EventSubscriber,
} from '../../../shared/application/events/event.types.js';
import { EventSubscriberRegistry } from '../../../shared/application/events/event-subscriber.registry.js';
import type { ReservationCommandRequest } from '../../application/dtos/reservation.dtos.js';
import { EnqueueOrderReturnUseCase } from '../../application/use-cases/enqueue-order-return.use-case.js';
import { EnqueueReservationCommandUseCase } from '../../application/use-cases/enqueue-reservation-command.use-case.js';
import {
  OrderEventReader,
  type LineRefView,
  type OrderEventView,
  type ReservationRefView,
} from './order-event.reader.js';

const releases = (release: ReservationRefView[]): ReservationCommandRequest[] =>
  release.map(({ reservationId, variantId, units }) => ({
    ...{ type: 'RELEASE', reservationId, variantId, units },
  }));

const reserves = (orderId: string, lines: LineRefView[]): ReservationCommandRequest[] =>
  lines.map(({ reservationId, variantId, units, lineNo }) => ({
    ...{ type: 'RESERVE', reservationId, variantId, units },
    ...{ holderRef: orderId, lineNo },
  }));

// Un `SELL` por línea, sin titular ni línea: los toma de la fila de la reserva (D2).
const sells = (number: number, confirmedBy: string, lines: LineRefView[]) =>
  lines.map(({ reservationId, variantId, units }): ReservationCommandRequest => ({
    ...{ type: 'SELL', reservationId, variantId, units },
    ...{ orderNumber: number, confirmedBy },
  }));

// Los eventos que van al camino de las reservas: todos menos el cierre con devolución, que no trae
// `reservationId` (D6).
type ReservationEventView = Exclude<OrderEventView, { kind: 'RETURNED' }>;

// Los comandos de un evento, en el orden en que se encolan: los `RELEASE` antes que los `RESERVE`.
function commandsOf(view: ReservationEventView): ReservationCommandRequest[] {
  switch (view.kind) {
    case 'PLACED':
      return [...releases(view.release), ...reserves(view.orderId, view.lines)];
    case 'PAYMENT_CONFIRMED':
      return sells(view.number, view.confirmedBy, view.lines);
    case 'RELEASE':
      return releases(view.release);
  }
}

// Convierte los eventos del pedido en comandos de reserva de la cola de stock (D6 «Suscriptores»;
// D2 «Encolado»): una llamada al encolado por evento, todos sus comandos en una transacción. Las claves
// de idempotencia evitan duplicados si la entrega se repite. `order.returned` y `order.pairs_returned` van
// aparte: un ingreso por línea que vuelve a la venta (D5, D6). Ignora sin error los demás tipos.
@Injectable()
export class OrderEventsSubscriber implements EventSubscriber {
  readonly name = 'inventory.order-events';

  constructor(
    registry: EventSubscriberRegistry,
    private readonly enqueue: EnqueueReservationCommandUseCase,
    private readonly enqueueReturn: EnqueueOrderReturnUseCase
  ) {
    registry.register(this);
  }

  async handle(event: DomainEventRecord): Promise<void> {
    const view = OrderEventReader.read(event);
    if (view === null) return;
    if (view.kind === 'RETURNED') {
      const { orderId, number, refundNo, returnedBy, lines } = view;
      await this.enqueueReturn.execute({ orderId, number, refundNo, returnedBy, lines });
      return;
    }
    await this.enqueue.execute({ commands: commandsOf(view) });
  }
}
