import {
  type ConversationsFactory,
  type ConversationsHarness,
  HOUR_MS,
  OTHER_PHONE,
  receiveMessage,
  requireConversation,
  staffMessage,
} from './conversation-contract-support.js';

const REVIEWER = '1d6f4d6e-6b1b-4f0e-8c7e-3c1a5e9d2f11';
const OTHER_REVIEWER = '2d6f4d6e-6b1b-4f0e-8c7e-3c1a5e9d2f12';

// Un borrador del agente pendiente de revisión, a la primera pregunta de la clienta.
async function seedDraft(h: ConversationsHarness, n = 1, phone?: string) {
  const { conversationId, messageId } = await receiveMessage(h, n, phone ? { phone } : {});
  const draft = await h.messages.saveReply(
    { conversationId, replyTo: messageId, author: 'AGENT', body: 'Llega mañana', status: 'DRAFT' },
    h.clock.now()
  );
  return { conversationId, draftId: draft.id };
}

type Target = { conversationId: string; draftId: string };

// Aprobar (o corregir, con `body`) el borrador como esa persona.
const approve = (h: ConversationsHarness, t: Target, body: string | null = null, by = REVIEWER) =>
  h.messages.approveDraft({
    ...{ conversationId: t.conversationId, messageId: t.draftId, by, body },
    now: h.clock.now(),
  });

const reject = (h: ConversationsHarness, t: Target, reason: string) =>
  h.messages.rejectDraft({
    ...{ conversationId: t.conversationId, messageId: t.draftId, by: REVIEWER, reason },
    now: h.clock.now(),
  });

function approveCases(make: ConversationsFactory): void {
  it('aprobar deja el borrador pendiente con quién lo revisó y sin cambiar el texto', async () => {
    const h = await make();
    const draft = await seedDraft(h);

    expect((await approve(h, draft)).kind).toBe('REVIEWED');

    expect(await h.messages.findById(draft.draftId)).toMatchObject({
      status: 'PENDING',
      body: 'Llega mañana',
      review: { by: REVIEWER, outcome: 'APPROVED', originalBody: null },
    });
  });

  it('corregir cambia el texto y guarda el original', async () => {
    const h = await make();
    const draft = await seedDraft(h);

    await approve(h, draft, 'Llega el lunes');

    expect(await h.messages.findById(draft.draftId)).toMatchObject({
      status: 'PENDING',
      body: 'Llega el lunes',
      review: { outcome: 'EDITED', originalBody: 'Llega mañana' },
    });
  });
}

function approveSameCases(make: ConversationsFactory): void {
  it('un texto igual al original cuenta como aprobado', async () => {
    const h = await make();
    const draft = await seedDraft(h);

    await approve(h, draft, 'Llega mañana');

    expect((await h.messages.findById(draft.draftId))?.review?.outcome).toBe('APPROVED');
  });
}

function twiceCases(make: ConversationsFactory): void {
  it('CA «Approve twice»: la segunda revisión no encuentra un borrador sin revisar', async () => {
    const h = await make();
    const draft = await seedDraft(h);
    await approve(h, draft);

    expect(await approve(h, draft, 'Otro texto', OTHER_REVIEWER)).toEqual({
      kind: 'ALREADY_REVIEWED',
    });

    expect((await h.messages.findById(draft.draftId))?.review?.by).toBe(REVIEWER);
  });

  it('dos personas a la vez: una sola gana', async () => {
    const h = await make();
    const draft = await seedDraft(h);

    const results = await Promise.all([approve(h, draft), approve(h, draft, null, OTHER_REVIEWER)]);

    expect(results.map((r) => r.kind).sort()).toEqual(['ALREADY_REVIEWED', 'REVIEWED']);
  });
}

function missingCases(make: ConversationsFactory): void {
  it('un borrador de otro chat o un mensaje que no es borrador no existe para esa revisión', async () => {
    const h = await make();
    const mine = await seedDraft(h, 1);
    const other = await seedDraft(h, 2, OTHER_PHONE);
    const staff = await staffMessage(h, mine.conversationId);

    const wrongChat = await approve(h, { ...mine, conversationId: other.conversationId });
    const notDraft = await approve(h, { ...mine, draftId: staff.id });

    expect([wrongChat, notDraft]).toEqual([{ kind: 'NOT_FOUND' }, { kind: 'NOT_FOUND' }]);
  });
}

