import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { IssueCartUseCase } from '../../src/orders/application/use-cases/issue-cart.use-case.js';

export interface LineBody {
  variantId: string;
  units: number;
}

export const unit = (variantId: string, units = 1): LineBody => ({ variantId, units });
export const newKey = (): string => `clave-${randomUUID()}`;

// El cuerpo de un pedido válido de Atención (`PICKUP`, un par); cada caso reemplaza campos con `extra`.
export const orderBody = (variantId: string, extra: object = {}): Record<string, unknown> => ({
  ...{ customer: { phone: '+59170000010' }, deliveryMode: 'PICKUP' },
  lines: [unit(variantId)],
  ...extra,
});

// POST /orders con el token dado; `key` null omite la cabecera `Idempotency-Key`.
export function postOrder(
  app: INestApplication<App>,
  token: string,
  body: object,
  key: string | null = newKey()
) {
  const req = request(app.getHttpServer()).post('/orders').set('Authorization', `Bearer ${token}`);
  if (key !== null) req.set('Idempotency-Key', key);
  return req.send(body);
}

// Emite un carrito con el caso de uso (no gasta el cupo HTTP de emisión) y devuelve su código.
export async function issueCode(
  app: INestApplication<App>,
  lines: LineBody[],
  ref: string | null = null
): Promise<string> {
  return (await app.get(IssueCartUseCase).execute({ lines, ref })).code;
}
