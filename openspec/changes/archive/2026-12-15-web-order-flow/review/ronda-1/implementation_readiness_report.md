# Goldfish Review Report

**Target:** `openspec/changes/web-order-flow/tasks.md` (archivo entero, 418 líneas)

Etapa 9, listo para construir. Pregunta: ¿cada tarea se puede ejecutar sola y en orden? Archivos que no existen, dependencias sin declarar, pruebas que no pueden correr, verificaciones que fallarían, tareas demasiado grandes.

Cuando dos o tres revisores dieron severidades distintas al mismo hallazgo, el título lleva la más alta y «Reviewer Lens» dice la de cada uno.

## Reviewer Status

| Reviewer | Status | Archivos leídos |
| --- | --- | --- |
| `egm-implementation-readiness` | completed | Enteros: `tasks.md`, `contexto_revisores.md`, persona, estándar, `apps/shop/src/pages/robots.txt.ts`, `specs/shop-catalog-pages/spec.md` (líneas 20-31). En parte (búsquedas): `order-migrations.e2e-spec.ts`, `docs/database.dbml`, `package.json` raíz, archivos de `services/api/src/orders`, `apps/shop`, `apps/admin`. No leídos: `proposal.md`, `design.md`, los demás specs, `config.yaml`, `ROADMAP.md`, los `AGENTS.md`, `ARCHITECTURE.md`, `.ux/`. |
| `egm-codebase-details` | completed | Enteros: `tasks.md`, `contexto_revisores.md`, estándar, persona, `.husky/pre-commit`, `package.json` raíz, unos 15 archivos de `apps/shop` (incluido `eslint.config.mjs`), 4 de `apps/admin`, 14 de la API. En parte: `design.md` (solo 148-196), `catalog-pricing.contract.ts` (1-80), búsquedas en `env.schema.ts`, `ARCHITECTURE.md`, `public-catalog.e2e-spec.ts`, `playwright.config.ts`, `config.e2e-spec.ts`, `ui.tsx`, `routes.test.ts`. No leídos: `proposal.md`, los specs, `config.yaml`, `ROADMAP.md`, `AGENTS.md`, `.ux/`, el resto de `design.md`, `orders.module.ts`, `place-order.use-case.ts` (solo grep), `database.dbml`, `.env.example`. |
| `egm-style` | completed | Enteros: `tasks.md`, persona. No leídos: todo lo demás (contexto, design, specs, código). |

## Prioritized Findings (Blockers -> Major -> Nits)

### El lint de la tienda rechaza los `.mjs` nuevos y el commit falla - Severity: Blocker
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `tasks.md` 8.1 (líneas 272-277) y 8.9 (líneas 327-335); `apps/shop/eslint.config.mjs`
* **Discrepancy Description**: `js.configs.recommended` trae `no-undef`; el único global declarado es `process`, y solo para `*.config.{js,mjs,ts}`. `typescript-eslint` apaga `no-undef` solo en `.ts`. `scripts/check-proxy.mjs` usará `process`, `console`, `fetch`, `setTimeout` y `URL`, y `allowed-domains.mjs` usará `new URL(…)`. `pnpm lint:all` del hook falla y el commit se bloquea.
* **Rationale & Recommendation**: Sumar `apps/shop/eslint.config.mjs` a los archivos de 8.1 (o 8.9) con un bloque `files: ['allowed-domains.mjs', 'scripts/**/*.mjs']` y los globals de Node, o escribir `allowed-domains` como `.ts`.

### `createStatusCode` no acepta lo que devuelve `PlaceWebOrderUseCase` - Severity: Blocker
* **Reviewer Lens:** `egm-codebase-details` (Blocker; dice que el dueño puede bajarlo a Major), `egm-style` (Major, «`createStatusCode` no se ubica»)
* **Affected Scope:** `tasks.md` 5.4 (líneas 211-216) y 4.3; `services/api/src/orders/infrastructure/http/orders.dto.ts:49`
* **Discrepancy Description**: `createStatusCode(result: PlaceOrderResult)` lee `result.order.status` y `result.replayed`. 4.3 devuelve `{ order: PublicOrderResult, replayed }`, que no es `PlaceOrderResult`: no compila. Nadie decide el cambio y `orders.dto.ts` no está en los archivos de 5.4.
* **Rationale & Recommendation**: En 5.4, «modifica `orders.dto.ts`: `createStatusCode` recibe `{ order: { status: OrderStatus }; replayed: boolean }`» y una prueba.

