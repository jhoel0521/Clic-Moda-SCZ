import { expect, it } from 'vitest';
import {
  advanceOf,
  alreadyMessage,
  announcement,
  backAction,
  backMessage,
  cardAction,
  DELIVERY_DATA_TEXT,
  doneMessage,
  historyText,
  historyTime,
  mainAction,
  modeLine,
  PROBLEM_KINDS,
  PROBLEM_TEXT,
  pickupText,
  problemLine,
  restockPending,
  restockText,
  RETURN_REASON_TEXT,
  RETURN_REASONS,
  splitDetail,
  stepBackBody,
  stepsLine,
  STEP_TEXT,
  subjectOfItem,
  subjectOfOrder,
  type HistoryKind,
  type StepSubject,
} from './delivery-steps';
import type { Order, OrderProblem } from './orders';
import { order, refund } from '../components/pedidos/order-fixtures';

const subject = (over: Partial<StepSubject> = {}): StepSubject => ({
  deliveryMode: 'PICKUP',
  deliveryStatus: 'PENDING',
  preparedAt: null,
  sentAt: null,
  deliveredAt: null,
  problem: null,
  missingAddress: false,
  ...over,
});

const problem: OrderProblem = { kind: 'PAIR_MISSING', note: null, at: '2026-12-17T13:00:00Z' };
const PREPARED_AT = '2026-12-17T14:00:00Z';
const SENT_AT = '2026-12-17T15:00:00Z';
const DELIVERED_AT = '2026-12-17T16:00:00Z';
// Jueves 17/12 a las 10:00 en La Paz.
const NOW = new Date('2026-12-17T14:00:00Z').getTime();

it('OD A paid order has a delivery step — el recojo salta «En camino» y los demás pasan por él', () => {
  expect(advanceOf(subject())).toMatchObject({ route: 'prepared', label: 'Listo', to: 'PREPARED' });
  expect(advanceOf(subject({ deliveryStatus: 'PREPARED' }))).toMatchObject({ route: 'delivered', label: 'Entregado' });
  for (const deliveryMode of ['DELIVERY', 'TERMINAL'] as const) {
    expect(advanceOf(subject({ deliveryMode, deliveryStatus: 'PREPARED' }))).toMatchObject({
      route: 'sent',
      label: 'Salió',
      to: 'SENT',
    });
    expect(advanceOf(subject({ deliveryMode, deliveryStatus: 'SENT' }))).toMatchObject({ route: 'delivered' });
  }
  expect(advanceOf(subject({ deliveryStatus: 'DELIVERED' }))).toBeNull();
  expect(advanceOf(subject({ deliveryStatus: 'RETURNED' }))).toBeNull();
});

it('AO Missing address — sin dirección la principal es «Agregar dirección de entrega» y la tarjeta ofrece «Ver»', () => {
  const home = subject({ deliveryMode: 'DELIVERY', missingAddress: true });

  expect(mainAction(home)).toEqual({ kind: 'address', label: 'Agregar dirección de entrega' });
  expect(cardAction(home)).toEqual({ kind: 'view', label: 'Ver' });
});

it('AO Missing address — con la dirección ya cargada, un pedido listo sale sin pedirla', () => {
  const ready = subject({ deliveryMode: 'DELIVERY', deliveryStatus: 'PREPARED', missingAddress: true });

  expect(mainAction(ready)).toMatchObject({ kind: 'advance', label: 'Salió' });
});

it('AO A delivery step is marked from the order page — con un problema abierto la principal es «Ya se resolvió»', () => {
  const troubled = subject({ problem, missingAddress: true });

  expect(mainAction(troubled)).toEqual({ kind: 'solve', label: 'Ya se resolvió' });
  expect(cardAction(troubled)).toEqual({ kind: 'view', label: 'Ver' });
});

it('DB The board has three columns and one tap per step — la tarjeta ofrece un paso por columna', () => {
  expect(cardAction(subject())).toMatchObject({ label: 'Listo' });
  expect(cardAction(subject({ deliveryStatus: 'PREPARED' }))).toMatchObject({ label: 'Entregado' });
  expect(cardAction(subject({ deliveryMode: 'DELIVERY', deliveryStatus: 'PREPARED' }))).toMatchObject({
    label: 'Salió',
  });
  expect(cardAction(subject({ deliveryStatus: 'DELIVERED' }))).toBeNull();
});

