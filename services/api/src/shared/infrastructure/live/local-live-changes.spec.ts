import { liveChangesContract } from '../../testing/live-changes.contract.js';
import { LocalLiveChanges } from './local-live-changes.js';

liveChangesContract('LocalLiveChanges', () => new LocalLiveChanges());
