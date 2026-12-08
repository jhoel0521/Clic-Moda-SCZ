# Tasks

## Cómo se ejecutan estas tareas

- **Dónde.** Las rutas se escriben completas desde la raíz del repositorio. Las decisiones citadas (D1 a D12, «Ubicación de cada pieza», «Pruebas de contrato por puerto») son secciones de `design.md`. Los escenarios se citan con el prefijo de su spec: OC (`order-codes`), WC (`web-checkout`), OD (`order-desk`), OL (`order-lifecycle`), SC (`shop-cart`), SK (`shop-checkout`), SCP (`shop-catalog-pages`), SPI (`shop-product-inquiry`), AO (`admin-orders`) y WA (`warehouse-admin`).
- **Capas.** Cada tarea de `services/api` lleva su capa: `[domain]`, `[application]`, `[infrastructure]` o `[shared]`; las que solo tocan `src/orders/testing/` llevan `[testing]` y las de documentación `[documentación]`. Una tarea lleva dos capas cuando un puerto y su implementación tienen que entrar en el mismo commit para que compile (3.1). Las de la tienda llevan `[shop]` y las del panel `[admin]`. `domain` no importa frameworks y `application` solo `@nestjs/common` (lo revisa el lint). `orders` no importa código de `catalog`, `media` ni `inventory` fuera de un adaptador de infraestructura (D7).
- **Qué corre el hook.** `.husky/pre-commit` corre `pnpm verify:projects`, el escaneo de secretos, `pnpm lint:all`, `pnpm test:all` (solo pruebas unitarias) y `pnpm build:all`. No corre las e2e de la API ni Playwright: la tarea que las nombra en «Verifica» las corre a mano, con la base levantada (`pnpm docker:up`).
- **El cierre de cada tarea**, en este orden, desde la raíz: 1) `pnpm --dir <proyecto> format`; 2) en `services/api`, `pnpm --dir services/api exec tsc --noEmit -p tsconfig.json` sin errores (compila también las pruebas); 3) un commit en español con el formato del repo (`feat(orders): …`, `test(orders): …`, `feat(shop): …`, `feat(admin): …`, `docs: …`) que incluye la casilla marcada `[x]`, sin `Co-Authored-By`, sin enlaces de sesión y nunca con `--no-verify`. En «Verifica», «el cierre» nombra estos pasos.
- **Comandos.** Corren en `sh` (Git Bash en Windows), desde la raíz. Una e2e de la API: `pnpm --dir services/api test:e2e <archivo>`, sin `--`. Una prueba unitaria: `pnpm --dir <proyecto> test <archivo>`. Las e2e de la API van en serie, nunca dos a la vez (una sola base `clic_moda_test`).
- **Pedidos en las e2e.** `useTestDatabase` deja `ORDER_SETTLE_WAIT_MS=0`: crear responde 202 y la prueba avanza con `drainAll` (`services/api/test/support/work.ts`). Todas las peticiones de supertest salen de la misma IP: toda e2e que crea más de 20 pedidos web (el límite por defecto) arranca con `startApp({ env: { WEB_ORDER_LIMIT: '1000' } })`, salvo la del límite (5.6).
- **Funciones de 25 líneas.** El lint impone 25 líneas por función, sin líneas en blanco ni comentarios, también en pruebas. Un `describe` largo se parte en funciones `xxxCases(make)` como en `services/api/src/inventory/testing/stock-command-processing.contract.ts`.
- **UI.** Antes de escribir HTML, CSS o JavaScript de cliente, la tarea usa la skill `modern-web-guidance`; sigue `.ux/config.yaml` y `.ux/standard/` y usa solo los tokens de `.ux/standard/tokens.json`. Las tareas que cierran una pantalla corren `ux-check`.
- **Si el texto de una tarea choca con el código o con `design.md`**, se para con el árbol limpio y se informa; no se decide por cuenta propia.

### Orden de los grupos

Las tareas van en el orden de su número. Solo pueden ir a la vez, en otro árbol (`git worktree add`, con `pnpm install:all`), tareas que no corren e2e de la API, no dependen una de otra y no tocan los mismos archivos: la cadena 7.1 a 7.3 de la tienda puede ir en paralelo con los grupos 3 a 6, y 9.2 con cualquier tarea de la API. El resto, en serie.

## 1. Código del pedido y origen `WEB`

- [ ] 1.1 [domain] Objeto de valor `OrderCode`.
  - Archivos: crea `services/api/src/orders/domain/value-objects/order-code.vo.ts` y `services/api/src/orders/domain/value-objects/order-code.vo.spec.ts`.
  - Hace (D1): `OrderCode.fromNumber(n)`, `OrderCode.parse(texto): OrderCode | null`, `toString()`, `position` y `toNumber()`. Alfabeto `ABCDEFGHJKLMNPQRSTUVWXYZ`; numeración biyectiva de base 24 para la serie; `n < 1` o no entero lanza un `ValidationError` nuevo `InvalidOrderNumberError` (en `services/api/src/orders/domain/errors/order.errors.ts`). `parse` acepta solo `^([A-HJ-NP-Z]{1,2})(\d{1,4})$` tras recortar, pasar a mayúsculas y quitar espacios y guiones, con posición de 1 a 9999.
  - Pruebas: todos los escenarios de OC «Every order has a readable code from its number» (salvo «A gap in the numbers», que necesita la base y se prueba en 1.5) y todos los de OC «A code is read leniently», con sus valores exactos; además `fromNumber(5999400)` es `ZZ-9999`, `fromNumber(5999401)` tiene tres letras, y `parse(c.toString()).toNumber()` devuelve el número para 1, 9999, 10000, 239977 y 5999400.
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/value-objects/order-code.vo.spec.ts`; 2) el cierre.
  - Depende de: ninguna.

- [ ] 1.2 [domain] Origen `WEB` y orígenes con tope.
  - Archivos: modifica `services/api/src/orders/domain/value-objects/order-values.ts` y `services/api/src/orders/domain/value-objects/value-objects.spec.ts`.
  - Hace (D2): `ORDER_SOURCES = ['AGENT', 'STAFF', 'WEB']`, `PAIR_CAPPED_SOURCES = ['AGENT', 'WEB'] as const` e `isPairCapped(source: OrderSource): boolean`. Corrige el comentario de `CreateGuard` en `services/api/src/orders/domain/orders.repository.port.ts` («solo si el origen tiene tope»).
  - Pruebas: `isPairCapped` es verdadero para `AGENT` y `WEB` y falso para `STAFF`.
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/value-objects/value-objects.spec.ts`; 2) el cierre.
  - Depende de: ninguna.

- [ ] 1.3 [shared] Migración del `CHECK` del origen.
  - Archivos: crea `services/api/src/shared/infrastructure/database/migrations/1795000000001-AddWebOrderSource.ts` (primera línea `import type { MigrationInterface, QueryRunner } from 'typeorm'`) y `services/api/test/orders/web-source-migration.e2e-spec.ts`.
  - Hace (D2): `up` hace `ALTER TABLE "orders" DROP CONSTRAINT "CK_orders_source"` y la vuelve a crear con `('AGENT','STAFF','WEB')`. `down` cuenta `SELECT count(*) FROM orders WHERE source = 'WEB'`; si es mayor que 0 lanza `Error('Hay <n> pedidos WEB: no se puede volver atrás')`; si no, vuelve a `('AGENT','STAFF')`. Las migraciones se cargan solas por el patrón de `services/api/src/shared/infrastructure/database/database.config.ts`; no hay lista que tocar.
  - Pruebas (OL «The database accepts the web origin»): tras migrar, un `INSERT` de pedido con `source = 'WEB'` (con `insertCustomer` de `services/api/test/orders/orders-sql.ts` y las columnas obligatorias) funciona y uno con `'SHOP'` falla con `CK_orders_source`; `down` con ese pedido `WEB` lanza el error; borrado el pedido, `down` y `up` corren (usa `undoLastMigration` como `services/api/test/orders/order-migrations.e2e-spec.ts`).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/web-source-migration.e2e-spec.ts`; 2) `pnpm --dir services/api test:e2e test/orders/order-migrations.e2e-spec.ts` sigue pasando; 3) el cierre.
  - Depende de: 1.2.

- [ ] 1.4 [application] El tope vale para `AGENT` y `WEB`.
  - Archivos: modifica `services/api/src/orders/application/use-cases/place-order.use-case.ts` (paso «create», el `pairLimit` y su comentario) y `services/api/src/orders/application/use-cases/place-order.use-case.spec.ts`.
  - Hace (D2): `pairLimit: isPairCapped(command.source) ? this.settings.maxPairsPerCustomer : null`.
  - Pruebas (con los fakes existentes): con origen `WEB` y 3 pares para una clienta nueva, `PairLimitExceededError` y nada creado (parte de dominio de OL «Cart over the limit by itself» para `WEB`); con una clienta con un pedido `WEB` `RESERVED` de 2 pares, un pedido `AGENT` de 1 par se rechaza (OL «Web orders count for the agent cap»); con origen `STAFF`, el guard recibe `pairLimit` nulo.
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/place-order.use-case.spec.ts`; 2) el cierre.
  - Depende de: 1.2.

