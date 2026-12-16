import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import { SavedCart } from '../../domain/entities/saved-cart.entity.js';
import {
  SAVED_CARTS_REPOSITORY,
  type SavedCartsRepository,
} from '../../domain/saved-carts.repository.port.js';
import type { ReplaceSavedCartCommand, SavedCartResult } from '../dtos/account.dtos.js';

// Reemplaza el carrito entero, también por uno vacío. Uno inválido no se guarda (422).
@Injectable()
export class ReplaceSavedCartUseCase implements UseCase<ReplaceSavedCartCommand, SavedCartResult> {
  constructor(
    @Inject(SAVED_CARTS_REPOSITORY) private readonly carts: SavedCartsRepository,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(command: ReplaceSavedCartCommand): Promise<SavedCartResult> {
    const cart = SavedCart.of(command.lines);
    await this.carts.put(command.accountId, cart, this.clock.now());
    return { lines: cart.lines };
  }
}
