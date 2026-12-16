import { SavedCart } from '../domain/entities/saved-cart.entity.js';
import type { SavedCartsRepository } from '../domain/saved-carts.repository.port.js';

export interface SavedCartsHarness {
  repo: SavedCartsRepository;
  seedAccount: () => Promise<string>;
}

type Factory = () => Promise<SavedCartsHarness> | SavedCartsHarness;

const NOW = new Date('2026-12-01T10:00:00Z');
const line = (sku: string, units = 1) => ({ slug: `zapato-${sku.toLowerCase()}`, sku, units });

function basicCases(make: Factory): void {
  it('guarda y lee', async () => {
    const { repo, seedAccount } = await make();
    const id = await seedAccount();

    await repo.put(id, SavedCart.of([line('SAN-37-BEI', 2)]), NOW);

    expect((await repo.get(id)).lines).toEqual([line('SAN-37-BEI', 2)]);
  });

  // SV «Empty at first»
  it('una cuenta nueva tiene el carrito vacío', async () => {
    const { repo, seedAccount } = await make();

    expect((await repo.get(await seedAccount())).lines).toEqual([]);
  });
}

function replaceCases(make: Factory): void {
  // SV «Replace the cart»
  it('guardar otro carrito reemplaza el anterior', async () => {
    const { repo, seedAccount } = await make();
    const id = await seedAccount();
    await repo.put(id, SavedCart.of([line('A-1'), line('B-2')]), NOW);

    await repo.put(id, SavedCart.of([line('C-3')]), NOW);

    expect((await repo.get(id)).lines).toEqual([line('C-3')]);
  });

  // SV «Empty the cart»
  it('guardar un carrito vacío lo vacía', async () => {
    const { repo, seedAccount } = await make();
    const id = await seedAccount();
    await repo.put(id, SavedCart.of([line('A-1')]), NOW);

    await repo.put(id, SavedCart.empty(), NOW);

    expect((await repo.get(id)).lines).toEqual([]);
  });

  it('cada cuenta lee solo el suyo', async () => {
    const { repo, seedAccount } = await make();
    const [one, two] = [await seedAccount(), await seedAccount()];
    await repo.put(one, SavedCart.of([line('A-1')]), NOW);

    expect((await repo.get(two)).lines).toEqual([]);
  });
}

// Contrato del puerto SavedCartsRepository: lo cumplen el fake y Postgres.
export function savedCartsContract(label: string, make: Factory): void {
  describe(`SavedCartsRepository (${label})`, () => {
    basicCases(make);
    replaceCases(make);
  });
}
