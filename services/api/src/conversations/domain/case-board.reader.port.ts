import type { CaseColumn } from './case-column.js';
import type { Conversation } from './entities/conversation.entity.js';

// Cuántas tarjetas trae cada columna como máximo y cuántos días atrás llegan los chats cerrados.
export const CASES_PER_COLUMN = 50;
export const CLOSED_CASE_DAYS = 7;

export interface CaseOrderRef {
  readonly id: string;
  // El número del pedido; el código legible («A-0012») se arma al mostrarlo.
  readonly number: number;
}

export interface HeldOrder extends CaseOrderRef {
  readonly totalCents: number;
  // El menor vencimiento de sus reservas `ACTIVE`.
  readonly expiresAt: Date | null;
}

// Una conversación con todo lo que necesita su tarjeta, leído de una sola vez.
export interface CaseRow {
  readonly conversation: Conversation;
  readonly column: CaseColumn;
  readonly takenByName: string | null;
  readonly last: {
    readonly author: string;
    readonly body: string | null;
    readonly hasAttachment: boolean;
    readonly createdAt: Date;
  } | null;
  // El borrador del agente por aprobar, el más reciente.
  readonly draftId: string | null;
  // El pedido `RESERVED` más viejo del teléfono.
  readonly heldOrder: HeldOrder | null;
  // La venta retenida (`CONFIRMING` con `SALE_NOT_APPLIED`) más vieja del teléfono.
  readonly retainedSale: CaseOrderRef | null;
}

export interface CaseBoard {
  // Los totales reales de las cinco columnas, aunque `rows` traiga menos.
  readonly counts: Readonly<Record<CaseColumn, number>>;
  // Hasta CASES_PER_COLUMN por columna, en el orden de las columnas; dentro de cada una, en
  // `WAITING_PERSON` la que más espera primero y en las demás la de actividad más reciente.
  readonly rows: readonly CaseRow[];
}

export interface UnclaimedCase {
  readonly conversationId: string;
  readonly waitingSince: Date;
}

// Lectura del tablero de casos: una consulta por lectura, nunca una por tarjeta (D2). Junta datos de
// conversaciones, pedidos, clientas y personal en solo lectura.
export interface CaseBoardReader {
  // Con `column`, solo las tarjetas de esa columna; los totales siempre son los de las cinco. Un chat
  // cerrado hace más de CLOSED_CASE_DAYS días no cuenta ni aparece.
  board(now: Date, column?: CaseColumn): Promise<CaseBoard>;
  // Una sola tarjeta, también de un chat cerrado hace mucho. Nulo si no existe.
  find(conversationId: string): Promise<CaseRow | null>;
  // Los chats en `WAITING_PERSON` sin dueño, el más viejo primero.
  unclaimed(): Promise<readonly UnclaimedCase[]>;
}

export const CASE_BOARD_READER = Symbol('CaseBoardReader');
