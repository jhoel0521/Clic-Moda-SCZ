import type { SettleWaiterPort } from '../application/ports/settle-waiter.port.js';
import type { FakeClock } from '../../shared/testing/fake-clock.js';
import type { FakeSleep } from '../../shared/testing/fake-sleep.js';
import { seeded, type OrdersWorld } from './orders-repository.contract.js';

// El mundo del contrato: el que espera, los pedidos que lee y el reloj y la pausa de prueba con que
// espera (la implementación real pide pausas a `SLEEP`; el fake no espera nada).
export interface SettleWorld extends OrdersWorld {
  waiter: SettleWaiterPort;
  clock: FakeClock;
  sleep: FakeSleep;
}
type Factory = () => Promise<SettleWorld> | SettleWorld;

const settledNow = (status: string): boolean => status !== 'RESERVING';
const never = (): boolean => false;

function settleCases(make: Factory): void {
  it('devuelve el pedido al cumplirse la condición', async () => {
    const world = await make();
    const customerId = await world.newCustomer();
    const order = await seeded(world, 'RESERVED', { customerId });
    const waited = await world.waiter.waitUntil(order.id, settledNow, 1000);

    expect([waited.id, waited.status]).toEqual([order.id, 'RESERVED']);
  });

  it('devuelve el pedido en tránsito al agotar el plazo', async () => {
    const world = await make();
    const order = await seeded(world, 'RESERVING', { customerId: await world.newCustomer() });
    const waited = await world.waiter.waitUntil(order.id, settledNow, 300);

    expect([waited.id, waited.status]).toEqual([order.id, 'RESERVING']);
  });

  it('con plazo 0 no pide ninguna pausa', async () => {
    const world = await make();
    const order = await seeded(world, 'RESERVING', { customerId: await world.newCustomer() });
    const waited = await world.waiter.waitUntil(order.id, never, 0);

    expect(waited.status).toBe('RESERVING');
    expect(world.sleep.pauses).toEqual([]);
  });
}

// Contrato del puerto SettleWaiterPort: lo cumplen el fake y `PollingSettleWaiter`.
export function settleWaiterContract(label: string, make: Factory): void {
  describe(`SettleWaiterPort (${label})`, () => {
    settleCases(make);
  });
}
