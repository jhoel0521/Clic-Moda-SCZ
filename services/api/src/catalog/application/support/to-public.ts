import { aggregateAvailability, availabilityOf } from '../../domain/availability.js';
import { colorFamily } from '../../domain/color-family.js';
import type { PublishedProduct } from '../../domain/public-catalog.reader.port.js';
import type {
  PublicPhotoResult,
  PublicProductCardResult,
  PublicProductResult,
  PublicVariantResult,
} from '../dtos/public-catalog.dtos.js';
import type { MediaReference, MediaReferencesPort } from '../ports/media-references.port.js';

const photoOf = (ref: MediaReference, color: string | null): PublicPhotoResult => {
  const rev = String(ref.revision);
  return {
    alt: ref.alt,
    card: `/m/${ref.id}/card-${rev}.webp`,
    thumb: `/m/${ref.id}/thumb-${rev}.webp`,
    link: `/m/${ref.id}/link-${rev}.jpg`,
    color,
  };
};

// Fotos de varios productos con UNA sola consulta al módulo de imágenes (sin N+1). Una imagen borrada o no
// publicada se omite y la siguiente pasa a ser la principal.
export async function resolvePhotos(
  media: MediaReferencesPort,
  products: readonly PublishedProduct[]
): Promise<Map<string, PublicPhotoResult[]>> {
  const ids = [...new Set(products.flatMap((product) => product.photos.map((p) => p.mediaId)))];
  const alive = new Map((ids.length ? await media.findPublished(ids) : []).map((m) => [m.id, m]));
  return new Map(
    products.map((product) => [
      product.slug,
      product.photos.flatMap(({ mediaId, color }) => {
        const ref = alive.get(mediaId);
        return ref ? [photoOf(ref, color)] : [];
      }),
    ])
  );
}

const availabilityOfProduct = (product: PublishedProduct) =>
  aggregateAvailability(product.variants.map((variant) => availabilityOf(variant.available)));

const toVariants = (product: PublishedProduct): PublicVariantResult[] =>
  product.variants.map((variant) => ({
    size: variant.size,
    color: variant.color,
    sku: variant.sku,
    price: variant.price.toDecimal(),
    availability: availabilityOf(variant.available),
  }));

// La foto de la tarjeta: la principal o, si el listado se filtró por color, la primera cuyo color es de una de
// esas familias (las mismas que agrupan los colores del filtro). Sin ninguna, la principal.
export const cardPhoto = (
  photos: readonly PublicPhotoResult[],
  colorKeys: readonly string[]
): PublicPhotoResult | null => {
  const ofFilter = photos.find((photo) => colorKeys.includes(colorFamily(photo.color)?.key ?? ''));
  return ofFilter ?? photos[0] ?? null;
};

export const toCard = (
  product: PublishedProduct,
  photos: readonly PublicPhotoResult[],
  colorKeys: readonly string[] = []
): PublicProductCardResult => ({
  slug: product.slug,
  name: product.name,
  category: { name: product.categoryName, slug: product.categorySlug },
  price: product.price.toDecimal(),
  priceVaries: product.variants.some((variant) => variant.price.cents !== product.price.cents),
  availability: availabilityOfProduct(product),
  variants: toVariants(product),
  photo: cardPhoto(photos, colorKeys),
  updatedAt: product.updatedAt.toISOString(),
});

export const toDetail = (
  product: PublishedProduct,
  photos: readonly PublicPhotoResult[]
): PublicProductResult => {
  const { photo: _main, ...card } = toCard(product, photos);
  return {
    ...card,
    description: product.description,
    photos,
    variants: toVariants(product),
  };
};
