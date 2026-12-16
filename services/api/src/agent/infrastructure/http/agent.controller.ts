import { CurrentUser } from '@nestjs/authentication';
import { Body, Controller, Delete, Get, HttpCode, Param, Put } from '@nestjs/common';
import { Roles } from '../../../identity/infrastructure/http/roles.decorator.js';
import {
  GetAgentStatusUseCase,
  type AgentStatusResult,
} from '../../application/use-cases/get-agent-status.use-case.js';
import { ListAgentTextsUseCase } from '../../application/use-cases/list-agent-texts.use-case.js';
import { ResetAgentTextUseCase } from '../../application/use-cases/reset-agent-text.use-case.js';
import { SaveAgentTextUseCase } from '../../application/use-cases/save-agent-text.use-case.js';
import type { AgentText } from '../../domain/agent-texts.repository.port.js';
import type { BusinessTextKey } from '../../domain/agent-values.js';
import { type SaveTextDto, saveTextSchema } from './agent.dto.js';

// Quien del equipo hace la llamada: solo se lee su id.
interface StaffActor {
  readonly id: { readonly value: string };
}

const toBody = ({ key, body, isDefault, updatedAt }: AgentText): AgentTextBody => ({
  ...{ key, body, isDefault },
  updatedAt: updatedAt?.toISOString() ?? null,
});

export interface AgentTextBody {
  readonly key: BusinessTextKey;
  readonly body: string;
  readonly isDefault: boolean;
  readonly updatedAt: string | null;
}

// El estado del agente y los textos del negocio para el panel: Gerente y Atención. Despacho no entra.
@Roles('GERENTE', 'ATENCION')
@Controller('agent')
export class AgentController {
  constructor(
    private readonly status: GetAgentStatusUseCase,
    private readonly texts: ListAgentTextsUseCase,
    private readonly saveText: SaveAgentTextUseCase,
    private readonly resetText: ResetAgentTextUseCase
  ) {}

  @Get('status')
  getStatus(): Promise<AgentStatusResult> {
    return this.status.execute();
  }

  @Get('texts')
  async listTexts(): Promise<{ items: AgentTextBody[] }> {
    const texts = await this.texts.execute();
    return { items: texts.map(toBody) };
  }

  // Guardar y volver al genérico son del Gerente (D6).
  @Roles('GERENTE')
  @HttpCode(200)
  @Put('texts/:key')
  async save(
    @Param('key') key: string,
    @Body({ schema: saveTextSchema }) dto: SaveTextDto,
    @CurrentUser() staff: StaffActor
  ): Promise<AgentTextBody> {
    return toBody(await this.saveText.execute({ key, body: dto.body, by: staff.id.value }));
  }

  @Roles('GERENTE')
  @HttpCode(200)
  @Delete('texts/:key')
  async reset(@Param('key') key: string): Promise<AgentTextBody> {
    return toBody(await this.resetText.execute({ key }));
  }
}
