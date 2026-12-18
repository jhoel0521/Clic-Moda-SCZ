import { toOrderResult } from '../../application/dtos/order.dtos.js';
import type { OrderStatus } from '../../domain/value-objects/order-values.js';
import { dispatchDataOf } from '../../application/support/dispatch-data.js';
import { toStaffOrderView } from '../../application/support/staff-order-view.js';
import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { OpenRefundUseCase } from '../../application/use-cases/open-refund.use-case.js';
import { SettleRefundUseCase } from '../../application/use-cases/settle-refund.use-case.js';
import { FakeOrderReservations } from '../../testing/fake-order-reservations.js';
import { InMemoryOrdersRepository } from '../../testing/in-memory-orders.repository.js';
import { InMemoryOrdersStore } from '../../testing/in-memory-orders-store.js';
import { BASE_TIME, ORDER_ID, orderIn, refundOf, STAFF_ID } from '../../testing/order-builders.js';
import {
  createStatusCode,
  noteSchema,
  openRefundSchema,
  problemSchema,
  reopenRefundSchema,
  returnSchema,
  setDeliverySchema,
  settleRefundSchema,
  stepBackSchema,
  trackingSchema,
  voidRefundSchema,
} from './orders.dto.js';

const staff = (status: OrderStatus, replayed: boolean) => ({
  order: { status, id: 'x', code: 'A-0001', lines: [] },
  replayed,
});
const web = (status: OrderStatus, replayed: boolean) => ({
  order: { status, id: 'x', code: 'B-0001', totalCents: 0 },
  replayed,
});

describe('createStatusCode', () => {
  it.each(['RESERVING', 'CONFIRMING'] as const)('da 202 con el pedido en %s', (status) => {
    expect(createStatusCode(staff(status, false))).toBe(202);
    expect(createStatusCode(staff(status, true))).toBe(202);
    expect(createStatusCode(web(status, false))).toBe(202);
    expect(createStatusCode(web(status, true))).toBe(202);
  });

  it('da 200 al repetir una clave con el pedido estable, del personal o web', () => {
    expect(createStatusCode(staff('RESERVED', true))).toBe(200);
    expect(createStatusCode(web('REJECTED', true))).toBe(200);
  });

  it('da 201 al crear un pedido estable, del personal o web', () => {
    expect(createStatusCode(staff('RESERVED', false))).toBe(201);
    expect(createStatusCode(web('RESERVED', false))).toBe(201);
    expect(createStatusCode(web('REJECTED', false))).toBe(201);
  });
});

function viewCases(): void {
  it('LK Order read by the team: la respuesta del personal no trae el código de enlace', () => {
    const order = orderIn('RESERVED', ['ACTIVE'], { source: 'WEB' });
    const result = toOrderResult(order, []);
    const contact = {
      customerPhone: '+59170000001',
      customerName: null,
      dispatch: dispatchDataOf(order),
    };
    const parts = { contact, dispatch: contact.dispatch, described: new Map(), shelves: new Map() };

    const response = toStaffOrderView(result, { ...parts, restock: [], refunds: [] });

    expect(result.linkCode).toBe(order.linkCode.value);
    expect(response).not.toHaveProperty('linkCode');
    expect(JSON.stringify(response)).not.toContain(order.linkCode.value);
  });
}

function setDeliveryCases(): void {
  it('un campo que no llega queda undefined, no null, y uno null llega null', () => {
    const parsed = setDeliverySchema.parse({ deliveryMode: 'TERMINAL', city: null });

    expect(parsed.address).toBeUndefined();
    expect(parsed.recipientName).toBeUndefined();
    expect(parsed.city).toBeNull();
    expect(parsed.pickupAt).toBeUndefined();
  });

  it('un campo que no es texto no pasa la forma', () => {
    expect(setDeliverySchema.safeParse({ deliveryMode: 'PICKUP', address: 5 }).success).toBe(false);
  });
}

function shapeCases(): void {
  it('un cuerpo vacío pasa en volver, problema y devolución, y lo que falta llega undefined', () => {
    for (const schema of [stepBackSchema, problemSchema, returnSchema]) {
      expect(schema.safeParse({}).success).toBe(true);
    }
    expect(returnSchema.parse({}).restockLines).toBeUndefined();
    expect(stepBackSchema.parse({}).from).toBeUndefined();
  });

  it('restockLines acepta una lista de números y rechaza texto', () => {
    expect(returnSchema.safeParse({ restockLines: [1, 2] }).success).toBe(true);
    expect(returnSchema.safeParse({ restockLines: ['1'] }).success).toBe(false);
  });
}

