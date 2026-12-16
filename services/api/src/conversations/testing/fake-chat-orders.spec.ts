import { FakeClock } from '../../shared/testing/fake-clock.js';
import { chatOrdersContract } from './chat-orders.contract.js';
import { DEFAULT_RULES, FakeChatOrders } from './fake-chat-orders.js';

chatOrdersContract('fake', () => {
  const clock = new FakeClock();
  const fake = new FakeChatOrders(clock, DEFAULT_RULES);
  return {
    port: fake,
    clock,
    rules: DEFAULT_RULES,
    seedHeldOrder: async (phone) =>
      fake.seedHeldOrder(phone, new Date(clock.now().getTime() + DEFAULT_RULES.ttlSeconds * 1000)),
    expiresAt: async (orderId) => fake.expiresAt(orderId),
  };
});

describe('FakeChatOrders: fallo inyectado', () => {
  it('failNext hace fallar una sola vez la llamada siguiente', async () => {
    const fake = new FakeChatOrders(new FakeClock());
    fake.failNext('hold');

    await expect(fake.hold('+59171234567')).rejects.toThrow();
    await expect(fake.hold('+59171234567')).resolves.toBe(0);
  });
});
