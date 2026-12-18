import { expect, it } from 'vitest';
import { closedOrder, DONE_AT, doneRefund, order, refund, VOIDED_AT, voidRefund } from './order-fixtures';
import { conflictText, isOrderId, openCheck, reopenAt, withCut, type RefundAction } from './useOrderActions';

const hang = (signal: AbortSignal) =>
  new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(new DOMException('', 'AbortError'))));

it('Corte a los 10 s: una petición que no responde se corta con AbortError', async () => {
  await expect(withCut(hang, 5)).rejects.toMatchObject({ name: 'AbortError' });
});

it('Corte a los 10 s: una petición que responde a tiempo devuelve su valor', async () => {
  await expect(withCut(async () => 'listo', 50)).resolves.toBe('listo');
});

it('Id del pedido: solo un uuid es un id; lo demás no llama a la API', () => {
  expect(isOrderId('0c1b7b0e-5a53-4b7b-9a53-0d2b2b1f0a12')).toBe(true);
  expect(isOrderId('o12')).toBe(false);
  expect(isOrderId('')).toBe(false);
});

// ---------------------------------------------------------------------------------------------------------
// Los 409 de una devolución (D7): un caso por cada fila, con su acción, su código y el estado releído.

const REFUND = 'ORDER_REFUND_CONFLICT';
const TRANSITION = 'ORDER_TRANSITION_CONFLICT';
const reread = (status?: 'DUE' | 'DONE' | 'VOID') => closedOrder({ refunds: status ? [refund({ status })] : [] });
const refundText = (action: RefundAction, code: string, status?: 'DUE' | 'DONE' | 'VOID') =>
  conflictText('refund', reread(status), code, { action, no: 1 });

it('Already registered: registrar, ORDER_REFUND_CONFLICT y quedó DONE', () => {
  expect(refundText('done', REFUND, 'DONE')).toBe(
    'Esta devolución ya estaba registrada. Si tú también devolviste el dinero, ella lo recibió dos veces: avisa al Gerente.'
  );
});

it('Corrected meanwhile: registrar, ORDER_REFUND_CONFLICT y quedó DUE', () => {
  expect(refundText('done', REFUND, 'DUE')).toBe(
    'Tu registro se guardó y alguien lo corrigió después. Mira cómo quedó antes de hacerlo otra vez.'
  );
});

it('Removal retried after a correction: quitar, ORDER_REFUND_CONFLICT y quedó DUE', () => {
  expect(refundText('void', REFUND, 'DUE')).toBe(
    'Ya la habías quitado y alguien la corrigió después. Mira cómo quedó antes de hacerlo otra vez.'
  );
});

it('Already removed: registrar, ORDER_REFUND_CONFLICT y quedó VOID', () => {
  expect(refundText('done', REFUND, 'VOID')).toBe('Esta devolución ya se quitó: no hay nada que registrar.');
});

it('Already given back: quitar, ORDER_REFUND_CONFLICT y quedó DONE', () => {
  expect(refundText('void', REFUND, 'DONE')).toBe('Ya está registrada como devuelta: primero toca «Corregir».');
});

it('The order left without it: quitar la devolución de un par, ORDER_TRANSITION_CONFLICT', () => {
  expect(refundText('void', TRANSITION, 'DUE')).toBe(
    'Ese pedido ya no puede recibir el par: hay que devolver su dinero.'
  );
});

it('Two people at once: anotar, ORDER_REFUND_CONFLICT', () => {
  expect(refundText('open', REFUND)).toBe(
    'Alguien anotó otra devolución en este pedido. Mira cómo quedó antes de anotar otra.'
  );
});

it('On the road: anotar, ORDER_TRANSITION_CONFLICT', () => {
  expect(refundText('open', TRANSITION)).toBe('El pedido ya salió o se cerró: ahora no se puede apartar un par.');
});

it('It had been removed meanwhile: anotar, 200 con la devolución VOID no se da por bueno', () => {
  expect(openCheck(1)(reread('VOID'))).toBe('Esa devolución ya se había quitado.');
  expect(openCheck(1)(reread('DUE'))).toBeNull();
});

it('Late correction: corregir, ORDER_REFUND_CONFLICT', () => {
  expect(refundText('reopen', REFUND, 'DONE')).toBe('Otra persona ya cambió esta devolución. Mira cómo quedó.');
});

it('Delivered with a returned pair: volver un paso, ORDER_REFUND_CONFLICT', () => {
  const delivered = order({ deliveryStatus: 'DELIVERED', deliveredAt: '2026-12-15T19:00:00Z' });
  expect(conflictText('step', delivered, REFUND)).toBe(
    'Tiene un par devuelto después de la entrega: no vuelve un paso.'
  );
  expect(conflictText('step', delivered, TRANSITION)).toBe('A-0012 ya está Entregado');
});

it('un 409 de devolución que la tabla no nombra dice que el pedido ya no admite la acción', () => {
  expect(refundText('done', TRANSITION, 'DUE')).toBe('Este pedido ya no admite esa acción');
});

it('«Deshacer» corrige con la hora del registro o de la quita; una de pares quitada no se deshace', () => {
  const done = closedOrder({ refunds: [doneRefund()] });
  const voided = closedOrder({ refunds: [voidRefund()] });
  expect(reopenAt(done, 1)).toBe(DONE_AT);
  expect(reopenAt(voided, 1)).toBe(VOIDED_AT);
  expect(reopenAt(closedOrder({ refunds: [voidRefund({ kind: 'PAIRS' })] }), 1)).toBeNull();
  expect(reopenAt(closedOrder(), 1)).toBeNull();
});
