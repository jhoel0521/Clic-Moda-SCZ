import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import {
  STOCK_RESERVATIONS_REPOSITORY,
  type StockReservationsRepository,
} from '../../domain/stock-reservations.repository.port.js';
import type { HolderReservationView } from '../dtos/reservation.dtos.js';

// Las reservas de un titular, por línea: lo que el pedido lee de inventario (D3).
@Injectable()
export class ListHolderReservationsUseCase implements UseCase<string, HolderReservationView[]> {
  constructor(
    @Inject(STOCK_RESERVATIONS_REPOSITORY)
    private readonly reservations: StockReservationsRepository
  ) {}

  async execute(holderRef: string): Promise<HolderReservationView[]> {
    const rows = await this.reservations.findByHolder(holderRef);
    return rows.map((row) => ({
      reservationId: row.reservationId,
      lineNo: row.lineNo,
      status: row.status,
      rejectReason: row.rejectReason,
      expiresAt: row.expiresAt,
      frozenUntil: row.frozenUntil,
      saleFailed: row.saleFailed,
      salePending: row.salePending,
    }));
  }
}
