import { CurrentUser } from '@nestjs/authentication';
import { Body, Controller, Get, HttpCode, Param, Post, Put, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Roles } from '../../../identity/infrastructure/http/roles.decorator.js';
import type {
  AgentSwitchResult,
  ChannelInfoResult,
  ConversationResult,
  ConversationsPageResult,
  MessageResult,
  MessagesResult,
  SetAgentSwitchResult,
} from '../../application/dtos/conversation.dtos.js';
import { CloseConversationUseCase } from '../../application/use-cases/close-conversation.use-case.js';
import {
  GetAgentSwitchUseCase,
  GetAttachmentUseCase,
  GetChannelInfoUseCase,
  ListConversationsUseCase,
  ListMessagesUseCase,
} from '../../application/use-cases/read-conversations.use-cases.js';
import { ReturnToAgentUseCase } from '../../application/use-cases/return-to-agent.use-case.js';
import { SendStaffMessageUseCase } from '../../application/use-cases/send-staff-message.use-case.js';
import { SetAgentSwitchUseCase } from '../../application/use-cases/set-agent-switch.use-case.js';
import {
  type AgentSwitchDto,
  agentSwitchSchema,
  ATTACHMENT_HEADERS,
  idSchema,
  type ListQueryDto,
  listQuerySchema,
  type MessagesQueryDto,
  messagesQuerySchema,
  type StaffMessageDto,
  staffMessageSchema,
} from './conversations.dto.js';

// Quien del equipo hace la llamada: solo se lee su id.
interface StaffActor {
  readonly id: { readonly value: string };
}

// Las conversaciones y el interruptor del agente: Gerente y Atención. Despacho no entra a ninguna.
@Roles('GERENTE', 'ATENCION')
@Controller()
export class ConversationsController {
  constructor(
    private readonly list: ListConversationsUseCase,
    private readonly messages: ListMessagesUseCase,
    private readonly attachment: GetAttachmentUseCase,
    private readonly staffMessage: SendStaffMessageUseCase,
    private readonly returnToAgent: ReturnToAgentUseCase,
    private readonly close: CloseConversationUseCase,
    private readonly getSwitch: GetAgentSwitchUseCase,
    private readonly setSwitch: SetAgentSwitchUseCase,
    private readonly info: GetChannelInfoUseCase
  ) {}

  @Get('conversations')
  conversations(
    @Query({ schema: listQuerySchema }) query: ListQueryDto
  ): Promise<ConversationsPageResult> {
    return this.list.execute({ page: query.page ?? 1, state: query.state, phone: query.phone });
  }

  @Get('conversations/:id/messages')
  messagesOf(
    @Param('id', { schema: idSchema }) id: string,
    @Query({ schema: messagesQuerySchema }) query: MessagesQueryDto
  ): Promise<MessagesResult> {
    return this.messages.execute({ conversationId: id, after: query.after ?? 0 });
  }

  @Get('conversations/:id/attachments/:attachmentId')
  async download(
    @Param('id', { schema: idSchema }) id: string,
    @Param('attachmentId', { schema: idSchema }) attachmentId: string,
    @Res() res: Response
  ): Promise<void> {
    const found = await this.attachment.execute({ conversationId: id, attachmentId });
    res.set(ATTACHMENT_HEADERS).type(found.contentType).send(Buffer.from(found.bytes));
  }

  @Post('conversations/:id/staff-messages')
  write(
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: staffMessageSchema }) body: StaffMessageDto,
    @CurrentUser() staff: StaffActor
  ): Promise<MessageResult> {
    return this.staffMessage.execute({
      conversationId: id,
      staffId: staff.id.value,
      body: body.body,
    });
  }

  @HttpCode(200)
  @Post('conversations/:id/return')
  giveBack(@Param('id', { schema: idSchema }) id: string): Promise<ConversationResult> {
    return this.returnToAgent.execute({ conversationId: id });
  }

  @HttpCode(200)
  @Post('conversations/:id/close')
  shut(@Param('id', { schema: idSchema }) id: string): Promise<ConversationResult> {
    return this.close.execute({ conversationId: id });
  }

  @Get('channel/agent-switch')
  agentSwitch(): Promise<AgentSwitchResult> {
    return this.getSwitch.execute();
  }

  @Put('channel/agent-switch')
  switchAgent(
    @Body({ schema: agentSwitchSchema }) body: AgentSwitchDto,
    @CurrentUser() staff: StaffActor
  ): Promise<SetAgentSwitchResult> {
    return this.setSwitch.execute({ enabled: body.enabled, by: staff.id.value });
  }

  @Get('channel/info')
  channelInfo(): Promise<ChannelInfoResult> {
    return this.info.execute();
  }
}
