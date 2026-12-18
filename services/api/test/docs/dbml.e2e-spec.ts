import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DataSource } from 'typeorm';
import { newDataSource } from '../inventory/legacy-migrations.js';

// docs/database.dbml documenta las tablas de la base: esta prueba falla si una columna de estas tablas
// está en la base y no en el archivo, o al revés (D12, último párrafo).
const TABLES = [
  'staff_sessions',
  'product_photos',
  'stock_commands',
  'stock_reservations',
  'customers',
  'orders',
  'order_lines',
  'order_delivery_log',
  'order_refunds',
  'order_refund_lines',
  'carts',
  'customer_accounts',
  'customer_sessions',
  'customer_oidc_logins',
  'customer_password_resets',
  'customer_wishlist_items',
  'customer_carts',
  'conversations',
  'chat_attachments',
  'conversation_messages',
  'channel_settings',
  'simulator_deliveries',
  'agent_runs',
  'agent_model_calls',
  'agent_tool_calls',
  'agent_texts',
  'retention_runs',
];
const DBML = join(process.cwd(), '..', '..', 'docs', 'database.dbml');

let db: DataSource;

beforeAll(async () => {
  db = await newDataSource();
});

afterAll(async () => {
  await db.destroy();
});

// Cuenta llaves sin mirar lo que va entre comillas o acentos graves (las notas pueden llevarlas).
function braceDelta(line: string): number {
  const bare = line.replace(/'[^']*'|`[^`]*`/g, '');
  return (bare.match(/\{/g)?.length ?? 0) - (bare.match(/\}/g)?.length ?? 0);
}

const isColumnLine = (line: string): boolean => {
  const text = line.trim();
  return text !== '' && !text.startsWith('Note:') && !text.startsWith('//');
};

function blockOf(lines: string[], start: number): string[] {
  const body: string[] = [];
  let depth = braceDelta(lines[start]);
  for (let i = start + 1; depth > 0 && i < lines.length; i++) {
    const before = depth;
    depth += braceDelta(lines[i]);
    // Solo cuentan las líneas del primer nivel que no abren ni cierran un bloque (`Indexes {` se salta entero).
    if (before === 1 && depth === 1 && isColumnLine(lines[i])) body.push(lines[i]);
  }
  return body;
}

function dbmlColumns(table: string): string[] {
  const lines = readFileSync(DBML, 'utf8').split(/\r?\n/);
  const start = lines.findIndex((line) => new RegExp(`^Table ${table} \\{`).test(line));
  if (start < 0) throw new Error(`database.dbml no tiene la tabla ${table}`);
  const names = blockOf(lines, start).map((line) => line.trim().match(/^[A-Za-z_][A-Za-z0-9_]*/));
  return names.flatMap((match) => (match ? [match[0]] : [])).sort();
}

async function dbColumns(table: string): Promise<string[]> {
  const rows: { column_name: string }[] = await db.query(
    'SELECT column_name FROM information_schema.columns WHERE table_name = $1',
    [table]
  );
  return rows.map((row) => row.column_name).sort();
}

describe('docs/database.dbml frente a la base', () => {
  it.each(TABLES)('las columnas de %s coinciden', async (table) => {
    const real = await dbColumns(table);
    expect(real.length).toBeGreaterThan(0);
    expect(dbmlColumns(table)).toEqual(real);
  });
});
