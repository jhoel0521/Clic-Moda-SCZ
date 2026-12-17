import { randomUUID } from 'node:crypto';
import type { LineDescriptionsPort } from '../application/ports/line-descriptions.port.js';

export interface PhotoSpec {
  position: number;
  alt: string;
  revision: number;
  published: boolean;
  // La imagen se borró: la foto del producto queda sin su imagen.
  deleted?: boolean;
  // El color de la foto (nulo o ausente = vale para todos los colores).
  color?: string | null;
}

// Cómo es la variante que la prueba da de alta: por defecto, activa, de un producto activo y sin fotos.
export interface DescribedVariantSpec {
  productName: string;
  slug: string;
  size: string;
  color: string | null;
  productActive?: boolean;
  variantActive?: boolean;
  photos?: PhotoSpec[];
}

// El mundo del contrato: el puerto y la forma de dar de alta una variante; `seed` devuelve su id.
export interface LineDescriptionsWorld {
  port: LineDescriptionsPort;
  seed(input: DescribedVariantSpec): Promise<string>;
}
type Factory = () => Promise<LineDescriptionsWorld> | LineDescriptionsWorld;

const SANDALIA: DescribedVariantSpec = {
  productName: 'Sandalia Mia',
  slug: 'sandalia-mia',
  size: '37',
  color: 'Beige',
};

function seedCases(make: Factory): void {
  it('siembra y describe una variante', async () => {
    const world = await make();
    const id = await world.seed(SANDALIA);
    const found = (await world.port.describe([id])).get(id);

    expect(found).toEqual({
      variantId: id,
      productName: 'Sandalia Mia',
      slug: 'sandalia-mia',
      size: '37',
      color: 'Beige',
      photo: null,
    });
  });
}

function unknownCases(make: Factory): void {
  it('un id desconocido y uno que no es uuid no están en el mapa', async () => {
    const world = await make();
    const known = await world.seed(SANDALIA);
    const found = await world.port.describe([known, randomUUID(), 'no-es-uuid']);

    expect([...found.keys()]).toEqual([known]);
  });
}

function batchCases(make: Factory): void {
  it('describe un lote de 3 variantes de 2 productos', async () => {
    const world = await make();
    const other = { ...SANDALIA, productName: 'Bota Sol', slug: 'bota-sol' };
    const ids = [
      await world.seed(SANDALIA),
      await world.seed({ ...SANDALIA, size: '38' }),
      await world.seed(other),
    ];
    const found = await world.port.describe(ids);

    expect(ids.map((id) => found.get(id)?.productName)).toEqual([
      'Sandalia Mia',
      'Sandalia Mia',
      'Bota Sol',
    ]);
  });
}

const photo = (position: number, extra: Partial<PhotoSpec> = {}): PhotoSpec => ({
  position,
  alt: `foto ${position}`,
  revision: position + 1,
  published: true,
  ...extra,
});

function photoCases(make: Factory): void {
  it('OD «First photo was deleted»: sale la de la posición 1', async () => {
    const world = await make();
    const photos = [photo(0, { deleted: true }), photo(1)];
    const id = await world.seed({ ...SANDALIA, photos });
    const found = (await world.port.describe([id])).get(id);

    expect(found?.photo).toEqual({ id: expect.any(String), revision: 2, alt: 'foto 1' });
  });

  it('una foto no publicada en la posición 0 cede a la 1', async () => {
    const world = await make();
    const id = await world.seed({
      ...SANDALIA,
      photos: [photo(0, { published: false }), photo(1)],
    });

    expect((await world.port.describe([id])).get(id)?.photo?.alt).toBe('foto 1');
  });
}

// El nombre de la foto que sale para una variante «Beige» con esas fotos.
async function altFor(make: Factory, photos: PhotoSpec[]): Promise<string | undefined> {
  const world = await make();
  const id = await world.seed({ ...SANDALIA, photos });
  return (await world.port.describe([id])).get(id)?.photo?.alt;
}

function colorCases(make: Factory): void {
  it('OD «Photo of the ordered color»: sale la Beige aunque no sea la principal', async () => {
    const photos = [photo(0, { color: 'Negro' }), photo(1, { color: 'beige' })];

    expect(await altFor(make, photos)).toBe('foto 1');
  });

  it('OD «Color without its own photo»: sale la primera sin color', async () => {
    const photos = [photo(0, { color: 'Negro' }), photo(1), photo(2, { color: 'Rojo' })];

    expect(await altFor(make, photos)).toBe('foto 1');
  });

  it('una foto del color pedido que no está publicada no cuenta', async () => {
    const photos = [photo(0), photo(1, { color: 'Beige', published: false })];

    expect(await altFor(make, photos)).toBe('foto 0');
  });
}

function absentCases(make: Factory): void {
  it('OD «Product without photos»: tiene la foto nula y el resto completo', async () => {
    const world = await make();
    const id = await world.seed({ ...SANDALIA, photos: [] });
    const found = (await world.port.describe([id])).get(id);

    expect(found).toMatchObject({ productName: 'Sandalia Mia', size: '37', photo: null });
  });

  it('un producto inactivo sigue descrito con su nombre, talla y color', async () => {
    const world = await make();
    const inactive = await world.seed({ ...SANDALIA, productActive: false, variantActive: false });
    const found = (await world.port.describe([inactive])).get(inactive);

    expect(found).toMatchObject({ productName: 'Sandalia Mia', size: '37', color: 'Beige' });
  });
}

// Contrato del puerto LineDescriptionsPort: lo cumplen el fake y `SqlLineDescriptions` con Postgres.
export function lineDescriptionsContract(label: string, make: Factory): void {
  describe(`LineDescriptionsPort (${label})`, () => {
    seedCases(make);
    unknownCases(make);
    batchCases(make);
    photoCases(make);
    colorCases(make);
    absentCases(make);
  });
}
