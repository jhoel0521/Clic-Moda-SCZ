import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  HISTORY_LIMIT,
  type ConversationHistory,
  type ConversationHistoryPort,
  type HistoryAuthor,
} from '../../application/ports/conversation-history.port.js';

interface ContactRow {
  contact_phone: string;
  contact_name: string | null;
}
interface MessageRow {
  author: HistoryAuthor;
  body: string | null;
  has_attachment: boolean;
}

// Lo que no salió ni va a salir no cuenta como parte de la conversación.
const VISIBLE = `author <> 'SYSTEM' AND status NOT IN ('DRAFT', 'DISCARDED', 'FAILED')`;

const CONTACT = `SELECT contact_phone, contact_name FROM conversations WHERE id = $1`;
const MESSAGES = `
  SELECT author, body, has_attachment FROM (
    SELECT seq, author, body, attachment_id IS NOT NULL AS has_attachment
    FROM conversation_messages WHERE conversation_id = $1 AND ${VISIBLE}
    ORDER BY seq DESC LIMIT $2) last ORDER BY seq`;
const AGENT_SPOKE = `
  SELECT 1 FROM conversation_messages
  WHERE conversation_id = $1 AND author = 'AGENT' AND status NOT IN ('DRAFT', 'DISCARDED', 'FAILED')
  LIMIT 1`;

// Lee `conversations` y `conversation_messages` con SQL de solo lectura, como `SqlCatalogPricing` lee el
// catálogo: así `agent` no importa `conversations` (D4).
@Injectable()
export class SqlConversationHistory implements ConversationHistoryPort {
  constructor(private readonly dataSource: DataSource) {}

  async read(conversationId: string): Promise<ConversationHistory | null> {
    const contacts: ContactRow[] = await this.dataSource.query(CONTACT, [conversationId]);
    if (contacts.length === 0) return null;
    const messages: MessageRow[] = await this.dataSource.query(MESSAGES, [
      conversationId,
      HISTORY_LIMIT,
    ]);
    const spoke: unknown[] = await this.dataSource.query(AGENT_SPOKE, [conversationId]);
    return {
      contact: { phone: contacts[0].contact_phone, name: contacts[0].contact_name },
      messages: messages.map((row) => ({
        author: row.author,
        text: row.body,
        hasAttachment: row.has_attachment,
      })),
      hasAgentMessage: spoke.length > 0,
    };
  }
}
