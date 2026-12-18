// Bolivia no tiene horario de verano: America/La_Paz es siempre UTC-4.
const LA_PAZ_OFFSET_MS = 4 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

// El instante en que empieza «hoy» en La Paz (las 00:00 de su día) para el instante `now`. Con ese
// instante pregunta el tablero cuántos pedidos se entregaron hoy (D4); no depende de la zona del servidor.
export function startOfLaPazDay(now: Date): Date {
  const local = now.getTime() - LA_PAZ_OFFSET_MS;
  const dayStart = local - (((local % DAY_MS) + DAY_MS) % DAY_MS);
  return new Date(dayStart + LA_PAZ_OFFSET_MS);
}
