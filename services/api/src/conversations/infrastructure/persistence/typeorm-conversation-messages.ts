import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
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
} from '../../domain/conversation-messages.repository.port.js';
import type { ConversationMessage } from '../../domain/entities/conversation-message.entity.js';
import {
  type Author,
  HANDOFF_TEXT,
  type HandoffReason,
  type InboundStatus,
} from '../../domain/value-objects/conversation-values.js';
import {
  type ConversationRow,
  type MessageRow,
  rowsOf,
  toConversation,
  toMessage,
} from './conversation.rows.js';
import { lockConversation, persistConversation } from './typeorm-conversations.repository.js';

// El reclamo de un mensaje entrante (D4): una sola sentencia, ya confirmada. Solo se reclama el más
// antiguo sin terminar de su conversación; `SKIP LOCKED` evita que dos trabajadores tomen el mismo.
const CLAIM_INBOUND = `
  UPDATE conversation_messages m
  SET status = 'PROCESSING', attempts = m.attempts + 1, lease_until = $2
  WHERE m.id = (
    SELECT i.id FROM conversation_messages i
    WHERE i.direction = 'IN'
      AND (i.status = 'PENDING' OR (i.status = 'PROCESSING' AND i.lease_until <= $1))
      AND NOT EXISTS (
        SELECT 1 FROM conversation_messages o
        WHERE o.conversation_id = i.conversation_id AND o.direction = 'IN'
          AND o.seq < i.seq AND o.status IN ('PENDING', 'PROCESSING'))
    ORDER BY i.seq LIMIT 1
    FOR UPDATE SKIP LOCKED)
  RETURNING m.*`;

// El reclamo de una salida (D5): una respuesta del agente solo sale con el chat en AGENT y el agente
// encendido, salvo un borrador que una persona ya revisó: ese sale aunque el chat haya cambiado de estado.
const CLAIM_OUTBOUND = `
  UPDATE conversation_messages m
  SET status = 'SENDING', attempts = m.attempts + 1, lease_until = $2
  WHERE m.id = $1 AND m.direction = 'OUT' AND m.status = 'PENDING'
    AND (m.author <> 'AGENT' OR m.reviewed_by IS NOT NULL OR (
      EXISTS (SELECT 1 FROM conversations c WHERE c.id = m.conversation_id AND c.state = 'AGENT')
      AND (SELECT s.agent_enabled FROM channel_settings s WHERE s.id = 1)))
  RETURNING m.*`;

// Aprobar o corregir (D4): una sola sentencia; el que llega segundo no encuentra un borrador sin revisar.
// En un UPDATE todo lo de la derecha lee la fila de antes, así que `body` es el original.
const APPROVE_DRAFT = `
  UPDATE conversation_messages
  SET status = 'PENDING', reviewed_by = $3::uuid, reviewed_at = $4::timestamptz,
      review_outcome = CASE WHEN $5::text IS NOT NULL AND $5::text <> body THEN 'EDITED' ELSE 'APPROVED' END,
      original_body = CASE WHEN $5::text IS NOT NULL AND $5::text <> body THEN body END,
      body = COALESCE($5::text, body)
  WHERE id = $1 AND conversation_id = $2 AND direction = 'OUT' AND author = 'AGENT'
    AND status = 'DRAFT' AND reviewed_by IS NULL
  RETURNING *`;

const REJECT_DRAFT = `
  UPDATE conversation_messages
  SET status = 'DISCARDED', reviewed_by = $3::uuid, reviewed_at = $4::timestamptz,
      review_outcome = 'REJECTED', review_reason = $5::text
  WHERE id = $1 AND conversation_id = $2 AND direction = 'OUT' AND author = 'AGENT'
    AND status = 'DRAFT' AND reviewed_by IS NULL
  RETURNING *`;

const DRAFT_EXISTS = `
  SELECT id FROM conversation_messages
  WHERE id = $1 AND conversation_id = $2 AND direction = 'OUT' AND author = 'AGENT'`;

const LIST_DRAFTS = `
  SELECT m.*, c.contact_name, c.contact_phone
  FROM conversation_messages m JOIN conversations c ON c.id = m.conversation_id
  WHERE m.direction = 'OUT' AND m.author = 'AGENT' AND m.status = 'DRAFT' AND m.reviewed_by IS NULL
  ORDER BY m.seq LIMIT $1`;

const INSERT_REPLY = `
  INSERT INTO conversation_messages
    (id, conversation_id, channel, direction, author, body, status, reply_to, created_at)
  SELECT $1::uuid, c.id, c.channel, 'OUT', $3::varchar, $4::text, $5::varchar, $6::uuid, $7::timestamptz
  FROM conversations c WHERE c.id = $2::uuid
  ON CONFLICT (reply_to, author) WHERE reply_to IS NOT NULL DO NOTHING
  RETURNING *`;

