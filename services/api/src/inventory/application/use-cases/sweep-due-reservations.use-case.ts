import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import { ReservationCommand } from '../../domain/entities/reservation-command.entity.js';
import {
  RESERVATION_COMMANDS_REPOSITORY,
  type ReservationCommandsRepository,
} from '../../domain/reservation-commands.repository.port.js';
import {
  STOCK_RESERVATIONS_REPOSITORY,
  type DueReservation,
  type StockReservationsRepository,
} from '../../domain/stock-reservations.repository.port.js';
import { ReservationId, VariantId } from '../../domain/value-objects/ids.vo.js';
import { EXPIRE_RETRY_SECONDS } from '../../domain/value-objects/reservation-values.js';
import type { SweepResult } from '../dtos/reservation.dtos.js';

// Cuántas vencidas atiende una pasada (D4).
export const SWEEP_BATCH = 100;

const expireOf = (due: DueReservation, now: Date): ReservationCommand =>
  ReservationCommand.expire(
    {
      reservationId: ReservationId.of(due.reservationId),
      variantId: VariantId.of(due.variantId),
      units: due.units,
      dueAt: due.dueAt,
      generation: due.generation,
    },
    now
  );

// Una pasada del barrido: encola un `EXPIRE` por cada reserva vencida, hasta 100, de una en una. No
// cambia estados ni registra errores: los devuelve para que la infraestructura los registre.
@Injectable()
export class SweepDueReservationsUseCase implements UseCase<void, SweepResult> {
  constructor(
    @Inject(STOCK_RESERVATIONS_REPOSITORY)
    private readonly reservations: StockReservationsRepository,
    @Inject(RESERVATION_COMMANDS_REPOSITORY)
    private readonly commands: ReservationCommandsRepository,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(): Promise<SweepResult> {
    const now = this.clock.now();
    const failed: { reservationId: string; error: unknown }[] = [];
    let created = 0;
    for (const due of await this.reservations.findDue(now, SWEEP_BATCH)) {
      try {
        created += await this.commands.enqueueAll([expireOf(due, now)]);
      } catch (error) {
        await this.defer(due.reservationId, now);
        failed.push({ reservationId: due.reservationId, error });
      }
    }
    return { created, failed };
  }

  // Aparta la reserva 60 s para que un encolado que falla siempre no tape a las demás.
  private defer(reservationId: string, now: Date): Promise<void> {
    return this.reservations.deferExpiry(
      reservationId,
      new Date(now.getTime() + EXPIRE_RETRY_SECONDS * 1000)
    );
  }
}
