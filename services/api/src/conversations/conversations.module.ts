import { type DynamicModule, Module, type Type } from '@nestjs/common';
import type { ModuleMetadata } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { OrdersModule } from '../orders/orders.module.js';
import { ClockModule } from '../shared/infrastructure/clock/clock.module.js';
import type { Env } from '../shared/infrastructure/config/env.schema.js';
import { CHANNEL_SETTINGS, type ChannelSettings } from './application/ports/channel-settings.js';
import { CHANNEL, type ChannelPort } from './application/ports/channel.port.js';
import { CHAT_ORDERS } from './application/ports/chat-orders.port.js';
import {
  CONVERSATION_RESPONDER,
  type ConversationResponderPort,
} from './application/ports/conversation-responder.port.js';
import { CloseConversationUseCase } from './application/use-cases/close-conversation.use-case.js';
import {
  ApproveDraftUseCase,
  ListDraftsUseCase,
  RejectDraftUseCase,
} from './application/use-cases/draft-review.use-cases.js';
import { FailStaleSendingUseCase } from './application/use-cases/fail-stale-sending.use-case.js';
import { HandOffUseCase } from './application/use-cases/hand-off.use-case.js';
import {
  ListCaseAlertsUseCase,
  ListCasesUseCase,
} from './application/use-cases/list-cases.use-case.js';
import { ProcessInboundUseCase } from './application/use-cases/process-inbound.use-case.js';
import {
  GetAgentSwitchUseCase,
  GetAttachmentUseCase,
  GetChannelInfoUseCase,
  ListConversationsUseCase,
  ListMessagesUseCase,
} from './application/use-cases/read-conversations.use-cases.js';
import { ReceiveInboundUseCase } from './application/use-cases/receive-inbound.use-case.js';
import { ReturnToAgentUseCase } from './application/use-cases/return-to-agent.use-case.js';
import { SendOutboundUseCase } from './application/use-cases/send-outbound.use-case.js';
import { SendStaffMessageUseCase } from './application/use-cases/send-staff-message.use-case.js';
import { SetAgentSwitchUseCase } from './application/use-cases/set-agent-switch.use-case.js';
import { TakeCaseUseCase } from './application/use-cases/take-case.use-case.js';
import { CASE_BOARD_READER } from './domain/case-board.reader.port.js';
import { CONVERSATION_MESSAGES } from './domain/conversation-messages.repository.port.js';
import { CONVERSATIONS_REPOSITORY } from './domain/conversations.repository.port.js';
import { CasesController } from './infrastructure/http/cases.controller.js';
import { ConversationsController } from './infrastructure/http/conversations.controller.js';
import { SimulatorController } from './infrastructure/http/simulator.controller.js';
import { ChatOrdersAdapter } from './infrastructure/orders/chat-orders.adapter.js';
import { SqlCaseBoardReader } from './infrastructure/persistence/sql-case-board.reader.js';
import { TypeOrmConversationMessages } from './infrastructure/persistence/typeorm-conversation-messages.js';
import { TypeOrmConversationsRepository } from './infrastructure/persistence/typeorm-conversations.repository.js';
import { ConversationWorker } from './infrastructure/queue/conversation-worker.js';
import { AlwaysHandOffResponder } from './infrastructure/responder/always-hand-off.responder.js';
import { SimulatorChannel } from './infrastructure/simulator/simulator-channel.js';

const USE_CASES = [
  ReceiveInboundUseCase,
  SendOutboundUseCase,
  FailStaleSendingUseCase,
  HandOffUseCase,
  ProcessInboundUseCase,
  SendStaffMessageUseCase,
  ReturnToAgentUseCase,
  CloseConversationUseCase,
  SetAgentSwitchUseCase,
  ListConversationsUseCase,
  ListMessagesUseCase,
  GetAttachmentUseCase,
  GetAgentSwitchUseCase,
  GetChannelInfoUseCase,
  TakeCaseUseCase,
  ApproveDraftUseCase,
  RejectDraftUseCase,
  ListDraftsUseCase,
  ListCasesUseCase,
  ListCaseAlertsUseCase,
];

function channelFor(config: ConfigService<Env, true>, dataSource: DataSource): ChannelPort {
  const adapter = config.get('CHANNEL_ADAPTER', { infer: true });
  // Hoy solo existe el simulador; el adaptador real suma su valor y su rama aquí.
  if (adapter === 'simulator') return new SimulatorChannel(dataSource);
  throw new Error('CHANNEL_ADAPTER desconocido');
}

// Raíz de composición del canal de chat (contexto `conversations`). Exporta lo que necesita el agente
// de ventas (`sales-agent`) y el adaptador real (`ReceiveInboundUseCase`).
@Module({
  imports: [ClockModule, OrdersModule],
  controllers: [ConversationsController, CasesController, SimulatorController],
  providers: [
    { provide: CONVERSATIONS_REPOSITORY, useClass: TypeOrmConversationsRepository },
    { provide: CONVERSATION_MESSAGES, useClass: TypeOrmConversationMessages },
    { provide: CHANNEL, inject: [ConfigService, DataSource], useFactory: channelFor },
    { provide: CHAT_ORDERS, useClass: ChatOrdersAdapter },
    { provide: CASE_BOARD_READER, useClass: SqlCaseBoardReader },
    {
      provide: CHANNEL_SETTINGS,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): ChannelSettings => ({
        leaseSeconds: config.get('CONVERSATION_LEASE_SECONDS', { infer: true }),
        attachmentMaxBytes: config.get('CHANNEL_ATTACHMENT_MAX_BYTES', { infer: true }),
        adapter: config.get('CHANNEL_ADAPTER', { infer: true }),
      }),
    },
    ...USE_CASES,
    ConversationWorker,
  ],
  exports: [
    ReceiveInboundUseCase,
    CONVERSATIONS_REPOSITORY,
    CONVERSATION_MESSAGES,
    CHANNEL_SETTINGS,
    ProcessInboundUseCase,
  ],
})
export class ConversationsModule {
  // El que responde se elige al armar la aplicación: sin `responder`, todo mensaje pasa a una persona; con
  // uno (el agente de ventas), `imports` trae el módulo que lo exporta.
  static forRoot(
    options: {
      readonly imports?: ModuleMetadata['imports'];
      readonly responder?: Type<ConversationResponderPort>;
    } = {}
  ): DynamicModule {
    const responder = options.responder
      ? { provide: CONVERSATION_RESPONDER, useExisting: options.responder }
      : { provide: CONVERSATION_RESPONDER, useClass: AlwaysHandOffResponder };
    return { module: ConversationsModule, imports: options.imports ?? [], providers: [responder] };
  }
}
