import { expect, it } from 'vitest';
import {
  alertKey,
  alertText,
  cardActions,
  cardReason,
  confirmConflictText,
  confirmQuestion,
  expiresLabel,
  groupCards,
  isUnclaimedTooLong,
  minutesWaiting,
  newlyOverdue,
  offlineLabel,
  overdueCount,
  ownerLabel,
  readAtLabel,
  takenAnnouncement,
  unclaimedCountText,
  unclaimedLabel,
  waitingLabel,
  type CaseAlerts,
  type CaseCard,
} from './cases';

const SINCE = '2026-12-15T14:00:00Z';
const at = (minutes: number, seconds = 0) =>
  new Date(Date.parse(SINCE) + (minutes * 60 + seconds) * 1000).toISOString();

const card = (over: Partial<CaseCard> = {}): CaseCard => ({
  conversationId: 'c1',
  contactName: 'Ana',
  contactPhone: '+59171234567',
  state: 'WAITING_PERSON',
  column: 'WAITING_PERSON',
  reason: 'ATTACHMENT',
  takenBy: null,
  waitingSince: SINCE,
  lastMessage: null,
  heldOrder: null,
  retainedSale: null,
  draftId: null,
  ...over,
});

it('CB Five minutes without taking — 4:59 no marca y 5:00 sí, con la hora del servidor', () => {
  expect(isUnclaimedTooLong(card(), at(4, 59))).toBe(false);
  expect(isUnclaimedTooLong(card(), at(5))).toBe(true);
  expect(minutesWaiting(card(), at(4, 59))).toBe(4);
  expect(minutesWaiting(card({ waitingSince: null }), at(5))).toBeNull();
  expect(minutesWaiting(card({ waitingSince: at(1) }), SINCE)).toBe(0);
});

it('CB Taken before 5 minutes — un caso tomado o fuera de «Espera» no cuenta', () => {
  const taken = card({ takenBy: { id: 'u1', name: 'Ana' } });

  expect(isUnclaimedTooLong(taken, at(9))).toBe(false);
  expect(isUnclaimedTooLong(card({ column: 'PERSON', waitingSince: null }), at(9))).toBe(false);
});

const alerts = (minutes: number, ids: string[] = ['c1'], since = SINCE): CaseAlerts => ({
  serverNow: at(minutes),
  unclaimed: ids.map((conversationId) => ({ conversationId, waitingSince: since })),
});

it('CB Five minutes without taking — newlyOverdue da el caso que cruzó y no lo repite', () => {
  const crossed = newlyOverdue(alerts(4, ['c1']), alerts(5, ['c1']));

  expect(crossed.map((item) => item.conversationId)).toEqual(['c1']);
  expect(newlyOverdue(alerts(5), alerts(6))).toEqual([]);
  expect(newlyOverdue(alerts(5, ['c1']), alerts(5, ['c1', 'c2'])).map((i) => i.conversationId)).toEqual(['c2']);
});

it('CB Alert on another screen — sin sondeo anterior, todos los que ya van pasados; los que no, ninguno', () => {
  expect(newlyOverdue(null, alerts(7, ['a', 'b'])).map((i) => i.conversationId)).toEqual(['a', 'b']);
  expect(newlyOverdue(null, alerts(3, ['a']))).toEqual([]);
  expect(overdueCount(alerts(7, ['a', 'b']))).toBe(2);
});

it('un caso que vuelve a esperar con otra hora es otro aviso', () => {
  const again = alerts(12, ['c1'], at(7));

  expect(alertKey(again.unclaimed[0]!)).toBe(`c1@${at(7)}`);
  expect(newlyOverdue(alerts(11), again).map((item) => item.waitingSince)).toEqual([at(7)]);
  expect(newlyOverdue(alerts(11), alerts(11, ['c1'], at(7)))).toEqual([]);
});

it('CB Five minutes without taking — el texto de la franja, en singular y en plural', () => {
  expect(alertText(0)).toBe('');
  expect(alertText(1)).toBe('Hay 1 caso sin tomar hace más de 5 minutos');
  expect(alertText(3)).toBe('Hay 3 casos sin tomar hace más de 5 minutos');
});

it('CB Handed-off card — «Esperando hace 1 min», «Sin tomar hace 5 min» y «Tomado por»', () => {
  expect(waitingLabel(card(), at(1))).toBe('Esperando hace 1 min');
  expect(waitingLabel(card(), at(0, 20))).toBe('Esperando hace menos de 1 min');
  expect(waitingLabel(card(), at(75))).toBe('Esperando hace 1 h 15 min');
  expect(waitingLabel(card({ waitingSince: null }), at(1))).toBeNull();
  expect(unclaimedLabel(card(), at(5))).toBe('Sin tomar hace 5 min');
  expect(ownerLabel(card())).toBe('Sin tomar');
  expect(ownerLabel(card({ takenBy: { id: 'u1', name: 'Ana' } }))).toBe('Tomado por Ana');
});

// 10:00 en La Paz son las 14:00 UTC.
const TEN = '2026-12-15T14:00:00Z';

it('CH Take a case with a held order — «Vence a las 10:20», «Vence mañana a las 10:00» y más lejos', () => {
  expect(expiresLabel('2026-12-15T14:20:00Z', TEN)).toBe('Vence a las 10:20');
  expect(expiresLabel('2026-12-16T14:00:00Z', TEN)).toBe('Vence mañana a las 10:00');
  expect(expiresLabel('2026-12-17T14:00:00Z', TEN)).toBe('Vence el 17/12 a las 10:00');
  expect(expiresLabel('2026-12-15T13:59:00Z', TEN)).toBe('Ya venció');
  expect(expiresLabel(null, TEN)).toBeNull();
});

