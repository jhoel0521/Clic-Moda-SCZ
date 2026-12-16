import { randomUUID } from 'node:crypto';
import type { CustomerAccount } from '../domain/entities/customer-account.entity.js';
import type { CustomerAccountsRepository } from '../domain/customer-accounts.repository.port.js';
import { EmailTakenError, PhoneAlreadyValidatedError } from '../domain/errors/account.errors.js';
import { AccountEmail } from '../domain/value-objects/account-email.vo.js';
import { AccountName } from '../domain/value-objects/account-name.vo.js';
import { AccountPhone } from '../domain/value-objects/account-phone.vo.js';

export interface AccountsHarness {
  repo: CustomerAccountsRepository;
  seedSession(accountId: string): Promise<void>;
  seedReset(accountId: string): Promise<void>;
  sessionCount(accountId: string): Promise<number>;
  unusedResetCount(accountId: string): Promise<number>;
}

type Factory = () => Promise<AccountsHarness> | AccountsHarness;

const NOW = new Date('2026-12-01T10:00:00.000Z');
const STAFF = '11111111-1111-4111-8111-111111111111';
const email = (raw: string): AccountEmail => AccountEmail.of(raw);
const phone = (raw: string): AccountPhone => AccountPhone.of(raw);

const signUp = (repo: CustomerAccountsRepository, address = 'ana@correo.bo') =>
  repo.create({ email: email(address), passwordHash: 'hash-1', now: NOW });

// Una cuenta con WhatsApp ya guardado (sin validar).
async function withPhone(repo: CustomerAccountsRepository, address: string, number: string) {
  const account = await signUp(repo, address);
  await repo.updateProfile(account.id, { phone: phone(number) }, NOW);
  return account;
}

function seedCases1(make: Factory): void {
  it('crea y lee por id y por correo, con el hash sembrado', async () => {
    const { repo } = await make();
    const created = await signUp(repo);

    const byId = await repo.findById(created.id);
    const byEmail = await repo.findByEmail(email('ANA@correo.bo'));

    expect(byId?.passwordHash).toBe('hash-1');
    expect(byEmail?.id).toBe(created.id);
    expect(byEmail?.passwordHash).toBe('hash-1');
    expect(created.emailVerified).toBe(false);
    expect(created.profileComplete).toBe(false);
  });
}

function seedCases2(make: Factory): void {
  it('un correo ocupado lanza EmailTakenError', async () => {
    const { repo } = await make();
    await signUp(repo);

    await expect(signUp(repo)).rejects.toBeInstanceOf(EmailTakenError);
  });
}

function seedCases3(make: Factory): void {
  it('lo desconocido da null', async () => {
    const { repo } = await make();

    expect(await repo.findById(randomUUID())).toBeNull();
    expect(await repo.findByEmail(email('nadie@correo.bo'))).toBeNull();
    expect(await repo.findByGoogleSubject('nadie')).toBeNull();
  });
}

function seedCases(make: Factory): void {
  seedCases1(make);
  seedCases2(make);
  seedCases3(make);
}

function googleCases1(make: Factory): void {
  it('createFromGoogle verifica el correo y se encuentra por su identificador', async () => {
    const { repo } = await make();
    const name = AccountName.of('Luz');
    const created = await repo.createFromGoogle({
      email: email('luz@gmail.com'),
      name,
      subject: 'sub-1',
      now: NOW,
    });

    const found = await repo.findByGoogleSubject('sub-1');

    expect(found?.id).toBe(created.id);
    expect(found?.emailVerified).toBe(true);
    expect(found?.hasPassword).toBe(false);
    expect(found?.name?.value).toBe('Luz');
  });
}

function googleCases2(make: Factory): void {
  it('createFromGoogle con correo o identificador ocupado lanza EmailTakenError', async () => {
    const { repo } = await make();
    await repo.createFromGoogle({
      email: email('luz@gmail.com'),
      name: null,
      subject: 's',
      now: NOW,
    });
    const again = (address: string, subject: string) =>
      repo.createFromGoogle({ email: email(address), name: null, subject, now: NOW });

    await expect(again('luz@gmail.com', 'otro')).rejects.toBeInstanceOf(EmailTakenError);
    await expect(again('otra@gmail.com', 's')).rejects.toBeInstanceOf(EmailTakenError);
  });
}

