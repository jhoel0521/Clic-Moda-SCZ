import { expect, it } from 'vitest';
import {
  alertText,
  attentionCount,
  attentionText,
  boardViewSearch,
  cardAbove,
  cardReason,
  cardsOf,
  cardTag,
  columnCounts,
  COLUMNS,
  elapsedText,
  emptyColumn,
  foldText,
  keepPlace,
  matchElsewhere,
  matchesSearch,
  modeCounts,
  moveToEnd,
  offlineText,
  ordersSearchHref,
  parseBoardView,
  placeBack,
  sentAgoText,
  sentGroupMessage,
  serverTime,
  startColumn,
  terminalBatch,
  terminalButtonText,
  undoGroupMessage,
  visibleItems,
  type DispatchItem,
} from './dispatch';

const item = (over: Partial<DispatchItem> = {}): DispatchItem => ({
  id: 'o1',
  code: 'A-0012',
  deliveryMode: 'PICKUP',
  deliveryStatus: 'PENDING',
  paidAt: '2026-12-17T12:00:00Z',
  preparedAt: null,
  sentAt: null,
  pickupAt: null,
  note: null,
  problem: null,
  missing: null,
  alert: null,
  contact: { name: 'Ana', phone: '+59171234567', recipientName: null, city: null },
  lines: [
    { productName: 'Sandalia Mía', size: '37', color: 'beige', sku: 'SAN-37', units: 1, photo: null, location: 'B-3' },
  ],
  ...over,
});

const many = (): DispatchItem[] => [
  item({ id: 'a', code: 'A-0001' }),
  item({ id: 'b', code: 'A-0002', deliveryMode: 'DELIVERY', deliveryStatus: 'PREPARED' }),
  item({ id: 'c', code: 'A-0003', deliveryMode: 'TERMINAL', deliveryStatus: 'PREPARED', alert: 'PROBLEM' }),
  item({ id: 'd', code: 'A-0004', deliveryMode: 'DELIVERY', deliveryStatus: 'SENT', alert: 'NOT_CONFIRMED' }),
];

const NOBODY = { modes: [], q: '', attention: false } as const;
const NOW = new Date('2026-12-17T14:00:00Z').getTime();

it('DB The board has three columns and one tap per step — las columnas y sus pestañas', () => {
  expect(COLUMNS.map((column) => [column.key, column.title, column.tab])).toEqual([
    ['preparar', 'Por preparar', 'Preparar'],
    ['listos', 'Listos', 'Listos'],
    ['camino', 'En camino', 'En camino'],
  ]);
});

it('los números cuentan todos los pedidos de cada columna, también los de terminal', () => {
  expect(columnCounts(many())).toEqual({ preparar: 1, listos: 2, camino: 1 });
});

it('DB Terminal orders leave together — «Listos» no muestra tarjetas de terminal', () => {
  expect(cardsOf(many(), 'listos').map((card) => card.id)).toEqual(['b']);
  expect(cardsOf(many(), 'camino').map((card) => card.id)).toEqual(['d']);
});

it('DB On a phone one column fills the screen — abre en la de la dirección o en la primera con pedidos', () => {
  expect(startColumn('camino', { preparar: 5, listos: 0, camino: 0 })).toBe('camino');
  expect(startColumn(null, { preparar: 0, listos: 2, camino: 1 })).toBe('listos');
  expect(startColumn(null, { preparar: 0, listos: 0, camino: 0 })).toBe('preparar');
});

it('DB The board filters and searches on the spot — «Yango» y «Terminal» a la vez, con sus cantidades', () => {
  const modes = ['yango', 'terminal'] as const;

  expect(visibleItems(many(), { ...NOBODY, modes }).map((card) => card.id)).toEqual(['b', 'c', 'd']);
  expect(modeCounts(many(), NOBODY)).toEqual({ recojo: 1, yango: 2, terminal: 1 });
});

it('DB The board filters and searches on the spot — la búsqueda ignora mayúsculas y tildes', () => {
  expect(foldText('  Sandalia MÍA ')).toBe('sandalia mia');
  expect(matchesSearch(item(), 'sandalia mia')).toBe(true);
  expect(matchesSearch(item(), 'SANDALIA MÍA')).toBe(true);
  expect(matchesSearch(item(), 'bota')).toBe(false);
});

