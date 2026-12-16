import { afterEach, describe, expect, it, vi } from 'vitest';
import { account } from '../test/api-stub';
import { callsTo, visibleText, visit, type Visit } from '../test/account-harness';
import Perfil from './cuenta/perfil.astro';

afterEach(() => vi.unstubAllGlobals());

const INCOMPLETE = account({ name: null, phone: null, profileComplete: false });
const COOKIES = { cuenta: 'abc' };
const save = (form: Record<string, string>, query = '', options: Visit = {}) =>
  visit(Perfil, `/cuenta/perfil${query}`, {
    method: 'POST',
    cookies: COOKIES,
    world: { account: INCOMPLETE },
    form,
    ...options,
  });

function saveCases(): void {
  it('SAP Bolivian number without code: la API recibe +59171234567 y llega a volver', async () => {
    const seen = await save({ nombre: 'Ana', whatsapp: '7123 4567', volver: '/carrito' });
    const [patch] = callsTo(seen.api, 'PATCH', '/customer/me');
    expect(patch?.body).toEqual({ name: 'Ana', phone: '+59171234567' });
    expect(seen.response.status).toBe(303);
    expect(seen.location).toBe('/carrito');
  });

  it('un volver externo llega a /cuenta', async () => {
    const seen = await save({ nombre: 'Ana', whatsapp: '71234567', volver: 'https://otro.sitio' });
    expect(seen.location).toBe('/cuenta');
  });
}

function errorCases(): void {
  it('SAP Not now: «Ahora no» enlaza a volver y no guarda nada', async () => {
    const seen = await visit(Perfil, '/cuenta/perfil?volver=/p/sandalia-mia', {
      cookies: COOKIES,
      world: { account: INCOMPLETE },
    });
    const html = await seen.text();
    expect(html).toMatch(/<a[^>]*href="\/p\/sandalia-mia"[^>]*>\s*Ahora no\s*<\/a>/);
    expect(callsTo(seen.api, 'PATCH', '/customer/me')).toHaveLength(0);
  });
}

function issueCases(): void {
  it('un 422 de phone sale junto al campo y conserva el nombre', async () => {
    const accountReplies = {
      'PATCH /customer/me': {
        status: 422,
        body: { issues: [{ field: 'phone', message: 'Ese WhatsApp no es válido' }] },
      },
    };
    const seen = await save({ nombre: 'Ana', whatsapp: '7123 4567' }, '', {
      world: { account: INCOMPLETE, accountReplies },
    });
    const html = await seen.text();
    expect(seen.response.status).toBe(200);
    expect(html).toContain('Ese WhatsApp no es válido');
    expect(html).toContain('value="Ana"');
  });
}

function guardCases(): void {
  it('un número que no es boliviano no llama a la API y conserva lo escrito', async () => {
    const seen = await save({ nombre: 'Ana', whatsapp: '12345' });
    const html = await seen.text();
    expect(html).toContain('Escribe tu WhatsApp de 8 dígitos');
    expect(html).toContain('value="12345"');
    expect(callsTo(seen.api, 'PATCH', '/customer/me')).toHaveLength(0);
  });

  it('sin sesión lleva a entrar con volver', async () => {
    const seen = await visit(Perfil, '/cuenta/perfil');
    expect(seen.location).toBe('/cuenta/entrar?volver=/cuenta/perfil');
  });

  it('el perfil incompleto puede abrirse (no se redirige a sí mismo)', async () => {
    const seen = await visit(Perfil, '/cuenta/perfil', {
      cookies: COOKIES,
      world: { account: INCOMPLETE },
    });
    expect(seen.response.status).toBe(200);
  });
}

function copyCases(): void {
  it('el texto de arriba solo promete lo que el sistema hace', async () => {
    const seen = await visit(Perfil, '/cuenta/perfil', {
      cookies: COOKIES,
      world: { account: INCOMPLETE },
    });
    const text = visibleText(await seen.text());
    expect(text).toContain(
      'Con tu nombre y tu WhatsApp reconocemos tus pedidos cuando nos escribes. Comprar no lo exige.'
    );
    expect(text).not.toContain('te avisamos');
  });
}

describe('completar el perfil', () => {
  copyCases();
  saveCases();
  errorCases();
  issueCases();
  guardCases();
});