function textCases(): void {
  it('un cuerpo vacío falla en nota y guía, y null o texto pasan', () => {
    expect(noteSchema.safeParse({}).success).toBe(false);
    expect(trackingSchema.safeParse({}).success).toBe(false);
    expect(noteSchema.safeParse({ note: null }).success).toBe(true);
    expect(trackingSchema.safeParse({ tracking: 'TB-88123' }).success).toBe(true);
    expect(noteSchema.safeParse({ note: 5 }).success).toBe(false);
  });
}

// Los casos de uso de abrir y registrar sobre un pedido pagado con la devolución 1 por devolver.
function refundWorld() {
  const store = new InMemoryOrdersStore();
  const clock = new FakeClock(BASE_TIME);
  const orders = new InMemoryOrdersRepository(store);
  const reservations = new FakeOrderReservations(clock);
  const order = orderIn('PAID', ['SOLD', 'SOLD'], { paid: true, refunds: [refundOf()] });
  store.orders.set(order.id, order);
  const open = new OpenRefundUseCase(orders, reservations, clock);
  return { open, settle: new SettleRefundUseCase(orders, reservations, clock) };
}

async function fieldsOf(promise: Promise<unknown>): Promise<string[]> {
  const error = await promise.catch((caught) => caught);
  expect(error).toBeInstanceOf(FieldValidationError);
  return (error as FieldValidationError).issues.map((issue) => issue.field);
}

function refundShapeCases(): void {
  it('un cuerpo vacío pasa la forma en las cuatro rutas, y lo que falta llega undefined', () => {
    const schemas = [openRefundSchema, settleRefundSchema, reopenRefundSchema, voidRefundSchema];
    for (const schema of schemas) expect(schema.safeParse({}).success).toBe(true);
    expect(openRefundSchema.parse({}).kind).toBeUndefined();
    expect(settleRefundSchema.parse({}).key).toBeUndefined();
  });

  it('una línea sin units pasa la forma; un monto con decimales también', () => {
    expect(openRefundSchema.safeParse({ lines: [{ lineNo: 1, restock: true }] }).success).toBe(
      true
    );
    expect(openRefundSchema.safeParse({ lines: [{ lineNo: null }] }).success).toBe(true);
    expect(settleRefundSchema.safeParse({ amountCents: 2500.5 }).success).toBe(true);
  });

  it('un monto en texto, un no en texto o un restock en texto es 400', () => {
    expect(openRefundSchema.safeParse({ amountCents: '28000' }).success).toBe(false);
    expect(openRefundSchema.safeParse({ no: '1' }).success).toBe(false);
    expect(openRefundSchema.safeParse({ lines: [{ restock: 'sí' }] }).success).toBe(false);
    expect(settleRefundSchema.safeParse({ amountCents: '28000' }).success).toBe(false);
    expect(reopenRefundSchema.safeParse({ at: 1 }).success).toBe(false);
    expect(voidRefundSchema.safeParse({ key: 5 }).success).toBe(false);
  });
}

function refundUseCaseCases(): void {
  it('un cuerpo vacío pasa la forma y lo rechaza el caso de uso con 422', async () => {
    const world = refundWorld();
    const base = { orderId: ORDER_ID, by: STAFF_ID };

    const opened = world.open.execute({ ...openRefundSchema.parse({}), ...base });
    const settled = world.settle.execute({ ...settleRefundSchema.parse({}), ...base, no: '1' });

    expect(await fieldsOf(opened)).toEqual(['kind', 'no']);
    expect(await fieldsOf(settled)).toEqual(['key', 'amountCents', 'method']);
  });

  it('una línea sin units pasa la forma y la rechaza el caso de uso con 422 en lines', async () => {
    const world = refundWorld();
    const lines = [{ lineNo: 1, restock: false }];
    const body = openRefundSchema.parse({ no: 2, kind: 'PAIRS', lines });

    const opened = world.open.execute({ ...body, orderId: ORDER_ID, by: STAFF_ID });

    expect(await fieldsOf(opened)).toEqual(['lines']);
  });
}

describe('esquemas y respuesta del personal', () => {
  viewCases();
  setDeliveryCases();
  shapeCases();
  textCases();
});

describe('esquemas de las devoluciones', () => {
  refundShapeCases();
  refundUseCaseCases();
});
