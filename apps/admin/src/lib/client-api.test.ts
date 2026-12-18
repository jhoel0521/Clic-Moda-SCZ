import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, api, isAborted } from './client-api';
import { savePlace, readPlace } from './return-place';
import { fakeApi } from '../test/fake-api';

afterEach(() => vi.unstubAllGlobals());

async function failure(): Promise<ApiError> {
  try {
    await api('POST', 'orders/x/confirm-payment', { expectedStatus: 'RESERVED' });
  } catch (problem) {
    return problem as ApiError;
  }
  throw new Error('debía fallar');
}

it('CB Expired between the poll and the tap — un error trae su código y sus `details`', async () => {
  const body = { statusCode: 409, error: 'ORDER_STATUS_CHANGED', message: 'Cambió', details: { status: 'EXPIRED' } };
  fakeApi({ 'POST orders/x/confirm-payment': { status: 409, body } });

  const problem = await failure();

  expect([problem.status, problem.code, problem.message]).toEqual([409, 'ORDER_STATUS_CHANGED', 'Cambió']);
  expect(problem.details).toEqual({ status: 'EXPIRED' });
});

it('un 422 trae `issues` y un error sin código ni details los deja en nulo', async () => {
  const issues = [{ field: 'note', message: 'Falta' }];
  fakeApi({ 'POST orders/x/confirm-payment': { status: 422, body: { message: 'Hay campos inválidos', issues } } });

  const problem = await failure();

  expect(problem.issues).toEqual(issues);
  expect([problem.code, problem.details]).toEqual([null, null]);
});

function expireOn(pathname: string, search: string) {
  const assign = vi.fn();
  vi.stubGlobal('location', { pathname, search, assign });
  return assign;
}

it('DB Session ended — un 401 lleva a la entrada con la ruta y su consulta en `next`', async () => {
  const assign = expireOn('/despacho', '?columna=listos&filtro=terminal');
  fakeApi({ 'POST orders/x/prepared': { status: 401, body: { message: 'Sesión vencida' } } });

  await expect(api('POST', 'orders/x/prepared')).rejects.toBeInstanceOf(ApiError);

  expect(assign).toHaveBeenCalledWith(`/login?next=${encodeURIComponent('/despacho?columna=listos&filtro=terminal')}`);
});

it('un 401 sin consulta deja `next` solo con la ruta', async () => {
  const assign = expireOn('/pedidos/abc', '');
  fakeApi({ 'GET orders': { status: 401, body: {} } });

  await expect(api('GET', 'orders')).rejects.toBeInstanceOf(ApiError);

  expect(assign).toHaveBeenCalledWith('/login?next=%2Fpedidos%2Fabc');
});

it('AO Back to a search — un 401 borra las alturas guardadas de las listas', async () => {
  sessionStorage.clear();
  savePlace('/pedidos', 'lista', 300);
  expireOn('/pedidos', '');
  fakeApi({ 'GET orders': { status: 401, body: {} } });

  await expect(api('GET', 'orders')).rejects.toBeInstanceOf(ApiError);

  expect(readPlace('/pedidos', 'lista', 999)).toBeNull();
});

it('un 401 al entrar (login) no vuelve a mandar a la entrada ni borra nada', async () => {
  sessionStorage.clear();
  savePlace('/pedidos', 'lista', 300);
  const assign = expireOn('/login', '');
  fakeApi({ 'POST login': { status: 401, body: { message: 'Credenciales inválidas' } } });

  await expect(api('POST', 'login', { email: 'a@b.c' })).rejects.toBeInstanceOf(ApiError);

  expect(assign).not.toHaveBeenCalled();
  expect(readPlace('/pedidos', 'lista', 999)).toBe(300);
});

it('DB Request that never answers — el `AbortSignal` llega a `fetch` y el corte no es un error de la API', async () => {
  const seen: (AbortSignal | null | undefined)[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((_input: string, init: RequestInit) => {
      seen.push(init.signal);
      return new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new DOMException('cortado', 'AbortError')));
      });
    })
  );
  const controller = new AbortController();

  const pending = api('POST', 'orders/x/prepared', undefined, undefined, controller.signal);
  controller.abort();
  const failure = await pending.catch((problem: unknown) => problem);

  expect(seen[0]).toBe(controller.signal);
  expect(isAborted(failure)).toBe(true);
  expect(failure).not.toBeInstanceOf(ApiError);
});

it('un corte por tiempo (`AbortSignal.timeout`, `TimeoutError`) tampoco es un error de la API', () => {
  expect(isAborted(new DOMException('tarde', 'TimeoutError'))).toBe(true);
  expect(isAborted(new DOMException('cortado', 'AbortError'))).toBe(true);
  expect(isAborted(new TypeError('Failed to fetch'))).toBe(false);
});

it('sin señal, `fetch` recibe `signal` indefinido y todo sigue como antes', async () => {
  const calls = fakeApi({ 'GET orders': { items: [] } });

  await api('GET', 'orders');

  expect(calls).toHaveLength(1);
  expect(isAborted(new Error('otro'))).toBe(false);
});
