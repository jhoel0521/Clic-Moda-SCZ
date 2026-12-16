import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ChatMessage } from '../../lib/chats';
import { fakeApi, type FakeRequest } from '../../test/fake-api';
import DraftReview from './DraftReview';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const DRAFT: ChatMessage = {
  id: 'd1',
  seq: 4,
  direction: 'OUT',
  author: 'AGENT',
  body: 'Tu pedido llega mañana',
  attachment: null,
  status: 'DRAFT',
  failure: null,
  createdAt: '2026-12-15T14:40:00Z',
  sentAt: null,
};

const APPROVE = 'POST conversations/c1/drafts/d1/approve';
const REJECT = 'POST conversations/c1/drafts/d1/reject';

function show(routes: Record<string, unknown>, draft = DRAFT) {
  const calls = fakeApi(routes);
  const onReviewed = vi.fn();
  render(<DraftReview chatId="c1" draft={draft} onReviewed={onReviewed} />);
  return { calls, onReviewed };
}

const body = (calls: FakeRequest[], path: string) => calls.find((c) => c.path === path)?.body;
const failure = (status: number, error: string, extra: object = {}) => ({
  status,
  body: { statusCode: status, error, message: 'Error de la API', ...extra },
});

it('CA Copilot draft — el borrador se ve como texto, con una sola acción principal', () => {
  show({}, { ...DRAFT, body: '<b>llega</b> mañana' });

  expect(screen.getByText('<b>llega</b> mañana').querySelector('b')).toBeNull();
  expect(screen.getByRole('button', { name: 'Aprobar y enviar' })).toHaveClass('bg-action');
  expect(screen.getByRole('button', { name: 'Corregir' })).not.toHaveClass('bg-action');
  expect(screen.getByRole('button', { name: 'Rechazar' })).not.toHaveClass('bg-action');
});

it('CA Approve — «Aprobar y enviar» manda el borrador tal cual y avisa', async () => {
  const { calls, onReviewed } = show({ [APPROVE]: { body: { ...DRAFT, status: 'SENT' } } });

  fireEvent.click(screen.getByRole('button', { name: 'Aprobar y enviar' }));

  await waitFor(() => expect(onReviewed).toHaveBeenCalledWith('Borrador enviado'));
  expect(body(calls, 'conversations/c1/drafts/d1/approve')).toEqual({});
});

it('CA Correct — «Corregir» abre el texto, y «Enviar corregido» manda el texto nuevo', async () => {
  const { calls, onReviewed } = show({ [APPROVE]: { body: { ...DRAFT, status: 'SENT' } } });
  fireEvent.click(screen.getByRole('button', { name: 'Corregir' }));
  const area = screen.getByLabelText('Texto corregido');
  expect(area).toHaveValue('Tu pedido llega mañana');

  fireEvent.change(area, { target: { value: 'Tu pedido llega el lunes' } });
  fireEvent.click(screen.getByRole('button', { name: 'Enviar corregido' }));

  await waitFor(() => expect(onReviewed).toHaveBeenCalledWith('Borrador corregido y enviado'));
  expect(body(calls, 'conversations/c1/drafts/d1/approve')).toEqual({ body: 'Tu pedido llega el lunes' });
});

it('CA Correct — un 422 en `body` va bajo el campo y el texto se conserva', async () => {
  const issues = [{ field: 'body', message: 'El mensaje no puede estar vacío' }];
  const { onReviewed } = show({ [APPROVE]: failure(422, 'FIELD_VALIDATION', { issues }) });
  fireEvent.click(screen.getByRole('button', { name: 'Corregir' }));
  fireEvent.change(screen.getByLabelText('Texto corregido'), { target: { value: '   ' } });

  fireEvent.click(screen.getByRole('button', { name: 'Enviar corregido' }));

  expect(await screen.findByText('El mensaje no puede estar vacío')).toBeInTheDocument();
  expect(screen.getByLabelText('Texto corregido')).toHaveAttribute('aria-invalid', 'true');
  expect(onReviewed).not.toHaveBeenCalled();
});

