import { randomUUID } from 'node:crypto';
import type { OrderHistoryReader } from '../domain/order-history.reader.port.js';
import type { DeliveryLogKind } from '../domain/value-objects/order-values.js';
import { at } from './order-builders.js';

// El mundo del contrato: el lector y la forma de sembrar personas, pedidos y anotaciones.
export interface HistoryReaderWorld {
  reader: OrderHistoryReader;
  // Una persona del personal con su nombre; devuelve su id.
  staff(name: string): Promise<string>;
  // Un pedido pagado a `at` por `by` (null si no se anotó quién); devuelve su id.
  paidOrder(paid: { at: Date; by: string | null }): Promise<string>;
  // Un pedido sin pago.
  unpaidOrder(): Promise<string>;
  // Una anotación del historial, sembrada en el orden de las llamadas.
  log(entry: LogSpec): Promise<void>;
}
type Factory = () => Promise<HistoryReaderWorld> | HistoryReaderWorld;

export interface LogSpec {
  orderId: string;
  kind: DeliveryLogKind;
  detail?: string | null;
  by: string;
  at: Date;
}

const pair = (item: { kind: string; by: string }): string[] => [item.kind, item.by];

function orderCases(make: Factory): void {
  it('trae el pago y cada cambio, del más nuevo al más viejo, con el nombre de cada persona', async () => {
    const world = await make();
    const [ana, luis] = [await world.staff('Ana'), await world.staff('Luis')];
    const orderId = await world.paidOrder({ at: at(0), by: ana });
    await world.log({ orderId, kind: 'PREPARED', by: ana, at: at(60) });
    await world.log({ orderId, kind: 'STEP_BACK', detail: 'PREPARED', by: luis, at: at(120) });
    await world.log({ orderId, kind: 'PREPARED', by: ana, at: at(180) });
    const items = await world.reader.read(orderId);

    expect(items.map(pair)).toEqual([
      ...[
        ['PREPARED', 'Ana'],
        ['STEP_BACK', 'Luis'],
        ['PREPARED', 'Ana'],
        ['PAID', 'Ana'],
      ],
    ]);
    expect(items[1]).toEqual({ kind: 'STEP_BACK', detail: 'PREPARED', by: 'Luis', at: at(120) });
    expect(items[3]).toEqual({ kind: 'PAID', detail: null, by: 'Ana', at: at(0) });
  });
}

function tieCases(make: Factory): void {
  it('con la misma hora, la anotación posterior va primero y el pago al final', async () => {
    const world = await make();
    const ana = await world.staff('Ana');
    const orderId = await world.paidOrder({ at: at(60), by: ana });
    await world.log({ orderId, kind: 'PREPARED', by: ana, at: at(60) });
    await world.log({ orderId, kind: 'STEP_BACK', detail: 'PREPARED', by: ana, at: at(60) });

    const items = await world.reader.read(orderId);

    expect(items.map((item) => item.kind)).toEqual(['STEP_BACK', 'PREPARED', 'PAID']);
  });

  it('la hora conserva el milisegundo', async () => {
    const world = await make();
    const ana = await world.staff('Ana');
    const orderId = await world.paidOrder({ at: at(0), by: ana });
    const exact = new Date(at(60).getTime() + 123);
    await world.log({ orderId, kind: 'SENT', by: ana, at: exact });

    expect((await world.reader.read(orderId))[0]?.at.getTime()).toBe(exact.getTime());
  });
}

function nameCases(make: Factory): void {
  it('una persona que ya no existe sale como «Personal»', async () => {
    const world = await make();
    const orderId = await world.paidOrder({ at: at(0), by: await world.staff('Ana') });
    await world.log({ orderId, kind: 'PREPARED', by: randomUUID(), at: at(60) });

    const items = await world.reader.read(orderId);

    expect(items.map(pair)).toEqual([
      ['PREPARED', 'Personal'],
      ['PAID', 'Ana'],
    ]);
  });

  it('un pago sin la persona que lo anotó sale con «Personal»', async () => {
    const world = await make();
    const orderId = await world.paidOrder({ at: at(0), by: null });

    expect((await world.reader.read(orderId)).map(pair)).toEqual([['PAID', 'Personal']]);
  });
}

function scopeCases(make: Factory): void {
  it('un pedido sin pago ni cambios da una lista vacía', async () => {
    const world = await make();

    expect(await world.reader.read(await world.unpaidOrder())).toEqual([]);
  });

  it('un pedido sin pago con un cambio de modalidad trae solo ese cambio', async () => {
    const world = await make();
    const orderId = await world.unpaidOrder();
    const entry = { orderId, kind: 'DELIVERY_CHANGED' as const, detail: 'mode', at: at(5) };
    await world.log({ ...entry, by: await world.staff('Ana') });

    expect((await world.reader.read(orderId)).map(pair)).toEqual([['DELIVERY_CHANGED', 'Ana']]);
  });

  it('no mezcla los pedidos y un id que no es uuid da una lista vacía', async () => {
    const world = await make();
    const ana = await world.staff('Ana');
    const [first, second] = [await world.unpaidOrder(), await world.unpaidOrder()];
    const detail = 'OTHER: No contesta';
    await world.log({ orderId: first, kind: 'PROBLEM', detail, by: ana, at: at(1) });

    expect(await world.reader.read(second)).toEqual([]);
    expect(await world.reader.read('no-es-un-uuid')).toEqual([]);
  });
}

// Contrato de `OrderHistoryReader` (D2, D3): lo cumplen el fake y el lector con Postgres.
export function orderHistoryReaderContract(label: string, make: Factory): void {
  describe(`OrderHistoryReader (${label})`, () => {
    orderCases(make);
    tieCases(make);
    nameCases(make);
    scopeCases(make);
  });
}
