import { z } from 'zod';
import type { DomainEventRecord } from '../../../shared/application/events/event.types.js';

// Los tipos de evento del pedido que inventario maneja. Inventario no importa código de `orders` (D1):
// valida la forma del evento con su propio lector.
const PLACED = 'order.placed';
const PAYMENT_CONFIRMED = 'order.payment_confirmed';
const RELEASING = ['order.cancelled', 'order.rejected', 'order.expired'] as const;

const reservationRef = z.object({
  reservationId: z.string(),
  variantId: z.string(),
  units: z.number().int(),
});
const lineRef = reservationRef.extend({ lineNo: z.number().int() });
const fields = { orderId: z.string(), number: z.number().int() };

const placedSchema = z.object({
  ...fields,
  lines: z.array(lineRef),
  release: z.array(reservationRef),
});
const confirmedSchema = z.object({ ...fields, lines: z.array(lineRef), confirmedBy: z.string() });
const releaseSchema = z.object({ ...fields, release: z.array(reservationRef) });

export type ReservationRefView = z.infer<typeof reservationRef>;
export type LineRefView = z.infer<typeof lineRef>;

// Lo que inventario lee de un evento del pedido: solo lo que necesita para encolar.
export type OrderEventView =
  | {
      readonly kind: 'PLACED';
      readonly orderId: string;
      readonly lines: LineRefView[];
      readonly release: ReservationRefView[];
    }
  | {
      readonly kind: 'PAYMENT_CONFIRMED';
      readonly number: number;
      readonly confirmedBy: string;
      readonly lines: LineRefView[];
    }
  | { readonly kind: 'RELEASE'; readonly release: ReservationRefView[] };

const isReleasing = (type: string): boolean => (RELEASING as readonly string[]).includes(type);

// Valida el payload de los eventos del pedido que inventario maneja. Otro tipo da `null`; un payload
// con otra forma lanza, y la entrega se reintenta.
export class OrderEventReader {
  static read(event: DomainEventRecord): OrderEventView | null {
    if (event.type === PLACED) {
      const { orderId, lines, release } = placedSchema.parse(event.payload);
      return { kind: 'PLACED', orderId, lines, release };
    }
    if (event.type === PAYMENT_CONFIRMED) {
      const { number, confirmedBy, lines } = confirmedSchema.parse(event.payload);
      return { kind: 'PAYMENT_CONFIRMED', number, confirmedBy, lines };
    }
    if (isReleasing(event.type)) {
      return { kind: 'RELEASE', release: releaseSchema.parse(event.payload).release };
    }
    return null;
  }
}
