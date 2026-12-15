import { describe, expect, it } from 'vitest';
import {
  CART_COOKIE,
  CART_COOKIE_OPTIONS,
  addLine,
  cartPairs,
  readCart,
  removeLine,
  setUnits,
  writeCart,
  type CartLine,
} from './cart';

const RULES = { maxPairs: 2, maxLines: 2 };
const MIA = { slug: 'sandalia-mia', sku: 'MIA-37-BEI' };
const line = (sku: string, units = 1): CartLine => ({ slug: 'sandalia-mia', sku, units });

function cookieCases(): void {
  it('usa el nombre y las opciones del plan', () => {
    expect(CART_COOKIE).toBe('carrito');
    expect(CART_COOKIE_OPTIONS).toEqual({
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 604800,
    });
  });

  it('SC What the cookie holds: solo slug, sku y units', () => {
    const { lines } = addLine([], MIA, RULES);
    const stored = JSON.parse(writeCart(lines)) as Record<string, unknown>[];
    expect(stored).toEqual([{ slug: 'sandalia-mia', sku: 'MIA-37-BEI', units: 1 }]);
    expect(readCart(writeCart(lines))).toEqual(lines);
  });
}

function tamperedCases(): void {
  it('SC Tampered cookie: lo ilegible o inválido da un carrito vacío', () => {
    const tooMany = JSON.stringify(Array.from({ length: 51 }, (_, i) => line(`S${i}`)));
    const invalid = [
      undefined,
      '',
      'texto',
      '{"slug":"a"}',
      JSON.stringify([line('A', -1)]),
      JSON.stringify([line('A', 1.5)]),
      JSON.stringify([line('A', 51)]),
      JSON.stringify([{ slug: 1, sku: 'A', units: 1 }]),
      JSON.stringify([null]),
      tooMany,
    ];
    for (const raw of invalid) expect(readCart(raw)).toEqual([]);
  });

  it('descarta claves ajenas al leer', () => {
    const raw = JSON.stringify([{ ...line('A'), precio: '10' }]);
    expect(readCart(raw)).toEqual([line('A')]);
  });
}

function addCases(): void {
  it('SC Add the same pair twice: una línea con 2 unidades', () => {
    const first = addLine([], MIA, RULES);
    const second = addLine(first.lines, MIA, RULES);
    expect(second.outcome).toBe('added');
    expect(second.lines).toEqual([{ ...MIA, units: 2 }]);
  });

  it('SC Third pair: over-pairs y el carrito queda igual', () => {
    const lines = [{ ...MIA, units: 2 }];
    const result = addLine(lines, { slug: 'x', sku: 'OTRO' }, RULES);
    expect(result).toEqual({ lines, outcome: 'over-pairs' });
    expect(addLine(lines, MIA, RULES)).toEqual({ lines, outcome: 'over-pairs' });
  });

  it('una línea nueva por encima de maxLines da over-lines', () => {
    const lines = [line('A'), line('B')];
    const result = addLine(lines, { slug: 'x', sku: 'C' }, { maxPairs: 9, maxLines: 2 });
    expect(result).toEqual({ lines, outcome: 'over-lines' });
  });
}

function changeCases(): void {
  it('setUnits cambia unidades y respeta maxPairs', () => {
    expect(setUnits([line('A')], 'A', 2, RULES).lines).toEqual([line('A', 2)]);
    const over = setUnits([line('A')], 'A', 3, RULES);
    expect(over).toEqual({ lines: [line('A')], outcome: 'over-pairs' });
  });

  it('setUnits a 0 quita la línea', () => {
    expect(setUnits([line('A'), line('B')], 'A', 0, RULES).lines).toEqual([line('B')]);
  });

  it('setUnits con el mismo valor o un SKU ausente no cambia', () => {
    expect(setUnits([line('A')], 'A', 1, RULES).outcome).toBe('unchanged');
    expect(setUnits([line('A')], 'Z', 2, RULES).outcome).toBe('unchanged');
  });

  it('removeLine quita la línea o no cambia', () => {
    expect(removeLine([line('A'), line('B')], 'A').lines).toEqual([line('B')]);
    expect(removeLine([line('A')], 'Z').outcome).toBe('unchanged');
  });

  it('cartPairs suma las unidades', () => {
    expect(cartPairs([line('A', 2), line('B')])).toBe(3);
  });
}

describe('cookie del carrito', cookieCases);
describe('cookie alterada', tamperedCases);
describe('agregar', addCases);
describe('cambiar y quitar', changeCases);
