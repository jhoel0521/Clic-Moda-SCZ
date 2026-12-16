import { Inject, Injectable } from '@nestjs/common';
import type { UseCase } from '../../../shared/application/use-case.js';
import { ORDERS_REPOSITORY, type OrdersRepository } from '../../domain/orders.repository.port.js';
import { ReconcileOrderUseCase } from './reconcile-order.use-case.js';

// Cuántos pedidos toma cada pasada (D6 «Conciliación periódica»).
const PASS_SIZE = 100;

export interface OrderError {
  readonly orderId: string;
  readonly error: unknown;
}

// Lo que `OrdersReconciler` registra y recuerda: `reconciled + failed.length` es lo que trajo la
// pasada (100 si viene llena), y `lastId` es el último id leído, su cursor.
export interface ReconcileOpenOrdersResult {
  readonly reconciled: number;
  readonly failed: OrderError[];
  readonly readErrors: OrderError[];
  readonly ignored: { orderId: string; reservationIds: string[] }[];
  readonly lastId: string | null;
}

type Pass = {
  reconciled: number;
  failed: OrderError[];
  readErrors: OrderError[];
  ignored: { orderId: string; reservationIds: string[] }[];
};

// Red de seguridad para los avisos perdidos: recorre por id los pedidos abiertos mayores que
// `afterId`, hasta 100, y concilia cada uno en orden. Un error con un pedido no detiene a los demás.
@Injectable()
export class ReconcileOpenOrdersUseCase implements UseCase<
  string | null,
  ReconcileOpenOrdersResult
> {
  constructor(
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepository,
    private readonly reconcileOrder: ReconcileOrderUseCase
  ) {}

  async execute(afterId: string | null): Promise<ReconcileOpenOrdersResult> {
    const ids = await this.orders.findForReconciliation(afterId, PASS_SIZE);
    const pass: Pass = { reconciled: 0, failed: [], readErrors: [], ignored: [] };
    for (const orderId of ids) await this.reconcileOne(orderId, pass);
    return { ...pass, lastId: ids.at(-1) ?? null };
  }

  private async reconcileOne(orderId: string, pass: Pass): Promise<void> {
    try {
      const result = await this.reconcileOrder.execute({ orderId, reservationId: null });
      pass.reconciled += 1;
      if (result && result.readError !== null)
        pass.readErrors.push({ orderId, error: result.readError });
      const reservationIds = (result?.ignored ?? []).map((row) => row.reservationId);
      if (reservationIds.length > 0) pass.ignored.push({ orderId, reservationIds });
    } catch (error) {
      pass.failed.push({ orderId, error });
    }
  }
}
