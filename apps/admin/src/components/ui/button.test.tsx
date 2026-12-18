import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { Button, buttonVariants } from './button';

afterEach(cleanup);

const DEFAULT_SIZE = ['min-h-12', 'px-5', 'text-base'];
const CARD_SIZE = [
  'relative',
  'z-10',
  'min-h-9',
  'px-4',
  'text-sm',
  'after:absolute',
  'after:inset-x-0',
  'after:-inset-y-1',
];

it('sin `size` se ve como siempre: 48 px de alto, relleno de 20 px y letra de 16 px', () => {
  render(<Button>Guardar</Button>);

  const classes = screen.getByRole('button', { name: 'Guardar' }).classList;
  for (const name of DEFAULT_SIZE) expect(classes.contains(name), name).toBe(true);
  for (const name of CARD_SIZE) expect(classes.contains(name), name).toBe(false);
});

it('`default` y sin `size` dan las mismas clases', () => {
  expect(buttonVariants({ size: 'default' })).toBe(buttonVariants({}));
});

it("DB The board looks balanced on the team's phones — `card` se ve de 36 px, se toca en 44 y queda encima del enlace", () => {
  render(<Button size="card">Listo</Button>);

  const classes = screen.getByRole('button', { name: 'Listo' }).classList;
  for (const name of CARD_SIZE) expect(classes.contains(name), name).toBe(true);
  for (const name of DEFAULT_SIZE) expect(classes.contains(name), name).toBe(false);
});

it('la base ya no lleva el tamaño: ninguna de las tres clases sale con otra variante de tamaño', () => {
  const classes = buttonVariants({ size: 'card' }).split(' ');

  expect(classes).not.toContain('min-h-12');
  expect(classes).not.toContain('px-5');
  expect(classes).not.toContain('text-base');
});

it('un botón con su propio `className` de tamaño lo conserva y sigue siendo del mismo color', () => {
  render(
    <Button variant="secondary" className="min-h-14 px-3">
      Más
    </Button>
  );

  const classes = screen.getByRole('button', { name: 'Más' }).classList;
  expect(['min-h-14', 'px-3', 'bg-surface'].every((name) => classes.contains(name))).toBe(true);
});
