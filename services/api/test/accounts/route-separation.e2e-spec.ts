import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { OPEN_CUSTOMER_LIMITS, signUpCustomer } from '../support/accounts.js';
import { seedTokens, startApp, type StaffTokens } from '../support/http.js';
import { listRoutes, type RouteInfo } from '../support/routes.js';

// Recorrer todas las rutas toma más que el tiempo por defecto de una prueba.
const LOOP_TIMEOUT_MS = 60_000;

let app: INestApplication<App>;
let tokens: StaffTokens;
let routes: RouteInfo[];
let cookie: string;

beforeAll(async () => {
  app = await startApp({ env: OPEN_CUSTOMER_LIMITS });
  tokens = await seedTokens(app);
  routes = listRoutes(app);
  cookie = (await signUpCustomer(app)).cookie;
});

afterAll(async () => {
  await app.close();
});

const of = (kind: RouteInfo['kind']): RouteInfo[] => routes.filter((route) => route.kind === kind);
const label = (route: RouteInfo): string => `${route.method.toUpperCase()} ${route.template}`;

// Llama a la ruta con el cuerpo `{}` y las credenciales que se den.
function hit(route: RouteInfo, headers: Record<string, string> = {}): request.Test {
  const req = request(app.getHttpServer())[route.method](route.path);
  for (const [name, value] of Object.entries(headers)) req.set(name, value);
  return route.method === 'get' || route.method === 'delete' ? req : req.send({});
}

describe('la ruta de avisos del pedido', () => {
  it('la ruta de avisos del pedido es pública y no pide sesión de nadie', () => {
    const live = routes.find((route) => route.template === '/public/orders/:id/live');

    expect(live).toMatchObject({ method: 'get', kind: 'public', optional: false });
    expect(of('staff').map(label)).not.toContain('GET /public/orders/:id/live');
  });
});

describe('la tabla de rutas', () => {
  it('encuentra rutas del personal, de clienta y públicas', () => {
    expect(of('staff').length).toBeGreaterThan(0);
    expect(of('customer').length).toBeGreaterThan(0);
    expect(of('public').length).toBeGreaterThan(0);
  });

  it('ninguna ruta es a la vez `@Public()` y de clienta', () => {
    expect(routes.filter((route) => route.publicAndCustomer).map(label)).toEqual([]);
  });

  it('cada ruta de `customer-accounts` lleva `@Roles`', () => {
    const own = routes.filter((route) => route.template.startsWith('/customer-accounts'));

    expect(own.length).toBeGreaterThan(0);
    expect(own.filter((route) => !route.hasRoles).map(label)).toEqual([]);
  });

  it('las rutas de clienta incluyen las de pedidos de `orders`', () => {
    const templates = of('customer').map((route) => route.template);

    expect(templates).toEqual(
      expect.arrayContaining(['/customer/me', '/customer/orders', '/public/orders'])
    );
  });
});

describe('SA «Customer session on staff routes»', () => {
  it(
    'cada ruta del personal con solo la cookie de una clienta da 401 `missing_credentials`',
    async () => {
      const answers: string[] = [];
      for (const route of of('staff')) {
        const res = await hit(route, { Cookie: cookie });
        const same = res.status === 401 && res.body.errorCode === 'missing_credentials';
        if (!same) answers.push(`${label(route)} -> ${String(res.status)}`);
      }

      expect(answers).toEqual([]);
    },
    LOOP_TIMEOUT_MS
  );
});

// Con el token del Gerente una ruta de clienta responde como si no hubiera credenciales.
async function asIfAnonymous(route: RouteInfo): Promise<string | null> {
  const withToken = await hit(route, { Authorization: `Bearer ${tokens.gerente}` });
  const anonymous = await hit(route);
  const mandatory = !route.optional;
  const refused = withToken.status === 401 && anonymous.status === 401;
  if (mandatory ? !refused : withToken.status !== anonymous.status) return label(route);
  return null;
}

describe('SA «Staff token on customer routes»', () => {
  it(
    'las que exigen sesión dan 401 y las de sesión opcional responden como sin sesión',
    async () => {
      const wrong: string[] = [];
      for (const route of of('customer')) {
        const problem = await asIfAnonymous(route);
        if (problem) wrong.push(problem);
      }

      expect(wrong).toEqual([]);
    },
    LOOP_TIMEOUT_MS
  );

  // CA «Customer lost her phone»
  it('`POST /customer/auth/logout/all` es una ruta de clienta que exige sesión', () => {
    const route = of('customer').find((r) => label(r) === 'POST /customer/auth/logout/all');

    expect(route).toMatchObject({ optional: false, publicAndCustomer: false });
  });

  it('las rutas de sesión opcional son `POST /customer/auth/logout` y `POST /public/orders`', () => {
    const optional = of('customer')
      .filter((route) => route.optional)
      .map(label);

    expect(optional.sort()).toEqual(['POST /customer/auth/logout', 'POST /public/orders']);
  });
});

describe('SA «Both credentials together»', () => {
  it('`GET /auth/me` con el token del Gerente y una cookie de clienta responde con el Gerente', async () => {
    const res = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${tokens.gerente}`)
      .set('Cookie', cookie)
      .expect(200);

    expect(res.body.email).toBe('gerente@tienda.com');
    expect(JSON.stringify(res.body)).not.toMatch(/customer|clic_customer_sid/i);
  });
});
