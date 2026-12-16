import { TOOL_NAMES } from '../../domain/agent-values.js';
import { FixtureCatalogLookup, FixtureOrderLookup } from '../../testing/fixture-tools.js';
import { OTHER, OWNER } from '../../testing/agent-catalog-data.js';
import type { ToolContext } from './agent-tool.js';
import { ToolRegistry, type RegistryOutcome } from './tool-registry.js';

function setup() {
  const catalog = new FixtureCatalogLookup();
  const orders = new FixtureOrderLookup(catalog);
  return { registry: new ToolRegistry(catalog, orders), orders };
}

const context = (over: Partial<ToolContext> = {}): ToolContext => ({
  ...{ conversationId: 'c1', phone: OWNER.phone, name: OWNER.name },
  ...{ inboundMessageId: '11111111-1111-4111-8111-111111111111', step: 1, ...over },
});

const call = (name: string, args: unknown, over: Partial<ToolContext> = {}) =>
  setup().registry.run(name, typeof args === 'string' ? args : JSON.stringify(args), context(over));

const resultOf = (outcome: RegistryOutcome): unknown =>
  'result' in outcome ? outcome.result : undefined;

function invalidCases(): void {
  // ST «Model tries to pass a phone»
  it('un argumento de más, como un teléfono, invalida la llamada', async () => {
    const outcome = await call('find_order', { code: 'A-0001', phone: '+59170000002' });

    expect(outcome).toEqual({ kind: 'invalid', reason: 'INVALID' });
  });

  // ST «Arguments are not JSON»
  it('argumentos que no son JSON invalidan la llamada', async () => {
    expect(await call('search_models', '{query: bota')).toEqual({
      kind: 'invalid',
      reason: 'NOT_JSON',
    });
  });

  // ST «Malformed code»
  it('un código de pedido mal formado invalida la llamada', async () => {
    expect(await call('find_order', { code: 'pedido-uno' })).toEqual({
      kind: 'invalid',
      reason: 'INVALID',
    });
  });

  // SA «Unknown tool»
  it('una herramienta desconocida invalida la llamada', async () => {
    expect(await call('delete_everything', {})).toEqual({
      kind: 'invalid',
      reason: 'UNKNOWN_TOOL',
    });
  });
}

function orderCases(): void {
  it('find_order devuelve el pedido de la clienta con found: true', async () => {
    const outcome = await call('find_order', { code: 'a1' });

    expect(outcome).toMatchObject({ kind: 'result', valid: true });
    expect(resultOf(outcome)).toMatchObject({ found: true, code: 'A-0001', status: 'RESERVED' });
  });

  // ST «Order from another number», lado de la herramienta
  it('un código bien formado que no se encuentra para el teléfono manda parar con ORDER_NOT_FOUND', async () => {
    const other = await call('find_order', { code: 'A-0001' }, { phone: OTHER.phone });
    const missing = await call('find_order', { code: 'A-0099' });

    for (const outcome of [other, missing]) {
      expect(outcome).toMatchObject({ kind: 'stop', reason: 'ORDER_NOT_FOUND' });
      expect(resultOf(outcome)).toEqual({ found: false });
    }
  });

  it('order_summary lista solo los pedidos del teléfono del chat', async () => {
    const outcome = await call('order_summary', {});

    expect(resultOf(outcome)).toMatchObject({ orders: [{ code: 'A-0001' }] });
  });
}

function stateCases(): void {
  // ST «Payment already noted»: el resultado dice CONFIRMING y la herramienta no lo cambia
  it('devuelve el estado tal cual lo dio el pedido, sin suavizarlo', async () => {
    const { registry, orders } = setup();
    vi.spyOn(orders, 'find').mockResolvedValue({
      ...{ code: 'A-0001', status: 'CONFIRMING', expiresAt: null, totalCents: 100, lines: [] },
    });

    const outcome = await registry.run('find_order', '{"code":"A-0001"}', context());

    expect(resultOf(outcome)).toMatchObject({ found: true, status: 'CONFIRMING' });
  });
}