it('busca por código, nombre, teléfono, producto, SKU y ciudad, y pide todas las palabras', () => {
  const terminal = item({ contact: { name: 'Ana', phone: '+59171234567', recipientName: 'Luis', city: 'Cochabamba' } });

  for (const query of ['a-0012', 'ana', 'LUIS', '71234567', 'sandalia', 'san-37', 'cochabamba', 'ana sandalia']) {
    expect(matchesSearch(terminal, query), query).toBe(true);
  }
  expect(matchesSearch(terminal, 'ana bota')).toBe(false);
  expect(matchesSearch(terminal, '   ')).toBe(true);
});

it('la búsqueda no mira el color, la talla ni la nota', () => {
  expect(matchesSearch(item({ note: 'llamar antes' }), 'llamar')).toBe(false);
  expect(matchesSearch(item(), 'beige')).toBe(false);
});

it('modeCounts sigue la búsqueda, pero no el filtro de modalidad', () => {
  expect(modeCounts(many(), { q: 'A-0002', attention: false })).toEqual({ recojo: 0, yango: 1, terminal: 0 });
});

it('la vista se guarda en la dirección y se lee de ella', () => {
  const view = { column: 'listos' as const, modes: ['terminal' as const, 'recojo' as const], q: ' sandalia ' };

  expect(boardViewSearch(view)).toBe('columna=listos&filtro=recojo%2Cterminal&q=sandalia');
  expect(parseBoardView('?columna=listos&filtro=recojo,terminal&q=sandalia')).toEqual({
    column: 'listos',
    modes: ['recojo', 'terminal'],
    q: 'sandalia',
  });
});

it('una dirección con valores que no existen se lee vacía', () => {
  expect(parseBoardView('?columna=otra&filtro=moto,yango,yango&q=' + 'x'.repeat(80))).toEqual({
    column: null,
    modes: ['yango'],
    q: 'x'.repeat(60),
  });
  expect(boardViewSearch({ column: null, modes: [], q: '' })).toBe('');
});

it('DB What needs attention is one tap away — la franja cuenta los pedidos con aviso y dice «1 necesita atención»', () => {
  expect(attentionCount(many(), { modes: [], q: '' })).toBe(2);
  expect(attentionCount(many(), { modes: ['terminal'], q: '' })).toBe(1);
  expect(attentionText(1)).toBe('1 necesita atención');
  expect(attentionText(2)).toBe('2 necesitan atención');
});

it('DB What needs attention is one tap away — tocarla deja solo los pedidos con aviso', () => {
  expect(visibleItems(many(), { ...NOBODY, attention: true }).map((card) => card.id)).toEqual(['c', 'd']);
});

it('DB What needs attention is one tap away — el motivo de cada aviso en palabras', () => {
  const problem = { kind: 'PAIR_MISSING' as const, note: null, at: '2026-12-17T13:00:00Z' };

  expect(alertText(item({ alert: 'PROBLEM', problem }))).toBe('El par no aparece');
  expect(alertText(item({ alert: 'PROBLEM', problem: { ...problem, note: 'Sin caja' } }))).toBe(
    'El par no aparece. Sin caja'
  );
  expect(alertText(item({ alert: 'PICKUP_MISSED', deliveryStatus: 'PREPARED' }))).toBe('No vino a su cita');
  expect(alertText(item({ alert: 'PICKUP_MISSED', deliveryStatus: 'PENDING' }))).toBe('Pasó su cita y no está listo');
  expect(alertText(item({ alert: 'NOT_CONFIRMED', deliveryStatus: 'SENT' }))).toBe('¿Ya llegó? Pregúntale por el chat');
  expect(alertText(item())).toBeNull();
});

it('DB The board has three columns and one tap per step — sin dirección dice «Falta la dirección»; el aviso gana', () => {
  const missing = item({ deliveryMode: 'DELIVERY', missing: 'ADDRESS' });

  expect(cardReason(missing)).toBe('Falta la dirección');
  expect(cardReason({ ...missing, alert: 'PICKUP_MISSED' })).toBe('Pasó su cita y no está listo');
  expect(cardReason(item())).toBeNull();
});

