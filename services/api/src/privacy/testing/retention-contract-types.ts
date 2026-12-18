import type { RetentionRun } from '../domain/retention-report.js';
import type { RetentionRepository } from '../domain/retention.repository.port.js';
import { RetentionCutoffs } from '../domain/value-objects/retention-cutoffs.vo.js';

export type SeedOrderStatus =
  'RESERVING' | 'RESERVED' | 'CONFIRMING' | 'PAID' | 'CANCELLED' | 'EXPIRED' | 'REJECTED';
export type SeedLineStatus = 'REQUESTED' | 'ACTIVE' | 'SOLD' | 'RELEASED' | 'EXPIRED' | 'REJECTED';
export type SeedChatState = 'AGENT' | 'WAITING_PERSON' | 'PERSON' | 'CLOSED';

export interface SeedOrder {
  status: SeedOrderStatus;
  statusSince: Date;
  paid?: boolean;
  claimed?: boolean;
  attention?: string;
  deliveryAddress?: string;
  lineReservation?: SeedLineStatus;
  stockReservation?: 'ACTIVE' | 'FROZEN' | 'SOLD' | 'RELEASED';
  pendingCommand?: boolean;
  // La clienta del pedido; sin ella se crea una, vista por última vez cuando el pedido cambió de estado.
  customer?: string;
  // La cuenta a la que pertenece el pedido.
  account?: string;
  // Cuántas anotaciones del historial de entrega tiene (cada una, un cambio de modalidad).
  deliveryLog?: number;
}

export interface SeedConversation {
  phone?: string;
  lastMessageAt: Date;
  state?: SeedChatState;
  pendingInbound?: boolean;
  attachment?: boolean;
}

export interface SeedAccount {
  lastSignInAt: Date;
  orderStatus?: SeedOrderStatus;
  attention?: string;
  // Una devolución en ese estado en su pedido, que queda pagado y entregado (order-refunds D6).
  refund?: 'DUE' | 'DONE';
}

// Lo que el contrato necesita para sembrar y leer, sea con el fake o con Postgres. Todo id es un uuid.
export interface RetentionHarness {
  repo: RetentionRepository;
  seed: {
    order(spec: SeedOrder): Promise<string>;
    customer(spec: { seenAt: Date; phone?: string }): Promise<string>;
    account(spec: SeedAccount): Promise<string>;
    conversation(spec: SeedConversation): Promise<string>;
    simulatorDelivery(spec: { createdAt: Date }): Promise<string>;
    // Una llamada al modelo del agente con cuerpo y respuesta, y el costo que debe sobrevivir.
    agentCall(spec: { createdAt: Date; costMicroUsd: number }): Promise<string>;
  };
  read: {
    orderExists(id: string): Promise<boolean>;
    linesOf(orderId: string): Promise<number>;
    // Cuántas anotaciones del historial de entrega le quedan al pedido.
    logOf(orderId: string): Promise<number>;
    stockReservationExists(orderId: string): Promise<boolean>;
    customerExists(id: string): Promise<boolean>;
    addressExists(text: string): Promise<boolean>;
    conversationExists(id: string): Promise<boolean>;
    messagesOf(conversationId: string): Promise<number>;
    attachmentsOf(conversationId: string): Promise<number>;
    deliveryExists(id: string): Promise<boolean>;
    agentCall(id: string): Promise<{ hasBody: boolean; costMicroUsd: number } | null>;
    runs(): Promise<RetentionRun[]>;
  };
}

export type RetentionFactory = () => Promise<RetentionHarness> | RetentionHarness;

export const NOW = new Date('2027-06-01T12:00:00Z');
const DAY_MS = 86_400_000;
export const daysAgo = (days: number): Date => new Date(NOW.getTime() - days * DAY_MS);
// Plazos de 90 días para pedidos y clientas y de 365 para cuentas.
export const CUTOFFS = RetentionCutoffs.fromDays(NOW, 90, 365, 90);

// Pedido sin pago, cerrado hace 91 días, con su clienta vista entonces: lo que una pasada borra.
export const expired = (extra: Partial<SeedOrder> = {}): SeedOrder => ({
  status: 'EXPIRED',
  statusSince: daysAgo(91),
  ...extra,
});
