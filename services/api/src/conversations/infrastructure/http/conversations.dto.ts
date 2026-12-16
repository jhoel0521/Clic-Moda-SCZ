import { z } from 'zod';
import { CASE_COLUMNS } from '../../domain/case-column.js';
import { CONVERSATION_STATES } from '../../domain/value-objects/conversation-values.js';

export const idSchema = z.uuid();

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).optional(),
  state: z.enum(CONVERSATION_STATES).optional(),
  phone: z
    .string()
    .regex(/^\+[1-9]\d{6,14}$/)
    .optional(),
});
export type ListQueryDto = z.infer<typeof listQuerySchema>;

export const messagesQuerySchema = z.object({
  after: z.coerce.number().int().min(0).optional(),
});
export type MessagesQueryDto = z.infer<typeof messagesQuerySchema>;

// El texto se valida otra vez en el dominio (1 a 4096 caracteres): aquí solo el tipo.
export const staffMessageSchema = z.object({ body: z.string() });
export type StaffMessageDto = z.infer<typeof staffMessageSchema>;

export const casesQuerySchema = z.object({ column: z.enum(CASE_COLUMNS).optional() });
export type CasesQueryDto = z.infer<typeof casesQuerySchema>;

// Aprobar un borrador: el texto corregido es opcional; su largo lo valida el dominio (422 en `body`).
export const approveDraftSchema = z.object({ body: z.string().nullish() }).optional();
export type ApproveDraftDto = z.infer<typeof approveDraftSchema>;

// Rechazar: el motivo y la nota los valida el dominio (422 en `reason` o `note`).
export const rejectDraftSchema = z.object({
  reason: z.string().optional(),
  note: z.string().nullish(),
});
export type RejectDraftDto = z.infer<typeof rejectDraftSchema>;

export const agentSwitchSchema = z.object({ enabled: z.boolean() });
export type AgentSwitchDto = z.infer<typeof agentSwitchSchema>;

// Los campos de texto del formulario multipart del simulador; el archivo llega aparte.
export const simulatorFieldsSchema = z.object({
  externalId: z.string().max(128),
  phone: z.string().max(40),
  name: z.string().max(200).optional(),
  body: z.string().max(10000).optional(),
});
export type SimulatorFieldsDto = z.infer<typeof simulatorFieldsSchema>;

// Cabeceras de la descarga de un adjunto: el navegador no adivina otro tipo y nada se puede ejecutar.
export const ATTACHMENT_HEADERS = {
  'Cache-Control': 'private, no-store',
  'Content-Disposition': 'inline',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; sandbox",
} as const;
