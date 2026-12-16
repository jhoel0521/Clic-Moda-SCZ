import type { CustomersRepository } from '../domain/customers.repository.port.js';
import { CustomerName } from '../domain/value-objects/customer-name.vo.js';
import { PhoneNumber } from '../domain/value-objects/phone-number.vo.js';

// `readSeenAt` lee la última vez que se registró a la clienta (no sale del repositorio) y `advance`
// deja pasar `ms` de reloj: el fake mueve su reloj y Postgres espera de verdad.
export interface CustomersHarness {
  repo: CustomersRepository;
  readSeenAt(id: string): Promise<Date>;
  advance(ms: number): Promise<void>;
}

type Factory = () => Promise<CustomersHarness> | CustomersHarness;

const PHONE = PhoneNumber.of('+59170000001');
const name = (raw: string): CustomerName => CustomerName.of(raw);

function registerCases(make: Factory): void {
  it('el mismo teléfono devuelve la misma clienta', async () => {
    const { repo } = await make();
    const first = await repo.register(PHONE, null);
    const second = await repo.register(PHONE, null);

    expect(second.id).toBe(first.id);
  });

  it('dos registros a la vez devuelven el mismo id y dejan una sola', async () => {
    const { repo } = await make();
    const [one, two] = await Promise.all([repo.register(PHONE, null), repo.register(PHONE, null)]);

    expect(two.id).toBe(one.id);
    expect((await repo.findById(one.id))?.phone.value).toBe(PHONE.value);
  });
}

function nameCases(make: Factory): void {
  it('conserva el nombre', async () => {
    const { repo } = await make();
    await repo.register(PHONE, name('Ana'));
    const again = await repo.register(PHONE, name('Beatriz'));

    expect(again.name?.value).toBe('Ana');
  });

  it('completa el nombre que faltaba', async () => {
    const { repo } = await make();
    const first = await repo.register(PHONE, null);
    const again = await repo.register(PHONE, name('Ana'));

    expect(again.id).toBe(first.id);
    expect((await repo.findById(first.id))?.name?.value).toBe('Ana');
  });

  it('findById de un id desconocido da null', async () => {
    const { repo } = await make();

    expect(await repo.findById('00000000-0000-4000-8000-000000000000')).toBeNull();
  });
}

const T1 = new Date('2026-12-01T10:00:00.000Z');
const T2 = new Date('2026-12-01T11:00:00.000Z');

// Registra a la hora `at`: el repositorio toma la hora de `new Date()`, que aquí se fija.
async function registerAt(
  repo: CustomersRepository,
  at: Date,
  customerName: CustomerName | null
): Promise<void> {
  vi.setSystemTime(at);
  await repo.register(PHONE, customerName);
}

function updatedAtCases(make: Factory): void {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('completar el nombre actualiza updatedAt', async () => {
    const { repo } = await make();
    await registerAt(repo, T1, null);
    await registerAt(repo, T2, name('Ana'));
    const found = await repo.register(PHONE, null);

    expect(found.updatedAt.toISOString()).toBe(T2.toISOString());
    expect(found.createdAt.toISOString()).toBe(T1.toISOString());
  });

  it('un registro repetido no cambia updatedAt', async () => {
    const { repo } = await make();
    await registerAt(repo, T1, name('Ana'));
    await registerAt(repo, T2, name('Beatriz'));
    await registerAt(repo, T2, null);
    const found = await repo.register(PHONE, null);

    expect(found.name?.value).toBe('Ana');
    expect(found.updatedAt.toISOString()).toBe(T1.toISOString());
  });
}

function seenAtCases(make: Factory): void {
  // CR «Registering again»
  it('registrar otra vez refresca seen_at y conserva teléfono y nombre', async () => {
    const { repo, readSeenAt, advance } = await make();
    const first = await repo.register(PHONE, name('Ana'));
    const before = await readSeenAt(first.id);
    await advance(10);
    const again = await repo.register(PHONE, name('Beatriz'));

    expect(again.id).toBe(first.id);
    expect(again.phone.value).toBe(PHONE.value);
    expect(again.name?.value).toBe('Ana');
    expect((await readSeenAt(first.id)).getTime()).toBeGreaterThan(before.getTime());
  });

  it('un registro sin nombre también refresca seen_at', async () => {
    const { repo, readSeenAt, advance } = await make();
    const first = await repo.register(PHONE, null);
    const before = await readSeenAt(first.id);
    await advance(10);
    await repo.register(PHONE, null);

    expect((await readSeenAt(first.id)).getTime()).toBeGreaterThan(before.getTime());
  });
}

// Contrato del puerto CustomersRepository: lo cumplen el fake y la implementación con Postgres.
export function customersRepositoryContract(label: string, make: Factory): void {
  describe(`CustomersRepository (${label})`, () => {
    registerCases(make);
    nameCases(make);
    describe('updatedAt', () => updatedAtCases(make));
    describe('seen_at', () => seenAtCases(make));
  });
}
