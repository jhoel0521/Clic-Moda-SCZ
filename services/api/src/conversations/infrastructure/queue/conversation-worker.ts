import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../shared/infrastructure/config/env.schema.js';
import { FailStaleSendingUseCase } from '../../application/use-cases/fail-stale-sending.use-case.js';
import { ProcessInboundUseCase } from '../../application/use-cases/process-inbound.use-case.js';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const FAILURE_BACKOFF_MS = 1000;

// Procesa los mensajes de las conversaciones mientras la API está viva: una vuelta procesa un mensaje y
// pasa a «no se sabe» los envíos que nadie marcó. Espera CONVERSATION_POLL_MS cuando no hubo trabajo.
// CONVERSATION_WORKER=off lo apaga (otro proceso o pruebas, que lo invocan con drainConversations).
@Injectable()
export class ConversationWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(ConversationWorker.name);
  private running = false;
  private loop: Promise<void> | null = null;

  constructor(
    private readonly processInbound: ProcessInboundUseCase,
    private readonly failStale: FailStaleSendingUseCase,
    private readonly config: ConfigService<Env, true>
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.get('CONVERSATION_WORKER', { infer: true }) === 'off') return;
    this.running = true;
    this.loop = this.run();
  }

  // Al apagar termina el mensaje en curso y no toma otro.
  async onApplicationShutdown(): Promise<void> {
    this.running = false;
    await this.loop;
  }

  private async run(): Promise<void> {
    const pollMs = this.config.get('CONVERSATION_POLL_MS', { infer: true });
    while (this.running) {
      const worked = await this.tick();
      if (!worked && this.running) await sleep(pollMs);
    }
  }

  private async tick(): Promise<boolean> {
    try {
      const processed = await this.processInbound.execute();
      const stale = await this.failStale.execute();
      return processed || stale > 0;
    } catch (error) {
      // Solo el tipo de error: su texto puede traer datos de la clienta.
      const kind = error instanceof Error ? error.name : 'desconocido';
      this.logger.error(`Fallo una vuelta del trabajador de conversaciones (${kind})`);
      await sleep(FAILURE_BACKOFF_MS);
      return false;
    }
  }
}
