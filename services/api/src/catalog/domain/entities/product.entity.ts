import {
  FieldValidationError,
  type FieldIssue,
} from '../../../shared/domain/errors/domain.error.js';
import {
  DuplicateSkuError,
  DuplicateVariantError,
  InvalidDescriptionError,
  ProductWithoutVariantsError,
  VariantNotFoundError,
} from '../errors/catalog.errors.js';
import { CategoryId, ProductId, VariantId } from '../value-objects/ids.vo.js';
import { ProductName, Slug } from '../value-objects/names.vo.js';
import { sameColor } from '../same-color.js';
import { ProductPhoto, ProductPhotos } from '../value-objects/product-photos.vo.js';
import { Sku } from '../value-objects/variant-attributes.vo.js';
import { Variant, VariantChanges, variantProps, VariantProps } from './variant.entity.js';

const MAX_DESCRIPTION = 2000;
const COLOR_NOT_OF_PRODUCT = 'Ese color no es de este producto';

export interface ProductProps {
  id: ProductId;
  categoryId: CategoryId;
  name: ProductName;
  // Identificador de URL: se fija al registrar y NO cambia al renombrar (los enlaces compartidos no se rompen).
  slug: Slug;
  // Fotos del módulo de imágenes, en orden (la primera es la principal).
  photos: ProductPhotos;
  description: string | null;
  active: boolean;
  variants: Variant[];
  createdAt: Date;
  updatedAt: Date;
}

export interface ProductDetails {
  categoryId?: CategoryId;
  name?: ProductName;
  description?: string | null;
}

// Solo las propiedades que el cambio indica; así un color explícitamente nulo sí se aplica.
const definedChanges = (changes: VariantChanges): Partial<VariantProps> => ({
  ...(changes.size && { size: changes.size }),
  ...(changes.color !== undefined && { color: changes.color }),
  ...(changes.price && { price: changes.price }),
});

// La escritura del color en las variantes: primero la idéntica y después la del mismo color (D12).
const writingOf = (variants: readonly Variant[], color: string): string | null => {
  const writings = variants.flatMap((variant) => (variant.color ? [variant.color.value] : []));
  return writings.find((w) => w === color) ?? writings.find((w) => sameColor(w, color)) ?? null;
};

const cleanDescription = (raw: string | null | undefined): string | null => {
  const value = raw?.trim() ?? '';
  if (value.length > MAX_DESCRIPTION) throw new InvalidDescriptionError();
  return value === '' ? null : value;
};

// Raíz del agregado: protege que haya al menos una variante y que ni el SKU ni la combinación
// talla/color se repitan dentro del producto. La unicidad global de SKU la garantiza la base.
export class Product {
  private constructor(private props: ProductProps) {}

  static register(
    input: { categoryId: CategoryId; name: ProductName; description?: string | null; slug?: Slug },
    variants: Variant[],
    now: Date = new Date()
  ): Product {
    const product = new Product({
      id: ProductId.generate(),
      categoryId: input.categoryId,
      name: input.name,
      slug: input.slug ?? Slug.fromTextOrDefault(input.name.value),
      photos: ProductPhotos.empty(),
      description: cleanDescription(input.description),
      active: true,
      variants: [],
      createdAt: now,
      updatedAt: now,
    });
    if (variants.length === 0) throw new ProductWithoutVariantsError();
    variants.forEach((variant) => product.addVariant(variant, now));
    return product;
  }

  static restore(props: ProductProps): Product {
    return new Product({ ...props, variants: [...props.variants] });
  }

  addVariant(variant: Variant, now: Date = new Date()): void {
    this.assertNoClash(variant);
    this.props = { ...this.props, variants: [...this.props.variants, variant], updatedAt: now };
  }

