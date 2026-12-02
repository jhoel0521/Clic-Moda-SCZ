import { ReservationPolicy } from '../../domain/reservation-policy.js';
import type { ReservationDecider } from './inventory.ports.js';

describe('ReservationDecider', () => {
  it('ReservationPolicy.decide cumple la firma del decisor', () => {
    // Si la firma no coincide, falla `tsc --noEmit`, que compila también los *.spec.ts.
    const decider: ReservationDecider = ReservationPolicy.decide;
    expect(typeof decider).toBe('function');
  });
});
