import { inMemoryRetentionHarness } from './in-memory-retention.harness.js';
import { retentionRepositoryContract } from './retention-repository.contract.js';

retentionRepositoryContract('fake en memoria', () => inMemoryRetentionHarness().harness);
