import { expect, it } from 'vitest';
import { appointmentIso, appointmentOf } from './AppointmentField';
import { deliveryBody, draftOf, validate } from './DeliveryForm';
import { home, order, withAddress } from './order-fixtures';

it('Cuerpo de la entrega: lleva la modalidad y solo lo que cambió', () => {
  const base = home();
  const draft = { ...draftOf(base), address: ' Av. Banzer 123 ' };

  expect(deliveryBody(base, draft)).toEqual({ deliveryMode: 'DELIVERY', address: 'Av. Banzer 123' });
});

it('Cuerpo de la entrega: un teléfono igual al de la clienta se envía nulo si había otro guardado', () => {
  const base = withAddress(home({ contact: { ...home().contact, recipientPhone: '+59170000000' } }), 'Calle 1');
  const draft = { ...draftOf(base), phone: base.contact.phone };

  expect(deliveryBody(base, draft).recipientPhone).toBeNull();
});

it('Cuerpo de la entrega: la cita se envía con el desfase de La Paz y vuelve a día y hora', () => {
  expect(appointmentIso({ day: '2026-12-18', time: '15:30' })).toBe('2026-12-18T15:30:00-04:00');
  expect(appointmentOf('2026-12-18T19:30:00Z')).toEqual({ day: '2026-12-18', time: '15:30' });
  expect(appointmentIso({ day: '', time: '' })).toBeNull();
});

it('Cuerpo de la entrega: una cita que no cambió no se envía', () => {
  const saved = order({ pickupAt: '2026-12-19T19:00:00Z' });

  expect(deliveryBody(saved, draftOf(saved))).toEqual({ deliveryMode: 'PICKUP' });
});

it('Cuerpo de la entrega: un día sin hora no se envía y pide la hora', () => {
  const draft = { ...draftOf(order()), appointment: { day: '2026-12-18', time: '' } };

  expect(validate(draft)).toEqual([{ field: 'pickupAt', message: 'Elige la hora de la cita' }]);
});
