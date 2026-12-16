import { randomUUID } from 'node:crypto';
import { Conversation } from '../domain/entities/conversation.entity.js';
import { FakeClock } from '../../shared/testing/fake-clock.js';
import type { CaseBoardHarness, ChatSeed, OrderSeed } from './case-board-contract-support.js';
import { InMemoryCaseBoardReader } from './in-memory-case-board.reader.js';
import {
  type InMemoryConversationsHarness,
  makeInMemoryConversations,
} from './in-memory-conversations-harness.js';

const TOTAL_CENTS = 34_990;
const HOLD_MS = 1_800_000;

// Los fakes de `conversations` y el lector del tablero sobre un mismo estado, con lo necesario para
// sembrar lo que el lector junta (pedidos y personal).
export class InMemoryCaseBoard implements CaseBoardHarness {
  readonly chats: InMemoryConversationsHarness;
  readonly reader: InMemoryCaseBoardReader;
  private orderNumber = 0;

  constructor(readonly clock: FakeClock = new FakeClock()) {
    this.chats = makeInMemoryConversations(clock);
    this.reader = new InMemoryCaseBoardReader(this.chats.store);
  }

  async seedChat(seed: ChatSeed): Promise<string> {
    const since = seed.since ?? this.clock.now();
    const id = randomUUID();
    const base = {
      id,
      channel: 'SIMULATOR',
      contactPhone: seed.phone,
      lastInboundAt: null,
    } as const;
    this.chats.store.conversations.set(
      id,
      Conversation.of({
        ...base,
        ...{ contactName: seed.name ?? null, state: seed.state ?? 'AGENT' },
        ...{ handoffReason: seed.handoffReason ?? null, stateSince: since },
        ...{ takenBy: null, takenAt: null, createdAt: since, updatedAt: since },
      })
    );
    return id;
  }

  async addMessage(id: string, body: string | null, withAttachment = false): Promise<void> {
    const message = this.record(id, 'CUSTOMER', 'DONE', body);
    if (withAttachment) message.attachmentId = randomUUID();
  }

  async addDraft(id: string, body: string): Promise<string> {
    return this.record(id, 'AGENT', 'DRAFT', body).id;
  }

  async seedStaff(name: string): Promise<string> {
    const id = randomUUID();
    this.reader.staffNames.set(id, name);
    return id;
  }

  async take(id: string, staffId: string): Promise<void> {
    const now = this.clock.now();
    await this.chats.conversations.modify(id, (chat) => chat.take(staffId, now), now);
  }

  seedHeldOrder(phone: string): Promise<OrderSeed> {
    return this.seedOrder(phone, 'RESERVED', null);
  }

  seedRetainedSale(phone: string): Promise<OrderSeed> {
    return this.seedOrder(phone, 'CONFIRMING', 'SALE_NOT_APPLIED');
  }

  private async seedOrder(
    phone: string,
    status: string,
    reason: string | null
  ): Promise<OrderSeed> {
    const order = {
      id: randomUUID(),
      number: ++this.orderNumber,
      totalCents: TOTAL_CENTS,
      expiresAt: status === 'RESERVED' ? new Date(this.clock.now().getTime() + HOLD_MS) : null,
    };
    this.reader.orders.push({ ...order, phone, status, attentionReason: reason });
    return order;
  }

  private record(
    conversationId: string,
    author: 'CUSTOMER' | 'AGENT',
    status: string,
    body: string | null
  ) {
    const { store } = this.chats;
    const message = {
      ...{ id: randomUUID(), conversationId, seq: store.nextSeq(), channel: 'SIMULATOR' },
      ...{ direction: author === 'CUSTOMER' ? 'IN' : 'OUT', author, body, status },
      ...{ attachmentId: null, externalId: null, replyTo: null, staffId: null, attempts: 0 },
      ...{ leaseUntil: null, providerMessageId: null, failure: null, sentAt: null },
      createdAt: this.clock.now(),
    } as unknown as (typeof store.messages)[number];
    store.messages.push(message);
    return message;
  }
}

export const makeInMemoryCaseBoard = (clock?: FakeClock): InMemoryCaseBoard =>
  new InMemoryCaseBoard(clock);
