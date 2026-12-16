import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { SLEEP, type Sleep } from '../../../shared/infrastructure/clock/sleep.js';
import {
  RETENTION_SETTINGS,
  type RetentionSettings,
} from '../../application/retention-settings.js';
import { retentionLine } from '../../application/retention-line.js';
import { RunRetentionUseCase } from '../../application/use-cases/run-retention.use-case.js';

const DAY_MS = 24 * 60 * 60 * 1000;

// Qué se escribe de un error: su clase y su código si lo tiene, nunca su mensaje (puede traer valores de filas).
function describeError(error: unknown): string {
  const name = (error as { constructor?: { name?: string } } | null)?.constructor?.name ?? 'Error';
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? `${name} ${code}` : name;
}

// La pasada diaria del borrado por plazo (D6). A propósito NO implementa `onApplicationBootstrap`: arranca solo
// con `start()`, que llama `main.ts` después de `app.listen`. Así ningún comando que cree el contexto de la
// aplicación (`retention.js`, `seed-manager.js`, `reapply-erasures.js`…) corre una pasada.
@Injectable()
export class RetentionSweeper implements OnApplicationShutdown {
  private readonly logger = new Logger(RetentionSweeper.name);
  private controller = new AbortController();
  private loop: Promise<void> | null = null;

  constructor(
    private readonly retention: RunRetentionUseCase,
    @Inject(RETENTION_SETTINGS) private readonly settings: RetentionSettings,
    @Inject(SLEEP) private readonly sleep: Sleep
  ) {}

  // Con `off` no hace nada; si no, corre una pasada ahora y otra cada 24 horas. No espera: vuelve enseguida.
  start(): void {
    if (this.settings.purge === 'off' || this.loop) return;
    this.controller = new AbortController();
    this.loop = this.run();
  }

  // Al apagar aborta la pausa en curso y espera a que termine la pasada que esté corriendo.
  async onApplicationShutdown(): Promise<void> {
    this.controller.abort();
    await this.loop;
  }

  // Una pasada (simulada con `simulate`, real con `on`) y después la pausa de 24 horas.
  async runPass(): Promise<void> {
    await this.passOnce();
    await this.sleep(DAY_MS, this.controller.signal);
  }

  private async run(): Promise<void> {
    while (!this.controller.signal.aborted) await this.runPass();
  }

  private async passOnce(): Promise<void> {
    const mode = this.settings.purge === 'on' ? 'APPLY' : 'SIMULATE';
    try {
      const run = await this.retention.execute({ mode, trigger: 'SWEEPER' });
      this.logger.log(retentionLine(run.mode, run));
    } catch (error) {
      this.logger.error(`La pasada de borrado por plazo falló: ${describeError(error)}`);
    }
  }
}
