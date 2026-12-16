# ux-check — panel «Cuentas» (customer-accounts, tareas 12.1 y 12.2)

- **Fecha**: 2026-12-15 · **Skill**: ux-check · **Versión del estándar**: 0.3.0
- **App / plataforma**: admin (web, uso en móvil) · **Stack**: astro + react + tailwind-v4
- **Método**: `scan.mjs --platform mobile` sobre `cuentas.astro`, `AccountsBoard.tsx`, `AdminLayout.astro`, `icons.ts` y `OrdersBoard.tsx` (pestañas con teclado), más lectura de código. No se renderizó: las pruebas y el navegador quedan para la prueba final.
- **Candidatos**: 1 del escáner (descartado: es una imagen ya existente de `OrdersBoard`, fuera del cambio); 3 hallazgos de lectura.

## Veredicto: LISTO

| Bloqueante | Mayor | Menor | Sugerencia | Sin verificar |
|---|---|---|---|---|
| 0 (1 corregido) | 0 (1 corregido) | 0 (2 corregidos) | 0 | 2 |

## Resumen
Un bloqueante corregido durante la revisión: «Borrar cuenta» era un botón relleno de rojo junto a «Validar WhatsApp», lo que competía con la acción principal (`primary-action-competition`). Ahora es un botón secundario con borde y texto de peligro, a 16 px de las otras acciones; el botón relleno queda solo dentro del diálogo de confirmación. Queda una nota mayor sobre el menú inferior con 7 enlaces.

## Hallazgos (todos corregidos)

### [M1] Menú inferior con 7 enlaces para el Gerente — Mayor, corregido
- **Dónde**: `apps/admin/src/layouts/AdminLayout.astro`, `apps/admin/src/lib/nav.ts`.
- **Evidencia**: a 360 px cada columna medía unos 51 px y «Configuración» no cabía.
- **Arreglo**: `splitNav(links, 5)` (función pura, con su prueba): con 5 enlaces o menos, todos como antes; con más, 4 a la vista por prioridad (Pedidos, Inventario, Categorías, Cuentas) y el resto dentro de «Más», un botón de 64 px de alto que abre un `<div popover>` nativo (Popover API, sin isla de React). «Más» lleva `aria-current="page"` si la página actual está dentro. El menú lateral de escritorio sigue mostrando todo. Despacho y Atención no ven «Más». Prueba de Playwright a 360 px en `e2e/cuentas.spec.ts`.

### [m1] Resultado de «Copiar» lejos del botón — Menor, corregido
- El propio botón dice «Copiado» (con marca) o «No se copió» durante 3 s, además de la región viva.

### [m2] Foco tras borrar — Menor, corregido
- Al cerrarse el diálogo tras borrar, el foco pasa al campo «Correo o WhatsApp».

## ✅ Qué cumple
- Controles de 48 px (`min-h-12`), 12 a 16 px entre acciones, 16 px entre «Borrar cuenta» y las demás (`fitts-spacing`).
- Etiqueta visible en el campo, error junto al campo (`role="alert"`), resultado en `aria-live="polite"`.
- Menú del teléfono: controles de 64 px (enlaces y «Más») y de 48 px (dentro de «Más»); la separación entre columnas no cambia.
- Sin desplazamiento horizontal: la dirección usa `break-all` y los botones van en columna.
- Estados: sin resultados, error de la búsqueda, error por cuenta, acción en curso (botones desactivados, una acción a la vez).
- Acción destructiva con confirmación que nombra el correo y dice qué pasa con los pedidos.
- Solo tokens del tema; sin valores literales. Pestañas de pedidos con flechas, Inicio y Fin y `tabindex` itinerante.
- ux-laws: Fitts ✅, Hick ✅ (3 acciones por cuenta, 7 enlaces), competencia de la acción principal ✅ tras el arreglo; Jakob ✅ (diálogo nativo, `wa.me`), Aesthetic ✅.

## ❔ Por verificar
- Posición del panel de «Más» sobre la barra inferior (sin captura).
- Alcance del pulgar de «Buscar» y de las acciones (sin captura).
- Contraste real de `border-danger`/`text-danger` sobre `bg-surface` (mismos tokens que el resto del panel).

## Deriva del estándar
Ninguna: no hay colores ni tamaños literales nuevos.

## Siguiente paso
Correr la prueba final de Playwright, que cubre 360 px. La posición del panel de «Más» (sobre la barra, con la zona segura) solo se confirma con captura.
