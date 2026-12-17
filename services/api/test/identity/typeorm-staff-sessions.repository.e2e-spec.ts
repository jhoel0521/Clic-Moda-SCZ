import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import { StaffSession } from '../../src/identity/domain/entities/staff-session.entity.js';
import { User } from '../../src/identity/domain/entities/user.entity.js';
import {
  STAFF_SESSIONS_REPOSITORY,
  type StaffSessionsRepository,
} from '../../src/identity/domain/staff-sessions.repository.port.js';
import {
  USERS_REPOSITORY,
  type UsersRepository,
} from '../../src/identity/domain/users.repository.port.js';
import { Email } from '../../src/identity/domain/value-objects/email.vo.js';
import { PasswordHash } from '../../src/identity/domain/value-objects/password-hash.vo.js';
import { PersonName } from '../../src/identity/domain/value-objects/person-name.vo.js';
import { Role } from '../../src/identity/domain/value-objects/role.vo.js';
import { staffSessionsRepositoryContract } from '../../src/identity/testing/staff-sessions-repository.contract.js';
import { truncateAll } from '../support/db.js';

const ROUNDS = 20;

interface Repos {
  users: () => UsersRepository;
  sessions: () => StaffSessionsRepository;
  db: () => DataSource;
}

function useRepositories(): Repos {
  let moduleRef: TestingModule;
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  });
  afterAll(async () => {
    await moduleRef.close();
  });
  return {
    users: () => moduleRef.get<UsersRepository>(USERS_REPOSITORY),
    sessions: () => moduleRef.get<StaffSessionsRepository>(STAFF_SESSIONS_REPOSITORY),
    db: () => moduleRef.get(DataSource),
  };
}

async function savedPerson(repos: Repos, round: number): Promise<User> {
  const ana = User.create({
    email: Email.of(`ronda-${round}@correo.com`),
    name: PersonName.of('Ana Pérez'),
    passwordHash: PasswordHash.of('la-vieja'),
  });
  ana.assignRoles([Role.ATENCION]);
  await repos.users().save(ana);
  return ana;
}

// Entra con la contraseña vieja al mismo tiempo que otro cambia la contraseña de la persona.
async function enterWhileChanging(repos: Repos, round: number): Promise<void> {
  const ana = await savedPerson(repos, round);
  const session = StaffSession.open({
    id: `ronda-${round}`,
    keyHash: 'huella',
    userId: ana.id,
    now: new Date(),
  });
  ana.changePasswordHash(PasswordHash.of('la-nueva'));
  await Promise.all([
    repos.sessions().open(session, PasswordHash.of('la-vieja')),
    repos.users().replacePassword(ana),
  ]);
}

async function sessionsLeft(repos: Repos): Promise<number> {
  const rows: { n: number }[] = await repos
    .db()
    .query('SELECT count(*)::int AS n FROM staff_sessions');
  return rows[0].n;
}

function concurrencyCases(repos: Repos): void {
  beforeEach(async () => {
    await truncateAll(repos.db());
  });

  it('SA «Sign-in at the same time»: 20 rondas de open y replacePassword a la vez, sin errores y sin sesiones', async () => {
    for (let round = 0; round < ROUNDS; round++) await enterWhileChanging(repos, round);

    expect(await sessionsLeft(repos)).toBe(0);
  });
}

const repos = useRepositories();

// La MISMA suite que corre contra el fake en memoria, ahora contra Postgres real.
staffSessionsRepositoryContract('TypeORM + Postgres', async () => {
  await truncateAll(repos.db());
  return { users: repos.users(), sessions: repos.sessions() };
});

describe('TypeOrmStaffSessionsRepository: entrar mientras cambia la contraseña (e2e)', () => {
  concurrencyCases(repos);
});
