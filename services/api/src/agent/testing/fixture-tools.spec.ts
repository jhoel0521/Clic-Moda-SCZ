import { catalogLookupContract } from './catalog-lookup.contract.js';
import { FixtureCatalogLookup, FixtureOrderLookup } from './fixture-tools.js';
import { orderLookupContract } from './order-lookup.contract.js';

catalogLookupContract('fixture', async () => {
  const lookup = new FixtureCatalogLookup();
  return { lookup, setUnits: async (sku, units) => lookup.setUnits(sku, units) };
});

orderLookupContract('fixture', async () => {
  const lookup = new FixtureOrderLookup();
  return { lookup, hold: (request) => lookup.hold(request) };
});