function rejectCases(make: ConversationsFactory): void {
  it('CA «Reject for wrong data»: queda descartado con su motivo y quién lo rechazó', async () => {
    const h = await make();
    const draft = await seedDraft(h);

    expect((await reject(h, draft, 'WRONG_DATA')).kind).toBe('REVIEWED');

    expect(await h.messages.findById(draft.draftId)).toMatchObject({
      status: 'DISCARDED',
      review: { by: REVIEWER, outcome: 'REJECTED', reason: 'WRONG_DATA' },
    });
  });

  it('un borrador rechazado ya no se aprueba ni se rechaza otra vez', async () => {
    const h = await make();
    const draft = await seedDraft(h);
    await reject(h, draft, 'TONE');

    expect(await approve(h, draft)).toEqual({ kind: 'ALREADY_REVIEWED' });
    expect(await reject(h, draft, 'TONE')).toEqual({ kind: 'ALREADY_REVIEWED' });
  });
}

function claimCases(make: ConversationsFactory): void {
  it('un borrador revisado sale aunque el chat ya no esté en manos del agente', async () => {
    const h = await make();
    const draft = await seedDraft(h);
    await approve(h, draft);
    await staffMessage(h, draft.conversationId);

    const claimed = await h.messages.claimOutbound(draft.draftId, h.clock.now());

    expect(claimed?.status).toBe('SENDING');
  });

  it('un borrador sin revisar no se reclama', async () => {
    const h = await make();
    const draft = await seedDraft(h);

    expect(await h.messages.claimOutbound(draft.draftId, h.clock.now())).toBeNull();
  });
}

function listCases(make: ConversationsFactory): void {
  it('lista los borradores pendientes de todos los chats, el más viejo primero, con su contacto', async () => {
    const h = await make();
    const first = await seedDraft(h, 1);
    h.clock.advance(HOUR_MS);
    const second = await seedDraft(h, 2, OTHER_PHONE);
    await reject(h, first, 'TONE');
    const third = await seedDraft(h, 3);

    const drafts = await h.messages.listDrafts(10);

    expect(drafts.map((d) => d.message.id)).toEqual([second.draftId, third.draftId]);
    expect(drafts[0]).toMatchObject({ contactName: 'Ana', contactPhone: OTHER_PHONE });
  });
}

function staffTakeCases(make: ConversationsFactory): void {
  it('un mensaje de una persona en un caso sin dueño lo toma a su nombre', async () => {
    const h = await make();
    const { conversationId } = await receiveMessage(h, 1);

    await h.messages.saveStaffMessage(conversationId, REVIEWER, 'Hola', h.clock.now());

    expect(await requireConversation(h, conversationId)).toMatchObject({
      state: 'PERSON',
      takenBy: REVIEWER,
    });
  });

  it('si otra persona ya lo tenía, el dueño no cambia', async () => {
    const h = await make();
    const { conversationId } = await receiveMessage(h, 1);
    await h.messages.saveStaffMessage(conversationId, REVIEWER, 'Hola', h.clock.now());

    await h.messages.saveStaffMessage(conversationId, OTHER_REVIEWER, 'Sigo yo', h.clock.now());

    expect((await requireConversation(h, conversationId)).takenBy).toBe(REVIEWER);
  });
}

// Revisión de borradores y toma al responder: lo cumplen el fake y Postgres.
export function draftReviewContract(make: ConversationsFactory): void {
  describe('borradores del agente', () => {
    approveCases(make);
    approveSameCases(make);
    twiceCases(make);
    missingCases(make);
  });
  describe('rechazar, enviar y listar borradores', () => {
    rejectCases(make);
    claimCases(make);
    listCases(make);
  });
  describe('responder toma el caso', () => {
    staffTakeCases(make);
  });
}
