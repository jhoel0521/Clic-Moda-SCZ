import { fireEvent, screen, within } from '@testing-library/react';

// Ayudas para probar el desplegable por comportamiento: se abre con el teclado (flecha abajo), se lee la lista
// de opciones y se elige una por su nombre, como lo haría una persona.
export async function openSelect(label: string): Promise<HTMLElement> {
  const trigger = await screen.findByRole('combobox', { name: label });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  return screen.findByRole('listbox');
}

export async function chooseOption(label: string, option: string | RegExp): Promise<void> {
  const list = await openSelect(label);
  press(await within(list).findByRole('option', { name: option }));
}

// Un toque completo (puntero, ratón y clic): Base UI elige la opción al soltar, no solo al hacer clic.
function press(element: HTMLElement): void {
  fireEvent.pointerMove(element);
  fireEvent.pointerDown(element);
  fireEvent.mouseDown(element);
  fireEvent.pointerUp(element);
  fireEvent.mouseUp(element);
  fireEvent.click(element);
}

export const optionNames = (list: HTMLElement): string[] =>
  within(list)
    .getAllByRole('option')
    .map((item) => item.textContent ?? '');

export { press as pressOption };
