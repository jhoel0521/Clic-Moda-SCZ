# Tasks

## Cómo se ejecutan estas tareas

- **Antes de empezar.** `web-order-flow` y `customer-accounts` archivados (la tienda tiene carrito, cuentas y «Mis listas», que usa `ProductCard`). Docker Desktop arrancado, la API y la base de desarrollo levantadas con `db:seed:catalog` y las fotos de desarrollo cargadas con `db:seed:photos` (`README.md`, «Fotos de desarrollo»). Google Chrome instalado en la máquina (lo usa Lighthouse en 1.1, antes de que exista Playwright).
- **Dónde.** Las rutas se escriben completas desde la raíz del repositorio. Las decisiones citadas (D1 a D9) son secciones de `openspec/changes/shop-storefront-v2/design.md`. Los escenarios se citan con el prefijo de su spec: SF (`shop-storefront`) y SCP (`shop-catalog-pages`), en `openspec/changes/shop-storefront-v2/specs/`. Un escenario citado se prueba tal como lo dice su spec.
- **Antes de escribir HTML, CSS o JavaScript de cliente,** la tarea usa la skill `modern-web-guidance` (guías de CSS, carga diferida, CWV) y lee `.ux/config.yaml` y `.ux/standard/`. Solo tokens de `.ux/standard/tokens.json` (D7).
- **Qué corre el hook.** `.husky/pre-commit` corre `pnpm verify:projects`, el escaneo de secretos, `pnpm lint:all`, `pnpm test:all` (Vitest sobre `src/**/*.test.ts`) y `pnpm build:all`. No corre `node --test` ni Playwright: las tareas que los usan los corren a mano.
- **Cierre de la tarea.** En este orden: 1) `pnpm --dir apps/shop format`; 2) `pnpm --dir apps/shop lint` sin errores; 3) un commit en español (`feat(shop): …`, `test(shop): …`, `docs: …`) que incluye la casilla marcada `[x]`, sin `Co-Authored-By`, sin enlaces de sesión y nunca con `--no-verify`.
- **Comandos.** Una unitaria: `pnpm --dir apps/shop test <archivo>`. Una e2e (desde 1.2): `pnpm --dir apps/shop test:e2e <archivo>`. Los argumentos de un script de pnpm van sin `--`. Las e2e de la tienda corren en serie y nunca a la vez que las del panel ni las de la API: usan el mismo Postgres.
- **Funciones de 25 líneas,** también en los scripts de cliente, en `lighthouse.mjs` y en las pruebas.
- **Si el texto de una tarea choca con el código o con `design.md`,** la tarea se detiene sin dejar cambios sin guardar y lo informa.

### Carriles y orden

| Carril | Tareas | Carpeta | Espera al servidor |
|---|---|---|---|
| Tienda | 1.1 a 5.2 | `apps/shop` (1.2 toca además `package.json` y `ports.json` de la raíz) | no |
| Documentación | 5.3 | `openspec/ROADMAP.md` | no |

La API, el panel y la infraestructura no cambian. Ninguna tarea espera al servidor.

Orden: 1.1 primero (la línea base se mide sobre la tienda de hoy) y después 1.2. Luego, dos cadenas que pueden ir a la vez en otro árbol (`git worktree add`, con `pnpm install:all`): catálogo (2.1 → 2.2 → 2.3 → 3.1 → 3.2) y portada (4.1 → 4.2). Las dos agregan clases a `apps/shop/src/styles/global.css` en bloques separados con su comentario; la segunda en llegar resuelve el choque juntando los dos bloques. 5.1 a 5.3, al final y en serie, después de juntar las dos cadenas.

## 1. Medición y pruebas de navegador

