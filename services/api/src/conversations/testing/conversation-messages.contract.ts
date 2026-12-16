import { draftReviewContract } from './draft-review.contract.js';
import {
  agentReply,
  claimNext,
  type ConversationsFactory,
  HOUR_MS,
  LEASE_SECONDS,
  OTHER_PHONE,
  receiveMessage,
  requireConversation,
  staffMessage,
} from './conversation-contract-support.js';

const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

function seedCases(make: ConversationsFactory): void {
  it('recibe y lee la conversación y su mensaje', async () => {
    const h = await make();

    const result = await receiveMessage(h, 1);

    expect(result.duplicate).toBe(false);
    const chat = await requireConversation(h, result.conversationId);
    expect([chat.state, chat.contactName, chat.channel]).toEqual(['AGENT', 'Ana', 'SIMULATOR']);
    expect(chat.lastInboundAt).toEqual(h.clock.now());
    const [view] = await h.messages.messages(result.conversationId, 0, 100);
    expect(view?.message).toMatchObject({
      id: result.messageId,
      direction: 'IN',
      author: 'CUSTOMER',
      status: 'PENDING',
      body: 'Mensaje 1',
    });
  });
}

function repeatCases(make: ConversationsFactory): void {
  it('recibir el mismo id externo dos veces da duplicate y no suma mensajes', async () => {
    const h = await make();
    const first = await receiveMessage(h, 1);

    const again = await receiveMessage(h, 1);

    expect(again).toEqual({ ...first, duplicate: true });
    expect(await h.messages.messages(first.conversationId, 0, 100)).toHaveLength(1);
  });

  it('un nombre nuevo del contacto se guarda', async () => {
    const h = await make();
    const { conversationId } = await receiveMessage(h, 1);

    await receiveMessage(h, 2, { name: 'Ana María' });

    expect((await requireConversation(h, conversationId)).contactName).toBe('Ana María');
  });
}

function attachmentCases(make: ConversationsFactory): void {
  it('guarda el adjunto con su tipo y lo lee solo con su conversación', async () => {
    const h = await make();
    const mine = await receiveMessage(h, 1, {
      attachment: { bytes: JPEG, contentType: 'image/jpeg' },
    });
    const other = await receiveMessage(h, 2, { phone: OTHER_PHONE });
    const [view] = await h.messages.messages(mine.conversationId, 0, 100);

    const stored = await h.messages.attachment(mine.conversationId, view!.attachment!.id);

    expect(stored).toMatchObject({ contentType: 'image/jpeg', sizeBytes: JPEG.length });
    expect([...stored!.bytes]).toEqual([...JPEG]);
    expect(await h.messages.attachment(other.conversationId, view!.attachment!.id)).toBeNull();
  });

  it('un duplicado con adjunto no guarda otro adjunto', async () => {
    const h = await make();
    const attachment = { bytes: JPEG, contentType: 'image/jpeg' };
    const first = await receiveMessage(h, 1, { attachment });

    await receiveMessage(h, 1, { attachment });

    const views = await h.messages.messages(first.conversationId, 0, 100);
    expect(views).toHaveLength(1);
  });
}

function inboundCases(make: ConversationsFactory): void {
  // CV «Two messages of the same chat» (lado del repositorio)
  it('reclama el más antiguo y no el segundo mientras el primero sigue en proceso', async () => {
    const h = await make();
    const first = await receiveMessage(h, 1);
    await receiveMessage(h, 2);

    const claimed = await claimNext(h);

    expect(claimed).toMatchObject({ id: first.messageId, status: 'PROCESSING', attempts: 1 });
    expect(await claimNext(h)).toBeNull();
  });

  it('al terminar el primero, el segundo ya se puede reclamar', async () => {
    const h = await make();
    await receiveMessage(h, 1);
    const second = await receiveMessage(h, 2);
    const first = await claimNext(h);

    expect(await h.messages.finishInbound(first!.id, first!.attempts, 'DONE')).toBe(true);

    expect((await claimNext(h))?.id).toBe(second.messageId);
  });
}

