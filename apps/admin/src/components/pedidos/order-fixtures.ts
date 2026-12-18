import type { Order, OrderLine } from '../../lib/orders';
import type { Refund } from '../../lib/refunds';
import { fakeApi } from '../../test/fake-api';

// Pedidos de ejemplo para las pruebas de la página. El id tiene forma de uuid: la página no llama a la API con otro.
export const ID = '0c1b7b0e-5a53-4b7b-9a53-0d2b2b1f0a12';
export const GET = `GET orders/${ID}`;
export const HISTORY = `GET orders/${ID}/history`;
export const route = (suffix: string, method = 'POST'): string => `${method} orders/${ID}/${suffix}`;

export const line = (over: Partial<OrderLine> = {}): OrderLine => ({
  lineNo: 1,
  sku: 'S-37',
  units: 1,
  priceCents: 28000,
  productName: 'Sandalia Mia',
  slug: null,
  size: '37',
  color: 'beige',
  photo: null,
  reservationStatus: 'SOLD',
  location: null,
  ...over,
});

// Los pasos de la entrega y la devolución, todavía sin dar.
const NO_STEPS = {
  preparedAt: null,
  sentAt: null,
  sentBy: null,
  deliveredAt: null,
  returnedAt: null,
  returnedBy: null,
  returnReason: null,
  returnedLines: [],
  pickupAt: null,
  note: null,
  tracking: null,
  returnNote: null,
  problem: null,
  restock: [],
} satisfies Partial<Order>;

const CONTACT: Order['contact'] = {
  phone: '+59171234567',
  name: 'Ana',
  recipientName: null,
  recipientPhone: null,
  deliveryAddress: null,
  city: null,
};

// Un pedido pagado de recojo, por preparar. `over` cambia lo que cada prueba necesita.
export const order = (over: Partial<Order> = {}): Order => ({
  id: ID,
  number: 12,
  code: 'A-0012',
  status: 'PAID',
  source: 'WEB',
  totalCents: 28000,
  deliveryMode: 'PICKUP',
  createdAt: '2026-12-15T10:00:00Z',
  expiresAt: null,
  attentionReason: null,
  paymentClaimedAt: null,
  paidAt: '2026-12-15T13:00:00Z',
  deliveryStatus: 'PENDING',
  ...NO_STEPS,
  contact: CONTACT,
  lines: [line()],
  refunds: [],
  refundDue: null,
  ...over,
});

// Un pedido apartado que espera el pago.
export const reserved = (over: Partial<Order> = {}): Order =>
  order({
    status: 'RESERVED',
    paidAt: null,
    expiresAt: '2026-12-15T18:30:00Z',
    lines: [line({ reservationStatus: 'ACTIVE' })],
    ...over,
  });

export const home = (over: Partial<Order> = {}): Order => order({ deliveryMode: 'DELIVERY', ...over });

export const withAddress = (value: Order, deliveryAddress: string): Order => ({
  ...value,
  contact: { ...value.contact, deliveryAddress },
});

export const prepared = (over: Partial<Order> = {}): Order =>
  order({ deliveryStatus: 'PREPARED', preparedAt: '2026-12-15T14:00:00Z', ...over });

export const sent = (over: Partial<Order> = {}): Order =>
  home({ deliveryStatus: 'SENT', preparedAt: '2026-12-15T14:00:00Z', sentAt: '2026-12-15T15:00:00Z', ...over });

export const delivered = (over: Partial<Order> = {}): Order =>
  prepared({ deliveryStatus: 'DELIVERED', deliveredAt: '2026-12-15T19:00:00Z', ...over });

// La API de la página: el pedido que lee y un historial vacío, más lo que cada prueba agregue.
export function pageApi(get: unknown, extra: Record<string, unknown> = {}) {
  return fakeApi({ [GET]: get, [HISTORY]: { items: [] }, ...extra });
}

// ---------------------------------------------------------------------------------------------------------
// Devoluciones (order-refunds)

export const PERSON = '7d0c2f4e-1b8a-4c3e-9f2a-5e6d7c8b9a01';

// Una devolución del cierre por devolver, de Bs 280,00, abierta el 17/12. `over` cambia lo demás.
export const refund = (over: Partial<Refund> = {}): Refund => ({
  no: 1,
  kind: 'RETURN',
  status: 'DUE',
  amountCents: 28000,
  note: null,
  openedAt: '2026-12-17T14:00:00Z',
  openedBy: PERSON,
  afterDelivery: false,
  returnedCents: null,
  method: null,
  doneNote: null,
  doneAt: null,
  doneBy: null,
  voidNote: null,
  voidedAt: null,
  voidedBy: null,
  lines: [],
  ...over,
});

export const DONE_AT = '2026-12-17T16:00:00Z';
export const VOIDED_AT = '2026-12-17T17:00:00Z';

// Registrada por QR con todo el monto.
export const doneRefund = (over: Partial<Refund> = {}): Refund =>
  refund({ status: 'DONE', returnedCents: 28000, method: 'QR', doneAt: DONE_AT, doneBy: PERSON, ...over });

// Quitada con su motivo.
export const voidRefund = (over: Partial<Refund> = {}): Refund =>
  refund({ status: 'VOID', voidNote: 'El pago era de otro pedido', voidedAt: VOIDED_AT, voidedBy: PERSON, ...over });

// Un pedido cerrado con devolución, con la devolución del cierre por devolver.
export const closedOrder = (over: Partial<Order> = {}): Order =>
  order({
    deliveryStatus: 'RETURNED',
    returnedAt: '2026-12-17T14:00:00Z',
    returnReason: 'NOT_DELIVERED',
    refunds: [refund()],
    ...over,
  });

// Dos pares: «Mocasín 37 café» de Bs 200,00 y «Sandalia Mia 37 beige» de Bs 280,00.
export const MOCASSIN = line({ lineNo: 2, sku: 'M-37', priceCents: 20000, productName: 'Mocasín', color: 'café' });
export const twoPairs = (over: Partial<Order> = {}): Order =>
  order({ totalCents: 48000, lines: [line(), MOCASSIN], ...over });

// La devolución del mocasín apartado, por devolver.
export const pairRefund = (over: Partial<Refund> = {}): Refund =>
  refund({ kind: 'PAIRS', amountCents: 20000, lines: [{ lineNo: 2, units: 1, restock: false, state: null }], ...over });
