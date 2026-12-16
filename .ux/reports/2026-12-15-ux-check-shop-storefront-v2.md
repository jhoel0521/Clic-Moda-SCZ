# ux-check — tienda: shop-storefront-v2 (tareas 1.1 a 4.2) y privacy-retention (5.1 y 5.2)

- **Fecha**: 2026-12-15 · **Skill**: ux-check · **Versión del estándar**: 0.3.1
- **Apps / plataformas**: shop, web (móvil primero, 360 px) · **Stack**: astro + tailwind-v4
- **Método**: `scan.mjs` (12 archivos, `--platform mobile`) y lectura del código. Sin navegador: las medidas reales quedan para la prueba final. Candidatos: 1 descartado, 4 confirmados; repetido el 2026-12-15 sobre BentoTile, index.astro, privacidad.astro y sus pruebas.
- **Archivos**: `ProductCard`, `MasonryBlock`, `CatalogChunk`, `CatalogMore`, `BentoTile`, `catalogo.astro`, `catalogo/mas.astro`, `index.astro`, `privacidad.astro`, `contacto.astro`, `global.css`, `scripts/catalog-more.ts`.

## Veredicto: LISTO

| Bloqueante | Mayor | Menor | Sugerencia | No verificable |
|---|---|---|---|---|
| 0 | 0 | 0 | 2 | 5 |

## Resumen
No hay bloqueantes. El catálogo y la portada funcionan sin JavaScript. Todo control mide 48 px o más y tiene 8 px o más hasta su vecino. Los estados de carga, error y fin están cubiertos, y el anuncio es una sola región `role="status"`. El contraste del velo depende del color de marca configurado y queda para el navegador. /privacidad nombra los chats (whatsapp-channel 7.4).

## Hallazgos

### [N1] Valores literales de alto en la portada — resuelto
`min-h-[22rem] md:min-h-[26rem]` pasaron a la escala de espaciado de Tailwind 4 (`min-h-88 md:min-h-104`, el mismo alto). `global.css` no redefine `--spacing`.

### [N2] «Cómo comprar» enlazaba a `/catalogo` — resuelto
El recuadro es ahora un `<section aria-labelledby="como-comprar">` (`BentoTile` sin `href`): sin enlace, sin efecto al pasar el puntero y fuera del tabulador. Ya no hay dos enlaces al mismo destino ni un lector de pantalla que lea los tres pasos como el nombre de un enlace.

### [S1] Tamaños de letra de la portada — sugerencia (`type-levels`)
La portada usa `text-3xl`, `text-xl`, `text-lg`, `text-base`, `text-sm` y `text-xs`, más de 4 niveles. `text-lg` es el lema de la marca. Se puede bajar a `text-base` si en la prueba visual sobra.

### [S2] 12 enlaces en la portada — sugerencia (`hick-options`)
Hay 4 recuadros y 2 grupos titulados («Novedades» y «Categorías», de 4 cada uno). Los elementos de un grupo son una lista, no opciones primarias. Se mantiene, porque lo fija D6.

### Candidato descartado
`WEB-LANG` en `global.css:4`: es el texto de un comentario CSS. El layout ya pone `lang="es-BO"`.

## ✅ Qué pasa
- **Fitts, objetivo táctil**: los recuadros miden 48 px o más (`min-h-12` y grillas con `aspect`). Botón «Ver más modelos», «Reintentar» y los enlaces del final miden `min-h-12`. «Ver modelos anteriores» mide `min-h-12`.
- **Fitts, separación**: `--gap` 12 px entre recuadros y tarjetas. En el final de la lista, los enlaces están a 8 px. Chips a 8 px de «Ver modelos anteriores».
- **Hick, acción principal**: «Ver el catálogo» es el único con `bg-brand`. WhatsApp y el recojo son blancos.
- **Estados**: cargando («Cargando más modelos…»), error («No pudimos cargar más modelos» con «Reintentar»), final («Viste los N modelos.»), sin resultados, API caída y portada sin datos.
- **Teclado y lectores de pantalla**: el foco usa `:focus-visible` global; el orden del documento es el visual; la región de estado está desde el servidor; las fotos de relleno llevan `alt=""` y el enlace nombra el modelo.
- **Movimiento**: los efectos al pasar el puntero se apagan con `motion-reduce`; al agregar tarjetas no se anima nada.
- **Glosario**: «showroom» en el contacto y en la portada; «modelo», «catálogo» y «recojo» sin términos prohibidos. `/privacidad`: texto sin plazos y con plazos, enlace a WhatsApp con `min-h-12`.
- **Tokens**: `--gap` = `space.3` (12 px), `rounded-3xl` y `rounded-xl` como la tienda; colores `bg-brand`, `text-on-brand`, `brand-dark` y `brand-soft`. Sin tokens nuevos.

## ❔ Por verificar en el navegador
1. Encaje de las columnas del bloque (2 px o menos) a 360, 768 y 1280 px; y que la franja `--card-text: 9rem` alcance con el texto al 200 %.
2. Contraste del texto del recuadro de marca sobre el velo `brand-dark/85` (el cálculo con la marca por omisión da unos 5,5:1 sobre una foto blanca; depende del color configurado).
3. Que «Ver el catálogo» quede sin desplazar a 360×740 y mida 48 px o más.
4. Foco y orden del tabulador en el bloque (A, B, C, D) y en la portada (el foco no se detiene en «Cómo comprar»).
5. Que volver desde un producto restaure la página (caché de ida y vuelta).

## Deriva del estándar
Ninguna. Los valores repetidos (`rounded-3xl`, `p-5`, `gap-3`) ya existían en la tienda.

## Siguiente paso
Correr la prueba final (e2e y Lighthouse sobre `9073661` para la línea base) y repetir `ux-check` solo si esa prueba obliga a ajustar la UI.

