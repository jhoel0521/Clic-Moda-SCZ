import type { RetentionMode, RetentionReport } from '../domain/retention-report.js';

// La línea de una pasada, la misma en el log y en el comando. Solo lleva números: ningún id ni dato de una persona.
export function retentionLine(mode: RetentionMode, report: RetentionReport): string {
  const kind = mode === 'SIMULATE' ? 'simulación' : 'real';
  const orders = `pedidos ${report.ordersDeleted}, clientas ${report.customersDeleted}`;
  const accounts = `cuentas ${report.accountsDeleted}`;
  const held = `retenidos por un caso abierto ${report.ordersHeldByCase}, retenidos por stock ${report.ordersHeldByStock}`;
  const chats = `chats ${report.conversationsDeleted}, chats retenidos por un caso abierto ${report.conversationsHeldByCase}`;
  const agent = `registros del agente vaciados ${report.agentLogsCleared}`;
  return `Borrado por plazo (${kind}): ${orders}, ${accounts}, ${held}, ${chats}, ${agent}`;
}
