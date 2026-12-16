import { accountErasureLogContract } from './account-erasure-log.contract.js';
import { InMemoryAccountErasureLog } from './in-memory-account-erasure-log.js';

accountErasureLogContract('fake en memoria', () => new InMemoryAccountErasureLog());
