import { expect, it } from 'vitest';
import {
  aboveOf,
  applyReading,
  changedColumns,
  dropItem,
  nextCardAfter,
  patchItem,
  putBack,
  resortBoard,
} from './board-state';
import { board, ID_A, ID_B, item } from './dispatch-fixtures';

const A = item({ id: ID_A, code: 'A-0012' });
const B = item({ id: ID_B, code: 'A-0013' });
const codes = (state: { items: { code: string }[] }) => state.items.map((one) => one.code);

it('DB Cards keep their place while the board refreshes — una lectura de fondo no reordena y suma al final', () => {
  const first = applyReading(null, board([A, B]), 1, 'urgency');

  const next = applyReading(first, board([B, item({ id: 'c', code: 'A-0014' }), A]), 2, 'keep');

  expect(codes(next)).toEqual(['A-0012', 'A-0013', 'A-0014']);
  expect(codes(resortBoard(next))).toEqual(['A-0013', 'A-0014', 'A-0012']);
});

it('DB Cards keep their place while the board refreshes — con orden por urgencia toma el del servidor', () => {
  const first = applyReading(null, board([A, B]), 1, 'urgency');

  expect(codes(applyReading(first, board([B, A]), 2, 'urgency'))).toEqual(['A-0013', 'A-0012']);
});

it('DB Prepare with one tap — la tarjeta entra al final de su columna y «Deshacer» la devuelve a su lugar', () => {
  const state = applyReading(null, board([A, B]), 1, 'urgency');
  const above = aboveOf(state.items, B);

  const moved = patchItem(state, ID_B, { deliveryStatus: 'PREPARED' }, 'end');
  const undone = patchItem(moved, ID_B, { deliveryStatus: 'PENDING' }, { above });

  expect(above).toBe(ID_A);
  expect(codes(undone)).toEqual(['A-0012', 'A-0013']);
  expect(undone.items[1]?.deliveryStatus).toBe('PENDING');
});

it('DB Pickup skips the road — al entregar la tarjeta sale y «Entregados hoy» sube; al deshacer, baja', () => {
  const state = applyReading(null, board([A, B], { deliveredToday: 4 }), 1, 'urgency');

  const out = dropItem(state, ID_A, true);
  const back = putBack(out, A, null);

  expect([codes(out), out.deliveredToday]).toEqual([['A-0013'], 5]);
  expect([codes(back), back.deliveredToday]).toEqual([['A-0012', 'A-0013'], 4]);
});

it('DB The step of a card changes in place — cambia el paso que ofrece una tarjeta y esa columna se marca', () => {
  const before = [item({ deliveryMode: 'DELIVERY', deliveryStatus: 'PREPARED' })];
  const after = [item({ deliveryMode: 'PICKUP', deliveryStatus: 'PREPARED' })];

  expect(changedColumns(before, after)).toEqual(['listos']);
  expect(changedColumns(before, before)).toEqual([]);
  expect(changedColumns([A], [A, B])).toEqual(['preparar']);
});

it('DB Keyboard on a computer — la tarjeta siguiente de su columna, o ninguna si es la última', () => {
  const cards = [A, B];

  expect(nextCardAfter(cards, ID_A)?.code).toBe('A-0013');
  expect(nextCardAfter(cards, ID_B)).toBeNull();
});
