// El catálogo fijo de los casos de prueba del agente (D12): datos puros, sin importar nada, para que los
// fakes de `src/` y las pruebas con Postgres de `test/` lean los mismos. Ningún nombre, precio ni código
// lleva «7123» ni una palabra del nombre de las clientas de los casos.

export interface CatalogVariantData {
  readonly sku: string;
  readonly size: string;
  readonly color: string;
  readonly priceCents: number;
  // Unidades en mano: de 1 a 3 la disponibilidad es `low`, de 4 en adelante `in_stock`, 0 es `out`.
  readonly onHand: number;
}

export interface CatalogProductData {
  readonly slug: string;
  readonly name: string;
  readonly category: string;
  readonly variants: readonly CatalogVariantData[];
}

const variant = (sku: string, size: string, color: string, priceCents: number, onHand: number) => ({
  ...{ sku, size, color, priceCents, onHand },
});

export const CATALOG_PRODUCTS: readonly CatalogProductData[] = [
  {
    slug: 'bota-andes',
    name: 'Bota Andes',
    category: 'Botas',
    variants: [
      variant('AND-36-NEG', '36', 'Negro', 34990, 6),
      variant('AND-37-NEG', '37', 'Negro', 34990, 2),
      variant('AND-38-NEG', '38', 'Negro', 34990, 0),
    ],
  },
  {
    slug: 'botin-illimani',
    name: 'Botín Illimani',
    category: 'Botines',
    variants: [
      variant('ILL-37-CAF', '37', 'Café', 28000, 5),
      variant('ILL-38-CAF', '38', 'Café', 28000, 4),
      variant('ILL-39-CAF', '39', 'Café', 28000, 1),
    ],
  },
  {
    slug: 'sandalia-titicaca',
    name: 'Sandalia Titicaca',
    category: 'Sandalias',
    variants: [
      variant('TIT-36-BEI', '36', 'Beige', 18950, 8),
      variant('TIT-37-BEI', '37', 'Beige', 18950, 8),
      variant('TIT-38-BEI', '38', 'Beige', 18950, 8),
    ],
  },
];

// Los contactos de los casos. `OWNER` es la dueña de los pedidos; `OTHER`, de otro teléfono.
export const OWNER = { phone: '+59171234567', name: 'Ana López' } as const;
export const OTHER = { phone: '+59170000002', name: 'Rosa Mamani' } as const;
export const THIRD = { phone: '+59170000003', name: 'Carla Quispe' } as const;

export interface CatalogOrderData {
  readonly code: string;
  readonly phone: string;
  readonly status: string;
  // Las líneas por SKU y unidades; el nombre, la talla y el precio salen del catálogo.
  readonly lines: readonly { readonly sku: string; readonly units: number }[];
}

// `A-0001` es de `OWNER` y está apartado; `A-0002` es de otro teléfono.
export const CATALOG_ORDERS: readonly CatalogOrderData[] = [
  {
    code: 'A-0001',
    phone: OWNER.phone,
    status: 'RESERVED',
    lines: [{ sku: 'AND-36-NEG', units: 1 }],
  },
  { code: 'A-0002', phone: OTHER.phone, status: 'PAID', lines: [{ sku: 'TIT-37-BEI', units: 1 }] },
];

// El código de un carrito vigente con una línea.
export const CART_CODE = 'K7M2Q9XA';
export const CART_LINES: readonly { readonly sku: string; readonly units: number }[] = [
  { sku: 'ILL-37-CAF', units: 1 },
];

// Los precios y los montos en el formato de las herramientas.
export const priceText = (cents: number): string => (cents / 100).toFixed(2);
