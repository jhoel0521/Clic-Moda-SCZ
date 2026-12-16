import { HANDOFF_TEXT } from '../../domain/value-objects/conversation-values.js';
import {
  buildConversationWorld,
  type ConversationWorld,
  drain,
  JPEG,
  receiveAs,
  receivedBodies,
  SETTINGS,
} from '../../testing/conversation-world.js';

const photo = { body: null, attachment: { bytes: JPEG } };

async function stateOf(world: ConversationWorld, id: string) {
  const chat = await world.conversations.findById(id);
  return { state: chat?.state, reason: chat?.handoffReason };
}

describe('ProcessInboundUseCase: adjuntos', () => {
  // CV «Payment receipt»
  it('una foto en un chat del agente no llama a quien responde y recibe la respuesta fija', async () => {
    const world = buildConversationWorld();
    const { conversationId } = await receiveAs(world, photo);

    await drain(world);

    expect(world.responder.calls).toHaveLength(0);
    expect(await stateOf(world, conversationId)).toEqual({
      state: 'WAITING_PERSON',
      reason: 'ATTACHMENT',
    });
    expect(await receivedBodies(world)).toEqual([HANDOFF_TEXT]);
  });

  // CV «All attachments of the suite»
  it('10 adjuntos en 10 chats distintos: los 10 esperan a una persona y nadie responde', async () => {
    const world = buildConversationWorld();
    for (let n = 0; n < 10; n++)
      await receiveAs(world, { ...photo, phone: `+5917100000${String(n)}0` });

    await drain(world);

    expect((await world.conversations.list({ page: 1, state: 'WAITING_PERSON' })).total).toBe(10);
    expect(world.responder.calls).toHaveLength(0);
  });
});

describe('ProcessInboundUseCase: reintentos y reapertura', () => {
  // CV «Message that keeps failing»
  it('a la cuarta vez no llama a quien responde, termina el mensaje y deriva', async () => {
    const world = buildConversationWorld();
    const { conversationId, messageId } = await receiveAs(world);
    for (let attempt = 0; attempt < 3; attempt++) {
      await world.messages.claimNextInbound(world.clock.now(), SETTINGS.leaseSeconds);
      world.clock.advance((SETTINGS.leaseSeconds + 1) * 1000);
    }

    await drain(world);

    expect(world.responder.calls).toHaveLength(0);
    expect((await world.messages.findById(messageId))?.status).toBe('DONE');
    expect(await stateOf(world, conversationId)).toEqual({
      state: 'WAITING_PERSON',
      reason: 'PROCESSING_FAILED',
    });
  });
});

describe('ProcessInboundUseCase: reapertura', () => {
  // CV «Closed chat reopens»
  it('un chat cerrado se reabre para el agente y su mensaje llega a quien responde', async () => {
    const world = buildConversationWorld();
    const { conversationId } = await receiveAs(world);
    await drain(world);
    await world.close.execute({ conversationId });

    await receiveAs(world);

    expect((await world.conversations.findById(conversationId))?.state).toBe('AGENT');
    await drain(world);
    expect(world.responder.calls).toHaveLength(2);
  });
});

describe('ProcessInboundUseCase: reproceso', () => {
  it('un reproceso con la respuesta ya enviada no vuelve a enviar ni a llamar', async () => {
    const world = buildConversationWorld();
    const { messageId } = await receiveAs(world);
    await drain(world);
    const record = world.store.find(messageId)!;
    Object.assign(record, { status: 'PROCESSING', attempts: 1, leaseUntil: new Date(0) });

    await drain(world);

    expect(world.channel.calls).toHaveLength(1);
    expect(world.responder.calls).toHaveLength(1);
  });
});

describe('ProcessInboundUseCase: decisiones de quien responde', () => {
  it('una respuesta sale por el canal y queda enviada', async () => {
    const world = buildConversationWorld([{ kind: 'REPLY', body: 'Sí, tenemos la 37' }]);
    const { messageId } = await receiveAs(world);

    await drain(world);

    expect(await receivedBodies(world)).toEqual(['Sí, tenemos la 37']);
    expect((await world.messages.replyTo(messageId, 'AGENT'))?.status).toBe('SENT');
  });

  it('un borrador queda guardado y no se envía', async () => {
    const world = buildConversationWorld([{ kind: 'DRAFT', body: 'Borrador' }]);
    const { messageId } = await receiveAs(world);

    await drain(world);

    expect((await world.messages.replyTo(messageId, 'AGENT'))?.status).toBe('DRAFT');
    expect(world.channel.calls).toHaveLength(0);
  });
});

describe('ProcessInboundUseCase: errores de quien responde', () => {
  it('un error de quien responde deriva con RESPONDER y envía la respuesta fija', async () => {
    const world = buildConversationWorld([new Error('el modelo no contesta')]);
    const { conversationId } = await receiveAs(world);

    await drain(world);

    expect(await stateOf(world, conversationId)).toEqual({
      state: 'WAITING_PERSON',
      reason: 'RESPONDER',
    });
    expect(await receivedBodies(world)).toEqual([HANDOFF_TEXT]);
  });

  it('un texto vacío de quien responde también deriva', async () => {
    const world = buildConversationWorld([{ kind: 'REPLY', body: '   ' }]);
    const { conversationId } = await receiveAs(world);

    await drain(world);

    expect((await stateOf(world, conversationId)).reason).toBe('RESPONDER');
  });
});
