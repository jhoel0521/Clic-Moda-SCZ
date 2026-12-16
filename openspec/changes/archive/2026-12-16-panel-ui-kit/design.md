## Context

El panel es Astro con islas React y Tailwind v4. Las piezas compartidas estaban en `ui.tsx` (242 lineas) y el desplegable era un `<select>` nativo con una flecha dibujada. shadcn/ui ofrece las piezas como codigo propio (se copian al repositorio) sobre Base UI. La guia modern-web-guidance recomienda `<dialog>` nativo para dialogos y avisa que `appearance: base-select` no existe en Firefox: por eso el desplegable usa Base UI y el dialogo sigue nativo.

## Decisions

- **Codigo copiado, no dependencia.** La CLI de shadcn genera `src/components/ui/*.tsx`; se revisa y se adapta (tamanos de 48 px y 16 px, tokens propios, iconos propios). La CLI declaro un paquete `cn`; se reemplaza por `src/lib/utils.ts` con `clsx` y `tailwind-merge` (los dos paquetes de uso comun, versiones exactas).
- **Tema propio.** Las clases usan los tokens de `global.css` (`bg-surface`, `text-text`, `border-border`, `bg-tint`, `ring-action`...). No se importan variables de shadcn (`--primary`, `--muted`...): el nombre `muted` de shadcn es un fondo y el nuestro es un texto.
- **Iconos propios.** `src/lib/icons.ts` ya es estilo Lucide en linea; no se agrega `lucide-react`.
- **Importar cada pieza por su archivo** (`@/components/ui/select`), sin archivo barril: asi Base UI no entra a las islas que no lo usan.
- **Dialogo nativo.** `<dialog>` con `showModal()` (ya en `ConfirmDialog`, `MovementSheet`, `RejectDraftDialog`); no se carga el dialogo de Base UI.
- **Desplegable dentro de un dialogo.** El portal de Base UI monta la lista en `body`, que queda inerte bajo un dialogo modal; la lista se monta dentro del `<dialog>` mas cercano al disparador.
- **Valor vacio.** `SelectField` conserva `value: string` con `""` como «sin valor» (se convierte a `null` solo hacia Base UI) y el marcador de posicion («Todas», «Todos») es una opcion elegible. Con mas de 10 opciones usa la lista con buscador.
- **API del campo.** `onChange(event)` pasa a `onValueChange(value)`; es el unico cambio de contrato de los seis usos.
- **Tipografia.** Inter variable (solo el subconjunto latino) servida desde el propio panel; se evita depender de que este instalada.
- **Mensajes breves** propios (region `role="status"`), sin libreria.
- **Carpetas por area:** pedidos, casos, inventario, catalogo, clientas, configuracion, agente, imagenes, comunes.

## Risks / Trade-offs

- Base UI agrega JavaScript a las pantallas con desplegable; se mide antes y despues y se importa solo donde se usa.
- Las pruebas que usaban `selectOption` pasan a abrir el `combobox` y elegir la opcion.
- Mover archivos cambia rutas de importacion: se usa el alias `@/`.
