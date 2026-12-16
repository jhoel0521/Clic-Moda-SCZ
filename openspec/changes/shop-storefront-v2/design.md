# Design

## Resumen

La portada pasa a un mosaico de recuadros (bento) y el catálogo a tarjetas de dos alturas que encajan sin huecos (masonry), hechas solo con CSS en bloques de cuatro. El catálogo trae la página siguiente al acercarse al final, sin mover lo que ya está, y sin JavaScript sigue la paginación por enlaces. La demo aprobada da el estilo visual; la disposición en bento y masonry la fija este change, como pide la hoja de ruta. Antes de construir se mide Lighthouse sobre la tienda actual, y la puerta se mide igual al final. El motivo está en `proposal.md`.

Los encabezados `## Context`, `## Goals / Non-Goals`, `## Decisions`, `## Risks / Trade-offs`, `## Migration Plan` y `## Open Questions` son los del formato de OpenSpec y quedan en inglés.

## Context

Verificado en el código y en la rama de la demo el 2026-12-15:

- **La demo.** La rama `origin/demo/movil-first` (y la etiqueta `demo-aprobada`) no tiene bento ni masonry: su portada es un carrusel de banners, círculos de categoría, una cuadrícula «Zapatos» de 2 y 4 columnas, beneficios y un llamado a WhatsApp; su catálogo, una cuadrícula pareja de 2, 3 y 4 columnas con tarjetas redondeadas de foto 4:5. De la demo se toma el estilo visual: tarjetas redondeadas con sombra suave, categorías con foto, beneficios y WhatsApp a mano. La disposición en bento y masonry es de este change.
- **La portada.** `apps/shop/src/pages/index.astro`: título, lema, «Ver el catálogo» (`bg-brand text-on-brand`), 4 novedades con `catalog.list({ sort: 'new' })` y «Cómo comprar».
- **El catálogo.** `apps/shop/src/pages/catalogo.astro`: filtros, chips, una lista `ul` de 2 y 3 columnas de `ProductCard` y `Pagination` con «Anterior» y «Siguiente»; el botón secundario es `border-2 border-brand-dark text-brand-dark`. El estado vive en la URL (`apps/shop/src/lib/catalog-url.ts`: `parseCatalogState` ignora valores inválidos, `toListParams`, `catalogHref`). La página no fija `Cache-Control`. La API entrega 12 por página por omisión y hasta 48 (`MAX_PUBLIC_PAGE_SIZE`); `ListParams` no manda `pageSize`.
- **La tarjeta.** `apps/shop/src/components/ProductCard.astro`: foto `aspect-[4/5]` con `src` de la imagen `card` (800×1000, WebP), sin `srcset` ni `sizes`; insignia de disponibilidad sobre la foto; precio flotante cuando hay variante destacada (`view`); debajo, categoría, nombre (`line-clamp-2`), `scope` («Rojo · Talla 36») y `summary` («2 colores · Tallas 36, 37»), cada una opcional, y el precio en texto solo sin `view`. El spec vigente («Card content») exige `scope` y `summary` a la vez.
- **Formatos de foto que recibe la tienda** (`Photo` en `apps/shop/src/lib/catalog.ts`, de `media-format.vo.ts` en la API): `card` 800×1000 WebP, `thumb` 320×320 WebP y `link` 1200×630 JPEG. La galería del producto (`ProductGallery.astro`) usa `card` sin `srcset` ni `sizes`.
- **Scripts de cliente.** `apps/shop/src/scripts/*.ts` con funciones puras probadas en `*.test.ts` (Vitest sin DOM) y un `init…` que se importa desde el `<script>` de un componente.
- **Pruebas.** La tienda tiene Vitest sobre `src/**/*.test.ts` y no tiene pruebas de navegador; el panel sí (`apps/admin/playwright.config.ts`, API real con base propia, con `apps/admin/eslint.config.mjs`, `tsconfig.json` y `.prettierignore` que excluyen sus informes).
- **Tokens** (`.ux/standard/tokens.json`): `semantic.color.action` (#c7305a), que en la tienda es `bg-brand` con `text-on-brand` (el `--brand` de respaldo de `global.css` vale #c7305a y la configuración lo pisa); `space.3` = 12 px (`gap-3`); `radius.md` = 12 px (`rounded-xl`).
- **Quién la usa.** Visitantes desde el teléfono, con una mano, que llegan por enlaces de TikTok, Instagram y WhatsApp (`.ux/config.yaml`, app `shop`). `.ux/standard/users.md` no tiene perfiles; el diseño se piensa primero a 360 px.
- **Glosario** (`.ux/standard/users.md`): «modelo», «catálogo», «recojo», «Agotada».
- **Semilla.** `db:seed:catalog` carga 9 productos; el primero es «Stiletto Luna» (`/p/stiletto-luna`).

## Goals / Non-Goals

**Goals:** el bento y el masonry que pide la hoja de ruta, con el estilo de la demo; el catálogo completo sin JavaScript; carga continua sin mover nada; la puerta de Lighthouse medida igual antes y después, en catálogo y producto.

**Non-Goals:** cambios en la API, el panel o los datos; formatos de foto nuevos; banners administrables; cambiar lo que muestra el detalle del producto; masonry nativo del navegador.

## Decisions

### D1. Medición primero, con un script

`apps/shop/scripts/lighthouse.mjs` corre Lighthouse (dependencia de desarrollo `lighthouse`, versión exacta, sin `^`) con el Chrome instalado en la máquina (lo encuentra `chrome-launcher`, que trae Lighthouse; `CHROME_PATH` lo fija si hace falta), el preajuste móvil por omisión y 3 corridas por URL. Saca la mediana **de cada métrica por separado**: rendimiento, accesibilidad, SEO, LCP y CLS.

- Opciones: `--base <url>`, `--nombre <texto>` (nombre del resumen) y `--puerta`, más las rutas. Se llama sin `--` después del script de pnpm.
- `--puerta` evalúa solo `/catalogo` y `/p/stiletto-luna`; la portada se mide y se anota, pero no decide.
- Escribe el resumen en `apps/shop/lighthouse/<AAAA-MM-DD>-<nombre>.json` (versionado). `apps/shop/.prettierignore` ignora `lighthouse/`.
- Condiciones fijas, en el encabezado del script: la tienda construida (`pnpm --dir apps/shop build` y `node apps/shop/dist/server/entry.mjs`, nunca `dev`), la API y la base de desarrollo con `db:seed:catalog` y `db:seed:photos`, Chrome sin extensiones, la misma máquina.
- Las funciones puras (`median`, `summarize`, `checkBudget`) se prueban con `node --test apps/shop/scripts/lighthouse.test.mjs`, a mano: el hook solo corre `src/**/*.test.ts`.

**Alternativa descartada:** Lighthouse CI con servidor propio; pide un servicio más para una medición que se hace a mano.

### D2. Bloques de cuatro: el masonry sin JavaScript

El catálogo se arma en **bloques de hasta 4 tarjetas** (`apps/shop/src/components/MasonryBlock.astro`). Cada bloque es una cuadrícula de 2 columnas y 3 filas:

| | columna 1 | columna 2 |
|---|---|---|
| fila 1 | A, alta (filas 1 y 2) | B, baja |
| fila 2 | A | D, alta (filas 2 y 3) |
| fila 3 | C, baja | D |

- **La geometría:** la tarjeta alta tiene foto 4:5 y la baja 1:1, con el mismo ancho de columna `w`, el mismo relleno `--card-pad` alrededor de la foto (el `p-1.5` de hoy, 6 px) y **la misma franja de texto** de alto fijo (D3). La foto mide `w - 2·pad`, así que la alta es siempre `(w - 2·pad) / 4` más alta que la baja. Filas: 1 `auto` (B), 2 fija `calc((100cqi - var(--gap)) / 8 - var(--card-pad) / 2 - var(--gap))` (lo que le falta a la alta) y 3 `auto` (C). Las dos columnas de un bloque completo terminan a la misma altura, sin medir nada.
- **Contenedor:** las unidades `cqi` se resuelven contra un antepasado: cada bloque es un `li.masonry-block` con `container-type: inline-size`, y dentro un `div.masonry-grid` con la cuadrícula, del mismo ancho.
- **Orden:** el documento lleva A, B, C, D en el orden del catálogo; la cuadrícula los coloca sin `order`. El tabulador recorre arriba a la izquierda, arriba a la derecha, abajo a la izquierda y abajo a la derecha.
- **Agregar no mueve nada:** una página nueva es otra serie de bloques al final.
- **Sin saltos:** cada foto tiene `aspect-ratio` y `width`/`height`; la franja de texto, alto fijo en `rem`, que crece con el tamaño de letra del navegador.
- **Ancho:** `.masonry-list` es una cuadrícula de una columna de bloques y, desde `lg` (`@media (width >= 64rem)`), de dos. Una columna de bloques son dos de tarjetas; dos son cuatro. 24 por página (6 bloques) llenan siempre las filas.
- **Bloque incompleto:** con 1, 2 o 3 tarjetas se usan las mismas posiciones (A; A y B; A, B y C), sin recuadros vacíos. Con 3, la columna 2 tiene solo B y no termina a la altura de A más C; la prueba de bordes de 2.3 solo mide bloques completos.

**Por qué así:** el masonry nativo (`grid-lanes`) existe en un solo navegador; columnas CSS (`columns`) reordenan la lectura y mueven las tarjetas al agregar; un masonry con JavaScript mide después de pintar, provoca saltos y no existe sin JavaScript.

**Alternativa descartada:** franja de texto de alto libre con `align-self: stretch`; deja huecos dentro de las tarjetas bajas cuando un nombre ocupa una línea y otro dos. **Alternativa por probar, no adoptada:** filas `auto minmax(0, 1fr) auto` sin `cqi`; no está comprobado que encaje, y la fórmula sí.

### D3. La tarjeta del masonry

`ProductCard.astro` suma la prop `shape?: 'tall' | 'short' | 'even'` (por omisión `even`, la forma de hoy, que siguen usando la portada y «Mis listas»). Con `tall` o `short`:

- la foto usa `aspect-[4/5]` o `aspect-square` con `object-cover`;
- `srcset` y `sizes` con los formatos que la tienda ya recibe: la baja ofrece `thumb` (320 w, cuadrada) y `card` (800 w) con `sizes="(width >= 64rem) 25vw, 50vw"`; la alta ofrece solo `card` (no hay otro formato 4:5), con el mismo `sizes`;
- la franja de texto tiene alto fijo, `--card-text: 9rem` en `global.css` (2.1 lo ajusta solo si la prueba de encaje lo pide): categoría (1 línea), nombre (`line-clamp-2` con dos líneas reservadas) y **dos** líneas de detalle siempre presentes, aunque vacías, cada una `line-clamp-1`: `scope` y `summary`; sin `view`, la primera es el precio en texto (como hoy) y la segunda queda vacía;
- se mantienen el enlace único de toda la tarjeta, la insignia y el precio flotante.

`apps/shop/src/lib/masonry.ts` (puro): `toBlocks<T>(items: T[]): T[][]` (de a 4) y `shapeAt(index): 'tall' | 'short'` (posiciones 0 y 3 altas). La prioridad de carga (`priority`) va en las dos primeras tarjetas de la página 1.

### D4. Página de 24 y el fragmento para cargar más

- `ListParams` suma `pageSize?: number`; `listQuery` lo escribe después de `page` y solo si no es 12 (el valor por omisión de la API). `CATALOG_PAGE_SIZE = 24` en `apps/shop/src/lib/catalog-url.ts`, que `toListParams` agrega.
- `apps/shop/src/components/CatalogChunk.astro`: la lista de bloques de una página, un `data-total` con el total del catálogo filtrado y, al final, `<a data-next href="/catalogo?…&pagina=N+1">` si hay página siguiente. Lo usan la página y el fragmento.
- `apps/shop/src/pages/catalogo/mas.astro`: `export const partial = true`; lee el estado con `parseCatalogState` (los filtros inválidos se ignoran, como en `/catalogo`), pide la página y responde solo `CatalogChunk` con `X-Robots-Tag: noindex` y, como el catálogo, sin `Cache-Control` propio. Si la API falla, responde 503 sin cuerpo. Una página después de la última responde 200 con un fragmento sin tarjetas ni `data-next`.
- `catalogChunkHref(state)` en `catalog-url.ts`: la misma URL de `catalogHref` con la ruta `/catalogo/mas`.
- `apps/shop/src/lib/sitemap.ts`: `buildRobots` suma `Disallow: /catalogo/mas`.

### D5. Carga continua, mejora progresiva

`apps/shop/src/scripts/catalog-more.ts`, importado desde el `<script>` de `apps/shop/src/components/CatalogMore.astro`, que la página pone después de la lista:

- **Sin JavaScript:** `CatalogMore` muestra la `Pagination` de hoy. Desde la página 2, la página muestra arriba de la lista «Ver modelos anteriores» (enlace a la página anterior).
- **Con JavaScript:** oculta la paginación y pone un centinela; un `IntersectionObserver` con `rootMargin: '0px 0px 600px 0px'` pide `catalogChunkHref` de la página siguiente (`fetch` con `AbortController`, una petición a la vez), lo lee con `DOMParser`, agrega sus bloques al final de la lista y actualiza el enlace siguiente.
- **Mientras carga:** el centinela muestra «Cargando más modelos…» (texto, sin animación) y el botón, si está, queda con `aria-disabled="true"` y ese texto hasta la respuesta.
- **Foco:** las cargas automáticas no mueven el foco. Una carga pedida con «Ver más modelos» lleva el foco al enlace de la primera tarjeta nueva.
- **Tope:** después de 3 cargas automáticas seguidas, el observador se desconecta y aparece el botón «Ver más modelos» (alto mínimo 48 px, estilo del botón secundario); cada toque carga una página. Así el pie de la tienda se alcanza.
- **Anuncio:** un `<p role="status">` presente desde el servidor dice «Se agregaron N modelos. Ves X de Y.», con `Y` leído de `data-total`; el foco no se mueve.
- **Error:** «No pudimos cargar más modelos» con «Reintentar» en el mismo lugar; las tarjetas cargadas quedan.
- **Final:** sin enlace siguiente, se quitan el centinela y el botón, y queda «Viste los Y modelos.» con «Volver arriba» (enlace a `#catalogo`, el `id` del encabezado de la lista) y, si hay filtros, «Quitar filtros».
- **URL:** `history.replaceState` a `catalogHref` de la última página cargada.
- **Volver atrás:** sin `unload`, sin `beforeunload` y sin `Cache-Control: no-store`, para que el navegador guarde la página al salir y la restaure con la lista y la posición.
  - **Lo que hace el código hoy** (`apps/shop/src/scripts/catalog-more.ts` y `catalog-restore.ts`): el navegador guarda la página; si no puede (lo normal en teléfonos con poca memoria), se repone desde el historial lo que había cargado y la posición. La posición se anota con `history.replaceState` al hacer scroll (con una pausa de 150 ms) y al hacer clic, nunca al salir: escribir el historial en `pagehide` o en `visibilitychange` impide que Chrome guarde la página en su caché de ida y vuelta.
- **Movimiento:** nada se anima al agregar.

Funciones puras con prueba: `nextHrefIn(doc)`, `totalIn(doc)`, `statusText(added, shown, total)`, `endText(total)`, `shouldAutoLoad(autoLoads)` (`< 3`), `pageFromHref(href)`. `initCatalogMore()` une las piezas en funciones de 25 líneas o menos.

**Por qué el tope de 3:** una carga sin fin deja el pie fuera de alcance; con 24 por página son 96 modelos antes de pedir un toque.

### D6. Portada en bento

`apps/shop/src/pages/index.astro` arma el mosaico con `apps/shop/src/components/BentoTile.astro` y `apps/shop/src/lib/bento.ts` (puro).

- **Recuadro y grupo:** un recuadro es una tarjeta. Hay cuatro recuadros sueltos (marca, «Cómo comprar», recojo y WhatsApp) y dos grupos con encabezado visible («Novedades» y «Categorías»). La marca, el recojo y WhatsApp, y cada elemento de un grupo, son un solo enlace (`<a>` que cubre toda el área). «Cómo comprar» es informativo: un `<section aria-labelledby="como-comprar">` con el mismo aspecto, sin enlace, sin efecto al pasar el puntero y fuera del tabulador (así un lector de pantalla no lee los tres pasos como el nombre de un enlace, ni hay dos enlaces seguidos al mismo destino). `BentoTile` admite no tener `href`: entonces pinta un `<section>` (con `labelledby`) y no pone el efecto al pasar el puntero. El alto de la marca con foto usa la escala de espaciado de Tailwind (`min-h-88 md:min-h-104`, 22 y 26 rem).
- **Datos:** `catalog.list({ sort: 'new', pageSize: 24 })` y `catalog.filters()`, en paralelo y cada uno con su error manejado (si falla, su grupo no se muestra). `bentoCategories(filters, newest)` devuelve hasta 4 categorías, las de más modelos y, a igual número, en orden alfabético, cada una con la foto del modelo más nuevo de esa categoría entre los 24, o sin foto.
- **Orden del documento,** igual en todos los anchos: 1) marca; 2) «Cómo comprar»; 3) «Novedades», hasta 4 (`ProductCard` con `shape="even"`); 4) «Categorías», hasta 4 (enlace a `/catalogo?categoria=<slug>`); 5) recojo (enlace a `/contacto`); 6) WhatsApp (solo si está configurado).
- **Disposición:**