### Archivos que la tarea modifica y no lista, o deja a un `grep` - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness` (Major y Nit), `egm-codebase-details` (Major), `egm-style` (Nit)
* **Affected Scope:** `tasks.md` 1.1 (21-27), 1.2 (28-33), 2.3 (línea 73), 3.1 (línea 82), 5.3 (línea 206)
* **Discrepancy Description**: 1.1 pide `InvalidOrderNumberError` en `order.errors.ts`, que no está en «Archivos». 1.2 corrige `orders.repository.port.ts`, tampoco listado. 2.3 y 3.1 dejan los archivos a un `grep`; 5.3 usa `grep "48"`, que devuelve varios archivos. El estándar pide una lista cerrada de escritura.
* **Rationale & Recommendation**: Nombrar las rutas: 3.1 → `services/api/src/orders/testing/fakes.spec.ts` y `services/api/test/orders/typeorm-orders.e2e-spec.ts`; 2.3 → los archivos que construyen un `OrderSettings` (11 specs más `orders-wiring.e2e-spec.ts`); 5.3 → `services/api/test/catalog/public-catalog.e2e-spec.ts` (con `countQueries`).

### Tarea 8.2 demasiado grande - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-style` (Nit)
* **Affected Scope:** `tasks.md` 8.2 (líneas 279-284)
* **Discrepancy Description**: Unos 20 archivos y tres cambios sin relación (IP de la clienta, carrito en la navegación, `locals` de prueba). Riesgo de que `pnpm test` falle por una prueba que pinta páginas y no está en la lista. `readCart(<cookie>)` deja un marcador sin rellenar; «Carrito, N pares» no dice el singular que 8.9 espera («Carrito, 1 par»).
* **Rationale & Recommendation**: Partir en 8.2a (`client-ip`, `locals.ts`, `env.d.ts`, middleware y las 5 pruebas) y 8.2b (carrito en la navegación). Pedir un `grep` de `container|renderToString` en las pruebas. Escribir la expresión de `readCart` y el singular.

### Tarea 5.4 demasiado grande y con huecos - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`
* **Affected Scope:** `tasks.md` 5.4 (líneas 211-216)
* **Discrepancy Description**: Crea 3 archivos, toca el módulo y cubre unos 18 escenarios más un caso con otro `startApp` y trabajadores. «Un cuerpo con `lines` que no es lista responde 400» no tiene escenario. El esquema del cuerpo y los valores de `deliveryMode` se delegan a D4. No se dice cómo llega `ref` (para SPI «Reference reaches the web order»).
* **Rationale & Recommendation**: Partir en 5.4a (`POST`, idempotencia, validaciones), 5.4b (`GET`, lista blanca, «Staff order is not public», `Cache-Control`) y 5.4c (`B-0001`, `ref`, creador nulo, 201 directo). Fijar el cuerpo y el campo `ref`.

### Tarea 8.4 demasiado grande y con conceptos sin definir - Severity: Major
* **Reviewer Lens:** `egm-codebase-details` (Major, tamaño), `egm-style` (Nit, conceptos)
* **Affected Scope:** `tasks.md` 8.3 (línea 288) y 8.4 (líneas 293-298)
* **Discrepancy Description**: Formulario, script, normalización, errores y 11 escenarios en una tarea. «Aviso de un solo uso», `ultimo_pedido`, «la normalización» y «los errores del spec» no se definen en la tarea.
* **Rationale & Recommendation**: Partirla. Nombrar la cookie `carrito_aviso`, definir `ultimo_pedido`, decir «el teléfono con `toE164Bo`» y remitir los errores a SK.

### 8.8 no toca el archivo que cubre `robots.txt` y no tiene «Hace» - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness` (Major), `egm-codebase-details` (Major), `egm-style` (Nit)
* **Affected Scope:** `tasks.md` 8.8 (líneas 321-325)
* **Discrepancy Description**: El título dice «Pie y `robots.txt`». El cambio va en `buildRobots` (`apps/shop/src/lib/sitemap.ts:20`, listado), pero la prueba de `/robots.txt` hoy vive en `apps/shop/src/pages/discovery.test.ts:43`, no listado. No hay «Hace» con el texto del pie ni las líneas `Disallow`.
* **Rationale & Recommendation**: Escribir «Hace»: texto del pie y `Disallow: /carrito`, `Disallow: /pedido/` en `buildRobots`; probar en `sitemap.test.ts` o sumar `discovery.test.ts`.

