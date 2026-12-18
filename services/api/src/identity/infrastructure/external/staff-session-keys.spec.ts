import { AuthenticationRegistry } from '@nestjs/authentication';
import { createHash } from 'node:crypto';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { InMemoryStaffSessionsRepository } from '../../testing/in-memory-staff-sessions.repository.js';
import { InMemoryUsersRepository } from '../../testing/in-memory-users.repository.js';
import { StaffSessionAuth } from '../http/staff-session-auth.provider.js';
import { StaffSessionKeys } from './staff-session-keys.js';

function build(): StaffSessionKeys {
  const users = new InMemoryUsersRepository();
  const sessions = new InMemoryStaffSessionsRepository(users);
  const auth = new StaffSessionAuth(sessions, users, new FakeClock(), new AuthenticationRegistry());
  return new StaffSessionKeys(auth);
}

describe('StaffSessionKeys', () => {
  it('la clave es staff_<id>_<secreto> y el id es la parte pública', () => {
    const { key, id } = build().generate();

    expect(key).toMatch(/^staff_[0-9a-f]{16}_[A-Za-z0-9_-]{43}$/);
    expect(key.split('_')[1]).toBe(id);
  });

  it('la huella es el SHA-256 de la clave completa', () => {
    const { key, hash } = build().generate();

    expect(hash).toBe(createHash('sha256').update(key).digest('base64url'));
  });

  it('cada llamada da una clave distinta', () => {
    const keys = build();

    expect(keys.generate().key).not.toBe(keys.generate().key);
  });
});
