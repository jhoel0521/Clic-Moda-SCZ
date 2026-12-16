import {
  type CaseBoardFactory,
  type CaseBoardHarness,
  columnsOf,
  DAY_MS,
  idsOf,
  ago,
  phoneN,
} from './case-board-contract-support.js';

// Una clienta por columna, sembradas en el orden de las columnas.
async function oneOfEach(h: CaseBoardHarness) {
  const agent = await h.seedChat({ phone: phoneN(1) });
  const waiting = await h.seedChat({
    phone: phoneN(2),
    state: 'WAITING_PERSON',
    handoffReason: 'ATTACHMENT',
  });
  const person = await h.seedChat({ phone: phoneN(3), state: 'PERSON' });
  const held = await h.seedChat({ phone: phoneN(4) });
  await h.seedHeldOrder(phoneN(4));
  const closed = await h.seedChat({ phone: phoneN(5), state: 'CLOSED' });
  return { agent, waiting, person, held, closed };
}

function columnCases(make: CaseBoardFactory): void {
  it('las cinco columnas con sus números y sus tarjetas en el orden de las columnas', async () => {
    const h = await make();
    const ids = await oneOfEach(h);

    const board = await h.reader.board(h.clock.now());

    expect(board.counts).toEqual({ AGENT: 1, WAITING_PERSON: 1, PERSON: 1, HELD: 1, CLOSED: 1 });
    expect(columnsOf(board)).toEqual(['AGENT', 'WAITING_PERSON', 'PERSON', 'HELD', 'CLOSED']);
    expect(idsOf(board)).toEqual([ids.agent, ids.waiting, ids.person, ids.held, ids.closed]);
  });

  // CB «Waiting beats held»
  it('un chat que espera a una persona con un pedido apartado está en WAITING_PERSON', async () => {
    const h = await make();
    const id = await h.seedChat({
      phone: phoneN(1),
      state: 'WAITING_PERSON',
      handoffReason: 'ATTACHMENT',
    });
    await h.seedHeldOrder(phoneN(1));

    const [row] = (await h.reader.board(h.clock.now())).rows;

    expect(row).toMatchObject({ column: 'WAITING_PERSON' });
    expect(row?.conversation.id).toBe(id);
    expect(row?.heldOrder).not.toBeNull();
  });
}

function heldCases(make: CaseBoardFactory): void {
  // CB «Agent chat with a held order»
  it('un chat del agente con un pedido apartado trae su código, total y vencimiento', async () => {
    const h = await make();
    await h.seedChat({ phone: phoneN(1) });
    const order = await h.seedHeldOrder(phoneN(1));

    const [row] = (await h.reader.board(h.clock.now())).rows;

    expect(row?.column).toBe('HELD');
    expect(row?.heldOrder).toEqual(order);
    expect(row?.retainedSale).toBeNull();
  });
}

function draftAndSaleCases(make: CaseBoardFactory): void {
  it('un borrador pendiente pone el chat en WAITING_PERSON y da su id', async () => {
    const h = await make();
    const id = await h.seedChat({ phone: phoneN(1) });
    const draftId = await h.addDraft(id, 'Sí, tenemos');

    const [row] = (await h.reader.board(h.clock.now())).rows;

    expect(row).toMatchObject({ column: 'WAITING_PERSON', draftId });
  });

  it('un chat sin borrador trae draftId nulo', async () => {
    const h = await make();
    await h.seedChat({ phone: phoneN(1) });

    expect((await h.reader.board(h.clock.now())).rows[0]?.draftId).toBeNull();
  });
}

function saleCases(make: CaseBoardFactory): void {
  // CB «Retained sale»
  it('una venta retenida del teléfono pone el chat en WAITING_PERSON y no cuenta como apartado', async () => {
    const h = await make();
    await h.seedChat({ phone: phoneN(1) });
    const sale = await h.seedRetainedSale(phoneN(1));

    const [row] = (await h.reader.board(h.clock.now())).rows;

    expect(row?.column).toBe('WAITING_PERSON');
    expect(row?.retainedSale).toEqual({ id: sale.id, number: sale.number });
    expect(row?.heldOrder).toBeNull();
  });

  it('el pedido de otro teléfono no cambia la tarjeta', async () => {
    const h = await make();
    await h.seedChat({ phone: phoneN(1) });
    await h.seedHeldOrder(phoneN(2));

    expect((await h.reader.board(h.clock.now())).rows[0]?.column).toBe('AGENT');
  });
}

function closedAndOwnerCases(make: CaseBoardFactory): void {
  it('un chat cerrado hace 8 días no aparece ni cuenta; uno de hace 6 sí', async () => {
    const h = await make();
    await h.seedChat({ phone: phoneN(1), state: 'CLOSED', since: ago(h, 8 * DAY_MS) });
    const recent = await h.seedChat({
      phone: phoneN(2),
      state: 'CLOSED',
      since: ago(h, 6 * DAY_MS),
    });

    const board = await h.reader.board(h.clock.now());

    expect(board.counts.CLOSED).toBe(1);
    expect(idsOf(board)).toEqual([recent]);
  });
}

function ownerCases(make: CaseBoardFactory): void {
  it('el nombre de quien tomó el caso', async () => {
    const h = await make();
    const id = await h.seedChat({ phone: phoneN(1), state: 'WAITING_PERSON' });
    const staff = await h.seedStaff('Ana');
    await h.take(id, staff);

    const [row] = (await h.reader.board(h.clock.now())).rows;

    expect(row?.conversation.takenBy).toBe(staff);
    expect(row?.takenByName).toBe('Ana');
  });

  it('sin dueño, el nombre es nulo', async () => {
    const h = await make();
    await h.seedChat({ phone: phoneN(1) });

    expect((await h.reader.board(h.clock.now())).rows[0]?.takenByName).toBeNull();
  });
}

