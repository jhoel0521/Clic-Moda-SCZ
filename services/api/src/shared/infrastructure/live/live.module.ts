import { Global, Module } from '@nestjs/common';
import { LIVE_CHANGES } from '../../application/live/live-changes.port.js';
import { LocalLiveChanges } from './local-live-changes.js';

// Avisos en vivo, compartidos por los contextos (global, como pide el puerto).
@Global()
@Module({
  providers: [{ provide: LIVE_CHANGES, useClass: LocalLiveChanges }],
  exports: [LIVE_CHANGES],
})
export class LiveModule {}
