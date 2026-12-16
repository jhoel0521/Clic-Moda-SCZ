import type { VariantLookupPort } from '../application/ports/inventory.ports.js';
import type { VariantId } from '../domain/value-objects/ids.vo.js';

// Variantes conocidas para las pruebas: se registran a mano con su estado.
export class InMemoryVariantLookup implements VariantLookupPort {
  private readonly variants = new Map<string, { active: boolean }>();

  add(id: VariantId, active = true): void {
    this.variants.set(id.value, { active });
  }

  async lookup(id: VariantId): Promise<{ readonly active: boolean } | null> {
    return this.variants.get(id.value) ?? null;
  }
}