  changeVariant(id: VariantId, changes: VariantChanges, now: Date = new Date()): void {
    const variant = this.variant(id);
    this.assertNoClash(Variant.restore({ ...variantProps(variant), ...definedChanges(changes) }));
    const before = variant.color?.value ?? null;
    variant.change(changes);
    this.props = { ...this.props, photos: this.photosAfterRename(before, variant), updatedAt: now };
  }

  update(details: ProductDetails, now: Date = new Date()): void {
    this.props = {
      ...this.props,
      categoryId: details.categoryId ?? this.props.categoryId,
      name: details.name ?? this.props.name,
      description:
        details.description === undefined
          ? this.props.description
          : cleanDescription(details.description),
      updatedAt: now,
    };
  }

  // Reemplaza la lista completa de fotos (no hay cambios parciales). Cada color debe ser de una variante y
  // se guarda tal como lo escribe la variante; si alguno no lo es, no cambia nada.
  setPhotos(photos: ProductPhotos, now: Date = new Date()): void {
    const issues: FieldIssue[] = [];
    const resolved = photos.refs.map((photo, index) => {
      if (photo.color === null) return photo;
      const writing = writingOf(this.props.variants, photo.color);
      if (writing === null) {
        issues.push({ field: `photos.${String(index)}.color`, message: COLOR_NOT_OF_PRODUCT });
      }
      return ProductPhoto.of(photo.mediaId, writing);
    });
    if (issues.length) throw new FieldValidationError(issues);
    this.props = { ...this.props, photos: ProductPhotos.of(resolved), updatedAt: now };
  }

  setActive(active: boolean, now: Date = new Date()): void {
    this.props = { ...this.props, active, updatedAt: now };
  }

  variant(id: VariantId): Variant {
    const found = this.props.variants.find((candidate) => candidate.id.equals(id));
    if (!found) throw new VariantNotFoundError();
    return found;
  }

  // El SKU nuevo debe seguir siendo único dentro del producto (la unicidad global la da la base).
  changeVariantSku(id: VariantId, sku: Sku, now: Date = new Date()): void {
    const variant = this.variant(id);
    this.assertNoClash(Variant.restore({ ...variantProps(variant), sku }));
    variant.changeSku(sku);
    this.props = { ...this.props, updatedAt: now };
  }

  // Si la variante cambió de color y ninguna conserva el anterior, sus fotos pasan al color nuevo (o a ninguno);
  // si queda una del mismo color con otra escritura, toman esa escritura.
  private photosAfterRename(before: string | null, changed: Variant): ProductPhotos {
    const { photos, variants } = this.props;
    if (before === null) return photos;
    const renamed = photos.refs.map((photo) => {
      if (photo.color === null || !sameColor(photo.color, before)) return photo;
      const kept = writingOf(variants, photo.color);
      return ProductPhoto.of(photo.mediaId, kept ?? changed.color?.value ?? null);
    });
    return ProductPhotos.of(renamed);
  }

  private assertNoClash(candidate: Variant): void {
    for (const other of this.props.variants) {
      if (other.id.equals(candidate.id)) continue;
      if (other.sku.equals(candidate.sku)) throw new DuplicateSkuError(candidate.sku.value);
      const sameColor = (other.color?.value ?? null) === (candidate.color?.value ?? null);
      if (sameColor && other.size.equals(candidate.size)) {
        throw new DuplicateVariantError(candidate.size.value, candidate.color?.value ?? null);
      }
    }
  }

  get id(): ProductId {
    return this.props.id;
  }

  get categoryId(): CategoryId {
    return this.props.categoryId;
  }

  get name(): ProductName {
    return this.props.name;
  }

  get slug(): Slug {
    return this.props.slug;
  }

  get photos(): ProductPhotos {
    return this.props.photos;
  }

  get description(): string | null {
    return this.props.description;
  }

  get active(): boolean {
    return this.props.active;
  }

  get variants(): readonly Variant[] {
    return this.props.variants;
  }

  get createdAt(): Date {
    return this.props.createdAt;
  }

  get updatedAt(): Date {
    return this.props.updatedAt;
  }
}
