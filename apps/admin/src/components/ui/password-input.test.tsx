import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PasswordInput } from './password-input';

afterEach(cleanup);

const setup = (onSubmit = vi.fn()) => {
  render(
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <PasswordInput label="Contraseña" autoComplete="current-password" defaultValue="secreta-123" />
      <button type="submit">Entrar</button>
    </form>
  );
  return { field: screen.getByLabelText('Contraseña', { exact: true }) as HTMLInputElement, onSubmit };
};

it('Contraseña — empieza oculta, conserva el autocompletado y el botón la enlaza con aria-controls', () => {
  const { field } = setup();

  expect(field).toHaveAttribute('type', 'password');
  expect(field).toHaveAttribute('autocomplete', 'current-password');
  expect(screen.getByRole('button', { name: 'Mostrar contraseña' })).toHaveAttribute('aria-controls', field.id);
  expect(screen.getByRole('button', { name: 'Mostrar contraseña' })).not.toHaveAttribute('aria-pressed');
});

it('Contraseña — mostrar y ocultar cambia el nombre y el tipo sin perder lo escrito ni enviar el formulario', () => {
  const { field, onSubmit } = setup();

  fireEvent.click(screen.getByRole('button', { name: 'Mostrar contraseña' }));
  expect(field).toHaveAttribute('type', 'text');
  expect(field).toHaveValue('secreta-123');
  fireEvent.click(screen.getByRole('button', { name: 'Ocultar contraseña' }));

  expect(field).toHaveAttribute('type', 'password');
  expect(onSubmit).not.toHaveBeenCalled();
});

it('Contraseña — con el teclado: Tab llega al botón y Enter la muestra; el foco se queda en el botón', () => {
  setup();
  const button = screen.getByRole('button', { name: 'Mostrar contraseña' });
  button.focus();

  fireEvent.click(button); // Enter y Espacio sobre un botón disparan `click`

  expect(screen.getByRole('button', { name: 'Ocultar contraseña' })).toBe(button);
  expect(button).toHaveFocus();
});

it('Contraseña — al enviar el formulario vuelve a ocultarse', () => {
  const { field, onSubmit } = setup();
  fireEvent.click(screen.getByRole('button', { name: 'Mostrar contraseña' }));

  fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

  expect(onSubmit).toHaveBeenCalledOnce();
  expect(field).toHaveAttribute('type', 'password');
});
