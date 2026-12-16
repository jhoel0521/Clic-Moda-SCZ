import {
  ChatWindowClosedError,
  ConversationNotFoundError,
  ConversationStateConflictError,
} from '../../domain/errors/conversation.errors.js';
import { HANDOFF_TEXT } from '../../domain/value-objects/conversation-values.js';
import {
  ago,
  buildConversationWorld,
  drain,
  receiveAnswered,
  receiveAs,
  receiveSettled,
  receivedBodies,
  STAFF_ID,
} from '../../testing/conversation-world.js';

const HOUR = 3_600_000;
const staffSays = (conversationId: string, body = 'Soy Atención') => ({
  conversationId,
  staffId: STAFF_ID,
  body,
});

describe('pausa por mensaje de una persona', () => {
  // CV «Person writes while the agent is answering»
  it('el mensaje de la persona sale y la respuesta del agente queda descartada', async () => {
    let conversationId = '';
    const world = buildConversationWorld([{ kind: 'REPLY', body: 'Respuesta del agente' }], {
      waitMs: 2000,
      sleep: async (ms) => {
        world.clock.advance(1000);
        await world.staff.execute(staffSays(conversationId));
        world.clock.advance(ms - 1000);
      },
    });
    const received = await receiveAs(world);
    conversationId = received.conversationId;

    await drain(world);

    expect(await receivedBodies(world)).toEqual(['Soy Atención']);
    expect((await world.messages.replyTo(received.messageId, 'AGENT'))?.status).toBe('DISCARDED');
  });
});

describe('pausa a los 5 segundos', () => {
  // CV «Paused within 5 seconds»
  it('5 s después de que escribe una persona, la clienta escribe y nadie responde', async () => {
    const world = buildConversationWorld();
    const { conversationId } = await receiveSettled(world);
    await world.staff.execute(staffSays(conversationId));
    world.clock.advance(5000);

    const again = await receiveAs(world);
    await drain(world);

    expect(world.responder.calls).toHaveLength(0);
    expect((await world.messages.findById(again.messageId))?.status).toBe('SKIPPED');
  });
});

describe('devolver y cerrar', () => {
  // CV «Return and the agent answers»
  it('devuelto el chat, el siguiente mensaje llega a quien responde y su respuesta sale', async () => {
    const world = buildConversationWorld([{ kind: 'REPLY', body: 'De nada' }]);
    const { conversationId } = await receiveSettled(world);
    await world.staff.execute(staffSays(conversationId));

    await world.returnToAgent.execute({ conversationId });
    await receiveAs(world, { body: 'Gracias' });
    await drain(world);

    expect(world.responder.calls).toHaveLength(1);
    expect(await receivedBodies(world)).toEqual(['Soy Atención', 'De nada']);
  });
});

describe('devolver un chat cerrado', () => {
  it('devolver un chat cerrado es un conflicto', async () => {
    const world = buildConversationWorld();
    const { conversationId } = await receiveSettled(world);
    await world.close.execute({ conversationId });

    await expect(world.returnToAgent.execute({ conversationId })).rejects.toThrow(
      ConversationStateConflictError
    );
  });

  it('devolver o cerrar un chat que no existe da ConversationNotFoundError', async () => {
    const world = buildConversationWorld();
    const conversationId = '5c2f3c1e-1f0b-4a57-9d6a-0f1b2a3c4d5e';

    await expect(world.returnToAgent.execute({ conversationId })).rejects.toThrow(
      ConversationNotFoundError
    );
    await expect(world.close.execute({ conversationId })).rejects.toThrow(
      ConversationNotFoundError
    );
  });
});

describe('interruptor del agente', () => {
  // CV «Switch off»
  it('apagar deriva el chat que espera y deja el respondido, sin mensajes a nadie', async () => {
    const world = buildConversationWorld();
    const waiting = await receiveSettled(world, { receivedAt: ago(world, 600_000) });
    const answered = await receiveAnswered(world, {
      phone: '+59172000002',
      receivedAt: ago(world, 72 * HOUR),
    });

    const result = await world.setSwitch.execute({ enabled: false, by: STAFF_ID });

    expect(result).toMatchObject({ enabled: false, handedOff: 1 });
    const chats = await world.conversations.list({ page: 1 });
    const stateById = Object.fromEntries(
      chats.items.map((i) => [i.conversation.id, i.conversation.state])
    );
    expect(stateById[waiting.conversationId]).toBe('WAITING_PERSON');
    expect(stateById[answered.conversationId]).toBe('AGENT');
    expect(world.channel.calls).toHaveLength(0);
  });
});

