import type { CustomerPasswordHasherPort } from '../application/ports/customer-password-hasher.port.js';

// Fake determinista con sal: no es seguro, solo prueba la aplicación sin el algoritmo real.
export class FakePasswordHasher implements CustomerPasswordHasherPort {
  readonly verifyCalls: { plain: string; hash: string | null }[] = [];
  private sequence = 0;

  async hash(plain: string): Promise<string> {
    return `fake:${++this.sequence}:${plain}`;
  }

  async verify(plain: string, hash: string | null): Promise<boolean> {
    this.verifyCalls.push({ plain, hash });
    return hash !== null && hash.split(':').slice(2).join(':') === plain;
  }
}