| Pieza | Menos de 768 px (2 columnas) | Desde 768 px (4 columnas) |
|---|---|---|
| Marca | fila propia, 2 columnas, foto alta | fila 1, columnas 1 a 3 |
| Cómo comprar | fila propia, 2 columnas | fila 1, columna 4 |
| Novedades | encabezado y 2 × 2 | encabezado y una fila de 4 |
| Categorías | encabezado y 2 × 2 | encabezado y una fila de 4 |
| Recojo | columna 1 (2 columnas sin WhatsApp) | columnas 1 y 2 (1 a 4 sin WhatsApp) |
| WhatsApp | columna 2 | columnas 3 y 4 |

  El orden visual se lee por la esquina superior izquierda de cada pieza y coincide con el del documento en los dos anchos.
- **Recuadro de marca:** nombre, lema y «Ver el catálogo», que es un `<span>` con estilo de botón principal (`bg-brand text-on-brand`) dentro del enlace de la marca: el único elemento con el color de acción de la portada. Fondo: la foto del modelo más nuevo (`card`, `loading="eager"` y `fetchpriority="high"`) con un velo `brand-dark` con opacidad que asegura 4,5:1 para el texto; sin foto, el color suave de la marca.
- **Cómo comprar:** «Elige el modelo, la talla y el color.», «Confirma tu pedido: los pares quedan apartados para ti.», «Paga por WhatsApp y elige entrega a domicilio o recojo.»
- **Recojo:** título «Recojo en el showroom»; la dirección y el horario de la configuración; si falta alguno, «Escríbenos para coordinar el recojo».
- **Sin datos:** marca sin foto, sin novedades ni categorías; la página responde 200.
- **Cómo termina:** en el recuadro de WhatsApp y el pie; la barra inferior de la tienda sigue llevando al catálogo.

