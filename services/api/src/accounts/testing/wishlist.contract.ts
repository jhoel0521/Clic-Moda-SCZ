import type { WishlistRepository } from '../domain/wishlist.repository.port.js';

export interface WishlistHarness {
  repo: WishlistRepository;
  seedAccount: () => Promise<string>;
  seedProduct: () => Promise<string>;
}

type Factory = () => Promise<WishlistHarness> | WishlistHarness;

const T0 = new Date('2026-12-01T10:00:00Z');
const at = (seconds: number): Date => new Date(T0.getTime() + seconds * 1000);

function basicCases1(make: Factory): void {
  it('guarda y lista', async () => {
    const { repo, seedAccount, seedProduct } = await make();
    const [account, product] = [await seedAccount(), await seedProduct()];

    expect(await repo.add(account, product, T0)).toBe('ADDED');

    expect(await repo.list(account)).toEqual([product]);
  });
}

function basicCases2(make: Factory): void {
  it('guardar dos veces da ALREADY y no duplica', async () => {
    const { repo, seedAccount, seedProduct } = await make();
    const [account, product] = [await seedAccount(), await seedProduct()];
    await repo.add(account, product, T0);

    expect(await repo.add(account, product, at(5))).toBe('ALREADY');

    expect(await repo.count(account)).toBe(1);
  });
}

function basicCases3(make: Factory): void {
  it('quitar uno que no está no falla', async () => {
    const { repo, seedAccount, seedProduct } = await make();
    const [account, product] = [await seedAccount(), await seedProduct()];

    await expect(repo.remove(account, product)).resolves.toBeUndefined();
  });
}

function basicCases(make: Factory): void {
  basicCases1(make);
  basicCases2(make);
  basicCases3(make);
}

function readCases1(make: Factory): void {
  it('list va del último guardado al primero', async () => {
    const { repo, seedAccount, seedProduct } = await make();
    const account = await seedAccount();
    const [a, b, c] = [await seedProduct(), await seedProduct(), await seedProduct()];
    await repo.add(account, a, at(1));
    await repo.add(account, b, at(2));
    await repo.add(account, c, at(3));

    expect(await repo.list(account)).toEqual([c, b, a]);
  });
}

function readCases2(make: Factory): void {
  it('has, remove y count', async () => {
    const { repo, seedAccount, seedProduct } = await make();
    const [account, product] = [await seedAccount(), await seedProduct()];
    await repo.add(account, product, T0);

    expect(await repo.has(account, product)).toBe(true);
    expect(await repo.count(account)).toBe(1);
    await repo.remove(account, product);
    expect(await repo.has(account, product)).toBe(false);
    expect(await repo.count(account)).toBe(0);
  });
}

function readCases3(make: Factory): void {
  it('cada cuenta ve solo su lista', async () => {
    const { repo, seedAccount, seedProduct } = await make();
    const [one, two, product] = [await seedAccount(), await seedAccount(), await seedProduct()];
    await repo.add(one, product, T0);

    expect(await repo.list(two)).toEqual([]);
  });
}

function readCases(make: Factory): void {
  readCases1(make);
  readCases2(make);
  readCases3(make);
}

// Contrato del puerto WishlistRepository: lo cumplen el fake y Postgres.
export function wishlistContract(label: string, make: Factory): void {
  describe(`WishlistRepository (${label})`, () => {
    basicCases(make);
    readCases(make);
  });
}