it('un pedido sin pagar no tiene sujeto de entrega; uno pagado lo arma desde su dirección', () => {
  const base = {
    status: 'RESERVED',
    deliveryMode: 'DELIVERY',
    deliveryStatus: 'PENDING',
    problem: null,
    refunds: [] as Order['refunds'],
  } as Order;
  const paid = { ...base, status: 'PAID', contact: { deliveryAddress: null } } as Order;

  expect(subjectOfOrder(base)).toBeNull();
  expect(subjectOfOrder(paid)?.missingAddress).toBe(true);
  expect(subjectOfOrder({ ...paid, contact: { deliveryAddress: 'Calle Sucre 123' } } as Order)?.missingAddress).toBe(
    false
  );
});

it('subjectOfItem lee `missing` del ítem del tablero', () => {
  const item = { deliveryMode: 'DELIVERY', deliveryStatus: 'PENDING', preparedAt: null, sentAt: null } as const;

  expect(subjectOfItem({ ...item, problem: null, missing: 'ADDRESS' }).missingAddress).toBe(true);
  expect(subjectOfItem({ ...item, problem, missing: null })).toMatchObject({ missingAddress: false, problem });
});

it('DB Prepare with one tap — «A-0012 listo», «salió» y «entregado»; en la página, con «Pedido» delante', () => {
  expect(doneMessage('A-0012', 'prepared')).toBe('A-0012 listo');
  expect(doneMessage('A-0012', 'sent')).toBe('A-0012 salió');
  expect(doneMessage('A-0012', 'delivered')).toBe('A-0012 entregado');
  expect(announcement('A-0012', 'prepared')).toBe('Pedido A-0012 listo');
  expect(announcement('A-0012', 'delivered')).toBe('Pedido A-0012 entregado');
});

it('DB Undo — «volvió a Por preparar» y «ya está En camino»', () => {
  expect(backMessage('A-0012', 'PENDING')).toBe('A-0012 volvió a Por preparar');
  expect(backMessage('A-0012', 'PREPARED')).toBe('A-0012 volvió a Listo');
  expect(alreadyMessage('A-0012', 'SENT')).toBe('A-0012 ya está En camino');
});

it('el nombre de cada paso', () => {
  expect(STEP_TEXT).toEqual({
    PENDING: 'Por preparar',
    PREPARED: 'Listo',
    SENT: 'En camino',
    DELIVERED: 'Entregado',
    RETURNED: 'Cerrado con devolución',
  });
});

it('AO A delivery step is marked from the order page — «Volver a…» nombra adónde, con la hora del paso que se deja', () => {
  const prepared = backAction(subject({ deliveryStatus: 'PREPARED', preparedAt: PREPARED_AT }));
  const sent = backAction(
    subject({ deliveryMode: 'DELIVERY', deliveryStatus: 'SENT', preparedAt: PREPARED_AT, sentAt: SENT_AT })
  );

  expect(prepared).toEqual({ from: 'PREPARED', at: PREPARED_AT, to: 'PENDING', label: 'Volver a Por preparar' });
  expect(sent).toEqual({ from: 'SENT', at: SENT_AT, to: 'PREPARED', label: 'Volver a Listo' });
});

it('AO Undo a delivery later — un recojo entregado vuelve a «Listo» y uno a domicilio, a «En camino»', () => {
  const pickup = subject({ deliveryStatus: 'DELIVERED', preparedAt: PREPARED_AT, deliveredAt: DELIVERED_AT });
  const home = { ...pickup, deliveryMode: 'DELIVERY' as const, sentAt: SENT_AT };

  expect(backAction(pickup)).toMatchObject({ from: 'DELIVERED', at: DELIVERED_AT, label: 'Volver a Listo' });
  expect(backAction(home)).toMatchObject({ to: 'SENT', label: 'Volver a En camino' });
});

it('AO Undo a delivery later — uno a domicilio entregado antes de este cambio (sin salida) ofrece «Volver a Listo»', () => {
  const old = subject({
    deliveryMode: 'DELIVERY',
    deliveryStatus: 'DELIVERED',
    preparedAt: PREPARED_AT,
    deliveredAt: DELIVERED_AT,
  });

  expect(backAction(old)).toMatchObject({ to: 'PREPARED', label: 'Volver a Listo' });
});

it('no hay vuelta en «Por preparar», en un cerrado con devolución ni sin la hora del paso', () => {
  expect(backAction(subject())).toBeNull();
  expect(backAction(subject({ deliveryStatus: 'RETURNED', preparedAt: PREPARED_AT }))).toBeNull();
  expect(backAction(subject({ deliveryStatus: 'PREPARED' }))).toBeNull();
});

