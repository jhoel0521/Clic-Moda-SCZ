import {
  DuplicatePhotoError,
  InvalidPhotoError,
  TooManyPhotosError,
} from '../errors/catalog.errors.js';
import { MAX_PHOTOS, PhotoRef, ProductPhoto, ProductPhotos } from './product-photos.vo.js';

const id = (n: number): string => `0a1b2c3d-0000-4000-8000-${String(n).padStart(12, '0')}`;
const refs = (count: number): ProductPhoto[] =>
  Array.from({ length: count }, (_, i) => ProductPhoto.of(id(i + 1)));

describe('PhotoRef', () => {
  it('acepta un UUID y rechaza lo demás', () => {
    expect(PhotoRef.of(id(1)).value).toBe(id(1));
    expect(() => PhotoRef.of('abc')).toThrow(InvalidPhotoError);
  });
});

describe('ProductPhoto', () => {
  it('acepta un UUID y rechaza lo demás', () => {
    expect(ProductPhoto.of(id(1)).mediaId).toBe(id(1));
    expect(() => ProductPhoto.of('abc')).toThrow(InvalidPhotoError);
  });

  it('sin color vale para todos los colores y un color en blanco cuenta como sin color', () => {
    expect(ProductPhoto.of(id(1)).color).toBeNull();
    expect(ProductPhoto.of(id(1), '  ').color).toBeNull();
  });

  it('guarda el color sin espacios al borde y se compara por valor', () => {
    expect(ProductPhoto.of(id(1), ' Beige ').color).toBe('Beige');
    expect(ProductPhoto.of(id(1), 'Beige').equals(ProductPhoto.of(id(1), 'Beige'))).toBe(true);
    expect(ProductPhoto.of(id(1), 'Beige').equals(ProductPhoto.of(id(1)))).toBe(false);
  });
});

describe('ProductPhotos: orden y principal', () => {
  it('conserva el orden y la primera es la principal', () => {
    const photos = ProductPhotos.of(refs(3));

    expect(photos.ids).toEqual([id(1), id(2), id(3)]);
    expect(photos.main?.mediaId).toBe(id(1));
  });

  it('sin fotos no hay principal', () => {
    expect(ProductPhotos.empty().main).toBeNull();
    expect(ProductPhotos.of([]).ids).toEqual([]);
  });
});

describe('ProductPhotos: límites', () => {
  it('acepta 8 y rechaza 9', () => {
    expect(ProductPhotos.of(refs(MAX_PHOTOS)).ids).toHaveLength(8);
    expect(() => ProductPhotos.of(refs(MAX_PHOTOS + 1))).toThrow(TooManyPhotosError);
  });

  it('rechaza la misma foto dos veces', () => {
    expect(() =>
      ProductPhotos.of([ProductPhoto.of(id(1)), ProductPhoto.of(id(1), 'Negro')])
    ).toThrow(DuplicatePhotoError);
  });

  it('el máximo se informa en el mensaje', () => {
    expect(() => ProductPhotos.of(refs(9))).toThrow('máximo 8');
  });
});
