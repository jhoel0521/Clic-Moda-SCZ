// Puerto de repositorio de la lista de deseos: guarda ids de producto, nunca el `slug`.
export interface WishlistRepository {
  // Una sola sentencia sin bloqueo (`ON CONFLICT DO NOTHING`): guardar dos veces da 'ALREADY'.
  add(accountId: string, productId: string, now: Date): Promise<'ADDED' | 'ALREADY'>;
  // Quitar uno que no está no falla.
  remove(accountId: string, productId: string): Promise<void>;
  has(accountId: string, productId: string): Promise<boolean>;
  count(accountId: string): Promise<number>;
  // Ids de producto del último guardado al primero.
  list(accountId: string): Promise<string[]>;
}

export const WISHLIST_REPOSITORY = Symbol('WishlistRepository');
