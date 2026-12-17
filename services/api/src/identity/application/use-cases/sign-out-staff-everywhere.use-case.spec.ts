import { StaffSession } from '../../domain/entities/staff-session.entity.js';
import { User } from '../../domain/entities/user.entity.js';
import { Email } from '../../domain/value-objects/email.vo.js';
import { PasswordHash } from '../../domain/value-objects/password-hash.vo.js';
import { PersonName } from '../../domain/value-objects/person-name.vo.js';
import { InMemoryStaffSessionsRepository } from '../../testing/in-memory-staff-sessions.repository.js';
import { InMemoryUsersRepository } from '../../testing/in-memory-users.repository.js';
import {
  SignOutStaffEverywhereCommand,
  SignOutStaffEverywhereUseCase,
} from './sign-out-staff-everywhere.use-case.js';

const HASH = PasswordHash.of('huella');

async function person(users: InMemoryUsersRepository, email: string): Promise<User> {
  const user = User.create({
    email: Email.of(email),
    name: PersonName.of('Persona'),
    passwordHash: HASH,
  });
  await users.save(user);
  return user;
}

async function setup() {
  const users = new InMemoryUsersRepository();
  const sessions = new InMemoryStaffSessionsRepository(users);
  const [ana, beto] = [await person(users, 'ana@correo.com'), await person(users, 'beto@x.com')];
  for (const [id, owner] of [
    ['celular', ana],
    ['computadora', ana],
    ['de-beto', beto],
  ] as const) {
    const session = StaffSession.open({ id, keyHash: 'h', userId: owner.id, now: new Date() });
    await sessions.open(session, HASH);
  }
  return { ana, sessions, useCase: new SignOutStaffEverywhereUseCase(sessions) };
}

describe('SignOutStaffEverywhereUseCase', () => {
  it('cierra todas las sesiones de la persona', async () => {
    const { ana, sessions, useCase } = await setup();
    await useCase.execute(new SignOutStaffEverywhereCommand(ana.id.value));

    expect([await sessions.find('celular'), await sessions.find('computadora')]).toEqual([
      null,
      null,
    ]);
  });

  it('no toca las sesiones de otra persona', async () => {
    const { ana, sessions, useCase } = await setup();
    await useCase.execute(new SignOutStaffEverywhereCommand(ana.id.value));

    expect((await sessions.find('de-beto'))?.id).toBe('de-beto');
  });
});