- [ ] 1.5 [application] `code` en el resultado del pedido.
  - Archivos: modifica `services/api/src/orders/application/dtos/order.dtos.ts` (`OrderResult` y `toOrderResult`), `services/api/src/orders/application/use-cases/order-results-whitelist.spec.ts` y `services/api/test/orders/orders-read-api.e2e-spec.ts`.
  - Hace (D1): `OrderResult.code: string`; `toOrderResult` lo llena con `OrderCode.fromNumber(order.number as number).toString()`.
  - Pruebas: el recorrido de claves de la prueba de lista blanca sigue sin claves personales y ahora exige `code`; en la e2e, un pedido creado por `POST /orders` y leído por `GET /orders/:id` trae `code` igual a `OrderCode.fromNumber(number)` (OC «Staff response», con el número real que dé la base); OC «A gap in the numbers»: tras `SELECT setval(pg_get_serial_sequence('orders','number'), 40)`, crear un pedido (41), saltar con `setval(…, 42)` y crear otro (43): sus códigos son `A-0041` y `A-0043`.
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/order-results-whitelist.spec.ts`; 2) `pnpm --dir services/api test:e2e test/orders/orders-read-api.e2e-spec.ts`; 3) el cierre.
  - Depende de: 1.1.

## 2. Configuración y límite por IP

- [ ] 2.1 [shared] Variables `WEB_ORDER_LIMIT` y `WEB_ORDER_WINDOW_SECONDS`.
  - Archivos: modifica `services/api/src/shared/infrastructure/config/env.schema.ts`, `services/api/src/shared/infrastructure/config/env.schema.spec.ts` (constante `DEFAULTS`) y `services/api/test/config.e2e-spec.ts` (lista `KEYS`).
  - Hace (D6): `WEB_ORDER_LIMIT: z.coerce.number().int().min(1).max(1000).default(20)` y `WEB_ORDER_WINDOW_SECONDS: z.coerce.number().int().min(1).max(86400).default(600)`, cada una con un comentario de una línea.
  - Pruebas: `DEFAULTS` suma las dos; WC «Out-of-range web order settings stop the start» con cada valor del escenario (`compileConfig()` rechaza y el texto nombra la variable).
  - Verifica: 1) `pnpm --dir services/api test src/shared/infrastructure/config/env.schema.spec.ts`; 2) `pnpm --dir services/api test:e2e test/config.e2e-spec.ts`; 3) el cierre.
  - Depende de: ninguna.

- [ ] 2.2 [shared] Throttler `web-order` y su guard.
  - Archivos: modifica `services/api/src/shared/infrastructure/http/throttling.module.ts` y `services/api/src/shared/infrastructure/http/throttling.spec.ts`; crea `services/api/src/orders/infrastructure/http/web-order-throttler.guard.ts` y `services/api/src/orders/infrastructure/http/web-order-throttler.guard.spec.ts`.
  - Hace (D6): `WEB_ORDER_THROTTLER_NAME = 'web-order'` con `ttl` y `limit` de la configuración, en la misma lista que `login` y `cart-issue`. `WebOrderThrottlerGuard` con `getTracker` → `web-order:<ip>` y `handleRequest` que deja pasar todo throttler de otro nombre.
  - Pruebas: la fábrica del módulo devuelve los tres throttlers con sus valores; el guard da la clave `web-order:10.0.0.1` y deja pasar sin contar un throttler `login` (como las pruebas existentes de `CartIssueThrottlerGuard`, si las hay; si no, con un `ThrottlerRequest` armado a mano).
  - Verifica: 1) `pnpm --dir services/api test src/shared/infrastructure/http/throttling.spec.ts src/orders/infrastructure/http/web-order-throttler.guard.spec.ts`; 2) el cierre.
  - Depende de: 2.1.

- [ ] 2.3 [application] `holdSeconds` en la configuración del pedido.
  - Archivos: modifica `services/api/src/orders/application/ports/order-settings.ts`, `services/api/src/orders/orders.module.ts` (función que arma `ORDER_SETTINGS`) y los lugares que construyen un `OrderSettings` en pruebas (búscalos con `grep -rn "cartTtlSeconds" services/api/src services/api/test`).
  - Hace (D5): `holdSeconds: number`, desde `RESERVATION_TTL_SECONDS`.
  - Pruebas: `services/api/test/orders/orders-wiring.e2e-spec.ts` suma un caso: con `startApp({ env: { RESERVATION_TTL_SECONDS: '900', ORDER_RESERVING_TIMEOUT_SECONDS: '5' } })`, `app.get(ORDER_SETTINGS).holdSeconds` es 900.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/orders-wiring.e2e-spec.ts`; 2) el cierre.
  - Depende de: ninguna.

## 3. Puertos de lectura

- [ ] 3.1 [application] [infrastructure] `CatalogPricingPort.variantIdsBySku`: puerto, fake, contrato y `SqlCatalogPricing`.
  - Archivos: modifica `services/api/src/orders/application/ports/catalog-pricing.port.ts`, `services/api/src/orders/testing/fake-catalog-pricing.ts`, `services/api/src/orders/testing/catalog-pricing.contract.ts`, el `*.spec.ts` que corre ese contrato contra el fake, `services/api/src/orders/infrastructure/persistence/sql-catalog-pricing.ts` y la e2e que corre `catalogPricingContract` contra Postgres (búscala con `grep -rln "catalogPricingContract" services/api/test`).
  - Hace (D3): la firma del design. El fake guarda las variantes sembradas (activas o no) y responde por SKU en minúsculas. `SqlCatalogPricing` hace `SELECT lower(v.sku) AS sku, v.id FROM product_variants v WHERE lower(v.sku) = ANY($1::text[])` con los SKU recortados y en minúsculas; una sola consulta. El puerto y su implementación entran juntos porque `SqlCatalogPricing implements CatalogPricingPort` no compila sin el método nuevo. Casos nuevos del contrato, en su propia función `skuCases(make)`: resuelve SKU con cualquier mayúscula; resuelve una variante inactiva y una de producto inactivo; un SKU desconocido no está en el mapa; lista vacía da mapa vacío. Los SKU sembrados son textos válidos para `citext` y los ids, uuid.
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/` (contrato contra el fake); 2) la e2e del contrato contra Postgres pasa con `skuCases`; 3) el cierre.
  - Depende de: ninguna.

- [ ] 3.2 [application] `LineDescriptionsPort`, `FakeLineDescriptions` y su contrato.
  - Archivos: crea `services/api/src/orders/application/ports/line-descriptions.port.ts`, `services/api/src/orders/testing/fake-line-descriptions.ts` y `services/api/src/orders/testing/line-descriptions.contract.ts`; modifica `services/api/src/orders/testing/fakes.spec.ts`.
  - Hace (D7): la interfaz y el token del design. `make()` del contrato devuelve `{ port, seed(input) }`, donde `input` es `{ productName, slug, size, color, productActive?, variantActive?, photos?: { position, alt, revision, published, deleted? }[] }` y `seed` devuelve el id de la variante (uuid). En el fake, `seed` calcula la foto principal con la misma regla que el SQL.
  - Pruebas (contrato contra el fake): primero «siembra y describe una variante» (nombre, `slug`, talla, color); después OD «First photo was deleted» (una foto `deleted` y otra `published` en la posición 1), una foto no publicada en la posición 0 también cede, OD «Product without photos», OD «Inactive product», un id desconocido y uno que no es uuid no están, y un lote de 3 variantes de 2 productos.
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/fakes.spec.ts`; 2) el cierre.
  - Depende de: ninguna.

