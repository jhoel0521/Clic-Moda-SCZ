# Goldfish Review Report

**Target:** `openspec/changes/customer-accounts/design.md` (archivo entero)

Pasada extra, afirmaciones sobre el código. Cada afirmación de `design.md` sobre código o paquetes que ya existen se comprobó una por una. Las piezas de `web-order-flow` se comprobaron contra sus documentos.

## Reviewer Status

| Reviewer | Status | Archivos leídos |
| --- | --- | --- |
| `egm-codebase-details` | completed | Enteros: `design.md`, estándar, persona, `web-order-flow/design.md`, y del código: `staff-jwt-auth.provider.ts`, `authentication.options.ts`, `identity.module.ts`, `roles.guard.ts`, `roles.decorator.ts`, `auth.controller.ts`, `app.module.ts`, `domain-error.filter.ts`, `clock.module.ts`, `clock.port.ts`, `throttling.module.ts`, `login-throttler.guard.ts`, `public-catalog.reader.port.ts`, `list-public-catalog.use-case.ts`, `customers-directory.adapter.ts`, `1794900000003-CreateOrders.ts`, `StoreHeader.astro`, `middleware.ts`, `env.d.ts`, `icons.ts`, `session.ts` del panel, y del paquete 0.1.5: interfaces de almacenes, `testing/index.d.ts`, registro, guard, proveedor de cookie, servicios de sesión y entrada, utilidades de cookies, origen y duración, `oidc.service.js`, `oidc.presets.js`, `authentication.storage.js`, definición del módulo, decorador, `package.json`. En parte: `oidc.client.js`, `password-hasher.service.js`, `password-reset.service.js`, `oidc.interface.d.ts`, `test/support/http.ts`, `AdminLayout.astro`, `pages/api/[...path].ts`, `sql-public-catalog.reader.ts`, `to-public.ts`, `orders.controller.ts`, `orders.repository.port.ts`, `env.schema.ts`, `ROADMAP.md`, specs de `web-order-flow` por búsqueda. No leídos: `contexto_revisores.md`, `config.yaml`, `AGENTS.md`, `ARCHITECTURE.md`, `proposal.md`, `tasks.md` y specs del plan, `.ux/`, el resto del código. |

## Conteo

| Resultado | Cantidad |
| --- | --- |
| Ciertas | 52 |
| Falsas o inexactas | 2 (F1, F2) |
| No comprobables | 2 (N1, N2) |

Además hay dos huecos (H1, H2) que no son afirmaciones falsas pero obligan a decidir al construir.

## Prioritized Findings (Blockers -> Major -> Nits)

### F1. La comprobación de almacenes al arrancar solo ocurre en producción - Severity: Major
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `design.md` línea 87 (D3)
* **Discrepancy Description**: el design dice que el paquete «comprueba la falta de almacenes al iniciar». `dist/storage/authentication.storage.js` líneas 220-228 y 254-256: el error solo se lanza con `NODE_ENV=production` y sin `allowInMemoryStorage`. En desarrollo y en las e2e, un `sessions` u `oidcStates` sin registrar cae en silencio al almacén en memoria. Una e2e pasaría sin los almacenes de Postgres y la falla saldría en producción.
* **Rationale & Recommendation**: escribir «solo en producción» y sumar a la tarea del almacén una prueba que lea `AuthenticationStorage` y compruebe que `sessions` y `oidcStates` son los de TypeORM.

### H1. `publicOrderFrom` no tiene los datos que pide la vista pública - Severity: Major
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `design.md` líneas 227-229 (D9)
* **Discrepancy Description**: el spec de `web-order-flow` (`specs/web-checkout/spec.md` línea 78) exige por línea `lineNo`, `sku`, `productName`, `slug`, `size`, `color`, `units`, `priceCents`, `status` y `photo`, y `totalCents` en el pedido. La fila de D9 trae por línea solo `variantId`, `units`, `priceCents` y `status`; `LineDescription` (D7 de `web-order-flow`) no trae `lineNo` ni `sku`. No se dice de dónde sale `totalCents`.
* **Rationale & Recommendation**: sumar `lineNo` y `sku` a las líneas de la fila (están en `order_lines`, migración `1794900000003`) y declarar `totalCents` como suma de `units × priceCents`.

