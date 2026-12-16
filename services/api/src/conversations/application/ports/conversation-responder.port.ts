import type { HandoffReason } from '../../domain/value-objects/conversation-values.js';

export interface ResponderInput {
  readonly conversationId: string;
  readonly inboundMessageId: string;
}

// Lo que decide quien responde: un texto que sale ahora, un borrador (modo copiloto) o pasar el caso a una persona.
export type ResponderDecision =
  | { readonly kind: 'REPLY'; readonly body: string }
  | { readonly kind: 'DRAFT'; readonly body: string }
  | { readonly kind: 'HANDOFF'; readonly reason: HandoffReason };

// El único punto de enchufe del agente de ventas: este change lo cumple con un respondedor que siempre deriva.
export interface ConversationResponderPort {
  respond(input: ResponderInput): Promise<ResponderDecision>;
}

export const CONVERSATION_RESPONDER = Symbol('ConversationResponderPort');
