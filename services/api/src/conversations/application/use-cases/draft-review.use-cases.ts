import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  CONVERSATION_MESSAGES,
  type ConversationMessagesRepository,
  type DraftReviewResult,
} from '../../domain/conversation-messages.repository.port.js';
import {
  CONVERSATIONS_REPOSITORY,
  type ConversationsRepository,
} from '../../domain/conversations.repository.port.js';
import { rejectionReason } from '../../domain/draft-review.js';
import {
  ChatWindowClosedError,
  ConversationNotFoundError,
  DraftAlreadyReviewedError,
} from '../../domain/errors/conversation.errors.js';
import { MessageBody } from '../../domain/value-objects/message-body.vo.js';
import type { DraftsResult, MessageResult } from '../dtos/conversation.dtos.js';
import { toMessageResult } from '../dtos/conversation.mappers.js';
import { SendOutboundUseCase } from './send-outbound.use-case.js';

export interface ReviewDraftRef {
  readonly conversationId: string;
  readonly messageId: string;
  readonly staffId: string;
}

export interface ApproveDraftCommand extends ReviewDraftRef {
  // El texto corregido; sin él (o igual al original) se envía tal cual.
  readonly body?: string | null;
}

export interface RejectDraftCommand extends ReviewDraftRef {
  readonly reason: string;
  readonly note?: string | null;
}

const MAX_DRAFTS = 100;

// Lo que dejó la sentencia de revisión: el mensaje o el error que le toca.
function reviewed(result: DraftReviewResult) {
  if (result.kind === 'NOT_FOUND') throw new ConversationNotFoundError();
  if (result.kind === 'ALREADY_REVIEWED') throw new DraftAlreadyReviewedError();
  return result.message;
}

// Quien revisa un borrador: busca el mensaje en su chat y avisa si no existe o si ya lo revisaron.
abstract class DraftReview {
  constructor(protected readonly messages: ConversationMessagesRepository) {}

  protected async checkDraft(ref: ReviewDraftRef): Promise<void> {
    const message = await this.messages.findById(ref.messageId);
    const isDraft = message?.direction === 'OUT' && message.author === 'AGENT';
    if (!message || message.conversationId !== ref.conversationId || !isDraft) {
      throw new ConversationNotFoundError();
    }
    if (message.status !== 'DRAFT' || message.review) throw new DraftAlreadyReviewedError();
  }
}

// «Aprobar y enviar» o «Corregir»: el borrador pasa a pendiente con quién lo revisó y sale por el envío
// de siempre, aunque el chat ya no esté en manos del agente. El texto corregido lo escribe una persona y
// no pasa por ningún validador. Con la ventana de 24 horas cerrada no sale y el borrador sigue pendiente.
@Injectable()
export class ApproveDraftUseCase
  extends DraftReview
  implements UseCase<ApproveDraftCommand, MessageResult>
{
  constructor(
    @Inject(CONVERSATION_MESSAGES) messages: ConversationMessagesRepository,
    @Inject(CONVERSATIONS_REPOSITORY) private readonly conversations: ConversationsRepository,
    @Inject(CLOCK) private readonly clock: ClockPort,
    @Inject(SendOutboundUseCase) private readonly send: SendOutboundUseCase
  ) {
    super(messages);
  }

  async execute(command: ApproveDraftCommand): Promise<MessageResult> {
    const body = command.body == null ? null : MessageBody.of(command.body).value;
    await this.checkDraft(command);
    const conversation = await this.conversations.findById(command.conversationId);
    if (!conversation) throw new ConversationNotFoundError();
    const now = this.clock.now();
    if (!conversation.windowOpen(now)) throw new ChatWindowClosedError();
    const { conversationId, messageId, staffId: by } = command;
    const result = await this.messages.approveDraft({ conversationId, messageId, by, body, now });
    const saved = reviewed(result);
    await this.send.execute({ messageId: saved.id });
    const current = (await this.messages.findById(saved.id)) ?? saved;
    return toMessageResult({ message: current, attachment: null });
  }
}

// «Rechazar»: el borrador queda descartado con su motivo y no se envía.
@Injectable()
export class RejectDraftUseCase
  extends DraftReview
  implements UseCase<RejectDraftCommand, MessageResult>
{
  constructor(
    @Inject(CONVERSATION_MESSAGES) messages: ConversationMessagesRepository,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {
    super(messages);
  }

  async execute(command: RejectDraftCommand): Promise<MessageResult> {
    const reason = rejectionReason(command.reason, command.note);
    await this.checkDraft(command);
    const { conversationId, messageId, staffId: by } = command;
    const now = this.clock.now();
    const result = await this.messages.rejectDraft({ conversationId, messageId, by, reason, now });
    return toMessageResult({ message: reviewed(result), attachment: null });
  }
}

// Los borradores pendientes de todos los chats, el más viejo primero.
@Injectable()
export class ListDraftsUseCase implements UseCase<void, DraftsResult> {
  constructor(
    @Inject(CONVERSATION_MESSAGES) private readonly messages: ConversationMessagesRepository
  ) {}

  async execute(): Promise<DraftsResult> {
    const drafts = await this.messages.listDrafts(MAX_DRAFTS);
    const items = drafts.map(({ message, contactName, contactPhone }) => ({
      ...{ id: message.id, conversationId: message.conversationId },
      ...{ contactName, contactPhone, body: message.body, createdAt: message.createdAt },
    }));
    return { items };
  }
}
