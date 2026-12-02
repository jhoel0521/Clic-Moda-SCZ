import { InMemoryCustomersRepository } from '../../testing/in-memory-customers.repository.js';
import { FindCustomerUseCase } from './find-customer.use-case.js';
import { RegisterCustomerUseCase } from './register-customer.use-case.js';

function setup() {
  const customers = new InMemoryCustomersRepository();
  return {
    customers,
    register: new RegisterCustomerUseCase(customers),
    find: new FindCustomerUseCase(customers),
  };
}

function nameCases(): void {
  it('registra una clienta nueva con su teléfono y su nombre', async () => {
    const { register, find } = setup();
    const result = await register.execute({ phone: '+59170000001', name: 'Ana' });

    expect(await find.execute(result.customerId)).toEqual({
      id: result.customerId,
      phone: '+59170000001',
      name: 'Ana',
    });
  });

  it('conserva el nombre que ya tenía', async () => {
    const { register } = setup();
    await register.execute({ phone: '+59170000001', name: 'Ana' });
    const again = await register.execute({ phone: '+59170000001', name: 'Beatriz' });

    expect(again.name).toBe('Ana');
  });

  it('completa el nombre que faltaba', async () => {
    const { register } = setup();
    const first = await register.execute({ phone: '+59170000001', name: null });
    const again = await register.execute({ phone: '+59170000001', name: 'Ana' });

    expect([again.customerId, again.name]).toEqual([first.customerId, 'Ana']);
  });
}

function rejectionCases(): void {
  it('rechaza un nombre de más de 80 caracteres y no crea a la clienta', async () => {
    const { register, customers } = setup();
    const command = { phone: '+59170000001', name: 'x'.repeat(81) };

    await expect(register.execute(command)).rejects.toThrow();
    expect(customers.size).toBe(0);
  });

  it('rechaza un teléfono sin código de país y no crea a la clienta', async () => {
    const { register, customers } = setup();

    await expect(register.execute({ phone: '70000001', name: null })).rejects.toThrow();
    expect(customers.size).toBe(0);
  });
}

describe('RegisterCustomerUseCase', () => {
  nameCases();
  rejectionCases();
});

describe('FindCustomerUseCase', () => {
  it('devuelve teléfono y nombre, y null para un id desconocido', async () => {
    const { register, find } = setup();
    const { customerId } = await register.execute({ phone: '+591 700-00001', name: '  Ana  ' });

    expect(await find.execute(customerId)).toMatchObject({ phone: '+59170000001', name: 'Ana' });
    expect(await find.execute('00000000-0000-4000-8000-000000000000')).toBeNull();
  });
});