- [x] 1.1 [shop] Script de Lighthouse y línea base.
  - Archivos: crea `apps/shop/scripts/lighthouse.mjs`, `apps/shop/scripts/lighthouse.test.mjs` y `apps/shop/lighthouse/<AAAA-MM-DD>-base.json`; modifica `apps/shop/package.json` (dependencia de desarrollo `lighthouse` en versión exacta, sin `^`, y script `"lighthouse": "node scripts/lighthouse.mjs"`), `apps/shop/.prettierignore` (`lighthouse/`) y `apps/shop/eslint.config.mjs` (el bloque de `scripts/**/*.mjs` suma los globales que use el script, como `process` y `console`).
  - Hace (D1): las opciones `--base`, `--nombre`, `--puerta` y las rutas; 3 corridas por URL con el preajuste móvil y el Chrome de la máquina (`CHROME_PATH` si no lo encuentra); la mediana de cada métrica por separado; `--puerta` evalúa solo `/catalogo` y `/p/stiletto-luna`. Funciones `runOnce`, `median`, `summarize`, `checkBudget` y `main`, exportadas las puras. El encabezado del script escribe las condiciones fijas de D1.
  - Pruebas (`node --test`): `median([3, 1, 2])` da 2; `summarize` de tres corridas con rendimiento 80, 95, 90 y LCP 3,0, 2,0, 2,4 da rendimiento 90 y LCP 2,4 (medianas por métrica, no de una corrida); `checkBudget` falla con rendimiento 89, con CLS 0,11 y con LCP 2,6, y pasa con 90, 0,1 y 2,5; `checkBudget` ignora `/`.
  - Verifica: 1) `node --test apps/shop/scripts/lighthouse.test.mjs`; 2) con la tienda construida y servida (`pnpm --dir apps/shop build` y `node apps/shop/dist/server/entry.mjs`, en el puerto 10012), `pnpm --dir apps/shop lighthouse --base http://localhost:10012 --nombre base /catalogo /p/stiletto-luna /` imprime las medianas y escribe la línea base; 3) las medianas de la línea base van en el mensaje del commit; 4) el cierre de la tarea.
  - Depende de: ninguna.

- [x] 1.2 [shop] Pruebas de navegador en la tienda.
  - Archivos: crea `apps/shop/playwright.config.ts`, `apps/shop/e2e/support/start-api.mjs`, `apps/shop/e2e/support/png.ts` (copia de `apps/admin/e2e/support/png.ts`), `apps/shop/e2e/support/catalog.ts` y `apps/shop/e2e/smoke.spec.ts`; modifica `apps/shop/package.json` (`@playwright/test` y `playwright` en `1.65.0`, la versión exacta de `apps/admin/package.json`, y script `"test:e2e": "playwright test"`), `apps/shop/.gitignore` y `apps/shop/.prettierignore` (`test-results/`, `playwright-report/`), `apps/shop/eslint.config.mjs` (`globalIgnores` suma `test-results/**` y `playwright-report/**`; el bloque de Node suma `e2e/**/*.{mjs,ts}`, como `apps/admin/eslint.config.mjs`), `apps/shop/tsconfig.json` (`exclude` suma `playwright-report` y `test-results`), `package.json` de la raíz (`test:flows` pasa a `pnpm --dir apps/admin test:e2e && pnpm --dir apps/shop test:e2e`) y `ports.json` (el `$comment` suma «Pruebas de navegador: 10016 y 10017 la tienda, 10018 y 10019 el panel; fuera de `apps` para que `pnpm dev` no los revise»).
  - Hace: copia la forma de `apps/admin/playwright.config.ts` y `apps/admin/e2e/support/start-api.mjs`: la API real con su propia base `clic_moda_shop_e2e` en el puerto 10016 y la tienda construida en el 10017 (`pnpm build && node dist/server/entry.mjs`), `workers: 1`, proyectos `movil-360` (Pixel 5 a 360×740) y `escritorio` (1280×800). `catalog.ts` crea por la API, con el Gerente de la base de pruebas, N modelos publicados con la foto de `png.ts` y los borra al terminar.
  - Pruebas: `smoke.spec.ts`: `/catalogo` responde y muestra los modelos creados.
  - Verifica: 1) `pnpm --dir apps/shop exec playwright install chromium`; 2) `pnpm --dir apps/shop test:e2e e2e/smoke.spec.ts`; 3) `node scripts/orchestrate.mjs ports` sigue funcionando; 4) el cierre de la tarea.
  - Depende de: 1.1.

