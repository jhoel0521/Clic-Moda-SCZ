import { describe, expect, it, vi } from 'vitest';
import { privacyTerms } from './privacy-terms';

const TERMS = { neverPaidDays: 90, idleAccountDays: 365, backupDays: 14 };

const answering = (status: number, body: unknown): typeof fetch =>
  vi.fn(() => Promise.resolve(Response.json(body, { status }))) as unknown as typeof fetch;

const failing = (error: unknown): typeof fetch =>
  vi.fn(() => Promise.reject(error)) as unknown as typeof fetch;

function validCases(): void {
  it('con 200 y los tres valores los devuelve', async () => {
    expect(await privacyTerms(answering(200, TERMS))).toEqual(TERMS);
  });

  it('pide la ruta pública con un tiempo máximo', async () => {
    const fetcher = answering(200, TERMS);
    await privacyTerms(fetcher);
    const [url, init] = vi.mocked(fetcher).mock.calls[0]!;
    expect(String(url)).toMatch(/\/public\/privacy-terms$/);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });
}

function invalidCases(): void {
  it('un estado 500 da null', async () => {
    expect(await privacyTerms(answering(500, TERMS))).toBeNull();
  });

  it('un campo en texto ("90") da null', async () => {
    expect(await privacyTerms(answering(200, { ...TERMS, neverPaidDays: '90' }))).toBeNull();
  });

  it('un campo ausente, cero o decimal da null', async () => {
    const missing = { neverPaidDays: 90, idleAccountDays: 365 };
    expect(await privacyTerms(answering(200, missing))).toBeNull();
    expect(await privacyTerms(answering(200, { ...TERMS, neverPaidDays: 0 }))).toBeNull();
    expect(await privacyTerms(answering(200, { ...TERMS, idleAccountDays: 1.5 }))).toBeNull();
  });

  it('un cuerpo que no es JSON da null', async () => {
    const fetcher = vi.fn(() =>
      Promise.resolve(new Response('no es json'))
    ) as unknown as typeof fetch;
    expect(await privacyTerms(fetcher)).toBeNull();
  });
}

function failureCases(): void {
  it('un error de red da null sin lanzar', async () => {
    expect(await privacyTerms(failing(new TypeError('fetch failed')))).toBeNull();
  });

  it('una espera agotada da null sin lanzar', async () => {
    const timeout = new DOMException('The operation timed out', 'TimeoutError');
    expect(await privacyTerms(failing(timeout))).toBeNull();
  });
}

describe('privacyTerms', () => {
  validCases();
  invalidCases();
  failureCases();
});
