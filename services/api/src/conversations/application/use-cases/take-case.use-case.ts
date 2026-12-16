import { Inject, Injectable, Logger } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  CONVERSATIONS_REPOSITORY,
  type ConversationsRepository,
} from '../../domain/conversations.repository.port.js';
import { ConversationNotFoundError } from '../../domain/errors/conversation.errors.js';
import type { CaseResult } from '../dtos/conversation.dtos.js';
import { CHAT_ORDERS, type ChatOrdersPort } from '../ports/chat-orders.port.js';
import { callChatOrders } from './chat-orders-call.js';
import { ListCasesUseCase } from './list-cases.use-case.js';

export interface TakeCaseCommand {
  readonly conversationId: string;
  readonly staffId: string;
}

// «Tomar»: el caso queda en `PERSON` a nombre de quien lo toma, aunque lo tuviera otra persona (el equipo
// es de 3), y las reservas de sus pedidos apartados se alargan (D3). Un chat cerrado es un conflicto. Un
// fallo al alargar se registra y no deshace la toma.
@Injectable()
export class TakeCaseUseCase implements UseCase<TakeCaseCommand, CaseResult> {
  private readonly logger = new Logger(TakeCaseUseCase.name);

  constructor(
    @Inject(CONVERSATIONS_REPOSITORY) private readonly conversations: ConversationsRepository,
    @Inject(CHAT_ORDERS) private readonly orders: ChatOrdersPort,
    @Inject(ListCasesUseCase) private readonly cases: ListCasesUseCase,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute({ conversationId, staffId }: TakeCaseCommand): Promise<CaseResult> {
    const now = this.clock.now();
    const taken = await this.conversations.modify(conversationId, (c) => c.take(staffId, now), now);
    if (!taken) throw new ConversationNotFoundError();
    const phone = taken.conversation.contactPhone;
    await callChatOrders(this.logger, 'tomar el caso', () => this.orders.hold(phone));
    return this.cases.one(conversationId);
  }
}
