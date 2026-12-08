# Goldfish Review Report

**Target:** `openspec/changes/web-order-flow/design.md` (archivo entero, 325 líneas)

Pasada extra, afirmaciones sobre el código. Cada afirmación de `design.md` sobre código o paquetes que ya existen, comprobada una por una.

## Reviewer Status

| Reviewer | Status | Archivos leídos |
| --- | --- | --- |
| `egm-codebase-details` | completed | Enteros: `design.md`, estándar, persona y unos 45 archivos de código de la API, la tienda, el panel y Astro (lista en su informe). En parte: `env.schema.ts`, `database.dbml` (50-92), `dbml.e2e-spec.ts` (1-30), `AdminLayout.astro` (1-30), partes de `astro/dist`, migraciones de stock, media y slug, `catalog.ts`, `inquiry.ts`, `stock.ts`, `ui.tsx`. No leídos: `proposal.md`, `tasks.md`, `specs/`, `contexto_revisores.md`, `ROADMAP.md`, `AGENTS.md`, `ARCHITECTURE.md`, `.ux/`, `config.yaml`, `typeorm-orders.repository.ts`, `Order.place`, contratos y fakes de `orders/testing` (salvo grep). |

## Conteo

| Resultado | Cantidad |
| --- | --- |
| Ciertas | unas 85 (conteo aproximado del revisor) |
| Falsas | 1 (`visibilitychange` en `src/lib/stock.ts`, línea 232) |
| Ciertas con matiz | 1 (línea 22, `Sec-Fetch-Site`) |
| No comprobables | 5: que el contenedor de Astro no corre el middleware y no pone `Set-Cookie` (solo se confirmó `clientAddress` vacío, `StaticClientAddressNotAvailable` y `getSetCookieFromResponse`); que `allowedDomains` acepta comodines; ventas de menos de 5 mil Bs al mes; la meta de p95 de 300 ms; «comprobado ejecutándolo» |

Evidencia principal de las ciertas (resumen del revisor): `place-order.use-case.ts` líneas 68-77, 89, 111, 120-125 y 140; `order-request.ts:56-58` y 87-96; `order-values.ts:17`; `1794900000003-CreateOrders.ts` líneas 9, 11, 31 y 35; `order.dtos.ts` 63-73, 77-97 y 119; `orders.controller.ts` 37-77 y 55; `orders.dto.ts` 38, 49 y 56; `order-results-whitelist.spec.ts:21`; `public-carts.controller.ts:13` (única ruta `@Public` del contexto); `throttling.module.ts` 28-35; `cart-issue-throttler.guard.ts` 11-20; `login-throttler.guard.ts` 10 y 17; `configure-http.ts` 36-50 y 54; `env.schema.ts` 44 y 68; `order-settings.ts` 3-12; `orders.module.ts` 36-44 y 69; `sql-catalog-pricing.ts` 3, 9, 24-31 y 51; `1794400000002-CreateProducts.ts` 20 y 28; `to-public.ts` 15-17, 23-37 y 42-49; `1794700000002-CreateProductPhotos.ts`; `1794500000001-CreateMedia.ts` 6, 14 y 15; `public-catalog.reader.port.ts:51`; `catalog.module.ts:84`; `1794700000001-AddProductSlug.ts:39`; `database.dbml` 73-84 (sin `slug` en `products`); `dbml.e2e-spec.ts` 8-15; `cacheable-json.ts` 5-20; tienda (`settings.ts:30`, `catalog.ts:65`, `format.ts:2`, `middleware.ts:16`, `nav.ts` 10-14, `MobileBottomNav.astro:39`, `p/[slug].astro` 119-135, `picker.ts` 18-25, `StoreFooter.astro:90`, `footer.test.ts` 43 y 69, `sitemap.ts:20`); Astro 7.4.8 (`schemas/defaults.js` 46-47, `origin-check.js` 46-57, `core/app/node.js` 81-107); panel (`[...path].ts` 5 y 20, `session.ts` 40 y 47, `AdminLayout.astro` 16 y 26, `media.ts:66`, `playwright.config.ts` 29-37, 43 y 49); pruebas (`test-db.ts:21`, `http.ts` 30-34, `work.ts:12`, `orders-sql.ts` 8 y 17).

## Prioritized Findings (Blockers -> Major -> Nits)

