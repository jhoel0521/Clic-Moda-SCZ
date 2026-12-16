import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto';
import { startOidcIssuer, type OidcIssuer } from './oidc-issuer.js';

const CLIENT_ID = 'cliente-de-prueba';
const REDIRECT = 'http://localhost:10012/cuenta/google/regreso';
const LOGIN = { sub: 'g-123', email: 'ana@correo.bo', emailVerified: true, name: 'Ana' };

let issuer: OidcIssuer;

beforeAll(async () => {
  issuer = await startOidcIssuer();
});

afterAll(async () => {
  await issuer.close();
});

interface Discovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
}

async function discover(): Promise<Discovery> {
  const response = await fetch(`${issuer.issuer}/.well-known/openid-configuration`);
  return (await response.json()) as Discovery;
}

// Sigue `/authorize` con PKCE sin seguir la redirección y devuelve su destino.
async function authorize(doc: Discovery, challenge: string): Promise<URL> {
  const url = new URL(doc.authorization_endpoint);
  const params = { response_type: 'code', client_id: CLIENT_ID, redirect_uri: REDIRECT };
  for (const [key, value] of Object.entries({ ...params, scope: 'openid email profile' })) {
    url.searchParams.set(key, value);
  }
  url.searchParams.set('state', 'estado-1');
  url.searchParams.set('nonce', 'nonce-1');
  url.searchParams.set('code_challenge', challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  const response = await fetch(url, { redirect: 'manual' });
  expect(response.status).toBe(302);
  return new URL(response.headers.get('location') as string);
}

function exchange(doc: Discovery, code: string, verifier: string): Promise<Response> {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    code_verifier: verifier,
  });
  body.set('redirect_uri', REDIRECT);
  const basic = Buffer.from(`${CLIENT_ID}:secreto`).toString('base64');
  return fetch(doc.token_endpoint, {
    method: 'POST',
    headers: {
      authorization: `Basic ${basic}`,
      'content-type': 'application/x-www-form-urlencoded',
    },
    body,
  });
}

const newVerifier = (): string => randomBytes(32).toString('base64url');
const challengeOf = (verifier: string): string =>
  createHash('sha256').update(verifier).digest('base64url');

// El ID token verificado con la clave del JWKS; devuelve sus campos.
async function verified(doc: Discovery, idToken: string): Promise<Record<string, unknown>> {
  const [header, payload, signature] = idToken.split('.') as [string, string, string];
  const { keys } = (await (await fetch(doc.jwks_uri)).json()) as { keys: object[] };
  const key = createPublicKey({ key: keys[0] as never, format: 'jwk' });
  const data = Buffer.from(`${header}.${payload}`);
  expect(verify('RSA-SHA256', data, key, Buffer.from(signature, 'base64url'))).toBe(true);
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
}

// Una entrada completa: autoriza con PKCE, canjea el código y verifica el ID token.
async function roundTrip(doc: Discovery, login = LOGIN) {
  const verifier = newVerifier();
  issuer.nextLogin(login);
  const back = await authorize(doc, challengeOf(verifier));
  const response = await exchange(doc, back.searchParams.get('code') as string, verifier);
  const tokens = (await response.json()) as { id_token: string; token_type: string };
  return { back, tokens, claims: await verified(doc, tokens.id_token) };
}

function flowCases(): void {
  it('descubre, autoriza con PKCE y canjea el código en un ID token verificable', async () => {
    const doc = await discover();

    const { back, tokens, claims } = await roundTrip(doc);

    expect(doc.issuer).toBe(issuer.issuer);
    expect(back.origin + back.pathname).toBe(REDIRECT);
    expect([back.searchParams.get('state'), tokens.token_type]).toEqual(['estado-1', 'Bearer']);
    expect(claims).toMatchObject({ iss: issuer.issuer, aud: CLIENT_ID, sub: 'g-123' });
    expect(claims).toMatchObject({ email: 'ana@correo.bo', email_verified: true, name: 'Ana' });
    expect(claims.nonce).toBe('nonce-1');
    expect(Number(claims.exp)).toBeGreaterThan(Number(claims.iat));
  });

  it('cancelNext redirige con access_denied y sin código', async () => {
    const doc = await discover();
    issuer.cancelNext();

    const back = await authorize(doc, challengeOf(newVerifier()));

    expect(back.searchParams.get('error')).toBe('access_denied');
    expect(back.searchParams.get('state')).toBe('estado-1');
    expect(back.searchParams.has('code')).toBe(false);
  });
}

async function codeFor(doc: Discovery, verifier: string): Promise<string> {
  issuer.nextLogin(LOGIN);
  return (await authorize(doc, challengeOf(verifier))).searchParams.get('code') as string;
}

function refusalCases(): void {
  it('un verificador equivocado da invalid_grant', async () => {
    const doc = await discover();
    const code = await codeFor(doc, newVerifier());

    const wrong = await exchange(doc, code, newVerifier());

    expect(wrong.status).toBe(400);
    expect(await wrong.json()).toEqual({ error: 'invalid_grant' });
  });

  it('un código ya canjeado da invalid_grant', async () => {
    const doc = await discover();
    const verifier = newVerifier();
    const code = await codeFor(doc, verifier);

    expect((await exchange(doc, code, verifier)).status).toBe(200);
    expect((await exchange(doc, code, verifier)).status).toBe(400);
  });

  it('sin una entrada preparada, /authorize responde 400', async () => {
    const doc = await discover();
    const url = new URL(doc.authorization_endpoint);
    url.searchParams.set('redirect_uri', REDIRECT);

    expect((await fetch(url, { redirect: 'manual' })).status).toBe(400);
  });
}

function clockCases(): void {
  it('setNow cambia el iat y el exp del ID token', async () => {
    const doc = await discover();
    const start = Date.parse('2026-12-02T10:00:00.000Z');
    issuer.setNow(() => start);

    const { claims } = await roundTrip(doc);
    issuer.setNow(() => Date.now());

    expect(claims.iat).toBe(start / 1000);
    expect(Number(claims.exp) - Number(claims.iat)).toBe(3600);
  });
}

describe('emisor OIDC de prueba', () => {
  flowCases();
  refusalCases();
  clockCases();
});
