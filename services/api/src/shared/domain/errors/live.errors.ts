import { UnavailableError } from './domain.error.js';

export class LiveLimitReachedError extends UnavailableError {
  readonly code: string = 'LIVE_LIMIT_REACHED';

  constructor() {
    super('Hay demasiadas páginas abiertas');
  }
}
