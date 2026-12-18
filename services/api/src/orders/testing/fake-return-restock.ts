import type { RestockRef, ReturnRestockPort } from '../application/ports/return-restock.port.js';
import type { RestockCommandStatus } from '../domain/restock-state.js';

const keyOf = (orderId: string, { refundNo, lineNo }: RestockRef): string =>
  `${orderId}:${refundNo ?? '-'}:${lineNo}`;

// Fake del puerto: la prueba pone el estado del ingreso de una línea con `set`; sin `refundNo`, el del
// cierre con devolución. Una referencia que no se puso es una sin comando: su estado es null.
export class FakeReturnRestock implements ReturnRestockPort {
  private readonly byKey = new Map<string, RestockCommandStatus>();

  set(
    orderId: string,
    lineNo: number,
    status: RestockCommandStatus,
    refundNo: number | null = null
  ): void {
    this.byKey.set(keyOf(orderId, { refundNo, lineNo }), status);
  }

  async statusOf(
    orderId: string,
    refs: readonly RestockRef[]
  ): Promise<(RestockCommandStatus | null)[]> {
    return refs.map((ref) => this.byKey.get(keyOf(orderId, ref)) ?? null);
  }
}
