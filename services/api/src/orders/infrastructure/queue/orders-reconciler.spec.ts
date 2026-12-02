import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../shared/infrastructure/config/env.schema.js';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { FakeSleep } from '../../../shared/testing/fake-sleep.js';
import type {
  ReconcileOpenOrdersResult,
  ReconcileOpenOrdersUseCase,
} from '../../application/use-cases/reconcile-open-orders.use-case.js';
import { OrdersReconciler } from './orders-reconciler.js';

afterEach(() => vi.restoreAllMocks());

const RESERVATION_SWEEP_MS = 15_000;

// Una pasada que concilió `count` pedidos sin errores, con ids `pedido-1`… y el último como cursor.
const passOf = (count: number, change: Partial<ReconcileOpenOrdersResult> = {}) => ({
  reconciled: count,
  failed: [],
  readErrors: [],
  ignored: [],
  lastId: count ? `pedido-${count}` : null,
  ...change,
});

// Un caso de uso falso que devuelve las pasadas en orden y anota el cursor con que lo llaman.
function setup(passes: (ReconcileOpenOrdersResult | Error)[], mode = 'on') {
  const sleeper = new FakeSleep(new FakeClock());
  const cursors: (string | null)[] = [];
  const execute = vi.fn(async (afterId: string | null) => {
    cursors.push(afterId);
    const next = passes.shift() ?? passOf(0);
    if (next instanceof Error) throw next;
    return next;
  });
  const useCase = { execute } as unknown as ReconcileOpenOrdersUseCase;
  const values = { RESERVATION_SWEEPER: mode, RESERVATION_SWEEP_MS };
  const config = new ConfigService<Env, true>(values as unknown as Env);
  const reconciler = new OrdersReconciler(useCase, config, sleeper.sleep);
  return { sleeper, cursors, execute, reconciler };
}

function fullPassCases(): void {
  it('OL «A full pass runs the next one without waiting»: con 100 no espera y con 50 sí', async () => {
    const world = setup([passOf(100), passOf(50)]);
    await world.reconciler.runPass();
    expect(world.sleeper.pauses).toEqual([]);
    await world.reconciler.runPass();

    expect(world.sleeper.pauses).toEqual([RESERVATION_SWEEP_MS]);
  });

  it('el cursor avanza tras una pasada llena y vuelve a null tras una incompleta', async () => {
    const world = setup([passOf(100), passOf(50), passOf(10)]);
    for (let pass = 0; pass < 3; pass++) await world.reconciler.runPass();

    expect(world.cursors).toEqual([null, 'pedido-100', null]);
  });
}

function logCases(): void {
  it('OL «An error does not stop the pass»: registra cada error con el id del pedido', async () => {
    const failed = [{ orderId: 'pedido-2', error: new Error('la conciliación falló') }];
    const readErrors = [{ orderId: 'pedido-3', error: new Error('la lectura falló') }];
    const world = setup([passOf(2, { failed, readErrors })]);
    const spy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    await world.reconciler.runPass();

    const logged = spy.mock.calls.map((call) => String(call[0]));
    expect(logged).toHaveLength(2);
    expect(logged[0]).toContain('pedido-2');
    expect(logged[1]).toContain('pedido-3');
  });

  it('OL «Row of an unknown line»: registra un aviso con la reserva ignorada', async () => {
    const ignored = [{ orderId: 'pedido-1', reservationIds: ['reserva-linea-7'] }];
    const world = setup([passOf(1, { ignored })]);
    const spy = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await world.reconciler.runPass();

    expect(String(spy.mock.calls[0]?.[0])).toContain('reserva-linea-7');
    expect(String(spy.mock.calls[0]?.[0])).toContain('pedido-1');
  });
}

function brokenCases(): void {
  it('si la pasada entera lanza, la registra y pide la pausa', async () => {
    const world = setup([new Error('base caída')]);
    const spy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    await world.reconciler.runPass();

    expect(String(spy.mock.calls[0]?.[0])).toContain('base caída');
    expect(world.sleeper.pauses).toEqual([RESERVATION_SWEEP_MS]);
  });

  it('con off, onApplicationBootstrap no llama al caso de uso', () => {
    const world = setup([], 'off');
    world.reconciler.onApplicationBootstrap();

    expect(world.execute).not.toHaveBeenCalled();
  });
}

describe('OrdersReconciler: pasadas llenas y cursor', fullPassCases);
describe('OrdersReconciler: registro', logCases);
describe('OrdersReconciler: fallos y apagado', brokenCases);
