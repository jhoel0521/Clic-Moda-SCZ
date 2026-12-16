import {
  claimNext,
  type ConversationsFactory,
  inboundInput,
  receiveMessage,
} from '../../src/conversations/testing/conversation-contract-support.js';

function receiveTwiceCases(make: ConversationsFactory): void {
  // CC «Two at the same time»
  it('dos entregas a la vez con el mismo id externo guardan una sola fila', async () => {
    const h = await make();
    const input = inboundInput(h, 1);

    const results = await Promise.all([
      h.messages.receive(input, h.clock.now()),
      h.messages.receive(input, h.clock.now()),
    ]);

    expect(results.filter((r) => r.duplicate)).toHaveLength(1);
    expect(results[0].messageId).toBe(results[1].messageId);
    const views = await h.messages.messages(results[0].conversationId, 0, 100);
    expect(views).toHaveLength(1);
  });

  it('dos mensajes distintos del mismo número a la vez crean una sola conversación', async () => {
    const h = await make();

    const [a, b] = await Promise.all([receiveMessage(h, 1), receiveMessage(h, 2)]);

    expect(a.conversationId).toBe(b.conversationId);
    expect((await h.conversations.list({ page: 1 })).total).toBe(1);
  });
}

function claimTwiceCases(make: ConversationsFactory): void {
  it('dos reclamos a la vez sobre un solo mensaje: uno lo toma y el otro da nulo', async () => {
    const h = await make();
    await receiveMessage(h, 1);

    const claims = await Promise.all([claimNext(h), claimNext(h)]);

    expect(claims.filter((claim) => claim !== null)).toHaveLength(1);
  });

  it('dos reclamos a la vez sobre dos mensajes del mismo chat toman uno solo', async () => {
    const h = await make();
    await receiveMessage(h, 1);
    await receiveMessage(h, 2);

    const claims = await Promise.all([claimNext(h), claimNext(h)]);

    expect(claims.filter((claim) => claim !== null)).toHaveLength(1);
  });
}

// Casos que solo tienen sentido con dos conexiones a la vez: corren contra Postgres.
export function concurrencyCases(make: ConversationsFactory): void {
  describe('concurrencia en Postgres', () => {
    receiveTwiceCases(make);
    claimTwiceCases(make);
  });
}