### D7. Estilos

`apps/shop/src/styles/global.css` suma las variables `--gap` (`space.3`, 12 px), `--card-pad` y `--card-text`, y las clases `.masonry-list`, `.masonry-block`, `.masonry-grid` y `.bento`. Usa solo tokens de `.ux/standard/tokens.json`: `semantic.color.action` como `bg-brand`/`text-on-brand`, `space.3` como `gap-3`, `radius.md` como `rounded-xl`, y los colores de marca de la tienda (`brand-soft`, `brand-dark`). El velo es `brand-dark` con opacidad. Los efectos al pasar el puntero se apagan con `prefers-reduced-motion`. No hay tokens nuevos; si una tarea necesitara uno, se detiene y se pasa por `ux-discover`.

### D8. Dónde vive cada pieza

| Pieza | Archivo |
|---|---|
| Medición | `apps/shop/scripts/lighthouse.mjs`, `apps/shop/scripts/lighthouse.test.mjs`, `apps/shop/lighthouse/` |
| Pruebas de navegador | `apps/shop/playwright.config.ts`, `apps/shop/e2e/` (API en 10016 con base `clic_moda_shop_e2e`, tienda en 10017, anotados en `ports.json`) |
| Bloques | `apps/shop/src/lib/masonry.ts`, `apps/shop/src/components/MasonryBlock.astro` |
| Tarjeta | `apps/shop/src/components/ProductCard.astro` |
| Página y fragmento | `apps/shop/src/components/CatalogChunk.astro`, `apps/shop/src/pages/catalogo.astro`, `apps/shop/src/pages/catalogo/mas.astro` |
| Carga continua | `apps/shop/src/scripts/catalog-more.ts`, `apps/shop/src/components/CatalogMore.astro` |
| URL y API | `apps/shop/src/lib/catalog-url.ts`, `apps/shop/src/lib/catalog.ts`, `apps/shop/src/lib/sitemap.ts` |
| Portada | `apps/shop/src/lib/bento.ts`, `apps/shop/src/components/BentoTile.astro`, `apps/shop/src/pages/index.astro` |
| Galería del producto | `apps/shop/src/components/ProductGallery.astro` (solo `sizes`) |
| Estilos | `apps/shop/src/styles/global.css` |

