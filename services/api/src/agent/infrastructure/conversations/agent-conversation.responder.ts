import { Injectable } from '@nestjs/common';
import type {
  ConversationResponderPort,
  ResponderDecision,
  ResponderInput,
} from '../../../conversations/application/ports/conversation-responder.port.js';
import { RespondToMessageUseCase } from '../../application/use-cases/respond-to-message.use-case.js';

// El que responde del chat (D3): enchufa el caso de uso del agente en el puerto de `conversations`. La
// decisión del agente tiene la misma forma que la del puerto.
@Injectable()
export class AgentConversationResponder implements ConversationResponderPort {
  constructor(private readonly respondToMessage: RespondToMessageUseCase) {}

  async respond(input: ResponderInput): Promise<ResponderDecision> {
    return this.respondToMessage.execute(input);
  }
}
