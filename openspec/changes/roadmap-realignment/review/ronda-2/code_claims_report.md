# Goldfish Review Report

**Target:** `J:\www\Clic Moda SCZ\openspec\changes\roadmap-realignment\roadmap-draft.md` (`1-318`)

Pasada extra: verificación de afirmaciones sobre lo que ya existe en el código, los scripts, las herramientas y el repositorio.

## Reviewer Status

| Reviewer | Status |
| --- | --- |
| `egm-codebase-details` | completed |

Resumen: 37 afirmaciones revisadas. 31 confirmadas (algunas con matiz), 3 erróneas, 3 sin poder comprobar.

## Tabla de afirmaciones

| Línea | Afirmación | Veredicto | Evidencia |
| --- | --- | --- | --- |
| 94 | La cola de stock existente solo maneja ingreso, salida y ajuste | Confirmada | `services/api/ARCHITECTURE.md` §12; `docs/database.dbml` L114; `typeorm-stock-processing.adapter.ts` L196 |
| 94 | El módulo de imágenes ya tiene un barrido periódico | Confirmada, con matiz | `media/infrastructure/lifecycle/media-lifecycle.ts` L37 (`setInterval` diario, se salta con `NODE_ENV=test`, L34). Es diario; el vencimiento de reservas pide segundos. Precedente más cercano en cadencia: `StockCommandProcessor` (ARCHITECTURE.md L162) |
| 140 | Existen los roles Gerente, Despacho, Atención | Confirmada | `docs/database.dbml` L20 |
| 140 | La tabla de existencias ya tiene la columna `reserved` | Confirmada | Migración `1794400000004-CreateStockTables.ts` L7, L15-16; dbml L103 |
| 140 | El catálogo público ya resta `reserved` | Confirmada | `sql-public-catalog.reader.ts` L20, L152; `typeorm-products.repository.ts` L25-29, L103 |
| 140 | Ningún comando mueve `reserved` | Confirmada | No hay `SET reserved` en código de producción. Nota: también la leen `stock-policy.ts` L21 (`BELOW_RESERVED`), `typeorm-stock-processing.adapter.ts` L197, `stock-level.entity.ts` L54, `stock-applied.event.ts` L25-33 |
| 140 | Tipos de movimiento y eventos de dominio con entregas y reintentos | Confirmada | dbml L145-185; ARCHITECTURE.md §17 |
| 140 | Imágenes con formatos para compartir | Confirmada | ARCHITECTURE.md §14 |
| 140 | Configuración de marca y contacto | Confirmada | módulo `settings`, ARCHITECTURE.md §15 |
| 140 | Categorías, modelos con variantes de color y talla, precio por variante, fotos | Confirmada | dbml L65-98; ARCHITECTURE.md §16 |
| 141 | Pantallas del panel (inventario, productos, categorías, imágenes, configuración, tipos de movimiento) | Confirmada | `apps/admin/src/pages/` (`almacen/index.astro`, `productos/*`, `categorias.astro`, `imagenes.astro`, `configuracion.astro`, `productos/tipos.astro`) |
| 142 | Páginas de la tienda, paginación con filtros, cookie `ref` | Confirmada | `apps/shop/src/pages/*`; `catalogo.astro` L3, L27, L29; `apps/shop/src/lib/ref.ts`; `middleware.ts` |
| 143 | No existen reservas, pedidos, clientes, WhatsApp, agente, tablero, carrito | Confirmada | `services/api/src` solo tiene `identity`, `media`, `settings`, `catalog`, `inventory`; sin `cart`/`carrito`/`pedido` en `apps/shop/src` |
| 143 | "Ni despliegue" | Confirmada, con matiz | Existen `services/api/Dockerfile`, `apps/shop/Dockerfile`, `apps/admin/Dockerfile`. Falta compose de producción, HTTPS y copias |
| 159 | Existen identidad, catálogo, inventario, medios, configuración | Confirmada | `services/api/src/{identity,catalog,inventory,media,settings}` |
| 171 | Tienda y panel no duplican reglas de negocio | **Errónea (parcial)** | ARCHITECTURE.md L178 y L190: el panel copia `computeCrop` (`apps/admin/src/lib/crop.ts`) y la paleta (`palette.ts`) |
| 175 | `ARCHITECTURE.md` con `src/<contexto>/{domain,application,infrastructure}`, puertos con token, prueba de contrato | Confirmada | ARCHITECTURE.md §2, §3, §8 |
| 178 | El hook de commit corre secretos, lint, pruebas y build de los tres proyectos | **Errónea (parcial)** | `.husky/pre-commit` L5-18: `verify:projects`, `lint-staged`, `lint:all`, `test:all`, `build:all`. Secretos solo en archivos en staging (`.lintstagedrc.mjs` L7), no `pnpm secrets:scan` |
| 178 | Funciones de 25 líneas como máximo | Confirmada | `max-lines-per-function` max 25 en `apps/admin/eslint.config.mjs` L19, `apps/shop/eslint.config.mjs` L19, `services/api/.oxlintrc.json` L6 |
| 179 | Existen `.ux/` y los skills `ux-plan-review`, `ux-check`, `modern-web-guidance` | Confirmada, con matiz | `.ux/config.yaml`; `agent/skills/*/SKILL.md`. `modern-web-guidance` está sin versionar (`??` en git status) |
| 188 | Imágenes: disco / S3 ya existe | Confirmada | ARCHITECTURE.md §14 (`MEDIA_STORAGE=s3\|disk`; el adaptador S3 corre sobre SeaweedFS) |
| 190 | La API ya publica eventos | Confirmada, con matiz | dbml L155-163; ARCHITECTURE.md §17. Solo se publica el evento de stock; sin suscriptores en producción (ARCHITECTURE.md L211) |
| 288 | `customer-accounts` existe como change | Confirmada | `openspec/changes/customer-accounts/proposal.md` (sin versionar) |
| 288 | Rama `parked/customer-accounts` | No existe todavía | Es acción futura del bloque 0 (L328), no un estado actual. No es hallazgo |
| 298 | Tag `demo-aprobada` | Confirmada | `.git/refs/tags/demo-aprobada`; README L7, L103 |
| 299 | Rama `origin/demo/movil-first` | Confirmada | `.git/refs/remotes/origin/demo/movil-first` |
| 299 | Existe `origin/gh-pages` | Confirmada | `.git/refs/remotes/origin/gh-pages` |
| 299 | La demo está publicada desde `origin/gh-pages` | **No se pudo comprobar** | Solo se vio que la referencia existe |
| 300 | `docs/prototipo/auditoria.md` | Confirmada | Archivo existe; commit "docs(prototipo): auditoria del prototipo desde el tag demo-aprobada" |
| 306 | `openspec/changes/` | Confirmada | Directorio existe |
| 307 | `openspec/specs/` | **No se pudo comprobar** | No se abrió; los commits lo dan por existente |
| 310 | `pnpm check` = proyectos, secretos, lint, pruebas y build | Confirmada | `package.json` L49 |
| 311 | `pnpm check:full` = `check` más pruebas con BD real y flujos del panel | Confirmada | `package.json` L50; README L83-84 |
| 312 | El hook de commit corre `pnpm check` | **Errónea** | `.husky/pre-commit` no llama a `pnpm check`; ver hallazgo 1 |
| 313 | `.ux/`, `ux-plan-review`, `ux-check` | Confirmada | Ver L179 |
| 314 | `modern-web-guidance` | Confirmada, sin versionar | `agent/skills/modern-web-guidance/SKILL.md` |
| 315 | `ref` es el código del enlace del Live | Confirmada | `apps/shop/src/lib/ref.ts`; README L78 |
| 286-292 | Numeración "Rebanada 3…8" del plan del 2026-11-11 | **No se pudo comprobar** | `openspec/ROADMAP.md` solo se leyó en la cabecera (fecha de L3) |

