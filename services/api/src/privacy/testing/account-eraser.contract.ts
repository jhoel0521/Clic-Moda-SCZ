import type { AccountEraserPort } from '../application/ports/account-eraser.port.js';

export interface AccountEraserHarness {
  eraser: AccountEraserPort;
  // Siembra una cuenta y devuelve su id (un uuid válido).
  seedAccount(): Promise<string>;
  accountExists(id: string): Promise<boolean>;
}

type Factory = () => Promise<AccountEraserHarness> | AccountEraserHarness;

function eraseCases(make: Factory): void {
  it('borrar una cuenta sembrada da true y ya no existe', async () => {
    const { eraser, seedAccount, accountExists } = await make();
    const id = await seedAccount();

    expect(await eraser.erase(id)).toBe(true);

    expect(await accountExists(id)).toBe(false);
  });

  it('borrarla otra vez da false', async () => {
    const { eraser, seedAccount } = await make();
    const id = await seedAccount();
    await eraser.erase(id);

    expect(await eraser.erase(id)).toBe(false);
  });

  it('borrar una cuenta no toca a las demás', async () => {
    const { eraser, seedAccount, accountExists } = await make();
    const [gone, kept] = [await seedAccount(), await seedAccount()];

    await eraser.erase(gone);

    expect(await accountExists(kept)).toBe(true);
  });

  it('prune sobre una anotación vacía no falla', async () => {
    const { eraser } = await make();

    await expect(eraser.prune(new Date('2026-12-01T00:00:00Z'))).resolves.toBeUndefined();
  });
}

// Contrato del puerto AccountEraserPort: lo cumplen el fake y el adaptador sobre `accounts`.
export function accountEraserContract(label: string, make: Factory): void {
  describe(`AccountEraserPort (${label})`, () => eraseCases(make));
}
