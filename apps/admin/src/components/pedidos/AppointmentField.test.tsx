import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { chooseOption } from '../../test/select';
import { dayChoices, dayLabel, slotsFor, SLOT_TIMES, timeChoices } from './AppointmentField';
import { order, pageApi, route } from './order-fixtures';
import { click, posts, show } from './order-kit';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const NONE = { day: '', time: '' };
// Miércoles 16 de diciembre, 16:10 en La Paz.
const WEDNESDAY = Date.parse('2026-12-16T20:10:00Z');

it('Appointment choices: un miércoles a las 16:10 — de hoy al miércoles 14 días después', () => {
  const days = dayChoices(WEDNESDAY, NONE);

  expect(days).toHaveLength(15);
  expect(days[0]).toBe('2026-12-16');
  expect(days.at(-1)).toBe('2026-12-30');
});

it('Appointment choices: cada media hora de 8:00 a 22:00 y hoy solo desde las 16:30', () => {
  expect(SLOT_TIMES[0]).toBe('08:00');
  expect(SLOT_TIMES.at(-1)).toBe('22:00');
  expect(SLOT_TIMES).toHaveLength(29);
  expect(slotsFor('2026-12-17', WEDNESDAY)).toEqual([...SLOT_TIMES]);
  expect(slotsFor('2026-12-16', WEDNESDAY)[0]).toBe('16:30');
});

it('Appointment choices: sin horas libres hoy — hoy no se ofrece', () => {
  const late = Date.parse('2026-12-17T02:10:00Z'); // miércoles 22:10 en La Paz

  expect(dayChoices(late, NONE)[0]).toBe('2026-12-17');
});

it('Appointment choices: una cita guardada que ya pasó sigue a la vista, con su hora', () => {
  const saved = { day: '2026-12-10', time: '15:00' };

  expect(dayChoices(WEDNESDAY, saved)[0]).toBe('2026-12-10');
  expect(timeChoices('2026-12-10', WEDNESDAY, saved)).toContain('15:00');
  expect(timeChoices('', WEDNESDAY, saved)).toEqual([]);
});

it('Appointment choices: el día se lee «Hoy» o «Mañana» y los demás con su fecha', () => {
  expect(dayLabel('2026-12-16', WEDNESDAY)).toBe('Hoy');
  expect(dayLabel('2026-12-17', WEDNESDAY)).toBe('Mañana');
  expect(dayLabel('2026-12-19', WEDNESDAY)).toBe('Sáb 19/12');
});

it('Appointment choices: quitar la cita — elige «Sin cita» y el cuerpo manda pickupAt nulo', async () => {
  const saved = order({ pickupAt: '2026-12-19T19:00:00Z' });
  const calls = pageApi(saved, { [route('delivery', 'PUT')]: order() });
  show();

  await click('Cambiar');
  await chooseOption('Día', 'Sin cita');
  await click('Guardar');

  expect(await screen.findByRole('button', { name: 'Cambiar' })).toBeInTheDocument();
  expect(screen.getByText('Sin cita')).toBeInTheDocument();
  expect(posts(calls)[0]?.body).toEqual({ deliveryMode: 'PICKUP', pickupAt: null });
});

it('Appointment choices: un día sin hora — pide la hora y no envía nada', async () => {
  const calls = pageApi(order());
  show();

  await click('Cambiar');
  await chooseOption('Día', /Mañana/);
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

  expect(await screen.findByText('Elige la hora de la cita')).toBeInTheDocument();
  expect(posts(calls)).toHaveLength(0);
});
