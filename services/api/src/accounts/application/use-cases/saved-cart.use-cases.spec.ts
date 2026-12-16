import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { InMemorySavedCarts } from '../../testing/in-memory-saved-carts.js';
import { GetSavedCartUseCase } from './get-saved-cart.use-case.js';
import { ReplaceSavedCartUseCase } from './replace-saved-cart.use-case.js';

const ACCOUNT = '11111111-1111-4111-8111-111111111111';
const line = (sku: string, units = 1) => ({ slug: 'sandalia', sku, units });

function build() {
  const carts = new InMemorySavedCarts();
  return {
    get: new GetSavedCartUseCase(carts),
    replace: new ReplaceSavedCartUseCase(carts, new FakeClock()),
  };
}

function readCases(): void {
  // SV «Empty at first»
  it('una cuenta nueva tiene el carrito vacío', async () => {
    expect(await build().get.execute({ accountId: ACCOUNT })).toEqual({ lines: [] });
  });

  // SV «Replace the cart»
  it('guardar otro carrito reemplaza el anterior', async () => {
    const { get, replace } = build();
    await replace.execute({ accountId: ACCOUNT, lines: [line('A-1'), line('B-2')] });

    await replace.execute({ accountId: ACCOUNT, lines: [line('C-3')] });

    expect((await get.execute({ accountId: ACCOUNT })).lines).toEqual([line('C-3')]);
  });
}

function writeCases(): void {
  // SV «Empty the cart»
  it('guardar un carrito vacío da un carrito vacío', async () => {
    const { replace } = build();
    await replace.execute({ accountId: ACCOUNT, lines: [line('A-1')] });

    expect(await replace.execute({ accountId: ACCOUNT, lines: [] })).toEqual({ lines: [] });
  });

  // SV «Zero units»
  it('una línea con 0 unidades no se guarda', async () => {
    const { get, replace } = build();
    await replace.execute({ accountId: ACCOUNT, lines: [line('A-1')] });

    await expect(
      replace.execute({ accountId: ACCOUNT, lines: [line('A-1', 0)] })
    ).rejects.toBeInstanceOf(FieldValidationError);

    expect((await get.execute({ accountId: ACCOUNT })).lines).toEqual([line('A-1')]);
  });
}

describe('carrito guardado', () => {
  readCases();
  writeCases();
});
