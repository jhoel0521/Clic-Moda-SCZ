import { type CustomerSearchFactory, phoneOf } from './customer-search-contract-support.js';
import { parseCustomerQuery } from '../domain/customer-search.reader.port.js';

const find = (text: string) => parseCustomerQuery(text);
const DAY = 86_400_000;

function nameCases(make: CustomerSearchFactory): void {
  // AC «Search by name»
  it('busca por nombre sin importar mayúsculas ni tildes y trae pedidos, último pedido y chat', async () => {
    const h = await make();
    await h.seedCustomer({ phone: phoneOf(1), name: 'José Pérez' });
    await h.seedCustomer({ phone: phoneOf(2), name: 'Ana Rojas' });
    const first = new Date('2026-12-01T10:00:00Z');
    const last = new Date('2026-12-05T10:00:00Z');
    await h.seedOrder(phoneOf(1), first);
    await h.seedOrder(phoneOf(1), last);
    const chat = await h.seedChat(phoneOf(1));

    const page = await h.reader.search(find('JOSE'), 1);

    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      name: 'José Pérez',
      phone: phoneOf(1),
      ordersCount: 2,
      lastOrderAt: last,
      conversationId: chat,
    });
    expect(page.total).toBe(1);
  });
}

function partialCases(make: CustomerSearchFactory): void {
  it('busca un pedazo del nombre y la que no tiene nombre no sale', async () => {
    const h = await make();
    await h.seedCustomer({ phone: phoneOf(1), name: 'María López' });
    await h.seedCustomer({ phone: phoneOf(2), name: null });

    const page = await h.reader.search(find('pez'), 1);

    expect(page.items.map((i) => i.phone)).toEqual([phoneOf(1)]);
  });

  it('el % y el _ se buscan como texto', async () => {
    const h = await make();
    await h.seedCustomer({ phone: phoneOf(1), name: 'Ana' });
    await h.seedCustomer({ phone: phoneOf(2), name: '100% Rosa_' });

    const percent = await h.reader.search(find('100%'), 1);
    const underscore = await h.reader.search(find('n_'), 1);
    const wildcard = await h.reader.search(find('%'), 1);

    expect(percent.items.map((i) => i.phone)).toEqual([phoneOf(2)]);
    expect(underscore.items.map((i) => i.phone)).toEqual([]);
    expect(wildcard.items.map((i) => i.phone)).toEqual([phoneOf(2)]);
  });
}

function safetyCases(make: CustomerSearchFactory): void {
  it('una comilla o un punto y coma en el texto solo es texto', async () => {
    const h = await make();
    await h.seedCustomer({ phone: phoneOf(1), name: 'Ana' });

    const page = await h.reader.search(find(`x'; DROP TABLE customers; --`), 1);

    expect(page.items).toEqual([]);
    expect((await h.reader.search(null, 1)).total).toBe(1);
  });

  it('una clienta sin pedidos ni chat trae cero y nulos', async () => {
    const h = await make();
    await h.seedCustomer({ phone: phoneOf(1), name: 'Ana' });

    const [item] = (await h.reader.search(find('ana'), 1)).items;

    expect(item).toMatchObject({ ordersCount: 0, lastOrderAt: null, conversationId: null });
  });
}

function phoneCases(make: CustomerSearchFactory): void {
  // AC «Search by WhatsApp digits»
  it('busca por dígitos del WhatsApp, también con el prefijo y separadores', async () => {
    const h = await make();
    await h.seedCustomer({ phone: '+59171234567', name: 'Ana' });
    await h.seedCustomer({ phone: '+59172345678', name: 'Luz' });

    for (const text of ['71234567', '+591 712-345-67', '12345']) {
      const page = await h.reader.search(find(text), 1);
      expect(page.items.map((i) => i.phone)).toEqual(['+59171234567']);
    }
  });

  it('dígitos que no coinciden con ninguna no traen nada', async () => {
    const h = await make();
    await h.seedCustomer({ phone: phoneOf(1), name: 'Ana' });

    expect((await h.reader.search(find('99999999'), 1)).total).toBe(0);
  });
}

function pagingCases(make: CustomerSearchFactory): void {
  it('sin texto, la del pedido más reciente primero y las sin pedidos al final', async () => {
    const h = await make();
    await h.seedCustomer({ phone: phoneOf(1), name: 'Sin pedidos' });
    await h.seedCustomer({ phone: phoneOf(2), name: 'Vieja' });
    await h.seedCustomer({ phone: phoneOf(3), name: 'Nueva' });
    await h.seedOrder(phoneOf(2), new Date(Date.now() - 5 * DAY));
    await h.seedOrder(phoneOf(3), new Date(Date.now() - DAY));

    const page = await h.reader.search(null, 1);

    expect(page.items.map((i) => i.name)).toEqual(['Nueva', 'Vieja', 'Sin pedidos']);
  });
}

function secondPageCases(make: CustomerSearchFactory): void {
  it('la página 2 trae las que sobran de las 20 y el total completo', async () => {
    const h = await make();
    for (let n = 1; n <= 25; n++)
      await h.seedCustomer({ phone: phoneOf(n), name: `Clienta ${String(n)}` });

    const first = await h.reader.search(null, 1);
    const second = await h.reader.search(null, 2);

    expect([first.items.length, second.items.length]).toEqual([20, 5]);
    expect([first.total, second.total, second.page, second.pageSize]).toEqual([25, 25, 2, 20]);
    const phones = [...first.items, ...second.items].map((i) => i.phone);
    expect(new Set(phones).size).toBe(25);
  });

  it('una página sin resultados trae el total real', async () => {
    const h = await make();
    await h.seedCustomer({ phone: phoneOf(1), name: 'Ana' });

    const page = await h.reader.search(null, 3);

    expect(page.items).toEqual([]);
    expect(page.total).toBe(1);
  });
}

// Contrato del puerto CustomerSearchReader: lo cumplen el fake y Postgres.
export function customerSearchReaderContract(label: string, make: CustomerSearchFactory): void {
  describe(`CustomerSearchReader (${label})`, () => {
    describe('por nombre', () => {
      nameCases(make);
      partialCases(make);
      safetyCases(make);
    });
    describe('por WhatsApp', () => {
      phoneCases(make);
    });
    describe('orden y páginas', () => {
      pagingCases(make);
      secondPageCases(make);
    });
  });
}
