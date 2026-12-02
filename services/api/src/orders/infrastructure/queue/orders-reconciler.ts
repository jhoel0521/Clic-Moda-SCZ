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
  ReconcileOpenOrdersUseCase,
  type ReconcileOpenOrdersResult,
} from '../../application/use-cases/reconcile-open-orders.use-case.js';

// Una pasada llena trae 100 pedidos: la siguiente corre sin esperar (D6 «Conciliación periódica»).
const FULL_PASS = 100;

// Concilia los pedidos abiertos mientras la API está viva: la red de seguridad para los avisos
// perdidos (D6). Comparte el interruptor y el periodo del barrido de reservas (RESERVATION_SWEEPER,
// RESERVATION_SWEEP_MS) y recuerda en memoria el último id de la pasada como cursor.
@Injectable()
export class OrdersReconciler implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(OrdersReconciler.name);
  private controller = new AbortController();
  private loop: Promise<void> | null = null;
  private cursor: string | null = null;

  constructor(
    private readonly reconcile: ReconcileOpenOrdersUseCase,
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
    const full = await this.reconcileOnce();
    if (full) return;
    const periodMs = this.config.get('RESERVATION_SWEEP_MS', { infer: true });
    await this.sleep(periodMs, this.controller.signal);
  }

  private async run(): Promise<void> {
    while (!this.controller.signal.aborted) await this.runPass();
  }

  // Si la pasada vino llena guarda el cursor; si no, lo vuelve a null. Un fallo entero se registra.
  private async reconcileOnce(): Promise<boolean> {
    try {
      const result = await this.reconcile.execute(this.cursor);
      this.report(result);
      const full = result.reconciled + result.failed.length === FULL_PASS;
      this.cursor = full ? result.lastId : null;
      return full;
    } catch (error) {
      this.logger.error(`Fallo en la pasada de conciliación de pedidos: ${String(error)}`);
      return false;
    }
  }

  // Los errores con un pedido, las lecturas fallidas y las filas ignoradas, con el id del pedido.
  private report(result: ReconcileOpenOrdersResult): void {
    for (const { orderId, error } of result.failed) {
      this.logger.error(`Fallo al conciliar el pedido ${orderId}: ${String(error)}`);
    }
    for (const { orderId, error } of result.readErrors) {
      this.logger.error(`Fallo al leer las reservas del pedido ${orderId}: ${String(error)}`);
    }
    for (const { orderId, reservationIds } of result.ignored) {
      const ids = reservationIds.join(', ');
      this.logger.warn(`Reservas de una línea que el pedido ${orderId} no tiene: ${ids}`);
    }
  }
}
