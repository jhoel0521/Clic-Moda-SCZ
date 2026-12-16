import { Injectable, Logger } from '@nestjs/common';
import type {
  DomainEventRecord,
  EventSubscriber,
} from '../../../shared/application/events/event.types.js';
import { EventSubscriberRegistry } from '../../../shared/application/events/event-subscriber.registry.js';
import {
  ReconcileOrderUseCase,
  type ReconcileOrderResult,
} from '../../application/use-cases/reconcile-order.use-case.js';
import { ReservationEventReader } from './reservation-event.reader.js';

// Concilia el pedido con el estado real de sus reservas cada vez que llega un aviso de reserva
// (D6 «Suscriptores»). El contenido del aviso no se usa; nunca congela. Ignora sin error los demás
// tipos. Registra lo que la conciliación devuelve; no registra datos de personas.
@Injectable()
export class ReservationEventsSubscriber implements EventSubscriber {
  readonly name = 'orders.reservation-events';
  private readonly logger = new Logger(ReservationEventsSubscriber.name);

  constructor(
    registry: EventSubscriberRegistry,
    private readonly reconcile: ReconcileOrderUseCase
  ) {
    registry.register(this);
  }

  async handle(event: DomainEventRecord): Promise<void> {
    const notice = ReservationEventReader.read(event);
    if (notice === null) return;
    const { reservationId, holderRef } = notice;
    const result = await this.reconcile.execute({ orderId: holderRef, reservationId });
    if (result === null) {
      this.logger.warn(`Aviso de la reserva ${reservationId} sin pedido: se ignora`);
      return;
    }
    this.logResult(result);
  }

  private logResult(result: ReconcileOrderResult): void {
    const orderId = result.order.id;
    if (result.readError !== null) {
      this.logger.error(
        `No se pudieron leer las reservas del pedido ${orderId}: ${String(result.readError)}`
      );
    }
    for (const row of result.ignored) {
      this.logger.warn(
        `Reserva ${row.reservationId} de una línea que el pedido ${orderId} no tiene`
      );
    }
  }
}