### El patrón de sondeo de `src/lib/stock.ts` con `visibilitychange` no existe - Severity: Major
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `design.md` línea 232 (D11)
* **Discrepancy Description**: `apps/admin/src/lib/stock.ts` solo tiene `waitForCommand` (línea 81), un sondeo acotado de un comando. `visibilitychange` no aparece en ningún archivo de `apps/`. No hay patrón de sondeo de lista por intervalo en el panel.
* **Rationale & Recommendation**: Quitar la referencia y especificar el sondeo: `OrdersBoard.tsx` pide la lista cada 15 s solo si `document.visibilityState === 'visible'`, se detiene al ocultarse y repite al volver.

### No se decide cómo distinguir «repetido» de «no disponible» - Severity: Major
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `design.md` líneas 82 y 87 (D3 paso 4)
* **Discrepancy Description**: El delegado usa el mismo campo `lines[i].variantId` para «La variante está repetida» (`order-request.ts:57`) y «La variante no existe o no está disponible» (`place-order.use-case.ts:182-185`). Solo difiere el texto.
* **Rationale & Recommendation**: Decidirlo en el design: detectar el duplicado en `PlaceWebOrderUseCase` antes de delegar, o exportar las constantes de mensaje y comparar por ellas.

### La lista de archivos existentes que cambian está incompleta - Severity: Major
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `design.md` D5 (línea 110), D10 (líneas 215 y 219), D2, tabla «Ubicación de cada pieza» (líneas 243-265)
* **Discrepancy Description**: `holdSeconds` obligatorio rompe el literal `OrderSettings` en 11 specs (`cancel-get-order.use-case.spec.ts:26`, `confirm-payment-races.use-case.spec.ts:18`, `confirm-payment.use-case.spec.ts:29`, `issue-cart.use-case.spec.ts:15`, `order-results-whitelist.spec.ts:17`, `place-order.use-case.spec.ts:29`, `read-cart.use-case.spec.ts:14`, `reconcile-open-orders.use-case.spec.ts:22`, `reconcile-order.use-case.spec.ts:21`, `reservation-events.subscriber.spec.ts:24`, `polling-settle-waiter.spec.ts:11`). `cartCount` y `clientIp` obligatorios en `env.d.ts` rompen el tipado de `footer.test.ts:33` y de las demás pruebas de páginas. El pie nuevo invalida `footer.test.ts:43` y `:69`. `WEB` y el `CHECK` nuevo tocan `order-migrations.e2e-spec.ts` y `value-objects.spec.ts`. La tabla de ubicación no marca cada fila como crear o modificar.
* **Rationale & Recommendation**: Sumar a la tabla una columna Crear/Modificar y una lista de archivos existentes por modificar, o declarar un helper de pruebas compartido para `OrderSettings`.

### El icono `receipt` no existe en el panel - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `design.md` línea 229
* **Discrepancy Description**: `apps/admin/src/lib/icons.ts:2-34` (`ICONS`) no lo tiene; `IconName` no lo acepta. El design no dice que hay que añadirlo.
* **Rationale & Recommendation**: Nombrar `icons.ts` como archivo por modificar o usar uno existente (`inbox`, `box`).

### `ConfirmDialog` está escrito como si existiera - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `design.md` línea 232
* **Discrepancy Description**: No existe en `apps/admin/src`; solo `MovementSheet.tsx:166` usa `<dialog>` y `ui.tsx` no tiene diálogo.
* **Rationale & Recommendation**: Marcarlo como nuevo (`components/ConfirmDialog.tsx`) siguiendo `MovementSheet.tsx:159-166`.

### El 403 sin `Sec-Fetch-Site` está descrito de forma imprecisa - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `design.md` línea 22
* **Discrepancy Description**: Sin `Sec-Fetch-Site`, `origin-check.js:53-57` solo rechaza si llega un `Origin` distinto de `url.origin`; sin `Origin`, deja pasar. Los navegadores modernos mandan `Sec-Fetch-Site: same-origin` y pasan.
* **Rationale & Recommendation**: Decir «un navegador que manda `Origin` sin `Sec-Fetch-Site`».

### Falta `lineNo` en la lista de campos de línea - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `design.md` línea 13
* **Discrepancy Description**: `order.dtos.ts:64` lleva `lineNo`; `DeskRow.lines` (línea 173) también.
* **Rationale & Recommendation**: Añadirlo.

### «Comprobado ejecutándolo» no tiene respaldo en el repo - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `design.md` línea 223
* **Discrepancy Description**: Del comportamiento del contenedor de Astro solo se confirman `clientAddress` vacío y `getSetCookieFromResponse`.
* **Rationale & Recommendation**: Una línea con el comando que dio ese resultado, o presentarlo como supuesto.