it('el cuerpo de `step-back` lleva solo `from` y `at`', () => {
  const back = backAction(subject({ deliveryStatus: 'PREPARED', preparedAt: PREPARED_AT }));

  expect(back && stepBackBody(back)).toEqual({ from: 'PREPARED', at: PREPARED_AT });
});

const labels = (marks: ReturnType<typeof stepsLine>) => marks.map((mark) => `${mark.label}:${mark.state}`);

it('AO Pickup steps — «Pagado», «Listo» y «Entregado», con «Listo» marcado', () => {
  expect(labels(stepsLine(subject({ deliveryStatus: 'PREPARED' })))).toEqual([
    'Pagado:done',
    'Listo:current',
    'Entregado:todo',
  ]);
});

it('un pedido por preparar marca «Pagado» y uno a domicilio muestra «En camino»', () => {
  expect(labels(stepsLine(subject({ deliveryMode: 'DELIVERY' })))).toEqual([
    'Pagado:current',
    'Listo:todo',
    'En camino:todo',
    'Entregado:todo',
  ]);
  expect(labels(stepsLine(subject({ deliveryMode: 'TERMINAL', deliveryStatus: 'DELIVERED' })))).toEqual([
    'Pagado:done',
    'Listo:done',
    'En camino:done',
    'Entregado:current',
  ]);
});

it('AO Closed before it was packed — «Pagado» y «Cerrado con devolución», sin «Listo» ni «Entregado»', () => {
  expect(labels(stepsLine(subject({ deliveryStatus: 'RETURNED' })))).toEqual([
    'Pagado:done',
    'Cerrado con devolución:current',
  ]);
});

it('un cierre con devolución muestra solo los pasos que hizo', () => {
  const closed = subject({
    deliveryMode: 'DELIVERY',
    deliveryStatus: 'RETURNED',
    preparedAt: PREPARED_AT,
    sentAt: SENT_AT,
  });

  expect(labels(stepsLine(closed))).toEqual([
    'Pagado:done',
    'Listo:done',
    'En camino:done',
    'Cerrado con devolución:current',
  ]);
});

it('DB Phone with the wrong clock — la cita sale de la hora recibida en La Paz: hoy, mañana y otro día', () => {
  expect(pickupText('2026-12-17T19:00:00Z', NOW)).toBe('Hoy 15:00');
  expect(pickupText('2026-12-18T19:00:00Z', NOW)).toBe('Mañana 15:00');
  expect(pickupText('2026-12-21T19:00:00Z', NOW)).toBe('Lun 21/12 15:00');
});

it('cuenta el día en La Paz y no en UTC: las 22:00 de La Paz ya son del día siguiente en UTC', () => {
  expect(pickupText('2026-12-18T02:00:00Z', NOW)).toBe('Hoy 22:00');
});

it('sin cita dice «Sin cita»', () => {
  expect(pickupText(null, NOW)).toBe('Sin cita');
});

it('AO Terminal and appointment — la fila dice «Recojo · 19/12, 15:00» y «Terminal · Cochabamba»', () => {
  const contact = { deliveryAddress: null, city: null };

  expect(modeLine({ deliveryMode: 'PICKUP', pickupAt: '2026-12-19T19:00:00Z', contact })).toBe('Recojo · 19/12, 15:00');
  expect(modeLine({ deliveryMode: 'TERMINAL', pickupAt: null, contact: { ...contact, city: 'Cochabamba' } })).toBe(
    'Terminal · Cochabamba'
  );
});

it('AO Home delivery without address — «Yango» solo, y con dirección la nombra', () => {
  const base = { deliveryMode: 'DELIVERY', pickupAt: null } as const;

  expect(modeLine({ ...base, contact: { deliveryAddress: null, city: null } })).toBe('Yango');
  expect(modeLine({ ...base, contact: { deliveryAddress: 'Calle Sucre 123', city: null } })).toBe(
    'Yango · Calle Sucre 123'
  );
  expect(modeLine({ deliveryMode: 'PICKUP', pickupAt: null, contact: { deliveryAddress: null, city: null } })).toBe(
    'Recojo'
  );
});

it('AO The page shows where the order is — el texto de cada kind sin detalle', () => {
  const plain: [HistoryKind, string][] = [
    ['PAID', 'Pagado'],
    ['PREPARED', 'Listo'],
    ['SENT', 'En camino'],
    ['DELIVERED', 'Entregado'],
  ];

  for (const [kind, text] of plain) expect(historyText({ kind, detail: null })).toBe(text);
});

