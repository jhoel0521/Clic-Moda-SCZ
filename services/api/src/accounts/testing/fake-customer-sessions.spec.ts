import { customerSessionsContract } from './customer-sessions.contract.js';
import { FakeCustomerSessions } from './fake-customer-sessions.js';

customerSessionsContract('fake en memoria', () => {
  const fake = new FakeCustomerSessions();
  return {
    port: fake,
    liveSessions: (id) => fake.liveSessions(id),
    openElsewhere: (id) => fake.openElsewhere(id),
  };
});