it('el rótulo de la esquina: la cita del recojo, «Yango» o «Terminal»', () => {
  expect(cardTag(item({ pickupAt: '2026-12-17T19:00:00Z' }), NOW)).toBe('Hoy 15:00');
  expect(cardTag(item(), NOW)).toBe('Sin cita');
  expect(cardTag(item({ deliveryMode: 'DELIVERY' }), NOW)).toBe('Yango');
  expect(cardTag(item({ deliveryMode: 'TERMINAL' }), NOW)).toBe('Terminal');
});

it('«hace un momento», minutos, horas y días', () => {
  const at = '2026-12-17T10:00:00Z';
  const after = (minutes: number) => new Date(at).getTime() + minutes * 60_000;

  expect(elapsedText(at, after(0))).toBe('hace un momento');
  expect(elapsedText(at, after(12))).toBe('hace 12 min');
  expect(elapsedText(at, after(180))).toBe('hace 3 h');
  expect(elapsedText(at, after(2 * 1440))).toBe('hace 2 d');
  expect(elapsedText(at, after(-5))).toBe('hace un momento');
});

it('DB Phone with the wrong clock — «Salió hace 3 h» sale de la hora del servidor, no de la del teléfono', () => {
  const reading = { serverNow: '2026-12-17T13:00:00Z', readAt: 1_000_000 };
  const phoneClockTenMinutesAhead = reading.readAt + 600_000;
  const now = serverTime(reading, phoneClockTenMinutesAhead);

  expect(new Date(now).toISOString()).toBe('2026-12-17T13:10:00.000Z');
  expect(sentAgoText(item({ sentAt: '2026-12-17T10:00:00Z' }), now)).toBe('Salió hace 3 h');
  expect(sentAgoText(item(), now)).toBeNull();
});

it('DB Without a connection nothing is lost — «Sin conexión. Datos de las 09:00» con la hora de La Paz', () => {
  expect(offlineText('2026-12-17T13:00:00Z')).toBe('Sin conexión. Datos de las 09:00');
});

const group = (): DispatchItem[] => [
  item({ id: 't1', deliveryMode: 'TERMINAL', deliveryStatus: 'PREPARED' }),
  item({ id: 't2', deliveryMode: 'TERMINAL', deliveryStatus: 'PREPARED' }),
  item({
    id: 't3',
    deliveryMode: 'TERMINAL',
    deliveryStatus: 'PREPARED',
    problem: { kind: 'OTHER', note: 'x', at: '2026-12-17T13:00:00Z' },
  }),
  item({ id: 'y1', deliveryMode: 'DELIVERY', deliveryStatus: 'PREPARED' }),
];

it('DB One has a problem — el pedido con problema no cuenta y los demás de terminal sí', () => {
  expect(terminalBatch(group(), new Set()).map((card) => card.id)).toEqual(['t1', 't2']);
});

it('DB One stays — las casillas guardan los desmarcados: uno nuevo entra marcado', () => {
  expect(terminalBatch(group(), new Set(['t1'])).map((card) => card.id)).toEqual(['t2']);
  expect(
    terminalBatch(
      [...group(), item({ id: 't4', deliveryMode: 'TERMINAL', deliveryStatus: 'PREPARED' })],
      new Set(['t1'])
    ).map((card) => card.id)
  ).toEqual(['t2', 't4']);
});

it('DB None marked — «Llevar los 2», «Llevar 1» y «Llevar» sin ninguno', () => {
  expect(terminalButtonText(3)).toBe('Llevar los 3');
  expect(terminalButtonText(1)).toBe('Llevar 1');
  expect(terminalButtonText(0)).toBe('Llevar');
});

it('DB One fails — los mensajes del lote al salir y al deshacer', () => {
  expect(sentGroupMessage(2, 2)).toBe('2 pedidos salieron');
  expect(sentGroupMessage(2, 3)).toBe('2 de 3 pedidos salieron');
  expect(sentGroupMessage(1, 1)).toBe('1 pedido salió');
  expect(undoGroupMessage(3, 3, [])).toBe('3 pedidos volvieron a Listos');
  expect(undoGroupMessage(2, 3, ['A-0004'])).toBe('2 de 3 volvieron a Listos. A-0004 no volvió');
  expect(undoGroupMessage(1, 1, [])).toBe('1 pedido volvió a Listos');
  expect(undoGroupMessage(1, 3, ['A-0002', 'A-0004'])).toBe('1 de 3 volvieron a Listos. A-0002, A-0004 no volvieron');
  expect(undoGroupMessage(2, 3, [])).toBe('2 de 3 volvieron a Listos');
});

