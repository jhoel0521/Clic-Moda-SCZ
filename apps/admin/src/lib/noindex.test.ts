import { expect, it } from 'vitest';
import { NOINDEX_VALUE, noindexEnabled, withNoindex } from './noindex';

it('noindex — solo se enciende con SITE_NOINDEX=1', () => {
  expect(noindexEnabled({ SITE_NOINDEX: '1' })).toBe(true);
  expect(noindexEnabled({ SITE_NOINDEX: '0' })).toBe(false);
  expect(noindexEnabled({ SITE_NOINDEX: '' })).toBe(false);
  expect(noindexEnabled({})).toBe(false);
});

it('noindex — agrega la cabecera a una respuesta normal sin copiarla', () => {
  const original = new Response('hola', { status: 201 });

  const out = withNoindex(original);

  expect(out).toBe(original);
  expect(out.headers.get('X-Robots-Tag')).toBe(NOINDEX_VALUE);
  expect(out.status).toBe(201);
});

it('noindex — también en una redirección (cabeceras inmutables)', () => {
  const out = withNoindex(Response.redirect('https://demo.test/login', 302));

  expect(out.status).toBe(302);
  expect(out.headers.get('Location')).toBe('https://demo.test/login');
  expect(out.headers.get('X-Robots-Tag')).toBe(NOINDEX_VALUE);
});
