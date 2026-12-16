import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import { parseBusinessTextBody, parseBusinessTextKey } from '../../domain/agent-text.errors.js';
import {
  AGENT_TEXTS,
  type AgentText,
  type AgentTextsRepository,
} from '../../domain/agent-texts.repository.port.js';

export interface SaveAgentTextCommand {
  readonly key: string;
  readonly body: string;
  // Quién lo guarda (el id de la persona).
  readonly by: string | null;
}

// Guarda el texto de una clave (D6). Las corridas siguientes lo usan: no hay caché.
@Injectable()
export class SaveAgentTextUseCase implements UseCase<SaveAgentTextCommand, AgentText> {
  constructor(
    @Inject(AGENT_TEXTS) private readonly texts: AgentTextsRepository,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(command: SaveAgentTextCommand): Promise<AgentText> {
    const key = parseBusinessTextKey(command.key);
    const body = parseBusinessTextBody(command.body);
    return this.texts.save(key, body, command.by, this.clock.now());
  }
}
