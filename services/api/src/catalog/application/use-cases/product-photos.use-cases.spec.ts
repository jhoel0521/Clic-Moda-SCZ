import { FieldValidationError } from '../../../shared/domain/errors/domain.error.js';
import { ProductNotFoundError, TooManyPhotosError } from '../../domain/errors/catalog.errors.js';
import { FakeMediaReferences } from '../../testing/fake-media-references.js';
import { InMemoryCategoriesRepository } from '../../testing/in-memory-categories.repository.js';
import { InMemoryProductsRepository } from '../../testing/in-memory-products.repository.js';
import { CreateCategoryCommand } from '../dtos/category.dtos.js';
import {
  GetProductQuery,
  RegisterProductCommand,
  SetProductPhotosCommand,
} from '../dtos/product.dtos.js';
import { CreateCategoryUseCase } from './create-category.use-case.js';
import { GetProductUseCase } from './get-product.use-case.js';
import { RegisterProductUseCase } from './register-product.use-case.js';
import { SetProductPhotosUseCase } from './set-product-photos.use-case.js';

const id = (n: number): string => `0a1b2c3d-0000-4000-8000-${String(n).padStart(12, '0')}`;
const plain = (...ns: number[]) => ns.map((n) => ({ mediaId: id(n), color: null }));

async function newProduct(
  categories: InMemoryCategoriesRepository,
  products: InMemoryProductsRepository,
  colors: string[]
) {
  const category = await new CreateCategoryUseCase(categories).execute(
    new CreateCategoryCommand('Botas')
  );
  const variants = (colors.length ? colors : ['Negro']).map((color, i) => ({
    size: String(38 + i),
    color,
    price: '100',
  }));
  return new RegisterProductUseCase(categories, products).execute(
    new RegisterProductCommand(category.id, 'Bota Andes', null, variants)
  );
}

async function setup(...colors: string[]) {
  const categories = new InMemoryCategoriesRepository();
  const products = new InMemoryProductsRepository();
  const media = new FakeMediaReferences();
  for (let n = 1; n <= 9; n++) media.add({ id: id(n), revision: 1, alt: `Foto ${String(n)}` });
  const product = await newProduct(categories, products, colors);
  return {
    media,
    productId: product.id,
    setPhotos: new SetProductPhotosUseCase(products, media),
    get: new GetProductUseCase(products, media),
  };
}

describe('SetProductPhotosUseCase: guardar', () => {
  it('guarda las fotos en orden y la primera es la principal', async () => {
    const { setPhotos, get, productId } = await setup();

    await setPhotos.execute(new SetProductPhotosCommand(productId, plain(3, 1, 2)));

    expect((await get.execute(new GetProductQuery(productId))).photos).toEqual(plain(3, 1, 2));
  });

  it('reordenar reemplaza la lista y quitar una foto la saca del producto', async () => {
    const { setPhotos, productId } = await setup();
    await setPhotos.execute(new SetProductPhotosCommand(productId, plain(1, 2, 3)));

    const result = await setPhotos.execute(new SetProductPhotosCommand(productId, plain(3, 1)));

    expect(result.photos).toEqual(plain(3, 1));
  });

  it('un producto sin fotos es válido', async () => {
    const { setPhotos, productId } = await setup();

    expect((await setPhotos.execute(new SetProductPhotosCommand(productId, []))).photos).toEqual(
      []
    );
  });
});

describe('SetProductPhotosUseCase: rechazos', () => {
  it('una imagen que no existe se rechaza diciendo cuál y no cambia nada', async () => {
    const { setPhotos, get, productId } = await setup();
    await setPhotos.execute(new SetProductPhotosCommand(productId, plain(1)));

    const error = await setPhotos
      .execute(new SetProductPhotosCommand(productId, plain(2, 99)))
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(FieldValidationError);
    expect((error as FieldValidationError).issues).toEqual([
      { field: 'photos.1', message: 'La imagen no existe o no está publicada' },
    ]);
    expect((await get.execute(new GetProductQuery(productId))).photos).toEqual(plain(1));
  });
});

describe('SetProductPhotosUseCase: límites', () => {
  it('rechaza 9 fotos y repetidas', async () => {
    const { setPhotos, productId } = await setup();
    const nine = plain(...Array.from({ length: 9 }, (_, i) => i + 1));

    await expect(setPhotos.execute(new SetProductPhotosCommand(productId, nine))).rejects.toThrow(
      TooManyPhotosError
    );
    await expect(
      setPhotos.execute(new SetProductPhotosCommand(productId, plain(1, 1)))
    ).rejects.toThrow('repetirse');
  });

  it('un producto que no existe da error', async () => {
    const { setPhotos } = await setup();

    await expect(setPhotos.execute(new SetProductPhotosCommand(id(50), plain(1)))).rejects.toThrow(
      ProductNotFoundError
    );
  });
});

describe('GetProductUseCase: imagen borrada', () => {
  it('omite la foto cuya imagen se borró y la siguiente pasa a ser la principal', async () => {
    const { setPhotos, get, media, productId } = await setup();
    await setPhotos.execute(new SetProductPhotosCommand(productId, plain(1, 2, 3)));

    media.remove(id(1));

    expect((await get.execute(new GetProductQuery(productId))).photos).toEqual(plain(2, 3));
  });
});

describe('PP «Photos with colors»', () => {
  it('guarda cada foto con su color y la que no lo tiene queda sin color', async () => {
    const { setPhotos, get, productId } = await setup('Negro', 'Beige');
    const photos = [
      { mediaId: id(1), color: 'Negro' },
      { mediaId: id(2), color: 'Beige' },
      { mediaId: id(3) },
    ];

    await setPhotos.execute(new SetProductPhotosCommand(productId, photos));

    expect((await get.execute(new GetProductQuery(productId))).photos).toEqual([
      { mediaId: id(1), color: 'Negro' },
      { mediaId: id(2), color: 'Beige' },
      { mediaId: id(3), color: null },
    ]);
  });

  it('varias fotos pueden llevar el mismo color y «beige» queda como «Beige»', async () => {
    const { setPhotos, productId } = await setup('Beige');
    const photos = ['beige', ' BEIGE'].map((color, i) => ({ mediaId: id(i + 1), color }));

    const result = await setPhotos.execute(new SetProductPhotosCommand(productId, photos));

    expect(result.photos.map((photo) => photo.color)).toEqual(['Beige', 'Beige']);
  });
});

describe('PP «Color of another product»', () => {
  it('un color que el producto no tiene da error en photos.<posición>.color y no cambia nada', async () => {
    const { setPhotos, get, productId } = await setup();
    await setPhotos.execute(new SetProductPhotosCommand(productId, plain(1)));

    const error = await setPhotos
      .execute(
        new SetProductPhotosCommand(productId, [
          { mediaId: id(2) },
          { mediaId: id(3), color: 'Rojo' },
        ])
      )
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(FieldValidationError);
    expect((error as FieldValidationError).issues).toEqual([
      { field: 'photos.1.color', message: 'Ese color no es de este producto' },
    ]);
    expect((await get.execute(new GetProductQuery(productId))).photos).toEqual(plain(1));
  });
});
