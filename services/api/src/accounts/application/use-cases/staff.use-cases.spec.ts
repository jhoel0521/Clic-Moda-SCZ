import { FakeClock } from '../../../shared/testing/fake-clock.js';
import {
  AccountNotFoundError,
  AccountWithoutPhoneError,
  PhoneAlreadyValidatedError,
} from '../../domain/errors/account.errors.js';
import { AccountEmail } from '../../domain/value-objects/account-email.vo.js';
import { AccountPhone } from '../../domain/value-objects/account-phone.vo.js';
import { FakePhoneOrders } from '../../testing/fake-phone-orders.js';
import { InMemoryAccountErasureLog } from '../../testing/in-memory-account-erasure-log.js';
import { InMemoryCustomerAccounts } from '../../testing/in-memory-customer-accounts.js';
import { DeleteAccountUseCase } from './delete-account.use-case.js';
import { SearchAccountsUseCase } from './search-accounts.use-case.js';
import { ValidateWhatsAppUseCase } from './validate-whatsapp.use-case.js';

// 2026-12-10 12:00 en La Paz (16:00 UTC).
const NOW = new Date('2026-12-10T16:00:00Z');
const STAFF = '11111111-1111-4111-8111-111111111111';

function build() {
  const accounts = new InMemoryCustomerAccounts();
  const orders = new FakePhoneOrders(2);
  const clock = new FakeClock(NOW);
  const erasures = new InMemoryAccountErasureLog();
  return {
    erasures,
    accounts,
    orders,
    search: new SearchAccountsUseCase(accounts, clock),
    validate: new ValidateWhatsAppUseCase(accounts, orders, clock),
    remove: new DeleteAccountUseCase(accounts, erasures, clock),
  };
}

async function seed(accounts: InMemoryCustomerAccounts, address: string, phone?: string, at = NOW) {
  const account = await accounts.create({
    email: AccountEmail.of(address),
    passwordHash: 'h',
    now: at,
  });
  if (phone) await accounts.updateProfile(account.id, { phone: AccountPhone.of(phone) }, at);
  return account;
}

function searchCases1(): void {
  // CA «Search by email»
  it('busca por correo normalizado y no devuelve el hash', async () => {
    const { accounts, search } = build();
    await seed(accounts, 'ana@correo.bo');

    const result = await search.execute({ q: ' Ana@Correo.bo ' });

    expect(result.items.map((a) => a.email)).toEqual(['ana@correo.bo']);
    expect(JSON.stringify(result)).not.toContain('passwordHash');
  });
}

function searchCases2(): void {
  // CA «Search by WhatsApp with two accounts»
  it('busca por WhatsApp y trae las dos cuentas', async () => {
    const { accounts, search } = build();
    await seed(accounts, 'ana@correo.bo', '+59171234567');
    await seed(accounts, 'luz@correo.bo', '+59171234567');

    expect((await search.execute({ q: '+59171234567' })).items).toHaveLength(2);
  });
}

function searchCases3(): void {
  // CA «Account volume»
  it('cuenta las de hoy y las de los últimos 7 días en la hora de Bolivia', async () => {
    const { accounts, search } = build();
    for (let i = 0; i < 3; i++) await seed(accounts, `hoy${i}@correo.bo`);
    for (let i = 0; i < 4; i++) {
      const days = 1 + i; // de 1 a 4 días antes
      await seed(
        accounts,
        `antes${i}@correo.bo`,
        undefined,
        new Date(NOW.getTime() - days * 86_400_000)
      );
    }
    await seed(accounts, 'viejo@correo.bo', undefined, new Date(NOW.getTime() - 7 * 86_400_000));

    const result = await search.execute({ q: 'x' });

    expect(result.newAccounts).toEqual({ today: 3, last7Days: 7 });
  });
}

function searchCases(): void {
  searchCases1();
  searchCases2();
  searchCases3();
}

function validateCases1(): void {
  // CA «Validate a WhatsApp»
  it('valida el número, anota quién y enlaza los pedidos', async () => {
    const { accounts, validate, orders } = build();
    const account = await seed(accounts, 'ana@correo.bo', '+59171234567');

    const result = await validate.execute({ accountId: account.id, by: STAFF });

    expect(result.account).toMatchObject({ phoneValidated: true });
    expect(result.linkedOrders).toBe(2);
    expect(orders.calls).toEqual([{ accountId: account.id, phone: '+59171234567' }]);
  });
}

