import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import type { AccountsHarness } from '../../src/accounts/testing/customer-accounts.contract.js';
import type { CustomerAccountsRepository } from '../../src/accounts/domain/customer-accounts.repository.port.js';
import { insertVariant } from '../inventory/inventory-sql.js';
import { assertTestDatabase } from '../support/db.js';

const ACCOUNT_TABLES = [
  'customer_accounts',
  'customer_sessions',
  'customer_oidc_logins',
  'customer_password_resets',
  'customer_wishlist_items',
  'customer_carts',
];

// Vacía solo las tablas de cuentas (y lo que cuelga de ellas por clave foránea).
export async function truncateAccounts(db: DataSource): Promise<void> {
  await assertTestDatabase(db);
  await db.query(`TRUNCATE ${ACCOUNT_TABLES.map((t) => `"${t}"`).join(', ')} CASCADE`);
}

// Una sesión de mentira (fila de `customer_sessions`) de la cuenta.
export async function insertSession(db: DataSource, accountId: string): Promise<void> {
  await db.query(
    `INSERT INTO customer_sessions (id, user_id, created_at, expires_at, last_active_at)
     VALUES ($1, $2, now(), now() + interval '30 days', now())`,
    [randomUUID(), accountId]
  );
}

export interface ResetSeed {
  tokenHash?: string;
  used?: boolean;
  expiresAt?: Date;
}

// Un enlace de contraseña de la cuenta; devuelve el hash de su token.
export async function insertReset(
  db: DataSource,
  accountId: string,
  seed: ResetSeed = {}
): Promise<string> {
  const tokenHash = seed.tokenHash ?? randomUUID().replaceAll('-', '').padEnd(64, 'a');
  await db.query(
    `INSERT INTO customer_password_resets
       (id, token_hash, account_id, created_by, expires_at, used_at, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, now())`,
    [
      randomUUID(),
      tokenHash,
      accountId,
      randomUUID(),
      seed.expiresAt ?? new Date(Date.now() + 3_600_000),
      seed.used ? new Date() : null,
    ]
  );
  return tokenHash;
}

export async function countRows(db: DataSource, table: string, column: string, id: string) {
  const rows: { n: number }[] = await db.query(
    `SELECT count(*)::int AS n FROM ${table} WHERE ${column} = $1`,
    [id]
  );
  return rows[0].n;
}

// El arnés del contrato de cuentas sobre Postgres.
export function accountsHarness(db: DataSource, repo: CustomerAccountsRepository): AccountsHarness {
  return {
    repo,
    seedSession: (id) => insertSession(db, id),
    seedReset: async (id) => {
      await insertReset(db, id);
    },
    sessionCount: (id) => countRows(db, 'customer_sessions', 'user_id', id),
    unusedResetCount: async (id) => {
      const rows: { n: number }[] = await db.query(
        'SELECT count(*)::int AS n FROM customer_password_resets WHERE account_id = $1 AND used_at IS NULL',
        [id]
      );
      return rows[0].n;
    },
  };
}

// Un producto del catálogo público: con una variante activa y stock, el `slug` dado y publicado o no.
// Devuelve el id del producto.
export async function insertListedProduct(
  db: DataSource,
  input: { slug: string; published?: boolean }
): Promise<string> {
  const name = `Producto ${input.slug}`;
  const variant = await insertVariant(db, { productName: name, sku: `SKU-${input.slug}` });
  await db.query('INSERT INTO stock_levels (variant_id, on_hand) VALUES ($1, 5)', [variant.value]);
  // Un UPDATE … RETURNING devuelve `[filas, cantidad]` en TypeORM: se lee con un SELECT aparte.
  await db.query('UPDATE products SET slug = $2, active = $3 WHERE name = $1', [
    name,
    input.slug,
    input.published ?? true,
  ]);
  const rows: { id: string }[] = await db.query('SELECT id FROM products WHERE name = $1', [name]);
  return rows[0]?.id as string;
}

// Guarda un producto en la lista de la cuenta directo en la tabla, con la hora dada.
export async function insertWishlistItem(
  db: DataSource,
  accountId: string,
  productId: string,
  createdAt: Date = new Date()
): Promise<void> {
  await db.query(
    'INSERT INTO customer_wishlist_items (account_id, product_id, created_at) VALUES ($1, $2, $3)',
    [accountId, productId, createdAt]
  );
}
