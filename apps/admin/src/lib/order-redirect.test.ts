import { expect, it } from 'vitest';
import { NOT_FOUND_PATH, orderRedirect } from './order-redirect';

const ID = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';

it('AO Old link — con un id de pedido lleva a su página', () => {
  expect(orderRedirect(`?pedido=${ID}`)).toBe(`/pedidos/${ID}`);
});

it('AO Old link — sin «pedido» en la dirección no redirige', () => {
  expect(orderRedirect('')).toBeNull();
  expect(orderRedirect('?grupo=pagados&entrega=entregados')).toBeNull();
});

it('AO Old link — con otro valor lee «No encontramos este pedido» y el valor no va en la redirección', () => {
  for (const value of ['abc', '', '../casos', `${ID}/../../casos`, `${ID}x`, 'o12']) {
    const target = orderRedirect(`?pedido=${encodeURIComponent(value)}`);
    expect(target).toBe(NOT_FOUND_PATH);
    expect(target).not.toContain('..');
  }
});

it('AO Old link — conserva solo el id aunque la dirección traiga otros filtros', () => {
  expect(orderRedirect(`?grupo=pagados&pedido=${ID}&q=ana`)).toBe(`/pedidos/${ID}`);
});
