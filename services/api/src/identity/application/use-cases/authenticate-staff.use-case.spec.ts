import { UnauthenticatedError } from '../../../shared/domain/errors/domain.error.js';
import { STAFF_SESSION_IDLE_MS } from '../../domain/entities/staff-session.entity.js';
import { User } from '../../domain/entities/user.entity.js';
import { InvalidCredentialsError } from '../../domain/errors/invalid-credentials.error.js';
import { Email } from '../../domain/value-objects/email.vo.js';
import { PersonName } from '../../domain/value-objects/person-name.vo.js';
import { Role } from '../../domain/value-objects/role.vo.js';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { FakePasswordHasher } from '../../testing/fake-password-hasher.js';
import { FakeStaffSessionKeys } from '../../testing/fake-staff-session-keys.js';
import { InMemoryStaffSessionsRepository } from '../../testing/in-memory-staff-sessions.repository.js';
import { InMemoryUsersRepository } from '../../testing/in-memory-users.repository.js';
import { AuthenticateStaffCommand } from '../dtos/authenticate-staff.command.js';
import { AuthenticateStaffUseCase } from './authenticate-staff.use-case.js';

const PASSWORD = 'clave-segura-123';
const NOW = new Date('2026-12-01T10:00:00.000Z');

async function setup() {
  const [users, hasher, keys, clock] = [
    new InMemoryUsersRepository(),
    new FakePasswordHasher(),
    new FakeStaffSessionKeys(),
    new FakeClock(NOW),
  ];
  const sessions = new InMemoryStaffSessionsRepository(users);
  const ana = User.create({
    email: Email.of('ana@correo.com'),
    name: PersonName.of('Ana Pérez'),
    passwordHash: await hasher.hash(PASSWORD),
  });
  ana.assignRoles([Role.DESPACHO, Role.ATENCION]);
  await users.save(ana);
  const useCase = new AuthenticateStaffUseCase(users, hasher, clock, sessions, keys);
  return { ana, users, hasher, keys, sessions, useCase };
}

const login = (email: string, password: string) => new AuthenticateStaffCommand(email, password);

describe('AuthenticateStaffUseCase: acceso correcto', () => {
  it('devuelve la clave de la sesión con todos los roles del usuario', async () => {
    const { useCase } = await setup();
    const result = await useCase.execute(login('ana@correo.com', PASSWORD));

    expect(result.accessToken).toBe('staff_id1_secreto');
    expect(result.user.roles).toEqual(['DESPACHO', 'ATENCION']);
    expect(result.user.email).toBe('ana@correo.com');
  });

  it('expiresInSeconds es el plazo sin uso: 7.776.000 segundos (90 días)', async () => {
    const { useCase } = await setup();
    const result = await useCase.execute(login('ANA@correo.com', PASSWORD));

    expect(result.expiresInSeconds).toBe(STAFF_SESSION_IDLE_MS / 1000);
    expect(result.expiresInSeconds).toBe(7_776_000);
  });

  it('guarda la sesión con la huella de la clave, la persona y la hora del reloj', async () => {
    const { useCase, sessions, ana } = await setup();
    await useCase.execute(login('ana@correo.com', PASSWORD));
    const stored = await sessions.find('id1');

    expect([stored?.keyHash, stored?.userId.equals(ana.id), stored?.lastUsedAt]).toEqual([
      'huella-id1',
      true,
      NOW,
    ]);
  });
});

describe('AuthenticateStaffUseCase: lo que se entrega', () => {
  it('el resultado no contiene la contraseña ni el hash', async () => {
    const { useCase } = await setup();
    const result = await useCase.execute(login('ana@correo.com', PASSWORD));

    expect(JSON.stringify(result)).not.toMatch(/fake:|clave-segura/);
  });
});

describe('AuthenticateStaffUseCase: rechazo', () => {
  it.each([
    ['contraseña errónea', 'ana@correo.com', 'otra-clave'],
    ['correo desconocido', 'nadie@correo.com', PASSWORD],
    ['correo mal formado', 'esto-no-es-un-correo', PASSWORD],
  ])(
    '%s: lanza el mismo InvalidCredentialsError y no guarda ninguna sesión',
    async (_c, email, password) => {
      const { useCase, sessions, keys } = await setup();

      await expect(useCase.execute(login(email, password))).rejects.toBeInstanceOf(
        InvalidCredentialsError
      );
      expect([sessions.size, keys.generated.length]).toEqual([0, 0]);
    }
  );
});

describe('AuthenticateStaffUseCase: el error no filtra información', () => {
  it('el mensaje es idéntico para correo desconocido y contraseña errónea', async () => {
    const { useCase } = await setup();
    const messages = await Promise.all(
      [login('ana@correo.com', 'mala'), login('nadie@correo.com', 'mala')].map((command) =>
        useCase.execute(command).catch((error: Error) => error.message)
      )
    );

    expect(new Set(messages).size).toBe(1);
  });

  it('es un error de autenticación (UnauthenticatedError)', async () => {
    const { useCase } = await setup();

    await expect(useCase.execute(login('nadie@correo.com', 'x'))).rejects.toBeInstanceOf(
      UnauthenticatedError
    );
  });
});

describe('AuthenticateStaffUseCase: cuentas sin acceso de personal', () => {
  it('un usuario sin contraseña no puede entrar', async () => {
    const { useCase, users } = await setup();
    await users.save(User.create({ email: Email.of('sin@clave.com'), name: PersonName.of('Sin') }));

    await expect(useCase.execute(login('sin@clave.com', PASSWORD))).rejects.toBeInstanceOf(
      InvalidCredentialsError
    );
  });

  it('un usuario sin roles no es personal y no puede entrar', async () => {
    const { useCase, users, hasher, sessions } = await setup();
    const cliente = User.create({
      email: Email.of('cliente@correo.com'),
      name: PersonName.of('Cliente'),
      passwordHash: await hasher.hash(PASSWORD),
    });
    await users.save(cliente);

    await expect(useCase.execute(login('cliente@correo.com', PASSWORD))).rejects.toBeInstanceOf(
      InvalidCredentialsError
    );
    expect(sessions.size).toBe(0);
  });
});

describe('AuthenticateStaffUseCase: tiempos y contraseña cambiada a medias', () => {
  it('verifica una contraseña también cuando el usuario no existe (igual coste)', async () => {
    const { useCase, hasher } = await setup();
    await useCase.execute(login('nadie@correo.com', 'x')).catch(() => undefined);

    expect(hasher.verifyCalls).toEqual(['x']);
  });

  it('SA «Sign-in at the same time»: si open da false, lanza InvalidCredentialsError', async () => {
    const { useCase, users, hasher, ana, sessions } = await setup();
    const original = users.findByEmail.bind(users);
    // La contraseña cambia justo después de comprobarla y antes de guardar la sesión.
    users.findByEmail = async (email) => {
      const found = await original(email);
      if (found) await replaced(users, ana, hasher);
      return found;
    };

    await expect(useCase.execute(login('ana@correo.com', PASSWORD))).rejects.toBeInstanceOf(
      InvalidCredentialsError
    );
    expect(sessions.size).toBe(0);
  });
});

async function replaced(
  users: InMemoryUsersRepository,
  ana: User,
  hasher: FakePasswordHasher
): Promise<void> {
  ana.changePasswordHash(await hasher.hash('otra-clave-distinta-1'));
  await users.replacePassword(ana);
}
