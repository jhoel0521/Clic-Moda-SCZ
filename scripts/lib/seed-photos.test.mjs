import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyPlan, groupBySlug, loginPanel, logout, parseName, plan } from './seed-photos.mjs';

describe('parseName', () => {
  it('lee slug y orden y reconoce el tipo de imagen', () => {
    assert.deepEqual(parseName('Bota-Andes-2.JPG'), {
      name: 'Bota-Andes-2.JPG',
      slug: 'bota-andes',
      order: 2,
      type: 'image/jpeg',
    });
  });

  it('ignora lo que no tiene el formato <slug>-<n>.<ext>', () => {
    for (const name of ['notas.txt', 'bota.jpg', 'bota-x.jpg', 'bota-1.gif']) {
      assert.equal(parseName(name), null);
    }
  });
});

describe('groupBySlug', () => {
  it('ordena por número (la 1 es la principal) y tope de 8', () => {
    const names = ['a-3.jpg', 'a-1.jpg', 'a-2.png', ...Array.from({ length: 9 }, (_, i) => `b-${i + 1}.jpg`)];

    const groups = groupBySlug(names);

    assert.deepEqual(groups.get('a').map((file) => file.order), [1, 2, 3]);
    assert.equal(groups.get('b').length, 8);
  });
});

describe('plan', () => {
  const groups = groupBySlug(['bota-1.jpg', 'taco-1.jpg', 'ghost-1.jpg']);
  const products = [
    { slug: 'bota', id: '1', name: 'Bota', photos: [] },
    { slug: 'taco', id: '2', name: 'Taco', photos: ['m1'] },
  ];

  it('omite los que no existen y los que ya tienen fotos', () => {
    const skips = plan(groups, products).map((item) => [item.slug, item.skip ?? null]);

    assert.deepEqual(skips, [
      ['bota', null],
      ['taco', 'ya tiene fotos (usa --force)'],
      ['ghost', 'no existe ese producto'],
    ]);
  });

  it('con --force reemplaza las que ya tienen', () => {
    assert.equal(plan(groups, products, { force: true }).find((i) => i.slug === 'taco').skip, undefined);
  });
});

describe('applyPlan', () => {
  it('sube cada foto en orden y las asigna de una vez al producto', async () => {
    const calls = [];
    const fetcher = (url, init) => {
      calls.push([init.method, url.replace('http://api', ''), init.body instanceof FormData ? init.body.get('alt') : init.body]);
      const body = url.endsWith('/media') ? { id: `m${calls.length}` } : {};
      return Promise.resolve(Response.json(body));
    };
    const item = plan(groupBySlug(['bota-2.jpg', 'bota-1.jpg']), [{ slug: 'bota', id: 'P1', name: 'Bota', photos: [] }])[0];

    const count = await applyPlan({ api: 'http://api', fetcher, token: 't' }, item, () => Buffer.from('x'));

    assert.equal(count, 2);
    assert.deepEqual(calls, [
      ['POST', '/media', 'Bota, foto 1'],
      ['POST', '/media', 'Bota, foto 2'],
      ['PUT', '/catalog/products/P1/photos', JSON.stringify({ photos: [{ mediaId: 'm1', color: null }, { mediaId: 'm2', color: null }] })],
    ]);
  });

  it('manda el color de cada foto y null cuando no tiene', async () => {
    const bodies = [];
    const fetcher = (url, init) => {
      if (init.method === 'PUT') bodies.push(JSON.parse(init.body));
      return Promise.resolve(Response.json(url.endsWith('/media') ? { id: 'm' } : {}));
    };
    const item = plan(groupBySlug(['bota-1.jpg', 'bota-2.jpg']), [{ slug: 'bota', id: 'P1', name: 'Bota', photos: [] }])[0];
    item.files[1].color = 'Beige';

    await applyPlan({ api: 'http://api', fetcher, token: 't' }, item, () => Buffer.from('x'));

    assert.deepEqual(bodies, [{ photos: [{ mediaId: 'm', color: null }, { mediaId: 'm', color: 'Beige' }] }]);
  });

  it('si una subida falla no asigna nada', async () => {
    const fetcher = () => Promise.resolve(new Response('no', { status: 422 }));
    const item = plan(groupBySlug(['bota-1.jpg']), [{ slug: 'bota', id: 'P1', name: 'Bota', photos: [] }])[0];

    await assert.rejects(applyPlan({ api: 'http://api', fetcher, token: 't' }, item, () => Buffer.from('x')), /HTTP 422/);
  });
});

