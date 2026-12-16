import type {
  ApproveDraftInput,
  ConversationMessagesRepository,
  DraftReviewResult,
  DraftView,
  RejectDraftInput,
  HandOffResult,
  HistoryEntry,
  MessageView,
  ReceiveInput,
  ReceiveResult,
  SaveReplyInput,
  StoredAttachment,
} from '../domain/conversation-messages.repository.port.js';
import { Conversation } from '../domain/entities/conversation.entity.js';
import type { ConversationMessage } from '../domain/entities/conversation-message.entity.js';
import {
  type Author,
  type HandoffReason,
  HANDOFF_TEXT,
  type InboundStatus,
} from '../domain/value-objects/conversation-values.js';
import {
  copyOf,
  type InMemoryConversationStore,
  type MessageRecord,
} from './in-memory-conversation-store.js';

// Lo que tiene un mensaje recién creado antes de poner lo suyo.
const BLANK = {
  body: null,
  attachmentId: null,
  externalId: null,
  status: 'PENDING',
  replyTo: null,
  staffId: null,
  attempts: 0,
  leaseUntil: null,
  providerMessageId: null,
  failure: null,
  sentAt: null,
  review: null,
} as const;

const HIDDEN_FROM_HISTORY = new Set(['DRAFT', 'DISCARDED']);

export class InMemoryConversationMessages implements ConversationMessagesRepository {
  constructor(private readonly store: InMemoryConversationStore) {}

  // La siguiente llamada a `method` lanza un error una sola vez (hoy solo `markSent`).
  failNext(method: 'markSent'): void {
    this.store.failOnce.add(method);
  }

  async receive(input: ReceiveInput, now: Date): Promise<ReceiveResult> {
    const same = this.store.messages.find(
      (m) =>
        m.direction === 'IN' && m.channel === input.channel && m.externalId === input.externalId
    );
    if (same) {
      return { conversationId: same.conversationId, messageId: same.id, duplicate: true };
    }
    const conversation = this.receiveInto(this.conversationFor(input, now), input);
    const attachmentId = this.saveAttachment(conversation.id, input);
    const record = this.newRecord(conversation.id, 'IN', 'CUSTOMER', input.receivedAt, {
      body: input.body,
      attachmentId,
      externalId: input.externalId,
      channel: input.channel,
    });
    return { conversationId: conversation.id, messageId: record.id, duplicate: false };
  }

  async claimNextInbound(now: Date, leaseSeconds: number): Promise<ConversationMessage | null> {
    const open = (m: MessageRecord) => m.status === 'PENDING' || m.status === 'PROCESSING';
    const inbound = this.store.messages.filter((m) => m.direction === 'IN');
    const eligible = inbound
      .filter((m) => m.status === 'PENDING' || (m.status === 'PROCESSING' && m.leaseUntil! <= now))
      .filter(
        (m) =>
          !inbound.some((o) => o.conversationId === m.conversationId && o.seq < m.seq && open(o))
      )
      .sort((a, b) => a.seq - b.seq);
    const next = eligible[0];
    if (!next) return null;
    next.status = 'PROCESSING';
    next.attempts += 1;
    next.leaseUntil = new Date(now.getTime() + leaseSeconds * 1000);
    return copyOf(next);
  }

  async finishInbound(
    id: string,
    attempts: number,
    status: Extract<InboundStatus, 'DONE' | 'SKIPPED'>
  ): Promise<boolean> {
    const record = this.store.find(id);
    if (record?.direction !== 'IN' || record.status !== 'PROCESSING') return false;
    if (record.attempts !== attempts) return false;
    record.status = status;
    record.leaseUntil = null;
    return true;
  }

  async findById(id: string): Promise<ConversationMessage | null> {
    const record = this.store.find(id);
    return record ? copyOf(record) : null;
  }

  async replyTo(inboundId: string, author: Author): Promise<ConversationMessage | null> {
    const found = this.store.messages.find((m) => m.replyTo === inboundId && m.author === author);
    return found ? copyOf(found) : null;
  }

  async saveReply(input: SaveReplyInput, now: Date): Promise<ConversationMessage> {
    return this.insertReply(input, now);
  }

