import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  backLinkFrom,
  backLinkOf,
  clearPlaces,
  DEFAULT_BACK,
  fallbackBack,
  followBack,
  placeKey,
  readPlace,
  savePlace,
} from './return-place';

const ORIGIN = 'https://panel.example';

beforeEach(() => sessionStorage.clear());
afterEach(() => vi.unstubAllGlobals());

it('AO Back to a search — vuelve a la misma altura', () => {
  const key = placeKey('/pedidos', '?grupo=pagados&entrega=por-entregar');

  savePlace(key, 'lista', 840);

  expect(readPlace(key, 'lista', 2000)).toBe(840);
});

it('dos direcciones distintas guardan alturas distintas', () => {
  const open = placeKey('/pedidos', '?grupo=pagados&entrega=por-entregar');
  const closed = placeKey('/pedidos', '?grupo=pagados&entrega=entregados');

  savePlace(open, 'lista', 300);
  savePlace(closed, 'lista', 700);

  expect([readPlace(open, 'lista', 2000), readPlace(closed, 'lista', 2000)]).toEqual([300, 700]);
  expect(open).not.toBe(closed);
});

it('AO Back to a search — la búsqueda no entra en la llave: lleva un nombre o un teléfono', () => {
  const withSearch = placeKey('/pedidos', '?grupo=pagados&q=Ana%20%2B59171234567');

  expect(withSearch).toBe(placeKey('/pedidos', '?grupo=pagados'));
  expect(withSearch).not.toContain('Ana');
  expect(withSearch).not.toContain('591');
  savePlace(withSearch, 'lista', 10);
  expect(Object.keys(sessionStorage)).toEqual(['place:/pedidos?grupo=pagados']);
});

it('el mismo lugar con los parámetros en otro orden es la misma llave', () => {
  expect(placeKey('/pedidos', '?b=2&a=1')).toBe(placeKey('/pedidos', '?a=1&b=2'));
  expect(placeKey('/despacho', '')).toBe('/despacho');
});

it('el tablero quita la columna de la llave: cada columna guarda su altura bajo el mismo lugar', () => {
  const preparar = placeKey('/despacho', '?columna=preparar&filtro=yango', ['columna']);
  const listos = placeKey('/despacho', '?columna=listos&filtro=yango', ['columna']);

  expect(preparar).toBe(listos);
  savePlace(preparar, 'preparar', 120);
  savePlace(listos, 'listos', 480);
  expect([readPlace(preparar, 'preparar', 999), readPlace(preparar, 'listos', 999)]).toEqual([120, 480]);
});

it('DB Back to the same place — con una altura mayor que la lista, vuelve al final de la lista', () => {
  const key = placeKey('/despacho', '');
  savePlace(key, 'listos', 900);

  expect(readPlace(key, 'listos', 400)).toBe(400);
  expect(readPlace(key, 'listos', 0)).toBe(0);
});

it('sin nada guardado, o con un valor roto, no hay altura', () => {
  const key = placeKey('/pedidos', '');
  expect(readPlace(key, 'lista', 500)).toBeNull();

  sessionStorage.setItem('place:/pedidos', '{"lista":"alta"}');
  expect(readPlace(key, 'lista', 500)).toBeNull();
  sessionStorage.setItem('place:/pedidos', 'no es json');
  expect(readPlace(key, 'lista', 500)).toBeNull();
  sessionStorage.setItem('place:/pedidos', '[1,2]');
  expect(readPlace(key, 'lista', 500)).toBeNull();
});

it('una altura que no es un número no se guarda', () => {
  savePlace('/pedidos', 'lista', Number.NaN);
  savePlace('/pedidos', 'lista', -5);

  expect(readPlace('/pedidos', 'lista', 500)).toBeNull();
});

it('sin `sessionStorage` nada falla y nada se guarda', () => {
  vi.stubGlobal('sessionStorage', undefined);

  expect(() => savePlace('/pedidos', 'lista', 300)).not.toThrow();
  expect(readPlace('/pedidos', 'lista', 500)).toBeNull();
  expect(() => clearPlaces()).not.toThrow();
});

it('con un `sessionStorage` que se niega (navegación privada) tampoco falla', () => {
  const denied = () => {
    throw new Error('denegado');
  };
  vi.stubGlobal('sessionStorage', { getItem: denied, setItem: denied, removeItem: denied, key: denied, length: 1 });

  expect(() => savePlace('/pedidos', 'lista', 300)).not.toThrow();
  expect(readPlace('/pedidos', 'lista', 500)).toBeNull();
  expect(() => clearPlaces()).not.toThrow();
});

