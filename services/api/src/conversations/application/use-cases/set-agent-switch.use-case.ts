import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  CONVERSATIONS_REPOSITORY,
  type ConversationsRepository,
} from '../../domain/conversations.repository.port.js';
import type { SetAgentSwitchResult } from '../dtos/conversation.dtos.js';

export interface SetAgentSwitchCommand {
  readonly enabled: boolean;
  // Quién lo cambió (el id del usuario del panel).
  readonly by: string | null;
}

// Enciende o apaga el agente. Al apagar, los chats que esperan una respuesta pasan a una persona con
// `AGENT_OFF`, sin mensajes masivos; encender no cambia ningún chat.
@Injectable()
export class SetAgentSwitchUseCase implements UseCase<SetAgentSwitchCommand, SetAgentSwitchResult> {
  constructor(
    @Inject(CONVERSATIONS_REPOSITORY) private readonly conversations: ConversationsRepository,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(command: SetAgentSwitchCommand): Promise<SetAgentSwitchResult> {
    const change = await this.conversations.setAgentSwitch(
      command.enabled,
      command.by,
      this.clock.now()
    );
    return { ...change.agentSwitch, handedOff: change.handedOff };
  }
}
