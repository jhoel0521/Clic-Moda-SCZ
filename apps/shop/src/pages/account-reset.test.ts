import { afterEach, describe, expect, it, vi } from 'vitest';
import { callsTo, visibleText, visit, type Visit } from '../test/account-harness';
import NuevaClave from './cuenta/nueva-clave.astro';

afterEach(() => vi.unstubAllGlobals());

const submit = (form: Record<string, string>, options: Visit = {}) =>
  visit(NuevaClave, '/cuenta/nueva-clave?t=abc', { method: 'POST', form, ...options });
const reset = (status: number, body?: unknown) => ({
  world: { accountReplies: { 'POST /customer/auth/reset': { status, body } } },
});

// Lo que el enlace puede gastar es la API de la cuenta; la configuración de la tienda es de lectura.
const accountCalls = (seen: { api: { pathname: string }[] }) =>
  seen.api.filter((call) => call.pathname.startsWith('/customer'));

function previewCases(): void {
  it('SAP Link preview: el GET pinta el formulario y no llama a la API', async () => {
    const seen = await visit(NuevaClave, '/cuenta/nueva-clave?t=abc');
    const html = await seen.text();
    expect(seen.response.status).toBe(200);
    expect(html).toContain('name="t" value="abc"');
    expect(html).toContain('autocomplete="new-password"');
    expect(accountCalls(seen)).toHaveLength(0);
  });

  it('SAP Referrer policy: la respuesta trae no-referrer', async () => {
    const seen = await visit(NuevaClave, '/cuenta/nueva-clave?t=abc');
    expect(seen.response.headers.get('referrer-policy')).toBe('no-referrer');
    expect(seen.response.headers.get('cache-control')).toBe('private, no-store');
  });

  it('sin código en la dirección dice que pida otro enlace', async () => {
    const seen = await visit(NuevaClave, '/cuenta/nueva-clave');
    expect(visibleText(await seen.text())).toContain('El enlace venció o ya se usó');
    expect(accountCalls(seen)).toHaveLength(0);
  });
}

function useCases(): void {
  it('SAP New password set: la API recibe el código y la clave, 303 a entrar y sin cookie', async () => {
    const seen = await submit({ t: 'abc', clave: 'clave-nueva-1' });
    expect(callsTo(seen.api, 'POST', '/customer/auth/reset')[0]?.body).toEqual({
      token: 'abc',
      password: 'clave-nueva-1',
    });
    expect(seen.response.status).toBe(303);
    expect(seen.location).toBe('/cuenta/entrar?aviso=clave-nueva');
    expect(seen.cookie('cuenta')).toBeUndefined();
  });

  it('SAP Expired link: un 404 dice que venció y ofrece escribir a la tienda', async () => {
    const seen = await submit({ t: 'abc', clave: 'clave-nueva-1' }, reset(404));
    const html = await seen.text();
    expect(visibleText(html)).toContain('El enlace venció o ya se usó');
    expect(visibleText(html)).toContain('Escribir a la tienda');
  });

  it('un 422 sale junto al campo y conserva el enlace para reintentar', async () => {
    const body = { issues: [{ field: 'password', message: 'Usa al menos 8 caracteres' }] };
    const seen = await submit({ t: 'abc', clave: 'corta' }, reset(422, body));
    const html = await seen.text();
    expect(html).toContain('Usa al menos 8 caracteres');
    expect(html).toContain('name="t" value="abc"');
  });
}

describe('vista previa y cabeceras', previewCases);
describe('usar el enlace', useCases);
