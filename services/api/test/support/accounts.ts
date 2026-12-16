import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';

export const CUSTOMER_PASSWORD = 'clave-de-prueba-1';
export const CUSTOMER_COOKIE_NAME = 'clic_customer_sid';

// La cuenta como la ve la clienta (D9): nunca lleva el hash.
export interface CustomerAccountBody {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  phoneValidated: boolean;
  hasPassword: boolean;
  hasGoogle: boolean;
  profileComplete: boolean;
}

export interface SignedUpCustomer {
  account: CustomerAccountBody;
  // `clic_customer_sid=<valor>`, listo para la cabecera `Cookie` de las siguientes llamadas.
  cookie: string;
}

export interface SignUpInput {
  email?: string;
  password?: string;
  // IP de la clienta (`X-Forwarded-For`); la app solo la respeta con `TRUST_PROXY` puesto.
  ip?: string;
}

// Los límites de entrada de clientas muy altos: todas las peticiones de supertest salen de la misma
// IP, así que una e2e que registra o hace entrar muchas veces los sube (salvo la de los límites).
export const OPEN_CUSTOMER_LIMITS = { CUSTOMER_AUTH_LIMIT: '1000', CUSTOMER_LOGIN_LIMIT: '1000' };

// Los `Set-Cookie` de una respuesta, sea una cabecera o varias.
export function setCookiesOf(res: request.Response): string[] {
  const header = res.headers['set-cookie'] as string[] | string | undefined;
  return typeof header === 'string' ? [header] : (header ?? []);
}

// El `Set-Cookie` completo (con sus atributos) de la sesión de clienta. Falla si no lo trae.
export function customerSetCookie(res: request.Response): string {
  const found = setCookiesOf(res).find((cookie) => cookie.startsWith(`${CUSTOMER_COOKIE_NAME}=`));
  if (!found) throw new Error(`La respuesta no trae la cookie ${CUSTOMER_COOKIE_NAME}`);
  return found;
}

// La cookie de sesión de clienta de una respuesta, como par `nombre=valor`. Falla si no la trae.
export const customerCookie = (res: request.Response): string =>
  customerSetCookie(res).split(';')[0] as string;

// Registra una clienta con `POST /customer/auth/signup` (D9: 201 con la cuenta y la cookie de
// sesión). Sin correo usa uno nuevo, así que dos llamadas seguidas dan dos cuentas distintas.
export async function signUpCustomer(
  app: INestApplication<App>,
  input: SignUpInput = {}
): Promise<SignedUpCustomer> {
  const email = input.email ?? `clienta-${randomUUID()}@pruebas.example.bo`;
  const req = request(app.getHttpServer()).post('/customer/auth/signup');
  if (input.ip) req.set('X-Forwarded-For', input.ip);
  const res = await req.send({ email, password: input.password ?? CUSTOMER_PASSWORD }).expect(201);
  return { account: res.body as CustomerAccountBody, cookie: customerCookie(res) };
}

// Entra con `POST /customer/auth/login` (D9: 200 con la cuenta y la cookie de sesión). Es otra
// sesión de la misma cuenta, como la de otro navegador.
export async function loginCustomer(
  app: INestApplication<App>,
  email: string,
  password: string = CUSTOMER_PASSWORD
): Promise<SignedUpCustomer> {
  const res = await request(app.getHttpServer())
    .post('/customer/auth/login')
    .send({ email, password })
    .expect(200);
  return { account: res.body as CustomerAccountBody, cookie: customerCookie(res) };
}

export interface ProfileInput {
  name?: string;
  phone?: string;
}

// Completa el perfil de la cuenta con `PATCH /customer/me` y devuelve la cuenta como quedó.
export async function saveProfile(
  app: INestApplication<App>,
  cookie: string,
  profile: ProfileInput
): Promise<CustomerAccountBody> {
  const res = await request(app.getHttpServer())
    .patch('/customer/me')
    .set('Cookie', cookie)
    .send(profile)
    .expect(200);
  return res.body as CustomerAccountBody;
}