- [ ] 3.3 [infrastructure] `SqlLineDescriptions`.
  - Archivos: crea `services/api/src/orders/infrastructure/persistence/sql-line-descriptions.ts` y `services/api/test/orders/sql-line-descriptions.e2e-spec.ts`; amplía `services/api/test/orders/orders-sql.ts` con `insertDescribedVariant(db, input)`, que inserta categoría, producto (con `slug`), variante, filas de `media_assets` (las columnas obligatorias de `docs/database.dbml`) y de `product_photos`; una foto `deleted` deja la fila de `product_photos` sin su `media_assets`.
  - Hace (D7): una consulta con `LEFT JOIN LATERAL` sobre `product_photos` y `media_assets` (`published = true`), ordenada por `position`, `LIMIT 1`; descarta ids que no son uuid.
  - Pruebas: el contrato de 3.2 contra Postgres, con `make` que limpia las tablas del catálogo y de imágenes.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/sql-line-descriptions.e2e-spec.ts`; 2) el cierre.
  - Depende de: 3.2.

- [ ] 3.4 [domain] Clasificar la búsqueda del personal.
  - Archivos: crea `services/api/src/orders/domain/desk-query.ts` y `services/api/src/orders/domain/desk-query.spec.ts`; modifica `services/api/src/orders/domain/errors/order.errors.ts` (`InvalidDeskQueryError`, `ValidationError` con el mensaje «La búsqueda debe tener de 1 a 60 caracteres»).
  - Hace (D8): `classifyDeskQuery(raw: string): DeskSearch` y el tipo `DeskSearch`.
  - Pruebas: `a12` y `A-0012` dan `code` 12; `ab-7` da `code` con el número de `AB-0007`; `12` da `position` 12; `0000` da `position` 0; `34567` y `+591 7123 4567` dan `phone` `34567` y `59171234567`; `SANDALIA` da `text`; `BOT-38` da `text` `BOT-38`; `50%` da `text`; `   ` y 61 caracteres lanzan `InvalidDeskQueryError`.
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/desk-query.spec.ts`; 2) el cierre.
  - Depende de: 1.1.

- [ ] 3.5 [domain] Puerto `OrderDeskReader`, fake y contrato de grupos y páginas.
  - Archivos: crea `services/api/src/orders/domain/order-desk.reader.port.ts`, `services/api/src/orders/testing/in-memory-order-desk.reader.ts`, `services/api/src/orders/testing/order-desk.reader.contract.ts` y `services/api/src/orders/testing/order-desk.reader.spec.ts`.
  - Hace (D8): la interfaz y el token del design. `make()` devuelve `{ reader, seed(input) }` con `input = { number?, status, source, createdAt, customer: { phone, name }, recipientName, attentionReason?, paymentClaimedAt?, lines: { sku, productName, units, priceCents, status, reservation?: { status, expiresAt } }[] }`; `seed` devuelve `{ id, number }`. El fake asigna `number` creciente desde 1 si no llega y aplica grupos, `onlyPaid`, orden y páginas.
  - Pruebas, en `seedCases`, `groupCases` y `pageCases`: primero «siembra y lee un pedido» con todos los campos de `DeskRow`, incluido `expiresAt` (el menor de sus reservas `ACTIVE`, null si no tiene); después OD «Default group» (con grupo `awaiting`), OD «Attention group», OD «Second page» (25 `PAID`, página 2, 5 filas, `total` 25), `onlyPaid` con `awaiting` (OD «Dispatch asks for awaiting orders») y el orden del más nuevo al más viejo.
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/order-desk.reader.spec.ts`; 2) el cierre.
  - Depende de: 3.4.

- [ ] 3.6 [testing] Contrato de búsqueda de `OrderDeskReader` en el fake.
  - Archivos: amplía `services/api/src/orders/testing/order-desk.reader.contract.ts` (función `searchCases`) y `services/api/src/orders/testing/in-memory-order-desk.reader.ts`.
  - Pruebas (con `DeskSearch` ya clasificado): OD «Code written loosely», OD «Position in any series» (siembra con números que caen en las posiciones 12 de las series A y B: el fake permite fijar `number`; en Postgres, `seedDeskOrder` lo fija con `OVERRIDING SYSTEM VALUE`), OD «Position zero», OD «Last digits of the phone», OD «Phone with country code and spaces», OD «The customer only remembers the product», OD «By name» (clienta y quien recibe), OD «A SKU is not a code», OD «Wildcards are literal» (un pedido con «50% off» en el nombre del producto y otro con «500» no aparece), OD «Paid order found from the default screen» (grupo `all`), OD «Search inside a group» y OD «Dispatch searches» (`onlyPaid`).
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/order-desk.reader.spec.ts`; 2) el cierre.
  - Depende de: 3.5.

