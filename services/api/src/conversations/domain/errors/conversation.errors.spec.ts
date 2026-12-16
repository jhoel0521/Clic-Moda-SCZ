import { ConflictError, NotFoundError } from '../../../shared/domain/errors/domain.error.js';
import {
  ChatWindowClosedError,
  ConversationNotFoundError,
  ConversationStateConflictError,
} from './conversation.errors.js';

describe('errores de conversaciones', () => {
  it.each([
    [new ConversationNotFoundError(), NotFoundError, 'CONVERSATION_NOT_FOUND'],
    [new ConversationStateConflictError(), ConflictError, 'CONVERSATION_STATE_CONFLICT'],
    [new ChatWindowClosedError(), ConflictError, 'CHAT_WINDOW_CLOSED'],
  ])('%s tiene su clase base y su código', (error, base, code) => {
    expect(error).toBeInstanceOf(base);
    expect(error.code).toBe(code);
  });
});
