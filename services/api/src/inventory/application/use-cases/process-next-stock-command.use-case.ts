import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import { ReservationPolicy } from '../../domain/reservation-policy.js';
import { StockPolicy } from '../../domain/stock-policy.js';
import {
  type ReservationCommandResult,
  toReservationCommandResult,
} from '../dtos/reservation.dtos.js';
import { type StockCommandResult, toCommandResult } from '../dtos/stock.dtos.js';
import { CLOCK, type ClockPort } from '../../../shared/application/clock.port.js';
import {
  type ProcessedCommand,
  type ProcessOutcome,
  STOCK_COMMAND_PROCESSING,
  type StockCommandProcessingPort,
} from '../ports/inventory.ports.js';

export type ProcessedResult =
  | {
      readonly kind: 'MOVEMENT';
      readonly command: StockCommandResult;
      readonly outcome: ProcessOutcome;
    }
  | {
      readonly kind: 'RESERVATION';
      readonly command: ReservationCommandResult;
      readonly outcome: ProcessOutcome;
    };

const toProcessedResult = (processed: ProcessedCommand): ProcessedResult =>
  processed.kind === 'MOVEMENT'
    ? {
        kind: 'MOVEMENT',
        command: toCommandResult(processed.command),
        outcome: processed.outcome,
      }
    : {
        kind: 'RESERVATION',
        command: toReservationCommandResult(processed.command),
        outcome: processed.outcome,
      };

// Procesa el siguiente comando pendiente que le toque (null si no hay). La transacción, el reclamo y
// el orden por variante los resuelve el puerto; las decisiones de negocio son `StockPolicy` y
// `ReservationPolicy`.
@Injectable()
export class ProcessNextStockCommandUseCase implements UseCase<void, ProcessedResult | null> {
  constructor(
    @Inject(STOCK_COMMAND_PROCESSING) private readonly processing: StockCommandProcessingPort,
    @Inject(CLOCK) private readonly clock: ClockPort
  ) {}

  async execute(): Promise<ProcessedResult | null> {
    const processed = await this.processing.processNext(
      { stock: StockPolicy.decide, reservation: ReservationPolicy.decide },
      this.clock.now()
    );
    return processed ? toProcessedResult(processed) : null;
  }
}
