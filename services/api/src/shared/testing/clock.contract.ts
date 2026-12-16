import type { ClockPort } from '../application/clock.port.js';

export interface ClockWorld {
  clock: ClockPort;
  // Deja pasar `ms` de tiempo: el fake avanza a mano y el real espera de verdad.
  pass(ms: number): Promise<void>;
}

// Contrato de `ClockPort`: lo cumplen el reloj del sistema y el de prueba.
export function clockContract(label: string, make: () => ClockWorld): void {
  describe(`ClockPort: ${label}`, () => {
    it('dos lecturas seguidas nunca retroceden', () => {
      const { clock } = make();
      const first = clock.now().getTime();

      expect(clock.now().getTime()).toBeGreaterThanOrEqual(first);
    });

    it('tras pass(20) la hora avanzó al menos 20 ms', async () => {
      const { clock, pass } = make();
      const before = clock.now().getTime();
      await pass(20);

      expect(clock.now().getTime() - before).toBeGreaterThanOrEqual(20);
    });
  });
}
