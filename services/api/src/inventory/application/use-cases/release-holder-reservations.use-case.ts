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

export interface ReleaseHolderReservations {
  readonly holderRef: string;
  readonly refs: readonly HolderReservationRef[];
  readonly now: Date;
}

// Pide de nuevo la liberación de las reservas vivas del titular (D8): encola su `RELEASE` si no existe
// y reabre el que se agotó. Una clave que ya existe no crea otro comando. Devuelve cuántos comandos
// creó o reabrió.
@Injectable()
export class ReleaseHolderReservationsUseCase implements UseCase<
  ReleaseHolderReservations,
  number
> {
  constructor(
    @Inject(STOCK_RESERVATIONS_REPOSITORY)
    private readonly reservations: StockReservationsRepository,
    @Inject(RESERVATION_COMMANDS_REPOSITORY)
    private readonly commands: ReservationCommandsRepository
  ) {}

  async execute(input: ReleaseHolderReservations): Promise<number> {
    const { holderRef, refs, now } = input;
    const rows = await this.reservations.findByHolder(holderRef);
    const live = new Set(
      rows
        .filter((row) => row.status === 'ACTIVE' || row.status === 'FROZEN')
        .map((row) => row.reservationId)
    );
    const releases = refs
      .filter((ref) => live.has(ref.reservationId))
      .map((ref) => release(ref, now));
    const created = await this.commands.enqueueAll(releases);
    const keys = releases.map((command) => command.idempotencyKey.value);
    return created + (await this.commands.reopenExhausted(keys, now));
  }
}

function release(ref: HolderReservationRef, now: Date): ReservationCommand {
  const target = {
    reservationId: ReservationId.of(ref.reservationId),
    variantId: VariantId.of(ref.variantId),
    units: ref.units,
  };
  return ReservationCommand.release(target, now);
}