function inboundOrderCases(make: ConversationsFactory): void {
  it('con dos conversaciones, dos reclamos seguidos dan una de cada una', async () => {
    const h = await make();
    const a = await receiveMessage(h, 1);
    await receiveMessage(h, 2);
    const b = await receiveMessage(h, 3, { phone: OTHER_PHONE });

    const ids = [(await claimNext(h))?.id, (await claimNext(h))?.id];

    expect(ids).toEqual([a.messageId, b.messageId]);
  });

  it('sin mensajes pendientes el reclamo da nulo', async () => {
    expect(await claimNext(await make())).toBeNull();
  });
}

function leaseCases(make: ConversationsFactory): void {
  // CV «Worker lost its claim»
  it('un plazo vencido se vuelve a reclamar y el intento viejo ya no termina nada', async () => {
    const h = await make();
    await receiveMessage(h, 1);
    const old = await claimNext(h);
    h.clock.advance((LEASE_SECONDS + 1) * 1000);

    const retaken = await claimNext(h);

    expect(retaken).toMatchObject({ id: old!.id, attempts: 2 });
    expect(await h.messages.finishInbound(old!.id, old!.attempts, 'DONE')).toBe(false);
    expect((await h.messages.findById(old!.id))?.status).toBe('PROCESSING');
    expect(await h.messages.finishInbound(retaken!.id, retaken!.attempts, 'SKIPPED')).toBe(true);
  });

  it('un plazo vivo no se reclama', async () => {
    const h = await make();
    await receiveMessage(h, 1);
    await claimNext(h);
    h.clock.advance((LEASE_SECONDS - 1) * 1000);

    expect(await claimNext(h)).toBeNull();
  });
}

function replyCases(make: ConversationsFactory): void {
  it('guardar dos veces la respuesta al mismo mensaje da la misma fila', async () => {
    const h = await make();
    const { conversationId, messageId } = await receiveMessage(h, 1);

    const [one, two] = [
      await agentReply(h, conversationId, messageId),
      await agentReply(h, conversationId, messageId),
    ];

    expect(two.id).toBe(one.id);
    expect((await h.messages.replyTo(messageId, 'AGENT'))?.id).toBe(one.id);
    expect(await h.messages.replyTo(messageId, 'SYSTEM')).toBeNull();
  });

  it('guardar el mensaje de una persona deja el chat en PERSON', async () => {
    const h = await make();
    const { conversationId } = await receiveMessage(h, 1);

    const saved = await staffMessage(h, conversationId);

    expect(saved).toMatchObject({ author: 'STAFF', direction: 'OUT', status: 'PENDING' });
    expect((await requireConversation(h, conversationId)).state).toBe('PERSON');
  });

  it('el mensaje de una persona en un chat que no existe da nulo', async () => {
    const h = await make();
    const missing = '5c2f3c1e-1f0b-4a57-9d6a-0f1b2a3c4d5e';

    expect(await h.messages.saveStaffMessage(missing, missing, 'Hola', h.clock.now())).toBeNull();
  });
}

function handOffCases(make: ConversationsFactory): void {
  it('derivar guarda la respuesta fija y pasa el chat a WAITING_PERSON', async () => {
    const h = await make();
    const { conversationId, messageId } = await receiveMessage(h, 1);

    const result = await h.messages.handOff(conversationId, 'ATTACHMENT', messageId, h.clock.now());

    expect(result?.conversation).toMatchObject({
      state: 'WAITING_PERSON',
      handoffReason: 'ATTACHMENT',
    });
    expect(result?.reply).toMatchObject({
      author: 'SYSTEM',
      status: 'PENDING',
      body: 'Te atiende una persona del equipo en unos minutos',
      replyTo: messageId,
    });
  });
}

