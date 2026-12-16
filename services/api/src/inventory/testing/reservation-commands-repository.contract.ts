import { ReservationCommand } from '../domain/entities/reservation-command.entity.js';
import { StockCommand } from '../domain/entities/stock-command.entity.js';
import type { ReservationCommandsRepository } from '../domain/reservation-commands.repository.port.js';
import type { StockCommandsRepository } from '../domain/stock-commands.repository.port.js';
import type { CommandType, RejectReason } from '../domain/value-objects/command-values.js';
import { ReservationId, type VariantId } from '../domain/value-objects/ids.vo.js';
import { HolderRef } from '../domain/value-objects/reservation-values.js';
import {
  IdempotencyKey,
  Operator,
  Quantity,
  Reason,
} from '../domain/value-objects/stock-values.vo.js';

export interface ReservationQueueWorld {
  commands: ReservationCommandsRepository;
  movements: StockCommandsRepository;
  newVariant(): Promise<VariantId>;
  // Los PENDING de los dos grupos de esa variante, por `seq`.
  pendingOf(variantId: VariantId): Promise<{ type: string; key: string | null; units: number }[]>;
  // Deja el comando de esa clave REJECTED, como cuando agota sus reintentos.
  rejectCommand(key: string, reason: RejectReason, at: Date): Promise<void>;
  // El estado del comando de esa clave, o null si no existe.
  stateOf(
    key: string
  ): Promise<{ status: string; rejectReason: string | null; attempts: number } | null>;
}
type Factory = () => Promise<ReservationQueueWorld> | ReservationQueueWorld;

const T0 = new Date('2026-11-10T10:00:00Z');

const reserve = (variantId: VariantId, reservationId = ReservationId.generate(), units = 1) =>
  ReservationCommand.reserve(
    { reservationId, variantId, units, holderRef: HolderRef.of('pedido-1'), lineNo: 1 },
    T0
  );

const release = (variantId: VariantId, reservationId = ReservationId.generate()) =>
  ReservationCommand.release({ reservationId, variantId, units: 1 }, T0);

const sell = (variantId: VariantId, reservationId = ReservationId.generate()) =>
  ReservationCommand.sell(
    { reservationId, variantId, units: 1, orderNumber: 'pedido-1', confirmedBy: 'system:orders' },
    T0
  );

// El SELL ya rechazado por «no aplica» que deja `blockSales`.
const blocked = (variantId: VariantId, reservationId = ReservationId.generate()) => {
  const command = sell(variantId, reservationId);
  command.reject('NOT_APPLICABLE', T0);
  return command;
};

const movement = (variantId: VariantId, type: CommandType, key: string | null = null) =>
  StockCommand.accept(
    {
      variantId,
      type,
      quantity: Quantity.positive(3),
      reason: Reason.of('Prueba de contrato'),
      operator: Operator.of('u-1'),
      idempotencyKey: key ? IdempotencyKey.of(key) : null,
    },
    T0
  );

function keyCases(make: Factory): void {
  it('la misma reserva pedida dos veces deja un solo RESERVE', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const reservationId = ReservationId.generate();
    const first = await world.commands.enqueueAll([reserve(variantId, reservationId)]);
    const second = await world.commands.enqueueAll([reserve(variantId, reservationId)]);

    expect([first, second]).toEqual([1, 0]);
    expect(await world.pendingOf(variantId)).toHaveLength(1);
  });

  it('una clave de reserva repetida con otro contenido no crea nada ni da conflicto', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const reservationId = ReservationId.generate();
    await world.commands.enqueueAll([reserve(variantId, reservationId, 1)]);

    expect(await world.commands.enqueueAll([reserve(variantId, reservationId, 2)])).toBe(0);
    expect((await world.pendingOf(variantId)).map((pending) => pending.units)).toEqual([1]);
  });
}

function countCases(make: Factory): void {
  it('cuenta los creados sin las claves repetidas', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const repeated = ReservationId.generate();
    await world.commands.enqueueAll([reserve(variantId, repeated)]);
    const batch = [reserve(variantId), reserve(variantId, repeated), release(variantId)];

    expect(await world.commands.enqueueAll(batch)).toBe(2);
  });
}

function movementKeyCases(make: Factory): void {
  it('una clave ya usada por un comando de movimiento no crea nada ni lanza', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const reservationId = ReservationId.generate();
    const key = `RESERVE:${reservationId.value}`;
    await world.movements.enqueue(movement(variantId, 'WITHDRAW', key));

    expect(await world.commands.enqueueAll([reserve(variantId, reservationId)])).toBe(0);
    expect(await world.pendingOf(variantId)).toEqual([{ type: 'WITHDRAW', key, units: 3 }]);
  });
}

function orderCases(make: Factory): void {
  it('un lote conserva el orden recibido', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    await world.commands.enqueueAll([release(variantId), reserve(variantId)]);

    const types = (await world.pendingOf(variantId)).map((pending) => pending.type);
    expect(types).toEqual(['RELEASE', 'RESERVE']);
  });

  it('orden con los comandos de movimiento', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    await world.movements.enqueue(movement(variantId, 'RECEIVE'));
    await world.commands.enqueueAll([reserve(variantId)]);
    await world.movements.enqueue(movement(variantId, 'WITHDRAW'));

    const types = (await world.pendingOf(variantId)).map((pending) => pending.type);
    expect(types).toEqual(['RECEIVE', 'RESERVE', 'WITHDRAW']);
  });
}

