import { OrderCode } from '../../../orders/domain/value-objects/order-code.vo.js';
import type { CaseRow } from '../../domain/case-board.reader.port.js';
import { caseReason } from '../../domain/case-column.js';
import type { ConversationListItem } from '../../domain/conversations.repository.port.js';
import type { MessageView } from '../../domain/conversation-messages.repository.port.js';
import type { Conversation } from '../../domain/entities/conversation.entity.js';
import type {
  CaseResult,
  ConversationListItemResult,
  ConversationResult,
  MessageResult,
} from './conversation.dtos.js';

const LAST_BODY_MAX = 120;

export function toConversationResult(conversation: Conversation): ConversationResult {
  return {
    id: conversation.id,
    channel: conversation.channel,
    contactPhone: conversation.contactPhone,
    contactName: conversation.contactName,
    state: conversation.state,
    handoffReason: conversation.handoffReason,
    stateSince: conversation.stateSince,
    lastInboundAt: conversation.lastInboundAt,
    updatedAt: conversation.updatedAt,
  };
}

export function toListItemResult(item: ConversationListItem): ConversationListItemResult {
  const last = item.last && { ...item.last, body: item.last.body?.slice(0, LAST_BODY_MAX) ?? null };
  return { ...toConversationResult(item.conversation), last };
}

// El código legible («A-0012») sale del número del pedido.
const codeOf = (number: number): string => OrderCode.fromNumber(number).toString();

function reasonOf(row: CaseRow): string | null {
  return caseReason({
    state: row.conversation.state,
    handoffReason: row.conversation.handoffReason,
    hasDraft: row.draftId !== null,
    hasRetainedSale: row.retainedSale !== null,
    hasHeldOrder: row.heldOrder !== null,
  });
}

// La tarjeta de un caso: el estado y la columna del chat, su motivo en palabras de la API, quién lo tomó
// y los pedidos del mismo teléfono. `waitingSince` solo existe mientras el chat espera a una persona.
export function toCaseResult(row: CaseRow): CaseResult {
  const { conversation: chat, heldOrder, retainedSale } = row;
  return {
    conversationId: chat.id,
    contactName: chat.contactName,
    contactPhone: chat.contactPhone,
    state: chat.state,
    column: row.column,
    reason: reasonOf(row),
    takenBy: chat.takenBy ? { id: chat.takenBy, name: row.takenByName ?? 'Personal' } : null,
    waitingSince: chat.state === 'WAITING_PERSON' ? chat.stateSince : null,
    lastMessage: row.last && { ...row.last, body: row.last.body?.slice(0, LAST_BODY_MAX) ?? null },
    heldOrder: heldOrder && {
      id: heldOrder.id,
      code: codeOf(heldOrder.number),
      totalCents: heldOrder.totalCents,
      expiresAt: heldOrder.expiresAt,
    },
    retainedSale: retainedSale && { id: retainedSale.id, code: codeOf(retainedSale.number) },
    draftId: row.draftId,
  };
}

export function toMessageResult({ message, attachment }: MessageView): MessageResult {
  return {
    id: message.id,
    seq: message.seq,
    direction: message.direction,
    author: message.author,
    body: message.body,
    attachment,
    status: message.status,
    failure: message.failure,
    createdAt: message.createdAt,
    sentAt: message.sentAt,
  };
}