const INSERT_STAFF = `
  INSERT INTO conversation_messages
    (id, conversation_id, channel, direction, author, body, status, staff_id, created_at)
  SELECT $1::uuid, c.id, c.channel, 'OUT', 'STAFF', $3::text, 'PENDING', $4::uuid, $5::timestamptz
  FROM conversations c WHERE c.id = $2::uuid
  RETURNING *`;

const INSERT_INBOUND = `
  INSERT INTO conversation_messages
    (id, conversation_id, channel, direction, author, body, attachment_id, external_id, status, created_at)
  VALUES ($1, $2, $3, 'IN', 'CUSTOMER', $4, $5, $6, 'PENDING', $7)
  ON CONFLICT (channel, external_id) WHERE direction = 'IN' DO NOTHING
  RETURNING id`;

const UPSERT_CONVERSATION = `
  INSERT INTO conversations
    (id, channel, contact_phone, contact_name, state, state_since, created_at, updated_at)
  VALUES ($1, $2, $3, $4, 'AGENT', $5, $5, $5)
  ON CONFLICT (channel, contact_phone) DO UPDATE SET updated_at = conversations.updated_at
  RETURNING *`;

const MESSAGES = `
  SELECT m.*, a.content_type AS att_type, a.size_bytes AS att_size
  FROM conversation_messages m LEFT JOIN chat_attachments a ON a.id = m.attachment_id
  WHERE m.conversation_id = $1 AND m.seq > $2 ORDER BY m.seq LIMIT $3`;

const HISTORY = `
  SELECT author, body, has_attachment, created_at FROM (
    SELECT seq, author, body, (attachment_id IS NOT NULL) AS has_attachment, created_at
    FROM conversation_messages
    WHERE conversation_id = $1 AND status NOT IN ('DRAFT', 'DISCARDED')
    ORDER BY seq DESC LIMIT $2) t
  ORDER BY seq`;

// Un mensaje repetido deshace toda la transacción de `receive`: no queda ni la conversación tocada ni el adjunto.
class DuplicateInbound extends Error {}

type Runner = Pick<EntityManager, 'query'>;

async function messageBy(
  runner: Runner,
  sql: string,
  params: unknown[]
): Promise<ConversationMessage | null> {
  const [row] = rowsOf<MessageRow>(await runner.query(sql, params));
  return row ? toMessage(row) : null;
}

async function ids(runner: Runner, sql: string, params: unknown[]): Promise<string[]> {
  return rowsOf<{ id: string }>(await runner.query(sql, params)).map((row) => row.id);
}

// Guarda la respuesta; si ya había una (mismo mensaje y autor) devuelve la que estaba.
async function insertReply(
  runner: Runner,
  input: SaveReplyInput,
  now: Date
): Promise<ConversationMessage> {
  const params = [
    randomUUID(),
    input.conversationId,
    input.author,
    input.body,
    input.status,
    input.replyTo,
    now,
  ];
  const saved = await messageBy(runner, INSERT_REPLY, params);
  if (saved) return saved;
  const sql = 'SELECT * FROM conversation_messages WHERE reply_to = $1 AND author = $2';
  const existing = await messageBy(runner, sql, [input.replyTo, input.author]);
  if (!existing) throw new Error('No se pudo guardar la respuesta');
  return existing;
}

@Injectable()
export class TypeOrmConversationMessages implements ConversationMessagesRepository {
  constructor(private readonly dataSource: DataSource) {}

  async receive(input: ReceiveInput, now: Date): Promise<ReceiveResult> {
    const known = await this.knownInbound(input);
    if (known) return known;
    try {
      return await this.dataSource.transaction((manager) => this.receiveIn(manager, input, now));
    } catch (error) {
      if (!(error instanceof DuplicateInbound)) throw error;
      const repeated = await this.knownInbound(input);
      if (!repeated) throw error;
      return repeated;
    }
  }

  async claimNextInbound(now: Date, leaseSeconds: number): Promise<ConversationMessage | null> {
    const leaseUntil = new Date(now.getTime() + leaseSeconds * 1000);
    return messageBy(this.dataSource, CLAIM_INBOUND, [now, leaseUntil]);
  }

  async finishInbound(
    id: string,
    attempts: number,
    status: Extract<InboundStatus, 'DONE' | 'SKIPPED'>
  ): Promise<boolean> {
    const done = await ids(
      this.dataSource,
      `UPDATE conversation_messages SET status = $3, lease_until = NULL
       WHERE id = $1 AND direction = 'IN' AND status = 'PROCESSING' AND attempts = $2
       RETURNING id`,
      [id, attempts, status]
    );
    return done.length > 0;
  }

