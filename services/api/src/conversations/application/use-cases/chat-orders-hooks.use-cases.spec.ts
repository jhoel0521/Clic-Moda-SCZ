import { makeInMemoryCaseBoard } from '../../testing/in-memory-case-board.js';
import { FakeChatOrders } from '../../testing/fake-chat-orders.js';
import {
  buildConversationWorld,
  JPEG,
  receiveAs,
  receiveSettled,
  STAFF_ID,
} from '../../testing/conversation-world.js';
import { ConversationStateConflictError } from '../../domain/errors/conversation.errors.js';
import { ListCasesUseCase } from './list-cases.use-case.js';
import { TakeCaseUseCase } from './take-case.use-case.js';

const PHONE = '+59171234567';

function takeSetup() {
  const h = makeInMemoryCaseBoard();
  const orders = new FakeChatOrders(h.clock);
  const cases = new ListCasesUseCase(h.reader, h.clock);
  const take = new TakeCaseUseCase(h.chats.conversations, orders, cases, h.clock);
  return { h, orders, take };
}

function takeCases(): void {
  it('CB «Take a case»: queda en PERSON a nombre de quien toma y alarga sus pedidos', async () => {
    const { h, orders, take } = takeSetup();
    const id = await h.seedChat({ phone: PHONE, state: 'WAITING_PERSON' });
    const staffId = await h.seedStaff('Ana');

    const card = await take.execute({ conversationId: id, staffId });

    expect(card).toMatchObject({ state: 'PERSON', takenBy: { id: staffId, name: 'Ana' } });
    expect(orders.calls).toEqual([{ method: 'hold', phone: PHONE }]);
  });

  it('un fallo al alargar no deshace la toma', async () => {
    const { h, orders, take } = takeSetup();
    const id = await h.seedChat({ phone: PHONE });
    orders.failNext('hold');

    const card = await take.execute({ conversationId: id, staffId: await h.seedStaff('Ana') });

    expect(card.state).toBe('PERSON');
  });

  it('tomar un caso cerrado es un conflicto y no toca los pedidos', async () => {
    const { h, orders, take } = takeSetup();
    const id = await h.seedChat({ phone: PHONE, state: 'CLOSED' });

    await expect(
      take.execute({ conversationId: id, staffId: await h.seedStaff('Ana') })
    ).rejects.toBeInstanceOf(ConversationStateConflictError);
    expect(orders.calls).toEqual([]);
  });
}

function returnCloseCases(): void {
  it('CB «Return a taken case»: devolver suelta el plazo y deja el chat sin dueño', async () => {
    const world = buildConversationWorld();
    const { conversationId } = await receiveSettled(world);
    await world.staff.execute({ conversationId, staffId: STAFF_ID, body: 'Hola' });

    await world.returnToAgent.execute({ conversationId });

    expect(await world.conversations.findById(conversationId)).toMatchObject({
      state: 'AGENT',
      takenBy: null,
    });
    expect(world.chatOrders.calls.map((call) => call.method)).toEqual(['hold', 'release']);
  });

  it('cerrar suelta el plazo y un fallo del puerto no deshace el cierre', async () => {
    const world = buildConversationWorld();
    const { conversationId } = await receiveSettled(world);
    world.chatOrders.failNext('release');

    await world.close.execute({ conversationId });

    expect((await world.conversations.findById(conversationId))?.state).toBe('CLOSED');
    expect(world.chatOrders.calls).toEqual([{ method: 'release', phone: PHONE }]);
  });
}

function replyAttachmentCases(): void {
  it('CB «Reply takes an unowned case»: responder alarga el plazo; con dueño no lo repite', async () => {
    const world = buildConversationWorld();
    const { conversationId } = await receiveSettled(world);

    await world.staff.execute({ conversationId, staffId: STAFF_ID, body: 'Hola' });
    await world.staff.execute({ conversationId, staffId: STAFF_ID, body: 'Sigo aquí' });

    expect(world.chatOrders.calls).toEqual([{ method: 'hold', phone: PHONE }]);
    expect((await world.conversations.findById(conversationId))?.takenBy).toBe(STAFF_ID);
  });

  it('un adjunto deriva el chat y alarga una vez el plazo; un fallo no cambia el resultado', async () => {
    const world = buildConversationWorld();
    world.chatOrders.failNext('extendForAttachment');
    const { conversationId } = await receiveAs(world, { attachment: { bytes: JPEG } });

    await world.process.execute();

    const chat = await world.conversations.findById(conversationId);
    expect([chat?.state, chat?.handoffReason]).toEqual(['WAITING_PERSON', 'ATTACHMENT']);
    expect(world.chatOrders.calls).toEqual([{ method: 'extendForAttachment', phone: PHONE }]);
  });
}

describe('tomar un caso', () => {
  takeCases();
});

describe('devolver, cerrar, responder y adjuntar llaman a los pedidos', () => {
  returnCloseCases();
  replyAttachmentCases();
});
