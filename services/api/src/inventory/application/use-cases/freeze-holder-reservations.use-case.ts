import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  STOCK_RESERVATIONS_REPOSITORY,
  type StockReservationsRepository,
} from '../../domain/stock-reservations.repository.port.js';

export interface FreezeHolderReservations {
  readonly holderRef: string;
  readonly reservationIds: string[];
  readonly now: Date;
}

// Congela todas las reservas del titular o ninguna (D3), sin plazo (D1). Devuelve false si alguna
// no se pudo congelar.
@Injectable()
export class FreezeHolderReservationsUseCase implements UseCase<FreezeHolderReservations, boolean> {
  constructor(
    @Inject(STOCK_RESERVATIONS_REPOSITORY)
    private readonly reservations: StockReservationsRepository
  ) {}

  execute(input: FreezeHolderReservations): Promise<boolean> {
    const { holderRef, reservationIds, now } = input;
    return this.reservations.freezeAll(holderRef, reservationIds, now);
  }
}