### 2.2: la fábrica del módulo no se puede probar como está - Severity: Major
* **Reviewer Lens:** `egm-codebase-details` (Major), `egm-style` (Nit)
* **Affected Scope:** `tasks.md` 2.2 (líneas 65-70); `throttling.module.ts:26-36`; `throttling.spec.ts`
* **Discrepancy Description**: La fábrica es una función anónima dentro de `forRootAsync` y no se exporta; `throttling.spec.ts` arma `ThrottlerModule.forRoot` a mano. «Si las hay» deja una decisión: las pruebas de `CartIssueThrottlerGuard` existen (`throttling.spec.ts:54-66, 79-87`).
* **Rationale & Recommendation**: Extraer y exportar `throttlerOptions(config)` y probarla con un `ConfigService` falso, o probar por `startApp`. Decir que se calquen las pruebas existentes del guard.

### 3.5 choca con D8 en la firma del fake - Severity: Major
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `tasks.md` 3.5 (líneas 108-113); `design.md` línea 182
* **Discrepancy Description**: El design dice `seed(row, productNames)`; la tarea define `seed(input)` con otra forma. La regla de la línea 13 obliga a parar.
* **Rationale & Recommendation**: Alinear uno de los dos.

### 3.6 no dice cómo busca el fake - Severity: Major
* **Reviewer Lens:** `egm-codebase-details` (Major), `egm-style` (Nit)
* **Affected Scope:** `tasks.md` 3.6 (líneas 115-119), 3.8 (línea 130)
* **Discrepancy Description**: Sin «Hace». Las reglas (posición, subcadena del teléfono, texto sin mayúsculas con comodines escapados sobre nombre, quien recibe, producto y SKU) solo están en D8. `seedDeskOrder` se nombra antes de que 3.7 lo cree. 3.8 dice «las cuatro formas» sin nombrarlas.
* **Rationale & Recommendation**: Copiar las reglas o citar «D8, Búsqueda»; decir «`seedDeskOrder`, que crea 3.7»; nombrar código, posición, teléfono y texto.

### 9.5 sin datos para correr - Severity: Major
* **Reviewer Lens:** `egm-codebase-details` (Major), `egm-style` (Major)
* **Affected Scope:** `tasks.md` 9.5 (líneas 372-376); `apps/admin/e2e/support/start-api.mjs`; `apps/admin/e2e/support/session.ts:20`
* **Discrepancy Description**: No da la URL de la API de flujos (el puerto `10018` está en `start-api.mjs`); el proxy del panel no permite `public/orders`. `createProduct` devuelve solo `{ categoryName }` y manda variantes sin SKU; no dice de dónde sale el SKU. No dice cómo se levantan la API y la base de flujos.
* **Rationale & Recommendation**: Poner `http://localhost:10018`, la forma de leer el SKU del producto creado y el comando de arranque (o decir que `start-api.mjs` lo hace).

### 9.1: mover `allowed` deja fuera piezas; matriz de permisos y `readOnly` sin definir - Severity: Major
* **Reviewer Lens:** `egm-codebase-details`, `egm-style`
* **Affected Scope:** `tasks.md` 9.1 (líneas 344-349); `apps/admin/src/pages/api/[...path].ts:5-14`
* **Discrepancy Description**: `allowed` depende de `ALLOWED` e `isSettings`; la tarea solo mueve `isMedia` y `allowed`, y el proxy no compilaría. No hay tabla rol × permiso. «`readOnly` nuevo» no dice qué es.
* **Rationale & Recommendation**: Mover también `ALLOWED` e `isSettings`. Dar la tabla (Atención y Gerente: `orders:read` y `orders:write`; Despacho: `orders:read`). Decir que `readOnly` es la variable de `AdminLayout.astro`.

### 1.3 cita un helper que el archivo de ejemplo no usa - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness` (Major), `egm-codebase-details` (Nit)
* **Affected Scope:** `tasks.md` 1.3 (línea 38); `services/api/test/orders/order-migrations.e2e-spec.ts` líneas 3 y 138
* **Discrepancy Description**: `order-migrations.e2e-spec.ts` usa `newDataSource`, `undoUntil` y `restoreMigrations` de `test/inventory/legacy-migrations.ts`, no `undoLastMigration` (que es el método del `DataSource`). `undoUntil(db, 'CreateOrders1794900000003')` ahora también corre el `down` nuevo, que pasa solo sin pedidos `WEB`.
* **Rationale & Recommendation**: Nombrar los helpers y su ruta; deshacer la última migración con `db.undoLastMigration()` una vez; exigir `restoreMigrations` en `afterAll`; decir que la e2e existente corre sin pedidos `WEB`.