it('DB Session ended — `clearPlaces` borra todas las alturas y deja lo demás', () => {
  savePlace('/pedidos', 'lista', 300);
  savePlace('/despacho', 'listos', 200);
  sessionStorage.setItem('otra-cosa', 'x');

  clearPlaces();

  expect([readPlace('/pedidos', 'lista', 999), readPlace('/despacho', 'listos', 999)]).toEqual([null, null]);
  expect(sessionStorage.getItem('otra-cosa')).toBe('x');
});

it('AO Back to the customer — del mismo origen y de una de las cuatro pantallas, con su consulta', () => {
  expect(backLinkFrom(`${ORIGIN}/clientas?q=ana&ficha=c1`, ORIGIN, 3)).toEqual({
    href: '/clientas?q=ana&ficha=c1',
    label: '‹ Clientas',
    useHistory: true,
  });
  expect(backLinkFrom(`${ORIGIN}/despacho?columna=listos`, ORIGIN, 2)?.label).toBe('‹ Despacho');
  expect(backLinkFrom(`${ORIGIN}/pedidos/?grupo=pagados`, ORIGIN, 2)).toMatchObject({ href: '/pedidos?grupo=pagados' });
  expect(backLinkFrom(`${ORIGIN}/casos`, ORIGIN, 2)?.label).toBe('‹ Casos');
});

it('AO Direct link — un referrer de fuera, otra pantalla o ninguno no sirven', () => {
  expect(backLinkFrom('https://otro.example/despacho', ORIGIN, 3)).toBeNull();
  expect(backLinkFrom(`${ORIGIN}/productos`, ORIGIN, 3)).toBeNull();
  expect(backLinkFrom(`${ORIGIN}/pedidos/abc`, ORIGIN, 3)).toBeNull();
  expect(backLinkFrom('', ORIGIN, 3)).toBeNull();
  expect(backLinkFrom('no es una dirección', ORIGIN, 3)).toBeNull();
});

it('AO Opened in a new tab — con `history.length` 1 el enlace abre la pantalla en vez de volver', () => {
  expect(backLinkFrom(`${ORIGIN}/pedidos?grupo=pagados`, ORIGIN, 1)).toEqual({
    href: '/pedidos?grupo=pagados',
    label: '‹ Pedidos',
    useHistory: false,
  });
});

it('AO Direct link — sin referrer, un pagado por entregar lleva a «Despacho» y los demás a «Pedidos»', () => {
  for (const deliveryStatus of ['PENDING', 'PREPARED', 'SENT'] as const) {
    expect(fallbackBack({ status: 'PAID', deliveryStatus }), deliveryStatus).toEqual({
      href: '/despacho',
      label: '‹ Despacho',
      useHistory: false,
    });
  }
  expect(fallbackBack({ status: 'PAID', deliveryStatus: 'DELIVERED' })).toEqual(DEFAULT_BACK);
  expect(fallbackBack({ status: 'PAID', deliveryStatus: 'RETURNED' })).toEqual(DEFAULT_BACK);
  expect(fallbackBack({ status: 'RESERVED', deliveryStatus: 'PENDING' })).toEqual(DEFAULT_BACK);
  expect(DEFAULT_BACK.label).toBe('‹ Pedidos');
});

it('el referrer manda sobre el respaldo', () => {
  const order = { status: 'PAID', deliveryStatus: 'PENDING' } as const;

  expect(backLinkOf(order, `${ORIGIN}/casos`, ORIGIN, 4).label).toBe('‹ Casos');
  expect(backLinkOf(order, 'https://otro.example/', ORIGIN, 4).label).toBe('‹ Despacho');
});

it('AO From a case — con historial vuelve con `history.back()`; sin él, deja que el enlace abra la pantalla', () => {
  const back = vi.fn();
  const win = { history: { back } };
  const event = { preventDefault: vi.fn() };

  followBack({ href: '/casos', label: '‹ Casos', useHistory: true }, event, win);
  expect([event.preventDefault.mock.calls.length, back.mock.calls.length]).toEqual([1, 1]);

  followBack({ href: '/casos', label: '‹ Casos', useHistory: false }, event, win);
  expect([event.preventDefault.mock.calls.length, back.mock.calls.length]).toEqual([1, 1]);
});
