import { FakeLineDescriptions } from '../../testing/fake-line-descriptions.js';
import { InMemoryOrderDeskReader } from '../../testing/in-memory-order-desk.reader.js';
import { at, deskOrder, type DeskOrderSpec } from '../../testing/order-desk.reader.contract.js';
import { DescribeOrderLinesUseCase } from './describe-order-lines.use-case.js';
import { FindChatOrderUseCase } from './find-chat-order.use-case.js';
import { ListChatOrdersUseCase } from './list-chat-orders.use-case.js';

const PHONE = '+59171234567';
const OTHER = '+59170000002';
const FORBIDDEN = [
  ...['id', 'number', 'phone', 'name', 'customerId', 'customerPhone', 'customerName'],
  ...['recipientName', 'deliveryAddress', 'photo', 'ref', 'linkCode'],
];

function setup() {
  const reader = new InMemoryOrderDeskReader();
  const describe = new DescribeOrderLinesUseCase(new FakeLineDescriptions());
  return {
    reader,
    find: new FindChatOrderUseCase(reader, describe),
    list: new ListChatOrdersUseCase(reader, describe),
  };
}
type World = ReturnType<typeof setup>;

const seed = (world: World, over: Partial<DeskOrderSpec> = {}) =>
  world.reader.seed(deskOrder(over));

const keysOf = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.flatMap(keysOf);
  if (value === null || typeof value !== 'object' || value instanceof Date) return [];
  return Object.entries(value).flatMap(([key, inner]) => [key, ...keysOf(inner)]);
};

function findCases(): void {
  // ST «Her order by code», lado de `orders`
  it('encuentra su pedido con un código escrito con soltura', async () => {
    const world = setup();
    await seed(world);

    const found = await world.find.execute({ code: 'a1', phone: PHONE });

    expect(found).toMatchObject({ code: 'A-0001', status: 'RESERVED', totalCents: 28000 });
    expect(found?.lines[0]).toMatchObject({ sku: 'SAN-37', units: 1, priceCents: 28000 });
  });
}

function otherPhoneCases(): void {
  // ST «Someone else's order»
  it('un pedido de otro teléfono, uno que no existe y un código mal escrito dan nulo', async () => {
    const world = setup();
    await seed(world, { customer: { phone: OTHER, name: null } });

    expect(await world.find.execute({ code: 'A-0001', phone: PHONE })).toBeNull();
    expect(await world.find.execute({ code: 'A-0099', phone: PHONE })).toBeNull();
    expect(await world.find.execute({ code: 'hola', phone: PHONE })).toBeNull();
  });

  it('también encuentra un pedido hecho por el agente', async () => {
    const world = setup();
    await seed(world, { source: 'AGENT' });

    expect(await world.find.execute({ code: 'A-0001', phone: PHONE })).not.toBeNull();
  });

  it('un teléfono que solo contiene los dígitos del otro no encuentra el pedido', async () => {
    const world = setup();
    await seed(world);

    expect(await world.find.execute({ code: 'A-0001', phone: '+5917123456' })).toBeNull();
  });
}

const statuses = (found: { status: string }[]): string[] => found.map((order) => order.status);

function listCases(): void {
  // ST «Two orders of the chat», lado de `orders`
  it('devuelve los pedidos del teléfono, el más nuevo primero, sin los de otro', async () => {
    const world = setup();
    await seed(world, { status: 'PAID', createdAt: at(1) });
    await seed(world, { status: 'RESERVED', createdAt: at(2) });
    await seed(world, { customer: { phone: OTHER, name: null }, createdAt: at(3) });

    const orders = await world.list.execute({ phone: PHONE });

    expect(statuses(orders)).toEqual(['RESERVED', 'PAID']);
    expect(orders.map((order) => order.code)).toEqual(['A-0002', 'A-0001']);
  });
}

function listFilterCases(): void {
  it('deja fuera los cancelados y los vencidos sin pago, y deja los vencidos con pago anotado', async () => {
    const world = setup();
    await seed(world, { status: 'CANCELLED', createdAt: at(1) });
    await seed(world, { status: 'EXPIRED', createdAt: at(2) });
    await seed(world, { status: 'EXPIRED', createdAt: at(3), paymentClaimedAt: at(3) });

    const orders = await world.list.execute({ phone: PHONE });

    expect(orders.map((order) => order.code)).toEqual(['A-0003']);
  });

  it('devuelve como mucho cinco', async () => {
    const world = setup();
    for (let minute = 1; minute <= 7; minute += 1) await seed(world, { createdAt: at(minute) });

    expect(await world.list.execute({ phone: PHONE })).toHaveLength(5);
  });

  it('un teléfono sin dígitos suficientes da una lista vacía', async () => {
    expect(await setup().list.execute({ phone: '+59' })).toEqual([]);
  });
}

function whitelistCases(): void {
  // LK «Order read by the agent»
  it('el resultado no trae id, código de enlace, teléfono, nombres, dirección ni fotos', async () => {
    const world = setup();
    await seed(world, { recipientName: 'Beatriz', deliveryAddress: 'Calle 1' });

    const found = await world.find.execute({ code: 'A-0001', phone: PHONE });
    const listed = await world.list.execute({ phone: PHONE });

    for (const result of [found, listed]) {
      const keys = keysOf(result);
      expect(keys).toContain('code');
      expect(keys.filter((key) => FORBIDDEN.includes(key))).toEqual([]);
    }
  });

  it('el texto del resultado no contiene el teléfono ni los nombres sembrados', async () => {
    const world = setup();
    await seed(world, { recipientName: 'Beatriz', customer: { phone: PHONE, name: 'Ana' } });

    const text = JSON.stringify(await world.list.execute({ phone: PHONE }));

    for (const secret of ['59171234567', '71234567', 'Beatriz', '"Ana"']) {
      expect(text).not.toContain(secret);
    }
  });
}

describe('FindChatOrderUseCase', findCases);
describe('FindChatOrderUseCase: otro teléfono', otherPhoneCases);
describe('ListChatOrdersUseCase', listCases);
describe('ListChatOrdersUseCase: filtros', listFilterCases);
describe('pedidos del chat: lista blanca', whitelistCases);