  findById(id: string): Promise<ConversationMessage | null> {
    return messageBy(this.dataSource, 'SELECT * FROM conversation_messages WHERE id = $1', [id]);
  }

  replyTo(inboundId: string, author: Author): Promise<ConversationMessage | null> {
    const sql = 'SELECT * FROM conversation_messages WHERE reply_to = $1 AND author = $2';
    return messageBy(this.dataSource, sql, [inboundId, author]);
  }

  saveReply(input: SaveReplyInput, now: Date): Promise<ConversationMessage> {
    return insertReply(this.dataSource, input, now);
  }

  async saveStaffMessage(
    conversationId: string,
    staffId: string,
    body: string,
    now: Date
  ): Promise<ConversationMessage | null> {
    return this.dataSource.transaction(async (manager) => {
      const current = await lockConversation(manager, conversationId);
      if (!current) return null;
      const written = current.staffWrote(now);
      // Si nadie tenía el caso, quien escribe lo toma (D4).
      const owned = written.conversation.takenBy === null;
      const conversation = owned
        ? written.conversation.take(staffId, now).conversation
        : written.conversation;
      if (written.changed || owned) await persistConversation(manager, conversation);
      const params = [randomUUID(), conversationId, body, staffId, now];
      return messageBy(manager, INSERT_STAFF, params);
    });
  }

  async approveDraft(input: ApproveDraftInput): Promise<DraftReviewResult> {
    const params = [input.messageId, input.conversationId, input.by, input.now, input.body];
    return this.reviewDraft(APPROVE_DRAFT, params, input);
  }

  async rejectDraft(input: RejectDraftInput): Promise<DraftReviewResult> {
    const params = [input.messageId, input.conversationId, input.by, input.now, input.reason];
    return this.reviewDraft(REJECT_DRAFT, params, input);
  }

  async listDrafts(limit: number): Promise<DraftView[]> {
    const rows = rowsOf<MessageRow & { contact_name: string | null; contact_phone: string }>(
      await this.dataSource.query(LIST_DRAFTS, [limit])
    );
    return rows.map((row) => ({
      message: toMessage(row),
      contactName: row.contact_name,
      contactPhone: row.contact_phone,
    }));
  }

  async handOff(
    conversationId: string,
    reason: HandoffReason,
    replyTo: string | null,
    now: Date
  ): Promise<HandOffResult | null> {
    return this.dataSource.transaction(async (manager) => {
      const current = await lockConversation(manager, conversationId);
      if (!current) return null;
      const result = current.handOff(reason, now);
      if (result.changed) await persistConversation(manager, result.conversation);
      if (!result.sendFixedReply || replyTo === null) {
        return { conversation: result.conversation, reply: null };
      }
      const input = {
        conversationId,
        replyTo,
        author: 'SYSTEM',
        body: HANDOFF_TEXT,
        status: 'PENDING',
      } as const;
      return { conversation: result.conversation, reply: await insertReply(manager, input, now) };
    });
  }

  claimOutbound(id: string, now: Date): Promise<ConversationMessage | null> {
    return messageBy(this.dataSource, CLAIM_OUTBOUND, [id, now]);
  }

  async markSent(id: string, providerMessageId: string, now: Date): Promise<boolean> {
    const done = await ids(
      this.dataSource,
      `UPDATE conversation_messages SET status = 'SENT', provider_message_id = $2, sent_at = $3
       WHERE id = $1 AND status = 'SENDING' RETURNING id`,
      [id, providerMessageId, now]
    );
    return done.length > 0;
  }

  async markFailed(id: string, failure: string, _now: Date): Promise<boolean> {
    const done = await ids(
      this.dataSource,
      `UPDATE conversation_messages SET status = 'FAILED', failure = $2
       WHERE id = $1 AND status = 'SENDING' RETURNING id`,
      [id, failure]
    );
    return done.length > 0;
  }

  async markDiscarded(id: string): Promise<boolean> {
    const done = await ids(
      this.dataSource,
      `UPDATE conversation_messages SET status = 'DISCARDED'
       WHERE id = $1 AND direction = 'OUT' AND status = 'PENDING' RETURNING id`,
      [id]
    );
    return done.length > 0;
  }

  async failStaleSending(now: Date, leaseSeconds: number): Promise<string[]> {
    const limit = new Date(now.getTime() - leaseSeconds * 1000);
    const rows = rowsOf<{ conversation_id: string }>(
      await this.dataSource.query(
        `UPDATE conversation_messages SET status = 'UNKNOWN'
         WHERE direction = 'OUT' AND status = 'SENDING' AND lease_until <= $1
         RETURNING conversation_id`,
        [limit]
      )
    );
    return [...new Set(rows.map((row) => row.conversation_id))];
  }

