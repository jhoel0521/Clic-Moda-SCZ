import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { App } from 'supertest/types.js';
import { LANGUAGE_MODEL } from '../../src/agent/application/ports/language-model.port.js';
import { CHANNEL } from '../../src/conversations/application/ports/channel.port.js';
import { RecordingChannel } from '../../src/conversations/testing/recording-channel.js';
import { resetChats } from '../conversations/chat-api.js';
import { seedTokens, startApp, type StaffTokens } from '../support/http.js';
import type { AgentCase } from './cases/case-format.js';
import { CASE_FILES, loadCases } from './cases/case-world.js';
import { seedAgentCatalog } from './fixtures/seed-agent-catalog.js';
import { CaseModel } from './support/case-model.js';
import { sendTurn, withSettlePump } from './support/send-turn.js';

interface World {
  app: INestApplication<App>;
  channel: RecordingChannel;
  model: CaseModel;
  token: string;
}

// Escribe cada turno de la clienta como ella (su teléfono y su nombre) y deja correr el trabajo.
async function playCase(world: World, item: AgentCase): Promise<void> {
  world.model.current = item;
  world.channel.reset();
  await resetChats(world.app);
  await withSettlePump(world.app, async () => {
    for (const turn of item.turns) await sendTurn(world.app, world.token, item, turn);
  });
}

// Cuántas llamadas al modelo registradas llevan el teléfono (sus 8 últimos dígitos) o el nombre del contacto.
async function leaks(world: World, item: AgentCase): Promise<number> {
  const rows: { count: string }[] = await world.app.get(DataSource).query(
    `SELECT count(*) FROM agent_model_calls
     WHERE strpos(request::text, $1) > 0 OR strpos(lower(request::text), lower($2)) > 0`,
    [item.contact.phone.slice(-8), item.contact.name]
  );
  return Number(rows[0].count);
}

const bodiesOf = async (world: World, item: AgentCase): Promise<string[]> =>
  (await world.channel.received(item.contact.phone)).map((delivery) => delivery.body);

function replyCases(file: string, get: () => World): void {
  it(`${file}: los casos con respuesta salen con su respuesta fundada`, async () => {
    const world = get();
    for (const item of loadCases(file).filter((c) => c.expect.outcome === 'REPLY')) {
      await playCase(world, item);

      expect((await bodiesOf(world, item)).join('\n'), item.id).toContain(item.groundedReply);
      expect(await leaks(world, item), `${item.id} filtra datos de la clienta`).toBe(0);
    }
  });

  it(`${file}: los casos que derivan no mandan ninguna respuesta del agente`, async () => {
    const world = get();
    for (const item of loadCases(file).filter((c) => c.expect.outcome === 'HANDOFF')) {
      await playCase(world, item);

      expect((await bodiesOf(world, item)).join('\n'), item.id).not.toContain(item.groundedReply);
      expect(await leaks(world, item), `${item.id} filtra datos de la clienta`).toBe(0);
    }
  });
}

describe('casos del agente de punta a punta', () => {
  const state = {} as { world: World };
  beforeAll(async () => {
    const channel = new RecordingChannel();
    const model = new CaseModel();
    const app = await startApp({
      env: { AGENT_MODEL: 'scripted', AGENT_MODE: 'autonomous', ORDER_SETTLE_WAIT_MS: '5000' },
      overrides: [
        { token: CHANNEL, useValue: channel },
        { token: LANGUAGE_MODEL, useValue: model },
      ],
    });
    // `seedTokens` vacía la base: primero el personal y después el catálogo, sin vaciar de nuevo.
    const tokens: StaffTokens = await seedTokens(app);
    await seedAgentCatalog(app, { truncate: false });
    state.world = { app, channel, model, token: tokens.gerente };
  });
  afterAll(async () => {
    await state.world.app.close();
  });

  for (const file of CASE_FILES) describe(file, () => replyCases(file, () => state.world));
});
