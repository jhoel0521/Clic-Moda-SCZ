import { FakeCustomerSessions } from '../../testing/fake-customer-sessions.js';
import { SignOutCustomerEverywhereUseCase } from './sign-out-customer-everywhere.use-case.js';

const ANA = 'cuenta-de-ana';
const BEA = 'cuenta-de-bea';

function build() {
  const sessions = new FakeCustomerSessions();
  return { sessions, signOut: new SignOutCustomerEverywhereUseCase(sessions) };
}

function everywhereCases(): void {
  // CA «Customer lost her phone»
  it('cierra la sesión de este navegador y las de los demás dispositivos', async () => {
    const { sessions, signOut } = build();
    await sessions.open(ANA);
    sessions.openElsewhere(ANA);

    await signOut.execute({ accountId: ANA });

    expect(sessions.liveSessions(ANA)).toEqual([]);
    expect(sessions.currentSession()).toBeNull();
  });

  // CA «Another account»
  it('no toca las sesiones de otra cuenta', async () => {
    const { sessions, signOut } = build();
    await sessions.open(ANA);
    const other = sessions.openElsewhere(BEA);

    await signOut.execute({ accountId: ANA });

    expect(sessions.liveSessions(BEA)).toEqual([other]);
  });

  it('una cuenta sin otras sesiones también termina sin error', async () => {
    const { sessions, signOut } = build();

    await signOut.execute({ accountId: ANA });

    expect(sessions.liveSessions(ANA)).toEqual([]);
  });
}

describe('salir de todos los dispositivos', everywhereCases);
