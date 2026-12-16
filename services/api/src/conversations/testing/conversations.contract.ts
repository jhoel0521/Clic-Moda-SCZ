import { ConversationStateConflictError } from '../domain/errors/conversation.errors.js';
import {
  agentReply,
  claimNext,
  type ConversationsFactory,
  type ConversationsHarness,
  HOUR_MS,
  OTHER_PHONE,
  PHONE,
  receiveMessage,
  requireConversation,
} from './conversation-contract-support.js';

const MISSING = '5c2f3c1e-1f0b-4a57-9d6a-0f1b2a3c4d5e';
const STAFF = '0b6f4d6e-6b1b-4f0e-8c7e-3c1a5e9d2f10';

function modifyCases(make: ConversationsFactory): void {
  it('modify aplica la transición y la guarda', async () => {
    const h = await make();
    const { conversationId } = await receiveMessage(h, 1);

    const result = await h.conversations.modify(
      conversationId,
      (c) => c.close(h.clock.now()),
      h.clock.now()
    );

    expect(result?.conversation.state).toBe('CLOSED');
    expect((await requireConversation(h, conversationId)).state).toBe('CLOSED');
  });

  it('modify de una conversación que no existe da nulo', async () => {
    const h = await make();

    expect(
      await h.conversations.modify(MISSING, (c) => c.close(h.clock.now()), h.clock.now())
    ).toBeNull();
  });
}

function modifyThrowCases(make: ConversationsFactory): void {
  it('si la función lanza, no se guarda nada', async () => {
    const h = await make();
    const { conversationId } = await receiveMessage(h, 1);
    await h.conversations.modify(conversationId, (c) => c.close(h.clock.now()), h.clock.now());

    const run = h.conversations.modify(
      conversationId,
      (c) => c.returnToAgent(h.clock.now()),
      h.clock.now()
    );

    await expect(run).rejects.toThrow(ConversationStateConflictError);
    expect((await requireConversation(h, conversationId)).state).toBe('CLOSED');
  });
}

function listCases(make: ConversationsFactory): void {
  it('lista por actividad reciente con el último mensaje', async () => {
    const h = await make();
    const old = await receiveMessage(h, 1);
    h.clock.advance(HOUR_MS);
    const recent = await receiveMessage(h, 2, { phone: OTHER_PHONE, body: 'Hola otra vez' });

    const page = await h.conversations.list({ page: 1 });

    expect(page.total).toBe(2);
    expect(page.items.map((i) => i.conversation.id)).toEqual([
      recent.conversationId,
      old.conversationId,
    ]);
    expect(page.items[0]?.last).toMatchObject({
      author: 'CUSTOMER',
      body: 'Hola otra vez',
      hasAttachment: false,
    });
  });
}

function listFilterCases(make: ConversationsFactory): void {
  it('filtra por estado', async () => {
    const h = await make();
    const closed = await receiveMessage(h, 1);
    await receiveMessage(h, 2, { phone: OTHER_PHONE });
    await h.conversations.modify(
      closed.conversationId,
      (c) => c.close(h.clock.now()),
      h.clock.now()
    );

    const page = await h.conversations.list({ page: 1, state: 'CLOSED' });

    expect(page.items.map((i) => i.conversation.id)).toEqual([closed.conversationId]);
    expect(page.total).toBe(1);
  });
}

function listPageCases(make: ConversationsFactory): void {
  it('la segunda página trae lo que pasa de 20', async () => {
    const h = await make();
    for (let n = 1; n <= 21; n++) {
      await receiveMessage(h, n, { phone: `+5917000${String(1000 + n)}` });
      h.clock.advance(1000);
    }

    const [first, second] = [
      await h.conversations.list({ page: 1 }),
      await h.conversations.list({ page: 2 }),
    ];

    expect([first.items.length, second.items.length, first.total]).toEqual([20, 1, 21]);
  });
}

// Recibe un mensaje de hace `agoMs` y lo deja procesado (el chat no espera nada sin responder).
async function settled(h: ConversationsHarness, n: number, phone: string, agoMs: number) {
  const receivedAt = new Date(h.clock.now().getTime() - agoMs);
  const result = await receiveMessage(h, n, { phone, receivedAt });
  const claimed = await claimNext(h);
  await h.messages.finishInbound(claimed!.id, claimed!.attempts, 'DONE');
  return result;
}

