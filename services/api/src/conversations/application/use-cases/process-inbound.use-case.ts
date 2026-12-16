import { Inject, Injectable, Logger } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  CONVERSATION_MESSAGES,
  type ConversationMessagesRepository,
} from '../../domain/conversation-messages.repository.port.js';
import {
  CONVERSATIONS_REPOSITORY,
  type ConversationsRepository,
} from '../../domain/conversations.repository.port.js';
import type { ConversationMessage } from '../../domain/entities/conversation-message.entity.js';
import { MAX_CLAIMS } from '../../domain/value-objects/conversation-values.js';
import { MessageBody } from '../../domain/value-objects/message-body.vo.js';
import { CHANNEL_SETTINGS, type ChannelSettings } from '../ports/channel-settings.js';
import {
  CONVERSATION_RESPONDER,
  type ConversationResponderPort,
  type ResponderDecision,
} from '../ports/conversation-responder.port.js';
import { CHAT_ORDERS, type ChatOrdersPort } from '../ports/chat-orders.port.js';
import { callChatOrders } from './chat-orders-call.js';
import { HandOffUseCase } from './hand-off.use-case.js';
import { SendOutboundUseCase } from './send-outbound.use-case.js';

type Verdict = 'DONE' | 'SKIPPED';

// Reclama el mensaje entrante más antiguo sin terminar de una conversación y lo procesa (D6), fuera de
// toda transacción. Devuelve si trabajó. Un fallo inesperado deja el mensaje en proceso: al vencer su
// plazo otro intento lo retoma, y a la cuarta vez el chat pasa a una persona.
@Injectable()
export class ProcessInboundUseCase implements UseCase<void, boolean> {
  private readonly logger = new Logger(ProcessInboundUseCase.name);

  constructor(
    @Inject(CONVERSATION_MESSAGES) private readonly messages: ConversationMessagesRepository,
    @Inject(CONVERSATIONS_REPOSITORY) private readonly conversations: ConversationsRepository,
    @Inject(CONVERSATION_RESPONDER) private readonly responder: ConversationResponderPort,
    @Inject(CHANNEL_SETTINGS) private readonly settings: ChannelSettings,
    @Inject(CLOCK) private readonly clock: ClockPort,
    @Inject(HandOffUseCase) private readonly handOff: HandOffUseCase,
    @Inject(SendOutboundUseCase) private readonly send: SendOutboundUseCase,
    @Inject(CHAT_ORDERS) private readonly orders: ChatOrdersPort
  ) {}

  async execute(): Promise<boolean> {
    const claimed = await this.messages.claimNextInbound(
      this.clock.now(),
      this.settings.leaseSeconds
    );
    if (!claimed) return false;
    const verdict = await this.handle(claimed);
    await this.messages.finishInbound(claimed.id, claimed.attempts, verdict);
    return true;
  }

  private async handle(message: ConversationMessage): Promise<Verdict> {
    const conversationId = message.conversationId;
    if (message.attempts > MAX_CLAIMS) return this.derive(message, 'PROCESSING_FAILED');
    if (message.attempts > 1 && (await this.alreadyReplied(message))) return 'DONE';
    if (message.attachmentId) return this.deriveAttachment(message);
    const conversation = await this.conversations.findById(conversationId);
    if (!conversation?.agentMaySpeak()) return 'SKIPPED';
    if (!(await this.conversations.agentSwitch()).enabled) return this.derive(message, 'AGENT_OFF');
    return this.answer(message);
  }

  // Un adjunto pasa el chat a una persona y alarga una vez los pedidos apartados de la clienta (D3).
  private async deriveAttachment(message: ConversationMessage): Promise<Verdict> {
    const verdict = await this.derive(message, 'ATTACHMENT');
    const conversation = await this.conversations.findById(message.conversationId);
    if (!conversation) return verdict;
    const phone = conversation.contactPhone;
    await callChatOrders(this.logger, 'recibir un adjunto', () =>
      this.orders.extendForAttachment(phone)
    );
    return verdict;
  }

  private async derive(message: ConversationMessage, reason: string): Promise<Verdict> {
    await this.handOff.execute({
      conversationId: message.conversationId,
      reason,
      replyTo: message.id,
    });
    return 'DONE';
  }

  // Un reproceso: si ya hay una respuesta guardada a este mensaje la envía si sigue pendiente y no
  // vuelve a llamar a quien responde.
  private async alreadyReplied(message: ConversationMessage): Promise<boolean> {
    let found = false;
    for (const author of ['AGENT', 'SYSTEM'] as const) {
      const reply = await this.messages.replyTo(message.id, author);
      if (!reply) continue;
      found = true;
      if (reply.status === 'PENDING') await this.send.execute({ messageId: reply.id });
    }
    return found;
  }

  private async answer(message: ConversationMessage): Promise<Verdict> {
    const decision = await this.decide(message);
    if (decision.kind === 'HANDOFF') return this.derive(message, decision.reason);
    const reply = await this.messages.saveReply(
      {
        conversationId: message.conversationId,
        replyTo: message.id,
        author: 'AGENT',
        body: decision.body,
        status: decision.kind === 'DRAFT' ? 'DRAFT' : 'PENDING',
      },
      this.clock.now()
    );
    if (decision.kind === 'REPLY') await this.send.execute({ messageId: reply.id });
    return 'DONE';
  }

  // Un error de quien responde, o un texto que no sirve, pasa el chat a una persona.
  private async decide(message: ConversationMessage): Promise<ResponderDecision> {
    try {
      const decision = await this.responder.respond({
        conversationId: message.conversationId,
        inboundMessageId: message.id,
      });
      if (decision.kind === 'HANDOFF') return decision;
      return { kind: decision.kind, body: MessageBody.of(decision.body).value };
    } catch (error) {
      const kind = error instanceof Error ? error.name : 'desconocido';
      this.logger.warn(`Quien responde falló con el mensaje ${message.id} (${kind})`);
      return { kind: 'HANDOFF', reason: 'RESPONDER' };
    }
  }
}
