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
import {
  ChatWindowClosedError,
  ConversationNotFoundError,
} from '../../domain/errors/conversation.errors.js';
import { MessageBody } from '../../domain/value-objects/message-body.vo.js';
import type { MessageResult, SendStaffMessageCommand } from '../dtos/conversation.dtos.js';
import { toMessageResult } from '../dtos/conversation.mappers.js';
import { CHAT_ORDERS, type ChatOrdersPort } from '../ports/chat-orders.port.js';
import { callChatOrders } from './chat-orders-call.js';
import { SendOutboundUseCase } from './send-outbound.use-case.js';

// Una persona escribe en un chat: el mensaje y la pausa del agente se guardan juntos y después sale. Con
// la ventana de 24 horas cerrada no se guarda nada. Si nadie tenía el caso, quien escribe lo toma y las
// reservas de sus pedidos se alargan como al tomarlo (D4); si lo tenía otra persona, el dueño no cambia.
// Devuelve el mensaje tal como quedó tras enviar.
@Injectable()
export class SendStaffMessageUseCase implements UseCase<SendStaffMessageCommand, MessageResult> {
  private readonly logger = new Logger(SendStaffMessageUseCase.name);

  constructor(
    @Inject(CONVERSATION_MESSAGES) private readonly messages: ConversationMessagesRepository,
    @Inject(CONVERSATIONS_REPOSITORY) private readonly conversations: ConversationsRepository,
    @Inject(CLOCK) private readonly clock: ClockPort,
    @Inject(SendOutboundUseCase) private readonly send: SendOutboundUseCase,
    @Inject(CHAT_ORDERS) private readonly orders: ChatOrdersPort
  ) {}

  async execute(command: SendStaffMessageCommand): Promise<MessageResult> {
    const body = MessageBody.of(command.body).value;
    const conversation = await this.conversations.findById(command.conversationId);
    if (!conversation) throw new ConversationNotFoundError();
    const now = this.clock.now();
    if (!conversation.windowOpen(now)) throw new ChatWindowClosedError();
    const saved = await this.messages.saveStaffMessage(conversation.id, command.staffId, body, now);
    if (!saved) throw new ConversationNotFoundError();
    if (conversation.takenBy === null) {
      const phone = conversation.contactPhone;
      await callChatOrders(this.logger, 'responder en el caso', () => this.orders.hold(phone));
    }
    await this.send.execute({ messageId: saved.id });
    const current = (await this.messages.findById(saved.id)) ?? saved;
    return toMessageResult({ message: current, attachment: null });
  }
}
