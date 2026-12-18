import type {
  HoldOutcome,
  HoldRequest,
  OrderLookup,
} from '../application/ports/order-lookup.port.js';
import { CART_CODE, OTHER, OWNER, THIRD } from './agent-catalog-data.js';

// El mundo del contrato: los pedidos de los casos ya sembrados. `hold` deja que el adaptador deje pasar lo
// que necesite (en Postgres, vaciar las colas mientras el pedido se aparta).
export interface OrderHarness {
  readonly lookup: OrderLookup;
  hold(request: HoldRequest): Promise<HoldOutcome>;
}
export type OrderFactory = () => Promise<OrderHarness>;

const FORBIDDEN_KEYS = [
  ...['id', 'orderId', 'phone', 'name', 'customerId', 'customerPhone', 'customerName'],
  ...['recipientName', 'deliveryAddress', 'photo', 'number', 'ref'],
  ...['city', 'recipientPhone', 'note', 'tracking', 'problem', 'returnNote', 'location', 'restock'],
  // Las devoluciones no salen en la consulta del agente (order-refunds D4).
  ...['refunds', 'refundDue', 'refundsDue', 'amountCents', 'returnedCents', 'method', 'doneNote'],
  ...['voidNote', 'openedBy', 'doneBy', 'voidedBy', 'afterDelivery', 'outUnits'],
];

// Lo que el pedido `A-0002` puede tener sembrado en sus devoluciones (en Postgres: una `EXTRA` `DUE` con
// su nota y otra `EXTRA` `DONE` por `CASH` con su nota de registro). Nada de eso sale al agente.
export const REFUND_SECRETS = ['Pagó dos veces', 'Devuelto en la tienda', 'EXTRA', 'CASH'];
const keysOf = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.flatMap(keysOf);
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, inner]) => [key, ...keysOf(inner)]);
};

const request = (over: Partial<HoldRequest>): HoldRequest => ({
  ...{ phone: OWNER.phone, name: OWNER.name, cartCode: null, lines: null },
  ...{ key: 'agent:11111111-1111-4111-8111-111111111111:1', ...over },
});
const one = (sku: string) => [{ sku, units: 1 as const }];

function findCases(make: OrderFactory): void {
  // ST «Her order by code»
  it('encuentra su pedido por el código, también escrito con soltura', async () => {
    const { lookup } = await make();

    const exact = await lookup.find('A-0001', OWNER.phone);
    const loose = await lookup.find('a1', OWNER.phone);

    expect(exact).toMatchObject({ code: 'A-0001', status: 'RESERVED', totalCents: 34990 });
    expect(exact?.lines).toEqual(
      [...[{ productName: 'Bota Andes', size: '36', color: 'Negro', sku: 'AND-36-NEG' }]].map(
        (line) => ({ ...line, units: 1, priceCents: 34990 })
      )
    );
    expect(typeof exact?.expiresAt).toBe('string');
    expect(loose).toEqual(exact);
  });

  // ST «Someone else's order»
  it('un pedido de otro teléfono y uno que no existe dan nulo', async () => {
    const { lookup } = await make();

    expect(await lookup.find('A-0002', OWNER.phone)).toBeNull();
    expect(await lookup.find('A-0099', OWNER.phone)).toBeNull();
    expect(await lookup.find('A-0002', OTHER.phone)).toMatchObject({ status: 'PAID' });
  });
}

function listCases(make: OrderFactory): void {
  it('lista los pedidos del teléfono y no los de otro', async () => {
    const { lookup } = await make();

    expect((await lookup.list(OWNER.phone)).map((order) => order.code)).toEqual(['A-0001']);
    expect((await lookup.list(OTHER.phone)).map((order) => order.code)).toEqual(['A-0002']);
    expect(await lookup.list(THIRD.phone)).toEqual([]);
  });
}

function cartCases(make: OrderFactory): void {
  it('lee el carrito con el precio y el estado de hoy', async () => {
    const { lookup } = await make();

    const cart = await lookup.cart(CART_CODE);

    expect(cart).toMatchObject({ code: CART_CODE, totalCents: 28000 });
    expect(cart?.lines).toEqual([
      {
        ...{ productName: 'Botín Illimani', size: '37', color: 'Café', sku: 'ILL-37-CAF' },
        ...{ units: 1, priceCents: 28000, availability: 'in_stock' },
      },
    ]);
  });

  it('un carrito que no existe da nulo', async () => {
    expect(await (await make()).lookup.cart('ZZZZZZZZ')).toBeNull();
  });
}