function lastMessageCases(make: CaseBoardFactory): void {
  it('el último mensaje del chat, con o sin adjunto', async () => {
    const h = await make();
    const id = await h.seedChat({ phone: phoneN(1) });
    await h.addMessage(id, 'Hola');
    await h.addMessage(id, null, true);

    const [row] = (await h.reader.board(h.clock.now())).rows;

    expect(row?.last).toMatchObject({ author: 'CUSTOMER', body: null, hasAttachment: true });
  });

  it('un chat sin mensajes trae last nulo', async () => {
    const h = await make();
    await h.seedChat({ phone: phoneN(1) });

    expect((await h.reader.board(h.clock.now())).rows[0]?.last).toBeNull();
  });
}

function filterAndLimitCases(make: CaseBoardFactory): void {
  it('con column trae solo esa columna, pero los totales son los de las cinco', async () => {
    const h = await make();
    const ids = await oneOfEach(h);

    const board = await h.reader.board(h.clock.now(), 'PERSON');

    expect(idsOf(board)).toEqual([ids.person]);
    expect(board.counts).toEqual({ AGENT: 1, WAITING_PERSON: 1, PERSON: 1, HELD: 1, CLOSED: 1 });
  });

  it('una columna vacía trae sus totales y ninguna tarjeta', async () => {
    const h = await make();
    await h.seedChat({ phone: phoneN(1) });

    const board = await h.reader.board(h.clock.now(), 'HELD');

    expect(board.rows).toEqual([]);
    expect(board.counts).toEqual({ AGENT: 1, WAITING_PERSON: 0, PERSON: 0, HELD: 0, CLOSED: 0 });
  });

  it('hasta 50 tarjetas por columna y el total real', async () => {
    const h = await make();
    for (let n = 1; n <= 51; n++) await h.seedChat({ phone: phoneN(n) });

    const board = await h.reader.board(h.clock.now());

    expect(board.rows).toHaveLength(50);
    expect(board.counts.AGENT).toBe(51);
  });
}

function orderCases(make: CaseBoardFactory): void {
  it('WAITING_PERSON: la que más espera primero', async () => {
    const h = await make();
    const recent = await h.seedChat({
      phone: phoneN(1),
      state: 'WAITING_PERSON',
      since: ago(h, 60_000),
    });
    const old = await h.seedChat({
      phone: phoneN(2),
      state: 'WAITING_PERSON',
      since: ago(h, 600_000),
    });

    expect(idsOf(await h.reader.board(h.clock.now()))).toEqual([old, recent]);
  });

  it('las demás columnas: la de actividad más reciente primero', async () => {
    const h = await make();
    const old = await h.seedChat({ phone: phoneN(1), state: 'PERSON', since: ago(h, 600_000) });
    const recent = await h.seedChat({ phone: phoneN(2), state: 'PERSON', since: ago(h, 60_000) });

    expect(idsOf(await h.reader.board(h.clock.now()))).toEqual([recent, old]);
  });
}

function singleAndAlertCases(make: CaseBoardFactory): void {
  it('find da una sola tarjeta, también de un chat cerrado hace mucho', async () => {
    const h = await make();
    const id = await h.seedChat({ phone: phoneN(1), state: 'CLOSED', since: ago(h, 30 * DAY_MS) });

    const row = await h.reader.find(id);

    expect(row).toMatchObject({ column: 'CLOSED' });
    expect(row?.conversation.id).toBe(id);
  });
}

function waitingSince(h: CaseBoardHarness, n: number, ms: number): Promise<string> {
  return h.seedChat({ phone: phoneN(n), state: 'WAITING_PERSON', since: ago(h, ms) });
}

function alertCases(make: CaseBoardFactory): void {
  it('find de un chat que no existe da nulo', async () => {
    const h = await make();

    expect(await h.reader.find('00000000-0000-4000-8000-000000000000')).toBeNull();
  });

  it('los avisos traen solo los WAITING_PERSON sin dueño, el más viejo primero', async () => {
    const h = await make();
    const recent = await waitingSince(h, 1, 60_000);
    const old = await waitingSince(h, 2, 600_000);
    const taken = await h.seedChat({ phone: phoneN(3), state: 'WAITING_PERSON' });
    await h.take(taken, await h.seedStaff('Ana'));
    await h.seedChat({ phone: phoneN(4) });
    await h.seedChat({ phone: phoneN(5), state: 'PERSON' });

    const alerts = await h.reader.unclaimed();

    expect(alerts.map((a) => a.conversationId)).toEqual([old, recent]);
    expect(alerts[0]?.waitingSince).toEqual(ago(h, 600_000));
  });
}

function boardGroups(make: CaseBoardFactory): void {
  describe('columnas', () => {
    columnCases(make);
    heldCases(make);
  });
  describe('borradores y ventas retenidas', () => {
    draftAndSaleCases(make);
    saleCases(make);
  });
  describe('cerrados y dueño', () => {
    closedAndOwnerCases(make);
    ownerCases(make);
  });
}

function readGroups(make: CaseBoardFactory): void {
  describe('último mensaje', () => {
    lastMessageCases(make);
  });
  describe('filtro y tope', () => {
    filterAndLimitCases(make);
  });
  describe('orden', () => {
    orderCases(make);
  });
  describe('una tarjeta y avisos', () => {
    singleAndAlertCases(make);
    alertCases(make);
  });
}

// Contrato del puerto CaseBoardReader: lo cumplen el fake y Postgres.
export function caseBoardReaderContract(label: string, make: CaseBoardFactory): void {
  describe(`CaseBoardReader (${label})`, () => {
    boardGroups(make);
    readGroups(make);
  });
}
