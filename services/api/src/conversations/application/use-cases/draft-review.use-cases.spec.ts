import {
  ChatWindowClosedError,
  ConversationNotFoundError,
  DraftAlreadyReviewedError,
} from '../../domain/errors/conversation.errors.js';
import {
  buildConversationWorld,
  fieldsOf,
  receiveAs,
  receivedBodies,
  STAFF_ID,
  type ConversationWorld,
} from '../../testing/conversation-world.js';

const OTHER_STAFF = '2d6f4d6e-6b1b-4f0e-8c7e-3c1a5e9d2f12';

// Un borrador del agente pendiente a la pregunta de la clienta.
async function draftIn(world: ConversationWorld) {
  const { conversationId, messageId } = await receiveAs(world);
  const draft = await world.messages.saveReply(
    {
      ...{ conversationId, replyTo: messageId, author: 'AGENT' },
      ...{ body: 'Llega mañana', status: 'DRAFT' },
    },
    world.clock.now()
  );
  return { conversationId, messageId: draft.id, staffId: STAFF_ID };
}

function approveCases(): void {
  it('CA «Approve»: la clienta recibe el texto tal cual y el mensaje queda aprobado', async () => {
    const world = buildConversationWorld();
    const draft = await draftIn(world);

    const result = await world.approveDraft.execute(draft);

    expect(result.status).toBe('SENT');
    expect(await receivedBodies(world)).toEqual(['Llega mañana']);
    expect((await world.messages.findById(draft.messageId))?.review?.outcome).toBe('APPROVED');
  });

  it('CA «Correct»: la clienta recibe el texto corregido y el mensaje guarda el original', async () => {
    const world = buildConversationWorld();
    const draft = await draftIn(world);

    await world.approveDraft.execute({ ...draft, body: 'Llega el lunes' });

    expect(await receivedBodies(world)).toEqual(['Llega el lunes']);
    const saved = await world.messages.findById(draft.messageId);
    expect(saved?.review).toMatchObject({ outcome: 'EDITED', originalBody: 'Llega mañana' });
  });
}

function approveEdgeCases(): void {
  it('CA «Approve twice»: la segunda persona recibe el conflicto y la clienta un solo mensaje', async () => {
    const world = buildConversationWorld();
    const draft = await draftIn(world);
    await world.approveDraft.execute(draft);

    await expect(
      world.approveDraft.execute({ ...draft, staffId: OTHER_STAFF })
    ).rejects.toBeInstanceOf(DraftAlreadyReviewedError);

    expect(await receivedBodies(world)).toEqual(['Llega mañana']);
  });

  it('con la ventana de 24 horas cerrada no sale y el borrador sigue pendiente', async () => {
    const world = buildConversationWorld();
    const draft = await draftIn(world);
    world.clock.advance(25 * 3_600_000);

    await expect(world.approveDraft.execute(draft)).rejects.toBeInstanceOf(ChatWindowClosedError);

    expect((await world.messages.findById(draft.messageId))?.status).toBe('DRAFT');
    expect(await receivedBodies(world)).toEqual([]);
  });
}

function approveInvalidCases(): void {
  it('un texto corregido vacío o un mensaje que no existe se rechazan', async () => {
    const world = buildConversationWorld();
    const draft = await draftIn(world);

    expect(await fieldsOf(world.approveDraft.execute({ ...draft, body: '  ' }))).toEqual(['body']);
    await expect(
      world.approveDraft.execute({ ...draft, messageId: world.store.newId() })
    ).rejects.toBeInstanceOf(ConversationNotFoundError);
  });
}

function rejectCases(): void {
  it('CA «Reject for wrong data»: la clienta no recibe nada y el borrador queda rechazado', async () => {
    const world = buildConversationWorld();
    const draft = await draftIn(world);

    const result = await world.rejectDraft.execute({ ...draft, reason: 'WRONG_DATA' });

    expect(result.status).toBe('DISCARDED');
    expect(await receivedBodies(world)).toEqual([]);
    const review = (await world.messages.findById(draft.messageId))?.review;
    expect(review).toMatchObject({ outcome: 'REJECTED', reason: 'WRONG_DATA' });
  });

  it('«Otro» lleva su nota en el motivo guardado', async () => {
    const world = buildConversationWorld();
    const draft = await draftIn(world);

    await world.rejectDraft.execute({ ...draft, reason: 'OTHER', note: 'No hacía falta' });

    const review = (await world.messages.findById(draft.messageId))?.review;
    expect(review?.reason).toBe('OTHER: No hacía falta');
  });
}

function rejectEdgeCases(): void {
  it('CA «Other without a note»: 422 en note y el borrador sigue pendiente', async () => {
    const world = buildConversationWorld();
    const draft = await draftIn(world);

    expect(await fieldsOf(world.rejectDraft.execute({ ...draft, reason: 'OTHER' }))).toEqual([
      'note',
    ]);
    expect((await world.messages.findById(draft.messageId))?.status).toBe('DRAFT');
  });

  it('un motivo desconocido o una nota de más de 200 caracteres dan 422', async () => {
    const world = buildConversationWorld();
    const draft = await draftIn(world);
    const long = 'x'.repeat(201);

    expect(await fieldsOf(world.rejectDraft.execute({ ...draft, reason: 'NADA' }))).toEqual([
      'reason',
    ]);
    expect(
      await fieldsOf(world.rejectDraft.execute({ ...draft, reason: 'TONE', note: long }))
    ).toEqual(['note']);
  });
}

function listCases(): void {
  it('GET /drafts: lista los pendientes, no los revisados', async () => {
    const world = buildConversationWorld();
    const draft = await draftIn(world);
    expect((await world.listDrafts.execute()).items.map((item) => item.id)).toEqual([
      draft.messageId,
    ]);

    await world.rejectDraft.execute({ ...draft, reason: 'TONE' });

    expect((await world.listDrafts.execute()).items).toEqual([]);
  });
}

describe('aprobar y corregir borradores', () => {
  approveCases();
  approveEdgeCases();
  approveInvalidCases();
});

describe('rechazar borradores y verlos', () => {
  rejectCases();
  rejectEdgeCases();
  listCases();
});
