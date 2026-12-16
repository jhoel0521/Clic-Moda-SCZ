import type {
  Author,
  Channel,
  Direction,
  MessageStatus,
} from '../value-objects/conversation-values.js';

// Quién revisó un borrador del agente y cómo: aprobado tal cual, corregido (con el texto original) o
// rechazado (con su motivo).
export interface MessageReview {
  readonly by: string;
  readonly at: Date;
  readonly outcome: 'APPROVED' | 'EDITED' | 'REJECTED';
  readonly reason: string | null;
  readonly originalBody: string | null;
}

// Un mensaje de una conversación: la misma fila es el registro, la cola de entrada y la salida pendiente.
export interface ConversationMessage {
  readonly id: string;
  readonly conversationId: string;
  // El orden de llegada, aunque dos mensajes lleguen en el mismo milisegundo.
  readonly seq: number;
  readonly channel: Channel;
  readonly direction: Direction;
  readonly author: Author;
  readonly body: string | null;
  readonly attachmentId: string | null;
  readonly externalId: string | null;
  readonly status: MessageStatus;
  readonly replyTo: string | null;
  readonly staffId: string | null;
  readonly attempts: number;
  // Entrante: el plazo del reclamo. Saliente: el momento en que pasó a SENDING.
  readonly leaseUntil: Date | null;
  readonly providerMessageId: string | null;
  readonly failure: string | null;
  readonly createdAt: Date;
  readonly sentAt: Date | null;
  // Nulo mientras nadie revisó el borrador (y en todo mensaje que no es un borrador del agente).
  readonly review: MessageReview | null;
}
