import { Inject, Injectable, Logger } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  CONVERSATIONS_REPOSITORY,
  type ConversationsRepository,
} from '../../domain/conversations.repository.port.js';
import { ConversationNotFoundError } from '../../domain/errors/conversation.errors.js';
import type { ConversationResult } from '../dtos/conversation.dtos.js';
import { toConversationResult } from '../dtos/conversation.mappers.js';
import { CHAT_ORDERS, type ChatOrdersPort } from '../ports/chat-orders.port.js';
import { callChatOrders } from './chat-orders-call.js';

// Cierra el chat y suelta el plazo alargado de sus pedidos (D3). Si la clienta vuelve a escribir, el chat
// se reabre para el agente.
@Injectable()
export class CloseConversationUseCase implements UseCase<
  { conversationId: string },
  ConversationResult
> {
  private readonly logger = new Logger(CloseConversationUseCase.name);

  constructor(
    @Inject(CONVERSATIONS_REPOSITORY) private readonly conversations: ConversationsRepository,
    @Inject(CLOCK) private readonly clock: ClockPort,
    @Inject(CHAT_ORDERS) private readonly orders: ChatOrdersPort
  ) {}

  async execute({ conversationId }: { conversationId: string }): Promise<ConversationResult> {
    const now = this.clock.now();
    const result = await this.conversations.modify(conversationId, (c) => c.close(now), now);
    if (!result) throw new ConversationNotFoundError();
    const phone = result.conversation.contactPhone;
    if (result.changed)
      await callChatOrders(this.logger, 'cerrar el caso', () => this.orders.release(phone));
    return toConversationResult(result.conversation);
  }
}