describe('por el panel', () => {
  it('entra por /api/login con su Origin y se queda con la cookie', async () => {
    const calls = [];
    const fetcher = (url, init) => {
      calls.push([url, init.headers.Origin]);
      const headers = new Headers();
      headers.append('set-cookie', 'clic_admin_session=abc; Path=/; HttpOnly; Secure');
      return Promise.resolve(new Response('{}', { status: 200, headers }));
    };

    const session = await loginPanel({ panel: 'https://panel.test/algo', fetcher, email: 'a@b.c', password: 'x' });

    assert.deepEqual(calls, [['https://panel.test/api/login', 'https://panel.test']]);
    assert.deepEqual(session, {
      api: 'https://panel.test/api',
      headers: { Cookie: 'clic_admin_session=abc', Origin: 'https://panel.test' },
    });
  });

  it('las subidas llevan la cookie y el Origin, no un token', async () => {
    const seen = [];
    const fetcher = (url, init) => {
      seen.push(init.headers);
      return Promise.resolve(Response.json(url.endsWith('/media') ? { id: 'm1' } : {}));
    };
    const item = plan(groupBySlug(['bota-1.jpg']), [{ slug: 'bota', id: 'P1', name: 'Bota', photos: [] }])[0];
    const headers = { Cookie: 'c=1', Origin: 'https://panel.test' };

    await applyPlan({ api: 'https://panel.test/api', fetcher, headers }, item, () => Buffer.from('x'));

    assert.equal(seen.length, 2);
    for (const sent of seen) {
      assert.equal(sent.Cookie, 'c=1');
      assert.equal(sent.Origin, 'https://panel.test');
      assert.equal(sent.Authorization, undefined);
    }
  });
});

describe('logout', () => {
  const recorder = (status) => {
    const calls = [];
    const fetcher = (url, init) => {
      calls.push({ url, method: init.method, headers: init.headers, body: init.body });
      return Promise.resolve(new Response(status === 204 ? null : 'no', { status }));
    };
    return { calls, fetcher };
  };

  it('por el panel: POST /api/logout con la cookie y el Origin', async () => {
    const { calls, fetcher } = recorder(200);
    const headers = { Cookie: 'c=1', Origin: 'https://panel.test' };

    await logout({ api: 'https://panel.test/api', fetcher, headers });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://panel.test/api/logout');
    assert.equal(calls[0].method, 'POST');
    assert.equal(calls[0].headers.Cookie, 'c=1');
    assert.equal(calls[0].headers.Origin, 'https://panel.test');
    assert.equal(calls[0].body, JSON.stringify({ everywhere: false }));
  });

  it('directo: POST /auth/logout con el token de la API', async () => {
    const { calls, fetcher } = recorder(204);

    await logout({ api: 'http://api', fetcher, token: 't' });

    assert.equal(calls[0].url, 'http://api/auth/logout');
    assert.equal(calls[0].method, 'POST');
    assert.equal(calls[0].headers.Authorization, 'Bearer t');
  });

  it('si la API responde con error, lanza para que el script avise', async () => {
    const { fetcher } = recorder(502);

    await assert.rejects(logout({ api: 'http://api', fetcher, token: 't' }), /HTTP 502/);
  });
});
