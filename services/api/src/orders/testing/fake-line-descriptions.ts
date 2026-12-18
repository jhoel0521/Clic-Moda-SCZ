import { photoForColor } from '../application/support/photo-for-color.js';
import type {
  LineDescription,
  LineDescriptionsPort,
} from '../application/ports/line-descriptions.port.js';

// Una foto sembrada de un producto, tal como la guarda el catálogo.
export interface SeededPhoto {
  id: string;
  position: number;
  alt: string;
  revision: number;
  published: boolean;
  deleted: boolean;
  color: string | null;
}

export interface SeededVariant {
  variantId: string;
  productName: string;
  slug: string;
  size: string;
  color: string | null;
  photos: SeededPhoto[];
}

// Fake del puerto: la prueba siembra cada variante con `set`; la foto principal es la de menor
// posición que no está borrada y está publicada, elegida con `photoForColor` según el color de la variante.
export class FakeLineDescriptions implements LineDescriptionsPort {
  private readonly byVariant = new Map<string, SeededVariant>();

  set(variant: SeededVariant): void {
    this.byVariant.set(variant.variantId, { ...variant, photos: [...variant.photos] });
  }

  async describe(variantIds: readonly string[]): Promise<Map<string, LineDescription>> {
    const found = new Map<string, LineDescription>();
    for (const id of variantIds) {
      const variant = this.byVariant.get(id);
      if (variant) found.set(id, describeVariant(variant));
    }
    return found;
  }
}

function describeVariant(variant: SeededVariant): LineDescription {
  const { variantId, productName, slug, size, color } = variant;
  const published = variant.photos
    .filter((photo) => photo.published && !photo.deleted)
    .sort((a, b) => a.position - b.position);
  const shown = photoForColor(published, color);
  const photo = shown ? { id: shown.id, revision: shown.revision, alt: shown.alt } : null;
  return { variantId, productName, slug, size, color, photo };
}
