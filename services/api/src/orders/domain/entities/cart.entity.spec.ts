import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import { CartCode } from '../value-objects/cart-code.vo.js';
import { Ref } from '../value-objects/ref.vo.js';
import { Cart, type CartLimits, type CartLine } from './cart.entity.js';

const NOW = new Date('2026-12-02T10:00:00Z');
const LIMITS: CartLimits = { maxLines: 10, maxUnits: 10, ttlSeconds: 86_400 };
const CODE = CartCode.parse('ABCD0EF1');
const line = (n: number, units = 1): CartLine => ({ variantId: `variant-${n}`, units });

const issue = (lines: CartLine[], ref: Ref | null = null): Cart =>
  Cart.issue({ code: CODE, lines, ref }, NOW, LIMITS);

const issueError = (lines: CartLine[]): FieldValidationError => {
  try {
    issue(lines);
  } catch (error) {
    return error as FieldValidationError;
  }
  throw new Error('el carrito se emitió');
};

describe('Cart.issue', () => {
  it('emite con vencimiento a 24 horas, sin consumir y con su ref', () => {
    const cart = issue([line(1), line(2, 2)], Ref.of('live-nov'));

    expect(cart.expiresAt).toEqual(new Date('2026-12-03T10:00:00Z'));
    expect([cart.ref?.value, cart.consumedAt, cart.orderId]).toEqual(['live-nov', null, null]);
    expect(cart.lines).toEqual([line(1), line(2, 2)]);
  });

  it('un carrito sin líneas da un error en lines', () => {
    expect(issueError([]).issues).toEqual([expect.objectContaining({ field: 'lines' })]);
  });

  it('un carrito de 11 líneas da un error en lines', () => {
    const lines = Array.from({ length: 11 }, (_, n) => line(n));

    expect(issueError(lines).issues[0].field).toBe('lines');
  });

  it('un carrito de 11 unidades en 2 líneas da un error en lines', () => {
    expect(issueError([line(1, 6), line(2, 5)]).issues[0].field).toBe('lines');
  });

  it('acepta justo los máximos', () => {
    expect(() => issue(Array.from({ length: 10 }, (_, n) => line(n)))).not.toThrow();
    expect(() => issue([line(1, 5), line(2, 5)])).not.toThrow();
  });
});

describe('Cart.statusAt', () => {
  it('vigente antes del vencimiento', () => {
    expect(issue([line(1)]).statusAt(new Date('2026-12-03T09:59:59.999Z'))).toBe('ACTIVE');
  });

  it('en el límite exacto de expiresAt está vencido', () => {
    expect(issue([line(1)]).statusAt(new Date('2026-12-03T10:00:00Z'))).toBe('EXPIRED');
  });

  it('un carrito consumido figura consumido aunque haya vencido', () => {
    const consumed = Cart.restore({
      code: CODE,
      lines: [line(1)],
      ref: null,
      expiresAt: new Date('2026-12-03T10:00:00Z'),
      createdAt: NOW,
      consumedAt: NOW,
      orderId: 'order-1',
    });

    expect(consumed.statusAt(new Date('2027-01-01T00:00:00Z'))).toBe('CONSUMED');
  });
});