function googleCases3(make: Factory): void {
  it('attachGoogle conserva el hash y el número', async () => {
    const { repo } = await make();
    const account = await withPhone(repo, 'ana@correo.bo', '+59171234567');

    const attached = await repo.attachGoogle(account.id, 'sub-9');

    expect(attached?.googleSubject).toBe('sub-9');
    expect(attached?.passwordHash).toBe('hash-1');
    expect(attached?.phone?.value).toBe('+59171234567');
  });
}

function googleCases4(make: Factory): void {
  it('takeOverForGoogle deja la cuenta sin contraseña, sin número y sin sesiones', async () => {
    const harness = await make();
    const { repo } = harness;
    const account = await withPhone(repo, 'ana@correo.bo', '+59171234567');
    await harness.seedSession(account.id);
    await harness.seedReset(account.id);

    const taken = await repo.takeOverForGoogle(account.id, 'sub-2', NOW);

    expect(taken?.hasPassword).toBe(false);
    expect(taken?.phone).toBeNull();
    expect(taken?.phoneValidated).toBe(false);
    expect(taken?.emailVerified).toBe(true);
    expect(taken?.googleSubject).toBe('sub-2');
    expect(await harness.sessionCount(account.id)).toBe(0);
    expect(await harness.unusedResetCount(account.id)).toBe(0);
  });
}

function googleCases(make: Factory): void {
  googleCases1(make);
  googleCases2(make);
  googleCases3(make);
  googleCases4(make);
}

function profileCases1(make: Factory): void {
  it('guarda nombre y número y completa el perfil', async () => {
    const { repo } = await make();
    const account = await signUp(repo);

    const updated = await repo.updateProfile(
      account.id,
      { name: AccountName.of('Ana'), phone: phone('+59171234567') },
      NOW
    );

    expect(updated?.profileComplete).toBe(true);
    expect(updated?.phoneValidated).toBe(false);
  });
}

function profileCases2(make: Factory): void {
  it('cambiar el número quita la validación y los enlaces sin usar', async () => {
    const harness = await make();
    const { repo } = harness;
    const account = await withPhone(repo, 'ana@correo.bo', '+59171234567');
    await repo.validatePhone(account.id, { by: STAFF, now: NOW });
    await harness.seedReset(account.id);

    const updated = await repo.updateProfile(account.id, { phone: phone('+59170000001') }, NOW);

    expect(updated?.phoneValidated).toBe(false);
    expect(updated?.phoneValidatedBy).toBeNull();
    expect(await harness.unusedResetCount(account.id)).toBe(0);
  });
}

function profileCases3(make: Factory): void {
  it('cambiar solo el nombre conserva la validación y los enlaces', async () => {
    const harness = await make();
    const { repo } = harness;
    const account = await withPhone(repo, 'ana@correo.bo', '+59171234567');
    await repo.validatePhone(account.id, { by: STAFF, now: NOW });
    await harness.seedReset(account.id);

    const updated = await repo.updateProfile(account.id, { name: AccountName.of('Ana') }, NOW);

    expect(updated?.phoneValidated).toBe(true);
    expect(await harness.unusedResetCount(account.id)).toBe(1);
  });
}

function profileCases4(make: Factory): void {
  // CA «Same WhatsApp in two accounts»
  it('dos cuentas pueden guardar el mismo número sin validar', async () => {
    const { repo } = await make();

    const one = await withPhone(repo, 'ana@correo.bo', '+59171234567');
    const two = await withPhone(repo, 'luz@correo.bo', '+59171234567');

    expect((await repo.findById(one.id))?.phone?.value).toBe('+59171234567');
    expect((await repo.findById(two.id))?.phone?.value).toBe('+59171234567');
  });
}

function profileCases5(make: Factory): void {
  it('setPasswordHash cambia el hash', async () => {
    const { repo } = await make();
    const account = await signUp(repo);

    await repo.setPasswordHash(account.id, 'hash-2');

    expect((await repo.findById(account.id))?.passwordHash).toBe('hash-2');
  });
}

