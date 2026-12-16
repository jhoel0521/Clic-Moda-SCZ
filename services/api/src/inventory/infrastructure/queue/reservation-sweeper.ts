import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../shared/infrastructure/config/env.schema.js';
import { SLEEP, type Sleep } from '../../../shared/infrastructure/clock/sleep.js';
import {
  SWEEP_BATCH,
  SweepDueReservationsUseCase,
} from '../../application/use-cases/sweep-due-reservations.use-case.js';

// Revisa las reservas vencidas mientras la API está viva (D4). Cada pasada encola un `EXPIRE` por
// reserva vencida; si creó un lote lleno sigue de inmediato y si no, espera RESERVATION_SWEEP_MS.
// RESERVATION_SWEEPER=off lo apaga. Solo encola: nunca cambia el estado de una reserva.
@Injectable()
export class ReservationSweeper implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(ReservationSweeper.name);
  private controller = new AbortController();
  private loop: Promise<void> | null = null;

  constructor(
    private readonly sweep: SweepDueReservationsUseCase,
    private readonly config: ConfigService<Env, true>,
    @Inject(SLEEP) private readonly sleep: Sleep
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.get('RESERVATION_SWEEPER', { infer: true }) === 'off') return;
    this.controller = new AbortController();
    this.loop = this.run();
  }

  // Al apagar aborta la pausa en curso y espera a que termine la pasada que esté corriendo.
  async onApplicationShutdown(): Promise<void> {
    this.controller.abort();
    await this.loop;
  }

  async runPass(): Promise<void> {
    const created = await this.sweepOnce();
    if (created === SWEEP_BATCH) return;
    const periodMs = this.config.get('RESERVATION_SWEEP_MS', { infer: true });
    await this.sleep(periodMs, this.controller.signal);
  }

  private async run(): Promise<void> {
    while (!this.controller.signal.aborted) await this.runPass();
  }

  // Cuántos comandos creó la pasada; registra cada encolado fallido y el fallo de la pasada entera.
  private async sweepOnce(): Promise<number> {
    try {
      const result = await this.sweep.execute();
      for (const { reservationId, error } of result.failed) {
        this.logger.error(
          `Fallo al encolar el vencimiento de la reserva ${reservationId}: ${String(error)}`
        );
      }
      return result.created;
    } catch (error) {
      this.logger.error(`Fallo en la pasada del barrido de reservas: ${String(error)}`);
      return 0;
    }
  }
}
