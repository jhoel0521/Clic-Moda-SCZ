import type { ReservationRef } from '../../domain/events/order-events.js';
import type { ReservationSnapshot } from '../../domain/reservation-snapshot.js';

// Lo que el pedido necesita de las reservas de inventario (D3 «Puerto en `orders`»). Lo implementa
// `InventoryOrderReservationsAdapter` sobre los casos de uso que `InventoryModule` exporta: `orders`
// no importa código de `inventory`.
export interface OrderReservationsPort {
  // Todas las reservas del titular en una sola lectura, vigentes o de intentos anteriores. Una
  // reserva cuyo `RESERVE` sigue pendiente no aparece (todavía no tiene fila).
  listByHolder(holderRef: string): Promise<ReservationSnapshot[]>;
  // Congela todas las reservas pedidas o ninguna; `now` es la hora que tomó el paso de congelar.
  // El plazo del congelamiento lo conoce solo inventario. Una lista vacía da true.
  freezeAll(holderRef: string, reservationIds: string[], now: Date): Promise<boolean>;
  // D4: ocupa las claves de venta de las reservas congeladas del titular, para que una venta posterior
  // no se encole. Devuelve false, sin cambiar nada, si alguna venta sigue en la cola.
  blockSales(holderRef: string, refs: ReservationRef[], now: Date): Promise<boolean>;
  // D8: pide de nuevo la liberación de las reservas vivas del titular. Una liberación que ya existe no
  // se repite y una agotada se reabre.
  releaseAll(holderRef: string, refs: ReservationRef[], now: Date): Promise<void>;
  // «En cobro» (admin-orders-crm D3): inventario usa su reloj y solo toca reservas `ACTIVE` vigentes
  // del titular (nunca las `FROZEN`). Cada una devuelve cuántas reservas cambió.
  // Una persona toma el caso: alarga hasta el tope contado desde la primera toma.
  holdForCollection(holderRef: string): Promise<number>;
  // El caso se devolvió o se cerró: las tomadas vuelven al plazo normal sin pasar del que tenían.
  releaseCollectionHold(holderRef: string): Promise<number>;
  // Llegó un adjunto: una prórroga corta, una sola vez por reserva y sin pasar del tope.
  extendForAttachment(holderRef: string): Promise<number>;
}

export const ORDER_RESERVATIONS = Symbol('OrderReservationsPort');
