import { afterEach, describe, expect, it, vi } from 'vitest';
import { account } from '../test/api-stub';
import { callsTo } from '../test/account-harness';
import { cartAfter, get, headers, line, noticeAfter, post, send } from '../test/cart-harness';
import { cookieNamed } from '../test/cookies';

afterEach(() => vi.unstubAllGlobals());

const SESSION = { cuenta: 'abc' };
const add = { accion: 'agregar', slug: 'sandalia-mia', sku: 'MIA-37-BEI' };
const world = (savedCart = [line('MIA-37-BEI', 1)], extra = {}) => ({
  account: account(),
  savedCart,
  ...extra,
});
const replies = (key: string, status: number) => ({
  accountReplies: { [key]: { status } },
});

function changeCases(): void {
  it('SC Change with a session: guarda en la cuenta y deja la misma lista en la cookie', async () => {
    const sent = await post(add, [], world([]), {}, SESSION);
    const [put] = callsTo(sent.api, 'PUT', '/customer/cart');
    expect(put?.body).toEqual({ lines: [line()] });
    expect(cartAfter(sent)).toEqual([line()]);
    expect(sent.response.status).toBe(303);
  });

  it('SC Another browser: /carrito de otro navegador muestra los 2 pares de la cuenta', async () => {
    const sent = await get([], world([line('MIA-37-BEI', 2)]), SESSION);
    const html = await sent.response.text();
    expect(html).toContain('Sandalia Mia');
    expect(html).toContain('value="2"');
    expect(cartAfter(sent)).toEqual([line('MIA-37-BEI', 2)]);
  });

  it('SC Change not saved: con la API caída al guardar la cookie no cambia y avisa', async () => {
    const extra = replies('PUT /customer/cart', 0);
    const sent = await post(add, [], world([], extra), {}, SESSION);
    expect(cookieNamed(sent.cookies, 'carrito')).toBeUndefined();
    expect(noticeAfter(sent)).toContain('No pudimos guardar el cambio. Intenta otra vez');
  });
}

function failureCases(): void {
  it('SC Cart page with the API down: /carrito muestra las líneas de la cookie', async () => {
    const extra = replies('GET /customer/cart', 0);
    const sent = await get([line()], world([], extra), SESSION);
    expect(await sent.response.text()).toContain('Sandalia Mia');
    expect(sent.response.status).toBe(200);
  });

  it('un 401 al guardar borra `cuenta` y sigue con la cookie', async () => {
    const extra = replies('PUT /customer/cart', 401);
    const sent = await post(add, [], world([], extra), {}, SESSION);
    expect(cookieNamed(sent.cookies, 'cuenta')?.value).toBe('deleted');
    expect(cartAfter(sent)).toEqual([line()]);
  });

  it('un 401 al leer borra `cuenta` y pinta la cookie', async () => {
    const extra = replies('GET /customer/cart', 401);
    const sent = await get([line()], world([], extra), SESSION);
    expect(cookieNamed(sent.cookies, 'cuenta')?.value).toBe('deleted');
    expect(await sent.response.text()).toContain('Sandalia Mia');
  });

  it('sin cookie de sesión no llama a /customer/', async () => {
    const sent = await post(add, []);
    expect(sent.api.filter((request) => request.pathname.startsWith('/customer/'))).toHaveLength(0);
  });
}

function noticeCases(): void {
  it('SC Over the limit: ?aviso=carrito-fuera dice el tope de pares', async () => {
    const request = new Request('https://tienda.test/carrito?aviso=carrito-fuera', {
      headers: headers([], SESSION),
    });
    const html = await (await send(request, world())).response.text();
    expect(html).toContain(
      'Algunos pares de tu carrito anterior no entraron: puedes apartar hasta 2 pares por pedido'
    );
  });
}

describe('cambios con sesión', changeCases);
describe('fallas', failureCases);
describe('avisos', noticeCases);
