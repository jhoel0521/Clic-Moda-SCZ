import { Cart } from '../domain/entities/cart.entity.js';
import type { CartsRepository } from '../domain/carts.repository.port.js';
import { CartCode } from '../domain/value-objects/cart-code.vo.js';
import { Ref } from '../domain/value-objects/ref.vo.js';

// El mundo del contrato: el repositorio y la forma de consumir un código, que en producción hace
// `OrdersRepository.create` y aquí hace la prueba.
export interface CartsWorld {
  carts: CartsRepository;
  consume(code: CartCode, orderId: string, at: Date): Promise<void>;
}
type Factory = () => Promise<CartsWorld> | CartsWorld;

const NOW = new Date('2026-12-02T10:00:00.000Z');
// Id del pedido que consume un código: `carts.order_id` es `uuid`.
const ORDER_ID = '11111111-1111-4111-8111-111111111111';
const LIMITS = { maxLines: 10, maxUnits: 10, ttlSeconds: 60 };
const LINES = [{ variantId: '44444444-4444-4444-8444-444444444444', units: 2 }];

// Un carrito emitido `secondsAgo` segundos antes de NOW; vence a los 60 s de emitido.
function cartIssued(secondsAgo = 0, ref: Ref | null = null): Cart {
  const at = new Date(NOW.getTime() - secondsAgo * 1000);
  return Cart.issue({ code: CartCode.generate(), lines: LINES, ref }, at, LIMITS);
}

function issueCases(make: Factory): void {
  it('emite y lee', async () => {
    const { carts } = await make();
    const cart = cartIssued(0, Ref.of('live-dic'));

    expect(await carts.insert(cart)).toBe(true);
    const found = await carts.findByCode(cart.code);
    expect(found?.lines).toEqual(LINES);
    expect(found?.ref?.value).toBe('live-dic');
    expect(found?.expiresAt.getTime()).toBe(cart.expiresAt.getTime());
    expect(found?.statusAt(NOW)).toBe('ACTIVE');
  });
}

function insertCases(make: Factory): void {
  it('un código repetido no se inserta', async () => {
    const { carts } = await make();
    const cart = cartIssued();
    await carts.insert(cart);
    const same = Cart.issue({ code: cart.code, lines: LINES, ref: Ref.of('otro') }, NOW, LIMITS);

    expect(await carts.insert(same)).toBe(false);
    expect((await carts.findByCode(cart.code))?.ref).toBeNull();
  });

  it('leer no consume', async () => {
    const { carts } = await make();
    const cart = cartIssued();
    await carts.insert(cart);
    await carts.findByCode(cart.code);
    const found = await carts.findByCode(cart.code);

    expect(found?.consumedAt).toBeNull();
    expect(found?.orderId).toBeNull();
    expect(found?.statusAt(NOW)).toBe('ACTIVE');
  });
}

// Inserta `count` carritos que vencen justo en NOW (vencido es `expires_at <= now`).
async function insertExpired(carts: CartsRepository, count: number): Promise<Cart[]> {
  const list = Array.from({ length: count }, () => cartIssued(60));
  for (const cart of list) await carts.insert(cart);
  return list;
}

const remaining = async (carts: CartsRepository, list: Cart[]): Promise<number> => {
  const found = await Promise.all(list.map((cart) => carts.findByCode(cart.code)));
  return found.filter((cart) => cart !== null).length;
};

// CC «Purge on issue», parte de repositorio: 150 vencidos y uno consumido.
function purgeCases(make: Factory): void {
  it('purga hasta el límite de vencidos y conserva el consumido', async () => {
    const world = await make();
    const expired = await insertExpired(world.carts, 150);
    const consumed = (await insertExpired(world.carts, 1))[0] as Cart;
    await world.consume(consumed.code, ORDER_ID, NOW);

    expect(await world.carts.purgeExpired(NOW, 100)).toBe(100);
    expect(await remaining(world.carts, expired)).toBe(50);
    expect(await world.carts.purgeExpired(NOW, 100)).toBe(50);
    expect(await remaining(world.carts, expired)).toBe(0);
    expect((await world.carts.findByCode(consumed.code))?.orderId).toBe(ORDER_ID);
  });
}

// Contrato del puerto CartsRepository: lo cumplen el fake y la implementación con Postgres.
export function cartsRepositoryContract(label: string, make: Factory): void {
  describe(`CartsRepository (${label})`, () => {
    issueCases(make);
    insertCases(make);
    purgeCases(make);
  });
}
