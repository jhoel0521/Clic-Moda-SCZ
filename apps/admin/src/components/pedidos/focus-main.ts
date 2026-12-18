import { useEffect, useRef } from 'react';

// Adónde va el foco cuando lo que lo tenía ya no está: la acción principal; si no hay, la línea de pasos; y si
// tampoco, el código del pedido.
const MAIN = ['[data-action-bar] button', '[data-order-steps]', '[data-order-title]'];

export function focusMain(): void {
  for (const selector of MAIN) {
    const target = document.querySelector<HTMLElement>(selector);
    if (target) {
      target.focus();
      return;
    }
  }
}

// Cuando `open` pasa de verdadero a falso (el formulario se cerró), el foco vuelve al botón que lo abrió o,
// si ese botón ya no está, a la acción principal.
export function useReturnFocus(open: boolean, opener: { current: HTMLElement | null }): void {
  const was = useRef(open);
  useEffect(() => {
    if (was.current && !open) {
      if (opener.current) opener.current.focus();
      else focusMain();
    }
    was.current = open;
  }, [open, opener]);
}
