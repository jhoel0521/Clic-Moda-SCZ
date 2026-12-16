import { retentionLine } from './retention-line.js';

const REPORT = {
  ordersDeleted: 2,
  customersDeleted: 1,
  accountsDeleted: 3,
  ordersHeldByCase: 4,
  ordersHeldByStock: 5,
  conversationsDeleted: 6,
  conversationsHeldByCase: 7,
  agentLogsCleared: 8,
};

describe('retentionLine', () => {
  it('una simulación dice «simulación» y los ocho conteos', () => {
    expect(retentionLine('SIMULATE', REPORT)).toBe(
      'Borrado por plazo (simulación): pedidos 2, clientas 1, cuentas 3, retenidos por un caso abierto 4, retenidos por stock 5, chats 6, chats retenidos por un caso abierto 7, registros del agente vaciados 8'
    );
  });

  it('una pasada real dice «real»', () => {
    expect(retentionLine('APPLY', REPORT)).toContain('Borrado por plazo (real): pedidos 2');
  });
});
