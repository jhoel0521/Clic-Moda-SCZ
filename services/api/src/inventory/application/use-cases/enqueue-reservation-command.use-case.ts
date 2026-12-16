import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import type { UseCase } from '../../../shared/application/use-case.js';
import { ReservationCommand } from '../../domain/entities/reservation-command.entity.js';
import {
  RESERVATION_COMMANDS_REPOSITORY,
  type ReservationCommandsRepository,
} from '../../domain/reservation-commands.repository.port.js';
import { ReservationId, VariantId } from '../../domain/value-objects/ids.vo.js';
import { HolderRef } from '../../domain/value-objects/reservation-values.js';
import type {
  EnqueueReservationCommands,
  EnqueueReservationResult,
  ReservationCommandRequest,
} from '../dtos/reservation.dtos.js';

// Arma el comando de su tipo con la fábrica del dominio.
function toCommand(request: ReservationCommandRequest, now: Date): ReservationCommand {
  const target = {
    reservationId: ReservationId.of(request.reservationId),
    variantId: VariantId.of(request.variantId),
    units: request.units,
  };
  switch (request.type) {
    case 'RESERVE': {
      const holderRef = HolderRef.of(request.holderRef);
      return ReservationCommand.reserve({ ...target, holderRef, lineNo: request.lineNo }, now);
    }
    case 'RELEASE':
      return ReservationCommand.release(target, now);
    case 'SELL': {
      const { orderNumber, confirmedBy } = request;
      return ReservationCommand.sell(
        { ...target, orderNumber: String(orderNumber), confirmedBy },
        now
      );
    }
  }
}

// Encola los comandos de reserva de una entrega, en el orden recibido y con una sola llamada al
// repositorio. Lo usa solo inventario (suscriptor de pedidos): no se exporta (D1).
@Injectable()
export class EnqueueReservationCommandUseCase implements UseCase<
  EnqueueReservationCommands,
  EnqueueReservationResult
> {
  constructor(
    @Inject(RESERVATION_COMMANDS_REPOSITORY)
    private readonly commands: ReservationCommandsRepository,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(input: EnqueueReservationCommands): Promise<EnqueueReservationResult> {
    const now = this.clock.now();
    const created = await this.commands.enqueueAll(input.commands.map((c) => toCommand(c, now)));
    return { created };
  }
}
