import { randomUUID } from 'node:crypto';
import {
  CUSTOMERS_PAGE_SIZE,
  type CustomerQuery,
  type CustomerSearchItem,
  type CustomerSearchPage,
  type CustomerSearchReader,
  foldText,
} from '../domain/customer-search.reader.port.js';

interface FakeCustomer {
  readonly id: string;
  readonly phone: string;
  readonly name: string | null;
}

// Clientas, pedidos y chats en memoria, con la misma búsqueda que el lector SQL.
export class InMemoryCustomerSearchReader implements CustomerSearchReader {
  private readonly customers: FakeCustomer[] = [];
  private readonly orders: { phone: string; createdAt: Date }[] = [];
  private readonly chats = new Map<string, string>();

  addCustomer(phone: string, name: string | null): string {
    const id = randomUUID();
    this.customers.push({ id, phone, name });
    return id;
  }

  addOrder(phone: string, createdAt: Date): void {
    this.orders.push({ phone, createdAt });
  }

  addChat(phone: string): string {
    const id = randomUUID();
    this.chats.set(phone, id);
    return id;
  }

  async search(query: CustomerQuery | null, page: number): Promise<CustomerSearchPage> {
    const found = this.customers
      .filter((customer) => this.matches(customer, query))
      .map((customer) => this.itemOf(customer))
      .sort(byLastOrder);
    const start = (page - 1) * CUSTOMERS_PAGE_SIZE;
    const items = found.slice(start, start + CUSTOMERS_PAGE_SIZE);
    return { items, page, pageSize: CUSTOMERS_PAGE_SIZE, total: found.length };
  }

  private matches(customer: FakeCustomer, query: CustomerQuery | null): boolean {
    if (!query) return true;
    if (query.kind === 'phone') return customer.phone.includes(query.digits);
    return customer.name !== null && foldText(customer.name).includes(query.text);
  }

  private itemOf(customer: FakeCustomer): CustomerSearchItem {
    const dates = this.orders.filter((o) => o.phone === customer.phone).map((o) => o.createdAt);
    const last = dates.reduce<Date | null>((best, d) => (!best || d > best ? d : best), null);
    return {
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      ordersCount: dates.length,
      lastOrderAt: last,
      conversationId: this.chats.get(customer.phone) ?? null,
    };
  }
}

// El pedido más reciente primero y las sin pedidos al final; después por nombre y por id.
function byLastOrder(a: CustomerSearchItem, b: CustomerSearchItem): number {
  const left = a.lastOrderAt?.getTime() ?? Number.NEGATIVE_INFINITY;
  const right = b.lastOrderAt?.getTime() ?? Number.NEGATIVE_INFINITY;
  if (left !== right) return right - left;
  return (a.name ?? '').localeCompare(b.name ?? '') || a.id.localeCompare(b.id);
}
