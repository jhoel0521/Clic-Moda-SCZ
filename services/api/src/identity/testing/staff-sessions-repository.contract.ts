import { STAFF_SESSION_IDLE_MS, StaffSession } from '../domain/entities/staff-session.entity.js';
import { User } from '../domain/entities/user.entity.js';
import type { StaffSessionsRepository } from '../domain/staff-sessions.repository.port.js';
import type { UsersRepository } from '../domain/users.repository.port.js';
import { Email } from '../domain/value-objects/email.vo.js';
import { PasswordHash } from '../domain/value-objects/password-hash.vo.js';
import { PersonName } from '../domain/value-objects/person-name.vo.js';
import { Role } from '../domain/value-objects/role.vo.js';

export interface StaffSessionsFixture {
  users: UsersRepository;
  sessions: StaffSessionsRepository;
}

type Factory = () => Promise<StaffSessionsFixture> | StaffSessionsFixture;

const T0 = new Date('2026-12-01T10:00:00.000Z');
const HOUR = 60 * 60 * 1000;
// La huella de la contraseña con la que se guardan todas las personas de la prueba.
const PASSWORD = PasswordHash.of('huella-de-la-contrasena');

async function savedPerson(users: UsersRepository, email: string): Promise<User> {
  const person = User.create({
    email: Email.of(email),
    name: PersonName.of('Ana Pérez'),
    passwordHash: PASSWORD,
  });
  person.assignRoles([Role.ATENCION]);
  await users.save(person);
  return person;
}

const sessionOf = (user: User, id: string, now = T0): StaffSession =>
  StaffSession.open({ id, keyHash: `huella-${id}`, userId: user.id, now });

function openCases(make: Factory): void {
  it('abrir y encontrar: la sesión vuelve con sus datos', async () => {
    const { users, sessions } = await make();
    const ana = await savedPerson(users, 'ana@correo.com');

    expect(await sessions.open(sessionOf(ana, 'uno'), PASSWORD)).toBe(true);
    const found = await sessions.find('uno');
    expect([found?.keyHash, found?.userId.equals(ana.id), found?.lastUsedAt]).toEqual([
      'huella-uno',
      true,
      T0,
    ]);
  });

  it('find de una sesión que no existe devuelve null', async () => {
    const { sessions } = await make();

    expect(await sessions.find('nada')).toBeNull();
  });

  it('open con otra huella de contraseña da false y no guarda nada', async () => {
    const { users, sessions } = await make();
    const ana = await savedPerson(users, 'ana@correo.com');

    const opened = await sessions.open(sessionOf(ana, 'uno'), PasswordHash.of('la-vieja'));

    expect(opened).toBe(false);
    expect(await sessions.find('uno')).toBeNull();
  });
}

function renewCases(make: Factory): void {
  it('renovar adelanta la hora del último uso', async () => {
    const { users, sessions } = await make();
    const ana = await savedPerson(users, 'ana@correo.com');
    await sessions.open(sessionOf(ana, 'uno'), PASSWORD);
    await sessions.renew('uno', new Date(T0.getTime() + 2 * HOUR));

    expect((await sessions.find('uno'))?.lastUsedAt.getTime()).toBe(T0.getTime() + 2 * HOUR);
  });

  it('renovar nunca atrasa la hora', async () => {
    const { users, sessions } = await make();
    const ana = await savedPerson(users, 'ana@correo.com');
    await sessions.open(sessionOf(ana, 'uno'), PASSWORD);
    await sessions.renew('uno', new Date(T0.getTime() + 2 * HOUR));
    await sessions.renew('uno', new Date(T0.getTime() + HOUR));

    expect((await sessions.find('uno'))?.lastUsedAt.getTime()).toBe(T0.getTime() + 2 * HOUR);
  });
}

function closeCases(make: Factory): void {
  it('cerrar una sesión deja las demás de la misma persona', async () => {
    const { users, sessions } = await make();
    const ana = await savedPerson(users, 'ana@correo.com');
    await sessions.open(sessionOf(ana, 'uno'), PASSWORD);
    await sessions.open(sessionOf(ana, 'dos'), PASSWORD);
    await sessions.close('uno');

    expect([await sessions.find('uno'), (await sessions.find('dos'))?.id]).toEqual([null, 'dos']);
  });

  it('closeAllOf cierra las de la persona y no toca las de otra', async () => {
    const { users, sessions } = await make();
    const [ana, beto] = [await savedPerson(users, 'a@x.com'), await savedPerson(users, 'b@x.com')];
    await sessions.open(sessionOf(ana, 'uno'), PASSWORD);
    await sessions.open(sessionOf(ana, 'dos'), PASSWORD);
    await sessions.open(sessionOf(beto, 'tres'), PASSWORD);
    await sessions.closeAllOf(ana.id);

    expect([await sessions.find('uno'), await sessions.find('dos')]).toEqual([null, null]);
    expect((await sessions.find('tres'))?.id).toBe('tres');
  });
}

function purgeCases(make: Factory): void {
  it('abrir una sesión borra las que llevan 90 días o más sin uso, de cualquier persona', async () => {
    const { users, sessions } = await make();
    const [ana, beto] = [await savedPerson(users, 'a@x.com'), await savedPerson(users, 'b@x.com')];
    await sessions.open(sessionOf(ana, 'vieja'), PASSWORD);
    await sessions.open(sessionOf(beto, 'justa', new Date(T0.getTime() + HOUR)), PASSWORD);
    const later = new Date(T0.getTime() + STAFF_SESSION_IDLE_MS);
    await sessions.open(sessionOf(ana, 'nueva', later), PASSWORD);

    expect([await sessions.find('vieja'), (await sessions.find('justa'))?.id]).toEqual([
      null,
      'justa',
    ]);
    expect((await sessions.find('nueva'))?.id).toBe('nueva');
  });
}

// Prueba de contrato del puerto StaffSessionsRepository: la misma suite corre contra el fake en
// memoria y contra Postgres. `make` debe devolver repositorios VACÍOS en cada llamada.
export function staffSessionsRepositoryContract(label: string, make: Factory): void {
  describe(`StaffSessionsRepository (${label})`, () => {
    openCases(make);
    renewCases(make);
    closeCases(make);
    purgeCases(make);
  });
}
