import { StockLevel } from '../domain/entities/stock-level.entity.js';
import { StockMovement } from '../domain/entities/stock-movement.entity.js';
import { CommandId, MovementId, VariantId } from '../domain/value-objects/ids.vo.js';
import {
  Location,
  Operator,
  Reason,
  ReorderLevel,
} from '../domain/value-objects/stock-values.vo.js';
import { TypeCode } from '../domain/value-objects/type-values.vo.js';
import { InMemoryVariantLookup } from './fakes.js';
import { InMemoryStockQuery } from './in-memory-stock-query.js';
import { stockQueryContract, type QueryWorld, type VariantInfo } from './stock-query.contract.js';
import { variantLookupContract } from './variant-lookup.contract.js';
import { InMemoryStockCommandsRepository } from './in-memory-stock-commands.repository.js';
import { InMemoryStockLevelsRepository } from './in-memory-stock-levels.repository.js';
import { InMemoryStockStore } from './in-memory-stock-store.js';
import { stockCommandsRepositoryContract } from './stock-commands-repository.contract.js';
import { InMemoryStockProcessing } from './in-memory-stock-processing.js';
import {
  type ProcessingWorld,
  reservationProcessingContract,
  stockCommandProcessingContract,
} from './stock-command-processing.contract.js';
import { stockLevelsRepositoryContract } from './stock-levels-repository.contract.js';
import { InMemoryReservationCommands } from './in-memory-reservation-commands.repository.js';
import { reservationCommandsRepositoryContract } from './reservation-commands-repository.contract.js';
import { InMemoryStockReservations } from './in-memory-stock-reservations.js';
import { stockReservationsRepositoryContract } from './stock-reservations-repository.contract.js';
import { StockReservation } from '../domain/entities/stock-reservation.entity.js';

const newVariant = async (): Promise<VariantId> => VariantId.generate();

stockCommandsRepositoryContract('fake en memoria', () => {
  const store = new InMemoryStockStore();
  return {
    commands: new InMemoryStockCommandsRepository(store),
    reservations: new InMemoryReservationCommands(store),
    newVariant,
  };
});

stockLevelsRepositoryContract('fake en memoria', () => ({
  levels: new InMemoryStockLevelsRepository(new InMemoryStockStore()),
  newVariant,
}));

interface Queued {
  seq: number;
  status: string;
  variantId: VariantId;
  pending: { type: string; key: string | null; units: number };
}

// Los comandos de los dos grupos del almacén, con lo que el contrato compara.
const queuedIn = (store: InMemoryStockStore): Queued[] => [
  ...[...store.commands.values()].map((c) => ({
    ...{ seq: c.seq as number, status: c.status, variantId: c.variantId },
    pending: { type: c.type, key: c.idempotencyKey?.value ?? null, units: c.quantity.units },
  })),
  ...[...store.reservationCommands.values()].map((c) => ({
    ...{ seq: c.seq as number, status: c.status, variantId: c.variantId },
    pending: { type: c.type, key: c.idempotencyKey.value, units: c.units.units },
  })),
];

const pendingIn = (store: InMemoryStockStore, variantId: VariantId) =>
  queuedIn(store)
    .filter((c) => c.status === 'PENDING' && c.variantId.equals(variantId))
    .sort((a, b) => a.seq - b.seq)
    .map((c) => c.pending);

reservationCommandsRepositoryContract('fake en memoria', () => {
  const store = new InMemoryStockStore();
  return {
    commands: new InMemoryReservationCommands(store),
    movements: new InMemoryStockCommandsRepository(store),
    newVariant,
    pendingOf: async (variantId) => pendingIn(store, variantId),
    rejectCommand: async (key, reason, at) => {
      const all = [...store.reservationCommands.values()];
      all.find((command) => command.idempotencyKey.value === key)?.reject(reason, at);
    },
    stateOf: async (key) => {
      const found = [...store.reservationCommands.values()].find(
        (command) => command.idempotencyKey.value === key
      );
      if (!found) return null;
      const { status, rejectReason, attempts } = found.snapshot;
      return { status, rejectReason, attempts };
    },
  };
});

stockReservationsRepositoryContract('fake en memoria', () => {
  const store = new InMemoryStockStore();
  const copy = (reservation: StockReservation) =>
    StockReservation.restore({ ...reservation.snapshot });
  return {
    reservations: new InMemoryStockReservations(store),
    commands: new InMemoryReservationCommands(store),
    newVariant,
    seed: async (reservation) =>
      void store.reservations.set(reservation.id.value, copy(reservation)),
    rowOf: async (id) => {
      const found = store.reservations.get(id);
      return found ? copy(found) : null;
    },
    setExpiryState: async (id, expireAttempts, expireRetryAt) => {
      const found = store.reservations.get(id) as StockReservation;
      const props = { ...found.snapshot, expireAttempts, expireRetryAt };
      store.reservations.set(id, StockReservation.restore(props));
    },
    rejectCommand: async (key, reason, at) => {
      const all = [...store.reservationCommands.values()];
      all.find((command) => command.idempotencyKey.value === key)?.reject(reason, at);
    },
  };
});

