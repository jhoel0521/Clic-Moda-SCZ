import { FieldValidationError } from '../../shared/domain/errors/domain.error.js';
import type { CustomerDirectoryPort } from '../application/ports/customer-directory.port.js';

type Factory = () => Promise<CustomerDirectoryPort> | CustomerDirectoryPort;

const PHONE = '+59170000001';

// El error por campo que sale de registrar con ese teléfono y ese nombre.
async function registerError(directory: CustomerDirectoryPort, phone: string, name: string | null) {
  const error = await directory.register(phone, name).catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(FieldValidationError);
  return (error as FieldValidationError).issues.map((issue) => issue.field);
}

function registerCases(make: Factory): void {
  it('registra a la clienta y la encuentra', async () => {
    const directory = await make();
    const id = await directory.register(PHONE, 'Ana');

    expect(await directory.find(id)).toEqual({ id, phone: PHONE, name: 'Ana' });
  });

  it('registrar el mismo teléfono otra vez devuelve el mismo id', async () => {
    const directory = await make();
    const first = await directory.register(PHONE, null);

    expect(await directory.register('+591 7000-0001', 'Ana')).toBe(first);
    expect((await directory.find(first))?.name).toBe('Ana');
  });

  it('un id desconocido no se encuentra', async () => {
    const directory = await make();

    expect(await directory.find('00000000-0000-4000-8000-000000000000')).toBeNull();
  });
}

function invalidCases(make: Factory): void {
  it('un teléfono inválido sale como error en customer.phone', async () => {
    const directory = await make();

    expect(await registerError(directory, '70000001', null)).toEqual(['customer.phone']);
  });

  it('un nombre inválido sale como error en customer.name', async () => {
    const directory = await make();

    expect(await registerError(directory, PHONE, '   ')).toEqual(['customer.name']);
    expect(await registerError(directory, PHONE, 'a'.repeat(81))).toEqual(['customer.name']);
  });
}

// Contrato del puerto CustomerDirectoryPort: lo cumplen el fake y el adaptador sobre `customers`.
export function customerDirectoryContract(label: string, make: Factory): void {
  describe(`CustomerDirectoryPort (${label})`, () => {
    registerCases(make);
    invalidCases(make);
  });
}
