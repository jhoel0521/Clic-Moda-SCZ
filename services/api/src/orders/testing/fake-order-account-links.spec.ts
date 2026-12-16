import { FakeOrderAccountLinks } from './fake-order-account-links.js';
import { orderAccountLinksContract } from './order-account-links.contract.js';

orderAccountLinksContract('fake en memoria', () => {
  const links = new FakeOrderAccountLinks();
  return {
    links,
    seedOrder: async (spec) => links.seedOrder(spec),
    seedAccount: async () => links.seedAccount(),
    accountOf: async (orderId) => links.accountOf(orderId),
  };
});
