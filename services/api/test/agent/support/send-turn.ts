import type { INestApplication } from '@nestjs/common';
import type { App } from 'supertest/types.js';
import { jpeg, simulatorInbound } from '../../conversations/chat-api.js';
import { drainAll } from '../../support/work.js';

export { withSettlePump } from '../../support/work.js';
import type { AgentCase, CaseTurn } from '../cases/case-format.js';

// Escribe un turno de la clienta con su teléfono y su nombre (un adjunto va como foto) y deja correr el trabajo.
export async function sendTurn(
  app: INestApplication<App>,
  token: string,
  item: AgentCase,
  turn: CaseTurn
): Promise<void> {
  const fields = { phone: item.contact.phone, name: item.contact.name };
  const text = turn.text ?? undefined;
  const file = turn.attachment
    ? { bytes: jpeg(2048), filename: 'foto.jpg', contentType: 'image/jpeg' }
    : undefined;
  await simulatorInbound(app, token, { ...fields, body: text }, file).expect(201);
  await drainAll(app);
}
