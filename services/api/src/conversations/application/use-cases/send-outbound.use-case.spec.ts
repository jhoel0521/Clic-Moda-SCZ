import { HANDOFF_TEXT } from '../../domain/value-objects/conversation-values.js';
import {
  buildConversationWorld,
  drain,
  receiveAs,
  receiveSettled,
  receivedBodies,
  STAFF_ID,
} from '../../testing/conversation-world.js';

const PHONE = '+59171234567';
const LEASE_MS = 61_000;

describe('SendOutboundUseCase: como mucho una vez', () => {
  // CC «Failure between sending and marking»
  it('si falla el guardado de «enviada», no se reenvía: queda «no se sabe» y pasa a una persona', async () => {
    const world = buildConversationWorld([{ kind: 'REPLY', body: 'Sí, tenemos' }]);
    const { conversationId, messageId } = await receiveAs(world);
    world.messages.failNext('markSent');

    await drain(world);
    world.clock.advance(LEASE_MS);
    await world.failStale.execute();
    await drain(world);

    const reply = await world.messages.replyTo(messageId, 'AGENT');
    expect(reply?.status).toBe('UNKNOWN');
    expect(world.channel.calls).toHaveLength(1);
    expect(await world.send.execute({ messageId: reply!.id })).toBe('SKIPPED');
    expect(await world.conversations.findById(conversationId)).toMatchObject({
      state: 'WAITING_PERSON',
      handoffReason: 'SEND_UNKNOWN',
    });
  });
});

describe('SendOutboundUseCase: rechazo', () => {
  // CC «The channel refuses»
  it('si el canal rechaza, la respuesta queda «no salió» y el chat pasa a una persona', async () => {
    const world = buildConversationWorld([{ kind: 'REPLY', body: 'Sí, tenemos' }]);
    const { conversationId, messageId } = await receiveAs(world);
    world.channel.failNext('reject');

    await drain(world);

    const reply = await world.messages.replyTo(messageId, 'AGENT');
    expect(reply).toMatchObject({ status: 'FAILED', failure: 'REJECTED' });
    expect(await world.conversations.findById(conversationId)).toMatchObject({
      state: 'WAITING_PERSON',
      handoffReason: 'SEND_FAILED',
    });
  });
});

describe('SendOutboundUseCase: pérdida', () => {
  it('una pérdida del canal deja el mensaje enviando y no pasa el chat', async () => {
    const world = buildConversationWorld([{ kind: 'REPLY', body: 'Sí, tenemos' }]);
    const { conversationId, messageId } = await receiveAs(world);
    world.channel.failNext('lost');

    await drain(world);

    expect((await world.messages.replyTo(messageId, 'AGENT'))?.status).toBe('SENDING');
    expect((await world.conversations.findById(conversationId))?.state).toBe('AGENT');
  });
});

describe('SendOutboundUseCase: ventana y descarte', () => {
  // CC «Window closed» (lado de la salida)
  it('con la ventana cerrada queda «no salió» con WINDOW_CLOSED y no llama al canal', async () => {
    const world = buildConversationWorld();
    const old = new Date(world.clock.now().getTime() - 25 * 3_600_000);
    const { conversationId } = await receiveSettled(world, { receivedAt: old });
    const staff = await world.messages.saveStaffMessage(
      conversationId,
      STAFF_ID,
      'Hola',
      world.clock.now()
    );

    expect(await world.send.execute({ messageId: staff!.id })).toBe('FAILED');

    expect(await world.messages.findById(staff!.id)).toMatchObject({
      status: 'FAILED',
      failure: 'WINDOW_CLOSED',
    });
    expect(world.channel.calls).toHaveLength(0);
  });
});

async function agentReplyPending(world: ReturnType<typeof buildConversationWorld>) {
  const { conversationId, messageId } = await receiveSettled(world);
  const reply = await world.messages.saveReply(
    { conversationId, replyTo: messageId, author: 'AGENT', body: 'Hola', status: 'PENDING' },
    world.clock.now()
  );
  return { conversationId, messageId, replyId: reply!.id };
}

describe('SendOutboundUseCase: ventana cerrada para el agente', () => {
  // CC «Window closed» con respuesta del agente
  it('una respuesta del agente fuera de la ventana pasa el chat a una persona y no sale nada', async () => {
    const world = buildConversationWorld();
    const { conversationId, messageId, replyId } = await agentReplyPending(world);
    world.clock.advance(25 * 3_600_000);

    expect(await world.send.execute({ messageId: replyId })).toBe('FAILED');

    expect(await world.messages.findById(replyId)).toMatchObject({
      status: 'FAILED',
      failure: 'WINDOW_CLOSED',
    });
    expect(await world.conversations.findById(conversationId)).toMatchObject({
      state: 'WAITING_PERSON',
      handoffReason: 'SEND_FAILED',
    });
    expect(world.channel.calls).toHaveLength(0);
    expect(await world.messages.replyTo(messageId, 'SYSTEM')).toBeNull();
  });
});

describe('SendOutboundUseCase: ventana cerrada para la respuesta fija', () => {
  it('la respuesta fija fuera de la ventana no cambia el chat: ya espera a una persona', async () => {
    const world = buildConversationWorld();
    const { conversationId, messageId } = await receiveSettled(world);
    world.clock.advance(25 * 3_600_000);

    const outcome = await world.handOff.execute({
      conversationId,
      reason: 'RESPONDER',
      replyTo: messageId,
    });

    expect(outcome).toBe('FAILED');
    expect(world.channel.calls).toHaveLength(0);
    expect(await world.conversations.findById(conversationId)).toMatchObject({
      state: 'WAITING_PERSON',
      handoffReason: 'RESPONDER',
    });
  });
});

describe('SendOutboundUseCase: descarte', () => {
  it('una respuesta del agente con el chat en pausa queda descartada y no sale', async () => {
    const world = buildConversationWorld();
    const { conversationId, messageId } = await receiveSettled(world);
    const reply = await world.messages.saveReply(
      { conversationId, replyTo: messageId, author: 'AGENT', body: 'Hola', status: 'PENDING' },
      world.clock.now()
    );
    await world.staff.execute({ conversationId, staffId: STAFF_ID, body: 'Yo me encargo' });

    expect(await world.send.execute({ messageId: reply.id })).toBe('DISCARDED');

    expect(await receivedBodies(world)).toEqual(['Yo me encargo']);
  });
});

describe('HandOffUseCase', () => {
  // CV «First handoff»
  it('la primera derivación envía el texto fijo', async () => {
    const world = buildConversationWorld();
    const { conversationId, messageId } = await receiveAs(world);

    const outcome = await world.handOff.execute({
      conversationId,
      reason: 'ATTACHMENT',
      replyTo: messageId,
    });

    expect(outcome).toBe('SENT');
    expect(await receivedBodies(world, PHONE)).toEqual([HANDOFF_TEXT]);
  });
});

describe('HandOffUseCase: segundo adjunto', () => {
  // CV «Second attachment while waiting»
  it('un segundo adjunto con el chat esperando no envía otra respuesta fija', async () => {
    const world = buildConversationWorld();
    const { conversationId, messageId } = await receiveAs(world);
    await world.handOff.execute({ conversationId, reason: 'ATTACHMENT', replyTo: messageId });
    const second = await receiveAs(world);

    const outcome = await world.handOff.execute({
      conversationId,
      reason: 'ATTACHMENT',
      replyTo: second.messageId,
    });

    expect(outcome).toBeNull();
    expect(await receivedBodies(world, PHONE)).toEqual([HANDOFF_TEXT]);
  });
});
