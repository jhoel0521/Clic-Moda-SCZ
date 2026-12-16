import { DataSource } from 'typeorm';
import { SimulatorChannel } from '../../src/conversations/infrastructure/simulator/simulator-channel.js';
import { channelContract } from '../../src/conversations/testing/channel.contract.js';
import { newDataSource } from '../inventory/legacy-migrations.js';

let db: DataSource;

beforeAll(async () => {
  db = await newDataSource();
});

afterAll(async () => {
  await db.destroy();
});

// CC «Contract with the simulator»
channelContract('simulador con Postgres', async () => {
  await db.query('TRUNCATE simulator_deliveries');
  return {
    channel: new SimulatorChannel(db),
    received: async (to) => {
      const rows: { provider_message_id: string; body: string }[] = await db.query(
        'SELECT provider_message_id, body FROM simulator_deliveries WHERE to_phone = $1 ORDER BY created_at',
        [to]
      );
      return rows.map((r) => ({ providerMessageId: r.provider_message_id, body: r.body }));
    },
  };
});
