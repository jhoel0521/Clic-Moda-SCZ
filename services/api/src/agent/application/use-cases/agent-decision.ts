// Lo que decide el agente: igual que la decisión del chat, pero propio de `agent` (la aplicación de `agent`
// no importa `conversations`). El que responde la traduce.
export type AgentDecision =
  | { readonly kind: 'REPLY' | 'DRAFT'; readonly body: string }
  | { readonly kind: 'HANDOFF'; readonly reason: string };

export interface RespondInput {
  readonly conversationId: string;
  readonly inboundMessageId: string;
}
