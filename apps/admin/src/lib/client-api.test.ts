import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, api } from './client-api';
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
