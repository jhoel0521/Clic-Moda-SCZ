import { randomUUID } from 'node:crypto';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import type { StockCommand } from '../../domain/entities/stock-command.entity.js';
import { IdempotencyConflictError } from '../../domain/errors/inventory.errors.js';
import type {
  EnqueueOutcome,
  StockCommandsRepository,
} from '../../domain/stock-commands.repository.port.js';
import { InMemoryMovementTypesRepository } from '../../testing/in-memory-movement-types.repository.js';
import { InMemoryStockCommandsRepository } from '../../testing/in-memory-stock-commands.repository.js';
import { InMemoryStockStore } from '../../testing/in-memory-stock-store.js';
import { SetMovementTypeActiveCommand } from '../dtos/movement-type.dtos.js';
import { SetMovementTypeActiveUseCase } from './set-movement-type-active.use-case.js';
import { EnqueueOrderReturnUseCase, orderReturnKey } from './enqueue-order-return.use-case.js';

const ORDER_ID = randomUUID();

// Deja fallar el encolado de una línea, como una base que se cae a mitad de la entrega.
class FlakyCommands implements StockCommandsRepository {
  failingKey: string | null = null;

  constructor(private readonly inner: InMemoryStockCommandsRepository) {}

  enqueue(command: StockCommand): Promise<EnqueueOutcome> {
    if (command.idempotencyKey?.value === this.failingKey) {
      return Promise.reject(new Error('base caída'));
    }
    return this.inner.enqueue(command);
  }

  findById: StockCommandsRepository['findById'] = (id) => this.inner.findById(id);
  queueStats: StockCommandsRepository['queueStats'] = () => this.inner.queueStats();
}

function setup() {
  const store = new InMemoryStockStore();
  const commands = new FlakyCommands(new InMemoryStockCommandsRepository(store));
  const types = InMemoryMovementTypesRepository.seeded();
  const useCase = new EnqueueOrderReturnUseCase(commands, types, new FakeClock());
  const setActive = new SetMovementTypeActiveUseCase(types);
  return { store, commands, useCase, setActive };
}
type World = ReturnType<typeof setup>;

const line = (lineNo: number, units = 1) => ({ lineNo, variantId: randomUUID(), units });
const input = (lines: ReturnType<typeof line>[], refundNo: number | null = null) => ({
  ...{ orderId: ORDER_ID, number: 12, returnedBy: 'u-7' },
  lines,
  refundNo,
});
const stored = (world: World): StockCommand[] => [...world.store.commands.values()];
const switchOff = (world: World, code: string) =>
  world.setActive.execute(new SetMovementTypeActiveCommand(code, false));

function enqueueCases(): void {
  it('Pair back on sale: una línea de dos pares es un solo ingreso «Devolución de cliente»', async () => {
    const world = setup();
    const l1 = line(1, 2);

    const result = await world.useCase.execute(input([l1]));

    expect(result).toEqual({ created: 1 });
    const [command] = stored(world);
    expect(command!.snapshot).toMatchObject({ type: 'RECEIVE', status: 'PENDING' });
    expect(command!.typeCode.value).toBe('CUSTOMER_RETURN');
    expect(command!.quantity.units).toBe(2);
    expect(command!.variantId.value).toBe(l1.variantId);
    expect(command!.reason.value).toBe('Devolución pedido 12');
    expect(command!.operator.value).toBe('u-7');
    expect(command!.idempotencyKey?.value).toBe(orderReturnKey(ORDER_ID, 1));
  });
}

function refundKeyCases(): void {
  it('sin refundNo conserva la clave de hoy, la de un order.returned ya guardado', () => {
    expect(orderReturnKey(ORDER_ID, 3)).toBe(`order-return:${ORDER_ID}:3`);
    expect(orderReturnKey(ORDER_ID, 3, null)).toBe(`order-return:${ORDER_ID}:3`);
  });

  it('con refundNo usa la clave order-refund', () => {
    expect(orderReturnKey(ORDER_ID, 3, 2)).toBe(`order-refund:${ORDER_ID}:2:3`);
  });

  it('la clave más larga posible cabe en 64 caracteres', () => {
    expect(orderReturnKey(randomUUID(), 99999, 32767).length).toBeLessThanOrEqual(64);
    expect(orderReturnKey(randomUUID(), 99999).length).toBeLessThanOrEqual(64);
  });
}

function refundCases(): void {
  it('Two refunds of one line: dos devoluciones de la misma línea suman dos veces', async () => {
    const world = setup();
    const l1 = line(1);

    const first = await world.useCase.execute(input([l1], 1));
    const second = await world.useCase.execute(input([l1], 2));

    expect([first, second]).toEqual([{ created: 1 }, { created: 1 }]);
    expect(stored(world).map((c) => c.idempotencyKey?.value)).toEqual([
      `order-refund:${ORDER_ID}:1:1`,
      `order-refund:${ORDER_ID}:2:1`,
    ]);
  });

  it('Delivered twice by the engine: la misma devolución entregada dos veces suma una sola', async () => {
    const world = setup();
    const lines = [line(1)];

    await world.useCase.execute(input(lines, 1));
    const again = await world.useCase.execute(input(lines, 1));

    expect(again).toEqual({ created: 0 });
    expect(stored(world)).toHaveLength(1);
  });
}

