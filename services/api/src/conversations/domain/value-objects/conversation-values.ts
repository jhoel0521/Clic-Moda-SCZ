// Listas y constantes del canal de chat. El esquema solo protege lo que no cambia (estados, autores,
// direcciones); la lista de motivos de derivación vive aquí porque los changes siguientes la amplían.

export const CONVERSATION_STATES = ['AGENT', 'WAITING_PERSON', 'PERSON', 'CLOSED'] as const;
export type ConversationState = (typeof CONVERSATION_STATES)[number];

export const CHANNELS = ['SIMULATOR'] as const;
export type Channel = (typeof CHANNELS)[number];

export const AUTHORS = ['CUSTOMER', 'AGENT', 'STAFF', 'SYSTEM'] as const;
export type Author = (typeof AUTHORS)[number];

export const DIRECTIONS = ['IN', 'OUT'] as const;
export type Direction = (typeof DIRECTIONS)[number];

export const INBOUND_STATUSES = ['PENDING', 'PROCESSING', 'DONE', 'SKIPPED'] as const;
export type InboundStatus = (typeof INBOUND_STATUSES)[number];

export const OUTBOUND_STATUSES = [
  'DRAFT',
  'PENDING',
  'SENDING',
  'SENT',
  'UNKNOWN',
  'FAILED',
  'DISCARDED',
] as const;
export type OutboundStatus = (typeof OUTBOUND_STATUSES)[number];

export type MessageStatus = InboundStatus | OutboundStatus;

export const HANDOFF_REASONS = [
  'ATTACHMENT',
  'AGENT_OFF',
  'SEND_FAILED',
  'SEND_UNKNOWN',
  'PROCESSING_FAILED',
  'RESPONDER',
  // Los motivos del agente de ventas (`sales-agent` D3 y D5).
  'ASKED_FOR_PERSON',
  'COMPLAINT',
  'CALL_REQUESTED',
  'OUT_OF_RULES',
  'RULE_BREAK_ATTEMPT',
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
// Los changes siguientes suman sus motivos: la columna admite cualquier texto de hasta 32 caracteres.
export type HandoffReason = string;

// La respuesta fija al pasar un chat a una persona: no la escribe ningún modelo.
export const HANDOFF_TEXT = 'Te atiende una persona del equipo en unos minutos';

// Los motivos de fallo de un mensaje saliente.
export const FAILURES = { WINDOW_CLOSED: 'WINDOW_CLOSED', REJECTED: 'REJECTED' } as const;

// La clienta escribió hace menos de 24 horas: el negocio escribe con libertad.
export const WINDOW_MS = 24 * 3_600_000;
export const MAX_BODY_LENGTH = 4096;
export const MAX_NAME_LENGTH = 80;
// Un mensaje que se reclama por vez número MAX_CLAIMS + 1 ya no llega al que responde.
export const MAX_CLAIMS = 3;