- [ ] 3.7 [infrastructure] `SqlOrderDeskReader`: grupos, páginas y filas.
  - Archivos: crea `services/api/src/orders/infrastructure/persistence/sql-order-desk.reader.ts` y `services/api/test/orders/sql-order-desk.reader.e2e-spec.ts`; amplía `services/api/test/orders/orders-sql.ts` con `seedDeskOrder(db, input)`, que inserta clienta (o la reutiliza por teléfono), producto, variante, pedido (con `number` fijo si se pide, con `OVERRIDING SYSTEM VALUE`), líneas y reservas con `holder_ref` igual al id del pedido.
  - Hace (D8): las dos consultas del design, con los filtros de grupo y `onlyPaid`, sin búsqueda todavía (lanza `Error('búsqueda pendiente')` si `search` no es nulo).
  - Pruebas: `seedCases`, `groupCases` y `pageCases` contra Postgres.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/sql-order-desk.reader.e2e-spec.ts`; 2) el cierre.
  - Depende de: 3.5.

- [ ] 3.8 [infrastructure] `SqlOrderDeskReader`: búsqueda.
  - Archivos: modifica `services/api/src/orders/infrastructure/persistence/sql-order-desk.reader.ts` y `services/api/test/orders/sql-order-desk.reader.e2e-spec.ts`.
  - Hace (D8): las cuatro formas de búsqueda; el texto escapa `\`, `%` y `_` y usa `ESCAPE '\'`.
  - Pruebas: `searchCases` contra Postgres.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/sql-order-desk.reader.e2e-spec.ts`; 2) el cierre.
  - Depende de: 3.6 y 3.7.

## 4. Casos de uso

- [ ] 4.1 [application] `DescribeOrderLinesUseCase`.
  - Archivos: crea `services/api/src/orders/application/use-cases/describe-order-lines.use-case.ts` y su `.spec.ts`; crea el tipo `DescribedLine` en `services/api/src/orders/application/dtos/order.dtos.ts`.
  - Hace (D7, D9): recibe una lista de `{ variantId, sku }` de uno o varios pedidos, llama una sola vez a `LineDescriptionsPort.describe` con los ids sin repetir y devuelve un `Map` por variante; la que falta sale con `productName` igual al SKU y el resto nulo.
  - Pruebas: con `FakeLineDescriptions`, una sola llamada al puerto para dos pedidos con una variante repetida; variante ausente con el SKU como nombre; el resultado no tiene claves `name` ni `phone`.
  - Verifica: 1) la `.spec.ts`; 2) el cierre.
  - Depende de: 3.2.

- [ ] 4.2 [application] Vista pública por lista blanca.
  - Archivos: crea `services/api/src/orders/application/dtos/public-order.dtos.ts`, `services/api/src/orders/application/support/public-order.ts`, `services/api/src/orders/application/support/public-photo.ts` y `services/api/src/orders/application/support/public-order.spec.ts`.
  - Hace (D4): `PublicOrderResult`, `toPublicOrder(order, descriptions)`, `earliestActiveExpiry(lines)` y `publicPhoto(ref)`.
  - Pruebas: WC «Allowed keys only» (recorrido de claves, también anidadas, contra la lista del spec); WC «Line photo» (direcciones exactas y null sin foto); WC «Reserved order with two lines» y WC «Paid order» con `earliestActiveExpiry`.
  - Verifica: 1) la `.spec.ts`; 2) el cierre.
  - Depende de: 1.5 y 4.1.

- [ ] 4.3 [application] `PlaceWebOrderUseCase`.
  - Archivos: crea `services/api/src/orders/application/dtos/web-order.dtos.ts`, `services/api/src/orders/application/use-cases/place-web-order.use-case.ts` y su `.spec.ts`.
  - Hace (D3): los cinco pasos del design, cada uno en su función privada; devuelve `{ order: PublicOrderResult, replayed }`.
  - Pruebas, con los fakes de `services/api/src/orders/testing/` y un `PlaceOrderUseCase` real armado con ellos:
    - WC «Missing name» (nulo y solo espacios): 422 en `customer.name`, sin llamar al directorio de clientas.
    - WC «Unknown SKU»: 422 en `lines[1].sku` y el directorio no registró a nadie.
    - WC «SKU no longer published»: 422 en `lines[0].sku`.
    - WC «Same SKU twice in different case»: 422 en `lines[1].sku`.
    - WC «Zero units»: 422 en `lines[0].units`.
    - WC «Known customer with another name»: el directorio conserva el nombre conocido y el pedido tiene `recipientName` «Anita».
    - El pedido creado tiene origen `WEB` y `createdBy` nulo (OL «Web order has no creator», parte de aplicación).
    - WC «Retry after the product was unpublished»: crear, despublicar en el fake y repetir con la misma clave devuelve `replayed: true` y el mismo id.
    - El resultado pasa la lista blanca de 4.2.
  - Verifica: 1) la `.spec.ts`; 2) el cierre.
  - Depende de: 1.4, 3.1 y 4.2.

- [ ] 4.4 [application] `GetPublicOrderUseCase`.
  - Archivos: crea `services/api/src/orders/application/use-cases/get-public-order.use-case.ts` y su `.spec.ts`.
  - Hace (D4): `{ orderId }` → `PublicOrderResult`; id que no es uuid, inexistente o de origen distinto de `WEB` lanza `OrderNotFoundError`.
  - Pruebas: un pedido `WEB` devuelve su vista; WC «Staff order is not public» (los tres casos); la lectura no llama a `modify`.
  - Verifica: 1) la `.spec.ts`; 2) el cierre.
  - Depende de: 4.2.

- [ ] 4.5 [application] `GetCheckoutRulesUseCase`.
  - Archivos: crea `services/api/src/orders/application/use-cases/get-checkout-rules.use-case.ts` y su `.spec.ts`; agrega `CheckoutRulesResult` a `services/api/src/orders/application/dtos/web-order.dtos.ts`.
  - Hace (D5): `{ maxPairs, maxLines, holdSeconds }` desde `OrderSettings`.
  - Pruebas: con `maxPairsPerCustomer` 3, `cartMaxLines` 10 y `holdSeconds` 900 devuelve esos valores.
  - Verifica: 1) la `.spec.ts`; 2) el cierre.
  - Depende de: 2.3.

- [ ] 4.6 [application] `ListOrdersUseCase`.
  - Archivos: crea `services/api/src/orders/application/dtos/desk.dtos.ts`, `services/api/src/orders/application/use-cases/list-orders.use-case.ts` y su `.spec.ts`.
  - Hace (D8): valida `group` (`awaiting`, `attention`, `paid`, `all`; nulo es `awaiting`, o `all` con `q`) y `page` con `FieldValidationError` en su campo; traduce `InvalidDeskQueryError` a `FieldValidationError` en `q`; llama al lector con `pageSize` 20; describe todas las líneas de la página con una sola llamada a `DescribeOrderLinesUseCase`; cada ítem lleva `code`, el contacto y las líneas descritas.
  - Pruebas, con `InMemoryOrderDeskReader` y `FakeLineDescriptions`: OD «Unknown group» (422 en `group`); `page` `0` y `dos` dan 422 en `page`; OD «Query too long» (422 en `q`); sin grupo y con `q` se pide `all`; OD «Row of a reserved web order»; una página de 3 pedidos llama una sola vez al puerto de descripciones.
  - Verifica: 1) la `.spec.ts`; 2) el cierre.
  - Depende de: 3.6 y 4.1.

## 5. Rutas y cableado

- [ ] 5.1 [infrastructure] Respuestas del personal con líneas descritas.
  - Archivos: modifica `services/api/src/orders/infrastructure/http/orders.dto.ts` (`OrderResponseDto`, `toOrderResponse`), `services/api/src/orders/infrastructure/http/orders.controller.ts` (las cuatro rutas existentes), `services/api/src/orders/orders.module.ts` (`LINE_DESCRIPTIONS` → `SqlLineDescriptions`, `DescribeOrderLinesUseCase`) y `services/api/test/orders/orders-read-api.e2e-spec.ts`.
  - Hace (D9): cada ruta llama a `DescribeOrderLinesUseCase` con las líneas del resultado y responde las líneas con `productName`, `slug`, `size`, `color` y `photo` (`{ id, revision } | null`).
  - Pruebas: OL «Read a described order» (sembrando la variante con `insertDescribedVariant` y una foto) y OL «Confirming returns the described order» (con `drainAll`); las e2e existentes de pedidos siguen pasando.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/orders-read-api.e2e-spec.ts`; 2) `pnpm --dir services/api test:e2e test/orders/orders-payment-api.e2e-spec.ts` y `test/orders/orders-create-api.e2e-spec.ts`; 3) el cierre.
  - Depende de: 3.3 y 4.1.

- [ ] 5.2 [infrastructure] `GET /orders`.
  - Archivos: modifica `services/api/src/orders/infrastructure/http/orders.controller.ts`, `services/api/src/orders/infrastructure/http/orders.dto.ts` (`listOrdersQuerySchema`, solo textos opcionales) y `services/api/src/orders/orders.module.ts` (`ORDER_DESK_READER` → `SqlOrderDeskReader`, `ListOrdersUseCase`); crea `services/api/test/orders/orders-list-api.e2e-spec.ts`.
  - Hace (D8): `@Roles('ATENCION', 'GERENTE', 'DESPACHO')`, `onlyPaid: !seesAllOrders(user)`; responde `{ items, total, page, pageSize }`.
  - Pruebas: OL «Roles per route» (fila de `GET /orders`); OD «Without session»; OD «Default group», «Unknown group», «Dispatch asks for awaiting orders», «Dispatch searches», «Code written loosely» y «The customer only remembers the product» por HTTP, con pedidos creados por `POST /orders` y `drainAll`; cada ítem trae `code`, `contact` y líneas descritas.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/orders-list-api.e2e-spec.ts`; 2) el cierre.
  - Depende de: 3.8, 4.6 y 5.1.

- [ ] 5.3 [infrastructure] La lista hace consultas fijas.
  - Archivos: crea `services/api/test/orders/orders-list-queries.e2e-spec.ts`.
  - Hace: cuenta las consultas de una petición con un `logger` de TypeORM de prueba o envolviendo `DataSource.query`, como la e2e del catálogo que compara 48 y 3 productos (búscala con `grep -rln "48" services/api/test/catalog`).
  - Pruebas: OD «Twenty orders cost the same as two».
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/orders-list-queries.e2e-spec.ts`; 2) el cierre.
  - Depende de: 5.2.

