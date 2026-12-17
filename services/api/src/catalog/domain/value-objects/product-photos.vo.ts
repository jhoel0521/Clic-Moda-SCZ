import { UuidValueObject } from '../../../shared/domain/uuid-value-object.js';
import { ValueObject } from '../../../shared/domain/value-object.js';
import {
  DuplicatePhotoError,
  InvalidPhotoError,
  TooManyPhotosError,
} from '../errors/catalog.errors.js';

export const MAX_PHOTOS = 8;

// Referencia a una imagen del módulo de medios: solo su identificador (el catálogo no conoce más).
export class PhotoRef extends UuidValueObject {
  static of(raw: string): PhotoRef {
    const value = UuidValueObject.parse(raw);
    if (!value) throw new InvalidPhotoError(raw);
    return new PhotoRef({ value });
  }
}

// Una foto del producto: la imagen y el color al que pertenece (nulo = vale para todos los colores). El color
// es el texto de una variante; que sea de este producto lo comprueba `Product.setPhotos`.
export class ProductPhoto extends ValueObject<{ ref: PhotoRef; color: string | null }> {
  static of(mediaId: string, color: string | null = null): ProductPhoto {
    const text = color?.trim() ?? '';
    return new ProductPhoto({ ref: PhotoRef.of(mediaId), color: text === '' ? null : text });
  }

  get ref(): PhotoRef {
    return this.props.ref;
  }

  get mediaId(): string {
    return this.props.ref.value;
  }

  get color(): string | null {
    return this.props.color;
  }
}

// Fotos de un producto: de 0 a 8, sin repetidos y en orden; la primera es la principal.
export class ProductPhotos extends ValueObject<{ refs: readonly ProductPhoto[] }> {
  static empty(): ProductPhotos {
    return new ProductPhotos({ refs: [] });
  }

  static of(refs: readonly ProductPhoto[]): ProductPhotos {
    if (refs.length > MAX_PHOTOS) throw new TooManyPhotosError(MAX_PHOTOS);
    if (new Set(refs.map((ref) => ref.mediaId)).size !== refs.length)
      throw new DuplicatePhotoError();
    return new ProductPhotos({ refs: [...refs] });
  }

  get refs(): readonly ProductPhoto[] {
    return this.props.refs;
  }

  get ids(): string[] {
    return this.props.refs.map((ref) => ref.mediaId);
  }

  get main(): ProductPhoto | null {
    return this.props.refs[0] ?? null;
  }
}