function profileCases(make: Factory): void {
  profileCases1(make);
  profileCases2(make);
  profileCases3(make);
  profileCases4(make);
  profileCases5(make);
}

async function staffSetup(make: Factory) {
  const harness = await make();
  const one = await withPhone(harness.repo, 'ana@correo.bo', '+59171234567');
  const two = await withPhone(harness.repo, 'luz@correo.bo', '+59171234567');
  return { ...harness, one, two };
}

function validationCases1(make: Factory): void {
  it('validatePhone marca el número con fecha y autor, y repetirlo no falla', async () => {
    const { repo, one } = await staffSetup(make);

    const first = await repo.validatePhone(one.id, { by: STAFF, now: NOW });
    const again = await repo.validatePhone(one.id, { by: STAFF, now: NOW });

    expect(first?.phoneValidated).toBe(true);
    expect(first?.phoneValidatedBy).toBe(STAFF);
    expect(again?.phoneValidated).toBe(true);
  });
}

function validationCases2(make: Factory): void {
  it('un número validado en otra cuenta lanza el error con su correo', async () => {
    const { repo, one, two } = await staffSetup(make);
    await repo.validatePhone(one.id, { by: STAFF, now: NOW });

    const attempt = repo.validatePhone(two.id, { by: STAFF, now: NOW });

    await expect(attempt).rejects.toBeInstanceOf(PhoneAlreadyValidatedError);
    await expect(attempt).rejects.toThrow('ana@correo.bo');
    expect((await repo.findById(two.id))?.phoneValidated).toBe(false);
  });
}

function validationCases3(make: Factory): void {
  it('validatePhone de una cuenta sin número o desconocida da null', async () => {
    const { repo } = await make();
    const account = await signUp(repo);

    expect(await repo.validatePhone(account.id, { by: STAFF, now: NOW })).toBeNull();
    expect(await repo.validatePhone(randomUUID(), { by: STAFF, now: NOW })).toBeNull();
  });
}

function validationCases(make: Factory): void {
  validationCases1(make);
  validationCases2(make);
  validationCases3(make);
}

function searchCases1(make: Factory): void {
  it('search encuentra por correo y por número con dos cuentas', async () => {
    const { repo } = await staffSetup(make);

    const byEmail = await repo.search('ana@correo.bo', 20);
    const byPhone = await repo.search('+59171234567', 20);

    expect(byEmail.map((a: CustomerAccount) => a.email.value)).toEqual(['ana@correo.bo']);
    expect(byPhone).toHaveLength(2);
    expect(await repo.search('+59171234567', 1)).toHaveLength(1);
  });
}

function searchCases2(make: Factory): void {
  it('countCreatedSince cuenta desde la fecha', async () => {
    const { repo } = await make();
    await signUp(repo, 'a@correo.bo');
    await signUp(repo, 'b@correo.bo');

    expect(await repo.countCreatedSince(new Date('2026-12-01T00:00:00Z'))).toBe(2);
    expect(await repo.countCreatedSince(new Date('2026-12-02T00:00:00Z'))).toBe(0);
  });
}

function searchCases3(make: Factory): void {
  it('delete borra y la segunda vez da false, y se llevan las sesiones', async () => {
    const harness = await make();
    const account = await signUp(harness.repo);
    await harness.seedSession(account.id);

    expect(await harness.repo.delete(account.id)).toBe(true);
    expect(await harness.repo.delete(account.id)).toBe(false);
    expect(await harness.repo.findById(account.id)).toBeNull();
    expect(await harness.sessionCount(account.id)).toBe(0);
  });
}

function searchCases(make: Factory): void {
  searchCases1(make);
  searchCases2(make);
  searchCases3(make);
}

function staffCases(make: Factory): void {
  validationCases(make);
  searchCases(make);
}

// Contrato del puerto CustomerAccountsRepository: lo cumplen el fake y Postgres.
export function customerAccountsContract(label: string, make: Factory): void {
  describe(`CustomerAccountsRepository (${label})`, () => {
    describe('siembra y lectura', () => seedCases(make));
    describe('Google', () => googleCases(make));
    describe('perfil', () => profileCases(make));
    describe('equipo', () => staffCases(make));
  });
}