## Prioritized Findings (Blockers -> Major -> Nits)

### El hook de commit no corre `pnpm check` - Severity: Major
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `312` (Glosario), `178` (Reglas transversales); relacionado con la puerta del bloque 0 en `336`
* **Discrepancy Description**: El texto dice que el hook corre `pnpm check`. `.husky/pre-commit` (L5-18) corre `verify:projects`, `lint-staged`, `lint:all`, `test:all` y `build:all`. Los secretos se escanean solo en archivos en staging (`.lintstagedrc.mjs` L7), mientras que `pnpm check` escanea todo el repositorio (`package.json` L51, `secretlint "**/*"`). El README L94 repite la misma imprecisión.
* **Rationale & Recommendation**: Reescribir las dos frases para decir que el hook corre un conjunto equivalente salvo que los secretos se escanean solo en staging. Si el plan quiere que ambos coincidan, anotarlo como trabajo pendiente. La puerta del bloque 0 ("`pnpm check` pasa") es más amplia que el hook; conviene saberlo.

### "Tienda y panel no duplican reglas de negocio" contradice ARCHITECTURE.md - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `171`
* **Discrepancy Description**: El panel copia a propósito `computeCrop` y la paleta (ARCHITECTURE.md L178 y L190), con pruebas de casos fijos.
* **Rationale & Recommendation**: Si la frase describe la meta, está bien. Si describe el estado actual, nombrar la excepción acotada.