- [ ] 5.4 [infrastructure] `POST /public/orders` y `GET /public/orders/:id`.
  - Archivos: crea `services/api/src/orders/infrastructure/http/web-orders.dto.ts` (`createWebOrderSchema`, `toPlaceWebOrderCommand`), `services/api/src/orders/infrastructure/http/public-orders.controller.ts` y `services/api/test/orders/public-orders-api.e2e-spec.ts`; modifica `services/api/src/orders/orders.module.ts` (controlador y casos de uso).
  - Hace (D4): `POST` con `@Public()`, `@UseGuards(WebOrderThrottlerGuard)`, `Idempotency-Key` y `createStatusCode`; `GET :id` con `@Public()` y `res.setHeader('Cache-Control', 'no-store')`. La e2e arranca con `startApp({ env: { WEB_ORDER_LIMIT: '1000' } })`.
  - Pruebas: WC «Web order reserved» (con `drainAll` antes de leer por la vista pública, porque crear responde 202 en las e2e; un caso aparte con `startApp({ env: { ORDER_SETTLE_WAIT_MS: '5000', STOCK_QUEUE_WORKER: 'on', EVENT_DISPATCHER: 'on' } })` comprueba el 201 directo), WC «Web order still in transit», WC «Web order without stock», WC «Missing idempotency key», WC «Missing name», WC «Phone not in E.164», WC «Unknown SKU», WC «Same SKU twice in different case», WC «Double submit», WC «Retry after the product was unpublished», WC «Same key, other content», WC «Allowed keys only» (por HTTP), WC «Follow a web order», WC «Staff order is not public», OL «Web order has no creator» (en la base), OC «Public response» (con `SELECT setval(pg_get_serial_sequence('orders','number'), 9999)` antes de crear: `code` `B-0001` y sin clave `number`) y SPI «Reference reaches the web order» (parte de API: el pedido guarda `ref` `live-nov`). Un cuerpo con `lines` que no es lista responde 400.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/public-orders-api.e2e-spec.ts`; 2) el cierre.
  - Depende de: 2.2, 4.3, 4.4 y 5.1.

- [ ] 5.5 [infrastructure] `GET /public/checkout-rules`.
  - Archivos: crea `services/api/src/orders/infrastructure/http/public-checkout-rules.controller.ts` y `services/api/test/orders/checkout-rules-api.e2e-spec.ts`; modifica `services/api/src/orders/orders.module.ts`.
  - Hace (D5): `@Public()`, `sendCacheableJson`.
  - Pruebas: WC «Default rules» (también `Cache-Control: public, max-age=15` y `ETag`) y WC «Configured rules» (con `startApp({ env })`).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/checkout-rules-api.e2e-spec.ts`; 2) el cierre.
  - Depende de: 4.5.

- [ ] 5.6 [infrastructure] Límite por IP de los pedidos web.
  - Archivos: crea `services/api/test/orders/public-orders-limit.e2e-spec.ts`.
  - Hace: arranca con `startApp({ env: { WEB_ORDER_LIMIT: '6', WEB_ORDER_WINDOW_SECONDS: '600', TRUST_PROXY: 'loopback' } })` y stock suficiente para 7 pedidos de teléfonos distintos.
  - Pruebas: WC «Seventh order in the window» (el séptimo 429 y `SELECT count(*) FROM orders` vale 6); WC «Different IPs» (6 con `X-Forwarded-For: 203.0.113.1` y uno con `203.0.113.2`, que no recibe 429); WC «Separate quotas» (con el cupo web agotado, `POST /public/carts` responde 201 y `POST /auth/login` no responde 429).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/public-orders-limit.e2e-spec.ts`; 2) `pnpm --dir services/api test:e2e test/orders/carts-limit-api.e2e-spec.ts` sigue pasando; 3) el cierre.
  - Depende de: 5.4.

## 6. Puerta de la API

- [ ] 6.1 [infrastructure] Concurrencia de pedidos web.
  - Archivos: crea `services/api/test/orders/public-orders-concurrency.e2e-spec.ts`.
  - Hace: `startApp({ env: { WEB_ORDER_LIMIT: '1000' } })`; las peticiones simultáneas salen con `Promise.all`.
  - Pruebas: «Dos pedidos web por el último par»: una variante con `on_hand` 1, dos pedidos a la vez de teléfonos distintos y `drainAll`: uno queda `RESERVED`, el otro `REJECTED`, `stock_levels.reserved` vale 1 y hay una sola reserva `ACTIVE`. OL «Third simultaneous pair from the same phone at the shop»: tres pedidos a la vez del mismo teléfono, 1 par cada uno: dos 202 y un 409 `PAIR_LIMIT_EXCEEDED`, y `SELECT count(*) FROM orders` vale 2.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/public-orders-concurrency.e2e-spec.ts` pasa tres veces seguidas; 2) el cierre.
  - Depende de: 5.4.

- [ ] 6.2 [infrastructure] Flujo completo de la línea de venta en la API.
  - Archivos: crea `services/api/test/gate/web-order-flow.e2e-spec.ts`.
  - Pruebas: un producto «Sandalia Mia» con foto; `POST /public/orders` (Ana, `+59171234567`, 1 par, `PICKUP`) y `drainAll`; `GET /public/orders/:id` da `RESERVED` con `expiresAt`; Atención encuentra el pedido en `GET /orders` sin parámetros, con `q` igual a su código en minúsculas y sin guion, con `q=sandalia` y con `q=34567`; `POST /orders/:id/confirm-payment`, `drainAll` y `GET /orders/:id` dan `PAID`; Despacho lo ve en `GET /orders`; la vista pública da `PAID` con `expiresAt` null (WC «Paid order»); OL «Staff can act on a web order».
  - Verifica: 1) `pnpm --dir services/api test:e2e test/gate/web-order-flow.e2e-spec.ts`; 2) `pnpm --dir services/api test:e2e` completo pasa; 3) el cierre.
  - Depende de: 5.2, 5.4 y 5.5.

## 7. Tienda: piezas puras

- [ ] 7.1 [shop] Carrito en la cookie.
  - Archivos: crea `apps/shop/src/lib/cart.ts` y `apps/shop/src/lib/cart.test.ts`.
  - Hace (D10): `CART_COOKIE`, `readCart`, `writeCart`, `cartPairs`, `addLine`, `setUnits` y `removeLine` con las reglas `{ maxPairs, maxLines }`.
  - Pruebas: SC «What the cookie holds» (el JSON solo tiene `slug`, `sku` y `units`); SC «Tampered cookie» (texto, objeto, unidades negativas y más de 50 líneas dan `[]`); SC «Add the same pair twice»; SC «Third pair» (`over-pairs` y carrito igual); una línea nueva por encima de `maxLines` da `over-lines`; `setUnits` a 0 quita la línea.
  - Verifica: 1) `pnpm --dir apps/shop test src/lib/cart.test.ts`; 2) el cierre.
  - Depende de: ninguna.

- [ ] 7.2 [shop] Teléfono, mensaje y estados.
  - Archivos: crea `apps/shop/src/lib/phone.ts`, `apps/shop/src/lib/order-message.ts`, `apps/shop/src/lib/order-status.ts` y sus `.test.ts`.
  - Hace (D10).
  - Pruebas: SK «Local number», SK «Number with country code» y SK «Not a Bolivian mobile number» (`toE164Bo`); SK «Message for one pair» y SK «Two units and no color» (texto exacto, con `formatBs`); el texto de cada estado de SK «The order page explains each state»; `holdUntil` da «15:40» para `2026-12-08T19:40:00Z`.
  - Verifica: 1) `pnpm --dir apps/shop test src/lib/phone.test.ts src/lib/order-message.test.ts src/lib/order-status.test.ts`; 2) el cierre.
  - Depende de: ninguna.

