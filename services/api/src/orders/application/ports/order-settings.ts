// Los valores de configuración que usa la aplicación de pedidos (D12). La aplicación no puede leer
// `ConfigService`: `OrdersModule` arma este objeto con `useFactory`.
export interface OrderSettings {
  maxPairsPerCustomer: number;
  settleWaitMs: number;
  // Cada cuánto sondea la fila el que espera (fijo en 100, no es variable de entorno).
  settlePollMs: number;
  reservingTimeoutSeconds: number;
  cartMaxLines: number;
  cartMaxUnits: number;
  cartTtlSeconds: number;
  // Segundos que una reserva retiene el stock sin pago (RESERVATION_TTL_SECONDS).
  holdSeconds: number;
  // Tope global de pares apartados sin pago por pedidos web (WEB_HOLD_PAIRS_LIMIT).
  webHoldPairsLimit: number;
}

export const ORDER_SETTINGS = Symbol('OrderSettings');
