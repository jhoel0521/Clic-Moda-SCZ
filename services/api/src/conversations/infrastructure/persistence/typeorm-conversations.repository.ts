import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import {
  type AgentSwitch,
  CONVERSATIONS_PAGE_SIZE,
  type ConversationListItem,
  type ConversationPage,
  type ConversationsQuery,
  type ConversationsRepository,
  type Modifiable,
  type SwitchChange,
} from '../../domain/conversations.repository.port.js';
import type { Conversation } from '../../domain/entities/conversation.entity.js';
import { type ConversationRow, rowsOf, toConversation } from './conversation.rows.js';

interface ListRow extends ConversationRow {
  last_author: string | null;
  last_body: string | null;
  last_has_attachment: boolean | null;
  last_created_at: Date | null;
}

const LIST = `
  SELECT c.*, l.author AS last_author, l.body AS last_body,
         (l.attachment_id IS NOT NULL) AS last_has_attachment, l.created_at AS last_created_at
  FROM conversations c
  LEFT JOIN LATERAL (
    SELECT m.author, m.body, m.attachment_id, m.created_at FROM conversation_messages m
    WHERE m.conversation_id = c.id ORDER BY m.seq DESC LIMIT 1
  ) l ON true
  WHERE ($1::text IS NULL OR c.state = $1) AND ($4::text IS NULL OR c.contact_phone = $4)
  ORDER BY c.updated_at DESC, c.id
  LIMIT $2 OFFSET $3`;

// Al apagar el agente pasan a una persona los chats del agente que esperan una respuesta: con un
// mensaje entrante sin terminar, o cuyo último mensaje es de la clienta y tiene menos de 24 horas.
const HAND_OFF_WAITING = `
  UPDATE conversations c
  SET state = 'WAITING_PERSON', handoff_reason = 'AGENT_OFF',
      state_since = $1::timestamptz, updated_at = $1::timestamptz
  WHERE c.state = 'AGENT' AND (
    EXISTS (SELECT 1 FROM conversation_messages i
            WHERE i.conversation_id = c.id AND i.direction = 'IN' AND i.status IN ('PENDING', 'PROCESSING'))
    OR EXISTS (SELECT 1 FROM conversation_messages l
               WHERE l.conversation_id = c.id AND l.author = 'CUSTOMER'
                 AND l.created_at > $1::timestamptz - interval '24 hours'
                 AND l.seq = (SELECT max(x.seq) FROM conversation_messages x WHERE x.conversation_id = c.id)))
  RETURNING c.id`;

export const UPDATE_CONVERSATION = `
  UPDATE conversations SET contact_name = $2, state = $3, handoff_reason = $4,
    state_since = $5, last_inbound_at = $6, updated_at = $7, taken_by = $8, taken_at = $9 WHERE id = $1`;

export function persistConversation(manager: EntityManager, conversation: Conversation) {
  return manager.query(UPDATE_CONVERSATION, [
    conversation.id,
    conversation.contactName,
    conversation.state,
    conversation.handoffReason,
    conversation.stateSince,
    conversation.lastInboundAt,
    conversation.updatedAt,
    conversation.takenBy,
    conversation.takenAt,
  ]);
}

export async function lockConversation(
  manager: EntityManager,
  id: string
): Promise<Conversation | null> {
  const rows = rowsOf<ConversationRow>(
    await manager.query('SELECT * FROM conversations WHERE id = $1 FOR UPDATE', [id])
  );
  return rows[0] ? toConversation(rows[0]) : null;
}

function toItem(row: ListRow): ConversationListItem {
  const conversation = toConversation(row);
  if (!row.last_author || !row.last_created_at) return { conversation, last: null };
  const last = {
    author: row.last_author,
    body: row.last_body,
    hasAttachment: row.last_has_attachment === true,
    createdAt: row.last_created_at,
  };
  return { conversation, last };
}

@Injectable()
export class TypeOrmConversationsRepository implements ConversationsRepository {
  constructor(private readonly dataSource: DataSource) {}

  async findById(id: string): Promise<Conversation | null> {
    const rows = rowsOf<ConversationRow>(
      await this.dataSource.query('SELECT * FROM conversations WHERE id = $1', [id])
    );
    return rows[0] ? toConversation(rows[0]) : null;
  }

  async list(query: ConversationsQuery): Promise<ConversationPage> {
    const state = query.state ?? null;
    const phone = query.phone ?? null;
    const offset = (query.page - 1) * CONVERSATIONS_PAGE_SIZE;
    const rows = rowsOf<ListRow>(
      await this.dataSource.query(LIST, [state, CONVERSATIONS_PAGE_SIZE, offset, phone])
    );
    const [count] = rowsOf<{ total: string }>(
      await this.dataSource.query(
        `SELECT count(*) AS total FROM conversations
         WHERE ($1::text IS NULL OR state = $1) AND ($2::text IS NULL OR contact_phone = $2)`,
        [state, phone]
      )
    );
    const total = Number(count?.total ?? 0);
    return { items: rows.map(toItem), page: query.page, pageSize: CONVERSATIONS_PAGE_SIZE, total };
  }

  async modify<T extends Modifiable>(
    id: string,
    apply: (conversation: Conversation) => T,
    _now: Date
  ): Promise<T | null> {
    return this.dataSource.transaction(async (manager) => {
      const current = await lockConversation(manager, id);
      if (!current) return null;
      const result = apply(current);
      if (result.changed) await persistConversation(manager, result.conversation);
      return result;
    });
  }

  async agentSwitch(): Promise<AgentSwitch> {
    return readSwitch(this.dataSource);
  }

  async setAgentSwitch(enabled: boolean, by: string | null, now: Date): Promise<SwitchChange> {
    return this.dataSource.transaction(async (manager) => {
      await manager.query(
        'UPDATE channel_settings SET agent_enabled = $1, changed_at = $2, changed_by = $3 WHERE id = 1',
        [enabled, now, by]
      );
      const handed = enabled ? [] : rowsOf<unknown>(await manager.query(HAND_OFF_WAITING, [now]));
      return { agentSwitch: await readSwitch(manager), handedOff: handed.length };
    });
  }
}

async function readSwitch(runner: Pick<EntityManager, 'query'>): Promise<AgentSwitch> {
  const [row] = rowsOf<{ agent_enabled: boolean; changed_at: Date; changed_by: string | null }>(
    await runner.query(
      'SELECT agent_enabled, changed_at, changed_by FROM channel_settings WHERE id = 1'
    )
  );
  if (!row) throw new Error('Falta la fila de channel_settings');
  return { enabled: row.agent_enabled, changedAt: row.changed_at, changedBy: row.changed_by };
}