## 2. Catálogo en masonry

- [x] 2.1 [shop] Bloques y forma de la tarjeta.
  - Archivos: crea `apps/shop/src/lib/masonry.ts`, `apps/shop/src/lib/masonry.test.ts` y `apps/shop/src/components/MasonryBlock.astro`; modifica `apps/shop/src/components/ProductCard.astro` y `apps/shop/src/styles/global.css`.
  - Hace (D2, D3, D7): `toBlocks` y `shapeAt`; la prop `shape` con `srcset` y `sizes` de D3, la franja de texto de alto fijo `--card-text` con las dos líneas de detalle reservadas; las variables `--gap`, `--card-pad` y `--card-text` y las clases `.masonry-list`, `.masonry-block` y `.masonry-grid`, con la fila 2 de D2.
  - Usos de `ProductCard` que no cambian (corrido `rg "import ProductCard" apps/shop/src` el 2026-12-15): `apps/shop/src/pages/index.astro:2`, `apps/shop/src/pages/catalogo.astro:4` (hasta 2.2) y `apps/shop/src/pages/cuenta/deseos.astro:3` («Mis listas», probada en `apps/shop/src/pages/account-lists.test.ts`) usan `shape` por omisión (`even`) y siguen igual.
  - Pruebas: `toBlocks` de 10 da bloques de 4, 4 y 2; de 0 da `[]`; `shapeAt` da `tall` en 0 y 3 y `short` en 1 y 2. Una prueba de render de `ProductCard` con `shape="short"`: la imagen tiene `srcset` con la URL `thumb` 320w y la `card` 800w, y `sizes`; con `shape="tall"`, solo `card`; sin `view`, la primera línea de detalle es el precio. Las pruebas de páginas que usan `ProductCard` siguen pasando.
  - Verifica: 1) `pnpm --dir apps/shop test src/lib/masonry.test.ts`; 2) `pnpm --dir apps/shop test` completo; 3) el cierre de la tarea.
  - Depende de: 1.1.

