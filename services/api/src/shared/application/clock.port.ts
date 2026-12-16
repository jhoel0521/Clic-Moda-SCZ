// Reloj del servidor: única fuente de la hora (orden de llegada, vencimientos, reintentos).
export interface ClockPort {
  now(): Date;
}
export const CLOCK = Symbol('ClockPort');
