import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ResetLink, StaffAccount } from '../../lib/customer-accounts';
import { fakeApi } from '../../test/fake-api';
import AccountsBoard from './AccountsBoard';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ID = '3f8a1c52-9b7e-4d21-8c63-5a0e7d9b1f44';
const account = (over: Partial<StaffAccount> = {}): StaffAccount => ({
  id: ID,
  email: 'ana@correo.bo',
  name: 'Ana',
  phone: '+59171234567',
  phoneValidated: false,
  hasPassword: true,
  hasGoogle: false,
  createdAt: '2026-12-08T10:00:00Z',
  ...over,
});

const found = (items: StaffAccount[], newAccounts = { today: 3, last7Days: 7 }) => ({ items, newAccounts });
const link = (over: Partial<ResetLink> = {}): ResetLink => ({
  url: 'https://tienda.test/cuenta/nueva-clave?t=abc',
  expiresAt: '2026-12-08T22:30:00Z',
  email: 'ana@correo.bo',
  name: 'Ana',
  phone: '+59171234567',
  ...over,
});

async function searchFor(text: string, canDelete = false) {
  render(<AccountsBoard canDelete={canDelete} />);
  fireEvent.change(screen.getByLabelText('Correo o WhatsApp'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Buscar' }));
}

const card = async () => within(await screen.findByRole('listitem'));
const status = () => screen.getByRole('status');

it('ACA Search by WhatsApp — pide el número en E.164 y muestra la cuenta', async () => {
  const calls = fakeApi({ 'GET customer-accounts': found([account()]) });
  await searchFor('7123 4567');

  expect(await screen.findByText('ana@correo.bo')).toBeInTheDocument();
  expect(calls[0]?.query.get('q')).toBe('+59171234567');
  const row = await card();
  expect(row.getByText('+59171234567')).toBeInTheDocument();
  expect(row.getByText('Sin validar')).toBeInTheDocument();
});

it('Búsqueda — un texto que no es correo ni WhatsApp da el error junto al campo y no pide nada', async () => {
  const calls = fakeApi({ 'GET customer-accounts': found([]) });
  await searchFor('ana');

  expect(await screen.findByText('Escribe un correo o un WhatsApp de 8 dígitos')).toBeInTheDocument();
  expect(calls).toHaveLength(0);
});

it('ACA No account found — dice que no hay cuentas con ese correo o WhatsApp', async () => {
  fakeApi({ 'GET customer-accounts': found([]) });
  await searchFor('nadie@correo.bo');

  expect(await screen.findByText('No hay cuentas con ese correo o WhatsApp')).toBeInTheDocument();
});

it('ACA Account volume on the screen — cuentas nuevas de hoy y de 7 días', async () => {
  fakeApi({ 'GET customer-accounts': found([account()]) });
  await searchFor('ana@correo.bo');

  expect(await screen.findByText('Cuentas nuevas: 3 hoy, 7 en los últimos 7 días')).toBeInTheDocument();
});

it('ACA Validate from the chat — la cuenta pasa a «Validado» y se dice cuántos pedidos pasaron', async () => {
  const validated = account({ phoneValidated: true });
  const post = `POST customer-accounts/${ID}/whatsapp-validation`;
  fakeApi({ 'GET customer-accounts': found([account()]), [post]: { account: validated, linkedOrders: 2 } });
  await searchFor('ana@correo.bo');
  const row = await card();

  expect(row.getByText('Valídalo solo si esta persona te escribió desde ese número')).toBeInTheDocument();
  fireEvent.click(row.getByRole('button', { name: 'Validar WhatsApp' }));

  expect(await row.findByText('Validado')).toBeInTheDocument();
  expect(status()).toHaveTextContent('WhatsApp validado. 2 pedidos pasaron a su historial');
  expect(row.queryByRole('button', { name: 'Validar WhatsApp' })).not.toBeInTheDocument();
});

it('ACA Number validated elsewhere — muestra el mensaje con el otro correo y sigue «Sin validar»', async () => {
  const message = 'Ese número ya está validado en la cuenta luz@gmail.com';
  const post = `POST customer-accounts/${ID}/whatsapp-validation`;
  fakeApi({ 'GET customer-accounts': found([account()]), [post]: { status: 409, body: { message } } });
  await searchFor('ana@correo.bo');
  const row = await card();

  fireEvent.click(row.getByRole('button', { name: 'Validar WhatsApp' }));

  expect(await row.findByRole('alert')).toHaveTextContent(message);
  expect(row.getByText('Sin validar')).toBeInTheDocument();
});

async function createdLink(canDelete = false) {
  const post = `POST customer-accounts/${ID}/reset-links`;
  fakeApi({ 'GET customer-accounts': found([account()]), [post]: link() });
  await searchFor('ana@correo.bo', canDelete);
  const row = await card();
  fireEvent.click(row.getByRole('button', { name: 'Crear enlace' }));
  await row.findByText('Vence a las 18:30');
  return row;
}

it('ACA Link for a customer — vencimiento en hora de Bolivia, dirección y los dos botones', async () => {
  const row = await createdLink();

  expect(row.getByText('https://tienda.test/cuenta/nueva-clave?t=abc')).toBeInTheDocument();
  expect(row.getByRole('button', { name: 'Copiar' })).toBeInTheDocument();
  const send = row.getByRole('link', { name: 'Enviar por WhatsApp' });
  expect(send.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/59171234567\?text=/);
});

it('ACA Who gets the link — el aviso está junto a los botones', async () => {
  const row = await createdLink();

  const hint = 'Mándalo solo al WhatsApp de la cuenta. Quien tenga el enlace puede entrar';
  expect(row.getByText(hint)).toBeInTheDocument();
});

it('Copiar — escribe la dirección en el portapapeles y lo anuncia', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
  const row = await createdLink();

  fireEvent.click(row.getByRole('button', { name: 'Copiar' }));

  await waitFor(() => expect(status()).toHaveTextContent('Enlace copiado'));
  expect(await row.findByRole('button', { name: 'Copiado' })).toBeInTheDocument();
  expect(writeText).toHaveBeenCalledWith('https://tienda.test/cuenta/nueva-clave?t=abc');
});

it('ACA Result announced — crear el enlace deja el resultado en la región viva', async () => {
  await createdLink();

  expect(status()).toHaveAttribute('aria-live', 'polite');
  expect(status()).toHaveTextContent('Enlace creado. Vence a las 18:30');
});

it('ACA Manager deletes — confirma en el diálogo, llama a DELETE y la cuenta sale de la lista', async () => {
  const calls = fakeApi({
    'GET customer-accounts': found([account()]),
    [`DELETE customer-accounts/${ID}`]: { status: 204 },
  });
  await searchFor('ana@correo.bo', true);
  fireEvent.click((await card()).getByRole('button', { name: 'Borrar cuenta' }));

  const dialog = await screen.findByRole('dialog', { name: 'Borrar cuenta' });
  expect(within(dialog).getByText('ana@correo.bo')).toBeInTheDocument();
  expect(within(dialog).getByText(/Sus pedidos quedan sin cuenta/)).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Borrar cuenta' }));

  await waitFor(() => expect(screen.queryByText('ana@correo.bo')).not.toBeInTheDocument());
  await waitFor(() => expect(screen.getByLabelText('Correo o WhatsApp')).toHaveFocus());
  expect(calls.map((call) => `${call.method} ${call.path}`)).toContain(`DELETE customer-accounts/${ID}`);
});

it('ACA Attention does not see Delete — sin permiso no hay «Borrar cuenta»', async () => {
  fakeApi({ 'GET customer-accounts': found([account()]) });
  await searchFor('ana@correo.bo', false);
  const row = await card();

  expect(row.queryByRole('button', { name: 'Borrar cuenta' })).not.toBeInTheDocument();
  expect(row.getByRole('button', { name: 'Crear enlace' })).toBeInTheDocument();
});

it('Cuenta sin WhatsApp — no ofrece validar ni crear enlace', async () => {
  fakeApi({ 'GET customer-accounts': found([account({ phone: null, name: null })]) });
  await searchFor('ana@correo.bo');
  const row = await card();

  expect(row.getByText('Sin WhatsApp')).toBeInTheDocument();
  expect(row.queryByRole('button', { name: /Validar WhatsApp|Crear enlace/ })).not.toBeInTheDocument();
});

it('Copiar — si el portapapeles falla, el botón dice «No se copió» y la región viva da el motivo', async () => {
  const writeText = vi.fn().mockRejectedValue(new Error('denegado'));
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
  const row = await createdLink();

  fireEvent.click(row.getByRole('button', { name: 'Copiar' }));

  expect(await row.findByRole('button', { name: 'No se copió' })).toBeInTheDocument();
  expect(status()).toHaveTextContent('No se pudo copiar');
});
