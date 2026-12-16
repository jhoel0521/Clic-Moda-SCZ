import { ProcessInboundUseCase } from '../../application/use-cases/process-inbound.use-case.js';
import { HANDOFF_TEXT } from '../../domain/value-objects/conversation-values.js';
import {
  buildConversationWorld,
  receiveAs,
  receivedBodies,
  SETTINGS,
} from '../../testing/conversation-world.js';
import { AlwaysHandOffResponder } from './always-hand-off.responder.js';

describe('AlwaysHandOffResponder', () => {
  it('siempre decide derivar con RESPONDER', async () => {
    const decision = await new AlwaysHandOffResponder().respond();

    expect(decision).toEqual({ kind: 'HANDOFF', reason: 'RESPONDER' });
  });

  it('con ProcessInboundUseCase, todo mensaje deriva y recibe la respuesta fija', async () => {
    const world = buildConversationWorld();
    const { messages, conversations, clock, handOff, send, chatOrders } = world;
    const args = [messages, conversations, new AlwaysHandOffResponder(), SETTINGS, clock] as const;
    const always = new ProcessInboundUseCase(...args, handOff, send, chatOrders);
    const { conversationId } = await receiveAs(world);

    expect(await always.execute()).toBe(true);

    expect(await conversations.findById(conversationId)).toMatchObject({
      state: 'WAITING_PERSON',
      handoffReason: 'RESPONDER',
    });
    expect(await receivedBodies(world)).toEqual([HANDOFF_TEXT]);
  });
});
