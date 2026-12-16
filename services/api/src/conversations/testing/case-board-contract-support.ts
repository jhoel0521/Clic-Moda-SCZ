import type { CaseBoardReader } from '../domain/case-board.reader.port.js';
import type { ConversationState } from '../domain/value-objects/conversation-values.js';
import type { FakeClock } from '../../shared/testing/fake-clock.js';

export interface ChatSeed {
  phone: string;
  state?: ConversationState;
  handoffReason?: string | null;
  name?: string | null;
  // Desde cuándo está en ese estado (también su última actividad); por defecto, ahora.
  since?: Date;
}

export interface OrderSeed {
  id: string;
  number: number;
  totalCents: number;
  expiresAt: Date | null;
}

// Lo que el contrato necesita de cada implementación: el lector y la manera de sembrar lo que lee.
export interface CaseBoardHarness {
  reader: CaseBoardReader;
  clock: FakeClock;
  seedChat(seed: ChatSeed): Promise<string>;
  // Un mensaje de la clienta en el chat.
  addMessage(conversationId: string, body: string | null, withAttachment?: boolean): Promise<void>;
  // Un borrador del agente por aprobar; devuelve su id.
  addDraft(conversationId: string, body: string): Promise<string>;
  seedStaff(name: string): Promise<string>;
  take(conversationId: string, staffId: string): Promise<void>;
  // Un pedido `RESERVED` del teléfono, con su total y el vencimiento de su reserva.
  seedHeldOrder(phone: string): Promise<OrderSeed>;
  // Un pedido `CONFIRMING` con `SALE_NOT_APPLIED`.
  seedRetainedSale(phone: string): Promise<OrderSeed>;
}

export type CaseBoardFactory = () => Promise<CaseBoardHarness> | CaseBoardHarness;

export const DAY_MS = 86_400_000;
export const phoneN = (n: number): string => `+5917${String(1000000 + n)}`;
export const ago = (h: CaseBoardHarness, ms: number): Date =>
  new Date(h.clock.now().getTime() - ms);

type Boards = Awaited<ReturnType<CaseBoardReader['board']>>;
export const columnsOf = (board: Boards): string[] => board.rows.map((row) => row.column);
export const idsOf = (board: Boards): string[] => board.rows.map((row) => row.conversation.id);
