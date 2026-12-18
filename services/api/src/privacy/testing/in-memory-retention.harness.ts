import { randomUUID } from 'node:crypto';
import { AccountBook } from './fake-account-eraser.js';
import {
  InMemoryRetentionRepository,
  type FakeChat,
  type FakeOrder,
} from './in-memory-retention.repository.js';
import type { RetentionHarness, SeedConversation, SeedOrder } from './retention-contract-types.js';

let phoneSequence = 0;
const newPhone = (): string => `+5917${String(++phoneSequence).padStart(7, '0')}`;

function orderOf(spec: SeedOrder, customerId: string): FakeOrder {
  return {
    ...{ id: randomUUID(), customerId, accountId: spec.account ?? null, status: spec.status },
    ...{ statusSince: spec.statusSince, paid: spec.paid ?? false, claimed: spec.claimed ?? false },
    ...{ attention: spec.attention ?? null, deliveryAddress: spec.deliveryAddress ?? null },
    ...{ lineStatus: spec.lineReservation ?? 'EXPIRED', lines: 1, log: spec.deliveryLog ?? 0 },
    ...{
      stockReservation: spec.stockReservation ?? null,
      pendingCommand: spec.pendingCommand ?? false,
    },
    refundDue: false,
  };
}

function chatOf(spec: SeedConversation): FakeChat {
  return {
    ...{ id: randomUUID(), phone: spec.phone ?? newPhone(), lastMessageAt: spec.lastMessageAt },
    ...{ state: spec.state ?? 'AGENT', pendingInbound: spec.pendingInbound ?? false },
    ...{ messages: 1, attachments: spec.attachment ? 1 : 0 },
  };
}

type Customer = (spec: { seenAt: Date; phone?: string }) => Promise<string>;

function customerSeeder(repo: InMemoryRetentionRepository): Customer {
  return async ({ seenAt, phone }) => {
    const id = randomUUID();
    repo.customers.set(id, { id, phone: phone ?? newPhone(), seenAt });
    return id;
  };
}

function accountSeeder(repo: InMemoryRetentionRepository, customer: Customer) {
  return async (spec: Parameters<RetentionHarness['seed']['account']>[0]): Promise<string> => {
    const id = randomUUID();
    repo.book.accounts.set(id, { lastSignInAt: spec.lastSignInAt });
    if (!spec.orderStatus) return id;
    const customerId = await customer({ seenAt: spec.lastSignInAt });
    const { orderStatus: status, lastSignInAt: statusSince, attention } = spec;
    const order = orderOf({ status, statusSince, attention, account: id }, customerId);
    repo.orders.set(order.id, { ...order, refundDue: spec.refund === 'DUE' });
    return id;
  };
}

type Extra = Pick<RetentionHarness['seed'], 'conversation' | 'simulatorDelivery' | 'agentCall'>;

function extraSeeders(repo: InMemoryRetentionRepository): Extra {
  return {
    conversation: async (spec) => {
      const chat = chatOf(spec);
      repo.chats.set(chat.id, chat);
      return chat.id;
    },
    simulatorDelivery: async ({ createdAt }) => {
      const id = randomUUID();
      repo.deliveries.set(id, createdAt);
      return id;
    },
    agentCall: async ({ createdAt, costMicroUsd }) => {
      const id = randomUUID();
      repo.agentCalls.set(id, { id, createdAt, hasBody: true, costMicroUsd });
      return id;
    },
  };
}

function seedersOf(repo: InMemoryRetentionRepository): RetentionHarness['seed'] {
  const customer = customerSeeder(repo);
  return {
    customer,
    account: accountSeeder(repo, customer),
    order: async (spec) => {
      const customerId = spec.customer ?? (await customer({ seenAt: spec.statusSince }));
      const order = orderOf(spec, customerId);
      repo.orders.set(order.id, order);
      return order.id;
    },
    ...extraSeeders(repo),
  };
}

function readersOf(repo: InMemoryRetentionRepository): RetentionHarness['read'] {
  const hasAddress = (text: string): boolean =>
    [...repo.orders.values()].some((order) => order.deliveryAddress === text);
  return {
    orderExists: async (id) => repo.orders.has(id),
    linesOf: async (id) => repo.orders.get(id)?.lines ?? 0,
    logOf: async (id) => repo.orders.get(id)?.log ?? 0,
    stockReservationExists: async (id) => repo.orders.get(id)?.stockReservation != null,
    customerExists: async (id) => repo.customers.has(id),
    addressExists: async (text) => hasAddress(text),
    conversationExists: async (id) => repo.chats.has(id),
    messagesOf: async (id) => repo.chats.get(id)?.messages ?? 0,
    attachmentsOf: async (id) => repo.chats.get(id)?.attachments ?? 0,
    deliveryExists: async (id) => repo.deliveries.has(id),
    agentCall: async (id) => {
      const call = repo.agentCalls.get(id);
      return call ? { hasBody: call.hasBody, costMicroUsd: call.costMicroUsd } : null;
    },
    runs: async () => repo.runs.map((run) => ({ ...run })),
  };
}

// El arnés del contrato sobre el fake. Si se pasa el `book`, comparte las cuentas con un `FakeAccountEraser`.
export function inMemoryRetentionHarness(book = new AccountBook()): {
  harness: RetentionHarness;
  repo: InMemoryRetentionRepository;
} {
  const repo = new InMemoryRetentionRepository(book);
  return { harness: { repo, seed: seedersOf(repo), read: readersOf(repo) }, repo };
}