describe('interruptor: chat viejo', () => {
  // CV «Old chat writes after the switch»
  it('con el agente apagado, el chat viejo que escribe pasa a una persona con la respuesta fija', async () => {
    const world = buildConversationWorld();
    const old = new Date(world.clock.now().getTime() - 72 * HOUR);
    const { conversationId } = await receiveSettled(world, { receivedAt: old });
    await world.setSwitch.execute({ enabled: false, by: STAFF_ID });

    await receiveAs(world);
    await drain(world);

    expect((await world.conversations.findById(conversationId))?.handoffReason).toBe('AGENT_OFF');
    expect(await receivedBodies(world)).toEqual([HANDOFF_TEXT]);
    expect(world.responder.calls).toHaveLength(0);
  });
});

describe('interruptor: clienta nueva', () => {
  // CV «New message with the agent off»
  it('con el agente apagado, una clienta nueva espera a una persona con la respuesta fija', async () => {
    const world = buildConversationWorld();
    await world.setSwitch.execute({ enabled: false, by: STAFF_ID });

    const { conversationId } = await receiveAs(world, { phone: '+59173000003' });
    await drain(world);

    expect((await world.conversations.findById(conversationId))?.handoffReason).toBe('AGENT_OFF');
    expect(await receivedBodies(world, '+59173000003')).toEqual([HANDOFF_TEXT]);
    expect(world.responder.calls).toHaveLength(0);
  });
});

describe('interruptor: respuesta en curso', () => {
  it('una respuesta del agente que se estaba escribiendo al apagar queda descartada', async () => {
    const world = buildConversationWorld();
    const { conversationId, messageId } = await receiveSettled(world);
    const reply = await world.messages.saveReply(
      { conversationId, replyTo: messageId, author: 'AGENT', body: 'Hola', status: 'PENDING' },
      world.clock.now()
    );
    await world.setSwitch.execute({ enabled: false, by: STAFF_ID });

    expect(await world.send.execute({ messageId: reply.id })).toBe('DISCARDED');
    expect(world.channel.calls).toHaveLength(0);
  });
});

describe('ventana de 24 horas y adjuntos', () => {
  // CC «Window closed»
  it('con la ventana cerrada lanza ChatWindowClosedError y no guarda nada', async () => {
    const world = buildConversationWorld();
    const at = new Date(world.clock.now().getTime() - 25 * HOUR);
    const { conversationId } = await receiveSettled(world, { receivedAt: at });

    await expect(world.staff.execute(staffSays(conversationId))).rejects.toThrow(
      ChatWindowClosedError
    );

    const { messages } = await world.listMessages.execute({ conversationId, after: 0 });
    expect(messages).toHaveLength(1);
    expect((await world.conversations.findById(conversationId))?.state).toBe('AGENT');
  });
});

describe('ventana abierta', () => {
  // CC «Window open»
  it('con la ventana abierta (23 horas) el mensaje sale y queda enviado', async () => {
    const world = buildConversationWorld();
    const at = new Date(world.clock.now().getTime() - 23 * HOUR);
    const { conversationId } = await receiveSettled(world, { receivedAt: at });

    const sent = await world.staff.execute(staffSays(conversationId));

    expect(sent).toMatchObject({ status: 'SENT', author: 'STAFF', direction: 'OUT' });
  });
});

describe('adjunto de otra conversación', () => {
  // CC «Attachment of another chat» (lado del caso de uso)
  it('un adjunto pedido con el id de otra conversación lanza ConversationNotFoundError', async () => {
    const world = buildConversationWorld();
    const mine = await receiveAs(world, {
      body: null,
      attachment: { bytes: new Uint8Array([0xff, 0xd8, 0xff, 1]) },
    });
    const other = await receiveAs(world, { phone: '+59172000009' });
    const [view] = (
      await world.listMessages.execute({ conversationId: mine.conversationId, after: 0 })
    ).messages;

    const own = await world.getAttachment.execute({
      conversationId: mine.conversationId,
      attachmentId: view!.attachment!.id,
    });
    expect(own.contentType).toBe('image/jpeg');
    await expect(
      world.getAttachment.execute({
        conversationId: other.conversationId,
        attachmentId: view!.attachment!.id,
      })
    ).rejects.toThrow(ConversationNotFoundError);
  });
});