it('CA Approve twice — un 409 DRAFT_ALREADY_REVIEWED dice «Otra persona ya revisó este borrador» y lo quita de la vista', async () => {
  const { onReviewed } = show({ [APPROVE]: failure(409, 'DRAFT_ALREADY_REVIEWED') });

  fireEvent.click(screen.getByRole('button', { name: 'Aprobar y enviar' }));

  await waitFor(() => expect(onReviewed).toHaveBeenCalledWith('Otra persona ya revisó este borrador'));
});

it('CB Window closed — un 409 de la ventana de 24 horas lo dice y el borrador sigue pendiente', async () => {
  const { onReviewed } = show({ [APPROVE]: failure(409, 'CHAT_WINDOW_CLOSED') });

  fireEvent.click(screen.getByRole('button', { name: 'Aprobar y enviar' }));

  const text = 'Pasaron más de 24 horas desde su último mensaje: escríbele desde la app de WhatsApp';
  expect(await screen.findByText(text)).toBeInTheDocument();
  expect(onReviewed).not.toHaveBeenCalled();
});

async function rejectWith(option: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Rechazar' }));
  const dialog = await screen.findByRole('dialog', { name: 'Rechazar el borrador' });
  fireEvent.click(within(dialog).getByRole('radio', { name: option }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Rechazar borrador' }));
  return dialog;
}

it('CA Reject for wrong data — el motivo va en la llamada y la clienta no recibe nada', async () => {
  const { calls, onReviewed } = show({ [REJECT]: { body: { ...DRAFT, status: 'DISCARDED' } } });

  await rejectWith('Dato equivocado');

  await waitFor(() => expect(onReviewed).toHaveBeenCalledWith('Borrador rechazado: la clienta no recibió nada'));
  expect(body(calls, 'conversations/c1/drafts/d1/reject')).toEqual({ reason: 'WRONG_DATA' });
});

it('CA Other without a note — el 422 de `note` va bajo la nota, el diálogo sigue abierto y no se avisa', async () => {
  const issues = [{ field: 'note', message: 'Escribe una nota cuando el motivo es «Otro»' }];
  const { onReviewed } = show({ [REJECT]: failure(422, 'FIELD_VALIDATION', { issues }) });

  const dialog = await rejectWith('Otro');

  expect(await within(dialog).findByText('Escribe una nota cuando el motivo es «Otro»')).toBeInTheDocument();
  expect(within(dialog).getByLabelText(/Nota/)).toHaveAttribute('aria-invalid', 'true');
  expect(onReviewed).not.toHaveBeenCalled();
});

it('rechazar con «Otro» y una nota manda las dos', async () => {
  const { calls } = show({ [REJECT]: { body: { ...DRAFT, status: 'DISCARDED' } } });
  fireEvent.click(screen.getByRole('button', { name: 'Rechazar' }));
  const dialog = await screen.findByRole('dialog', { name: 'Rechazar el borrador' });
  fireEvent.click(within(dialog).getByRole('radio', { name: 'Otro' }));
  fireEvent.change(within(dialog).getByLabelText(/Nota/), { target: { value: 'Ya la atendimos por teléfono' } });

  fireEvent.click(within(dialog).getByRole('button', { name: 'Rechazar borrador' }));

  await waitFor(() =>
    expect(body(calls, 'conversations/c1/drafts/d1/reject')).toEqual({
      reason: 'OTHER',
      note: 'Ya la atendimos por teléfono',
    })
  );
});

it('el motivo falta — el 422 de `reason` se ve bajo los motivos', async () => {
  const issues = [{ field: 'reason', message: 'Elige un motivo' }];
  show({ [REJECT]: failure(422, 'FIELD_VALIDATION', { issues }) });
  fireEvent.click(screen.getByRole('button', { name: 'Rechazar' }));
  const dialog = await screen.findByRole('dialog', { name: 'Rechazar el borrador' });

  fireEvent.click(within(dialog).getByRole('button', { name: 'Rechazar borrador' }));

  expect(await within(dialog).findByText('Elige un motivo')).toBeInTheDocument();
});