function handOffTwiceCases(make: ConversationsFactory): void {
  it('derivar dos veces guarda una sola respuesta fija', async () => {
    const h = await make();
    const { conversationId, messageId } = await receiveMessage(h, 1);
    await h.messages.handOff(conversationId, 'ATTACHMENT', messageId, h.clock.now());

    const second = await h.messages.handOff(conversationId, 'ATTACHMENT', messageId, h.clock.now());

    expect(second?.reply).toBeNull();
    const all = await h.messages.messages(conversationId, 0, 100);
    expect(all.filter((v) => v.message.author === 'SYSTEM')).toHaveLength(1);
  });

  it('derivar sin mensaje al que responder no guarda respuesta', async () => {
    const h = await make();
    const { conversationId } = await receiveMessage(h, 1);

    const result = await h.messages.handOff(conversationId, 'SEND_FAILED', null, h.clock.now());

    expect(result?.reply).toBeNull();
    expect(result?.conversation.state).toBe('WAITING_PERSON');
  });
}

function claimOutboundCases(make: ConversationsFactory): void {
  it('reclama una vez un mensaje pendiente de una persona', async () => {
    const h = await make();
    const { conversationId } = await receiveMessage(h, 1);
    const staff = await staffMessage(h, conversationId);

    const claimed = await h.messages.claimOutbound(staff.id, h.clock.now());

    expect(claimed).toMatchObject({ status: 'SENDING', attempts: 1 });
    expect(await h.messages.claimOutbound(staff.id, h.clock.now())).toBeNull();
  });

  it('una respuesta del agente se reclama con el chat en AGENT', async () => {
    const h = await make();
    const { conversationId, messageId } = await receiveMessage(h, 1);
    const reply = await agentReply(h, conversationId, messageId);

    expect((await h.messages.claimOutbound(reply.id, h.clock.now()))?.status).toBe('SENDING');
  });
}

function claimAgentCases(make: ConversationsFactory): void {
  it('una respuesta del agente no se reclama con el chat en PERSON', async () => {
    const h = await make();
    const { conversationId, messageId } = await receiveMessage(h, 1);
    const reply = await agentReply(h, conversationId, messageId);
    await staffMessage(h, conversationId);

    expect(await h.messages.claimOutbound(reply.id, h.clock.now())).toBeNull();
    expect(await h.messages.markDiscarded(reply.id)).toBe(true);
    expect((await h.messages.findById(reply.id))?.status).toBe('DISCARDED');
  });

  it('una respuesta del agente no se reclama con el agente apagado', async () => {
    const h = await make();
    const { conversationId, messageId } = await receiveMessage(h, 1);
    const reply = await agentReply(h, conversationId, messageId);
    await h.conversations.setAgentSwitch(false, null, h.clock.now());

    expect(await h.messages.claimOutbound(reply.id, h.clock.now())).toBeNull();
  });
}

function sendStateCases(make: ConversationsFactory): void {
  it('marca enviado, con el id del canal y la hora, solo lo que estaba enviando', async () => {
    const h = await make();
    const { conversationId } = await receiveMessage(h, 1);
    const staff = await staffMessage(h, conversationId);
    expect(await h.messages.markSent(staff.id, 'p-1', h.clock.now())).toBe(false);
    await h.messages.claimOutbound(staff.id, h.clock.now());

    expect(await h.messages.markSent(staff.id, 'p-1', h.clock.now())).toBe(true);

    expect(await h.messages.findById(staff.id)).toMatchObject({
      status: 'SENT',
      providerMessageId: 'p-1',
      sentAt: h.clock.now(),
    });
  });
}

