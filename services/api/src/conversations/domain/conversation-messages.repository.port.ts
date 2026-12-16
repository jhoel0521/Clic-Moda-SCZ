import type { Conversation } from './entities/conversation.entity.js';
import type { ConversationMessage } from './entities/conversation-message.entity.js';
import type {
  Author,
  Channel,
  HandoffReason,
  InboundStatus,
  OutboundStatus,
} from './value-objects/conversation-values.js';

export interface ReceiveInput {
  readonly channel: Channel;
  readonly externalId: string;
  readonly phone: string;
  readonly name: string | null;
  readonly body: string | null;
  readonly attachment: { readonly bytes: Uint8Array; readonly contentType: string } | null;
  readonly receivedAt: Date;
}

export interface ReceiveResult {
  readonly conversationId: string;
  readonly messageId: string;
  readonly duplicate: boolean;
}

export interface SaveReplyInput {
  readonly conversationId: string;
  readonly replyTo: string;
  readonly author: Extract<Author, 'AGENT' | 'SYSTEM'>;
  readonly body: string;
  readonly status: Extract<OutboundStatus, 'PENDING' | 'DRAFT'>;
}

export interface HandOffResult {
  readonly conversation: Conversation;
  // La respuesta fija guardada (pendiente de enviar) o nula si no tocaba una.
  readonly reply: ConversationMessage | null;
}

export interface HistoryEntry {
  readonly author: Author;
  readonly body: string | null;
  readonly hasAttachment: boolean;
  readonly createdAt: Date;
}

export interface StoredAttachment {
  readonly id: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly bytes: Uint8Array;
}

export interface MessageAttachmentInfo {
  readonly id: string;
  readonly contentType: string;
  readonly sizeBytes: number;
}

export interface MessageView {
  readonly message: ConversationMessage;
  readonly attachment: MessageAttachmentInfo | null;
}

// Aprobar o corregir un borrador: `body` es el texto corregido, o nulo para enviarlo tal cual.
export interface ApproveDraftInput {
  readonly conversationId: string;
  readonly messageId: string;
  readonly by: string;
  readonly body: string | null;
  readonly now: Date;
}

export interface RejectDraftInput {
  readonly conversationId: string;
  readonly messageId: string;
  readonly by: string;
  // El motivo ya armado: el código, con `: nota` si la hay.
  readonly reason: string;
  readonly now: Date;
}

// Lo que pasó con la revisión: el mensaje como quedó, que no hay tal borrador en ese chat, o que otra
// persona ya lo revisó.
export type DraftReviewResult =
  | { readonly kind: 'REVIEWED'; readonly message: ConversationMessage }
  | { readonly kind: 'NOT_FOUND' }
  | { readonly kind: 'ALREADY_REVIEWED' };

// Un borrador pendiente con el contacto del chat al que pertenece.
export interface DraftView {
  readonly message: ConversationMessage;
  readonly contactName: string | null;
  readonly contactPhone: string;
}

export interface ConversationMessagesRepository {
  // Una transacción: busca o crea la conversación, aplica `receive`, guarda el adjunto y el mensaje.
  // Un id externo repetido no cambia nada y devuelve el mensaje que ya estaba.
  receive(input: ReceiveInput, now: Date): Promise<ReceiveResult>;
  // El entrante más antiguo sin terminar de su conversación, ya reclamado (intento sumado, plazo puesto).
  claimNextInbound(now: Date, leaseSeconds: number): Promise<ConversationMessage | null>;
  // Termina solo si el mensaje sigue en proceso con ese intento: quien perdió el plazo no pisa al nuevo.
  finishInbound(
    id: string,
    attempts: number,
    status: Extract<InboundStatus, 'DONE' | 'SKIPPED'>
  ): Promise<boolean>;
  findById(id: string): Promise<ConversationMessage | null>;
  replyTo(inboundId: string, author: Author): Promise<ConversationMessage | null>;
  // `ON CONFLICT` devuelve la respuesta que ya existía.
  saveReply(input: SaveReplyInput, now: Date): Promise<ConversationMessage>;
  // Guarda el mensaje de la persona y aplica `staffWrote`, en una transacción; si nadie tenía el caso, la
  // persona lo toma. Nulo si no hay chat.
  saveStaffMessage(
    conversationId: string,
    staffId: string,
    body: string,
    now: Date
  ): Promise<ConversationMessage | null>;
  // Una sola sentencia condicional: el borrador `DRAFT` del agente sin revisar pasa a `PENDING` con quién
  // lo revisó y, si el texto cambió, el original. Dos personas a la vez: solo una gana.
  approveDraft(input: ApproveDraftInput): Promise<DraftReviewResult>;
  // Igual, pero el borrador pasa a `DISCARDED` con el motivo y no sale nunca.
  rejectDraft(input: RejectDraftInput): Promise<DraftReviewResult>;
  // Los borradores pendientes de todos los chats, el más viejo primero.
  listDrafts(limit: number): Promise<DraftView[]>;
  // Aplica `handOff` y guarda la respuesta fija si toca (y hay mensaje al que responder), en una transacción.
  handOff(
    conversationId: string,
    reason: HandoffReason,
    replyTo: string | null,
    now: Date
  ): Promise<HandOffResult | null>;
  // PENDING a SENDING, ya confirmado. Una respuesta del agente solo se reclama con el chat en AGENT y el
  // agente encendido. Nulo si no se reclamó.
  claimOutbound(id: string, now: Date): Promise<ConversationMessage | null>;
  markSent(id: string, providerMessageId: string, now: Date): Promise<boolean>;
  markFailed(id: string, failure: string, now: Date): Promise<boolean>;
  // Solo un PENDING pasa a DISCARDED.
  markDiscarded(id: string): Promise<boolean>;
  // Los SENDING con más de `leaseSeconds` pasan a UNKNOWN. Devuelve las conversaciones afectadas.
  failStaleSending(now: Date, leaseSeconds: number): Promise<string[]>;
  messages(conversationId: string, afterSeq: number, limit: number): Promise<MessageView[]>;
  // Solo autor, texto, si tenía adjunto y hora: nunca teléfono ni nombre.
  history(conversationId: string, limit: number): Promise<HistoryEntry[]>;
  attachment(conversationId: string, attachmentId: string): Promise<StoredAttachment | null>;
}

export const CONVERSATION_MESSAGES = Symbol('ConversationMessagesRepository');