it('«Se deshizo: Entregado» nombra el paso que se dejó', () => {
  expect(historyText({ kind: 'STEP_BACK', detail: 'DELIVERED' })).toBe('Se deshizo: Entregado');
  expect(historyText({ kind: 'STEP_BACK', detail: 'PREPARED' })).toBe('Se deshizo: Listo');
});

it('«Cambió la entrega» nombra los datos, no los valores', () => {
  expect(historyText({ kind: 'DELIVERY_CHANGED', detail: 'city' })).toBe('Cambió la entrega: ciudad');
  expect(historyText({ kind: 'DELIVERY_CHANGED', detail: 'mode,address,recipientPhone' })).toBe(
    'Cambió la entrega: modalidad, dirección de entrega, teléfono de quien recibe'
  );
  expect(Object.keys(DELIVERY_DATA_TEXT)).toEqual([
    'mode',
    'address',
    'city',
    'recipientName',
    'recipientPhone',
    'pickupAt',
  ]);
});

it('el problema, con nota y sin ella, y su solución', () => {
  expect(historyText({ kind: 'PROBLEM', detail: 'PAIR_MISSING' })).toBe('Problema: El par no aparece');
  expect(historyText({ kind: 'PROBLEM', detail: 'OTHER: Llamé a la bodega' })).toBe(
    'Problema: Otro. Llamé a la bodega'
  );
  expect(historyText({ kind: 'PROBLEM_SOLVED', detail: 'NOT_RECEIVED' })).toBe('Problema resuelto: No lo recibieron');
});

it('el cierre con devolución, con el motivo en palabras y con nota', () => {
  expect(historyText({ kind: 'RETURNED', detail: 'NOT_DELIVERED' })).toBe(
    'Cerrado con devolución: No se pudo entregar'
  );
  expect(historyText({ kind: 'RETURNED', detail: 'CUSTOMER_DECLINED: Se arrepintió: no le gustó' })).toBe(
    'Cerrado con devolución: Ya no lo quiere. Se arrepintió: no le gustó'
  );
});

it('un kind o un valor que el panel no conoce se lee como llegó', () => {
  expect(historyText({ kind: 'RETURNED', detail: 'NUEVO' })).toBe('Cerrado con devolución: NUEVO');
  expect(historyText({ kind: 'OTRO' as HistoryKind, detail: 'algo' })).toBe('algo');
  expect(historyText({ kind: 'OTRO' as HistoryKind, detail: null })).toBe('OTRO');
});

it('splitDetail corta en el primer «: »', () => {
  expect(splitDetail('OTHER: a: b')).toEqual({ head: 'OTHER', note: 'a: b' });
  expect(splitDetail('OTHER')).toEqual({ head: 'OTHER', note: null });
  expect(splitDetail(null)).toEqual({ head: '', note: null });
});

it('la hora es «10:20» si es de hoy y «15/12, 10:20» si no, en La Paz', () => {
  expect(historyTime('2026-12-17T14:20:00Z', NOW)).toBe('10:20');
  expect(historyTime('2026-12-15T14:20:00Z', NOW)).toBe('15/12, 10:20');
  expect(historyTime('2026-12-18T02:00:00Z', NOW)).toBe('22:00');
});

it('un texto para cada tipo de problema y cada motivo de cierre', () => {
  expect(PROBLEM_KINDS.map((kind) => PROBLEM_TEXT[kind])).toEqual([
    'El par no aparece',
    'El par está dañado',
    'No lo recibieron',
    'Otro',
  ]);
  expect(RETURN_REASONS.map((reason) => RETURN_REASON_TEXT[reason])).toEqual([
    'El par no aparece',
    'El par está dañado',
    'No se pudo entregar',
    'Ya no lo quiere',
    'Otro',
  ]);
});

it('la línea del problema suma la nota tras un punto', () => {
  expect(problemLine(problem)).toBe('El par no aparece');
  expect(problemLine({ kind: 'OTHER', note: 'Sin caja' })).toBe('Otro. Sin caja');
});

const closed = (restock: Order['restock']) => ({ returnedLines: [1], restock });

it('OD Staff see whether each returned pair is back in stock — un texto por estado y «No vuelve a la venta» para los demás', () => {
  expect(restockText(closed([{ lineNo: 1, state: 'APPLIED' }]), 1)).toBe('Volvió a Inventario');
  expect(restockText(closed([{ lineNo: 1, state: 'PENDING' }]), 1)).toBe('Registrándose…');
  expect(restockText(closed([{ lineNo: 1, state: 'FAILED' }]), 1)).toBe(
    'No volvió a Inventario. Mira en Inventario si ya lo registraron; si no, regístralo como Devolución de cliente.'
  );
  expect(restockText(closed([]), 2)).toBe('No vuelve a la venta');
});

