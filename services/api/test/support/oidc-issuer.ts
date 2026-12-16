import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

// Un emisor OIDC de prueba (D4): corre en `127.0.0.1` con un puerto libre y firma ID tokens RS256. Lo
// usan las e2e de Google para recorrer el flujo completo sin salir de la máquina.

const KID = 'oidc-test-key';
const TOKEN_LIFETIME_SECONDS = 3600;

// La persona que entra con Google en la próxima entrada.
export interface OidcLogin {
  sub: string;
  email: string;
  emailVerified: boolean;
  name?: string;
}

export interface OidcIssuer {
  // La dirección del emisor (`GOOGLE_ISSUER`); el `issuer` de su documento de descubrimiento.
  readonly issuer: string;
  // Prepara la siguiente entrada: el próximo `/authorize` redirige con un código de esta persona.
  nextLogin(login: OidcLogin): void;
  // La siguiente entrada termina con `error=access_denied` (la clienta canceló en Google).
  cancelNext(): void;
  // Cambia el reloj con que se firman `iat` y `exp` (milisegundos); por defecto, la hora real.
  setNow(now: () => number): void;
  close(): Promise<void>;
}

interface PendingCode {
  login: OidcLogin;
  nonce: string | null;
  clientId: string;
  redirectUri: string;
  challenge: string;
}

type Prepared = OidcLogin | 'cancel' | null;

const encode = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString('base64url');

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readForm(req: IncomingMessage): Promise<URLSearchParams> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
}

// El cliente del canje: de la cabecera `Basic` o del cuerpo.
function clientIdOf(req: IncomingMessage, form: URLSearchParams): string {
  const basic = /^Basic (.+)$/i.exec(req.headers.authorization ?? '')?.[1];
  if (!basic) return form.get('client_id') ?? '';
  const [id = ''] = Buffer.from(basic, 'base64').toString('utf8').split(':');
  return decodeURIComponent(id);
}

const challengeOf = (verifier: string): string =>
  createHash('sha256').update(verifier).digest('base64url');

class TestOidcIssuer implements OidcIssuer {
  private readonly keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
  private readonly codes = new Map<string, PendingCode>();
  private readonly server: Server = createServer((req, res) => void this.route(req, res));
  private prepared: Prepared = null;
  private clock: () => number = () => Date.now();
  private base = '';

  get issuer(): string {
    return this.base;
  }

  async listen(): Promise<this> {
    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve));
    this.base = `http://127.0.0.1:${String((this.server.address() as AddressInfo).port)}`;
    return this;
  }

  nextLogin(login: OidcLogin): void {
    this.prepared = login;
  }

  cancelNext(): void {
    this.prepared = 'cancel';
  }

  setNow(now: () => number): void {
    this.clock = now;
  }

  close(): Promise<void> {
    return new Promise((resolve) => {
      this.server.close(() => resolve());
      this.server.closeAllConnections();
    });
  }

  private async route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', this.base);
    const key = `${req.method ?? 'GET'} ${url.pathname}`;
    if (key === 'GET /.well-known/openid-configuration') return json(res, 200, this.discovery());
    if (key === 'GET /jwks') return json(res, 200, { keys: [this.jwk()] });
    if (key === 'GET /authorize') return this.authorize(url.searchParams, res);
    if (key === 'POST /token') return this.token(req, res);
    return json(res, 404, { error: 'not_found' });
  }

  private discovery(): Record<string, unknown> {
    return {
      ...{ issuer: this.base, authorization_endpoint: `${this.base}/authorize` },
      ...{ token_endpoint: `${this.base}/token`, jwks_uri: `${this.base}/jwks` },
      ...{ response_types_supported: ['code'], subject_types_supported: ['public'] },
      ...{ id_token_signing_alg_values_supported: ['RS256'] },
      ...{ token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'] },
      ...{ code_challenge_methods_supported: ['S256'], scopes_supported: ['openid', 'email'] },
    };
  }

  private jwk(): Record<string, unknown> {
    const publicJwk = this.keys.publicKey.export({ format: 'jwk' });
    return { ...publicJwk, kid: KID, use: 'sig', alg: 'RS256' };
  }

  // Redirige al `redirect_uri` con el código de la persona preparada, o con `access_denied`.
  private authorize(query: URLSearchParams, res: ServerResponse): void {
    const redirect = query.get('redirect_uri');
    const prepared = this.prepared;
    if (!redirect || prepared === null) return json(res, 400, { error: 'invalid_request' });
    this.prepared = null;
    const target = new URL(redirect);
    const state = query.get('state');
    if (state) target.searchParams.set('state', state);
    if (prepared === 'cancel') target.searchParams.set('error', 'access_denied');
    else this.grant(query, prepared, target);
    res.writeHead(302, { location: target.toString() });
    res.end();
  }

  // Guarda lo que el canje comprobará y pone el código y el `iss` en la dirección de regreso.
  private grant(query: URLSearchParams, login: OidcLogin, target: URL): void {
    const code = randomBytes(16).toString('hex');
    this.codes.set(code, {
      login,
      nonce: query.get('nonce'),
      clientId: query.get('client_id') ?? '',
      redirectUri: query.get('redirect_uri') ?? '',
      challenge: query.get('code_challenge') ?? '',
    });
    target.searchParams.set('code', code);
    target.searchParams.set('iss', this.base);
  }

  // Canjea el código una sola vez, con PKCE y el mismo `redirect_uri` de la petición.
  private async token(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const form = await readForm(req);
    const pending = this.codes.get(form.get('code') ?? '');
    this.codes.delete(form.get('code') ?? '');
    const verifier = form.get('code_verifier') ?? '';
    const valid = pending && pending.redirectUri === form.get('redirect_uri');
    if (!valid || challengeOf(verifier) !== pending.challenge) {
      return json(res, 400, { error: 'invalid_grant' });
    }
    const audience = clientIdOf(req, form) || pending.clientId;
    json(res, 200, {
      ...{ access_token: randomBytes(16).toString('hex'), token_type: 'Bearer' },
      ...{ expires_in: TOKEN_LIFETIME_SECONDS, scope: 'openid email profile' },
      id_token: this.idToken(pending, audience),
    });
  }

  private idToken(pending: PendingCode, audience: string): string {
    const iat = Math.floor(this.clock() / 1000);
    const { login } = pending;
    const claims = {
      ...{ iss: this.base, aud: audience, sub: login.sub, email: login.email },
      ...{ email_verified: login.emailVerified, name: login.name },
      ...{ nonce: pending.nonce ?? undefined, iat, exp: iat + TOKEN_LIFETIME_SECONDS },
    };
    return signJwt(claims, this.keys.privateKey);
  }
}

// Un JWT RS256 con `kid`; el JSON deja fuera los campos `undefined`.
function signJwt(claims: Record<string, unknown>, key: KeyObject): string {
  const header = encode({ alg: 'RS256', typ: 'JWT', kid: KID });
  const data = `${header}.${encode(claims)}`;
  return `${data}.${sign('RSA-SHA256', Buffer.from(data), key).toString('base64url')}`;
}

export async function startOidcIssuer(): Promise<OidcIssuer> {
  return new TestOidcIssuer().listen();
}
