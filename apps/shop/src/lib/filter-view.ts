// Una opción de filtro tal como se dibuja: su valor en la URL, su texto, su cantidad y si está marcada.
export interface FilterOptionView {
  value: string;
  label: string;
  count: number;
  checked: boolean;
  /** Nombre del color para la muestra. */
  swatch?: string;
}