function sendFailedCases(make: ConversationsFactory): void {
  it('marca no salió con su motivo', async () => {
    const h = await make();
    const { conversationId } = await receiveMessage(h, 1);
    const staff = await staffMessage(h, conversationId);
    await h.messages.claimOutbound(staff.id, h.clock.now());

    expect(await h.messages.markFailed(staff.id, 'WINDOW_CLOSED', h.clock.now())).toBe(true);

    expect(await h.messages.findById(staff.id)).toMatchObject({
      status: 'FAILED',
      failure: 'WINDOW_CLOSED',
    });
  });

  it('descartar solo vale para un pendiente', async () => {
    const h = await make();
    const { conversationId } = await receiveMessage(h, 1);
    const staff = await staffMessage(h, conversationId);
    await h.messages.claimOutbound(staff.id, h.clock.now());

    expect(await h.messages.markDiscarded(staff.id)).toBe(false);
  });
}

function staleCases(make: ConversationsFactory): void {
  it('pasa a UNKNOWN solo los SENDING viejos y devuelve su conversación', async () => {
    const h = await make();
    const old = await receiveMessage(h, 1);
    const oldMessage = await staffMessage(h, old.conversationId);
    await h.messages.claimOutbound(oldMessage.id, h.clock.now());
    h.clock.advance((LEASE_SECONDS + 1) * 1000);
    const recent = await receiveMessage(h, 2, { phone: OTHER_PHONE });
    const recentMessage = await staffMessage(h, recent.conversationId);
    await h.messages.claimOutbound(recentMessage.id, h.clock.now());

    const affected = await h.messages.failStaleSending(h.clock.now(), LEASE_SECONDS);

    expect(affected).toEqual([old.conversationId]);
    expect((await h.messages.findById(oldMessage.id))?.status).toBe('UNKNOWN');
    expect((await h.messages.findById(recentMessage.id))?.status).toBe('SENDING');
  });
}

function historyCases(make: ConversationsFactory): void {
  it('la historia solo tiene autor, texto, adjunto y hora: nunca teléfono ni nombre', async () => {
    const h = await make();
    const { conversationId, messageId } = await receiveMessage(h, 1);
    await agentReply(h, conversationId, messageId);
    h.clock.advance(HOUR_MS);

    const history = await h.messages.history(conversationId, 10);

    expect(history.map((e) => e.author)).toEqual(['CUSTOMER', 'AGENT']);
    expect(Object.keys(history[0]!).sort()).toEqual([
      'author',
      'body',
      'createdAt',
      'hasAttachment',
    ]);
    expect(JSON.stringify(history)).not.toMatch(/\+591|Ana/);
  });

  it('la historia devuelve los últimos mensajes en orden', async () => {
    const h = await make();
    const { conversationId } = await receiveMessage(h, 1);
    await receiveMessage(h, 2);
    await receiveMessage(h, 3);

    const history = await h.messages.history(conversationId, 2);

    expect(history.map((e) => e.body)).toEqual(['Mensaje 2', 'Mensaje 3']);
  });
}

function receiveGroups(make: ConversationsFactory): void {
  describe('recibir y leer', () => {
    seedCases(make);
    repeatCases(make);
    attachmentCases(make);
  });
  describe('cola de entrada', () => {
    inboundCases(make);
    inboundOrderCases(make);
    leaseCases(make);
  });
}

function replyGroups(make: ConversationsFactory): void {
  describe('respuestas y derivación', () => {
    replyCases(make);
    handOffCases(make);
    handOffTwiceCases(make);
  });
  describe('historia', () => {
    historyCases(make);
  });
}

function sendGroups(make: ConversationsFactory): void {
  describe('salida', () => {
    claimOutboundCases(make);
    claimAgentCases(make);
    sendStateCases(make);
    sendFailedCases(make);
    staleCases(make);
  });
}

// Contrato del puerto ConversationMessagesRepository: lo cumplen el fake y Postgres.
export function conversationMessagesContract(label: string, make: ConversationsFactory): void {
  describe(`ConversationMessagesRepository (${label})`, () => {
    receiveGroups(make);
    replyGroups(make);
    sendGroups(make);
    draftReviewContract(make);
  });
}
