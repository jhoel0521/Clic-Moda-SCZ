import { FakeClock } from '../../../shared/testing/fake-clock.js';
import {
  buildCustomerAuthenticationOptions,
  CUSTOMER_SESSION_IDLE_DAYS,
  type CustomerAuthSettings,
} from './customer-authentication.options.js';

const SHOP = 'https://tienda.example.bo';
const GOOGLE = { googleClientId: 'id-de-prueba', googleClientSecret: 'secreto-de-prueba' };

const build = (settings: Partial<CustomerAuthSettings> = {}, clock = new FakeClock()) =>
  buildCustomerAuthenticationOptions({ shopPublicUrl: SHOP, ...settings }, clock);

const providersOf = (settings: Partial<CustomerAuthSettings>) => {
  const { providers } = build(settings).oidc ?? {};
  if (typeof providers !== 'function') throw new Error('Los proveedores deben ser una función');
  return providers;
};

function termCases(): void {
  // CA «Used for years», CA «Expired session»
  it('fija la cookie y los plazos: 365 días sin uso y tope de 100 años', () => {
    const { session } = build();

    expect(CUSTOMER_SESSION_IDLE_DAYS).toBe(365);
    expect(session).toMatchObject({
      cookieName: 'clic_customer_sid',
      absoluteTtl: '36500d',
      idleTtl: '365d',
      touchInterval: '1h',
      cookie: { secure: false, sameSite: 'lax', path: '/' },
    });
  });
}

function sessionCases(): void {
  it('`now` devuelve la hora del reloj recibido, en la sesión y en Google', () => {
    const clock = new FakeClock(new Date('2026-12-01T10:00:00Z'));
    const { session, oidc } = build({}, clock);
    const before = session?.now?.();

    clock.advance(60_000);

    expect(before).toBe(new Date('2026-12-01T10:00:00Z').getTime());
    expect(session?.now?.()).toBe((before as number) + 60_000);
    expect(oidc?.now?.()).toBe((before as number) + 60_000);
  });

  it('guarda el user-agent recortado a 200 caracteres', () => {
    const metadata = build().session?.metadata?.({ headers: { 'user-agent': 'x'.repeat(300) } });

    expect(metadata).toEqual({ userAgent: 'x'.repeat(200) });
  });
}

function googleCases(): void {
  it('con las dos credenciales, `google` usa el emisor y los ámbitos pedidos', async () => {
    const config = await providersOf({ ...GOOGLE, googleIssuer: 'http://127.0.0.1:9999' })(
      'google'
    );

    expect(config).toMatchObject({
      issuer: 'http://127.0.0.1:9999',
      clientId: 'id-de-prueba',
      clientSecret: 'secreto-de-prueba',
      scopes: ['openid', 'email', 'profile'],
    });
  });

  // CA «Empty issuer»
  it('con el emisor ausente o vacío usa el de Google', async () => {
    const absent = await providersOf(GOOGLE)('google');
    const empty = await providersOf({ ...GOOGLE, googleIssuer: '' })('google');

    expect(absent).toMatchObject({ issuer: 'https://accounts.google.com' });
    expect(empty).toMatchObject({ issuer: 'https://accounts.google.com' });
  });

  it('sin las credenciales, o con otro nombre, no hay proveedor', async () => {
    expect(await providersOf({})('google')).toBeUndefined();
    expect(await providersOf({ googleClientId: 'solo-id' })('google')).toBeUndefined();
    expect(await providersOf(GOOGLE)('github')).toBeUndefined();
  });
}

function oidcCases(): void {
  it('el regreso es `<SHOP_PUBLIC_URL>/cuenta/:provider/regreso`, sin barra doble', () => {
    expect(build().oidc?.callbackUrl).toBe(`${SHOP}/cuenta/:provider/regreso`);
    expect(build({ shopPublicUrl: `${SHOP}/` }).oidc?.callbackUrl).toBe(
      `${SHOP}/cuenta/:provider/regreso`
    );
  });

  it('la transacción dura 10 minutos y su cookie va sin `Secure` ni destino fijo', () => {
    const { oidc } = build();

    expect(oidc).toMatchObject({ transactionTtl: '10m', cookie: { secure: false } });
    expect(oidc?.redirectAfterLogin).toBeUndefined();
  });
}

describe('buildCustomerAuthenticationOptions: plazos', termCases);
describe('buildCustomerAuthenticationOptions: sesión', sessionCases);
describe('buildCustomerAuthenticationOptions: Google', googleCases);
describe('buildCustomerAuthenticationOptions: regreso', oidcCases);