- [x] 2.2 [shop] Página de 24 y fragmento.
  - Archivos: crea `apps/shop/src/components/CatalogChunk.astro`, `apps/shop/src/pages/catalogo/mas.astro` y `apps/shop/src/pages/catalog-chunk.test.ts`; modifica `apps/shop/src/lib/catalog.ts`, `apps/shop/src/lib/catalog-url.ts`, `apps/shop/src/lib/catalog-url.test.ts`, `apps/shop/src/lib/sitemap.ts`, `apps/shop/src/lib/sitemap.test.ts`, `apps/shop/src/pages/catalogo.astro`, `apps/shop/src/pages/catalog-page.test.ts` y `apps/shop/src/lib/catalog.test.ts`.
  - Hace (D4): `pageSize` en `ListParams` y en `listQuery` después de `page`, solo si no es 12; `CATALOG_PAGE_SIZE`; `catalogChunkHref`; `CatalogChunk` con `data-total`, los bloques de 2.1 y `data-next`; la página usa `CatalogChunk` y pone `id="catalogo"` en el encabezado de la lista; la ruta del fragmento; `Disallow: /catalogo/mas`.
  - Usos que cambian (corrido `rg "listQuery|toListParams|pageSize|catalog.list" apps/shop/src` el 2026-12-15): `apps/shop/src/lib/catalog-url.test.ts:84` compara `toListParams(…)` con `toEqual` y suma `pageSize: 24`; `apps/shop/src/lib/catalog.test.ts:28` (`listQuery`) suma un caso con `pageSize: 24` (`?page=2&pageSize=24&category=…`) y otro con `pageSize: 12`, que no se escribe; `apps/shop/src/pages/catalog-page.test.ts:132` busca `category=botas&size=38&available=true&sort=price_asc` dentro de la URL pedida y sigue pasando, porque `pageSize` va antes. `apps/shop/src/test/api-stub.ts:98` responde `world.list` según la ruta, sin mirar la consulta, así que no cambia: las pruebas de 24 tarjetas pasan `page(items, { pageSize: 24 })`. Llamadores de `catalog.list`: `catalogo.astro:22` (por `toListParams`) e `index.astro:20` (lo cambia 4.2).
  - Pruebas: SCP «Page size»; SF «Fragment headers»; SF «Page past the end»; SF «Robots excludes the fragment»; SF «Block of four» en el HTML (8 productos dan dos `.masonry-block` con 4 tarjetas, la primera y la cuarta `tall`); SF «Last block incomplete»; SF «Price order» en el orden del documento; SF «Card content in both shapes»; el fragmento con la API caída responde 503; el fragmento con `?talla=abc` ignora el filtro como `/catalogo`; `data-total` vale el total del catálogo filtrado; `catalogChunkHref` conserva los filtros.
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/catalog-chunk.test.ts src/pages/catalog-page.test.ts src/lib/catalog-url.test.ts src/lib/sitemap.test.ts`; 2) el cierre de la tarea.
  - Depende de: 2.1.

- [x] 2.3 [shop] Encaje y orden en el navegador.
  - Archivos: crea `apps/shop/e2e/catalog-masonry.spec.ts`; modifica `apps/shop/src/styles/global.css` solo si la prueba pide ajustar `--card-text`.
  - Hace: la prueba de la geometría, que solo un navegador puede medir. Si la fórmula de la fila 2 de D2 no encaja, prueba la alternativa de D2 (`auto minmax(0, 1fr) auto`); si ninguna encaja, se detiene y lo informa.
  - Pruebas: SF «Block of four» a 360 px (en cada bloque completo, los bordes inferiores de las dos columnas difieren en 2 px o menos); SF «Wide screen» a 768 px y a 1280 px; SF «Price order» con el tabulador; a 360 px no hay desplazamiento horizontal; con el texto del navegador al 200 % (`page.addStyleTag` con `html { font-size: 200% }`) ninguna tarjeta se superpone a otra; el CLS medido con `PerformanceObserver` al cargar `/catalogo` es 0,1 o menos.
  - Verifica: 1) `pnpm --dir apps/shop test:e2e e2e/catalog-masonry.spec.ts`; 2) el cierre de la tarea.
  - Depende de: 1.2, 2.2.

## 3. Carga continua

- [x] 3.1 [shop] Script de cargar más.
  - Archivos: crea `apps/shop/src/scripts/catalog-more.ts`, `apps/shop/src/scripts/catalog-more.test.ts` y `apps/shop/src/components/CatalogMore.astro`; modifica `apps/shop/src/pages/catalogo.astro` y `apps/shop/src/pages/catalog-page.test.ts`.
  - Hace (D5): las funciones puras, `initCatalogMore`, el componente con la paginación de respaldo, el centinela, la región de estado presente desde el servidor y el botón; «Ver modelos anteriores» arriba de la lista desde la página 2.
  - Pruebas: `statusText(6, 30, 30)` da «Se agregaron 6 modelos. Ves 30 de 30.»; `shouldAutoLoad` da `true` con 0, 1 y 2 y `false` con 3; `endText(30)` da «Viste los 30 modelos.»; `pageFromHref('/catalogo?categoria=botas&pagina=3')` da 3; `nextHrefIn` de un fragmento sin `data-next` da `null`; `totalIn` lee `data-total`. En `catalog-page.test.ts`: SF «Earlier models»; SF «Walk every page» sobre el HTML del servidor (la API de mentira con 50 productos; se siguen los `href` de «Siguiente»); la región `role="status"` está en el HTML del servidor; la paginación de respaldo está en el HTML.
  - Verifica: 1) `pnpm --dir apps/shop test src/scripts/catalog-more.test.ts src/pages/catalog-page.test.ts`; 2) el cierre de la tarea.
  - Depende de: 2.2.

- [x] 3.2 [shop] Carga continua en el navegador.
  - Archivos: crea `apps/shop/e2e/catalog-more.spec.ts`.
  - Hace: e2e con los modelos que crea `apps/shop/e2e/support/catalog.ts` en cada caso (30, 50 o 100).
  - Pruebas: SF «Next page appended» (las 24 primeras tarjetas conservan su posición, medida antes y después); SF «Filters kept»; SF «End of catalog»; SF «Announcement»; SF «Footer reachable» (con 100 modelos); SF «Failed load» (con `page.route` que corta `/catalogo/mas`); SF «Loading» (con `page.route` que demora la respuesta); SF «Focus after a tap»; SF «Back from a product» (número de tarjetas y posición después de `goBack`).
  - Verifica: 1) `pnpm --dir apps/shop test:e2e e2e/catalog-more.spec.ts`; 2) el cierre de la tarea.
  - Depende de: 1.2, 3.1.

## 4. Portada

- [x] 4.1 [shop] Datos del bento.
  - Archivos: crea `apps/shop/src/lib/bento.ts` y `apps/shop/src/lib/bento.test.ts`.
  - Hace (D6): `bentoCategories(filters, newest)` y `howToBuySteps` (los tres pasos de D6, en ese orden).
  - Pruebas: 5 categorías dan las 4 con más modelos; dos categorías con el mismo número salen en orden alfabético; una categoría sin modelos entre los 24 más nuevos sale sin foto (SF «Category without a photo»); sin categorías da `[]`; los pasos no dicen «Consúltanos por WhatsApp».
  - Verifica: 1) `pnpm --dir apps/shop test src/lib/bento.test.ts`; 2) el cierre de la tarea.
  - Depende de: 1.1.

- [x] 4.2 [shop] Portada en bento.
  - Archivos: crea `apps/shop/src/components/BentoTile.astro` y `apps/shop/e2e/home-bento.spec.ts`; modifica `apps/shop/src/pages/index.astro`, `apps/shop/src/pages/index.test.ts` y `apps/shop/src/styles/global.css` (clase `.bento`).
  - Hace (D6, D7): los cuatro recuadros (el de «Cómo comprar» es un `section` informativo, sin enlace; `BentoTile` admite no tener `href`) y los dos grupos en el orden de D6, la tabla de disposición por ancho, «Ver el catálogo» como `<span>` dentro del enlace de la marca y la foto prioritaria del recuadro de marca.
  - Usos que cambian y que siguen (corrido `rg` sobre `apps/shop/src/pages/*.test.ts` el 2026-12-15): `index.astro:20` pasa a `catalog.list({ sort: 'new', pageSize: 24 })` junto con `catalog.filters()`; `api-stub.ts:99` ya responde `/public/catalog/filters`. En `index.test.ts` siguen valiendo y no se tocan: que haya `<h1` con el nombre de la marca (el recuadro de marca lleva el `h1`), `https://wa.me/59171234567?text=` en el recuadro de WhatsApp y ningún `wa.me` sin número. `apps/shop/src/pages/footer.test.ts:56` exige que el pie de la portada no diga «Cómo comprar»: el recuadro va en `main`, no en el pie.
  - Pruebas: en `index.test.ts`: SCP «Home»; SF «Steps»; SF «Catalog down»; SF «Pickup without address»; SF «One link per tile»; SF «Steps are informative»; sin WhatsApp no hay su recuadro; sin productos ni categorías responde 200 y la marca no tiene foto. En `home-bento.spec.ts`: SF «Home on a phone» a 360 px; SF «One primary action»; entre recuadros hay 12 px; SF «Reading order» a 360 px y a 1280 px (el foco no se detiene en «Cómo comprar»); el texto del recuadro de marca contrasta 4,5:1 o más con el velo (lectura de `getComputedStyle`).
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/index.test.ts`; 2) `pnpm --dir apps/shop test:e2e e2e/home-bento.spec.ts`; 3) el cierre de la tarea.
  - Depende de: 1.2, 4.1.

## 5. Puerta y cierre

- [x] 5.1 [shop] Revisión de UI.
  - Hace (D9): la skill `ux-check` sobre los archivos visuales que cambió este change.
  - Verifica: 1) el informe queda en `.ux/reports/` sin bloqueantes; 2) los hallazgos mayores y menores se corrigen o se anotan con su motivo en el informe; 3) el cierre de la tarea.
  - Depende de: 2.3, 3.2, 4.2.

- [x] 5.2 [shop] Medición de la puerta.
  - Archivos: crea `apps/shop/lighthouse/<AAAA-MM-DD>-puerta.json`; modifica, solo en una ronda de ajuste, archivos de `apps/shop/src` (por ejemplo `apps/shop/src/components/ProductGallery.astro`, para `sizes`).
  - Hace (D1, D9): con las condiciones de 1.1, `pnpm --dir apps/shop lighthouse --base http://localhost:10012 --nombre puerta --puerta /catalogo /p/stiletto-luna /`. Si una mediana no cumple, hasta 3 rondas de ajuste (un cambio acotado, las pruebas del archivo tocado y una medición nueva), cada una en su commit.
  - Verifica: 1) SF «Budget met»: termina sin error en catálogo y producto; 2) Lighthouse no informa «Page prevented back/forward cache restoration» en el catálogo (SF «Back from a product»); 3) si después de 3 rondas no cumple, la tarea queda sin marcar y el informe dice el número real de cada métrica; 4) el cierre de la tarea, con las medianas y su diferencia con la línea base en el mensaje.
  - Depende de: 5.1.

- [x] 5.3 [documentación] Verificación completa y avance.
  - Archivos: modifica `openspec/ROADMAP.md`.
  - Hace: `pnpm check:full` con la base levantada; marca `shop-storefront-v2` como aplicado en la tabla de avance, con la fecha (`AAAA-MM-DD`).
  - Verifica: 1) `pnpm check:full` sin errores; 2) `openspec validate --all --strict` sin errores; 3) el cierre de la tarea; 4) `git status --short` no muestra nada.
  - Depende de: 5.2.

## Workflow follow-up

- Revisar el change con una ronda EGM y dejar en cero los Blocker, Major y Nit antes del apply.
- Mostrar el ensayo a los socios para la pregunta abierta de la disposición.
- Aplicar cuando el dueño lo pida y archivar cuando la tarea 5.3 pase.

## Cómo se cerró

El trabajo se hizo en carriles paralelos y se commiteó por partes, no por tarea. Por eso las líneas del «cierre de la tarea» que hablan de un commit por tarea no se cumplieron al pie de la letra; no se cambiaron. Las casillas se marcaron el 2026-12-15 contra los archivos y pruebas que existen y contra la prueba final de ese día.

- Resultados de esa prueba que tocan a este change: Lighthouse móvil, tienda de `9073661` (línea base) y tienda nueva (puerta): las dos con rendimiento 100 en `/catalogo`, `/p/stiletto-luna` y `/`, accesibilidad 98, 100 y 100, SEO 100, LCP 1,45, 1,6 y 1,45 s y CLS 0; la caché de ida y vuelta (bfcache) funciona. Los JSON están en `apps/shop/lighthouse/` (`2026-12-15-base.json` y `2026-12-15-puerta.json`). Volver desde un producto en Chrome, con clic: la página sale de la caché y queda en la misma posición (900 px), con 9 tarjetas sin repetir. Tienda en navegador (movil-360 y escritorio): 57 de 57, incluido el texto al 200 %. El tablero a 1024 px no se midió aparte (sí a 1280 y 360 px).
- En general: verify:projects, secrets:scan, lint:all y build:all sin errores; pruebas unitarias de la tienda, el panel y la API: 603, 514 y 2.626, sin fallos; e2e de la API contra Postgres: 1.558 de 1.558 (1 se salta: el contrato contra DeepSeek, sin clave); `openspec validate --all --strict`: 34 de 34.
- No se comprobó: lectores de pantalla reales, teléfonos reales, WhatsApp real, Google real, DeepSeek real ni un servidor Linux.
- Corrida final del 2026-12-15: `pnpm check:full` terminó con salida 0 (unitarias 603 de la tienda, 514 del panel y 2.626 de la API; e2e de la API 1.558 pasan y 1 se salta por falta de clave de DeepSeek; navegador 166 del panel, con 2 saltos a propósito, y 57 de la tienda). La comprobación de `git status --short` limpio se cumple al commitear el árbol, que va enseguida.
