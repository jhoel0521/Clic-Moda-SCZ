import { clsx, type ClassValue } from 'clsx';

// Une clases condicionales: `cn('px-4', cond && 'px-2')`. No usa tailwind-merge (suma unos 25 KB a cada pantalla):
// las piezas no se apoyan en que una clase anule a otra; cuando una variante cambia un valor, es una variante
// propia (ver `MENU`, `COMBO_POPUP`).
export function cn(...inputs: ClassValue[]): string {
  return clsx(inputs);
}