- [ ] 7.3 [shop] Clientes de la API: reglas y pedidos.
  - Archivos: crea `apps/shop/src/lib/checkout-rules.ts`, `apps/shop/src/lib/orders.ts` y sus `.test.ts`; amplía `apps/shop/src/test/api-stub.ts` (`ApiWorld.rules`, `ApiWorld.orders` y `ApiWorld.placeOrder`, y la lista de peticiones recibidas con método, cabeceras y cuerpo).
  - Hace (D10): `checkoutRules()` con caché de 15 s y `null` si nunca se pudo leer; `placeWebOrder(body, key, clientIp: string | null)`, que manda `X-Forwarded-For` solo si la IP no es nula, y `getPublicOrder(id)`.
  - Pruebas: las reglas se cachean 15 s; `placeWebOrder` manda `Idempotency-Key` y `X-Forwarded-For` y devuelve `{ ok: false, status: 409, body }` ante un 409; sin IP (`clientIp` nulo), `placeWebOrder` no manda `X-Forwarded-For`; una API caída lanza `OrdersUnavailableError`; `getPublicOrder` con 404 devuelve `null`.
  - Verifica: 1) `pnpm --dir apps/shop test src/lib/checkout-rules.test.ts src/lib/orders.test.ts`; 2) el cierre.
  - Depende de: ninguna.

## 8. Tienda: páginas

- [ ] 8.1 [shop] Protección de origen e IP detrás del proxy.
  - Archivos: crea `apps/shop/allowed-domains.mjs` y `apps/shop/src/lib/allowed-domains.test.ts`; modifica `apps/shop/astro.config.mjs` y `apps/shop/Dockerfile` (`ARG SITE_URL` en la etapa de construcción, antes de `pnpm build`).
  - Hace (D10): `allowedDomainsFrom(siteUrl)` devuelve `[{ protocol: 'https', hostname }]` para un `SITE_URL` válido más `{ hostname: 'localhost' }`; `astro.config.mjs` declara `security: { checkOrigin: true, allowedDomains: allowedDomainsFrom(process.env.SITE_URL) }`.
  - Pruebas: la función con `https://tienda.example.bo`, con un valor vacío y con uno inválido.
  - Verifica: 1) `pnpm --dir apps/shop test src/lib/allowed-domains.test.ts`; 2) `SITE_URL=https://tienda.example.bo pnpm --dir apps/shop build` termina sin errores; 3) el cierre.
  - Depende de: ninguna.

- [ ] 8.2 [shop] Carrito en la navegación, IP de la clienta y `locals` de prueba.
  - Archivos: modifica `apps/shop/src/middleware.ts`, `apps/shop/src/env.d.ts` (`cartCount: number` y `clientIp: string | null`, obligatorios), `apps/shop/src/lib/nav.ts`, `apps/shop/src/lib/nav.test.ts`, `apps/shop/src/components/icons.ts` (icono `bag`), `apps/shop/src/components/StoreHeader.astro` y `apps/shop/src/components/MobileBottomNav.astro`, y las cinco pruebas que pintan páginas con el contenedor: `apps/shop/src/pages/catalog-page.test.ts`, `apps/shop/src/pages/footer.test.ts`, `apps/shop/src/pages/product-page.test.ts`, `apps/shop/src/pages/product-seo.test.ts` y `apps/shop/src/pages/index.test.ts`; crea `apps/shop/src/components/CartNavLink.astro`, `apps/shop/src/lib/client-ip.ts`, `apps/shop/src/lib/client-ip.test.ts` y `apps/shop/src/test/locals.ts`.
  - Hace (D10): `clientIp(read: () => string): string | null` devuelve `null` si `read` lanza o da `''`. El middleware deja `locals.cartCount` (`cartPairs(readCart(<cookie>))`) y `locals.clientIp` (`clientIp(() => context.clientAddress)`). `testLocals(over)` devuelve `{ ref: null, cartCount: 0, clientIp: null, ...over }` y toda llamada de esas cinco pruebas que pinta una página con el contenedor pasa `locals: testLocals(…)`, también las que hoy no pasan `locals` (como `renderToString(page)` en `index.test.ts` y `container.renderToString(Index)` en `footer.test.ts`). «Carrito» entre Catálogo y Contacto con su insignia y el nombre accesible «Carrito, N pares»; `isActive` marca `/carrito` y `/pedido/…` como Carrito. El cableado del middleware se comprueba contra el servidor construido con `check:proxy`, porque el contenedor de pruebas no corre el middleware (D10, «Pruebas de páginas»).
  - Pruebas: `clientIp` devuelve la dirección, y `null` si la función lanza o da `''`; SC «Count in the navigation» en `apps/shop/src/pages/index.test.ts` con `locals: testLocals({ cartCount: 2 })`; la barra inferior tiene 5 enlaces (SCP «Primary actions within reach»).
  - Verifica: 1) `pnpm --dir apps/shop test`; 2) el cierre.
  - Depende de: 7.1.

- [ ] 8.3 [shop] `/carrito`: agregar, cambiar, quitar y la lista.
  - Archivos: crea `apps/shop/src/pages/carrito.astro`, `apps/shop/src/components/CartLine.astro`, `apps/shop/src/test/cookies.ts` y `apps/shop/src/pages/cart-page.test.ts`.
  - Hace (D10): `POST` con `accion` `agregar`, `cambiar` y `quitar`, aviso de un solo uso y 303; `GET` pinta las líneas con `catalog.product(slug)`, quita con aviso las que ya no existen, marca «Agotada», muestra el total, el estado vacío con «Ver tu pedido» si existe `ultimo_pedido`, `noindex` y `Cache-Control: no-store`. Usa `modern-web-guidance` para los formularios.
  - Pruebas (con `stubApi`, `locals: testLocals(…)`, la cookie del carrito en la cabecera `cookie` de la petición y las cookies de la respuesta leídas con `setCookies(response)` de `apps/shop/src/test/cookies.ts`, que envuelve `App.getSetCookieFromResponse` de `astro/app`): SC «Add without JavaScript», SC «Sold-out variant posted by hand», SC «Third pair», SC «Rules unavailable», SC «Remove a line», SC «Back button after a change» (la respuesta del `POST` es 303), SC «Price changed since adding», SC «Product unpublished», SC «Line sold out», SC «Empty after ordering» y SC «Not indexed».
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/cart-page.test.ts`; 2) el cierre.
  - Depende de: 7.1, 7.3, 8.1 y 8.2.

- [ ] 8.4 [shop] Confirmar el pedido.
  - Archivos: modifica `apps/shop/src/pages/carrito.astro`; crea `apps/shop/src/components/CheckoutForm.astro`, `apps/shop/src/scripts/submit-once.ts` (con JavaScript, desactiva el botón `[data-submit-once]` al enviar y anuncia «Confirmando…») y `apps/shop/src/pages/checkout.test.ts`.
  - Hace (D10): el formulario (nombre, WhatsApp con `type="tel"` y `autocomplete="tel"`, modalidad como dos opciones de radio, el texto del apartado con `holdSeconds`, campo oculto `clave`), `accion=confirmar`, la normalización, la llamada `placeWebOrder(body, key, Astro.locals.clientIp)`, las cookies, la redirección y los errores del spec.
  - Pruebas (con `stubApi`): SK «Confirm a cart» (con `locals: testLocals({ ref: 'live-nov', clientIp: '203.0.113.7' })`: cuerpo, `Idempotency-Key`, `X-Forwarded-For: 203.0.113.7` y `ref` de la visita), SK «What she reads before confirming», SK «Not a Bolivian mobile number» (sin llamada a la API), SK «Reserved order» (303 y, con `setCookies`, `ultimo_pedido` y carrito vacío), SK «Order without stock» (carrito conservado), SK «Retry after the API did not answer» (misma clave), SK «Double tap» (dos `POST` con la misma `clave` llegan a la API con la misma `Idempotency-Key` y los dos redirigen al mismo `/pedido/<id>`; el botón lleva `data-submit-once`), SK «Pair cap reached», SK «Too many orders from the same place», un 422 en `lines[0].sku` aparece en esa línea, un 409 `ORDER_IDEMPOTENCY_CONFLICT` da una clave nueva, y SK «Two customers behind the store server» (dos confirmaciones con `clientIp` distintos en `locals` llegan cada una con su `X-Forwarded-For`; de punta a punta lo comprueba `check:proxy`).
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/checkout.test.ts`; 2) el cierre.
  - Depende de: 7.2 y 8.3.