### D9. Ajustes si la puerta no se cumple

Orden de cierre: `ux-check` primero (5.1) y después la medición (5.2), para que una corrección de UI no deje vieja la medición. Si una mediana no cumple, hay hasta **3 rondas de ajuste**, cada una con un cambio acotado en la tienda (por ejemplo, `sizes` de la galería, la prioridad de la foto principal, el peso del CSS o del script) y una medición nueva. La página del producto entra en el change solo para estos ajustes, con los formatos que ya existen. Si después de 3 rondas no se llega, se informa al dueño el número real de cada métrica y la tarea queda abierta.

## Risks / Trade-offs

- **[Nombres largos]** El alto fijo corta un nombre de tres líneas. Mitigación: `line-clamp-2`; el nombre completo está en la página del producto y en el nombre del enlace.
- **[Fotos recortadas]** La tarjeta baja recorta la foto 4:5 a 1:1. Mitigación: `object-cover` centrado; si se ve mal con el catálogo real, la pregunta abierta propone una foto cuadrada propia.
- **[Texto grande del navegador]** El alto en `rem` crece con la letra; con un 200 %, el nombre sigue en dos líneas cortadas y nada se superpone (2.3 lo prueba).
- **[Lighthouse varía]** Mitigación: mediana de 3, misma máquina, tienda construida y la línea base medida igual.
- **[La foto alta no tiene un formato más chico]** En el teléfono, la tarjeta alta baja 800 px de ancho para unos 340 px de pantalla. Se acepta: no se crean formatos (Non-Goals) y la medición dirá si alcanza (D9).
- **[Volver a una página 3]** Abrir la URL actualizada muestra solo esa página. Mitigación: «Ver modelos anteriores» arriba.

## Migration Plan

1. Medir la línea base (1.1) antes de cambiar nada.
2. Desplegar la tienda: no hay migraciones ni variables. Las URL `?pagina=N` siguen sirviendo, con 24 modelos por página en lugar de 12.
3. Vuelta atrás: volver a la imagen anterior de la tienda.

## Open Questions

- **Disposición de la portada y del catálogo.** La hoja de ruta pide bento y masonry, y la demo aprobada no los tiene: la disposición es de este change. Opciones: (a) bento y masonry como D2 y D6; (b) la portada y el catálogo de la demo (cuadrícula pareja). Valor inicial: (a). Deciden los socios, al ver el ensayo.
- **Cuántas cargas automáticas antes de pedir un toque.** Opciones: 2, 3 o sin tope. Valor inicial: 3. Decide el dueño, al verlo.
- **Qué foto usa la tarjeta baja.** Opciones: (a) la principal recortada al centro; (b) una foto cuadrada propia por modelo (pide un cambio en el panel y en la API). Valor inicial: (a). Decide el dueño, al ver el catálogo real.
- **La portada destaca un modelo elegido a mano.** Opciones: (a) el más nuevo; (b) uno elegido en el panel (pide un cambio en la API). Valor inicial: (a). Decide el dueño.
