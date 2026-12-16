import type { RetentionRun } from '../domain/retention-report.js';
import { CUTOFFS, daysAgo, expired, type RetentionFactory } from './retention-contract-types.js';

function chatCasesPart1(make: RetentionFactory): void {
  // DR «Old chat without orders»
  it('un chat sin pedidos con su último mensaje hace 91 días se borra con mensajes y adjuntos', async () => {
    const { repo, seed, read } = await make();
    const id = await seed.conversation({ lastMessageAt: daysAgo(91), attachment: true });

    expect(await repo.countConversations(CUTOFFS)).toEqual({
      conversations: 1,
      conversationsHeldByCase: 0,
    });
    expect(await repo.purgeConversations(CUTOFFS)).toBe(1);

    expect(await read.conversationExists(id)).toBe(false);
    expect(await read.messagesOf(id)).toBe(0);
    expect(await read.attachmentsOf(id)).toBe(0);
  });
}

function chatCasesPart2(make: RetentionFactory): void {
  // DR «Chat of a buyer»
  it('el chat de un teléfono con un pedido PAID queda', async () => {
    const { repo, seed, read } = await make();
    const phone = '+59170001234';
    const customer = await seed.customer({ seenAt: daysAgo(500), phone });
    await seed.order({ ...{ status: 'PAID', statusSince: daysAgo(500), paid: true, customer } });
    const id = await seed.conversation({ phone, lastMessageAt: daysAgo(91) });

    expect(await repo.countConversations(CUTOFFS)).toEqual({
      conversations: 0,
      conversationsHeldByCase: 0,
    });
    expect(await repo.purgeConversations(CUTOFFS)).toBe(0);

    expect(await read.conversationExists(id)).toBe(true);
  });
}

function chatCasesPart3(make: RetentionFactory): void {
  // DR «Chat whose only order is purged in the same run»
  it('el chat de un teléfono con solo un pedido que la misma pasada borra, también se borra', async () => {
    const { repo, seed, read } = await make();
    const phone = '+59170001235';
    const customer = await seed.customer({ seenAt: daysAgo(100), phone });
    await seed.order(expired({ statusSince: daysAgo(100), customer }));
    const id = await seed.conversation({ phone, lastMessageAt: daysAgo(91) });

    expect((await repo.countConversations(CUTOFFS)).conversations).toBe(1);
    await repo.purgeOrders(CUTOFFS);
    expect(await repo.purgeConversations(CUTOFFS)).toBe(1);

    expect(await read.conversationExists(id)).toBe(false);
  });
}

export function chatCases(make: RetentionFactory): void {
  chatCasesPart1(make);
  chatCasesPart2(make);
  chatCasesPart3(make);
}

function chatKeptCasesPart1(make: RetentionFactory): void {
  // DR «Chat waiting for a person»
  it.each(['WAITING_PERSON', 'PERSON'] as const)(
    'un chat %s de 91 días sin pedidos queda y se cuenta como retenido por un caso',
    async (state) => {
      const { repo, seed, read } = await make();
      const id = await seed.conversation({ lastMessageAt: daysAgo(91), state });

      expect(await repo.countConversations(CUTOFFS)).toEqual({
        conversations: 0,
        conversationsHeldByCase: 1,
      });
      expect(await repo.purgeConversations(CUTOFFS)).toBe(0);

      expect(await read.conversationExists(id)).toBe(true);
    }
  );
}

function chatKeptCasesPart2(make: RetentionFactory): void {
  it('un chat con un mensaje de entrada PENDING viejo queda y no se cuenta como retenido', async () => {
    const { repo, seed, read } = await make();
    const id = await seed.conversation({ lastMessageAt: daysAgo(91), pendingInbound: true });

    expect(await repo.countConversations(CUTOFFS)).toEqual({
      conversations: 0,
      conversationsHeldByCase: 0,
    });
    expect(await repo.purgeConversations(CUTOFFS)).toBe(0);

    expect(await read.conversationExists(id)).toBe(true);
  });
}

function chatKeptCasesPart3(make: RetentionFactory): void {
  it('un chat con un mensaje dentro del plazo queda', async () => {
    const { repo, seed, read } = await make();
    const id = await seed.conversation({ lastMessageAt: daysAgo(10) });

    expect(await repo.purgeConversations(CUTOFFS)).toBe(0);

    expect(await read.conversationExists(id)).toBe(true);
  });

  it('un chat CLOSED sin pedidos de 91 días se borra', async () => {
    const { repo, seed, read } = await make();
    const id = await seed.conversation({ lastMessageAt: daysAgo(91), state: 'CLOSED' });

    expect(await repo.purgeConversations(CUTOFFS)).toBe(1);

    expect(await read.conversationExists(id)).toBe(false);
  });
}

export function chatKeptCases(make: RetentionFactory): void {
  chatKeptCasesPart1(make);
  chatKeptCasesPart2(make);
  chatKeptCasesPart3(make);
}

function deliveryAndRunCasesPart1(make: RetentionFactory): void {
  // whatsapp-channel D12: el simulador guarda teléfono y texto, y se borra con el mismo plazo, sin conteo propio
  it('purgeConversations borra las entregas del simulador de más de 90 días y deja las nuevas', async () => {
    const { repo, seed, read } = await make();
    const old = await seed.simulatorDelivery({ createdAt: daysAgo(91) });
    const recent = await seed.simulatorDelivery({ createdAt: daysAgo(89) });

    await repo.purgeConversations(CUTOFFS);

    expect(await read.deliveryExists(old)).toBe(false);
    expect(await read.deliveryExists(recent)).toBe(true);
  });
}

function deliveryAndRunCasesPart2(make: RetentionFactory): void {
  it('countConversations no borra ni cuenta las entregas del simulador', async () => {
    const { repo, seed, read } = await make();
    const old = await seed.simulatorDelivery({ createdAt: daysAgo(91) });

    expect(await repo.countConversations(CUTOFFS)).toEqual({
      conversations: 0,
      conversationsHeldByCase: 0,
    });

    expect(await read.deliveryExists(old)).toBe(true);
  });
}

function deliveryAndRunCasesPart3(make: RetentionFactory): void {
  it('count de chats no borra nada', async () => {
    const { repo, seed, read } = await make();
    const id = await seed.conversation({ lastMessageAt: daysAgo(120) });

    await repo.countConversations(CUTOFFS);

    expect(await read.conversationExists(id)).toBe(true);
  });
}

function deliveryAndRunCasesPart4(make: RetentionFactory): void {
  it('record guarda una pasada y runs() la devuelve sin otros campos', async () => {
    const { repo, read } = await make();
    const run: RetentionRun = {
      ...{ startedAt: daysAgo(0), finishedAt: daysAgo(0), mode: 'APPLY', trigger: 'CLI' },
      ...{ neverPaidDays: 90, idleAccountDays: 365, ordersDeleted: 2, customersDeleted: 1 },
      ...{ accountsDeleted: 3, ordersHeldByCase: 4, ordersHeldByStock: 5 },
      ...{ conversationsDeleted: 6, conversationsHeldByCase: 7, agentLogsCleared: 8 },
    };

    await repo.record(run);

    expect(await read.runs()).toEqual([run]);
  });
}

export function deliveryAndRunCases(make: RetentionFactory): void {
  deliveryAndRunCasesPart1(make);
  deliveryAndRunCasesPart2(make);
  deliveryAndRunCasesPart3(make);
  deliveryAndRunCasesPart4(make);
}
