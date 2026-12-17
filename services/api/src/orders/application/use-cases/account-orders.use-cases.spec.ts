import { randomUUID } from 'node:crypto';
import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import { OrderNotFoundError } from '../../domain/errors/order.errors.js';
import { FakeLineDescriptions } from '../../testing/fake-line-descriptions.js';
import { FakeOrderAccountLinks } from '../../testing/fake-order-account-links.js';
import { InMemoryAccountOrdersReader } from '../../testing/in-memory-account-orders.reader.js';
import { at, DESK_BASE, type DeskLineSpec } from '../../testing/order-desk.reader.contract.js';
import { DescribeOrderLinesUseCase } from './describe-order-lines.use-case.js';
import { ClaimOrderUseCase } from './claim-order.use-case.js';
import { LinkWebOrdersByPhoneUseCase } from './link-web-orders-by-phone.use-case.js';
import { ListAccountOrdersUseCase } from './list-account-orders.use-case.js';

const PHONE = '+59171234567';
const FORBIDDEN = ['phone', 'name', 'customerId', 'number', 'ref', 'recipientName'];
const FORBIDDEN_DELIVERY = ['deliveryAddress', 'preparedAt', 'preparedBy', 'deliveredAt'];
const PUBLIC_KEYS = [
  ...['id', 'code', 'linkCode', 'status', 'deliveryMode', 'deliveryStatus', 'totalCents'],
];

function setup() {
  const reader = new InMemoryAccountOrdersReader();
  const descriptions = new FakeLineDescriptions();
  const links = new FakeOrderAccountLinks();
  return {
    ...{ reader, descriptions, links },
    describe: vi.spyOn(descriptions, 'describe'),
    list: new ListAccountOrdersUseCase(reader, new DescribeOrderLinesUseCase(descriptions)),
    claim: new ClaimOrderUseCase(links),
    linkByPhone: new LinkWebOrdersByPhoneUseCase(links),
  };
}
type World = ReturnType<typeof setup>;

const line = (sku: string): DeskLineSpec => ({
  ...{ sku, productName: 'Sandalia Mia', units: 2, priceCents: 28000, status: 'ACTIVE' },
});

interface SeedOver {
  status?: 'PAID' | 'RESERVED';
  at?: Date;
  deliveryStatus?: 'PENDING' | 'PREPARED' | 'DELIVERED';
}

function seed(world: World, accountId: string, over: SeedOver) {
  const { status = 'RESERVED', at: createdAt = DESK_BASE, deliveryStatus } = over;
  return world.reader.seed({
    ...{ accountId, status, createdAt, deliveryStatus },
    lines: [line('SAN-37'), line('SAN-38')],
  });
}

function listCases(): void {
  it('OH «Two orders»: el más nuevo primero, con las claves de la vista pública', async () => {
    const world = setup();
    const account = world.reader.seedAccount();
    const paid = seed(world, account, { status: 'PAID', at: at(-1440) });
    const reserved = seed(world, account, {});

    const page = await world.list.execute({ accountId: account, page: null });

    expect(page.items.map((item) => item.id)).toEqual([reserved.id, paid.id]);
    expect(page.items.map((item) => item.linkCode)).toEqual([reserved.linkCode, paid.linkCode]);
    expect([page.total, page.page]).toEqual([2, 1]);
    expect(Object.keys(page.items[0] ?? {}).sort()).toEqual(
      [...PUBLIC_KEYS, 'expiresAt', 'createdAt', 'lines'].sort()
    );
    expect(page.items[0]?.totalCents).toBe(112000);
    expect(JSON.stringify(page)).not.toMatch(new RegExp(`"(${FORBIDDEN.join('|')})"`));
  });
}