function validateCases2(): void {
  // CA «Number validated in another account»
  it('un número validado en otra cuenta no llama al puerto de pedidos', async () => {
    const { accounts, validate, orders } = build();
    const one = await seed(accounts, 'luz@gmail.com', '+59171234567');
    const two = await seed(accounts, 'ana@correo.bo', '+59171234567');
    await validate.execute({ accountId: one.id, by: STAFF });
    orders.calls.length = 0;

    const attempt = validate.execute({ accountId: two.id, by: STAFF });

    await expect(attempt).rejects.toBeInstanceOf(PhoneAlreadyValidatedError);
    await expect(attempt).rejects.toThrow('luz@gmail.com');
    expect(orders.calls).toEqual([]);
  });
}

function validateCases(): void {
  validateCases1();
  validateCases2();
}

function missingCases1(): void {
  // CA «Account without WhatsApp»
  it('una cuenta sin WhatsApp da AccountWithoutPhoneError', async () => {
    const { accounts, validate } = build();
    const account = await seed(accounts, 'ana@correo.bo');

    await expect(validate.execute({ accountId: account.id, by: STAFF })).rejects.toBeInstanceOf(
      AccountWithoutPhoneError
    );
  });
}

function missingCases2(): void {
  // CA «Delete an account»
  it('borra la cuenta y borrarla otra vez da AccountNotFoundError', async () => {
    const { accounts, remove } = build();
    const account = await seed(accounts, 'ana@correo.bo');

    await remove.execute({ accountId: account.id });

    expect(await accounts.findById(account.id)).toBeNull();
    await expect(remove.execute({ accountId: account.id })).rejects.toBeInstanceOf(
      AccountNotFoundError
    );
  });
}

const EPOCH = new Date(0);

function eraseLogCasesPart1(): void {
  // DR «What the log keeps» y D11: anotar va antes de borrar
  it('borrar anota el id antes de borrar', async () => {
    const { accounts, erasures, remove } = build();
    const account = await seed(accounts, 'ana@correo.bo');
    let loggedBefore = false;
    const delete_ = accounts.delete.bind(accounts);
    vi.spyOn(accounts, 'delete').mockImplementation(async (id) => {
      loggedBefore = (await erasures.since(EPOCH)).includes(id);
      return delete_(id);
    });

    await remove.execute({ accountId: account.id });

    expect(loggedBefore).toBe(true);
  });
}

function eraseLogCasesPart2(): void {
  it('si anotar falla, la cuenta sigue', async () => {
    const { accounts, erasures, remove } = build();
    const account = await seed(accounts, 'ana@correo.bo');
    vi.spyOn(erasures, 'record').mockRejectedValue(new Error('disco lleno'));

    await expect(remove.execute({ accountId: account.id })).rejects.toThrow('disco lleno');

    expect(await accounts.findById(account.id)).not.toBeNull();
  });

  it('con reapply no anota y una cuenta que no existe se salta', async () => {
    const { accounts, erasures, remove } = build();
    const account = await seed(accounts, 'ana@correo.bo');

    expect(await remove.execute({ accountId: account.id, reapply: true })).toBe(true);
    expect(await remove.execute({ accountId: account.id, reapply: true })).toBe(false);

    expect(await erasures.since(EPOCH)).toEqual([]);
  });
}

function eraseLogCases(): void {
  eraseLogCasesPart1();
  eraseLogCasesPart2();
}

function missingCases3(): void {
  it('validar una cuenta que no existe da AccountNotFoundError', async () => {
    const attempt = build().validate.execute({
      accountId: '00000000-0000-4000-8000-000000000099',
      by: STAFF,
    });

    await expect(attempt).rejects.toBeInstanceOf(AccountNotFoundError);
  });
}

function missingCases(): void {
  missingCases1();
  missingCases2();
  missingCases3();
}

describe('casos de uso del equipo', () => {
  searchCases();
  validateCases();
  missingCases();
  eraseLogCases();
});