  async saveStaffMessage(
    conversationId: string,
    staffId: string,
    body: string,
    now: Date
  ): Promise<ConversationMessage | null> {
    const conversation = this.store.conversations.get(conversationId);
    if (!conversation) return null;
    const written = conversation.staffWrote(now).conversation;
    const taken = written.takenBy === null ? written.take(staffId, now).conversation : written;
    this.store.conversations.set(conversationId, taken);
    const record = this.newRecord(conversationId, 'OUT', 'STAFF', now, { body, staffId });
    return copyOf(record);
  }

  async approveDraft(input: ApproveDraftInput): Promise<DraftReviewResult> {
    const record = this.draftOf(input);
    if (!record) return this.missing(input);
    const edited = input.body !== null && input.body !== record.body;
    const original = edited ? record.body : null;
    const review = { by: input.by, at: input.now, reason: null, originalBody: original };
    record.review = { ...review, outcome: edited ? 'EDITED' : 'APPROVED' };
    record.body = input.body ?? record.body;
    record.status = 'PENDING';
    return { kind: 'REVIEWED', message: copyOf(record) };
  }

  async rejectDraft(input: RejectDraftInput): Promise<DraftReviewResult> {
    const record = this.draftOf(input);
    if (!record) return this.missing(input);
    record.review = {
      ...{ by: input.by, at: input.now, outcome: 'REJECTED' },
      ...{ reason: input.reason, originalBody: null },
    };
    record.status = 'DISCARDED';
    return { kind: 'REVIEWED', message: copyOf(record) };
  }

  async listDrafts(limit: number): Promise<DraftView[]> {
    return this.store.messages
      .filter((m) => m.direction === 'OUT' && m.author === 'AGENT' && m.status === 'DRAFT')
      .filter((m) => m.review === null)
      .sort((a, b) => a.seq - b.seq)
      .slice(0, limit)
      .map((m) => {
        const conversation = this.store.conversations.get(m.conversationId);
        return {
          message: copyOf(m),
          contactName: conversation?.contactName ?? null,
          contactPhone: conversation?.contactPhone ?? '',
        };
      });
  }

  async handOff(
    conversationId: string,
    reason: HandoffReason,
    replyTo: string | null,
    now: Date
  ): Promise<HandOffResult | null> {
    const current = this.store.conversations.get(conversationId);
    if (!current) return null;
    const result = current.handOff(reason, now);
    this.store.conversations.set(conversationId, result.conversation);
    if (!result.sendFixedReply || replyTo === null)
      return { conversation: result.conversation, reply: null };
    const input: SaveReplyInput = {
      conversationId,
      replyTo,
      author: 'SYSTEM',
      body: HANDOFF_TEXT,
      status: 'PENDING',
    };
    return { conversation: result.conversation, reply: this.insertReply(input, now) };
  }

  async claimOutbound(id: string, now: Date): Promise<ConversationMessage | null> {
    const record = this.store.find(id);
    if (record?.direction !== 'OUT' || record.status !== 'PENDING') return null;
    const reviewed = record.review !== null;
    if (record.author === 'AGENT' && !reviewed && !this.agentMaySend(record.conversationId)) {
      return null;
    }
    record.status = 'SENDING';
    record.attempts += 1;
    record.leaseUntil = now;
    return copyOf(record);
  }

  async markSent(id: string, providerMessageId: string, now: Date): Promise<boolean> {
    this.store.checkFailure('markSent');
    const record = this.store.find(id);
    if (record?.status !== 'SENDING') return false;
    Object.assign(record, { status: 'SENT', providerMessageId, sentAt: now });
    return true;
  }

  async markFailed(id: string, failure: string, _now: Date): Promise<boolean> {
    const record = this.store.find(id);
    if (record?.status !== 'SENDING') return false;
    Object.assign(record, { status: 'FAILED', failure });
    return true;
  }

  async markDiscarded(id: string): Promise<boolean> {
    const record = this.store.find(id);
    if (record?.direction !== 'OUT' || record.status !== 'PENDING') return false;
    record.status = 'DISCARDED';
    return true;
  }

  async failStaleSending(now: Date, leaseSeconds: number): Promise<string[]> {
    const limit = now.getTime() - leaseSeconds * 1000;
    const stale = this.store.messages.filter(
      (m) => m.direction === 'OUT' && m.status === 'SENDING' && m.leaseUntil!.getTime() <= limit
    );
    for (const record of stale) record.status = 'UNKNOWN';
    return [...new Set(stale.map((m) => m.conversationId))];
  }