const ids = (list: { id: string }[]) => list.map((card) => card.id);
const card = (id: string, text = '') => ({ id, text });

it('DB Cards keep their place while the board refreshes — cada una se actualiza donde estaba, las nuevas van al final', () => {
  const before = [card('a'), card('b'), card('c')];
  const fresh = [card('d'), card('c', 'nuevo'), card('a')];

  const merged = keepPlace(before, fresh);

  expect(ids(merged)).toEqual(['a', 'c', 'd']);
  expect(merged[1]?.text).toBe('nuevo');
});

it('tras un paso la tarjeta entra al final de su columna', () => {
  expect(ids(moveToEnd([card('a'), card('b'), card('c')], card('a')))).toEqual(['b', 'c', 'a']);
  expect(ids(moveToEnd([card('b')], card('a')))).toEqual(['b', 'a']);
});

it('DB A step marked by mistake is undone — «Deshacer» la devuelve debajo de la que tenía encima', () => {
  const list = [card('a'), card('b'), card('c')];

  expect(cardAbove(list, 'b')).toBe('a');
  expect(cardAbove(list, 'a')).toBeNull();
  expect(ids(placeBack([card('a'), card('c')], card('b'), 'a'))).toEqual(['a', 'b', 'c']);
});

it('DB A step marked by mistake is undone — primera si no tenía ninguna encima, al final si esa tarjeta ya no está', () => {
  expect(ids(placeBack([card('x'), card('y')], card('b'), null))).toEqual(['b', 'x', 'y']);
  expect(ids(placeBack([card('x'), card('y')], card('b'), 'gone'))).toEqual(['x', 'y', 'b']);
});

it('DB Column finished — «Todo preparado» ofrece «Ver listos» si los hay', () => {
  expect(emptyColumn('preparar', { preparar: 0, listos: 4, camino: 0 }, 4)).toEqual({
    kind: 'column',
    title: 'Todo preparado',
    go: { column: 'listos', label: 'Ver listos' },
  });
  expect(emptyColumn('preparar', { preparar: 0, listos: 0, camino: 2 }, 2).go).toBeNull();
});

it('DB Empty columns — «Nada listo por ahora», «Nada en camino» y, sin ningún pedido, «No hay pedidos por entregar»', () => {
  const some = { preparar: 1, listos: 0, camino: 0 };
  const none = { preparar: 0, listos: 0, camino: 0 };

  expect(emptyColumn('listos', some, 1).title).toBe('Nada listo por ahora');
  expect(emptyColumn('camino', some, 1).title).toBe('Nada en camino');
  expect(emptyColumn('listos', none, 0)).toEqual({ kind: 'none', title: 'No hay pedidos por entregar', go: null });
});

it('DB Nothing matches — con pedidos abiertos que el filtro esconde no dice «No hay pedidos por entregar»', () => {
  const none = { preparar: 0, listos: 0, camino: 0 };

  expect(emptyColumn('listos', none, 7)).toEqual({
    kind: 'no-results',
    title: 'Ningún pedido por entregar coincide',
    go: null,
  });
});

it('DB Match in another column — dice en cuál está y ofrece ir a ella', () => {
  expect(matchElsewhere('listos', { preparar: 0, listos: 0, camino: 2 })).toEqual({
    column: 'camino',
    text: 'Hay resultados en En camino',
    label: 'Ir a En camino',
  });
  expect(matchElsewhere('listos', { preparar: 0, listos: 0, camino: 0 })).toBeNull();
});

it('DB Nothing matches — «Buscar en todos los pedidos» abre «Pedidos» con la búsqueda', () => {
  expect(ordersSearchHref(' sandalia mia ')).toBe('/pedidos?q=sandalia+mia');
});