  async messages(conversationId: string, afterSeq: number, limit: number): Promise<MessageView[]> {
    const rows = rowsOf<MessageRow & { att_type: string | null; att_size: number | null }>(
      await this.dataSource.query(MESSAGES, [conversationId, afterSeq, limit])
    );
    return rows.map((row) => ({
      message: toMessage(row),
      attachment:
        row.attachment_id && row.att_type
          ? { id: row.attachment_id, contentType: row.att_type, sizeBytes: Number(row.att_size) }
          : null,
    }));
  }

  async history(conversationId: string, limit: number): Promise<HistoryEntry[]> {
    const rows = rowsOf<{
      author: Author;
      body: string | null;
      has_attachment: boolean;
      created_at: Date;
    }>(await this.dataSource.query(HISTORY, [conversationId, limit]));
    return rows.map((row) => ({
      author: row.author,
      body: row.body,
      hasAttachment: row.has_attachment,
      createdAt: row.created_at,
    }));
  }

  async attachment(conversationId: string, attachmentId: string): Promise<StoredAttachment | null> {
    const [row] = rowsOf<{ id: string; content_type: string; size_bytes: number; bytes: Buffer }>(
      await this.dataSource.query(
        `SELECT id, content_type, size_bytes, bytes FROM chat_attachments
         WHERE id = $1 AND conversation_id = $2`,
        [attachmentId, conversationId]
      )
    );
    if (!row) return null;
    return {
      id: row.id,
      contentType: row.content_type,
      sizeBytes: row.size_bytes,
      bytes: row.bytes,
    };
  }

  // Corre la sentencia de revisión; si no tocó nada, distingue «no existe» de «ya revisado».
  private async reviewDraft(
    sql: string,
    params: unknown[],
    ref: { messageId: string; conversationId: string }
  ): Promise<DraftReviewResult> {
    const message = await messageBy(this.dataSource, sql, params);
    if (message) return { kind: 'REVIEWED', message };
    const exists = await ids(this.dataSource, DRAFT_EXISTS, [ref.messageId, ref.conversationId]);
    return { kind: exists.length > 0 ? 'ALREADY_REVIEWED' : 'NOT_FOUND' };
  }

  private async knownInbound(input: ReceiveInput): Promise<ReceiveResult | null> {
    const [row] = rowsOf<{ id: string; conversation_id: string }>(
      await this.dataSource.query(
        `SELECT id, conversation_id FROM conversation_messages
         WHERE direction = 'IN' AND channel = $1 AND external_id = $2`,
        [input.channel, input.externalId]
      )
    );
    return row ? { conversationId: row.conversation_id, messageId: row.id, duplicate: true } : null;
  }

  // Busca o crea la conversación (esto bloquea su fila) y aplica `receive` y el nombre del perfil.
  private async upsertConversation(manager: EntityManager, input: ReceiveInput, now: Date) {
    const upsert = [randomUUID(), input.channel, input.phone, input.name, now];
    const [row] = rowsOf<ConversationRow>(await manager.query(UPSERT_CONVERSATION, upsert));
    let conversation = toConversation(row as ConversationRow).receive(
      input.receivedAt
    ).conversation;
    if (input.name && input.name !== conversation.contactName) {
      conversation = conversation.withContactName(input.name);
    }
    await persistConversation(manager, conversation);
    return conversation;
  }

  private async receiveIn(
    manager: EntityManager,
    input: ReceiveInput,
    now: Date
  ): Promise<ReceiveResult> {
    const conversation = await this.upsertConversation(manager, input, now);
    const attachmentId = await this.storeAttachment(manager, conversation.id, input);
    const messageId = randomUUID();
    const params = [
      messageId,
      conversation.id,
      input.channel,
      input.body,
      attachmentId,
      input.externalId,
      input.receivedAt,
    ];
    if ((await ids(manager, INSERT_INBOUND, params)).length === 0) throw new DuplicateInbound();
    return { conversationId: conversation.id, messageId, duplicate: false };
  }

  private async storeAttachment(
    manager: EntityManager,
    conversationId: string,
    input: ReceiveInput
  ): Promise<string | null> {
    if (!input.attachment) return null;
    const { bytes, contentType } = input.attachment;
    const id = randomUUID();
    await manager.query(
      `INSERT INTO chat_attachments (id, conversation_id, content_type, size_bytes, bytes, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [id, conversationId, contentType, bytes.length, Buffer.from(bytes), input.receivedAt]
    );
    return id;
  }
}
