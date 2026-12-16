import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { SqlCaseBoardReader } from '../../src/conversations/infrastructure/persistence/sql-case-board.reader.js';
import { TypeOrmConversationsRepository } from '../../src/conversations/infrastructure/persistence/typeorm-conversations.repository.js';
import {
  type CaseBoardHarness,
  type ChatSeed,
  type OrderSeed,
} from '../../src/conversations/testing/case-board-contract-support.js';
import { caseBoardReaderContract } from '../../src/conversations/testing/case-board.reader.contract.js';
import { CLOCK } from '../../src/shared/application/clock.port.js';
import { FakeClock } from '../../src/shared/testing/fake-clock.js';
import { resetCatalog, startApp } from '../support/http.js';
import { bringOrderTo, placeTestOrder } from '../support/orders.js';
import { stockedVariant } from '../support/work.js';
import { resetChats } from './chat-api.js';

const clock = new FakeClock(new Date());
let app: INestApplication<App>;

beforeAll(async () => {
  app = await startApp({ overrides: [{ token: CLOCK, useValue: clock }] });
});

afterAll(async () => {
  await app.close();
});

const db = (): DataSource => app.get(DataSource);

async function insertChat(seed: ChatSeed): Promise<string> {
  const id = randomUUID();
  const since = seed.since ?? clock.now();
  await db().query(
    `INSERT INTO conversations
       (id, channel, contact_phone, contact_name, state, handoff_reason, state_since, created_at, updated_at)
     VALUES ($1, 'SIMULATOR', $2, $3, $4, $5, $6, $6, $6)`,
    [id, seed.phone, seed.name ?? null, seed.state ?? 'AGENT', seed.handoffReason ?? null, since]
  );
  return id;
}

async function insertMessage(id: string, author: string, status: string, body: string | null) {
  const messageId = randomUUID();
  const direction = author === 'CUSTOMER' ? 'IN' : 'OUT';
  const externalId = direction === 'IN' ? randomUUID() : null;
  await db().query(
    `INSERT INTO conversation_messages
       (id, conversation_id, channel, direction, author, body, external_id, status)
     VALUES ($1, $2, 'SIMULATOR', $3, $4, $5, $6, $7)`,
    [messageId, id, direction, author, body, externalId, status]
  );
  return messageId;
}

async function attach(conversationId: string, messageId: string): Promise<void> {
  const attachmentId = randomUUID();
  await db().query(
    `INSERT INTO chat_attachments (id, conversation_id, content_type, size_bytes, bytes)
     VALUES ($1, $2, 'image/jpeg', 4, '\\xffd8ffe0')`,
    [attachmentId, conversationId]
  );
  await db().query('UPDATE conversation_messages SET attachment_id = $2 WHERE id = $1', [
    messageId,
    attachmentId,
  ]);
}

// Un pedido real de un par para el teléfono, llevado a su estado por los casos de uso.
async function seedOrder(phone: string, status: 'RESERVED' | 'CONFIRMING'): Promise<string> {
  const variantId = await stockedVariant(app, 5);
  const id = await placeTestOrder(app, { lines: [{ variantId, units: 1 }], phone });
  await bringOrderTo(app, id, status);
  return id;
}

async function describeOrder(id: string): Promise<OrderSeed> {
  const [row] = await db().query(
    `SELECT o.number,
       (SELECT sum(ol.units * ol.price_cents) FROM order_lines ol WHERE ol.order_id = o.id) AS total,
       (SELECT min(sr.expires_at) FROM order_lines ol
        JOIN stock_reservations sr ON sr.id = ol.reservation_id AND sr.status = 'ACTIVE'
        WHERE ol.order_id = o.id) AS expires_at
     FROM orders o WHERE o.id = $1`,
    [id]
  );
  return {
    id,
    number: Number(row.number),
    totalCents: Number(row.total),
    expiresAt: row.expires_at,
  };
}

async function insertStaff(name: string): Promise<string> {
  const id = randomUUID();
  await db().query('INSERT INTO users (id, email, name) VALUES ($1, $2, $3)', [
    id,
    `${id}@prueba.test`,
    name,
  ]);
  return id;
}

async function takeCase(id: string, staffId: string): Promise<void> {
  const chats = new TypeOrmConversationsRepository(db());
  await chats.modify(id, (c) => c.take(staffId, clock.now()), clock.now());
}

async function retainedSale(phone: string): Promise<OrderSeed> {
  const id = await seedOrder(phone, 'CONFIRMING');
  await db().query(`UPDATE orders SET attention_reason = 'SALE_NOT_APPLIED' WHERE id = $1`, [id]);
  return describeOrder(id);
}

async function addMessage(id: string, body: string | null, withAttachment = false) {
  const messageId = await insertMessage(id, 'CUSTOMER', 'DONE', body);
  if (withAttachment) await attach(id, messageId);
}

async function make(): Promise<CaseBoardHarness> {
  await resetCatalog(app);
  await resetChats(app);
  return {
    ...{ reader: new SqlCaseBoardReader(db()), clock, seedChat: insertChat, addMessage },
    ...{
      addDraft: (id, body) => insertMessage(id, 'AGENT', 'DRAFT', body),
      seedStaff: insertStaff,
    },
    ...{ take: takeCase, seedRetainedSale: retainedSale },
    seedHeldOrder: async (phone) => describeOrder(await seedOrder(phone, 'RESERVED')),
  };
}

caseBoardReaderContract('Postgres', make);
