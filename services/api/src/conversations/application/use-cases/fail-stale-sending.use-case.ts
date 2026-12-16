import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  CONVERSATION_MESSAGES,
  type ConversationMessagesRepository,
} from '../../domain/conversation-messages.repository.port.js';
import { CHANNEL_SETTINGS, type ChannelSettings } from '../ports/channel-settings.js';

// Un «enviando» con más de CONVERSATION_LEASE_SECONDS pasa a «no se sabe si salió» y su conversación a
// una persona con SEND_UNKNOWN. Nunca vuelve a «pendiente»: así no hay un segundo envío. Devuelve
// cuántos mensajes pasaron.
@Injectable()
export class FailStaleSendingUseCase implements UseCase<void, number> {
  constructor(
    @Inject(CONVERSATION_MESSAGES) private readonly messages: ConversationMessagesRepository,
    @Inject(CLOCK) private readonly clock: ClockPort,
    @Inject(CHANNEL_SETTINGS) private readonly settings: ChannelSettings
  ) {}

  async execute(): Promise<number> {
    const now = this.clock.now();
    const conversationIds = await this.messages.failStaleSending(now, this.settings.leaseSeconds);
    for (const id of conversationIds) await this.messages.handOff(id, 'SEND_UNKNOWN', null, now);
    return conversationIds.length;
  }
}
