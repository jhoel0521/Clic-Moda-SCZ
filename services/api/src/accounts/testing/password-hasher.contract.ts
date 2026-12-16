import type { CustomerPasswordHasherPort } from '../application/ports/customer-password-hasher.port.js';

type Factory = () => CustomerPasswordHasherPort;

function verifyCases(make: Factory): void {
  it('verificar la contraseña correcta da true y una errada false', async () => {
    const hasher = make();
    const hash = await hasher.hash('clave-de-ana');

    expect(await hasher.verify('clave-de-ana', hash)).toBe(true);
    expect(await hasher.verify('otra-clave', hash)).toBe(false);
  });

  it('verificar contra null da false', async () => {
    expect(await make().verify('clave-de-ana', null)).toBe(false);
  });

  it('dos hashes de la misma contraseña son distintos', async () => {
    const hasher = make();

    expect(await hasher.hash('clave-de-ana')).not.toBe(await hasher.hash('clave-de-ana'));
  });
}

// Contrato del puerto CustomerPasswordHasherPort: lo cumplen el fake y el adaptador del paquete.
export function passwordHasherContract(label: string, make: Factory): void {
  describe(`CustomerPasswordHasherPort (${label})`, () => verifyCases(make));
}
