import { afterEach, describe, expect, it, vi } from 'vitest';
import { account, stubApi, type ApiWorld } from '../test/api-stub';
import { addOrder, afterAdd, orderLinkState } from './order-account';

afterEach(() => vi.unstubAllGlobals());

const ID = '3f6c0a52-0000-4000-8000-000000000012';
const CTX = { session: 'abc', oidc: null, clientIp: '203.0.113.7' };
const world = (over: ApiWorld = {}): ApiWorld => ({ account: account(), ...over });

function linkStateCases(): void {
  it.each(['MINE', 'AVAILABLE', 'NONE'] as const)(
    'devuelve %s tal como lo dice la API',
    async (link) => {
      stubApi(world({ orderLinks: { [ID]: link } }));
      expect(await orderLinkState(CTX, ID)).toBe(link);
    }
  );

  it('pregunta con el id del pedido y la sesión', async () => {
    const api = stubApi(world({ orderLinks: { [ID]: 'AVAILABLE' } }));
    await orderLinkState(CTX, ID);
    const [asked] = api.filter((request) => request.pathname.endsWith('/account-link'));
    expect(asked?.pathname).toBe(`/customer/orders/${ID}/account-link`);
    expect(asked?.headers['cookie']).toBe('clic_customer_sid=abc');
  });

  it('sin sesión no pregunta y da NONE', async () => {
    const api = stubApi(world());
    expect(await orderLinkState({ ...CTX, session: null }, ID)).toBe('NONE');
    expect(api).toHaveLength(0);
  });
}

function failedLinkCases(): void {
  it('SK Account service unavailable: la API caída, un 401 o una respuesta rara dan NONE', async () => {
    const path = `GET /customer/orders/${ID}/account-link`;
    for (const reply of [
      { status: 0 },
      { status: 401 },
      { status: 500 },
      { status: 200, body: { link: 'X' } },
    ]) {
      stubApi(world({ accountReplies: { [path]: reply } }));
      expect(await orderLinkState(CTX, ID)).toBe('NONE');
    }
  });
}

function addCases(): void {
  it('agrega el pedido con claimOrder', async () => {
    const api = stubApi(world({ orderLinks: { [ID]: 'AVAILABLE' } }));
    expect(await addOrder(CTX, ID)).toBe('ADDED');
    const [claim] = api.filter((request) => request.pathname === '/customer/orders/claim');
    expect(claim?.body).toEqual({ orderId: ID });
    expect(await orderLinkState(CTX, ID)).toBe('MINE');
  });

  it('SK Added by another account meanwhile: un 404 no lo agrega', async () => {
    stubApi(world({ accountReplies: { 'POST /customer/orders/claim': { status: 404 } } }));
    expect(await addOrder(CTX, ID)).toBe('NOT_ADDED');
  });

  it('SK Session expired while adding: un 401 o sin sesión dan SESSION_EXPIRED', async () => {
    stubApi(world({ accountReplies: { 'POST /customer/orders/claim': { status: 401 } } }));
    expect(await addOrder(CTX, ID)).toBe('SESSION_EXPIRED');
    expect(await addOrder({ ...CTX, session: null }, ID)).toBe('SESSION_EXPIRED');
  });

  it('con la API caída no lo agrega', async () => {
    stubApi(world({ accountReplies: { 'POST /customer/orders/claim': { status: 0 } } }));
    expect(await addOrder(CTX, ID)).toBe('NOT_ADDED');
  });
}

function destinationCases(): void {
  it('afterAdd: agregado vuelve a la página; no agregado, con el aviso; vencida, a entrar y volver', () => {
    const path = '/pedido/7K3M9QX2AB';
    expect(afterAdd('ADDED', path)).toBe(path);
    expect(afterAdd('NOT_ADDED', path)).toBe(`${path}?aviso=pedido-no-agregado`);
    expect(afterAdd('SESSION_EXPIRED', path)).toBe(
      `/cuenta/entrar?volver=${path}&aviso=sesion-vencida`
    );
  });
}

describe('orderLinkState', linkStateCases);
describe('orderLinkState: fallas', failedLinkCases);
describe('addOrder', addCases);
describe('afterAdd', destinationCases);
