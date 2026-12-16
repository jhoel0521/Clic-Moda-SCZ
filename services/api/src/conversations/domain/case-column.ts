import type { ConversationState, HandoffReason } from './value-objects/conversation-values.js';

export const CASE_COLUMNS = ['AGENT', 'WAITING_PERSON', 'PERSON', 'HELD', 'CLOSED'] as const;
export type CaseColumn = (typeof CASE_COLUMNS)[number];

// Motivos que solo existen en las tarjetas: no son un motivo de derivación del chat.
export const CARD_REASONS = {
  DRAFT_PENDING: 'DRAFT_PENDING',
  SALE_NOT_APPLIED: 'SALE_NOT_APPLIED',
} as const;

// Los hechos de un chat con los que se decide su columna.
export interface CaseFacts {
  readonly state: ConversationState;
  readonly handoffReason: HandoffReason | null;
  // Hay un borrador del agente por aprobar.
  readonly hasDraft: boolean;
  // El teléfono tiene un pedido `CONFIRMING` con `SALE_NOT_APPLIED`.
  readonly hasRetainedSale: boolean;
  // El teléfono tiene un pedido `RESERVED`.
  readonly hasHeldOrder: boolean;
}

// Una sola columna por caso; si le corresponden dos, gana la que pide que una persona actúe (D2).
export function caseColumn(facts: CaseFacts): CaseColumn {
  if (facts.state === 'WAITING_PERSON' || facts.hasDraft || facts.hasRetainedSale) {
    return 'WAITING_PERSON';
  }
  if (facts.state === 'PERSON') return 'PERSON';
  if (facts.state === 'CLOSED') return 'CLOSED';
  return facts.hasHeldOrder ? 'HELD' : 'AGENT';
}

// El motivo que muestra la tarjeta: el del chat si espera o lo atiende una persona, y si no, el que
// la puso en «espera a una persona». Sin motivo, nulo.
export function caseReason(facts: CaseFacts): string | null {
  const column = caseColumn(facts);
  if (column === 'AGENT' || column === 'HELD') return null;
  if (facts.state === 'WAITING_PERSON') return facts.handoffReason;
  if (column === 'WAITING_PERSON') {
    return facts.hasDraft ? CARD_REASONS.DRAFT_PENDING : CARD_REASONS.SALE_NOT_APPLIED;
  }
  return facts.handoffReason;
}