function blockCasesA(make: Factory): void {
  it('sin ventas en la cola deja SELL rechazados y un SELL posterior no se encola', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const reservationId = ReservationId.generate();

    expect(await world.commands.blockSales([blocked(variantId, reservationId)])).toBe(true);
    const state = await world.stateOf(`SELL:${reservationId.value}`);
    expect([state?.status, state?.rejectReason]).toEqual(['REJECTED', 'NOT_APPLICABLE']);
    expect(await world.commands.enqueueAll([sell(variantId, reservationId)])).toBe(0);
    expect(await world.pendingOf(variantId)).toEqual([]);
  });
}

function blockCasesB(make: Factory): void {
  it('con un SELL todavía en la cola da false y no escribe ningún bloqueo', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const [queued, other] = [ReservationId.generate(), ReservationId.generate()];
    await world.commands.enqueueAll([sell(variantId, queued)]);

    const sells = [blocked(variantId, other), blocked(variantId, queued)];
    expect(await world.commands.blockSales(sells)).toBe(false);
    expect((await world.stateOf(`SELL:${queued.value}`))?.status).toBe('PENDING');
    expect(await world.stateOf(`SELL:${other.value}`)).toBeNull();
  });
}

function blockCasesC(make: Factory): void {
  it('una venta ya aplicada o rechazada no se pisa y una lista vacía da true', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const reservationId = ReservationId.generate();
    await world.commands.enqueueAll([sell(variantId, reservationId)]);
    await world.rejectCommand(`SELL:${reservationId.value}`, 'PROCESSING_FAILED', T0);

    expect(await world.commands.blockSales([blocked(variantId, reservationId)])).toBe(true);
    const state = await world.stateOf(`SELL:${reservationId.value}`);
    expect([state?.status, state?.rejectReason]).toEqual(['REJECTED', 'PROCESSING_FAILED']);
    expect(await world.commands.blockSales([])).toBe(true);
  });
}

function blockCases(make: Factory): void {
  blockCasesA(make);
  blockCasesB(make);
  blockCasesC(make);
}

function reopenCasesA(make: Factory): void {
  it('un RELEASE agotado vuelve a PENDING con 0 intentos y los demás no cambian', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const [lost, noted] = [ReservationId.generate(), ReservationId.generate()];
    await world.commands.enqueueAll([release(variantId, lost), release(variantId, noted)]);
    await world.rejectCommand(`RELEASE:${lost.value}`, 'PROCESSING_FAILED', T0);
    await world.rejectCommand(`RELEASE:${noted.value}`, 'NOT_APPLICABLE', T0);

    const keys = [`RELEASE:${lost.value}`, `RELEASE:${noted.value}`];
    expect(await world.commands.reopenExhausted(keys, T0)).toBe(1);
    const state = await world.stateOf(keys[0] as string);
    expect([state?.status, state?.rejectReason, state?.attempts]).toEqual(['PENDING', null, 0]);
    expect((await world.stateOf(keys[1] as string))?.status).toBe('REJECTED');
    expect((await world.pendingOf(variantId)).map((p) => p.key)).toEqual([keys[0]]);
  });
}

function reopenCasesB(make: Factory): void {
  it('un RELEASE ya PENDING o inexistente no se reabre', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const queued = ReservationId.generate();
    await world.commands.enqueueAll([release(variantId, queued)]);

    const keys = [`RELEASE:${queued.value}`, `RELEASE:${ReservationId.generate().value}`];
    expect(await world.commands.reopenExhausted(keys, T0)).toBe(0);
    expect(await world.pendingOf(variantId)).toHaveLength(1);
  });
}

function reopenCasesC(make: Factory): void {
  it('un RELEASE pedido otra vez tras reabrirse no crea otro comando', async () => {
    const world = await make();
    const variantId = await world.newVariant();
    const reservationId = ReservationId.generate();
    await world.commands.enqueueAll([release(variantId, reservationId)]);
    await world.rejectCommand(`RELEASE:${reservationId.value}`, 'PROCESSING_FAILED', T0);
    await world.commands.reopenExhausted([`RELEASE:${reservationId.value}`], T0);

    expect(await world.commands.enqueueAll([release(variantId, reservationId)])).toBe(0);
    expect(await world.pendingOf(variantId)).toHaveLength(1);
  });
}

function reopenCases(make: Factory): void {
  reopenCasesA(make);
  reopenCasesB(make);
  reopenCasesC(make);
}

// Suite de contrato: toda implementación del puerto (fake en memoria y TypeORM) debe pasarla.
export function reservationCommandsRepositoryContract(label: string, make: Factory): void {
  describe(`ReservationCommandsRepository: ${label}`, () => {
    keyCases(make);
    countCases(make);
    movementKeyCases(make);
    orderCases(make);
    blockCases(make);
    reopenCases(make);
  });
}
