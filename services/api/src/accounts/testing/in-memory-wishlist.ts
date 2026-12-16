import type { WishlistRepository } from '../domain/wishlist.repository.port.js';

interface Item {
  productId: string;
  at: Date;
  seq: number;
}

export class InMemoryWishlist implements WishlistRepository {
  private readonly items = new Map<string, Item[]>();
  private seq = 0;

  async add(accountId: string, productId: string, now: Date): Promise<'ADDED' | 'ALREADY'> {
    const mine = this.items.get(accountId) ?? [];
    if (mine.some((item) => item.productId === productId)) return 'ALREADY';
    this.items.set(accountId, [...mine, { productId, at: now, seq: ++this.seq }]);
    return 'ADDED';
  }

  async remove(accountId: string, productId: string): Promise<void> {
    const mine = this.items.get(accountId) ?? [];
    this.items.set(
      accountId,
      mine.filter((item) => item.productId !== productId)
    );
  }

  async has(accountId: string, productId: string): Promise<boolean> {
    return (this.items.get(accountId) ?? []).some((item) => item.productId === productId);
  }

  async count(accountId: string): Promise<number> {
    return (this.items.get(accountId) ?? []).length;
  }

  async list(accountId: string): Promise<string[]> {
    const mine = [...(this.items.get(accountId) ?? [])];
    mine.sort((a, b) => b.at.getTime() - a.at.getTime() || b.seq - a.seq);
    return mine.map((item) => item.productId);
  }
}