it('«mañana» se cuenta por el día de La Paz, no por el de UTC', () => {
  const lateNight = '2026-12-16T03:00:00Z'; // 23:00 del 15 en La Paz

  expect(expiresLabel('2026-12-16T05:00:00Z', lateNight)).toBe('Vence mañana a las 01:00');
  expect(expiresLabel('2026-12-16T03:30:00Z', lateNight)).toBe('Vence a las 23:30');
});

it('«Datos de las 10:42» y «Sin conexión: datos de las 10:42» con la hora del servidor', () => {
  expect(readAtLabel('2026-12-15T14:42:00Z')).toBe('Datos de las 10:42');
  expect(offlineLabel('2026-12-15T14:42:00Z')).toBe('Sin conexión: datos de las 10:42');
});

it('Two taps at 360 px — la pregunta nombra el código y el total', () => {
  expect(confirmQuestion({ code: 'A-0012', totalCents: 34990 })).toBe('¿Confirmar el pago de A-0012 por Bs 349,90?');
});

it('CB Expired between the poll and the tap — un texto por estado de ORDER_STATUS_CHANGED y el del 404', () => {
  const text = (status: string | null, http = 409) => confirmConflictText('A-0012', http, status);

  expect(text('EXPIRED')).toBe(
    'A-0012 venció después de esa lectura. No se confirmó nada: ábrelo en Pedidos para registrar el pago tardío'
  );
  expect(text('CANCELLED')).toBe('A-0012 ya no está apartado. No se confirmó nada');
  expect(text('REJECTED')).toBe('A-0012 ya no está apartado. No se confirmó nada');
  expect(text('CONFIRMING')).toBe('El pago de A-0012 ya estaba confirmado');
  expect(text('PAID')).toBe('El pago de A-0012 ya estaba confirmado');
  expect(text(null, 404)).toBe('A-0012 ya no existe. No se confirmó nada');
  expect(text('RESERVING')).toBe('El estado de A-0012 cambió. No se confirmó nada');
  expect(text(null, 500)).toBeNull();
});

it("CB Take someone else's case — el anuncio nombra a quien lo tenía", () => {
  expect(takenAnnouncement('Ana')).toBe('Ahora lo atiendes tú (lo tenía Ana)');
  expect(takenAnnouncement(null)).toBe('Ahora lo atiendes tú');
});

it('motivo de la tarjeta — «Espera» siempre lo dice; las demás columnas solo si lo hay', () => {
  expect(cardReason(card({ reason: 'DRAFT_PENDING' }))).toBe('Borrador por aprobar');
  expect(cardReason(card({ reason: null }))).toBe('Lo deriva el sistema');
  expect(cardReason(card({ column: 'AGENT', reason: null }))).toBeNull();
  expect(cardReason(card({ column: 'PERSON', reason: 'ATTACHMENT' }))).toBe('Mandó un adjunto');
});

const held = { id: 'o1', code: 'A-0012', totalCents: 34990, expiresAt: null };

it('una acción principal por tarjeta — «Tomar» en «Espera» y «Confirmar pago» en «Apartados»', () => {
  expect(cardActions(card(), 'me', true)).toEqual({ take: true, confirm: false, primary: 'take' });
  const heldCard = card({ column: 'HELD', state: 'AGENT', reason: null, heldOrder: held });
  expect(cardActions(heldCard, 'me', true)).toEqual({ take: true, confirm: true, primary: 'confirm' });
  expect(cardActions(heldCard, 'me', false)).toEqual({ take: true, confirm: false, primary: null });
  expect(cardActions(card({ takenBy: { id: 'me', name: 'Ana' } }), 'me', true).take).toBe(false);
  expect(cardActions(card({ column: 'CLOSED', state: 'CLOSED' }), 'me', true).take).toBe(false);
});

it('CB Retained sale — la venta retenida no ofrece «Confirmar pago» (su pedido no viene en heldOrder)', () => {
  const retained = card({ retainedSale: { id: 'o2', code: 'A-0013' }, reason: 'SALE_NOT_APPLIED' });

  expect(cardActions(retained, 'me', true).confirm).toBe(false);
  expect(cardReason(retained)).toBe('La venta de un pago no se aplicó');
});

it('groupCards — por columna, y en «Espera» la que más lleva esperando va primero', () => {
  const old = card({ conversationId: 'old', waitingSince: at(0) });
  const recent = card({ conversationId: 'recent', waitingSince: at(3) });
  const person = card({ conversationId: 'p', column: 'PERSON', state: 'PERSON', waitingSince: null });

  const groups = groupCards([recent, person, old]);

  expect(groups.WAITING_PERSON.map((c) => c.conversationId)).toEqual(['old', 'recent']);
  expect(groups.PERSON.map((c) => c.conversationId)).toEqual(['p']);
  expect(groups.CLOSED).toEqual([]);
});

it('CB Board survives a failed refresh — la región viva dice cuántos casos esperan sin dueño', () => {
  const free = card();
  const owned = card({ takenBy: { id: 'u1', name: 'Ana' } });
  const person = card({ column: 'PERSON', state: 'PERSON' });

  expect(unclaimedCountText([])).toBe('');
  expect(unclaimedCountText([free, owned, person])).toBe('1 caso sin tomar');
  expect(unclaimedCountText([free, free, person])).toBe('2 casos sin tomar');
});
