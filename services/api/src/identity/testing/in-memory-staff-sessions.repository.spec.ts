import { InMemoryStaffSessionsRepository } from './in-memory-staff-sessions.repository.js';
import { InMemoryUsersRepository } from './in-memory-users.repository.js';
import { staffSessionsRepositoryContract } from './staff-sessions-repository.contract.js';

staffSessionsRepositoryContract('fake en memoria', () => {
  const users = new InMemoryUsersRepository();
  return { users, sessions: new InMemoryStaffSessionsRepository(users) };
});
