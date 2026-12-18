import type { Order } from '../domain/entities/order.entity.js';
import type { DeliveryLogEntry } from '../domain/entities/order-reconcile.js';
import { DeliveryAddress } from '../domain/value-objects/delivery-address.vo.js';
import { DestinationCity } from '../domain/value-objects/destination-city.vo.js';
import {
  DispatchText,
  NOTE_MAX,
  RECIPIENT_NAME_MAX,
  TRACKING_MAX,
} from '../domain/value-objects/dispatch-text.vo.js';
import { PickupTime } from '../domain/value-objects/pickup-time.vo.js';
import { RecipientPhone } from '../domain/value-objects/recipient-phone.vo.js';
import { at, BASE_TIME, STAFF_ID } from './order-builders.js';
import { seeded, type OrdersWorld } from './orders-repository.contract.js';

// Lo que el contrato pide además de `OrdersWorld`: el historial de entrega guardado de un pedido, en el
// orden en que se anotó (`order_delivery_log` por `id`, o el falso por orden de llegada).
export interface HistoryWorld extends OrdersWorld {
  logOf(orderId: string): Promise<DeliveryLogEntry[]>;
}
type Factory = () => Promise<HistoryWorld> | HistoryWorld;

const OTHER_ID = '44444444-4444-4444-8444-444444444444';
const CITY = DestinationCity.parse('Cochabamba') as DestinationCity;
const NAME = DispatchText.parse('Luis Rojas', RECIPIENT_NAME_MAX) as DispatchText;
const PHONE = RecipientPhone.parse('+59171234567') as RecipientPhone;
const NOTE = DispatchText.parse('Llamar antes', NOTE_MAX) as DispatchText;
const TRACK = DispatchText.parse('GUIA-1', TRACKING_MAX) as DispatchText;
const ADDRESS = DeliveryAddress.parse('Calle Sucre 123, Equipetrol') as DeliveryAddress;
// Las 15:00 de La Paz del día siguiente, dentro del horario y del plazo.
const APPOINTMENT = new Date('2026-12-03T19:00:00.000Z');
// «Salió» con milisegundo: «volver un paso» compara la hora exacta, así que no se puede redondear.
const SENT_AT = new Date(at(180).getTime() + 123);

const TERMINAL = {
  ...{ mode: 'TERMINAL' as const, city: CITY },
  ...{ recipientName: NAME, recipientPhone: PHONE },
};

async function paid(world: HistoryWorld): Promise<Order> {
  return seeded(world, 'PAID', { customerId: await world.newCustomer() });
}

const read = async (world: HistoryWorld, order: Order): Promise<Order> =>
  (await world.orders.findById(order.id)) as Order;

const kindsOf = async (world: HistoryWorld, order: Order): Promise<string[]> =>
  (await world.logOf(order.id)).map((entry) => entry.kind);

// Un pedido por terminal ya preparado y en camino, con su nota y su guía.
async function onTheRoad(world: HistoryWorld): Promise<Order> {
  const order = await paid(world);
  const run = (fn: (o: Order) => unknown, now: Date) => world.orders.modify(order.id, fn, now);
  await run((o) => o.setDelivery(TERMINAL, STAFF_ID, at(60)), at(60));
  await run((o) => o.markPrepared(STAFF_ID, at(120)), at(120));
  await run((o) => o.markSent(OTHER_ID, SENT_AT), SENT_AT);
  await run((o) => [o.setNote(NOTE, at(190)), o.setTracking(TRACK, at(200))], at(200));
  return order;
}

function fieldCases(make: Factory): void {
  it('cada dato de la entrega, «salió», la nota y la guía vuelven igual', async () => {
    const world = await make();
    const found = await read(world, await onTheRoad(world));

    expect(found.snapshot()).toMatchObject({
      ...{ deliveryMode: 'TERMINAL', deliveryCity: 'Cochabamba', recipientName: 'Luis Rojas' },
      ...{ recipientPhone: '+59171234567', deliveryStatus: 'SENT', tracking: 'GUIA-1' },
      ...{ sentAt: SENT_AT, sentBy: OTHER_ID, warehouseNote: 'Llamar antes', pickupAt: null },
    });
  });

  it('la cita se guarda con su hora y se borra al pasar a domicilio', async () => {
    const world = await make();
    const order = await paid(world);
    const pickupAt = PickupTime.parse(APPOINTMENT, BASE_TIME) as PickupTime;
    const modify = (fn: (o: Order) => unknown) => world.orders.modify(order.id, fn, at(60));
    await modify((o) => o.setDelivery({ mode: 'PICKUP', pickupAt }, STAFF_ID, at(60)));
    expect((await read(world, order)).pickupAt).toEqual(APPOINTMENT);

    await modify((o) => o.setDelivery({ mode: 'DELIVERY', address: ADDRESS }, STAFF_ID, at(61)));
    expect((await read(world, order)).pickupAt).toBeNull();
  });
}

