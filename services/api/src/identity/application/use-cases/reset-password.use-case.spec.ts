import { NotFoundError, ValidationError } from '../../../shared/domain/errors/domain.error.js';
import { User } from '../../domain/entities/user.entity.js';
import { Email } from '../../domain/value-objects/email.vo.js';
import { PersonName } from '../../domain/value-objects/person-name.vo.js';
import { Role } from '../../domain/value-objects/role.vo.js';
import { StaffSession } from '../../domain/entities/staff-session.entity.js';
import { FakePasswordHasher } from '../../testing/fake-password-hasher.js';
import { InMemoryStaffSessionsRepository } from '../../testing/in-memory-staff-sessions.repository.js';
import { InMemoryUsersRepository } from '../../testing/in-memory-users.repository.js';
import { ResetPasswordCommand, ResetPasswordUseCase } from './reset-password.use-case.js';

async function setup() {
  const users = new InMemoryUsersRepository();
  const hasher = new FakePasswordHasher();
  const sessions = new InMemoryStaffSessionsRepository(users);
  const oldHash = await hasher.hash('la-contraseña-vieja');
  const ana = User.create({
    email: Email.of('ana@tienda.com'),
    name: PersonName.of('Ana'),
    passwordHash: oldHash,
  });
  ana.assignRoles([Role.ATENCION]);
  await users.save(ana);
  return {
    users,
    hasher,
    sessions,
    ana,
    oldHash,
    useCase: new ResetPasswordUseCase(users, hasher),
  };
}

describe('ResetPasswordUseCase', () => {
  it('guarda el hash de la contraseña nueva, nunca la contraseña en claro', async () => {
    const { users, useCase } = await setup();
    const result = await useCase.execute(
      new ResetPasswordCommand('ANA@tienda.com', 'passwordTemporal123@')
    );

    expect(result.email).toBe('ana@tienda.com');
    expect((await users.findByEmail(Email.of('ana@tienda.com')))?.passwordHash?.value).toBe(
      'fake:passwordTemporal123@'
    );
  });

  it('rechaza una contraseña de menos de 12 caracteres sin hashear ni guardar', async () => {
    const { hasher, useCase } = await setup();

    await expect(
      useCase.execute(new ResetPasswordCommand('ana@tienda.com', 'corta-123'))
    ).rejects.toThrow(ValidationError);
    // Solo el hash de la contraseña vieja, que hizo la preparación de la prueba.
    expect(hasher.hashCalls).toEqual(['la-contraseña-vieja']);
  });

  it('falla si el correo no pertenece a ningún usuario', async () => {
    const { useCase } = await setup();

    await expect(
      useCase.execute(new ResetPasswordCommand('nadie@tienda.com', 'passwordTemporal123@'))
    ).rejects.toThrow(NotFoundError);
  });
});

describe('ResetPasswordUseCase: sesiones', () => {
  it('«Password changed»: cierra todas las sesiones de la persona y le deja sus roles', async () => {
    const { users, sessions, ana, oldHash, useCase } = await setup();
    const session = StaffSession.open({ id: 'cel', keyHash: 'h', userId: ana.id, now: new Date() });
    await sessions.open(session, oldHash);
    await useCase.execute(new ResetPasswordCommand('ana@tienda.com', 'passwordTemporal123@'));

    expect(await sessions.find('cel')).toBeNull();
    expect((await users.findById(ana.id))?.roles.map((role) => role.value)).toEqual(['ATENCION']);
  });
});