### Firmas y nombres que la tarea remite al design sin escribirlos - Severity: Major
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `tasks.md` 3.1 (81-84), 3.2 (88-89), 3.4 (103-104), 4.3 (153-154), 5.1 (línea 191), 5.2 (línea 199), 7.2 (256-259)
* **Discrepancy Description**: «La firma del design» (3.1, y su Verifica 2 sin comando); «la misma regla que el SQL» y «la interfaz y el token del design» (3.2); `DeskSearch` sin forma ni regla de dígitos (3.4); «los cinco pasos del design» y «el directorio de clientas» (4.3); «las cuatro rutas existentes» (5.1); `seesAllOrders(user)` sin ubicar (5.2); «Hace (D10).» vacío, `formatBs` sin decir si existe y «15:40» sin zona (7.2). El revisor no leyó `design.md` y avisa que varios se resuelven allí, aunque la tarea siga débil.
* **Rationale & Recommendation**: Escribir en cada tarea la firma, el tipo, la regla o la lista, o citar la sección exacta de D*.

### Criterios de 8.10 y 9.6 no comprobables - Severity: Major
* **Reviewer Lens:** `egm-style` (Major), `egm-implementation-readiness` (Nit), `egm-codebase-details` (Nit)
* **Affected Scope:** `tasks.md` 8.10 (337-340) y 9.6 (378-381)
* **Discrepancy Description**: Sin «Archivos». «Lo que marque como bloqueante (Fitts y Hick)» y «mide a 360 y 390 px en el navegador del desarrollo» no dicen herramienta, medida ni resultado.
* **Rationale & Recommendation**: Nombrar herramienta y criterio (sin desplazamiento horizontal, controles de al menos 44 px, o el valor de SC «Phone width» y SCP «Every control is large enough»), o decir que lo corre el dueño.

### 9.4: qué pasa a los 30 s y qué dice el 409 - Severity: Major
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `tasks.md` 9.4 (línea 367)
* **Discrepancy Description**: «Sondeo cada 2 s hasta 30 s» sin decir qué pasa al agotarse; «409 en palabras» sin texto.
* **Rationale & Recommendation**: Escribir «Sigue confirmando; revisa en un momento» (D11) y remitir el 409 a un escenario AO.

### 10.2 sin el texto de las notas - Severity: Major
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `tasks.md` 10.2 (líneas 393-394)
* **Discrepancy Description**: No dice qué texto lleva cada nota de `database.dbml`.
* **Rationale & Recommendation**: Dar el texto literal o decir que se redacta desde D12.

### 1.2 sin `as const` - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `tasks.md` línea 29; `order-values.ts:17`
* **Discrepancy Description**: `OrderSource` depende de `as const`.
* **Rationale & Recommendation**: Escribirlo.

### `allowed-domains.mjs` importado desde TypeScript - Severity: Nit
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** `tasks.md` 8.1 (línea 273)
* **Discrepancy Description**: La prueba en `src/lib/` importa un `.mjs` de la raíz; `astro check` podría fallar sin declaración (suposición no verificada del revisor).
* **Rationale & Recommendation**: Dar la ruta de import y, si hace falta, un `.d.mts`.

### `check-proxy.mjs` sin aviso si falta `dist` - Severity: Nit
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** `tasks.md` 8.9 (327-334)
* **Discrepancy Description**: No se comprobó que el adaptador genere `dist/server/entry.mjs`.
* **Rationale & Recommendation**: Que el script falle con mensaje claro si falta.

### 10.3 verifica algo que no lee - Severity: Nit
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** `tasks.md` 10.3 (línea 400)
* **Discrepancy Description**: `test/config.e2e-spec.ts` no lee `.env.example`.
* **Rationale & Recommendation**: Comprobar con `grep` que las dos claves estén en el archivo.

