import { StaffSession } from '../../domain/entities/staff-session.entity.js';
import { User } from '../../domain/entities/user.entity.js';
import { Email } from '../../domain/value-objects/email.vo.js';
import { PasswordHash } from '../../domain/value-objects/password-hash.vo.js';
import { PersonName } from '../../domain/value-objects/person-name.vo.js';
import { InMemoryStaffSessionsRepository } from '../../testing/in-memory-staff-sessions.repository.js';
import { InMemoryUsersRepository } from '../../testing/in-memory-users.repository.js';
import { SignOutStaffCommand, SignOutStaffUseCase } from './sign-out-staff.use-case.js';

const HASH = PasswordHash.of('huella');

async function setup() {
  const users = new InMemoryUsersRepository();
  const sessions = new InMemoryStaffSessionsRepository(users);
  const ana = User.create({
    email: Email.of('ana@correo.com'),
    name: PersonName.of('Ana'),
    passwordHash: HASH,
  });
  await users.save(ana);
  for (const id of ['celular', 'computadora']) {
    await sessions.open(
      StaffSession.open({ id, keyHash: `huella-${id}`, userId: ana.id, now: new Date() }),
      HASH
    );
  }
  return { sessions, useCase: new SignOutStaffUseCase(sessions) };
}

describe('SignOutStaffUseCase', () => {
  it('cierra la sesión indicada y deja las demás de la persona', async () => {
    const { sessions, useCase } = await setup();
    await useCase.execute(new SignOutStaffCommand('celular'));

    expect(await sessions.find('celular')).toBeNull();
    expect((await sessions.find('computadora'))?.id).toBe('computadora');
  });

  it('cerrar una sesión que ya no existe no falla', async () => {
    const { useCase } = await setup();

    await expect(useCase.execute(new SignOutStaffCommand('ninguna'))).resolves.toBeUndefined();
  });
});
