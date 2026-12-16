import type {
  ConversationMessagesRepository,
  ReceiveInput,
  ReceiveResult,
} from '../domain/conversation-messages.repository.port.js';
import type { ConversationsRepository } from '../domain/conversations.repository.port.js';
import type { ConversationMessage } from '../domain/entities/conversation-message.entity.js';
import type { FakeClock } from '../../shared/testing/fake-clock.js';

export interface ConversationsHarness {
  conversations: ConversationsRepository;
  messages: ConversationMessagesRepository;
  clock: FakeClock;
}

// Cada llamada devuelve los dos repositorios vacíos y un reloj propio.
export type ConversationsFactory = () => Promise<ConversationsHarness> | ConversationsHarness;

export const PHONE = '+59171234567';
export const OTHER_PHONE = '+59172345678';
export const LEASE_SECONDS = 60;
export const HOUR_MS = 3_600_000;

export function inboundInput(
  harness: ConversationsHarness,
  n: number,
  extra: Partial<ReceiveInput> = {}
): ReceiveInput {
  return {
    channel: 'SIMULATOR',
    externalId: `ext-${String(n)}`,
    phone: PHONE,
    name: 'Ana',
    body: `Mensaje ${String(n)}`,
    attachment: null,
    receivedAt: harness.clock.now(),
    ...extra,
  };
}

// Recibe el mensaje número `n` (de `PHONE` si no se dice otro teléfono) con la hora del reloj.
export function receiveMessage(
  harness: ConversationsHarness,
  n: number,
  extra: Partial<ReceiveInput> = {}
): Promise<ReceiveResult> {
  return harness.messages.receive(inboundInput(harness, n, extra), harness.clock.now());
}

export function claimNext(harness: ConversationsHarness): Promise<ConversationMessage | null> {
  return harness.messages.claimNextInbound(harness.clock.now(), LEASE_SECONDS);
}

// Un mensaje de una persona ya guardado (pendiente de enviar) en la conversación dada.
export async function staffMessage(
  harness: ConversationsHarness,
  conversationId: string
): Promise<ConversationMessage> {
  const saved = await harness.messages.saveStaffMessage(
    conversationId,
    '0b6f4d6e-6b1b-4f0e-8c7e-3c1a5e9d2f10',
    'Hola, soy Atención',
    harness.clock.now()
  );
  if (!saved) throw new Error('el chat no existe');
  return saved;
}

// Una respuesta del agente guardada y pendiente al mensaje entrante `inboundId`.
export function agentReply(
  harness: ConversationsHarness,
  conversationId: string,
  inboundId: string
): Promise<ConversationMessage> {
  return harness.messages.saveReply(
    { conversationId, replyTo: inboundId, author: 'AGENT', body: 'Sí, tenemos', status: 'PENDING' },
    harness.clock.now()
  );
}

export async function requireConversation(harness: ConversationsHarness, id: string) {
  const found = await harness.conversations.findById(id);
  if (!found) throw new Error('la conversación no existe');
  return found;
}
