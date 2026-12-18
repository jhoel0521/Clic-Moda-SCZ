import { laPazTime } from '../../lib/customer-accounts';
import { pickupText } from '../../lib/delivery-steps';
import { laPazDay } from '../../lib/orders';
import { SelectField, type SelectOption } from '../ui/select';

// La cita del recojo (D8): día y hora en la hora de La Paz, cada media hora de 8:00 a 22:00, de hoy a 14 días
// después. Se guarda como `día` y `hora` y se envía con el desfase de La Paz (UTC-4, sin cambio de hora).

export interface Appointment {
  day: string; // `2026-12-19`; vacío es «sin cita»
  time: string; // `15:30`
}

export const NO_APPOINTMENT: Appointment = { day: '', time: '' };

const OFFSET = '-04:00';
const MAX_DAYS = 14;
const FIRST_MINUTE = 8 * 60;
const SLOTS = 29; // de 8:00 a 22:00, cada 30 minutos

const pad = (n: number): string => String(n).padStart(2, '0');

export const SLOT_TIMES: readonly string[] = Array.from({ length: SLOTS }, (_, index) => {
  const minute = FIRST_MINUTE + index * 30;
  return `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`;
});

export const appointmentOf = (iso: string | null): Appointment =>
  iso ? { day: laPazDay(iso), time: laPazTime(iso) } : NO_APPOINTMENT;

// `2026-12-19T15:30:00-04:00`; nulo si falta el día o la hora.
export const appointmentIso = (value: Appointment): string | null =>
  value.day && value.time ? `${value.day}T${value.time}:00${OFFSET}` : null;

function addDays(day: string, count: number): string {
  const [year, month, date] = [Number(day.slice(0, 4)), Number(day.slice(5, 7)), Number(day.slice(8, 10))];
  return new Date(Date.UTC(year, month - 1, date + count)).toISOString().slice(0, 10);
}

// Las horas que se pueden elegir ese día: hoy, solo desde la media hora siguiente a ahora.
export function slotsFor(day: string, now: number): string[] {
  if (day !== laPazDay(now)) return [...SLOT_TIMES];
  const current = laPazTime(new Date(now).toISOString());
  return SLOT_TIMES.filter((time) => time > current);
}

// De hoy a 14 días después, sin hoy si ya no queda ninguna hora. Una cita guardada que ya pasó sigue a la vista.
export function dayChoices(now: number, saved: Appointment): string[] {
  const today = laPazDay(now);
  const days = Array.from({ length: MAX_DAYS + 1 }, (_, count) => addDays(today, count));
  const open = days.filter((day) => slotsFor(day, now).length > 0);
  return saved.day && !open.includes(saved.day) ? [...open, saved.day].sort() : open;
}

export function timeChoices(day: string, now: number, saved: Appointment): string[] {
  if (!day) return [];
  const times = slotsFor(day, now);
  const keep = saved.day === day && saved.time && !times.includes(saved.time);
  return keep ? [...times, saved.time].sort() : times;
}

// «Hoy», «Mañana» o «Vie 19/12»: lo que dice `pickupText` sin la hora.
export const dayLabel = (day: string, now: number): string =>
  pickupText(`${day}T12:00:00${OFFSET}`, now).replace(/ 12:00$/, '');

interface Props {
  value: Appointment;
  // La cita que ya estaba guardada: si ya pasó, se queda entre las opciones.
  saved: Appointment;
  now: number;
  error?: string | null;
  onChange: (next: Appointment) => void;
}

const asOptions = (values: string[], label: (value: string) => string): SelectOption[] =>
  values.map((value) => ({ value, label: label(value) }));

export default function AppointmentField({ value, saved, now, error, onChange }: Props) {
  const days = asOptions(dayChoices(now, saved), (day) => dayLabel(day, now));
  const times = asOptions(timeChoices(value.day, now, saved), (time) => time);
  const chooseDay = (day: string) => {
    const keep = timeChoices(day, now, saved).includes(value.time) ? value.time : '';
    onChange({ day, time: day ? keep : '' });
  };
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-2 text-sm font-semibold">Cita en el showroom</legend>
      <div className="grid grid-cols-2 items-start gap-3">
        <SelectField label="Día" options={days} value={value.day} placeholder="Sin cita" onValueChange={chooseDay} />
        <SelectField
          label="Hora"
          options={times}
          value={value.time}
          disabled={!value.day}
          error={error}
          onValueChange={(time) => onChange({ ...value, time })}
        />
      </div>
    </fieldset>
  );
}
