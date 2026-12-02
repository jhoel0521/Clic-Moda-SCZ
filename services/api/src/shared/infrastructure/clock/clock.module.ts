import { Module } from '@nestjs/common';
import { CLOCK } from '../../application/clock.port.js';
import { sleep, SLEEP } from './sleep.js';
import { SystemClock } from './system-clock.js';

// Reloj y espera del servidor, compartidos por los contextos.
@Module({
  providers: [
    { provide: CLOCK, useClass: SystemClock },
    { provide: SLEEP, useValue: sleep },
  ],
  exports: [CLOCK, SLEEP],
})
export class ClockModule {}
