import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  SAVED_CARTS_REPOSITORY,
  type SavedCartsRepository,
} from '../../domain/saved-carts.repository.port.js';
import type { SavedCartResult } from '../dtos/account.dtos.js';

// Lee el carrito de la cuenta: vacío si nunca guardó uno.
@Injectable()
export class GetSavedCartUseCase implements UseCase<{ accountId: string }, SavedCartResult> {
  constructor(@Inject(SAVED_CARTS_REPOSITORY) private readonly carts: SavedCartsRepository) {}

  async execute(input: { accountId: string }): Promise<SavedCartResult> {
    return { lines: (await this.carts.get(input.accountId)).lines };
  }
}