- [ ] 8.5 [shop] Página del pedido.
  - Archivos: crea `apps/shop/src/pages/pedido/[id].astro`, `apps/shop/src/components/OrderLines.astro`, `apps/shop/src/components/OrderStatusBlock.astro`, `apps/shop/src/components/PayCta.astro` y `apps/shop/src/pages/order-page.test.ts`.
  - Hace (D10): código grande, líneas con foto (`photo.thumb` por el proxy `/m/`), total, modalidad, «Apartado hasta las HH:MM», el bloque del estado, «Pagar por WhatsApp» con `orderMessage` y `rel="noreferrer"`, «Actualizar estado», bloques `data-live`, `noindex`, `Cache-Control: no-store` y `Referrer-Policy: no-referrer`.
  - Pruebas (con `stubApi`): SK «Reserved order page», SK «Unknown order», SK «Paid order», SK «Expired order», SK «Rejected order», SK «Message for one pair» (el `href` de `wa.me` lleva el texto), SK «Shop without WhatsApp», SK «Without JavaScript» y SK «Headers of the order page».
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/order-page.test.ts`; 2) el cierre.
  - Depende de: 7.2, 7.3 y 8.2.

- [ ] 8.6 [shop] La página del pedido se actualiza sola.
  - Archivos: crea `apps/shop/src/scripts/order-live.ts` y `apps/shop/src/scripts/order-live.test.ts`; modifica `apps/shop/src/pages/pedido/[id].astro` (carga el script).
  - Hace (D10): sondeo cada 10 s con la pestaña visible, reemplazo de los bloques `data-live` sin mover el foco, alto en un estado estable distinto de `RESERVED`. Usa `modern-web-guidance` (sondeo y `visibilitychange`).
  - Pruebas (como `picker.test.ts`, con temporizadores falsos y un `fetch` falso): SK «Reserving becomes reserved»; con la pestaña oculta no pide; con `PAID` deja de pedir.
  - Verifica: 1) `pnpm --dir apps/shop test src/scripts/order-live.test.ts`; 2) el cierre.
  - Depende de: 8.5.

- [ ] 8.7 [shop] El detalle del producto agrega al carrito.
  - Archivos: crea `apps/shop/src/components/AddToCartForm.astro`; modifica `apps/shop/src/pages/p/[slug].astro`, `apps/shop/src/components/InquiryCta.astro` (variante secundaria) y `apps/shop/src/pages/product-page.test.ts`.
  - Hace (D10): «Agregar al carrito» como acción principal en el bloque `data-live="cta"` y en la barra fija (`data-live="bar"`); «Consultar por WhatsApp» como enlace secundario; «Elige tu talla» sin talla; «Preguntar cuándo vuelve» con todo agotado; la explicación del cierre con las reglas de compra.
  - Pruebas: SCP «Size chosen», SCP «Everything sold out», SCP «The cart form follows the choice» (el HTML que devuelve la página con `?talla=38` lleva el SKU de la 38 en el formulario, que es lo que `picker.ts` inserta), SCP «Call to action always reachable on a phone» (la barra lleva el formulario), SCP «Phone product page» y SCP «Hold time from the rules».
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/product-page.test.ts src/scripts/picker.test.ts`; 2) el cierre.
  - Depende de: 7.3 y 8.3.

- [ ] 8.8 [shop] Pie y `robots.txt`.
  - Archivos: modifica `apps/shop/src/components/StoreFooter.astro`, `apps/shop/src/pages/footer.test.ts`, `apps/shop/src/lib/sitemap.ts` y `apps/shop/src/lib/sitemap.test.ts`.
  - Pruebas: SCP «Footer data line»; SCP «Private pages excluded»; SCP «Sitemap content» sigue pasando y el sitemap no tiene `/carrito` ni `/pedido`.
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/footer.test.ts src/lib/sitemap.test.ts`; 2) el cierre.
  - Depende de: ninguna.

- [ ] 8.9 [shop] Comprobación detrás del proxy.
  - Archivos: crea `apps/shop/scripts/check-proxy.mjs`; modifica `apps/shop/package.json` (script `"check:proxy": "node scripts/check-proxy.mjs"`).
  - Hace (D10, «Pruebas de páginas»): el script levanta una API de mentira con `node:http` en un puerto libre (responde `/store-settings`, `/public/checkout-rules`, `/public/catalog/products/<slug>` y `POST /public/orders`, y guarda las cabeceras que recibe), arranca `node dist/server/entry.mjs` con `API_URL` hacia ella y otro puerto libre, y comprueba, saliendo con código distinto de 0 y un mensaje si algo falla:
    1. `GET /contacto` con la cookie del carrito de 1 par pinta «Carrito, 1 par» (el middleware está cableado).
    2. `POST /carrito` con la cookie del carrito de 1 par y los campos del formulario de 8.4 (`accion=confirmar`, nombre, WhatsApp, modalidad y `clave`), `Host: tienda.example.bo`, `X-Forwarded-Proto: https`, `Origin: https://tienda.example.bo`, `X-Forwarded-For: 203.0.113.7` y sin `Sec-Fetch-Site` responde 303 (SK «Behind the proxy») y la API de mentira recibió `X-Forwarded-For: 203.0.113.7` (SK «Two customers behind the store server», de punta a punta).
    3. El mismo envío con `Sec-Fetch-Site: cross-site` responde 403 y no llega a la API (SK «Cross-site submission»).
    Cierra los dos procesos al terminar. Funciones de 25 líneas como máximo.
  - Verifica: 1) `SITE_URL=https://tienda.example.bo pnpm --dir apps/shop build` y `pnpm --dir apps/shop check:proxy` terminan sin errores; 2) el cierre.
  - Depende de: 8.1 y 8.4.

- [ ] 8.10 [shop] Revisión de UX de la tienda.
  - Hace: corre `ux-check` sobre los archivos de la tienda cambiados en este grupo; corrige lo que marque como bloqueante (Fitts y Hick) en esta tarea; mide a 360 y 390 px en el navegador del desarrollo `/carrito` con dos líneas, `/pedido/<id>` y el detalle (SC «Phone width», SCP «Every control is large enough»).
  - Verifica: 1) el informe de `ux-check` en `.ux/reports/` sin bloqueantes; 2) `pnpm --dir apps/shop lint` y `pnpm --dir apps/shop test`; 3) el cierre.
  - Depende de: 8.3 a 8.9.

## 9. Panel

- [ ] 9.1 [admin] Permisos, menú y proxy.
  - Archivos: modifica `apps/admin/src/lib/session.ts`, `apps/admin/src/lib/session.test.ts`, `apps/admin/src/layouts/AdminLayout.astro`, `apps/admin/src/lib/icons.ts` (icono `receipt`) y `apps/admin/src/pages/api/[...path].ts` (importa `isMedia` y `allowed`); crea `apps/admin/src/lib/proxy-paths.ts` (`isMedia` y `allowed`, movidos desde el proxy) y `apps/admin/src/lib/proxy-paths.test.ts`.
  - Hace (D11): permisos `orders:write` y `orders:read`; enlace «Pedidos» para los tres roles; `readOnly` nuevo; el proxy acepta `orders` y `orders/…`.
  - Pruebas: `can` para cada rol y permiso; `allowed` acepta `orders`, `orders/abc/confirm-payment`, `catalog/products`, `media` y `store-settings`, y rechaza `orders-x` y `pedidos`.
  - Verifica: 1) `pnpm --dir apps/admin test src/lib/session.test.ts src/lib/proxy-paths.test.ts`; 2) el cierre.
  - Depende de: ninguna.

- [ ] 9.2 [admin] Funciones de pedidos.
  - Archivos: crea `apps/admin/src/lib/orders.ts` y `apps/admin/src/lib/orders.test.ts`.
  - Hace (D11): tipos, `GROUPS`, textos de estado y de los nueve motivos de atención, `lineText` («Sandalia Mia, talla 37, beige» y «+1 más»), `timeLeft` («Quedan 12 min»), `chatLink` y `photoUrl`.
  - Pruebas: AO «Reserved order row» (textos), AO «More than one line», AO «Order with an open case» (texto del motivo), AO «Open the chat» (dirección y texto exactos).
  - Verifica: 1) `pnpm --dir apps/admin test src/lib/orders.test.ts`; 2) el cierre.
  - Depende de: ninguna.

