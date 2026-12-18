import { FakeReturnRestock } from './fake-return-restock.js';
import { returnRestockContract } from './return-restock.contract.js';

returnRestockContract('fake en memoria', () => {
  const fake = new FakeReturnRestock();
  return {
    port: fake,
    seed: async (orderId, lineNo, status, refundNo) =>
      fake.set(orderId, lineNo, status, refundNo ?? null),
  };
});
