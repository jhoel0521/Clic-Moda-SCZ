import type { RetentionFactory } from './retention-contract-types.js';
import { chatCases, chatKeptCases, deliveryAndRunCases } from './retention-chats.cases.js';
import {
  bulkCases,
  caseCases,
  expiredOrderCases,
  keptOrderCases,
  seedAndReadCases,
  stockCases,
} from './retention-orders.cases.js';
import { agentCases, agentSeedAndReadCases } from './retention-agent.cases.js';
import { accountCases, customerCases } from './retention-people.cases.js';

// Contrato del puerto RetentionRepository: lo cumplen el fake y Postgres. Primero van los casos que
// siembran y leen, para que un fallo de la siembra no parezca un fallo de una regla. Cada `make` da todo vacío.
export function retentionRepositoryContract(label: string, make: RetentionFactory): void {
  describe(`RetentionRepository (${label})`, () => {
    describe('siembra y lectura', () => {
      seedAndReadCases(make);
      agentSeedAndReadCases(make);
    });
    describe('pedidos', () => {
      expiredOrderCases(make);
      keptOrderCases(make);
      caseCases(make);
      bulkCases(make);
    });
    describe('stock vivo', () => stockCases(make));
    describe('clientas', () => customerCases(make));
    describe('cuentas', () => accountCases(make));
    describe('registros del agente', () => agentCases(make));
    describe('chats', () => {
      chatCases(make);
      chatKeptCases(make);
      deliveryAndRunCases(make);
    });
  });
}
