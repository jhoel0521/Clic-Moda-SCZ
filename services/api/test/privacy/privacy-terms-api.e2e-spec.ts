import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { startApp } from '../support/http.js';

async function termsOf(env?: Record<string, string>) {
  const app: INestApplication<App> = await startApp(env ? { env } : {});
  try {
    return await request(app.getHttpServer()).get('/public/privacy-terms');
  } finally {
    await app.close();
  }
}

describe('GET /public/privacy-terms', () => {
  // DR «Terms by default»
  it('con la configuración por defecto responde 200 con los tres plazos, sin sesión', async () => {
    const res = await termsOf();

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ neverPaidDays: 90, idleAccountDays: 365, backupDays: 14 });
    expect(res.headers['cache-control']).toBe('public, max-age=15');
    expect(res.headers.etag).toBeDefined();
  });

  it('con RETENTION_NEVER_PAID_DAYS=120 responde neverPaidDays 120 y solo tres claves', async () => {
    const res = await termsOf({ RETENTION_NEVER_PAID_DAYS: '120' });

    expect(res.body.neverPaidDays).toBe(120);
    expect(Object.keys(res.body).sort()).toEqual([
      'backupDays',
      'idleAccountDays',
      'neverPaidDays',
    ]);
  });

  it('con BACKUP_KEEP_DAYS=30 publica los 30 días de las copias', async () => {
    const res = await termsOf({ BACKUP_KEEP_DAYS: '30' });

    expect(res.body.backupDays).toBe(30);
  });
});