### "Ni despliegue" no refleja los Dockerfiles existentes - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `143`
* **Discrepancy Description**: Existen Dockerfiles de api, shop y admin. Falta compose de producción, HTTPS, copias y guía de operación.
* **Rationale & Recommendation**: Decir "Dockerfiles listos, sin compose de producción" para que `production-deploy` no los trate como inexistentes.

### Matices menores sin error (sugerencias) - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `94`, `140`
* **Discrepancy Description**: (a) L94: el barrido de imágenes es diario y se salta en pruebas; el de reservas necesita segundos. (b) L140: `reserved` ya lo leen la política de stock, las consultas del panel y el evento `StockApplied.availableAfter`, no solo el catálogo público.
* **Rationale & Recommendation**: Aclararlo para que `orders-reservations` entienda que el trabajo es escribir la columna, no leerla.

## No se pudo comprobar (no son hallazgos)

* L299: que `gh-pages` publique la demo móvil y que `demo/movil-first` contenga los pedidos por WhatsApp que vieron los socios.
* L307: contenido de `openspec/specs/`.
* L286-292: numeración y contenido de las rebanadas del plan del 2026-11-11 en `openspec/ROADMAP.md`.
* L142: "datos estructurados de producto" (solo se vio el nombre de `product-seo.test.ts`) y la cookie de sesión del `ref`.
* L141: la matriz color por talla (no se abrieron los componentes de `apps/admin/src/components`).
* L203: precio de 360dialog, regla de Meta del 2026-10-01 y aceptación de números +591. Son datos externos al repositorio.

## Archivos leídos por el revisor

- `C:/Users/SISTEMA/.claude-personal/plugins/cache/egm/egm/0.1.1/agents/codebase_details.md`
- `C:/Users/SISTEMA/.claude-personal/plugins/cache/egm/egm/0.1.1/resources/document_standards/implementation-readiness-standard.md`
- `J:\www\Clic Moda SCZ\openspec\changes\roadmap-realignment\roadmap-draft.md` (completo)
- `J:\www\Clic Moda SCZ\services\api\ARCHITECTURE.md`
- `J:\www\Clic Moda SCZ\README.md`
- `J:\www\Clic Moda SCZ\package.json`
- `J:\www\Clic Moda SCZ\docs\database.dbml`
- `J:\www\Clic Moda SCZ\.husky\pre-commit`
- `J:\www\Clic Moda SCZ\services\api\src\media\infrastructure\lifecycle\media-lifecycle.ts`
- `J:\www\Clic Moda SCZ\services\api\Dockerfile` (primeras 12 líneas)
- `J:\www\Clic Moda SCZ\openspec\ROADMAP.md` (primeras 12 líneas)
- Búsquedas en `services/api/src`, `apps/shop/src`, `apps/admin/src`, `.git/refs`, `.git/logs/HEAD`, `.lintstagedrc.mjs`, `.secretlintrc.json`, configuraciones de lint, directorios de skills, `.ux` y `docs/prototipo`.
