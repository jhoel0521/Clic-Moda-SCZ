# UX check — tienda, web-order-flow (tareas 9.3 a 9.11)

- **Fecha**: 2026-12-14 · **Skill**: ux-check · **Versión del estándar**: 0.3.0
- **Apps / plataformas**: shop / web (móvil primero) · **Stack**: astro + tailwind-v4
- **Método**: `scan.mjs --changed 64c1b5e apps/shop --platform mobile` (28 archivos), lectura de código y medidas parciales en navegador (Playwright, API de desarrollo en 10110 y tienda en 10112) · Candidatos: 1 confirmado / 0 reclasificados / 0 descartados

## Veredicto: LISTO CON NOTAS

| ❌ Bloqueante | 🟠 Mayor | 🟡 Menor | 💡 Sugerencia | ❔ No verificable |
|---|---|---|---|---|
| 0 | 0 | 2 | 1 | 2 |

## Resumen
El escáner no marcó nada (0 colores, tamaños de letra ni valores arbitrarios literales). Carrito, formulario de confirmar y página del pedido usan `min-h-12` en controles, etiquetas en todos los campos, errores junto al campo con `aria-describedby`, regiones `role="status"`/`role="alert"`, el estado del pedido en palabras y una sola acción principal por pantalla. Los textos de avisos y errores usan tuteo, frases cortas y dicen qué hacer; ninguno culpa a la clienta.

## Medidas en el navegador (parciales, con la API de desarrollo viva)
Se midió `document.documentElement.scrollWidth` y cada enlace y botón visible (los radios cuentan por su etiqueta; la tarjeta del catálogo cuenta entera por su enlace extendido; se excluyen los controles de las barras fijas contra los del contenido).

| Página | Ancho | scrollWidth | Control más bajo | Separación mínima |
|---|---|---|---|---|
| `/carrito` con 2 líneas | 360 | 360 | 44 px (logo) | 8 px (Pares / Cambiar) |
| `/carrito` con 2 líneas | 390 | 390 | 44 px (logo) | 8 px |
| `/pedido/<id>` (RESERVED) | 360 | 360 | 44 px | 8 px |
| `/pedido/<id>` | 390 | 390 | 44 px | 8 px |
| `/p/bota-andes` | 360 y 390 | 360 y 390 | 15 px (enlace de categoría, corregido: ahora `min-h-11`) | 8 px |
| `/catalogo` | 360 y 390 | 360 y 390 | 44 px | 8 px |

Medidas del 2026-12-15 (Chromium con `isMobile`, 360 y 390 px; `apps/shop/e2e/controls.spec.ts` con la API real y una página de pruebas con API simulada para los estados que la API real no produce a voluntad):

| Página | scrollWidth | Controles de menos de 44 px | Vecinos a menos de 8 px |
|---|---|---|---|
| `/pedido/<id>` apartado, pagado y cancelado (API real, recojo) | = ancho | ninguno | ninguno |
| `/pedido/<id>` reservando, apartado, confirmando, pagado (por preparar, preparado, entregado), vencido, rechazado y cancelado, en recojo y envío (API simulada), con y sin número de WhatsApp | = ancho | ninguno | ninguno |
| `/p/<slug>` con un nombre de 60 caracteres, con y sin talla elegida | = ancho | ninguno | ninguno |
| `/catalogo` | = ancho | ninguno | ninguno |

Hallazgo de esta medida, corregido: en la cabecera, la lupa y «Cuenta» estaban a 4 px (`gap-1`); ahora `gap-2` (8 px). El enlace de categoría del detalle quedó en 44 px.

## Hallazgos
### [M1] Enlace de categoría del detalle de 15 px de alto — menor (corregido)
- **Dónde**: `apps/shop/src/pages/p/[slug].astro` (enlace a `/catalogo?categoria=`). **Regla**: `touch-target-platform` · Fitts. Anterior a 9.9 pero dentro de SCP «Every control is large enough». **Fix**: `inline-flex min-h-11 items-center` (commit abe2c03).

### [M2] «Almacén» frente a «showroom» — menor (corregido en lo del change)
- La explicación del detalle decía «recojo en el almacén»; el formulario y la página del pedido dicen «showroom». Se unificó en `[slug].astro` y en `product-page.test.ts`.
- Pendiente de decisión del equipo: el glosario `.ux/standard/users.md` define Recojo como «en el almacén» y `contacto.astro` dice «recojo en el almacén» y «Almacén». Hay que decidir si el estándar y esa página pasan a «showroom» (ux-discover).

### [S1] Sugerencia — Peak-End
Con un pedido pagado la página dice «Pagado» y que el equipo escribirá; sirve, pero no hay un cierre más cálido. Opcional.

## ux-laws
- Fitts: ✅ controles de 44 px o más y 8 px entre vecinos en `/carrito` y `/pedido` (medido); detalle corregido. ❔ La acción principal de `/pedido` y `/carrito` queda en la zona media, no fija abajo.
- Hick: ✅ una acción principal por pantalla («Confirmar pedido», «Pagar por WhatsApp», «Agregar al carrito»); la consulta pasa a secundaria con borde. Formulario de 3 campos.
- Jakob ✅ · Miller ✅ (teléfono con ejemplo agrupado) · Peak-End ⚠️ S1 · Aesthetic ✅ (0 literales).

## ✅ Qué pasa
Tokens y marca sin valores literales; etiquetas y foco; estados vacío, error, agotado, límite y envío doble (`submit-once`); noindex y `no-store` en carrito y pedido; voz y tono de avisos de `/carrito` y `/pedido`.

## ❔ Por verificar
Solo en un teléfono real o con lector de pantalla: el tamaño del dedo sobre los controles y el orden en que un lector de pantalla recorre el estado del pedido. Las medidas con un producto de 60 caracteres y con los demás estados del pedido ya se hicieron (ver arriba).

## Deriva del estándar
Ninguna en colores o tokens. Vocabulario: ver M2.

## Siguiente paso
Ninguno pendiente en la tienda.
