import { type CaseFacts, caseColumn, caseReason } from './case-column.js';

const NONE: CaseFacts = {
  state: 'AGENT',
  handoffReason: null,
  hasDraft: false,
  hasRetainedSale: false,
  hasHeldOrder: false,
};
const facts = (extra: Partial<CaseFacts>): CaseFacts => ({ ...NONE, ...extra });

function columnCases(): void {
  it.each([
    [{}, 'AGENT'],
    [{ state: 'WAITING_PERSON' }, 'WAITING_PERSON'],
    [{ state: 'PERSON' }, 'PERSON'],
    [{ state: 'CLOSED' }, 'CLOSED'],
    [{ hasHeldOrder: true }, 'HELD'],
    [{ hasDraft: true }, 'WAITING_PERSON'],
    [{ hasRetainedSale: true }, 'WAITING_PERSON'],
  ] as const)('%j da la columna %s', (extra, expected) => {
    expect(caseColumn(facts(extra))).toBe(expected);
  });
}

function priorityCases(): void {
  // CB «Waiting beats held»
  it('esperar a una persona gana a un pedido apartado', () => {
    expect(caseColumn(facts({ state: 'WAITING_PERSON', hasHeldOrder: true }))).toBe(
      'WAITING_PERSON'
    );
  });

  // CB «Agent chat with a held order»
  it('un chat del agente con un pedido apartado está en HELD', () => {
    expect(caseColumn(facts({ hasHeldOrder: true }))).toBe('HELD');
  });

  // CB «Retained sale»
  it('una venta retenida gana a un chat del agente con un pedido apartado', () => {
    expect(caseColumn(facts({ hasRetainedSale: true, hasHeldOrder: true }))).toBe('WAITING_PERSON');
  });

  it('una persona atendiendo con un pedido apartado sigue en PERSON', () => {
    expect(caseColumn(facts({ state: 'PERSON', hasHeldOrder: true }))).toBe('PERSON');
  });

  it('un chat cerrado con un borrador o una venta retenida pide a una persona', () => {
    expect(caseColumn(facts({ state: 'CLOSED', hasDraft: true }))).toBe('WAITING_PERSON');
    expect(caseColumn(facts({ state: 'CLOSED', hasRetainedSale: true }))).toBe('WAITING_PERSON');
  });
}

function reasonCases(): void {
  it('en WAITING_PERSON, PERSON y CLOSED sale el motivo del chat', () => {
    for (const state of ['WAITING_PERSON', 'PERSON', 'CLOSED'] as const) {
      expect(caseReason(facts({ state, handoffReason: 'ATTACHMENT' }))).toBe('ATTACHMENT');
    }
  });

  it('un borrador pendiente da DRAFT_PENDING y una venta retenida SALE_NOT_APPLIED', () => {
    expect(caseReason(facts({ hasDraft: true }))).toBe('DRAFT_PENDING');
    expect(caseReason(facts({ hasRetainedSale: true }))).toBe('SALE_NOT_APPLIED');
  });

  it('con el chat esperando, su motivo gana al del borrador', () => {
    const waiting = facts({ state: 'WAITING_PERSON', handoffReason: 'COMPLAINT', hasDraft: true });

    expect(caseReason(waiting)).toBe('COMPLAINT');
  });

  it('un borrador gana a una venta retenida', () => {
    expect(caseReason(facts({ hasDraft: true, hasRetainedSale: true }))).toBe('DRAFT_PENDING');
  });

  it('en AGENT y HELD no hay motivo', () => {
    expect(caseReason(facts({}))).toBeNull();
    expect(caseReason(facts({ hasHeldOrder: true }))).toBeNull();
  });
}

describe('caseColumn y caseReason', () => {
  describe('columna', columnCases);
  describe('prioridad', priorityCases);
  describe('motivo', reasonCases);
});