### H2. `cards(productIds)` devuelve un mapa por id, pero el lector del catálogo no entrega el id - Severity: Major
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `design.md` líneas 260-265 (D11)
* **Discrepancy Description**: `catalog/domain/public-catalog.reader.port.ts` líneas 14-27: `PublishedProduct` no tiene `id`. El SQL selecciona `p.id` (`sql-public-catalog.reader.ts` línea 67) pero no sale del puerto. `toCard` (`catalog/application/support/to-public.ts`) trabaja sin id.
* **Rationale & Recommendation**: decir que `cardsByIds` devuelve `{ id, product }[]` o que `PublishedProduct` gana `id`, y nombrarlo como cambio al contrato existente del lector. (La tarea 6.1 ya dice «`PublishedProduct` suma `id`»; el design no.)

### N1. `mergeCarts` «aplica `addLine` línea por línea (mismo SKU: gana la cantidad mayor)» - Severity: Major
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `design.md` línea 315 (D14)
* **Discrepancy Description**: no comprobable. `web-order-flow` D10 solo dice que `addLine`, `setUnits` y `removeLine` devuelven `{ lines, outcome }`; su spec `shop-cart` línea 21 dice que agregar un SKU repetido suma 1. No dice que `addLine` acepte cantidad ni que no sume. Con esa firma, «gana la cantidad mayor» queda sin decidir.
* **Rationale & Recommendation**: definir qué función se llama (por ejemplo `addLine` con cantidad N si el SKU no está; `setUnits` con el mayor si ya está) y cómo se lee `outcome` (`over-pairs`, `over-lines`) para llenar `dropped`.

### F2. `GOOGLE_ISSUER ?? …` no cubre la cadena vacía - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `design.md` línea 103 (D4) frente a línea 292 (D13)
* **Discrepancy Description**: D13 da «vacía» como valor por defecto. Con `??`, una variable vacía queda `''`, y `oidc.client.js` línea 105 lanza «needs an issuer».
* **Rationale & Recommendation**: usar `||`, o decir que el esquema convierte vacío en `undefined`.

### N2. Comportamiento de `fetch` en Node 26 - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `design.md` línea 31
* **Discrepancy Description**: no comprobable leyendo: que no mande `Sec-Fetch-Site` ni `Origin`, que deje poner `cookie` y que exista `getSetCookie()`. La versión sí está fijada (`apps/shop/package.json` exige `node >=26`; Dockerfile `node:26-alpine`).
* **Rationale & Recommendation**: que la tarea de `account-api.ts` lo asegure con una prueba; `check:proxy` cubre parte.

### `AccountPhone` debe lanzar `FieldValidationError`, no `ValidationError` - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `design.md` líneas 33 y 141 (D6)
* **Discrepancy Description**: `InvalidPhoneNumberError` de `customers` hereda de `ValidationError`, que el filtro (`domain-error.filter.ts` línea 16) traduce a 400. Copiar esa regla daría 400 y no 422.
* **Rationale & Recommendation**: decir que `AccountPhone` lanza `FieldValidationError` (422).

### El emisor de prueba necesita más claims y el mismo `issuer` - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `design.md` línea 187 (D7)
* **Discrepancy Description**: el paquete exige `iss`, `aud`, `sub`, `exp`, `iat` y `nonce`, y que el discovery publique `issuer` idéntico (`oidc.client.js` líneas 80, 204-232). El design solo nombra `nonce` y `sub`. (La tarea 7.3 sí los lista.)
* **Rationale & Recommendation**: nombrarlos en D7.