it('un par marcado sin respuesta todavía se lee «Registrándose…»', () => {
  expect(restockText(closed([]), 1)).toBe('Registrándose…');
});

it('la página se lee de nuevo solo mientras algún par se registra', () => {
  expect(restockPending(closed([{ lineNo: 1, state: 'PENDING' }]))).toBe(true);
  expect(restockPending(closed([]))).toBe(true);
  expect(restockPending(closed([{ lineNo: 1, state: 'APPLIED' }]))).toBe(false);
  expect(restockPending(closed([{ lineNo: 1, state: 'FAILED' }]))).toBe(false);
  expect(restockPending({ returnedLines: [], restock: [] })).toBe(false);
});

// ---------------------------------------------------------------------------------------------------------
// Devoluciones (order-refunds)

const deliveredWith = (afterDelivery: boolean, status: 'DUE' | 'VOID' = 'DUE') =>
  order({
    deliveryStatus: 'DELIVERED',
    preparedAt: PREPARED_AT,
    deliveredAt: DELIVERED_AT,
    refunds: [refund({ kind: 'PAIRS', afterDelivery, status })],
  });

it('AO Delivered with a returned pair — `backAction` es null con una PAIRS viva de después de la entrega', () => {
  const late = subjectOfOrder(deliveredWith(true));

  expect(late?.afterDelivery).toBe(true);
  expect(late && backAction(late)).toBeNull();
});

it('AO Delivered with a returned pair — con una PAIRS de antes de la entrega, o quitada, sí ofrece volver', () => {
  const early = subjectOfOrder(deliveredWith(false));
  const removed = subjectOfOrder(deliveredWith(true, 'VOID'));

  expect(early && backAction(early)).toMatchObject({ label: 'Volver a Listo' });
  expect(removed && backAction(removed)).toMatchObject({ label: 'Volver a Listo' });
});

it('el tablero no pone `afterDelivery` y su sujeto vuelve un paso como antes', () => {
  const item = { deliveryMode: 'PICKUP', deliveryStatus: 'PREPARED', preparedAt: PREPARED_AT, sentAt: null } as const;

  expect(subjectOfItem({ ...item, problem: null, missing: null }).afterDelivery).toBeUndefined();
});

it('el historial de una devolución abierta, con nota y sin ella', () => {
  expect(historyText({ kind: 'REFUND_DUE', detail: 'RETURN 28000' })).toBe('Por devolver Bs 280,00: Pedido cerrado');
  expect(historyText({ kind: 'REFUND_DUE', detail: 'EXTRA 28000: Pagó dos veces' })).toBe(
    'Por devolver Bs 280,00: Otro motivo. Pagó dos veces'
  );
  expect(historyText({ kind: 'REFUND_DUE', detail: 'UNUSED 28000' })).toBe(
    'Por devolver Bs 280,00: Pago de un pedido cerrado'
  );
});

it('el historial de una devolución registrada, con su monto, su medio y su nota', () => {
  expect(historyText({ kind: 'REFUND_DONE', detail: 'QR 28000' })).toBe('Devuelto Bs 280,00 por QR');
  expect(historyText({ kind: 'REFUND_DONE', detail: 'QR 25000: Pagó 250 por la rebaja' })).toBe(
    'Devuelto Bs 250,00 por QR. Pagó 250 por la rebaja'
  );
  expect(historyText({ kind: 'REFUND_DONE', detail: 'TRANSFER 1000' })).toBe('Devuelto Bs 10,00 por transferencia');
});

it('el historial de una corrección: lo que se borró, registro o quita, con su nota', () => {
  expect(historyText({ kind: 'REFUND_BACK', detail: 'CASH 28000' })).toBe(
    'Se corrigió: Devuelto Bs 280,00 en efectivo'
  );
  expect(historyText({ kind: 'REFUND_BACK', detail: 'VOID 28000: El pago era de otro pedido' })).toBe(
    'Se corrigió: No había nada que devolver, Bs 280,00. El pago era de otro pedido'
  );
});

it('el historial de una devolución quitada, con nota y sin ella', () => {
  expect(historyText({ kind: 'REFUND_VOID', detail: 'RETURN 28000: El pago era de otro pedido' })).toBe(
    'No había nada que devolver: Pedido cerrado, Bs 280,00. El pago era de otro pedido'
  );
  expect(historyText({ kind: 'REFUND_VOID', detail: 'PAIRS 20000' })).toBe(
    'No había nada que devolver: Un par, Bs 200,00'
  );
});
