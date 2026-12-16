export const CUSTOMERS_PAGE_SIZE = 20;
export const MAX_SEARCH_LENGTH = 100;

// Lo que busca la persona: parte del nombre (sin mayúsculas ni tildes) o dígitos del WhatsApp.
export type CustomerQuery =
  | { readonly kind: 'name'; readonly text: string }
  | { readonly kind: 'phone'; readonly digits: string };

// El texto sin mayúsculas ni tildes: así se comparan los nombres.
export function foldText(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

// Lo escrito es un teléfono si solo tiene dígitos, `+`, espacios, guiones y paréntesis; si no, un nombre.
// Vacío (o solo espacios) no filtra nada.
export function parseCustomerQuery(raw: string | undefined): CustomerQuery | null {
  const text = (raw ?? '').trim();
  if (text === '') return null;
  if (/^[+\d\s()-]+$/.test(text) && /\d/.test(text)) {
    return { kind: 'phone', digits: text.replace(/\D/g, '') };
  }
  return { kind: 'name', text: foldText(text) };
}

export interface CustomerSearchItem {
  readonly id: string;
  readonly name: string | null;
  readonly phone: string;
  readonly ordersCount: number;
  readonly lastOrderAt: Date | null;
  // El chat de esa clienta, si lo tiene.
  readonly conversationId: string | null;
}

export interface CustomerSearchPage {
  readonly items: readonly CustomerSearchItem[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
}

// Búsqueda de clientas para el personal. Sin consulta, todas, la de pedido más reciente primero.
export interface CustomerSearchReader {
  search(query: CustomerQuery | null, page: number): Promise<CustomerSearchPage>;
}

export const CUSTOMER_SEARCH_READER = Symbol('CustomerSearchReader');