### Los almacenes deben omitir los opcionales, nunca devolver `null` - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `design.md` línea 58 (D1)
* **Discrepancy Description**: `session-store.interface.d.ts` línea 34 pide campos opcionales ausentes, no `null`.
* **Rationale & Recommendation**: decirlo en el mapeo de `customer_sessions`.

### «Por número normalizado» sin función - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `design.md` línea 241 (D10)
* **Discrepancy Description**: no dice con qué función se normaliza el número en `CustomerLoginThrottlerGuard`.
* **Rationale & Recommendation**: nombrarla (la tarea 7.1 dice «recortado»).

## Afirmaciones comprobadas como ciertas (resumen del revisor)

- **Código existente:** `users` exige correo (`1794323672897-CreateUsers.ts:8`); `StaffJwtAuth` rechaza sin roles y se registra con orden 0 por defecto; `@Roles` pone el guard de ruta; `identity.module.ts:41-65` usa `forRootAsync`, `buildAuthenticationOptions` y `registerSource({ refreshTokens })`; `allowInMemoryStorage: false` (`authentication.options.ts:27`); techo de 8 horas (`authenticate-staff.use-case.ts:19`); `PhoneNumber` con la regex citada; filtro 422/401/403/404/409 sin 410 (`domain-error.filter.ts:15-22`); `ClockModule` no global con `CLOCK`; `orders.created_by` uuid sin FK y nombres `PK_/UQ_/FK_/CK_/IDX_`; `orders.controller.ts` con `@CurrentUser()` y `@Roles`; `isOrderId`; `OrderNotFoundError` 404; `OrdersRepository.modify`; `CustomersDirectoryAdapter`; `LoginThrottlerGuard` con `getTracker` y `handleRequest`; `ThrottlingModule` global; `startApp({ env, overrides })`; `FakeClock`; `TABLES` en la e2e del dbml; `GET /auth/me` sin `@Roles`; `StoreHeader.astro` con logo y lupa de 44 px y, desde `md`, menú y WhatsApp; `data-live="cta"` en `p/[slug].astro:119`; puerto 10012; `Permission`, `GRANTS` y `allLinks` del panel; `ROADMAP.md` líneas 18 y 331.
- **Paquete 0.1.5:** orden del guard y primer ganador; `providers` con `instanceof` y clases abstractas; `@Authenticate` con `public: false`; `@Public()` sin proveedores; `order` repetido falla; `SessionCookieProvider` devuelve `null` y descarta; nombres `__Host-sid` / `sid`; rechazo de `__Host-`, `__Secure-` y `SameSite=None` sin `Secure`; regla de origen; `start`/`finish` de OIDC con 400/401/502; `oidc_tx` sin opción de nombre; `providers` como función y 404; `oidc` y resolvedor juntos; `google()` fija el emisor; flujo `link` con 403; `http` solo en loopback; `registerSource`; `authenticationStoreContract` con `maxPending + 2`; `signIn`, `rotateSession`, `revokeAll` con `except`, `signOutEverywhere`; comportamiento fuera de un handler; `PasswordHasher.verify(pw, undefined)`; `PasswordResetService` por correo; `forRootAsync` con `imports`; opciones `session.now`, `metadata`, `cookie`, `oidc.now`, `transactionTtl`, `oidc.cookie`; duraciones `'30d'`.
- **Piezas de `web-order-flow`** comprobadas en su `design.md`: `PlaceWebOrderCommand`, `PlaceWebOrderUseCase`, `PublicOrderResult`, `toPublicOrder`, `WebOrderThrottlerGuard`, `WEB_ORDER_WINDOW_SECONDS`, `LineDescriptionsPort.describe`, `OrderDeskReader` con `expiresAt`, `toE164Bo`, `checkout-rules.ts`, `placeWebOrder`, `ultimo_pedido`, la cookie `carrito`, `testLocals`, `setCookies`, `check:proxy`, `proxy-paths.ts`.
