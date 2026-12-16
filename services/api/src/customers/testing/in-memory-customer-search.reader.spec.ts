import { customerSearchReaderContract } from './customer-search.reader.contract.js';
import { InMemoryCustomerSearchReader } from './in-memory-customer-search.reader.js';

customerSearchReaderContract('fake en memoria', () => {
  const reader = new InMemoryCustomerSearchReader();
  return {
    reader,
    seedCustomer: async ({ phone, name }) => reader.addCustomer(phone, name),
    seedOrder: async (phone, createdAt) => reader.addOrder(phone, createdAt),
    seedChat: async (phone) => reader.addChat(phone),
  };
});
