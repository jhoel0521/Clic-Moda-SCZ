import { randomUUID } from 'node:crypto';
import { FakeShelfLocations } from './fake-shelf-locations.js';
import { shelfLocationsContract } from './shelf-locations.contract.js';

shelfLocationsContract('fake en memoria', () => {
  const fake = new FakeShelfLocations();
  return {
    port: fake,
    seed: async (stock) => {
      const id = randomUUID();
      if (stock) fake.set(id, stock.location);
      return id;
    },
  };
});
