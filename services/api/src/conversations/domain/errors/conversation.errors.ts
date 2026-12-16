import { ConflictError, NotFoundError } from '../../../shared/domain/errors/domain.error.js';

export class ConversationNotFoundError extends NotFoundError {
  readonly code: string = 'CONVERSATION_NOT_FOUND';

  constructor() {
    super('La conversación no existe');
  }
}

export class ConversationStateConflictError extends ConflictError {
  readonly code: string = 'CONVERSATION_STATE_CONFLICT';

  constructor(message = 'El chat no está en un estado que permita esa acción') {
    super(message);
  }
}

export class ChatWindowClosedError extends ConflictError {
  readonly code: string = 'CHAT_WINDOW_CLOSED';

  constructor() {
    super(
      'Pasaron más de 24 horas desde el último mensaje de la clienta: ya no se le puede escribir'
    );
  }
}

export class DraftAlreadyReviewedError extends ConflictError {
  readonly code: string = 'DRAFT_ALREADY_REVIEWED';

  constructor() {
    super('Otra persona ya revisó este borrador');
  }
}
