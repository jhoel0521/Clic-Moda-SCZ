import { useCallback, useState } from 'react';

// Estilos comunes de las listas flotantes (desplegable, lista con buscador y menú): mismo borde, sombra,
// radio y animación. La animación (opacidad y escala) se apaga con «reducir movimiento» desde global.css.
const POPUP_BASE =
  'z-50 max-h-(--available-height) max-w-(--available-width) min-w-52 origin-(--transform-origin) overflow-y-auto overscroll-contain rounded-xl border border-line bg-surface text-text shadow-popover outline-none transition-[opacity,scale] duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0';

// Desplegable: del ancho del campo. Con buscador: sin relleno propio (el buscador y la lista lo llevan).
export const POPUP = `${POPUP_BASE} w-(--anchor-width) p-1.5`;
export const POPUP_SEARCH = `${POPUP_BASE} w-(--anchor-width) flex flex-col p-0`;
// Menú de acciones: del ancho de su contenido.
export const POPUP_MENU = `${POPUP_BASE} w-auto p-1.5`;

// Opción de una lista: 48 px en pantallas táctiles (Fitts), 44 px con puntero fino.
const ITEM_BASE =
  'relative flex min-h-12 pointer-fine:min-h-11 cursor-default items-center gap-3 rounded-md py-2 pl-3 text-base outline-none select-none data-disabled:cursor-not-allowed data-disabled:opacity-50 data-selected:font-semibold';
const HIGHLIGHT = 'data-highlighted:bg-tint data-highlighted:text-action';
const HIGHLIGHT_DANGER = 'text-danger data-highlighted:bg-danger-soft';

// Opción con marca de elegida a la derecha (deja sitio a la marca); en el menú no hay marca.
export const ITEM = `${ITEM_BASE} ${HIGHLIGHT} pr-10`;
export const ITEM_MENU = `${ITEM_BASE} ${HIGHLIGHT} pr-3`;
export const ITEM_MENU_DANGER = `${ITEM_BASE} ${HIGHLIGHT_DANGER} pr-3`;

// El portal de Base UI monta la lista en `body`, que queda inerte bajo un <dialog> modal. Dentro de un diálogo
// se monta en el propio <dialog>; fuera, en `body`.
export function useDialogContainer() {
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const ref = useCallback((el: HTMLElement | null) => setContainer(el?.closest('dialog') ?? null), []);
  return { container, ref };
}