const code = (outcome: HoldOutcome): string | null =>
  'order' in outcome ? outcome.order.code : null;

function holdCases(make: OrderFactory): void {
  it('aparta un par por SKU y el pedido sale en su lista, el más nuevo primero', async () => {
    const { lookup, hold } = await make();

    const outcome = await hold(request({ lines: one('TIT-36-BEI') }));

    expect(outcome).toMatchObject({ held: true, order: { status: 'RESERVED', totalCents: 18950 } });
    const codes = (await lookup.list(OWNER.phone)).map((order) => order.code);
    expect(codes).toHaveLength(2);
    expect(codes[1]).toBe('A-0001');
  });

  // ST «Hold from a cart code»
  it('aparta desde un código de carrito y el código ya no sirve', async () => {
    const { hold } = await make();

    const first = await hold(request({ cartCode: CART_CODE }));
    const again = await hold(request({ cartCode: CART_CODE, key: 'agent:otro-mensaje:1' }));

    expect(first).toMatchObject({ held: true, order: { lines: [{ sku: 'ILL-37-CAF' }] } });
    expect(again).toEqual({ held: false, reason: 'CART_INVALID' });
  });
}

function failedHoldCases(make: OrderFactory): void {
  it('un SKU que no existe da CART_INVALID y uno agotado da NO_STOCK', async () => {
    const { hold } = await make();

    expect(await hold(request({ lines: one('NO-EXISTE') }))).toEqual({
      held: false,
      reason: 'CART_INVALID',
    });
    const soldOut = request({ phone: THIRD.phone, name: null, lines: one('AND-38-NEG') });
    expect(await hold(soldOut)).toEqual({ held: false, reason: 'NO_STOCK' });
  });
}

function limitCases(make: OrderFactory): void {
  // ST «Third pair»
  it('un tercer par supera el tope de la clienta', async () => {
    const { hold } = await make();
    await hold(request({ lines: one('TIT-36-BEI') }));

    const third = await hold(request({ lines: one('TIT-38-BEI'), key: 'agent:otro-mensaje:1' }));

    expect(third).toEqual({ held: false, reason: 'PAIR_LIMIT' });
  });

  // ST «Same message processed twice»
  it('la misma clave no crea un segundo pedido', async () => {
    const { lookup, hold } = await make();
    const first = await hold(request({ lines: one('TIT-36-BEI') }));

    const second = await hold(request({ lines: one('TIT-36-BEI') }));

    expect(first).toMatchObject({ held: true });
    expect(second).toMatchObject({ held: true });
    expect(code(second)).toBe(code(first));
    expect(await lookup.list(OWNER.phone)).toHaveLength(2);
  });
}

function privacyCases(make: OrderFactory): void {
  // OR «Refund notes never leave the staff routes»: `A-0002` es el pedido con devoluciones.
  it('ningún resultado trae id, teléfono, nombres ni devoluciones', async () => {
    const { lookup, hold } = await make();
    const held = await hold(request({ lines: one('TIT-36-BEI') }));

    const results = [
      ...[await lookup.find('A-0001', OWNER.phone), await lookup.list(OWNER.phone), held],
      ...[await lookup.find('A-0002', OTHER.phone), await lookup.list(OTHER.phone)],
    ];
    const text = JSON.stringify(results);

    expect(results[3]).toMatchObject({ code: 'A-0002' });
    expect(keysOf(results).filter((key) => FORBIDDEN_KEYS.includes(key))).toEqual([]);
    for (const secret of ['71234567', 'López', 'Ana ', ...REFUND_SECRETS]) {
      expect(text).not.toContain(secret);
    }
  });
}

export function orderLookupContract(label: string, make: OrderFactory): void {
  describe(`OrderLookup (${label}): lectura`, () => findCases(make));
  describe(`OrderLookup (${label}): lista`, () => listCases(make));
  describe(`OrderLookup (${label}): carrito`, () => cartCases(make));
  describe(`OrderLookup (${label}): apartar`, () => holdCases(make));
  describe(`OrderLookup (${label}): apartar sin éxito`, () => failedHoldCases(make));
  describe(`OrderLookup (${label}): límites`, () => limitCases(make));
  describe(`OrderLookup (${label}): privacidad`, () => privacyCases(make));
}