- [ ] 9.3 [admin] Lista, pestañas, búsqueda y refresco.
  - Archivos: crea `apps/admin/src/pages/pedidos.astro`, `apps/admin/src/components/OrdersBoard.tsx` y `apps/admin/src/components/OrdersBoard.test.tsx`.
  - Hace (D11): pestañas en la URL (`?grupo=`), buscador (`?q=`), lista con filas que abren el detalle, paginación, estados de carga, vacío y error con «Reintentar», refresco cada 15 s solo con la pestaña visible y anuncio `aria-live` de pedidos nuevos; con `orders:read` sin `orders:write`, solo «Pagados». Usa `modern-web-guidance` y los componentes de `ui.tsx`.
  - Pruebas (con `fakeApi`, como `InventoryBoard.test.tsx`): AO «Open the screen», AO «Shareable tab», AO «The customer says she ordered a sandal» (manda `q` sin grupo), AO «Nothing found», AO «A web order arrives» (con temporizadores falsos), AO «Hidden tab», AO «Dispatch opens Orders» (pestañas) y AO «API error».
  - Verifica: 1) `pnpm --dir apps/admin test src/components/OrdersBoard.test.tsx`; 2) el cierre.
  - Depende de: 9.1 y 9.2.

- [ ] 9.4 [admin] Detalle, confirmar pago, cancelar y abrir chat.
  - Archivos: crea `apps/admin/src/components/OrderDetail.tsx`, `apps/admin/src/components/ConfirmDialog.tsx` y `apps/admin/src/components/OrderDetail.test.tsx`; modifica `apps/admin/src/components/OrdersBoard.tsx` (abre el detalle con `?pedido=`).
  - Hace (D11): el detalle del spec; diálogo con `<dialog>`; una sola petición por acción, asegurada desactivando el botón mientras se envía (las rutas de confirmar y cancelar no leen `Idempotency-Key`); 202 con sondeo cada 2 s hasta 30 s; 409 en palabras; «Confirmar pago» y «Cancelar pedido» solo en `RESERVING`, `RESERVED` y `EXPIRED`; sin `orders:write`, sin acciones.
  - Pruebas (con `fakeApi`): AO «Confirm a reserved order» (202 y luego `PAID`), AO «Double click», AO «Order no longer payable», AO «Late payment with the pair free» (la API responde el pedido `RESERVED` con `PAYMENT_TO_CONFIRM` y, al confirmar otra vez, `PAID`), AO «Late payment without stock» (la API responde `EXPIRED` con `LATE_PAYMENT_NO_STOCK`), AO «Cancel a reserved order», AO «Paid order cannot be cancelled», AO «Open the chat» (el enlace) y AO «Dispatch opens Orders» (sin acciones).
  - Verifica: 1) `pnpm --dir apps/admin test src/components/OrderDetail.test.tsx`; 2) el cierre.
  - Depende de: 9.3.

- [ ] 9.5 [admin] Flujo de Playwright de pedidos.
  - Archivos: crea `apps/admin/e2e/pedidos.spec.ts`; modifica `apps/admin/playwright.config.ts` (agrega `pedidos\.spec\.ts` a `testMatch` de `escritorio`, `iphone` y `movil-360`), `apps/admin/e2e/support/start-api.mjs` (agrega `WEB_ORDER_LIMIT: '1000'` a su `env`, porque todos los proyectos corren contra una sola API y todas las peticiones salen de `127.0.0.1`) y `apps/admin/e2e/support/session.ts` (la ayuda que crea el producto devuelve también el SKU de la variante, y `createWebOrder(api, sku, phone)` llama a `POST /public/orders` de la API de flujos). Cada pedido web del flujo usa un teléfono distinto (por el tope de 2 pares por teléfono) y un producto con stock ingresado como lo hace `apps/admin/e2e/flujos.spec.ts`.
  - Pruebas: un pedido web creado por la API aparece en «Esperando pago»; Atención lo busca por «sandalia», lo abre, confirma el pago y ve «Pagado»; Despacho ve solo «Pagados» y sin acciones (WA «Dispatch only reads paid orders», AO «Dispatch opens Orders»); Atención ve «Confirmar pago» y «Cancelar pedido» (WA «Attention operates orders»); WA «Orders proxy without session» (`/api/orders` sin sesión da 401); a 360 px no hay desplazamiento horizontal (AO «Phone width»); los permisos existentes de catálogo e inventario de `permisos.spec.ts` siguen pasando (WA «Role limits»).
  - Verifica: 1) `pnpm test:flows` (API y base de flujos levantadas); 2) el cierre.
  - Depende de: 6.2 y 9.4.

- [ ] 9.6 [admin] Revisión de UX del panel.
  - Hace: corre `ux-check` sobre los archivos del panel de este grupo y corrige los bloqueantes (Fitts y Hick).
  - Verifica: 1) el informe en `.ux/reports/` sin bloqueantes; 2) `pnpm --dir apps/admin lint` y `pnpm --dir apps/admin test`; 3) el cierre.
  - Depende de: 9.5.

## 10. Documentación y cierre

- [ ] 10.1 [documentación] `ARCHITECTURE.md` §18.
  - Archivos: modifica `services/api/ARCHITECTURE.md`.
  - Hace: §18 suma un punto «El pedido de la tienda y la lista del personal» (origen `WEB` y su tope, `PlaceWebOrderUseCase` que resuelve SKU y delega, vista pública por lista blanca, código `OrderCode` desde `number`, throttler `web-order`, lista y búsqueda con `OrderDeskReader`, descripciones con `LineDescriptionsPort`) y la tabla de puertos suma `LineDescriptionsPort` y `OrderDeskReader` con su implementación y su fake, y la ampliación de `CatalogPricingPort`.
  - Verifica: 1) cada nombre citado existe en el código (`grep -rn` de cada clase); 2) el cierre.
  - Depende de: 6.2.

- [ ] 10.2 [documentación] `docs/database.dbml`.
  - Archivos: modifica `docs/database.dbml`.
  - Hace (D12): nota de `orders.source` con `WEB`; nota de `orders.number` con el código; `products.slug` con su nota.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/docs/dbml.e2e-spec.ts`; 2) el cierre.
  - Depende de: 1.3.

- [ ] 10.3 [documentación] `.env.example` de la API.
  - Archivos: modifica `services/api/.env.example`.
  - Hace (D12): `WEB_ORDER_LIMIT=20` y `WEB_ORDER_WINDOW_SECONDS=600` con su comentario, y un comentario en `TRUST_PROXY` que pide incluir la red interna de la tienda en producción.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/config.e2e-spec.ts` (arranca con esos valores); 2) el cierre.
  - Depende de: 2.1.

- [ ] 10.4 [documentación] Hoja de ruta.
  - Archivos: modifica `openspec/ROADMAP.md`.
  - Hace: «Cómo compra una clienta» describe la línea nueva (la clienta confirma el pedido en la tienda, sus pares quedan apartados, paga por WhatsApp con su código y una persona confirma el pago en el panel; el agente automatizará los pasos 4 a 6); la tabla de avance y la de «Frentes y changes» suman `web-order-flow` con los bloques 3 y 4 que adelanta, y dejan en `shop-storefront-v2` y `admin-orders-crm` solo lo que les queda; la fecha de «Avance» se actualiza.
  - Verifica: 1) `openspec validate --all --strict` sin errores; 2) el cierre.
  - Depende de: 9.6.

- [ ] 10.5 Verificación completa.
  - Hace: corre `pnpm check:full` desde la raíz con la base levantada, y después `SITE_URL=https://tienda.example.bo pnpm --dir apps/shop build` y `pnpm --dir apps/shop check:proxy`.
  - Verifica: 1) `pnpm check:full` termina sin errores; 2) `pnpm --dir apps/shop check:proxy` termina sin errores; 3) `git status` limpio.
  - Depende de: 10.1 a 10.4.

## Workflow follow-up

- Revisar el change y dejar los hallazgos en cero antes del apply.
- Archivar el change cuando su verificación completa pase.