async function stateOf(h: ConversationsHarness, id: string): Promise<string> {
  return (await requireConversation(h, id)).state;
}

function switchBasicsCases(make: ConversationsFactory): void {
  it('está encendido de fábrica y guarda quién lo apagó', async () => {
    const h = await make();
    expect((await h.conversations.agentSwitch()).enabled).toBe(true);

    const change = await h.conversations.setAgentSwitch(false, STAFF, h.clock.now());

    expect(change.agentSwitch).toMatchObject({ enabled: false, changedBy: STAFF });
    expect(await h.conversations.agentSwitch()).toMatchObject({ enabled: false, changedBy: STAFF });
  });

  it('encender no cambia ningún chat', async () => {
    const h = await make();
    const chat = await receiveMessage(h, 1);

    const change = await h.conversations.setAgentSwitch(true, STAFF, h.clock.now());

    expect(change.handedOff).toBe(0);
    expect(await stateOf(h, chat.conversationId)).toBe('AGENT');
  });
}

// CV «Switch off»
function switchOffWaitingCases(make: ConversationsFactory): void {
  it('deriva con AGENT_OFF el chat con un entrante sin procesar', async () => {
    const h = await make();
    const chat = await receiveMessage(h, 1);

    const change = await h.conversations.setAgentSwitch(false, STAFF, h.clock.now());

    expect(change.handedOff).toBe(1);
    expect(await requireConversation(h, chat.conversationId)).toMatchObject({
      state: 'WAITING_PERSON',
      handoffReason: 'AGENT_OFF',
    });
  });

  it('deriva el chat cuyo último mensaje es de la clienta de hace 10 minutos', async () => {
    const h = await make();
    const chat = await settled(h, 1, PHONE, 10 * 60_000);

    await h.conversations.setAgentSwitch(false, STAFF, h.clock.now());

    expect(await stateOf(h, chat.conversationId)).toBe('WAITING_PERSON');
  });
}

function switchOffLeftCases(make: ConversationsFactory): void {
  it('no deriva el chat cuyo último mensaje es de la clienta de hace 25 horas', async () => {
    const h = await make();
    const chat = await settled(h, 1, PHONE, 25 * HOUR_MS);

    await h.conversations.setAgentSwitch(false, STAFF, h.clock.now());

    expect(await stateOf(h, chat.conversationId)).toBe('AGENT');
  });
}

function switchOffAnsweredCases(make: ConversationsFactory): void {
  it('no deriva el chat ya respondido', async () => {
    const h = await make();
    const chat = await settled(h, 1, PHONE, 10 * 60_000);
    await agentReply(h, chat.conversationId, chat.messageId);

    await h.conversations.setAgentSwitch(false, STAFF, h.clock.now());

    expect(await stateOf(h, chat.conversationId)).toBe('AGENT');
  });

  it('no toca un chat que ya atiende una persona', async () => {
    const h = await make();
    const chat = await settled(h, 1, PHONE, 10 * 60_000);
    await h.conversations.modify(
      chat.conversationId,
      (c) => c.staffWrote(h.clock.now()),
      h.clock.now()
    );

    const change = await h.conversations.setAgentSwitch(false, STAFF, h.clock.now());

    expect(change.handedOff).toBe(0);
    expect(await stateOf(h, chat.conversationId)).toBe('PERSON');
  });
}

// Contrato del puerto ConversationsRepository: lo cumplen el fake y Postgres.
export function conversationsContract(label: string, make: ConversationsFactory): void {
  describe(`ConversationsRepository (${label})`, () => {
    describe('modify', () => {
      modifyCases(make);
      modifyThrowCases(make);
    });
    describe('listar', () => {
      listCases(make);
      listFilterCases(make);
      listPageCases(make);
    });
    describe('interruptor', () => {
      switchBasicsCases(make);
      switchOffWaitingCases(make);
      switchOffLeftCases(make);
      switchOffAnsweredCases(make);
    });
  });
}
