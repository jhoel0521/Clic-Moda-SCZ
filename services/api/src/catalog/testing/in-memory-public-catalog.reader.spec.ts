import { InMemoryPublicCatalogReader } from './in-memory-public-catalog.reader.js';
import { publicCatalogReaderContract } from './public-catalog-reader.contract.js';

publicCatalogReaderContract('fake en memoria', () => {
  const reader = new InMemoryPublicCatalogReader();
  return { reader, seed: async (spec) => reader.seed(spec) };
});
