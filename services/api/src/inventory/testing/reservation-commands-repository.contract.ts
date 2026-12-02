import { ReservationCommand } from '../domain/entities/reservation-command.entity.js';
import { StockCommand } from '../domain/entities/stock-command.entity.js';
import type { ReservationCommandsRepository } from '../domain/reservation-commands.repository.port.js';
import type { StockCommandsRepository } from '../domain/stock-commands.repository.port.js';
import type { CommandType } from '../domain/value-objects/command-values.js';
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

// Suite de contrato: toda implementación del puerto (fake en memoria y TypeORM) debe pasarla.
export function reservationCommandsRepositoryContract(label: string, make: Factory): void {
  describe(`ReservationCommandsRepository: ${label}`, () => {
    keyCases(make);
    countCases(make);
    movementKeyCases(make);
    orderCases(make);
  });
}
