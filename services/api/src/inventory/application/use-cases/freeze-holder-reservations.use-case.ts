import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  STOCK_RESERVATIONS_REPOSITORY,
  type StockReservationsRepository,
} from '../../domain/stock-reservations.repository.port.js';
import { RESERVATION_SETTINGS, type ReservationSettings } from '../ports/inventory.ports.js';

export interface FreezeHolderReservations {
  readonly holderRef: string;
  readonly reservationIds: string[];
  readonly now: Date;
}

// Congela todas las reservas del titular o ninguna (D3). El plazo del congelamiento solo lo conoce
// inventario: sale de `RESERVATION_SETTINGS`. Devuelve false si alguna no se pudo congelar.
@Injectable()
export class FreezeHolderReservationsUseCase implements UseCase<FreezeHolderReservations, boolean> {
  constructor(
    @Inject(STOCK_RESERVATIONS_REPOSITORY)
    private readonly reservations: StockReservationsRepository,
    @Inject(RESERVATION_SETTINGS) private readonly settings: ReservationSettings
  ) {}

  execute(input: FreezeHolderReservations): Promise<boolean> {
    const { holderRef, reservationIds, now } = input;
    return this.reservations.freezeAll(
      ...[holderRef, reservationIds, now, this.settings.confirmHoldSeconds]
    );
  }
}
