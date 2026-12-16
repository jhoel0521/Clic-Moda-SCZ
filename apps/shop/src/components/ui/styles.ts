// Estilos compartidos de los controles de la tienda: un solo radio, borde, alto y foco para campos de texto,
// numéricos, desplegables, casillas y botones. Las piezas de esta carpeta (`Input`, `Select`, `Checkbox`,
// `Radio`, `Button`) los usan; la casilla, el radio y los botones se definen en `global.css`
// (`.ui-checkbox`, `.ui-radio`, `.btn`); las páginas no escriben estas clases sueltas.

// Caja de un campo: 48 px de alto (Fitts), borde `control` (3,9:1 sobre el fondo, WCAG 1.4.11) y el foco de la
// marca que ya pinta `global.css` para todo lo interactivo (borde de la marca para reforzarlo).
export const control =
  'min-h-12 rounded-xl border border-control bg-white px-3 text-base text-ink shadow-xs transition-colors hover:border-brand-dark focus-visible:border-brand-dark aria-[invalid=true]:border-danger';

// Botones: las clases `btn` y sus variantes se definen una vez en `global.css`; sirven igual en un `<button>` (pieza
// `Button`) que en un enlace con aspecto de botón (`<a class="btn btn-primary">`).
export const button = {
  primary: 'btn btn-primary',
  secondary: 'btn btn-secondary',
  outline: 'btn btn-outline',
  danger: 'btn btn-danger',
} as const;
export type ButtonVariant = keyof typeof button;
