import type { CustomerSessionsPort } from '../application/ports/customer-sessions.port.js';

export interface SessionsHarness {
  port: CustomerSessionsPort;
  liveSessions: (accountId: string) => string[];
  openElsewhere: (accountId: string) => string;
}

type Factory = () => SessionsHarness;

const ACCOUNT = '11111111-1111-4111-8111-111111111111';

function openCases(make: Factory): void {
  it('abre y cuenta', async () => {
    const { port, liveSessions } = make();

    await port.open(ACCOUNT);

    expect(liveSessions(ACCOUNT)).toHaveLength(1);
  });

  it('rotateCurrent da un id nuevo y la sesión vieja ya no está', async () => {
    const { port, liveSessions } = make();
    await port.open(ACCOUNT);
    const [old] = liveSessions(ACCOUNT);

    const fresh = await port.rotateCurrent();

    expect(fresh).not.toBeNull();
    expect(fresh).not.toBe(old);
    expect(liveSessions(ACCOUNT)).toEqual([fresh]);
  });

  it('rotateCurrent sin sesión da null', async () => {
    expect(await make().port.rotateCurrent()).toBeNull();
  });
}

function closeCases(make: Factory): void {
  it('closeOthers con el id nuevo deja solo esa', async () => {
    const { port, liveSessions, openElsewhere } = make();
    await port.open(ACCOUNT);
    openElsewhere(ACCOUNT);
    const fresh = await port.rotateCurrent();

    await port.closeOthers(ACCOUNT, fresh as string);

    expect(liveSessions(ACCOUNT)).toEqual([fresh]);
  });

  it('closeAll deja 0 y closeCurrent solo cierra la de este navegador', async () => {
    const { port, liveSessions, openElsewhere } = make();
    await port.open(ACCOUNT);
    openElsewhere(ACCOUNT);

    await port.closeCurrent();
    expect(liveSessions(ACCOUNT)).toHaveLength(1);
    await port.closeAll(ACCOUNT);
    expect(liveSessions(ACCOUNT)).toHaveLength(0);
  });
}

// Contrato del puerto CustomerSessionsPort: corre solo contra el fake; el adaptador del paquete
// necesita una petición (lo prueban test/accounts/package-customer-sessions y las e2e de rutas).
export function customerSessionsContract(label: string, make: Factory): void {
  describe(`CustomerSessionsPort (${label})`, () => {
    openCases(make);
    closeCases(make);
  });
}
