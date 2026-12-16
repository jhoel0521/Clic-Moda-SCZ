// Listas y constantes del agente de ventas. La capa `domain` de `agent` no importa `conversations`: los
// motivos de derivación se repiten aquí y `conversations` los suma a su propia lista (D3).

export const TOOL_NAMES = [
  'search_models',
  'check_availability',
  'find_order',
  'read_cart',
  'hold_pair',
  'order_summary',
  'handoff',
] as const;
export type ToolName = (typeof TOOL_NAMES)[number];

// Los cinco motivos que el modelo puede dar con la herramienta `handoff`.
export const MODEL_HANDOFF_REASONS = [
  'ASKED_FOR_PERSON',
  'COMPLAINT',
  'CALL_REQUESTED',
  'OUT_OF_RULES',
  'RULE_BREAK_ATTEMPT',
] as const;
export type ModelHandoffReason = (typeof MODEL_HANDOFF_REASONS)[number];

// Todos los motivos con los que el agente pasa un caso a una persona (D3, D5).
export const AGENT_HANDOFF_REASONS = [
  ...MODEL_HANDOFF_REASONS,
  'VALIDATOR_BLOCKED',
  'STEP_LIMIT',
  'DAILY_LIMIT',
  'RATE_LIMIT',
  'SPEND_CAP',
  'MODEL_FAILED',
  'MODEL_OFF',
  'INVALID_TOOL_ARGS',
  'ORDER_NOT_FOUND',
] as const;
export type AgentHandoffReason = (typeof AGENT_HANDOFF_REASONS)[number];

export const AGENT_MODELS = ['off', 'scripted', 'deepseek'] as const;
export type AgentModelName = (typeof AGENT_MODELS)[number];

export const AGENT_MODES = ['autonomous', 'copilot'] as const;
export type AgentMode = (typeof AGENT_MODES)[number];

export type AgentOutcome = 'REPLY' | 'DRAFT' | 'HANDOFF';

// Los hallazgos del validador (D6).
export const FINDING_CODES = [
  'PRICE',
  'SIZE',
  'AVAILABILITY',
  'QUANTITY',
  'PAYMENT',
  'OFFER',
  'AMBIGUOUS',
  'UNREADABLE',
  'ORDER',
] as const;
export type FindingCode = (typeof FINDING_CODES)[number];

export interface Finding {
  readonly code: FindingCode;
  // El trozo de la respuesta que lo causó.
  readonly text: string;
}

// El modo por defecto sigue al canal: el simulador envía directo y el piloto corre en copiloto (D3).
export function agentModeOf(mode: AgentMode | undefined, channelAdapter: string): AgentMode {
  if (mode) return mode;
  return channelAdapter === 'simulator' ? 'autonomous' : 'copilot';
}

// Las seis claves de los textos del negocio (D8).
export const BUSINESS_TEXT_KEYS = [
  'ENVIOS',
  'PAGOS',
  'CAMBIOS',
  'TALLAS',
  'HORARIOS',
  'DIRECCION',
] as const;
export type BusinessTextKey = (typeof BUSINESS_TEXT_KEYS)[number];
export const MAX_BUSINESS_TEXT_LENGTH = 4000;
