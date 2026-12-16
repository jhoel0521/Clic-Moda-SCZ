import { CASE_COLUMNS, type CaseColumn, caseColumn } from '../domain/case-column.js';
import {
  CASES_PER_COLUMN,
  CLOSED_CASE_DAYS,
  type CaseBoard,
  type CaseBoardReader,
  type CaseRow,
  type CaseOrderRef,
  type HeldOrder,
  type UnclaimedCase,
} from '../domain/case-board.reader.port.js';
import type { Conversation } from '../domain/entities/conversation.entity.js';
import type { InMemoryConversationStore } from './in-memory-conversation-store.js';

export interface SeededOrder {
  readonly phone: string;
  readonly number: number;
  readonly id: string;
  readonly status: string;
  readonly attentionReason: string | null;
  readonly totalCents: number;
  readonly expiresAt: Date | null;
}

const DAY_MS = 86_400_000;

// Lee del mismo estado que los fakes de `conversations`; los pedidos y el personal se siembran aparte.
export class InMemoryCaseBoardReader implements CaseBoardReader {
  readonly orders: SeededOrder[] = [];
  readonly staffNames = new Map<string, string>();

  constructor(private readonly store: InMemoryConversationStore) {}

  async board(now: Date, column?: CaseColumn): Promise<CaseBoard> {
    const visible = [...this.store.conversations.values()]
      .map((conversation) => this.rowOf(conversation))
      .filter((row) => !this.staleClosed(row, now));
    const counts = Object.fromEntries(
      CASE_COLUMNS.map((c) => [c, visible.filter((row) => row.column === c).length])
    ) as Record<CaseColumn, number>;
    const rows = CASE_COLUMNS.filter((c) => !column || c === column).flatMap((c) =>
      this.sorted(visible.filter((row) => row.column === c)).slice(0, CASES_PER_COLUMN)
    );
    return { counts, rows };
  }

  async find(conversationId: string): Promise<CaseRow | null> {
    const conversation = this.store.conversations.get(conversationId);
    return conversation ? this.rowOf(conversation) : null;
  }

  async unclaimed(): Promise<readonly UnclaimedCase[]> {
    return [...this.store.conversations.values()]
      .filter((c) => c.state === 'WAITING_PERSON' && c.takenBy === null)
      .sort((a, b) => a.stateSince.getTime() - b.stateSince.getTime())
      .map((c) => ({ conversationId: c.id, waitingSince: c.stateSince }));
  }

  private staleClosed(row: CaseRow, now: Date): boolean {
    const limit = now.getTime() - CLOSED_CASE_DAYS * DAY_MS;
    return row.column === 'CLOSED' && row.conversation.stateSince.getTime() < limit;
  }

  private sorted(rows: CaseRow[]): CaseRow[] {
    const key = (row: CaseRow): number =>
      row.column === 'WAITING_PERSON'
        ? row.conversation.stateSince.getTime()
        : -row.conversation.updatedAt.getTime();
    return rows.sort(
      (a, b) => key(a) - key(b) || a.conversation.id.localeCompare(b.conversation.id)
    );
  }

  private rowOf(conversation: Conversation): CaseRow {
    const draft = this.draftOf(conversation.id);
    const sale = this.oldest(conversation.contactPhone, 'CONFIRMING', 'SALE_NOT_APPLIED');
    const held = this.oldest(conversation.contactPhone, 'RESERVED');
    const takenBy = conversation.takenBy;
    const facts = {
      state: conversation.state,
      handoffReason: conversation.handoffReason,
      hasDraft: draft !== undefined,
      hasRetainedSale: sale !== null,
      hasHeldOrder: held !== null,
    };
    return {
      conversation,
      column: caseColumn(facts),
      takenByName: takenBy ? (this.staffNames.get(takenBy) ?? null) : null,
      last: this.lastOf(conversation.id),
      draftId: draft?.id ?? null,
      heldOrder: held ? this.heldOf(held) : null,
      retainedSale: sale ? this.refOf(sale) : null,
    };
  }

  private draftOf(conversationId: string) {
    const drafts = this.store.messages.filter(
      (m) => m.conversationId === conversationId && m.status === 'DRAFT'
    );
    return drafts.sort((a, b) => b.seq - a.seq)[0];
  }

  private lastOf(conversationId: string): CaseRow['last'] {
    const last = this.store.lastMessageOf(conversationId);
    if (!last) return null;
    const { author, body, createdAt } = last;
    return { author, body, hasAttachment: last.attachmentId !== null, createdAt };
  }

  private oldest(phone: string, status: string, reason?: string): SeededOrder | null {
    const found = this.orders
      .filter((o) => o.phone === phone && o.status === status)
      .filter((o) => reason === undefined || o.attentionReason === reason)
      .sort((a, b) => a.number - b.number);
    return found[0] ?? null;
  }

  private refOf(order: SeededOrder): CaseOrderRef {
    return { id: order.id, number: order.number };
  }

  private heldOf(order: SeededOrder): HeldOrder {
    return { ...this.refOf(order), totalCents: order.totalCents, expiresAt: order.expiresAt };
  }
}
