import type {
  ConversationMessage,
  MessageReview,
} from '../../domain/entities/conversation-message.entity.js';
import { Conversation } from '../../domain/entities/conversation.entity.js';
import type {
  Author,
  Channel,
  ConversationState,
  Direction,
  MessageStatus,
} from '../../domain/value-objects/conversation-values.js';

export { rowsOf } from '../../../shared/infrastructure/database/rows-of.js';

export interface ConversationRow {
  id: string;
  channel: string;
  contact_phone: string;
  contact_name: string | null;
  state: string;
  handoff_reason: string | null;
  state_since: Date;
  last_inbound_at: Date | null;
  taken_by: string | null;
  taken_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export function toConversation(row: ConversationRow): Conversation {
  return Conversation.of({
    id: row.id,
    channel: row.channel as Channel,
    contactPhone: row.contact_phone,
    contactName: row.contact_name,
    state: row.state as ConversationState,
    handoffReason: row.handoff_reason,
    stateSince: row.state_since,
    lastInboundAt: row.last_inbound_at,
    takenBy: row.taken_by,
    takenAt: row.taken_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}

export interface MessageRow {
  id: string;
  conversation_id: string;
  seq: string; // bigint llega como texto
  channel: string;
  direction: string;
  author: string;
  body: string | null;
  attachment_id: string | null;
  external_id: string | null;
  status: string;
  reply_to: string | null;
  staff_id: string | null;
  attempts: number;
  lease_until: Date | null;
  provider_message_id: string | null;
  failure: string | null;
  created_at: Date;
  sent_at: Date | null;
  reviewed_by?: string | null;
  reviewed_at?: Date | null;
  review_outcome?: string | null;
  review_reason?: string | null;
  original_body?: string | null;
}

function toReview(row: MessageRow): MessageReview | null {
  if (!row.reviewed_by || !row.reviewed_at) return null;
  return {
    by: row.reviewed_by,
    at: row.reviewed_at,
    outcome: row.review_outcome as MessageReview['outcome'],
    reason: row.review_reason ?? null,
    originalBody: row.original_body ?? null,
  };
}

export function toMessage(row: MessageRow): ConversationMessage {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    seq: Number(row.seq),
    channel: row.channel as Channel,
    direction: row.direction as Direction,
    author: row.author as Author,
    body: row.body,
    attachmentId: row.attachment_id,
    externalId: row.external_id,
    status: row.status as MessageStatus,
    replyTo: row.reply_to,
    staffId: row.staff_id,
    attempts: row.attempts,
    leaseUntil: row.lease_until,
    providerMessageId: row.provider_message_id,
    failure: row.failure,
    createdAt: row.created_at,
    sentAt: row.sent_at,
    review: toReview(row),
  };
}
