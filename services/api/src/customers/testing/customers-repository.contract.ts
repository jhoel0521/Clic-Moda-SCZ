import type { CustomersRepository } from '../domain/customers.repository.port.js';
import { CustomerName } from '../domain/value-objects/customer-name.vo.js';
import { PhoneNumber } from '../domain/value-objects/phone-number.vo.js';

type Factory = () => Promise<CustomersRepository> | CustomersRepository;

const PHONE = PhoneNumber.of('+59170000001');
const name = (raw: string): CustomerName => CustomerName.of(raw);

function registerCases(make: Factory): void {
  it('el mismo teléfono devuelve la misma clienta', async () => {
    const repo = await make();
    const first = await repo.register(PHONE, null);
    const second = await repo.register(PHONE, null);

    expect(second.id).toBe(first.id);
  });

  it('dos registros a la vez devuelven el mismo id y dejan una sola', async () => {
    const repo = await make();
    const [one, two] = await Promise.all([repo.register(PHONE, null), repo.register(PHONE, null)]);

    expect(two.id).toBe(one.id);
    expect((await repo.findById(one.id))?.phone.value).toBe(PHONE.value);
  });
}

function nameCases(make: Factory): void {
  it('conserva el nombre', async () => {
    const repo = await make();
    await repo.register(PHONE, name('Ana'));
    const again = await repo.register(PHONE, name('Beatriz'));

    expect(again.name?.value).toBe('Ana');
  });

  it('completa el nombre que faltaba', async () => {
    const repo = await make();
    const first = await repo.register(PHONE, null);
    const again = await repo.register(PHONE, name('Ana'));

    expect(again.id).toBe(first.id);
    expect((await repo.findById(first.id))?.name?.value).toBe('Ana');
  });

  it('findById de un id desconocido da null', async () => {
    const repo = await make();

    expect(await repo.findById('00000000-0000-4000-8000-000000000000')).toBeNull();
  });
}

// Contrato del puerto CustomersRepository: lo cumplen el fake y la implementación con Postgres.
export function customersRepositoryContract(label: string, make: Factory): void {
  describe(`CustomersRepository (${label})`, () => {
    registerCases(make);
    nameCases(make);
  });
}
