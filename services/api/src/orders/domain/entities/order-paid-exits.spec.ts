import { at, orderIn, pulled, snap } from '../../testing/order-builders.js';
import { SNAPSHOT_STATUSES, type SnapshotStatus } from '../reservation-snapshot.js';
import type { Order } from './order.entity.js';

const TIMEOUT = 120;

// Una reserva en `status`, con la venta fallida si `failed` (solo tiene sentido sin vender).
const row = (lineNo: number, status: SnapshotStatus, failed: boolean) =>
  snap(`res-${lineNo}`, lineNo, status, {
    saleFailed: failed,
    rejectReason: status === 'REJECTED' ? 'INSUFFICIENT_STOCK' : null,
  });

// Ningún evento libera nada: un pedido retenido no devuelve sus pares a la venta.
const releases = (order: Order): boolean => pulled(order).some((event) => 'release' in event);

function confirmingMatrix(): void {
  it('OL «Every reading of the reservations keeps the order»: CONFIRMING solo sale por PAID', () => {
    for (const first of SNAPSHOT_STATUSES) {
      for (const second of SNAPSHOT_STATUSES) {
        for (const failed of [false, true]) {
          for (const seconds of [10, 300]) {
            const order = orderIn('CONFIRMING', ['ACTIVE', 'ACTIVE'], { paid: true });
            const read = [row(1, first, failed), row(2, second, failed)];
            order.reconcile(read, at(seconds), at(seconds), TIMEOUT);

            const bothSold = first === 'SOLD' && second === 'SOLD';
            expect(order.status).toBe(bothSold ? 'PAID' : 'CONFIRMING');
            expect(releases(order)).toBe(false);
          }
        }
      }
    }
  });
}

const HELD_READS: SnapshotStatus[][] = [
  ['FROZEN', 'FROZEN'],
  ['SOLD', 'FROZEN'],
];

function reservedMatrix(): void {
  it('OL «Every reading of the reservations keeps the order»: RESERVED con pago sigue RESERVED', () => {
    for (const [first, second] of HELD_READS) {
      for (const seconds of [10, 300]) {
        const claimed = { paid: true, paymentClaimedAt: at(300 - seconds) };
        const order = orderIn('RESERVED', ['ACTIVE', 'ACTIVE'], claimed);
        order.reconcile([row(1, first, false), row(2, second, false)], at(300), at(300), TIMEOUT);

        expect(order.status).toBe('RESERVED');
        expect(releases(order)).toBe(false);
      }
    }
  });
}

describe('Order.reconcile: un pedido con el pago anotado conserva sus pares', () => {
  confirmingMatrix();
  reservedMatrix();
});
