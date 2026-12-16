import { Injectable } from '@nestjs/common';
import type {
  ConversationResponderPort,
  ResponderDecision,
} from '../../application/ports/conversation-responder.port.js';

// El respondedor de este change: ningún modelo escribe nada, todo mensaje pasa a una persona. El agente
// de ventas reemplaza el enlace del token CONVERSATION_RESPONDER.
@Injectable()
export class AlwaysHandOffResponder implements ConversationResponderPort {
  async respond(): Promise<ResponderDecision> {
    return { kind: 'HANDOFF', reason: 'RESPONDER' };
  }
}
