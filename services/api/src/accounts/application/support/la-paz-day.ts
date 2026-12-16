// Bolivia no tiene horario de verano: America/La_Paz es siempre UTC-4.
const LA_PAZ_OFFSET_MS = 4 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

// El inicio del día de `now` en America/La_Paz, como instante.
export function startOfLaPazDay(now: Date): Date {
  const local = now.getTime() - LA_PAZ_OFFSET_MS;
  const dayStart = local - (((local % DAY_MS) + DAY_MS) % DAY_MS);
  return new Date(dayStart + LA_PAZ_OFFSET_MS);
}

export const daysBefore = (date: Date, days: number): Date =>
  new Date(date.getTime() - days * DAY_MS);