function holdCases(): void {
  it('hold_pair aparta con la clave del mensaje y el paso, y no acepta los dos orígenes a la vez', async () => {
    const { registry, orders } = setup();
    const hold = vi.spyOn(orders, 'hold');
    const lines = [{ sku: 'TIT-36-BEI', units: 1 }];

    const ok = await registry.run('hold_pair', JSON.stringify({ lines }), context({ step: 3 }));
    const both = await registry.run(
      'hold_pair',
      JSON.stringify({ lines, cartCode: 'K7M2Q9XA' }),
      context()
    );

    expect(resultOf(ok)).toMatchObject({ held: true });
    expect(hold.mock.calls[0][0].key).toBe('agent:11111111-1111-4111-8111-111111111111:3');
    expect(both).toEqual({ kind: 'invalid', reason: 'INVALID' });
  });

  it('hold_pair devuelve el motivo cuando no aparta', async () => {
    const outcome = await call('hold_pair', { lines: [{ sku: 'AND-38-NEG', units: 1 }] });

    expect(resultOf(outcome)).toEqual({ held: false, reason: 'NO_STOCK' });
  });
}

function otherToolCases(): void {
  it('handoff para con el motivo del modelo y uno que no es del modelo se invalida', async () => {
    expect(await call('handoff', { reason: 'COMPLAINT' })).toMatchObject({
      ...{ kind: 'stop', reason: 'COMPLAINT' },
    });
    expect(await call('handoff', { reason: 'SPEND_CAP' })).toEqual({
      kind: 'invalid',
      reason: 'INVALID',
    });
  });
}

function catalogToolCases(): void {
  it('search_models, check_availability y read_cart devuelven lo del catálogo', async () => {
    const search = await call('search_models', { query: 'andes' });
    const model = await call('check_availability', { slug: 'bota-andes' });
    const cart = await call('read_cart', { code: 'K7M2Q9XA' });
    const none = await call('read_cart', { code: 'ZZZZZZZZ' });

    expect(resultOf(search)).toMatchObject({ items: [{ slug: 'bota-andes' }] });
    expect(resultOf(model)).toMatchObject({ slug: 'bota-andes' });
    expect(resultOf(cart)).toMatchObject({ found: true, code: 'K7M2Q9XA' });
    expect(resultOf(none)).toEqual({ found: false });
  });

  it('el registro da las siete especificaciones, cada una con su esquema', () => {
    const specs = setup().registry.specs();

    expect(new Set(specs.map((spec) => spec.name))).toEqual(new Set(TOOL_NAMES));
    for (const spec of specs) expect(spec.parameters).toMatchObject({ type: 'object' });
  });
}

describe('herramientas: argumentos inválidos', invalidCases);
describe('herramientas: pedidos', orderCases);
describe('herramientas: estados', stateCases);
function pendingCases(): void {
  it('hold_pair con el par todavía en cola no dice held: true y solo da el código', async () => {
    const orders = new FixtureOrderLookup();
    const order = await orders.find('A-0001', OWNER.phone);
    vi.spyOn(orders, 'hold').mockResolvedValue({
      ...{ held: false, reason: 'PENDING' },
      order: order as NonNullable<typeof order>,
    });
    const registry = new ToolRegistry(new FixtureCatalogLookup(), orders);

    const outcome = await registry.run(
      'hold_pair',
      JSON.stringify({ lines: [{ sku: 'AND-38-NEG', units: 1 }] }),
      context()
    );

    expect(outcome).toMatchObject({
      result: { held: false, reason: 'PENDING', code: 'A-0001' },
    });
  });
}

describe('herramientas: apartar', holdCases);
describe('herramientas: apartar con el par en cola', pendingCases);
describe('herramientas: catálogo', catalogToolCases);
describe('herramientas: el resto', otherToolCases);
