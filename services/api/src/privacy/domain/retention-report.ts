// Lo que cuenta una pasada: en una simulación, lo que borraría.
export interface RetentionReport {
  ordersDeleted: number;
  customersDeleted: number;
  accountsDeleted: number;
  // Pedidos que cumplen el plazo y esperan por un caso abierto o por stock vivo (D1).
  ordersHeldByCase: number;
  ordersHeldByStock: number;
  // Chats de quien nunca compró (whatsapp-channel D12) y los que esperan por un caso abierto.
  conversationsDeleted: number;
  conversationsHeldByCase: number;
  // Llamadas al modelo del agente cuyo cuerpo y respuesta se vacían (sales-agent D14).
  agentLogsCleared: number;
}

export type RetentionMode = 'SIMULATE' | 'APPLY';
export type RetentionTrigger = 'SWEEPER' | 'CLI';

// Una pasada que terminó: lo que se guarda en `retention_runs`. Nunca lleva datos de personas.
export interface RetentionRun extends RetentionReport {
  startedAt: Date;
  finishedAt: Date;
  mode: RetentionMode;
  trigger: RetentionTrigger;
  neverPaidDays: number;
  idleAccountDays: number;
}
