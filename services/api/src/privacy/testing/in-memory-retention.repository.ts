import type { RetentionRun } from '../domain/retention-report.js';
import type {
  ConversationCounts,
  PurgeCounts,
  RetentionRepository,
} from '../domain/retention.repository.port.js';
import type { RetentionCutoffs } from '../domain/value-objects/retention-cutoffs.vo.js';
import { AccountBook } from './fake-account-eraser.js';
import type { SeedChatState, SeedLineStatus, SeedOrderStatus } from './retention-contract-types.js';

export interface FakeOrder {
  id: string;
  customerId: string;
  accountId: string | null;
  status: SeedOrderStatus;
  statusSince: Date;
  paid: boolean;
  claimed: boolean;
  attention: string | null;
  deliveryAddress: string | null;
  lineStatus: SeedLineStatus;
  stockReservation: string | null;
  pendingCommand: boolean;
  lines: number;
  // Las anotaciones de su historial de entrega: se van con el pedido, como la cascada de la base.
  log: number;
  // Tiene una devolución `DUE`: dinero por devolver.
  refundDue: boolean;
}

export interface FakeCustomer {
  id: string;
  phone: string;
  seenAt: Date;
}

export interface FakeChat {
  id: string;
  phone: string;
  lastMessageAt: Date;
  state: SeedChatState;
  pendingInbound: boolean;
  messages: number;
  attachments: number;
}

export interface FakeAgentCall {
  id: string;
  createdAt: Date;
  hasBody: boolean;
  costMicroUsd: number;
}

const CLOSED = ['CANCELLED', 'EXPIRED', 'REJECTED'];
const OPEN = ['RESERVING', 'RESERVED', 'CONFIRMING'];

const closedUnpaid = (o: FakeOrder, cut: Date): boolean =>
  CLOSED.includes(o.status) && !o.paid && !o.claimed && o.statusSince < cut;

const liveStock = (o: FakeOrder): boolean =>
  ['REQUESTED', 'ACTIVE', 'SOLD'].includes(o.lineStatus) ||
  ['ACTIVE', 'FROZEN', 'SOLD'].includes(o.stockReservation ?? '') ||
  o.pendingCommand;

const deletable = (o: FakeOrder, cut: Date): boolean =>
  closedUnpaid(o, cut) && o.attention === null && !liveStock(o);

// Fake en memoria del puerto, sin candados: aplica las reglas de D1 a D4 y de whatsapp-channel D12. Los
// datos son públicos para que el arnés del contrato siembre y lea.
export class InMemoryRetentionRepository implements RetentionRepository {
  readonly orders = new Map<string, FakeOrder>();
  readonly customers = new Map<string, FakeCustomer>();
  readonly chats = new Map<string, FakeChat>();
  readonly deliveries = new Map<string, Date>();
  readonly agentCalls = new Map<string, FakeAgentCall>();
  readonly runs: RetentionRun[] = [];

  constructor(readonly book: AccountBook = new AccountBook()) {}

  async count(cutoffs: RetentionCutoffs): Promise<PurgeCounts> {
    const cut = cutoffs.orders;
    const orders = [...this.orders.values()].filter((o) => deletable(o, cut)).length;
    const customers = this.customersToDelete(cut, (o) => !deletable(o, cut)).length;
    return { ordersDeleted: orders, customersDeleted: customers };
  }

  async countHeldByCase(cutoffs: RetentionCutoffs): Promise<number> {
    const cut = cutoffs.orders;
    return [...this.orders.values()].filter((o) => closedUnpaid(o, cut) && o.attention !== null)
      .length;
  }

  async countHeldByStock(cutoffs: RetentionCutoffs): Promise<number> {
    const cut = cutoffs.orders;
    const held = (o: FakeOrder): boolean =>
      closedUnpaid(o, cut) && o.attention === null && liveStock(o);
    return [...this.orders.values()].filter(held).length;
  }

  async countIdleAccounts(cutoffs: RetentionCutoffs): Promise<number> {
    return this.idleIds(cutoffs).length;
  }

