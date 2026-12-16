// Bolivia no tiene horario de verano: America/La_Paz es siempre UTC-4.
const LA_PAZ_OFFSET_MS = 4 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

// El inicio del día de `now` en America/La_Paz, como instante.
export function startOfLaPazDay(now: Date): Date {
  const local = now.getTime() - LA_PAZ_OFFSET_MS;
  const dayStart = local - (((local % DAY_MS) + DAY_MS) % DAY_MS);
  return new Date(dayStart + LA_PAZ_OFFSET_MS);
}

// El inicio del mes de `now` en America/La_Paz, como instante.
export function startOfLaPazMonth(now: Date): Date {
  const local = new Date(now.getTime() - LA_PAZ_OFFSET_MS);
  const first = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1);
  return new Date(first + LA_PAZ_OFFSET_MS);
}

// La fecha de `now` en America/La_Paz como «15 de diciembre de 2026».
const MONTHS = [
  ...['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio'],
  ...['julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
];
export function laPazDateText(now: Date): string {
  const local = new Date(now.getTime() - LA_PAZ_OFFSET_MS);
  const [day, month, year] = [local.getUTCDate(), local.getUTCMonth(), local.getUTCFullYear()];
  return `${String(day)} de ${MONTHS[month]} de ${String(year)}`;
}