function deliveredListCases(): void {
  it('COH «Two orders»: el pedido entregado trae su paso y nunca la dirección ni las horas', async () => {
    const world = setup();
    const account = world.reader.seedAccount();
    seed(world, account, { status: 'PAID', at: at(-1440), deliveryStatus: 'DELIVERED' });
    seed(world, account, {});

    const page = await world.list.execute({ accountId: account, page: null });
    const text = JSON.stringify(page);

    expect(page.items.map((item) => item.deliveryStatus)).toEqual(['PENDING', 'DELIVERED']);
    for (const key of [...FORBIDDEN, ...FORBIDDEN_DELIVERY]) expect(text).not.toContain(`"${key}"`);
  });
}
function describeCases(): void {
  it('las descripciones se piden una vez por página', async () => {
    const world = setup();
    const account = world.reader.seedAccount();
    for (let n = 0; n < 3; n++) seed(world, account, { at: at(n) });

    await world.list.execute({ accountId: account, page: '1' });

    expect(world.describe).toHaveBeenCalledTimes(1);
  });
}

function pageCases(): void {
  it('OH «Page out of range»: page=0, 1001 y abc dan 422 en page; la página 9 sale vacía', async () => {
    const world = setup();
    const account = world.reader.seedAccount();
    for (let n = 0; n < 25; n++) seed(world, account, { at: at(n) });

    for (const page of ['0', '1001', 'abc', '-1', '1.5']) {
      const error = await world.list.execute({ accountId: account, page }).catch((e) => e);
      expect(error).toBeInstanceOf(FieldValidationError);
      expect((error as FieldValidationError).issues.map((issue) => issue.field)).toEqual(['page']);
    }
    const beyond = await world.list.execute({ accountId: account, page: '9' });
    expect([beyond.items, beyond.total, beyond.page]).toEqual([[], 25, 9]);
    expect((await world.list.execute({ accountId: account, page: '2' })).items).toHaveLength(5);
  });
}

function claimCases(): void {
  it('OH «Claim the order just placed»: el pedido queda en la cuenta', async () => {
    const world = setup();
    const [account, order] = [randomUUID(), world.links.seedOrder({ source: 'WEB' })];

    expect(await world.claim.execute({ accountId: account, orderId: order })).toEqual({
      orderId: order,
    });
    expect(world.links.accountOf(order)).toBe(account);
  });
}

function claimRefusedCases(): void {
  it('OH «Claim an order already mine» y «Order of another account»', async () => {
    const world = setup();
    const [mine, other] = [randomUUID(), randomUUID()];
    const own = world.links.seedOrder({ source: 'WEB', accountId: mine });
    const foreign = world.links.seedOrder({ source: 'WEB', accountId: other });

    expect(await world.claim.execute({ accountId: mine, orderId: own })).toEqual({ orderId: own });
    await expect(world.claim.execute({ accountId: mine, orderId: foreign })).rejects.toThrow(
      OrderNotFoundError
    );
    expect(world.links.accountOf(foreign)).toBe(other);
  });
}

function claimUnknownCases(): void {
  it('OH «Claim a staff or unknown order»: STAFF, uuid desconocido y abc dan OrderNotFoundError', async () => {
    const world = setup();
    const staff = world.links.seedOrder({ source: 'STAFF' });

    for (const orderId of [staff, randomUUID(), 'abc']) {
      const claim = world.claim.execute({ accountId: randomUUID(), orderId });
      await expect(claim).rejects.toBeInstanceOf(OrderNotFoundError);
    }
  });
}

function phoneCases(): void {
  it('OH «Orders of the validated number»: enlaza los dos pedidos WEB sin cuenta y dice 2', async () => {
    const world = setup();
    const account = randomUUID();
    const orders = [PHONE, PHONE].map((phone) => world.links.seedOrder({ source: 'WEB', phone }));
    world.links.seedOrder({ source: 'STAFF', phone: PHONE });

    expect(await world.linkByPhone.execute({ accountId: account, phone: PHONE })).toBe(2);
    expect(orders.map((order) => world.links.accountOf(order))).toEqual([account, account]);
  });
}

describe('Pedidos de la cuenta', () => {
  listCases();
  deliveredListCases();
  describeCases();
  pageCases();
  claimCases();
  claimRefusedCases();
  claimUnknownCases();
  phoneCases();
});
