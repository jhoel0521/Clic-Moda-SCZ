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
import { FAILURES } from '../../domain/value-objects/conversation-values.js';
import type { SendOutcome } from '../dtos/conversation.dtos.js';
import { CHANNEL, ChannelRejectedError, type ChannelPort } from '../ports/channel.port.js';

// Envía un mensaje saliente ya guardado como mucho una vez (D5): pasa a «enviando», ya confirmado, antes
// de llamar al canal, y un «enviando» que nadie marcó nunca se reenvía (lo pasa a «no se sabe» el barrido).
@Injectable()
export class SendOutboundUseCase implements UseCase<{ messageId: string }, SendOutcome> {
  private readonly logger = new Logger(SendOutboundUseCase.name);

  constructor(
    @Inject(CONVERSATION_MESSAGES) private readonly messages: ConversationMessagesRepository,
    @Inject(CONVERSATIONS_REPOSITORY) private readonly conversations: ConversationsRepository,
    @Inject(CHANNEL) private readonly channel: ChannelPort,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute({ messageId }: { messageId: string }): Promise<SendOutcome> {
    const now = this.clock.now();
    const claimed = await this.messages.claimOutbound(messageId, now);
    if (!claimed) return this.unclaimed(messageId);
    const conversation = await this.conversations.findById(claimed.conversationId);
    if (!conversation?.windowOpen(now)) return this.windowClosed(claimed, now);
    return this.deliver(claimed, conversation.contactPhone);
  }

  // Fuera de la ventana de 24 h nada sale. Si era una respuesta del agente, el chat pasa a una persona
  // (sin respuesta fija, que tampoco saldría); las de SYSTEM y STAFF ya están en manos de personas.
  private async windowClosed(message: ConversationMessage, now: Date): Promise<SendOutcome> {
    await this.messages.markFailed(message.id, FAILURES.WINDOW_CLOSED, now);
    if (message.author === 'AGENT') {
      await this.messages.handOff(message.conversationId, 'SEND_FAILED', null, now);
    }
    return 'FAILED';
  }

  // No se pudo reclamar: una respuesta del agente que seguía pendiente se descarta (el chat se pausó o
  // se apagó el agente mientras se escribía); lo demás ya salió o lo está enviando otro.
  private async unclaimed(messageId: string): Promise<SendOutcome> {
    const message = await this.messages.findById(messageId);
    if (message?.author !== 'AGENT' || message.status !== 'PENDING') return 'SKIPPED';
    await this.messages.markDiscarded(messageId);
    return 'DISCARDED';
  }

  private async deliver(message: ConversationMessage, to: string): Promise<SendOutcome> {
    try {
      const sent = await this.channel.send({ messageId: message.id, to, body: message.body ?? '' });
      const marked = await this.messages.markSent(
        message.id,
        sent.providerMessageId,
        this.clock.now()
      );
      return marked ? 'SENT' : 'SENDING';
    } catch (error) {
      return this.afterFailure(message, error);
    }
  }

  private async afterFailure(message: ConversationMessage, error: unknown): Promise<SendOutcome> {
    if (!(error instanceof ChannelRejectedError)) {
      // Sin teléfono, nombre ni texto: solo el id del mensaje y el tipo de error.
      const kind = error instanceof Error ? error.name : 'desconocido';
      this.logger.warn(`El envío del mensaje ${message.id} quedó sin confirmar (${kind})`);
      return 'SENDING';
    }
    const now = this.clock.now();
    await this.messages.markFailed(message.id, FAILURES.REJECTED, now);
    await this.messages.handOff(message.conversationId, 'SEND_FAILED', null, now);
    return 'FAILED';
  }
}
