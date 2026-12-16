import { FieldValidationError } from '../../shared/domain/errors/domain.error.js';
import { FakeClock } from '../../shared/testing/fake-clock.js';
import type { ChannelSettings } from '../application/ports/channel-settings.js';
import { CloseConversationUseCase } from '../application/use-cases/close-conversation.use-case.js';
import { FailStaleSendingUseCase } from '../application/use-cases/fail-stale-sending.use-case.js';
import {
  ApproveDraftUseCase,
  ListDraftsUseCase,
  RejectDraftUseCase,
} from '../application/use-cases/draft-review.use-cases.js';
import { HandOffUseCase } from '../application/use-cases/hand-off.use-case.js';
import { ProcessInboundUseCase } from '../application/use-cases/process-inbound.use-case.js';
import {
  GetAttachmentUseCase,
  ListConversationsUseCase,
  ListMessagesUseCase,
} from '../application/use-cases/read-conversations.use-cases.js';
import { ReceiveInboundUseCase } from '../application/use-cases/receive-inbound.use-case.js';
import { ReturnToAgentUseCase } from '../application/use-cases/return-to-agent.use-case.js';
import { SendOutboundUseCase } from '../application/use-cases/send-outbound.use-case.js';
import { SendStaffMessageUseCase } from '../application/use-cases/send-staff-message.use-case.js';
import { SetAgentSwitchUseCase } from '../application/use-cases/set-agent-switch.use-case.js';
import type { ReceiveInboundCommand } from '../application/dtos/conversation.dtos.js';
import { makeInMemoryConversations } from './in-memory-conversations-harness.js';
import { FakeChatOrders } from './fake-chat-orders.js';
import { RecordingChannel } from './recording-channel.js';
import {
  ScriptedResponder,
  type ScriptedOptions,
  type ScriptedStep,
} from './scripted-responder.js';

export const SETTINGS: ChannelSettings = {
  leaseSeconds: 60,
  attachmentMaxBytes: 5_242_880,
  adapter: 'simulator',
};

export const STAFF_ID = '0b6f4d6e-6b1b-4f0e-8c7e-3c1a5e9d2f10';
export const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

type Fakes = ReturnType<typeof makeInMemoryConversations>;

// Los casos de uso del camino de la clienta: recibir, procesar, enviar y derivar.
function flowUseCases(
  fakes: Fakes,
  channel: RecordingChannel,
  responder: ScriptedResponder,
  chatOrders: FakeChatOrders
) {
  const { messages, conversations, clock } = fakes;
  const send = new SendOutboundUseCase(messages, conversations, channel, clock);
  const handOff = new HandOffUseCase(messages, clock, send);
  const args = [messages, conversations, responder, SETTINGS, clock, handOff, send] as const;
  const process = new ProcessInboundUseCase(...args, chatOrders);
  return {
    send,
    handOff,
    receive: new ReceiveInboundUseCase(messages, clock, SETTINGS),
    process,
    failStale: new FailStaleSendingUseCase(messages, clock, SETTINGS),
  };
}

// Los casos de uso de las personas del equipo: escribir, devolver, cerrar, el interruptor y las lecturas.
function staffUseCases(fakes: Fakes, send: SendOutboundUseCase, chatOrders: FakeChatOrders) {
  const { messages, conversations, clock } = fakes;
  return {
    staff: new SendStaffMessageUseCase(messages, conversations, clock, send, chatOrders),
    returnToAgent: new ReturnToAgentUseCase(conversations, clock, chatOrders),
    close: new CloseConversationUseCase(conversations, clock, chatOrders),
    approveDraft: new ApproveDraftUseCase(messages, conversations, clock, send),
    rejectDraft: new RejectDraftUseCase(messages, clock),
    listDrafts: new ListDraftsUseCase(messages),
    setSwitch: new SetAgentSwitchUseCase(conversations, clock),
    listConversations: new ListConversationsUseCase(conversations),
    listMessages: new ListMessagesUseCase(conversations, messages),
    getAttachment: new GetAttachmentUseCase(messages),
  };
}

// Todo el contexto armado sobre fakes: el reloj, el canal que graba, quien responde y los casos de uso.
export function buildConversationWorld(steps: ScriptedStep[] = [], options: ScriptedOptions = {}) {
  const clock = new FakeClock(new Date('2026-12-10T10:00:00Z'));
  const fakes = makeInMemoryConversations(clock);
  const channel = new RecordingChannel();
  const responder = new ScriptedResponder(steps, options);
  const chatOrders = new FakeChatOrders(clock);
  const flow = flowUseCases(fakes, channel, responder, chatOrders);
  const staff = staffUseCases(fakes, flow.send, chatOrders);
  return { ...fakes, channel, responder, chatOrders, ...flow, ...staff };
}

export type ConversationWorld = ReturnType<typeof buildConversationWorld>;

let counter = 0;

// Un mensaje de la clienta (de `phone`, por defecto +59171234567) con id externo nuevo.
export function inbound(
  world: ConversationWorld,
  extra: Partial<ReceiveInboundCommand> = {}
): ReceiveInboundCommand {
  return {
    channel: 'SIMULATOR',
    externalId: `ext-${String(++counter)}`,
    phone: '+59171234567',
    name: 'Ana',
    body: 'Hola',
    attachment: null,
    receivedAt: world.clock.now(),
    ...extra,
  };
}

export const receiveAs = (world: ConversationWorld, extra: Partial<ReceiveInboundCommand> = {}) =>
  world.receive.execute(inbound(world, extra));

// Procesa hasta que no quede nada que reclamar ahora. Devuelve cuántos mensajes procesó.
export async function drain(world: ConversationWorld): Promise<number> {
  let worked = 0;
  while (await world.process.execute()) worked++;
  return worked;
}

// Los campos con error de un FieldValidationError; vacío si la llamada no falló.
export async function fieldsOf(run: Promise<unknown>): Promise<string[]> {
  try {
    await run;
  } catch (error) {
    if (error instanceof FieldValidationError) return error.issues.map((issue) => issue.field);
    throw error;
  }
  return [];
}

// Recibe un mensaje y lo deja procesado sin responder (el chat «espera» según su última hora).
export async function receiveSettled(
  world: ConversationWorld,
  extra: Partial<ReceiveInboundCommand> = {}
) {
  const result = await receiveAs(world, extra);
  const claimed = await world.messages.claimNextInbound(world.clock.now(), SETTINGS.leaseSeconds);
  if (claimed) await world.messages.finishInbound(claimed.id, claimed.attempts, 'DONE');
  return result;
}

// Todo lo que el teléfono recibió, en texto.
export async function receivedBodies(world: ConversationWorld, phone = '+59171234567') {
  return (await world.channel.received(phone)).map((delivery) => delivery.body);
}

// La hora de hace `ms` milisegundos según el reloj de la prueba.
export const ago = (world: ConversationWorld, ms: number): Date =>
  new Date(world.clock.now().getTime() - ms);

// Un mensaje de la clienta ya procesado y respondido (la respuesta del agente queda pendiente).
export async function receiveAnswered(
  world: ConversationWorld,
  extra: Partial<ReceiveInboundCommand> = {}
) {
  const result = await receiveSettled(world, extra);
  const { conversationId, messageId } = result;
  const reply = { conversationId, replyTo: messageId, author: 'AGENT', body: 'Hola' } as const;
  await world.messages.saveReply({ ...reply, status: 'PENDING' }, world.clock.now());
  return result;
}
