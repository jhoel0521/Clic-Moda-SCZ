import { ValueObject } from '../../../shared/domain/value-object.js';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

// La Paz está en UTC-4 todo el año, sin cambio de hora: se corre la hora y se leen las partes en UTC,
// así el resultado no depende de la zona del servidor.
const LA_PAZ_OFFSET_MS = -4 * HOUR_MS;
const OPENS_MS = 8 * HOUR_MS;
const CLOSES_MS = 22 * HOUR_MS;
const MAX_DAYS_AHEAD = 14;

// El día de La Paz (contado desde 1970) y los milisegundos que lleva ese día.
function laPazDay(date: Date): { day: number; msOfDay: number } {
  const shifted = date.getTime() + LA_PAZ_OFFSET_MS;
  const day = Math.floor(shifted / DAY_MS);
  return { day, msOfDay: shifted - day * DAY_MS };
}

// Hora de una cita de recojo: de 8:00 a 22:00 de La Paz, ambas incluidas, y hasta el día que cae
// 14 días después de hoy. Que no sea pasada lo mira `setDeliveryChange`, que conoce la cita guardada.
export class PickupTime extends ValueObject<{ value: Date }> {
  // Nulo si la hora no vale; quien llama decide el error.
  static parse(raw: Date | null | undefined, now: Date): PickupTime | null {
    if (!(raw instanceof Date) || Number.isNaN(raw.getTime())) return null;
    const { day, msOfDay } = laPazDay(raw);
    if (msOfDay < OPENS_MS || msOfDay > CLOSES_MS) return null;
    if (day > laPazDay(now).day + MAX_DAYS_AHEAD) return null;
    return new PickupTime({ value: new Date(raw.getTime()) });
  }

  get value(): Date {
    return new Date(this.props.value.getTime());
  }
}
