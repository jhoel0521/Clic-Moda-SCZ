import { CurrentUser } from '@nestjs/authentication';
import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { Roles } from '../../../identity/infrastructure/http/roles.decorator.js';
import type {
  CaseAlertsResult,
  CaseResult,
  CasesResult,
  DraftsResult,
  MessageResult,
} from '../../application/dtos/conversation.dtos.js';
import {
  ApproveDraftUseCase,
  ListDraftsUseCase,
  RejectDraftUseCase,
} from '../../application/use-cases/draft-review.use-cases.js';
import {
  ListCaseAlertsUseCase,
  ListCasesUseCase,
} from '../../application/use-cases/list-cases.use-case.js';
import { TakeCaseUseCase } from '../../application/use-cases/take-case.use-case.js';
import {
  type ApproveDraftDto,
  approveDraftSchema,
  type CasesQueryDto,
  casesQuerySchema,
  idSchema,
  type RejectDraftDto,
  rejectDraftSchema,
} from './conversations.dto.js';

// Quien del equipo hace la llamada: solo se lee su id.
interface StaffActor {
  readonly id: { readonly value: string };
}

// El tablero de casos, tomar un caso y la cola de borradores del agente: Gerente y Atención. Despacho no
// entra a ninguna.
@Roles('GERENTE', 'ATENCION')
@Controller()
export class CasesController {
  constructor(
    private readonly cases: ListCasesUseCase,
    private readonly alerts: ListCaseAlertsUseCase,
    private readonly takeCase: TakeCaseUseCase,
    private readonly drafts: ListDraftsUseCase,
    private readonly approve: ApproveDraftUseCase,
    private readonly reject: RejectDraftUseCase
  ) {}

  @Get('cases')
  board(@Query({ schema: casesQuerySchema }) query: CasesQueryDto): Promise<CasesResult> {
    return this.cases.execute({ column: query.column });
  }

  @Get('cases/alerts')
  unclaimed(): Promise<CaseAlertsResult> {
    return this.alerts.execute();
  }

  @Get('cases/:id')
  card(@Param('id', { schema: idSchema }) id: string): Promise<CaseResult> {
    return this.cases.one(id);
  }

  @HttpCode(200)
  @Post('cases/:id/take')
  take(
    @Param('id', { schema: idSchema }) id: string,
    @CurrentUser() staff: StaffActor
  ): Promise<CaseResult> {
    return this.takeCase.execute({ conversationId: id, staffId: staff.id.value });
  }

  @Get('drafts')
  pendingDrafts(): Promise<DraftsResult> {
    return this.drafts.execute();
  }

  @HttpCode(200)
  @Post('conversations/:id/drafts/:messageId/approve')
  approveDraft(
    @Param('id', { schema: idSchema }) id: string,
    @Param('messageId', { schema: idSchema }) messageId: string,
    @Body({ schema: approveDraftSchema }) body: ApproveDraftDto,
    @CurrentUser() staff: StaffActor
  ): Promise<MessageResult> {
    const ref = { conversationId: id, messageId, staffId: staff.id.value };
    return this.approve.execute({ ...ref, body: body?.body ?? null });
  }

  @HttpCode(200)
  @Post('conversations/:id/drafts/:messageId/reject')
  rejectDraft(
    @Param('id', { schema: idSchema }) id: string,
    @Param('messageId', { schema: idSchema }) messageId: string,
    @Body({ schema: rejectDraftSchema }) body: RejectDraftDto,
    @CurrentUser() staff: StaffActor
  ): Promise<MessageResult> {
    const ref = { conversationId: id, messageId, staffId: staff.id.value };
    return this.reject.execute({ ...ref, reason: body.reason ?? '', note: body.note ?? null });
  }
}
