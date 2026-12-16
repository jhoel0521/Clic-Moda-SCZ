import type { CaseCard, CaseList } from '../lib/cases';

// 10:42 en La Paz.
export const SERVER_NOW = '2026-12-15T14:42:00Z';

export const minutesBefore = (minutes: number, now = SERVER_NOW): string =>
  new Date(Date.parse(now) - minutes * 60_000).toISOString();

export const ORDER_A = '5a3b1c52-9b7e-4d21-8c63-5a0e7d9b1f01';
export const ORDER_B = '5a3b1c52-9b7e-4d21-8c63-5a0e7d9b1f02';

// Una tarjeta que espera a una persona desde hace 1 minuto, sin tomar.
export const caseCard = (over: Partial<CaseCard> = {}): CaseCard => ({
  conversationId: 'c1',
  contactName: 'Ana',
  contactPhone: '+59171234567',
  state: 'WAITING_PERSON',
  column: 'WAITING_PERSON',
  reason: 'ASKED_FOR_PERSON',
  takenBy: null,
  waitingSince: minutesBefore(1),
  lastMessage: {
    author: 'CUSTOMER',
    body: 'Quiero hablar con alguien',
    hasAttachment: false,
    createdAt: minutesBefore(1),
  },
  heldOrder: null,
  retainedSale: null,
  draftId: null,
  ...over,
});

// Un chat del agente con un pedido apartado en espera de pago.
export const heldCard = (over: Partial<CaseCard> = {}, order: Partial<NonNullable<CaseCard['heldOrder']>> = {}) =>
  caseCard({
    conversationId: 'c2',
    state: 'AGENT',
    column: 'HELD',
    reason: null,
    waitingSince: null,
    heldOrder: { id: ORDER_A, code: 'A-0012', totalCents: 34990, expiresAt: '2026-12-15T22:30:00Z', ...order },
    ...over,
  });

export function caseList(items: CaseCard[], serverNow = SERVER_NOW): CaseList {
  const counts = { AGENT: 0, WAITING_PERSON: 0, PERSON: 0, HELD: 0, CLOSED: 0 };
  for (const card of items) counts[card.column] += 1;
  return { serverNow, counts, items };
}

// Lo que responden las rutas de arriba del tablero: el interruptor y el estado del agente.
export const HEADER_ROUTES = {
  'GET channel/agent-switch': { enabled: true, changedAt: '2026-12-15T09:00:00Z', changedBy: null },
  'GET agent/status': {
    model: 'scripted',
    mode: 'autonomous',
    monthSpentUsd: 0,
    monthBudgetUsd: 10,
    alert: false,
    cut: false,
  },
};