  async countConversations(cutoffs: RetentionCutoffs): Promise<ConversationCounts> {
    const cut = cutoffs.orders;
    const free = this.chatsWithoutOrders(cut, (o) => !deletable(o, cut));
    return {
      conversations: free.filter((chat) => !this.isHeld(chat)).length,
      conversationsHeldByCase: free.filter((chat) => this.isHeld(chat)).length,
    };
  }

  async countAgentLogs(cutoffs: RetentionCutoffs): Promise<number> {
    return this.agentCallsToClear(cutoffs).length;
  }

  async clearAgentLogs(cutoffs: RetentionCutoffs): Promise<number> {
    const old = this.agentCallsToClear(cutoffs);
    for (const call of old) call.hasBody = false;
    return old.length;
  }

  async purgeOrders(cutoffs: RetentionCutoffs): Promise<PurgeCounts> {
    const cut = cutoffs.orders;
    const gone = [...this.orders.values()].filter((o) => deletable(o, cut));
    for (const order of gone) this.orders.delete(order.id);
    const customers = this.customersToDelete(cut, () => true).filter((c) =>
      gone.some((o) => o.customerId === c.id)
    );
    for (const customer of customers) this.customers.delete(customer.id);
    return { ordersDeleted: gone.length, customersDeleted: customers.length };
  }

  async purgeCustomers(cutoffs: RetentionCutoffs): Promise<number> {
    const gone = this.customersToDelete(cutoffs.orders, () => true);
    for (const customer of gone) this.customers.delete(customer.id);
    return gone.length;
  }

  async purgeConversations(cutoffs: RetentionCutoffs): Promise<number> {
    const free = this.chatsWithoutOrders(cutoffs.orders, () => true).filter((c) => !this.isHeld(c));
    for (const chat of free) this.chats.delete(chat.id);
    for (const [id, createdAt] of this.deliveries) {
      if (createdAt < cutoffs.orders) this.deliveries.delete(id);
    }
    return free.length;
  }

  async idleAccounts(cutoffs: RetentionCutoffs, limit: number): Promise<string[]> {
    return this.idleIds(cutoffs).slice(0, limit);
  }

  async record(run: RetentionRun): Promise<void> {
    this.runs.push({ ...run });
  }

  // Clientas vistas antes del corte sin ningún pedido de los que `blocks` cuenta.
  private customersToDelete(cut: Date, blocks: (o: FakeOrder) => boolean): FakeCustomer[] {
    return [...this.customers.values()].filter(
      (c) =>
        c.seenAt < cut && ![...this.orders.values()].some((o) => o.customerId === c.id && blocks(o))
    );
  }

  private agentCallsToClear(cutoffs: RetentionCutoffs): FakeAgentCall[] {
    return [...this.agentCalls.values()].filter(
      (c) => c.hasBody && c.createdAt < cutoffs.agentLogs
    );
  }

  private isHeld(chat: FakeChat): boolean {
    return chat.state === 'WAITING_PERSON' || chat.state === 'PERSON';
  }

  // Chats viejos, sin mensajes por procesar, de teléfonos sin ningún pedido de los que `blocks` cuenta.
  private chatsWithoutOrders(cut: Date, blocks: (o: FakeOrder) => boolean): FakeChat[] {
    const phoneOf = (customerId: string): string | undefined =>
      this.customers.get(customerId)?.phone;
    const busy = (chat: FakeChat): boolean =>
      [...this.orders.values()].some((o) => blocks(o) && phoneOf(o.customerId) === chat.phone);
    return [...this.chats.values()].filter(
      (chat) => chat.lastMessageAt < cut && !chat.pendingInbound && !busy(chat)
    );
  }

  private idleIds(cutoffs: RetentionCutoffs): string[] {
    const blocks = (o: FakeOrder): boolean =>
      OPEN.includes(o.status) || o.attention !== null || o.refundDue;
    const idle = [...this.book.accounts.entries()].filter(
      ([id, account]) =>
        account.lastSignInAt < cutoffs.accounts &&
        ![...this.orders.values()].some((o) => o.accountId === id && blocks(o))
    );
    idle.sort(([, a], [, b]) => a.lastSignInAt.getTime() - b.lastSignInAt.getTime());
    return idle.map(([id]) => id);
  }
}
