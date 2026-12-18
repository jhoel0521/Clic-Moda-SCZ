import { z } from 'zod';
import type { DomainEventRecord } from '../../../shared/application/events/event.types.js';

// Los tipos de evento del pedido que inventario maneja. Inventario no importa código de `orders` (D1):
// valida la forma del evento con su propio lector.
const PLACED = 'order.placed';
const PAYMENT_CONFIRMED = 'order.payment_confirmed';
const RETURNED = 'order.returned';
const PAIRS_RETURNED = 'order.pairs_returned';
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
const returnedLine = z.object({
  lineNo: z.number().int(),
  variantId: z.string(),
  units: z.number().int(),
});
const returnedSchema = z.object({
  ...fields,
  returnedBy: z.string(),
  lines: z.array(returnedLine),
});

// `order.pairs_returned` (D5): lo mismo que el cierre y el número de la devolución.
const pairsReturnedSchema = returnedSchema.extend({ refundNo: z.number().int().min(1) });

export type ReservationRefView = z.infer<typeof reservationRef>;
export type LineRefView = z.infer<typeof lineRef>;
export type ReturnedLineView = z.infer<typeof returnedLine>;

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
  | { readonly kind: 'RELEASE'; readonly release: ReservationRefView[] }
  // Los pares que vuelven (el cierre o una devolución `PAIRS`): sin `reservationId`, no pasan por el
  // camino de las reservas (D6). `refundNo` es null en `order.returned`, también en los ya guardados (D5).
  | {
      readonly kind: 'RETURNED';
      readonly orderId: string;
      readonly number: number;
      readonly refundNo: number | null;
      readonly returnedBy: string;
      readonly lines: ReturnedLineView[];
    };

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
    if (event.type === RETURNED) {
      const { orderId, number, returnedBy, lines } = returnedSchema.parse(event.payload);
      return { kind: 'RETURNED', orderId, number, refundNo: null, returnedBy, lines };
    }
    if (event.type === PAIRS_RETURNED) {
      const { orderId, number, refundNo, returnedBy, lines } = pairsReturnedSchema.parse(
        event.payload
      );
      return { kind: 'RETURNED', orderId, number, refundNo, returnedBy, lines };
    }
    if (isReleasing(event.type)) {
      return { kind: 'RELEASE', release: releaseSchema.parse(event.payload).release };
    }
    return null;
  }
}