function problemCases(make: Factory): void {
  it('el problema y el cierre con devolución vuelven iguales y publican order.returned', async () => {
    const world = await make();
    const order = await paid(world);
    const modify = (fn: (o: Order) => unknown) => world.orders.modify(order.id, fn, at(60));
    await modify((o) => o.reportProblem({ kind: 'OTHER', note: NOTE }, STAFF_ID, at(60)));
    expect((await read(world, order)).snapshot()).toMatchObject({
      ...{ problemKind: 'OTHER', problemNote: 'Llamar antes', problemAt: at(60) },
      problemBy: STAFF_ID,
    });

    const input = { reason: 'OTHER' as const, note: NOTE, restockLines: [1] };
    await modify((o) => o.returnOrder(input, OTHER_ID, at(90)));
    expect((await read(world, order)).snapshot()).toMatchObject({
      ...{ deliveryStatus: 'RETURNED', returnedAt: at(90), returnedBy: OTHER_ID },
      ...{ returnReason: 'OTHER', returnNote: 'Llamar antes', returnedLines: [1] },
      ...{ problemKind: null, problemNote: null, problemAt: null, problemBy: null },
    });
    expect((await world.eventsOf(order.id)).map((e) => e.type)).toContain('order.returned');
  });
}

function logCases(make: Factory): void {
  it('el historial guarda cada cambio real con su persona y su hora, en orden', async () => {
    const world = await make();
    const order = await onTheRoad(world);

    expect(await kindsOf(world, order)).toEqual(['DELIVERY_CHANGED', 'PREPARED', 'SENT']);
    const [changed, prepared, sent] = await world.logOf(order.id);
    expect(changed).toEqual({
      ...{ kind: 'DELIVERY_CHANGED', by: STAFF_ID, at: at(60) },
      detail: 'mode,city,recipientName,recipientPhone',
    });
    expect([prepared?.by, prepared?.at]).toEqual([STAFF_ID, at(120)]);
    expect([sent?.by, sent?.at, sent?.detail]).toEqual([OTHER_ID, SENT_AT, null]);
  });

  it('repetir un paso o guardar lo mismo no anota nada', async () => {
    const world = await make();
    const order = await paid(world);
    const prepare = () =>
      world.orders.modify(order.id, (o) => o.markPrepared(STAFF_ID, at(60)), at(60));
    await prepare();
    await prepare();

    expect(await kindsOf(world, order)).toEqual(['PREPARED']);
  });
}

function atomicCases(make: Factory): void {
  it('si fn lanza no queda ni el paso ni el historial', async () => {
    const world = await make();
    const order = await paid(world);
    const fails = world.orders.modify(
      order.id,
      (o) => {
        o.markPrepared(STAFF_ID, at(60));
        throw new Error('fn falla');
      },
      at(60)
    );

    await expect(fails).rejects.toThrow('fn falla');
    expect((await read(world, order)).deliveryStatus).toBe('PENDING');
    expect(await world.logOf(order.id)).toEqual([]);
  });
}

function concurrentCases(make: Factory): void {
  it('«entregado» a la vez deja una sola entrada de historial', async () => {
    const world = await make();
    const order = await paid(world);
    await world.orders.modify(order.id, (o) => o.markPrepared(STAFF_ID, at(60)), at(60));
    const deliver = (by: string) =>
      world.orders.modify(order.id, (o) => o.markDelivered(by, at(120)), at(120));
    await Promise.all([deliver(STAFF_ID), deliver(OTHER_ID)]);

    expect(await kindsOf(world, order)).toEqual(['PREPARED', 'DELIVERED']);
  });
}

// Contrato de los datos de despacho y del historial de entrega de `OrdersRepository` (D2, D7): lo
// cumplen el fake y la implementación con Postgres.
export function ordersDispatchContract(label: string, make: Factory): void {
  describe(`OrdersRepository, despacho e historial (${label})`, () => {
    fieldCases(make);
    problemCases(make);
    logCases(make);
    atomicCases(make);
    concurrentCases(make);
  });
}