### Cierre de las tareas de documentación y `git status` limpio - Severity: Nit
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-style`
* **Affected Scope:** `tasks.md` línea 8 y 10.1-10.5
* **Discrepancy Description**: El cierre usa `<proyecto>` y `tsc`; en `docs/` y `openspec/` no hay proyecto. 10.5 pide `git status` limpio y hoy hay `review/` sin versionar.
* **Rationale & Recommendation**: Decir que `format` se salta y `tsc` corre solo si cambió código; decidir si `review/` se versiona.

### Columnas obligatorias de `media_assets` y `product_photos` - Severity: Nit
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** `tasks.md` 3.3 (línea 95)
* **Discrepancy Description**: Se remite a `database.dbml` sin enumerarlas.
* **Rationale & Recommendation**: Listarlas.

### `skuCases` necesita el SKU de la variante sembrada - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `tasks.md` 3.1 (línea 83)
* **Discrepancy Description**: `VariantSpec.addVariant` devuelve solo el id.
* **Rationale & Recommendation**: Aclarar que el SKU se saca de `pricing.price([id])`.

### «Verifica: la `.spec.ts`» sin comando - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `tasks.md` 4.1-4.5 (líneas 141, 148, 164, 171, 178)
* **Discrepancy Description**: Las demás tareas dan el comando.
* **Rationale & Recommendation**: `pnpm --dir services/api test <ruta>`.

### `formatBs` recibe decimales y la API da centavos - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `tasks.md` 7.2 y 8.5; `apps/shop/src/lib/format.ts:2`
* **Discrepancy Description**: `formatBs(decimal: string)` recibe `"349.90"`; la vista pública da `priceCents` y `totalCents`. No se dice dónde se convierte.
* **Rationale & Recommendation**: Decirlo, tras comprobar el spec de la vista pública.

### `photoUrl` frente a `variantUrl` - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `tasks.md` 9.2 (línea 353)
* **Discrepancy Description**: `photoUrl` es nueva; `variantUrl` ya existe en `apps/admin/src/lib/media.ts`.
* **Rationale & Recommendation**: Aclarar que la envuelve.

### «Cierre» con tres sentidos - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `tasks.md` líneas 8, 316 y 333
* **Discrepancy Description**: Pasos de commit, cierre de compra y cerrar procesos.
* **Rationale & Recommendation**: «Cierre de la tarea» para la línea 8 y otra palabra en 8.7.

### Redacción de las reglas generales - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `tasks.md` líneas 11 y 13
* **Discrepancy Description**: «Sin líneas en blanco ni comentarios» se puede leer al revés; «se para con el árbol limpio» es ambiguo.
* **Rationale & Recommendation**: «No cuentan las líneas en blanco ni los comentarios»; «se detiene sin dejar cambios sin guardar y lo informa».

### `contact` y «el contacto» - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `tasks.md` 4.6 (línea 183) y 5.2 (línea 200)
* **Discrepancy Description**: Mismo concepto con dos nombres; no se dice qué lleva.
* **Rationale & Recommendation**: Nombrar `contact` en 4.6 con nombre y teléfono.

### Nombres de prueba con la forma de un escenario - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `tasks.md` líneas 214 y 237
* **Discrepancy Description**: «Dos pedidos web por el último par» parece un escenario de spec y no lo es.
* **Rationale & Recommendation**: Marcarlo como «prueba nueva:».

### Regla de parada del sondeo de 8.6 - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `tasks.md` línea 309
* **Discrepancy Description**: «Alto en un estado estable distinto de `RESERVED`».
* **Rationale & Recommendation**: «Deja de sondear con `PAID`, `CANCELLED`, `REJECTED` o `EXPIRED`».

### Nueve motivos de atención sin enumerar - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `tasks.md` 9.2 (línea 353)
* **Discrepancy Description**: No se listan ni se da el archivo de origen.
* **Rationale & Recommendation**: Remitir a `ATTENTION_REASONS` en `order-values.ts`.

### Líneas vagas de 10.4 y del seguimiento - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `tasks.md` líneas 405 y 416
* **Discrepancy Description**: «La fecha de “Avance” se actualiza» sin fecha; «dejar los hallazgos en cero» sin medida.
* **Rationale & Recommendation**: Precisarlas.

### Tope de 2 pares frente al 3 de 4.5 - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `tasks.md` líneas 177 y 373
* **Discrepancy Description**: 2 aparece sin origen y 4.5 usa 3 como valor de prueba.
* **Rationale & Recommendation**: Decir que 2 es el valor por defecto de `ORDER_MAX_PAIRS_PER_CUSTOMER`.

## Lo que sí cuadra con el código (según los revisores)

Existen `useTestDatabase`, `drainAll`, `startApp`, `insertCustomer`, `undoUntil`, `restoreMigrations`, `CK_orders_source`, `seesAllOrders`, `sendCacheableJson`, `Public`, `CartIssueThrottlerGuard`, `LoginThrottlerGuard`, `cartTtlSeconds` y `ORDER_SETTLE_WAIT_MS`. `.husky/pre-commit` hace lo que dice la línea 7. `ORDER_MAX_PAIRS_PER_CUSTOMER` vale 2 por defecto. `truncateAll` usa `RESTART IDENTITY`, así que los `setval` de 1.5 y 5.4 son seguros. `1795000000001` va después de `1794900000003`. Las rutas citadas de la tienda y el panel existen. Los scripts raíz `docker:up`, `install:all`, `lint:all`, `test:all`, `build:all`, `test:flows`, `verify:projects` y `check:full` existen. Ningún «Depende de» apunta hacia adelante.
