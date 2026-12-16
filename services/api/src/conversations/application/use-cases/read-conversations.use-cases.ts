import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  CONVERSATION_MESSAGES,
  type ConversationMessagesRepository,
} from '../../domain/conversation-messages.repository.port.js';
import {
  CONVERSATIONS_REPOSITORY,
  type ConversationsQuery,
  type ConversationsRepository,
} from '../../domain/conversations.repository.port.js';
import { ConversationNotFoundError } from '../../domain/errors/conversation.errors.js';
import type {
  AgentSwitchResult,
  AttachmentResult,
  ChannelInfoResult,
  ConversationsPageResult,
  MessagesResult,
} from '../dtos/conversation.dtos.js';
import { toListItemResult, toMessageResult } from '../dtos/conversation.mappers.js';
import { CHANNEL_SETTINGS, type ChannelSettings } from '../ports/channel-settings.js';

export const MESSAGES_PAGE_SIZE = 100;

// Una página de 20 conversaciones por actividad reciente, con su último mensaje.
@Injectable()
export class ListConversationsUseCase implements UseCase<
  ConversationsQuery,
  ConversationsPageResult
> {
  constructor(
    @Inject(CONVERSATIONS_REPOSITORY) private readonly conversations: ConversationsRepository
  ) {}

  async execute(query: ConversationsQuery): Promise<ConversationsPageResult> {
    const page = await this.conversations.list(query);
    return { ...page, items: page.items.map(toListItemResult) };
  }
}

export interface ListMessagesQuery {
  readonly conversationId: string;
  // Solo los mensajes con `seq` mayor que este (0 trae desde el principio).
  readonly after: number;
}

// Hasta 100 mensajes de una conversación, en orden de llegada.
@Injectable()
export class ListMessagesUseCase implements UseCase<ListMessagesQuery, MessagesResult> {
  constructor(
    @Inject(CONVERSATIONS_REPOSITORY) private readonly conversations: ConversationsRepository,
    @Inject(CONVERSATION_MESSAGES) private readonly messages: ConversationMessagesRepository
  ) {}

  async execute(query: ListMessagesQuery): Promise<MessagesResult> {
    if (!(await this.conversations.findById(query.conversationId))) {
      throw new ConversationNotFoundError();
    }
    const views = await this.messages.messages(
      query.conversationId,
      query.after,
      MESSAGES_PAGE_SIZE
    );
    return { messages: views.map(toMessageResult) };
  }
}

// El adjunto de una conversación. Con el id de otra conversación es como si no existiera.
@Injectable()
export class GetAttachmentUseCase implements UseCase<
  { conversationId: string; attachmentId: string },
  AttachmentResult
> {
  constructor(
    @Inject(CONVERSATION_MESSAGES) private readonly messages: ConversationMessagesRepository
  ) {}

  async execute(query: {
    conversationId: string;
    attachmentId: string;
  }): Promise<AttachmentResult> {
    const found = await this.messages.attachment(query.conversationId, query.attachmentId);
    if (!found) throw new ConversationNotFoundError();
    return { contentType: found.contentType, bytes: found.bytes };
  }
}

@Injectable()
export class GetAgentSwitchUseCase implements UseCase<void, AgentSwitchResult> {
  constructor(
    @Inject(CONVERSATIONS_REPOSITORY) private readonly conversations: ConversationsRepository
  ) {}

  execute(): Promise<AgentSwitchResult> {
    return this.conversations.agentSwitch();
  }
}

@Injectable()
export class GetChannelInfoUseCase implements UseCase<void, ChannelInfoResult> {
  constructor(@Inject(CHANNEL_SETTINGS) private readonly settings: ChannelSettings) {}

  async execute(): Promise<ChannelInfoResult> {
    return { adapter: this.settings.adapter };
  }
}