// Los eventos guardados con ese id de agregado: la variante (stock) o la reserva.
const publishedFor = (store: InMemoryStockStore, aggregateId: string) =>
  store.published
    .filter((event) => event.aggregateId === aggregateId)
    .map((event) => ({ type: event.type, payload: { ...event.toPayload() } }));

const processingWorld = (store: InMemoryStockStore): ProcessingWorld => ({
  commands: new InMemoryStockCommandsRepository(store),
  levels: new InMemoryStockLevelsRepository(store),
  processing: new InMemoryStockProcessing(store),
  newVariant,
  movementsOf: async (variantId) =>
    store.movements.filter((movement) => movement.variantId.equals(variantId)),
  eventsOf: async (variantId) => publishedFor(store, variantId.value),
});

stockCommandProcessingContract('fake en memoria', () => processingWorld(new InMemoryStockStore()));

const levelIn = (store: InMemoryStockStore, variantId: VariantId) => {
  const level = store.levels.get(variantId.value);
  return level ? { onHand: level.onHand, reserved: level.reserved } : null;
};

const setLevelIn = (
  store: InMemoryStockStore,
  variantId: VariantId,
  [onHand, reserved]: number[]
) => {
  const level = StockLevel.restore({
    ...{ variantId, onHand: onHand as number, reserved: reserved as number },
    ...{ location: null, reorderLevel: ReorderLevel.of(0) },
  });
  store.levels.set(variantId.value, level);
};

const copyReservation = (reservation: StockReservation) =>
  StockReservation.restore({ ...reservation.snapshot });

// Rompe el registro de los agotados en el almacén; devuelve la función que lo arregla.
const breakExhaustion = (store: InMemoryStockStore) => {
  store.failExhaustionRecording = true;
  return async () => {
    store.failExhaustionRecording = false;
  };
};

reservationProcessingContract('fake en memoria', () => {
  const store = new InMemoryStockStore();
  return {
    ...processingWorld(store),
    reservationCommands: new InMemoryReservationCommands(store),
    seedReservation: async (reservation) =>
      void store.reservations.set(reservation.id.value, copyReservation(reservation)),
    reservationOf: async (id) => {
      const found = store.reservations.get(id);
      return found ? copyReservation(found) : null;
    },
    levelOf: async (variantId) => levelIn(store, variantId),
    setLevel: async (variantId, onHand, reserved) =>
      setLevelIn(store, variantId, [onHand, reserved]),
    eventsOfAggregate: async (id) => publishedFor(store, id),
    deactivateType: async () => undefined,
    resolveCommand: async (commandId) =>
      store.reservationCommands.get(commandId)?.apply(null, new Date()),
    breakExhaustionRecording: async () => breakExhaustion(store),
  };
});

variantLookupContract('doble en memoria', () => {
  const port = new InMemoryVariantLookup();
  return {
    port,
    newVariant: async (active) => {
      const id = VariantId.generate();
      port.add(id, active);
      return id;
    },
  };
});

type Store = InMemoryStockStore;
type LevelInput = Parameters<QueryWorld['setLevel']>[1];
type MovementInput = Parameters<QueryWorld['addMovement']>[1];

const addVariant = (store: Store, info: VariantInfo): VariantId => {
  const id = VariantId.generate();
  store.variants.set(id.value, {
    sku: info.sku,
    productName: info.productName,
    size: info.size ?? '38',
    color: info.color ?? null,
    active: info.active ?? true,
  });
  return id;
};

const addLevel = (store: Store, variantId: VariantId, level: LevelInput): void => {
  store.levels.set(
    variantId.value,
    StockLevel.restore({
      variantId,
      onHand: level.onHand,
      reserved: level.reserved ?? 0,
      location: level.location ? Location.of(level.location) : null,
      reorderLevel: ReorderLevel.of(level.reorderLevel ?? 0),
    })
  );
};

const addMovement = (store: Store, variantId: VariantId, movement: MovementInput): void => {
  store.movements.push(
    StockMovement.restore({
      id: MovementId.generate(),
      variantId,
      commandId: CommandId.generate(),
      type: movement.type,
      typeCode: TypeCode.of(movement.typeCode ?? movement.type),
      delta: movement.delta,
      balanceAfter: movement.balanceAfter ?? 0,
      reason: Reason.of('Prueba de contrato'),
      operator: Operator.of('u-1'),
      occurredAt: movement.occurredAt,
    })
  );
};

stockQueryContract('fake en memoria', () => {
  const store = new InMemoryStockStore();
  return {
    query: new InMemoryStockQuery(store),
    newVariant: async (info) => addVariant(store, info),
    setLevel: async (variantId, level) => addLevel(store, variantId, level),
    addMovement: async (variantId, movement) => addMovement(store, variantId, movement),
  };
});
