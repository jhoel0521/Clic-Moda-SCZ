import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import { ReservationCommand } from '../../domain/entities/reservation-command.entity.js';
import {
  RESERVATION_COMMANDS_REPOSITORY,
  type ReservationCommandsRepository,
} from '../../domain/reservation-commands.repository.port.js';
import {
  STOCK_RESERVATIONS_REPOSITORY,
  type StockReservationsRepository,
} from '../../domain/stock-reservations.repository.port.js';
import { ReservationId, VariantId } from '../../domain/value-objects/ids.vo.js';
import type { HolderReservationRef } from '../dtos/reservation.dtos.js';

export interface BlockHolderSales {
  readonly holderRef: string;
  readonly refs: readonly HolderReservationRef[];
  readonly now: Date;
}

// Bloquea las ventas de las reservas congeladas del titular antes de cancelar (D4 «La carrera»):
// deja su `SELL` ya rechazado, así uno posterior no se encola. Devuelve false, sin escribir nada, si
// alguna venta sigue en la cola. Solo mira las reservas que figuran FROZEN para ese titular.
@Injectable()
export class BlockHolderSalesUseCase implements UseCase<BlockHolderSales, boolean> {
  constructor(
    @Inject(STOCK_RESERVATIONS_REPOSITORY)
    private readonly reservations: StockReservationsRepository,
    @Inject(RESERVATION_COMMANDS_REPOSITORY)
    private readonly commands: ReservationCommandsRepository
  ) {}

  async execute(input: BlockHolderSales): Promise<boolean> {
    const { holderRef, refs, now } = input;
    const rows = await this.reservations.findByHolder(holderRef);
    const frozen = new Set(
      rows.filter((row) => row.status === 'FROZEN').map((row) => row.reservationId)
    );
    const sells = refs
      .filter((ref) => frozen.has(ref.reservationId))
      .map((ref) => blocked(holderRef, ref, now));
    return this.commands.blockSales(sells);
  }
}

// El `SELL` de la reserva, con el titular como número de pedido, ya rechazado por «no aplica».
function blocked(holderRef: string, ref: HolderReservationRef, now: Date): ReservationCommand {
  const target = {
    reservationId: ReservationId.of(ref.reservationId),
    variantId: VariantId.of(ref.variantId),
    units: ref.units,
  };
  const sale = { ...target, orderNumber: holderRef, confirmedBy: 'system:orders' };
  const sell = ReservationCommand.sell(sale, now);
  sell.reject('NOT_APPLICABLE', now);
  return sell;
}
