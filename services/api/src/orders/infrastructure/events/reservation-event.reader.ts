import { z } from 'zod';
import type { DomainEventRecord } from '../../../shared/application/events/event.types.js';

// Los avisos de reserva que pedidos escucha. Pedidos no importa código de `inventory` (D1): reconoce los
// tipos por su nombre y valida el payload con su propio lector.
const RESERVATION_TYPES = [
  'reservation.activated',
  'reservation.rejected',
  'reservation.released',
  'reservation.expired',
  'reservation.sold',
  'reservation.sale_rejected',
] as const;

// Solo se exige la reserva: el aviso dispara la conciliación y su contenido no se usa (D6). Sin titular,
// el pedido se busca por la reserva.
const noticeSchema = z.object({
  reservationId: z.string().min(1),
  holderRef: z.string().nullish(),
});

export interface ReservationNotice {
  readonly reservationId: string;
  readonly holderRef: string | null;
}

const isReservationType = (type: string): boolean =>
  (RESERVATION_TYPES as readonly string[]).includes(type);

// Otro tipo da `null`; un aviso de reserva sin `reservationId` lanza, y la entrega se reintenta.
export class ReservationEventReader {
  static read(event: DomainEventRecord): ReservationNotice | null {
    if (!isReservationType(event.type)) return null;
    const { reservationId, holderRef } = noticeSchema.parse(event.payload);
    return { reservationId, holderRef: holderRef ?? null };
  }
}
