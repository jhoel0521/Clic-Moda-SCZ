import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  CONVERSATION_MESSAGES,
  type ConversationMessagesRepository,
} from '../../domain/conversation-messages.repository.port.js';
import { ConversationNotFoundError } from '../../domain/errors/conversation.errors.js';
import type { HandoffReason } from '../../domain/value-objects/conversation-values.js';
import type { SendOutcome } from '../dtos/conversation.dtos.js';
import { SendOutboundUseCase } from './send-outbound.use-case.js';

export interface HandOffCommand {
  readonly conversationId: string;
  readonly reason: HandoffReason;
  // El mensaje de la clienta al que se responde con el texto fijo; sin él no se envía nada.
  readonly replyTo: string | null;
}

// Pasa el chat a una persona y, solo si acaba de pasar, envía el texto fijo. Devuelve el resultado del
// envío de ese texto o nulo si no tocaba enviarlo.
@Injectable()
export class HandOffUseCase implements UseCase<HandOffCommand, SendOutcome | null> {
  constructor(
    @Inject(CONVERSATION_MESSAGES) private readonly messages: ConversationMessagesRepository,
    @Inject(CLOCK) private readonly clock: ClockPort,
    @Inject(SendOutboundUseCase) private readonly send: SendOutboundUseCase
  ) {}

  async execute(command: HandOffCommand): Promise<SendOutcome | null> {
    const { conversationId, reason, replyTo } = command;
    const result = await this.messages.handOff(conversationId, reason, replyTo, this.clock.now());
    if (!result) throw new ConversationNotFoundError();
    if (!result.reply) return null;
    return this.send.execute({ messageId: result.reply.id });
  }
}
