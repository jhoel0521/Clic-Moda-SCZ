import {
  buildConversationWorld,
  fieldsOf,
  inbound,
  JPEG,
  receiveAs,
  SETTINGS,
} from '../../testing/conversation-world.js';
import { ReceiveInboundUseCase } from './receive-inbound.use-case.js';

const MZ = Uint8Array.from([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0]);

describe('ReceiveInboundUseCase: duplicados y nombre', () => {
  // CC «Repeated inbound message» (lado del caso de uso)
  it('la segunda llamada con el mismo id externo da duplicate y no suma mensajes', async () => {
    const world = buildConversationWorld();
    const command = inbound(world, { body: 'Hola' });

    const first = await world.receive.execute(command);
    const second = await world.receive.execute(command);

    expect([first.duplicate, second.duplicate]).toEqual([false, true]);
    expect(second.messageId).toBe(first.messageId);
    expect(
      (await world.listMessages.execute({ conversationId: first.conversationId, after: 0 }))
        .messages
    ).toHaveLength(1);
  });

  it('un nombre nuevo del contacto se guarda', async () => {
    const world = buildConversationWorld();
    const { conversationId } = await receiveAs(world, { name: 'Ana' });

    await receiveAs(world, { name: 'Ana María\nLópez' });

    expect((await world.conversations.findById(conversationId))?.contactName).toBe(
      'Ana María López'
    );
  });
});

describe('ReceiveInboundUseCase: adjuntos', () => {
  // CC «Other file type»
  it('un ejecutable con el tipo de una foto falla en file y no guarda nada', async () => {
    const world = buildConversationWorld();

    const fields = await fieldsOf(receiveAs(world, { attachment: { bytes: MZ } }));

    expect(fields).toEqual(['file']);
    expect((await world.conversations.list({ page: 1 })).total).toBe(0);
  });

  it('un adjunto mayor que el tope falla en file', async () => {
    const world = buildConversationWorld();
    const small = new ReceiveInboundUseCase(world.messages, world.clock, {
      ...SETTINGS,
      attachmentMaxBytes: 10240,
    });
    const big = new Uint8Array(10241);
    big.set(JPEG);

    expect(await fieldsOf(small.execute(inbound(world, { attachment: { bytes: big } })))).toEqual([
      'file',
    ]);
  });
});

describe('ReceiveInboundUseCase: foto sin texto', () => {
  it('una foto sin texto se guarda con su tipo reconocido', async () => {
    const world = buildConversationWorld();

    const { conversationId } = await receiveAs(world, { body: null, attachment: { bytes: JPEG } });

    const [view] = (await world.listMessages.execute({ conversationId, after: 0 })).messages;
    expect(view?.attachment).toMatchObject({ contentType: 'image/jpeg', sizeBytes: JPEG.length });
    expect(view?.body).toBeNull();
  });
});

describe('ReceiveInboundUseCase: validación', () => {
  it('un mensaje sin texto ni adjunto falla en body', async () => {
    const world = buildConversationWorld();

    expect(await fieldsOf(receiveAs(world, { body: '   ' }))).toEqual(['body']);
  });

  it('junta los errores de todos los campos', async () => {
    const world = buildConversationWorld();

    const fields = await fieldsOf(
      receiveAs(world, { phone: '71234567', body: '', externalId: '' })
    );

    expect(fields.sort()).toEqual(['body', 'externalId', 'phone']);
  });
});
