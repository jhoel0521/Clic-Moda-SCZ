// Lo que una línea de pedido muestra de su variante: el producto, la talla, el color y la foto
// principal (D9 «Descripción de las líneas»).
export interface LineDescription {
  variantId: string;
  productName: string;
  slug: string;
  size: string;
  color: string | null;
  // La foto de menor posición cuya imagen existe y está publicada; nula si no hay ninguna.
  photo: { id: string; revision: number; alt: string } | null;
}

// Lectura de solo lectura, en una sola consulta para todo el lote. Describe también variantes y
// productos inactivos, porque un pedido viejo sigue mostrándose. Lo implementa `SqlLineDescriptions`.
export interface LineDescriptionsPort {
  // Un id desconocido o que no es uuid no está en el mapa.
  describe(variantIds: readonly string[]): Promise<Map<string, LineDescription>>;
}

export const LINE_DESCRIPTIONS = Symbol('LineDescriptionsPort');
