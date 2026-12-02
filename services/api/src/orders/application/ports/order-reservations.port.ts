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
}

export const ORDER_RESERVATIONS = Symbol('OrderReservationsPort');
