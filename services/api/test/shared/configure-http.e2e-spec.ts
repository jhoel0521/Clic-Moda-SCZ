import type { INestApplication } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { startApp } from '../support/http.js';

const FORWARDED = '203.0.113.7';

async function ipSeenWith(trustProxy: string | undefined): Promise<string> {
  const app = await startApp({
    env: trustProxy === undefined ? {} : { TRUST_PROXY: trustProxy },
    beforeInit: (a) => {
      a.use('/__ip', (req: { ip: string }, res: { json: (body: object) => void }) =>
        res.json({ ip: req.ip })
      );
    },
  });
  try {
    const res = await request(app.getHttpServer()).get('/__ip').set('X-Forwarded-For', FORWARDED);
    return res.body.ip;
  } finally {
    await app.close();
  }
}

describe('configureHttp: cómo se lee TRUST_PROXY', () => {
  it.each([undefined, 'loopback', 'true', '1', '127.0.0.1,10.0.0.5'])(
    'con %s se lee la IP reenviada',
    async (value) => {
      expect(await ipSeenWith(value)).toBe(FORWARDED);
    }
  );

  it.each(['false', '10.0.0.0/8'])('con %s se ignora la cabecera', async (value) => {
    expect(await ipSeenWith(value)).not.toBe(FORWARDED);
  });
});

describe('configureHttp: aviso de cabecera sin confianza', () => {
  let app: INestApplication<App>;

  afterEach(async () => {
    vi.restoreAllMocks();
    await app.close();
  });

  it('avisa una sola vez', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    app = await startApp({ env: { TRUST_PROXY: 'false' } });
    for (let i = 0; i < 2; i++) {
      await request(app.getHttpServer()).get('/health').set('X-Forwarded-For', FORWARDED);
    }

    expect(warn).toHaveBeenCalledTimes(1);
  });
});
