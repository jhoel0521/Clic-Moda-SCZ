import { Inject, Injectable } from '@nestjs/common';
import {
  AGENT_TEXTS,
  type AgentText,
  type AgentTextsRepository,
} from '../../domain/agent-texts.repository.port.js';

// Los seis textos del negocio, siempre, en el orden de las claves (D8): lo que no se guardó sale genérico.
@Injectable()
export class ListAgentTextsUseCase {
  constructor(@Inject(AGENT_TEXTS) private readonly texts: AgentTextsRepository) {}

  execute(): Promise<AgentText[]> {
    return this.texts.all();
  }
}
