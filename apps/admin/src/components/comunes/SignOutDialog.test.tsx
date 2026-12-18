import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { fakeApi } from '../../test/fake-api';
import { readPlace, savePlace } from '../../lib/return-place';
import LogoutButton from './LogoutButton';
import SignOutDialog from './SignOutDialog';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const leaveTo = () => {
  const assign = vi.fn();
  vi.stubGlobal('location', { ...window.location, assign });
  return assign;
};
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

function openCases() {
  it('AS «Shared account» — el diálogo tiene dos líneas y la segunda avisa de la cuenta compartida', () => {
    render(<SignOutDialog onClose={vi.fn()} />);

    expect(screen.getByRole('heading', { name: '¿Salir del panel?' })).toBeInTheDocument();
    expect(screen.getByText('Para volver a entrar vas a necesitar tu contraseña.')).toBeInTheDocument();
    expect(screen.getByText('Salir de todos también saca a quien use esta misma cuenta.')).toBeInTheDocument();
  });

  it('las tres opciones salen en orden y el foco empieza en «Volver»', () => {
    render(<SignOutDialog onClose={vi.fn()} />);

    const names = screen.getAllByRole('button').map((button) => button.textContent);
    expect(names).toEqual(['Salir de este dispositivo', 'Salir de todos mis dispositivos', 'Volver']);
    expect(screen.getByRole('button', { name: 'Volver' })).toHaveFocus();
  });
}

function touchedCases() {
  it('AS «Touched by mistake» — «Volver» cierra el diálogo y no llama a la API ni navega', () => {
    const assign = leaveTo();
    const calls = fakeApi({});
    const onClose = vi.fn();
    render(<SignOutDialog onClose={onClose} />);

    press('Volver');

    expect(onClose).toHaveBeenCalledTimes(1);
    expect([calls.length, assign.mock.calls.length]).toEqual([0, 0]);
  });

  it('AS «Touched by mistake» — Escape (el cierre nativo del diálogo) tampoco sale', () => {
    const assign = leaveTo();
    const calls = fakeApi({});
    const onClose = vi.fn();
    render(<SignOutDialog onClose={onClose} />);

    screen.getByRole('dialog', { hidden: true }).dispatchEvent(new Event('close'));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect([calls.length, assign.mock.calls.length]).toEqual([0, 0]);
  });
}

function leaveCases() {
  it('«Salir de este dispositivo» pide everywhere=false y va a /login', async () => {
    const assign = leaveTo();
    const calls = fakeApi({ 'POST logout': { body: { ok: true } } });
    render(<SignOutDialog onClose={vi.fn()} />);

    press('Salir de este dispositivo');

    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith('/login'));
    expect(calls[0]?.body).toEqual({ everywhere: false });
  });

  it('con aviso del panel (el servidor no respondió) va a /login?aviso=…', async () => {
    const assign = leaveTo();
    fakeApi({ 'POST logout': { body: { ok: true, aviso: 'salio-sin-confirmar' } } });
    render(<SignOutDialog onClose={vi.fn()} />);

    press('Salir de este dispositivo');

    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith('/login?aviso=salio-sin-confirmar'));
  });
}

function placesCases() {
  it('DB Session ended — al salir se borran las alturas guardadas de las listas', async () => {
    sessionStorage.clear();
    savePlace('/pedidos', 'lista', 300);
    const assign = leaveTo();
    fakeApi({ 'POST logout': { body: { ok: true } } });
    render(<SignOutDialog onClose={vi.fn()} />);

    press('Salir de este dispositivo');

    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith('/login'));
    expect(readPlace('/pedidos', 'lista', 999)).toBeNull();
  });

  it('si no se pudo salir, las alturas se conservan', async () => {
    sessionStorage.clear();
    savePlace('/pedidos', 'lista', 300);
    leaveTo();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    render(<SignOutDialog onClose={vi.fn()} />);

    press('Salir de este dispositivo');

    await screen.findByRole('alert');
    expect(readPlace('/pedidos', 'lista', 999)).toBe(300);
  });
}

function everywhereCases() {
  it('AS «Everywhere succeeds» — pide everywhere=true y va a /login con el aviso', async () => {
    const assign = leaveTo();
    const calls = fakeApi({ 'POST logout': { body: { ok: true, aviso: 'salio-de-todos' } } });
    render(<SignOutDialog onClose={vi.fn()} />);

    press('Salir de todos mis dispositivos');

    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith('/login?aviso=salio-de-todos'));
    expect(calls[0]?.body).toEqual({ everywhere: true });
  });

  it('AS «Everywhere with an ended session» — el aviso de sesión ya cerrada llega a /login', async () => {
    const assign = leaveTo();
    fakeApi({ 'POST logout': { body: { ok: true, aviso: 'sesion-ya-cerrada' } } });
    render(<SignOutDialog onClose={vi.fn()} />);

    press('Salir de todos mis dispositivos');

    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith('/login?aviso=sesion-ya-cerrada'));
  });
}

function failureCases() {
  it('AS «Everywhere fails» — con 502 el diálogo sigue abierto con el error y se puede reintentar', async () => {
    const assign = leaveTo();
    fakeApi({ 'POST logout': { status: 502, body: { message: 'No pudimos cerrar tus sesiones. Intenta de nuevo.' } } });
    render(<SignOutDialog onClose={vi.fn()} />);

    press('Salir de todos mis dispositivos');

    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cerrar tus sesiones. Intenta de nuevo.');
    expect(assign).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Salir de todos mis dispositivos' })).toBeEnabled();
  });
}

function panelFailureCases() {
  it('el panel que no responde muestra el aviso de conexión y no navega', async () => {
    const assign = leaveTo();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    render(<SignOutDialog onClose={vi.fn()} />);

    press('Salir de este dispositivo');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No pudimos cerrar la sesión. Revisa tu conexión e intenta de nuevo.'
    );
    expect(assign).not.toHaveBeenCalled();
  });

  it('mientras envía, los dos botones de salir se apagan y el tocado dice «Saliendo…»', async () => {
    leaveTo();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => undefined))
    );
    render(<SignOutDialog onClose={vi.fn()} />);

    press('Salir de todos mis dispositivos');

    expect(await screen.findByRole('button', { name: 'Saliendo…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Salir de este dispositivo' })).toBeDisabled();
  });
}

function buttonCases() {
  it('«Salir» abre el diálogo y «Volver» lo cierra sin dejar nada en pantalla', () => {
    render(<LogoutButton />);

    press('Salir');
    expect(screen.getByRole('button', { name: 'Volver' })).toBeInTheDocument();
    press('Volver');

    expect(screen.queryByRole('button', { name: 'Volver' })).not.toBeInTheDocument();
  });

  it('la versión compacta también abre el diálogo', () => {
    render(<LogoutButton compact />);

    press('Salir');

    expect(screen.getByRole('heading', { name: '¿Salir del panel?' })).toBeInTheDocument();
  });
}

openCases();
touchedCases();
leaveCases();
placesCases();
everywhereCases();
failureCases();
panelFailureCases();
buttonCases();
