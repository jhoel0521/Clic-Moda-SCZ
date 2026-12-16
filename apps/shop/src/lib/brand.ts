// Nombre de la marca partido para el logotipo de texto: la primera palabra en tinta y el resto con el
// color de la marca ("Vera Shoes" → "Vera" + "Shoes"). Con una sola palabra no hay resto.
export function splitBrand(name: string): { lead: string; accent: string } {
  const [lead = '', ...rest] = name.trim().split(/\s+/);
  return { lead: lead, accent: rest.join(' ') };
}

// Con el nombre de la marca de origen y sin logo subido, la tienda muestra el logo fijo de Vera Shoes; si el Gerente
// escribe otro nombre (o sube su logo), se muestra el nombre escrito (o su logo) y no el logo fijo.
export const DEFAULT_BRAND_NAME = 'Vera Shoes';
export const usesFixedLogo = (name: string, uploadedLogo: unknown): boolean =>
  !uploadedLogo && name.trim() === DEFAULT_BRAND_NAME;
