import { AuthenticationError, AuthenticationRegistry } from '@nestjs/authentication';
import type { ExecutionContext } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import {
  RENEW_AFTER_MS,
  STAFF_SESSION_IDLE_MS,
  StaffSession,
} from '../../domain/entities/staff-session.entity.js';
import { User } from '../../domain/entities/user.entity.js';
import { Email } from '../../domain/value-objects/email.vo.js';
import { PasswordHash } from '../../domain/value-objects/password-hash.vo.js';
import { PersonName } from '../../domain/value-objects/person-name.vo.js';
import { Role } from '../../domain/value-objects/role.vo.js';
import { InMemoryStaffSessionsRepository } from '../../testing/in-memory-staff-sessions.repository.js';
import { InMemoryUsersRepository } from '../../testing/in-memory-users.repository.js';
import { StaffSessionKeys } from '../external/staff-session-keys.js';
import { StaffSessionAuth } from './staff-session-auth.provider.js';

const NOW = new Date('2026-12-01T10:00:00.000Z');
const PASSWORD = PasswordHash.of('huella');
const MINUTE = 60 * 1000;

const contextWith = (authorization?: string): ExecutionContext =>
  ({
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => ({ headers: { authorization } }) }),
  }) as unknown as ExecutionContext;

async function setup(roles: Role[] = [Role.ATENCION]) {
  const clock = new FakeClock(NOW);
  const users = new InMemoryUsersRepository();
  const sessions = new InMemoryStaffSessionsRepository(users);
  const registry = new AuthenticationRegistry();
  const auth = new StaffSessionAuth(sessions, users, clock, registry);
  const ana = User.create({
    email: Email.of('ana@correo.com'),
    name: PersonName.of('Ana'),
    passwordHash: PASSWORD,
  });
  ana.assignRoles(roles);
  await users.save(ana);
  const key = new StaffSessionKeys(auth).generate();
  const session = StaffSession.open({ id: key.id, keyHash: key.hash, userId: ana.id, now: NOW });
  await sessions.open(session, PASSWORD);
  const renew = vi.spyOn(sessions, 'renew');
  return { auth, clock, sessions, users, registry, ana, key, renew };
}

const bearer = (key: string): ExecutionContext => contextWith(`Bearer ${key}`);

function validKeyCases(): void {
  it('una clave buena entra con la persona y sus roles actuales', async () => {
    const { auth, key, ana } = await setup();
    const result = await auth.authenticate(bearer(key.key));

    expect(result?.user.id.equals(ana.id)).toBe(true);
    expect(result?.session).toMatchObject({ method: 'api-key', keyId: key.id });
  });

  it('la clave empieza con staff_ y se registra con el orden 0', async () => {
    const { auth, key, registry } = await setup();

    expect(key.key.startsWith('staff_')).toBe(true);
    expect(registry.providers).toEqual([auth]);
  });

  it('una clave con otro prefijo no es suya: la deja a los demás proveedores', async () => {
    const { auth } = await setup();

    expect(await auth.authenticate(bearer('cat_0123456789abcdef_x'))).toBeNull();
    expect(await auth.authenticate(contextWith(undefined))).toBeNull();
  });
}

function rejectionCases(): void {
  it('SA «Altered key»: un secreto cambiado da 401 y no renueva', async () => {
    const { auth, clock, key, renew } = await setup();
    clock.advance(RENEW_AFTER_MS);
    const altered = `${key.key.slice(0, -1)}${key.key.endsWith('A') ? 'B' : 'A'}`;

    await expect(auth.authenticate(bearer(altered))).rejects.toBeInstanceOf(AuthenticationError);
    expect(renew).not.toHaveBeenCalled();
  });

  it('una persona sin roles no entra aunque la sesión exista', async () => {
    const { auth, key } = await setup([]);

    await expect(auth.authenticate(bearer(key.key))).rejects.toBeInstanceOf(AuthenticationError);
  });

  it('una sesión que no existe da 401', async () => {
    const { auth, key } = await setup();
    const other = key.key.replace(key.id, '0123456789abcdef');

    await expect(auth.authenticate(bearer(other))).rejects.toBeInstanceOf(AuthenticationError);
  });
}

function expiryCases(): void {
  it('justo antes de los 90 días sin uso la sesión sigue dentro', async () => {
    const { auth, clock, key } = await setup();
    clock.advance(STAFF_SESSION_IDLE_MS - 1);

    await expect(auth.authenticate(bearer(key.key))).resolves.not.toBeNull();
  });

  it('sesión vencida según el reloj inyectado (a los 90 días justos): 401 sin renovar', async () => {
    const { auth, clock, key, renew } = await setup();
    clock.advance(STAFF_SESSION_IDLE_MS);

    await expect(auth.authenticate(bearer(key.key))).rejects.toBeInstanceOf(AuthenticationError);
    expect(renew).not.toHaveBeenCalled();
  });
}

function renewalCases(): void {
  it('antes de 1 hora no escribe', async () => {
    const { auth, clock, key, renew } = await setup();
    clock.advance(59 * MINUTE);
    await auth.authenticate(bearer(key.key));

    expect(renew).not.toHaveBeenCalled();
  });

  it('dos peticiones seguidas pasada la hora escriben una sola vez', async () => {
    const { auth, clock, key, renew } = await setup();
    clock.advance(RENEW_AFTER_MS);
    await auth.authenticate(bearer(key.key));
    await auth.authenticate(bearer(key.key));

    expect(renew).toHaveBeenCalledTimes(1);
  });

  it('SA «Renewal fails»: la petición sigue y el aviso no lleva la clave', async () => {
    const { auth, clock, key, sessions } = await setup();
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.spyOn(sessions, 'renew').mockRejectedValue(new Error('base caída'));
    clock.advance(RENEW_AFTER_MS);

    await expect(auth.authenticate(bearer(key.key))).resolves.not.toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).not.toContain(key.key);
    warn.mockRestore();
  });
}

describe('StaffSessionAuth: clave', validKeyCases);
describe('StaffSessionAuth: rechazos', rejectionCases);
describe('StaffSessionAuth: vencimiento', expiryCases);
describe('StaffSessionAuth: renovación', renewalCases);
