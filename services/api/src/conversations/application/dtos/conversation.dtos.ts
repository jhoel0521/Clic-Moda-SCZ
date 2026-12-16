import type { CaseColumn } from '../../domain/case-column.js';
import type {
  Author,
  Channel,
  ConversationState,
  Direction,
  HandoffReason,
  MessageStatus,
} from '../../domain/value-objects/conversation-values.js';

export interface ReceiveInboundCommand {
  readonly channel: Channel;
  // El id del mensaje en el canal: lo que evita guardarlo dos veces.
  readonly externalId: string;
  readonly phone: string;
  readonly name?: string | null;
  readonly body?: string | null;
  // Los bytes del adjunto; su tipo se reconoce por ellos, no por lo que diga quien lo manda.
  readonly attachment?: { readonly bytes: Uint8Array } | null;
  // Cuándo llegó; sin él, la hora del reloj del servidor.
  readonly receivedAt?: Date;
}

export interface ReceiveInboundResult {
  readonly conversationId: string;
  readonly messageId: string;
  readonly duplicate: boolean;
}

export type SendOutcome = 'SENT' | 'FAILED' | 'DISCARDED' | 'SENDING' | 'SKIPPED';

export interface SendStaffMessageCommand {
  readonly conversationId: string;
  readonly staffId: string;
  readonly body: string;
}

export interface ConversationResult {
  readonly id: string;
  readonly channel: Channel;
  readonly contactPhone: string;
  readonly contactName: string | null;
  readonly state: ConversationState;
  readonly handoffReason: HandoffReason | null;
  readonly stateSince: Date;
  readonly lastInboundAt: Date | null;
  readonly updatedAt: Date;
}

export interface LastMessageResult {
  readonly author: string;
  // Hasta 120 caracteres.
  readonly body: string | null;
  readonly hasAttachment: boolean;
  readonly createdAt: Date;
}

export interface ConversationListItemResult extends ConversationResult {
  readonly last: LastMessageResult | null;
}

export interface ConversationsPageResult {
  readonly items: readonly ConversationListItemResult[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
}

export interface MessageResult {
  readonly id: string;
  readonly seq: number;
  readonly direction: Direction;
  readonly author: Author;
  readonly body: string | null;
  readonly attachment: {
    readonly id: string;
    readonly contentType: string;
    readonly sizeBytes: number;
  } | null;
  readonly status: MessageStatus;
  readonly failure: string | null;
  readonly createdAt: Date;
  readonly sentAt: Date | null;
}

export interface MessagesResult {
  readonly messages: readonly MessageResult[];
}

export interface AttachmentResult {
  readonly contentType: string;
  readonly bytes: Uint8Array;
}

export interface AgentSwitchResult {
  readonly enabled: boolean;
  readonly changedAt: Date;
  readonly changedBy: string | null;
}

export interface SetAgentSwitchResult extends AgentSwitchResult {
  // Cuántos chats pasaron a una persona al apagar.
  readonly handedOff: number;
}

export interface ChannelInfoResult {
  readonly adapter: string;
}

// El tablero de casos (admin-orders-crm): una tarjeta por conversación.
export interface CaseResult {
  readonly conversationId: string;
  readonly contactName: string | null;
  readonly contactPhone: string;
  readonly state: ConversationState;
  readonly column: CaseColumn;
  readonly reason: string | null;
  readonly takenBy: { readonly id: string; readonly name: string } | null;
  readonly waitingSince: Date | null;
  readonly lastMessage: LastMessageResult | null;
  readonly heldOrder: {
    readonly id: string;
    readonly code: string;
    readonly totalCents: number;
    readonly expiresAt: Date | null;
  } | null;
  readonly retainedSale: { readonly id: string; readonly code: string } | null;
  readonly draftId: string | null;
}

export interface CasesResult {
  readonly serverNow: Date;
  readonly counts: Readonly<Record<CaseColumn, number>>;
  readonly items: readonly CaseResult[];
}

export interface CaseAlertsResult {
  readonly serverNow: Date;
  readonly unclaimed: readonly { readonly conversationId: string; readonly waitingSince: Date }[];
}

// Un borrador pendiente con el contacto de su chat (`GET /drafts`).
export interface DraftItemResult {
  readonly id: string;
  readonly conversationId: string;
  readonly contactName: string | null;
  readonly contactPhone: string;
  readonly body: string | null;
  readonly createdAt: Date;
}

export interface DraftsResult {
  readonly items: readonly DraftItemResult[];
}
