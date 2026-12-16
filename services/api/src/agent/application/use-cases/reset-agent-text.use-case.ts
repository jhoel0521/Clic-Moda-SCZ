import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import { parseBusinessTextKey } from '../../domain/agent-text.errors.js';
import {
  AGENT_TEXTS,
  type AgentText,
  type AgentTextsRepository,
} from '../../domain/agent-texts.repository.port.js';

// Borra el texto guardado de una clave: vuelve el genérico del código (D6).
@Injectable()
export class ResetAgentTextUseCase implements UseCase<{ key: string }, AgentText> {
  constructor(@Inject(AGENT_TEXTS) private readonly texts: AgentTextsRepository) {}

  async execute({ key }: { key: string }): Promise<AgentText> {
    return this.texts.remove(parseBusinessTextKey(key));
  }
}
