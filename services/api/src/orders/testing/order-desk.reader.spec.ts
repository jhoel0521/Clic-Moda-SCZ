import { InMemoryOrderDeskReader } from './in-memory-order-desk.reader.js';
import { orderDeskReaderContract } from './order-desk.reader.contract.js';

orderDeskReaderContract('fake en memoria', () => {
  const reader = new InMemoryOrderDeskReader();
  return { reader, seed: async (input) => reader.seed(input) };
});