function refundOldKeyCases(): void {
  it('un order.returned sin refundNo no choca con la devolución de la misma línea', async () => {
    const world = setup();
    const l1 = line(1);

    await world.useCase.execute(input([l1], 1));
    const closing = await world.useCase.execute(input([l1]));

    expect(closing).toEqual({ created: 1 });
  });
}

function linesCases(): void {
  it('una línea por comando, cada una con su clave', async () => {
    const world = setup();

    await world.useCase.execute(input([line(1), line(3)]));

    expect(stored(world).map((c) => c.idempotencyKey?.value)).toEqual([
      `order-return:${ORDER_ID}:1`,
      `order-return:${ORDER_ID}:3`,
    ]);
  });

  it('sin líneas no encola nada y no es un error', async () => {
    const world = setup();

    await expect(world.useCase.execute(input([]))).resolves.toEqual({ created: 0 });
    expect(stored(world)).toEqual([]);
  });
}

function switchedOffCases(): void {
  it('Type or variant switched off: sin «Devolución de cliente» usa «Ingreso»', async () => {
    const world = setup();
    await switchOff(world, 'CUSTOMER_RETURN');

    await world.useCase.execute(input([line(1)]));

    expect(stored(world).map((c) => c.typeCode.value)).toEqual(['RECEIVE']);
  });

  it('Type or variant switched off: no mira si la variante está activa', async () => {
    const world = setup();

    // La variante no está registrada en ningún lado: el caso de uso no la consulta.
    await expect(world.useCase.execute(input([line(1)]))).resolves.toEqual({ created: 1 });
  });
}

function repeatedCases(): void {
  it('Delivered twice by the engine: repetir la entrega no suma dos veces', async () => {
    const world = setup();
    const lines = [line(1), line(2)];

    await world.useCase.execute(input(lines));
    const again = await world.useCase.execute(input(lines));

    expect(again).toEqual({ created: 0 });
    expect(stored(world)).toHaveLength(2);
  });

  it('repetir la entrega con el tipo desactivado entre medio no suma dos veces ni lanza', async () => {
    const world = setup();
    const lines = [line(1), line(2)];
    await world.useCase.execute(input(lines));
    await switchOff(world, 'CUSTOMER_RETURN');

    await expect(world.useCase.execute(input(lines))).resolves.toEqual({ created: 0 });

    expect(stored(world).map((c) => c.typeCode.value)).toEqual([
      'CUSTOMER_RETURN',
      'CUSTOMER_RETURN',
    ]);
  });
}

function partialCases(): void {
  it('un conflicto de clave de otra línea ya encolada no frena a las demás', async () => {
    const world = setup();
    const [l1, l2] = [line(1), line(2)];
    await world.useCase.execute(input([l1]));
    await switchOff(world, 'CUSTOMER_RETURN');

    const result = await world.useCase.execute(input([l1, l2]));

    expect(result).toEqual({ created: 1 });
    expect(stored(world)).toHaveLength(2);
  });
}

function failureCases(): void {
  it('una línea se encola mientras la otra falla: al reintentar, cada una una vez', async () => {
    const world = setup();
    const lines = [line(1), line(2)];
    world.commands.failingKey = orderReturnKey(ORDER_ID, 1);

    await expect(world.useCase.execute(input(lines))).rejects.toThrow('base caída');
    expect(stored(world).map((c) => c.idempotencyKey?.value)).toEqual([
      orderReturnKey(ORDER_ID, 2),
    ]);

    world.commands.failingKey = null;
    await expect(world.useCase.execute(input(lines))).resolves.toEqual({ created: 1 });
    expect(stored(world)).toHaveLength(2);
  });

  it('solo IdempotencyConflictError cuenta como «ya encolado»: otro error sube', async () => {
    const world = setup();
    world.commands.failingKey = orderReturnKey(ORDER_ID, 1);

    await expect(world.useCase.execute(input([line(1)]))).rejects.not.toBeInstanceOf(
      IdempotencyConflictError
    );
  });
}

describe('EnqueueOrderReturnUseCase', () => {
  describe('ingreso por devolución', enqueueCases);
  describe('clave por devolución', refundKeyCases);
  describe('devoluciones de pares', refundCases);
  describe('devoluciones de pares y order.returned', refundOldKeyCases);
  describe('líneas', linesCases);
  describe('tipo desactivado', switchedOffCases);
  describe('entrega repetida', repeatedCases);
  describe('entrega repetida a medias', partialCases);
  describe('fallos', failureCases);
});
