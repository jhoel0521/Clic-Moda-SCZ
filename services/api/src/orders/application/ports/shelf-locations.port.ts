// El estante de cada variante, por variante (D3). Lo lee el tablero y `DescribeStaffOrderUseCase`; no
// comparte puerto con `LineDescriptionsPort`, porque ese también alimenta la vista pública.
export interface ShelfLocationsPort {
  // Una entrada por cada variante pedida, repetida o no: el estante, o null si la variante no tiene fila
  // de stock, no tiene estante, no existe o su id no es un uuid. Una sola consulta para todo el lote.
  locate(variantIds: readonly string[]): Promise<Map<string, string | null>>;
}

export const SHELF_LOCATIONS = Symbol('ShelfLocationsPort');