  async messages(conversationId: string, afterSeq: number, limit: number): Promise<MessageView[]> {
    return this.store.messages
      .filter((m) => m.conversationId === conversationId && m.seq > afterSeq)
      .sort((a, b) => a.seq - b.seq)
      .slice(0, limit)
      .map((m) => ({ message: copyOf(m), attachment: this.infoOf(m.attachmentId) }));
  }

  async history(conversationId: string, limit: number): Promise<HistoryEntry[]> {
    const own = this.store.messages
      .filter((m) => m.conversationId === conversationId && !HIDDEN_FROM_HISTORY.has(m.status))
      .sort((a, b) => a.seq - b.seq);
    return own.slice(-limit).map((m) => ({
      author: m.author,
      body: m.body,
      hasAttachment: m.attachmentId !== null,
      createdAt: m.createdAt,
    }));
  }

  async attachment(conversationId: string, attachmentId: string): Promise<StoredAttachment | null> {
    const found = this.store.attachments.get(attachmentId);
    if (found?.conversationId !== conversationId) return null;
    const { id, contentType, sizeBytes, bytes } = found;
    return { id, contentType, sizeBytes, bytes };
  }

  // El borrador del agente sin revisar de ese chat, o nulo.
  private draftOf(ref: { messageId: string; conversationId: string }): MessageRecord | null {
    const record = this.store.find(ref.messageId);
    const isDraft = record?.status === 'DRAFT' && record.review === null;
    const mine = record?.conversationId === ref.conversationId && record.author === 'AGENT';
    return record && isDraft && mine && record.direction === 'OUT' ? record : null;
  }

  private missing(ref: { messageId: string; conversationId: string }): DraftReviewResult {
    const record = this.store.find(ref.messageId);
    const exists = record?.conversationId === ref.conversationId && record.author === 'AGENT';
    return { kind: exists ? 'ALREADY_REVIEWED' : 'NOT_FOUND' };
  }

  private agentMaySend(conversationId: string): boolean {
    const conversation = this.store.conversations.get(conversationId);
    return this.store.agent.enabled && conversation?.state === 'AGENT';
  }

  private infoOf(attachmentId: string | null) {
    const found = attachmentId ? this.store.attachments.get(attachmentId) : undefined;
    return found
      ? { id: found.id, contentType: found.contentType, sizeBytes: found.sizeBytes }
      : null;
  }

  private conversationFor(input: ReceiveInput, now: Date): Conversation {
    const existing = [...this.store.conversations.values()].find(
      (c) => c.channel === input.channel && c.contactPhone === input.phone
    );
    if (existing) return existing;
    return Conversation.of({
      id: this.store.newId(),
      channel: input.channel,
      contactPhone: input.phone,
      contactName: null,
      state: 'AGENT',
      handoffReason: null,
      stateSince: now,
      lastInboundAt: null,
      takenBy: null,
      takenAt: null,
      createdAt: now,
      updatedAt: now,
    });
  }

  private receiveInto(conversation: Conversation, input: ReceiveInput): Conversation {
    let next = conversation.receive(input.receivedAt).conversation;
    if (input.name && input.name !== next.contactName) next = next.withContactName(input.name);
    this.store.conversations.set(next.id, next);
    return next;
  }

  private saveAttachment(conversationId: string, input: ReceiveInput): string | null {
    if (!input.attachment) return null;
    const { bytes, contentType } = input.attachment;
    const id = this.store.newId();
    this.store.attachments.set(id, {
      id,
      conversationId,
      contentType,
      sizeBytes: bytes.length,
      bytes,
    });
    return id;
  }

  private insertReply(input: SaveReplyInput, now: Date): ConversationMessage {
    const same = this.store.messages.find(
      (m) => m.replyTo === input.replyTo && m.author === input.author
    );
    if (same) return copyOf(same);
    const record = this.newRecord(input.conversationId, 'OUT', input.author, now, {
      body: input.body,
      replyTo: input.replyTo,
      status: input.status,
    });
    return copyOf(record);
  }

  private newRecord(
    conversationId: string,
    direction: 'IN' | 'OUT',
    author: Author,
    createdAt: Date,
    extra: Partial<MessageRecord>
  ): MessageRecord {
    const channel = this.store.conversations.get(conversationId)?.channel ?? 'SIMULATOR';
    const identity = { id: this.store.newId(), seq: this.store.nextSeq(), channel };
    const record: MessageRecord = {
      ...BLANK,
      ...identity,
      conversationId,
      direction,
      author,
      createdAt,
      ...extra,
    };
    this.store.messages.push(record);
    return record;
  }
}
