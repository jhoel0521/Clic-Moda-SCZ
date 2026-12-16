import type { RetentionCutoffs } from './value-objects/retention-cutoffs.vo.js';
import type { RetentionRun } from './retention-report.js';

export interface PurgeCounts {
  ordersDeleted: number;
  customersDeleted: number;
}

export interface ConversationCounts {
  conversations: number;
  conversationsHeldByCase: number;
}

// Puerto de repositorio: pertenece al dominio; la implementación vive en infrastructure/persistence.
// Los `count*` solo leen (sin candados ni escrituras): una simulación usa solo estos.
export interface RetentionRepository {
  // Cuántos pedidos y clientas borraría una pasada real: pedidos borrables y clientas sin pedidos (los que se irían cuentan como ya borrados).
  count(cutoffs: RetentionCutoffs): Promise<PurgeCounts>;
  // Pedidos sin pago cerrados antes del corte que esperan por un caso abierto (`attention_reason`).
  countHeldByCase(cutoffs: RetentionCutoffs): Promise<number>;
  // Pedidos sin pago ni caso, cerrados antes del corte, que todavía retienen o vendieron stock.
  countHeldByStock(cutoffs: RetentionCutoffs): Promise<number>;
  // Cuentas sin ingresar desde el corte de cuentas y sin pedido abierto ni caso abierto.
  countIdleAccounts(cutoffs: RetentionCutoffs): Promise<number>;
  // Chats que borraría la pasada y los que esperan a una persona (WAITING_PERSON o PERSON).
  countConversations(cutoffs: RetentionCutoffs): Promise<ConversationCounts>;
  // Llamadas al modelo anteriores al corte del agente que todavía guardan cuerpo o respuesta.
  countAgentLogs(cutoffs: RetentionCutoffs): Promise<number>;
  // Vacía, de a 50, el cuerpo y la respuesta de esas llamadas; conserva tokens, costo, tiempo y error. Devuelve cuántas vació.
  clearAgentLogs(cutoffs: RetentionCutoffs): Promise<number>;
  // Borra, de a 50, pedidos borrables con sus líneas y las clientas que se quedan sin pedidos.
  purgeOrders(cutoffs: RetentionCutoffs): Promise<PurgeCounts>;
  // Borra, de a 50, las clientas que no tenían pedidos y no se registran desde el corte.
  purgeCustomers(cutoffs: RetentionCutoffs): Promise<number>;
  // Borra, de a 50, los chats de teléfonos sin pedidos y, aparte, las entregas del simulador más viejas que el corte.
  purgeConversations(cutoffs: RetentionCutoffs): Promise<number>;
  // Hasta `limit` ids de cuentas sin uso, de la más vieja a la más nueva.
  idleAccounts(cutoffs: RetentionCutoffs, limit: number): Promise<string[]>;
  // Guarda la fila de una pasada que terminó.
  record(run: RetentionRun): Promise<void>;
}

export const RETENTION_REPOSITORY = Symbol('RetentionRepository');
