import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  CUSTOMERS_PAGE_SIZE,
  type CustomerQuery,
  type CustomerSearchItem,
  type CustomerSearchPage,
  type CustomerSearchReader,
} from '../../domain/customer-search.reader.port.js';

// Quita tildes con `translate` (no necesita una extensión): el mismo cambio que `foldText` hace en
// TypeScript. Las dos listas tienen la misma cantidad de letras.
export const ACCENTS = 'ÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇáàäâãéèëêíìïîóòöôõúùüûñç';
export const PLAIN = 'AAAAAEEEEIIIIOOOOOUUUUNCaaaaaeeeeiiiiooooouuuunc';

// `\`, `%` y `_` del texto buscado se buscan como texto: el patrón siempre llega como parámetro.
export const likePattern = (text: string): string => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

const FOLDED_NAME = `lower(translate(c.name, '${ACCENTS}', '${PLAIN}'))`;

function condition(query: CustomerQuery | null): { where: string; params: string[] } {
  if (!query) return { where: '', params: [] };
  if (query.kind === 'phone') {
    return { where: `WHERE c.phone LIKE '%' || $1 || '%'`, params: [query.digits] };
  }
  return { where: `WHERE ${FOLDED_NAME} LIKE $1 ESCAPE '\\'`, params: [likePattern(query.text)] };
}

const LIST = (where: string, limit: string, offset: string): string => `
  SELECT c.id, c.name, c.phone, count(*) OVER () AS total,
    (SELECT count(*) FROM orders o WHERE o.customer_id = c.id) AS orders_count,
    (SELECT max(o.created_at) FROM orders o WHERE o.customer_id = c.id) AS last_order_at,
    (SELECT v.id FROM conversations v WHERE v.contact_phone = c.phone
     ORDER BY v.updated_at DESC LIMIT 1) AS conversation_id
  FROM customers c ${where}
  ORDER BY last_order_at DESC NULLS LAST, c.name NULLS LAST, c.id
  LIMIT ${limit} OFFSET ${offset}`;

interface Row {
  id: string;
  name: string | null;
  phone: string;
  total: string;
  orders_count: string;
  last_order_at: Date | null;
  conversation_id: string | null;
}

const toItem = (row: Row): CustomerSearchItem => ({
  id: row.id,
  name: row.name,
  phone: row.phone,
  ordersCount: Number(row.orders_count),
  lastOrderAt: row.last_order_at,
  conversationId: row.conversation_id,
});

// Búsqueda de clientas en solo lectura: `customers` con sus pedidos y su chat (D5).
@Injectable()
export class SqlCustomerSearchReader implements CustomerSearchReader {
  constructor(private readonly dataSource: DataSource) {}

  async search(query: CustomerQuery | null, page: number): Promise<CustomerSearchPage> {
    const { where, params } = condition(query);
    const n = params.length;
    const sql = LIST(where, `$${String(n + 1)}`, `$${String(n + 2)}`);
    const values = [...params, CUSTOMERS_PAGE_SIZE, (page - 1) * CUSTOMERS_PAGE_SIZE];
    const rows: Row[] = await this.dataSource.query(sql, values);
    const total = rows[0] ? Number(rows[0].total) : await this.count(where, params);
    return { items: rows.map(toItem), page, pageSize: CUSTOMERS_PAGE_SIZE, total };
  }

  // Una página sin filas no trae el total en sus filas: se cuenta aparte.
  private async count(where: string, params: string[]): Promise<number> {
    const [row]: { n: string }[] = await this.dataSource.query(
      `SELECT count(*) AS n FROM customers c ${where}`,
      params
    );
    return Number(row?.n ?? 0);
  }
}
