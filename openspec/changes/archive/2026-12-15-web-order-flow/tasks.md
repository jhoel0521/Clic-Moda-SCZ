# Tasks

## Cómo se ejecutan estas tareas

- **Dónde.** Las rutas se escriben completas desde la raíz del repositorio. Las decisiones citadas (D1 a D14, «Anexo A», «Anexo B») son secciones de `openspec/changes/web-order-flow/design.md`. Los escenarios se citan con el prefijo de su spec, en `openspec/changes/web-order-flow/specs/`: OC (`order-codes`), WC (`web-checkout`), OD (`order-desk`), OL (`order-lifecycle`), SC (`shop-cart`), SK (`shop-checkout`), SCP (`shop-catalog-pages`), SPI (`shop-product-inquiry`), AO (`admin-orders`) y WA (`warehouse-admin`). Un escenario citado se prueba tal como lo dice su spec.
- **Capas.** Cada tarea de `services/api` lleva su capa: `[domain]`, `[application]`, `[infrastructure]` o `[shared]`; las que solo tocan `services/api/src/orders/testing/` llevan `[testing]` y las de documentación `[documentación]`. Una tarea lleva varias capas cuando un puerto y su implementación tienen que entrar en el mismo commit para que compile. Las de la tienda llevan `[shop]` y las del panel `[admin]`. `domain` no importa frameworks y `application` solo `@nestjs/common` (lo revisa el lint). `orders` no importa código de `catalog`, `media` ni `inventory` fuera de un adaptador de infraestructura (D9).
- **Qué corre el hook.** `.husky/pre-commit` corre `pnpm verify:projects`, el escaneo de secretos, `pnpm lint:all`, `pnpm test:all` (solo pruebas unitarias) y `pnpm build:all`. No corre las e2e de la API ni Playwright: la tarea que las nombra en «Verifica» las corre a mano, con la base levantada (`pnpm docker:up`).
- **Cierre de la tarea.** En este orden, desde la raíz: 1) `pnpm --dir <proyecto> format` en cada proyecto que la tarea tocó (una tarea de documentación que solo toca `docs/` u `openspec/` se lo salta); 2) si la tarea tocó `services/api`, `pnpm --dir services/api exec tsc --noEmit -p tsconfig.json` sin errores (compila también las pruebas); 3) un commit en español con el formato del repo (`feat(orders): …`, `test(orders): …`, `feat(shop): …`, `feat(admin): …`, `docs: …`) que incluye la casilla marcada `[x]`, sin `Co-Authored-By`, sin enlaces de sesión y nunca con `--no-verify`. En «Verifica», «el cierre de la tarea» nombra estos pasos.
- **Comandos.** Corren en `sh` (Git Bash en Windows), desde la raíz. Una e2e de la API: `pnpm --dir services/api test:e2e <archivo>`, sin `--`. Una prueba unitaria: `pnpm --dir <proyecto> test <archivo>`. Las e2e de la API van en serie, nunca dos a la vez (una sola base `clic_moda_test`).
- **Pedidos en las e2e.** `useTestDatabase` deja `ORDER_SETTLE_WAIT_MS=0` y apaga la cola de stock (`STOCK_QUEUE_WORKER`) y el despachador de eventos (`EVENT_DISPATCHER`): crear responde 202 y la prueba avanza con `drainAll` (`services/api/test/support/work.ts`). Para ver un 201 directo se encienden los dos con `startApp({ env: { ORDER_SETTLE_WAIT_MS: '5000', STOCK_QUEUE_WORKER: 'on', EVENT_DISPATCHER: 'on' } })`. Una petición de supertest sin `X-Forwarded-For` cuenta en el cupo «sin IP» (200 por ventana, D7); con `X-Forwarded-For` cuenta en el de esa IP (`WEB_ORDER_LIMIT`, 20 por defecto). El tope de pares por teléfono vale 2 por defecto (`ORDER_MAX_PAIRS_PER_CUSTOMER`): cada pedido web de una prueba usa un teléfono distinto salvo que la prueba diga otra cosa.
- **Funciones de 25 líneas.** El lint permite como máximo 25 líneas por función, también en pruebas; no cuentan las líneas en blanco ni los comentarios. Un `describe` largo se parte en funciones `xxxCases(make)` como en `services/api/src/inventory/testing/stock-command-processing.contract.ts`.
- **UI.** Antes de escribir HTML, CSS o JavaScript de cliente, la tarea usa la skill `modern-web-guidance`; sigue `.ux/config.yaml` y `.ux/standard/` y usa solo los tokens de `.ux/standard/tokens.json`.
- **Si el texto de una tarea choca con el código o con `design.md`**, la tarea se detiene sin dejar cambios sin guardar (descarta los suyos con `git restore` y `git clean` sobre sus archivos) y lo informa; no se decide por cuenta propia.

### Orden de los grupos

Las tareas van en el orden de su número. Solo pueden ir a la vez, en otro árbol (`git worktree add`, con `pnpm install:all`), tareas que no corren e2e de la API, no dependen una de otra y no tocan los mismos archivos: la cadena 8.1 a 8.4 de la tienda puede ir en paralelo con los grupos 3 a 7, y 10.2 con cualquier tarea de la API. El resto, en serie.

## 1. Código del pedido y origen `WEB`

- [x] 1.1 [domain] Objeto de valor `OrderCode`.
  - Archivos: crea `services/api/src/orders/domain/value-objects/order-code.vo.ts` y `services/api/src/orders/domain/value-objects/order-code.vo.spec.ts`; modifica `services/api/src/orders/domain/errors/order.errors.ts` (`InvalidOrderNumberError`).
  - Hace (D1): `OrderCode.fromNumber(n)`, `OrderCode.parse(texto): OrderCode | null`, `toString()` y `toNumber()`. Con `k = floor((n - 1) / 9999)` y `posición = ((n - 1) mod 9999) + 1`; alfabeto `ABCDEFGHJKLMNPQRSTUVWXYZ`; la serie `k` en numeración biyectiva de base 24 (de 0 a 23 una letra, de 24 a 599 dos, de 600 en adelante tres); la posición con 4 dígitos y un guion. `n < 1` o no entero lanza `InvalidOrderNumberError` (`ValidationError`, «El número del pedido debe ser un entero de 1 o más»). `parse` recorta, pasa a mayúsculas, quita espacios y guiones y acepta solo `^([A-HJ-NP-Z]{1,2})(\d{1,4})$` con posición de 1 a 9999; `toNumber()` da `k * 9999 + posición`.
  - Pruebas: OC «First orders of the first series», OC «Next series», OC «Letters skip I and O», OC «After Z comes AA», OC «After ZZ comes three letters», OC «Different ways to write the same code», OC «Two-letter series» y OC «Not a code», con sus valores exactos; `parse(c.toString()).toNumber()` devuelve el número para 1, 9999, 10000, 239977 y 5999400; `fromNumber(0)` y `fromNumber(1.5)` lanzan `InvalidOrderNumberError`.
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/value-objects/order-code.vo.spec.ts`; 2) el cierre de la tarea.
  - Depende de: ninguna.

- [x] 1.2 [domain] Origen `WEB`.
  - Archivos: modifica `services/api/src/orders/domain/value-objects/order-values.ts`, `services/api/src/orders/domain/value-objects/value-objects.spec.ts` y `services/api/src/orders/domain/orders.repository.port.ts` (comentario de `CreateGuard`).
  - Hace (D2): `ORDER_SOURCES = ['AGENT', 'STAFF', 'WEB'] as const` (el `as const` mantiene el tipo `OrderSource`). El comentario de `CreateGuard.pairLimit` pasa a «tope de pares por teléfono; nulo para el origen `STAFF`».
  - Pruebas: `ORDER_SOURCES` contiene `WEB` y un valor `'WEB'` es un `OrderSource`.
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/value-objects/value-objects.spec.ts`; 2) el cierre de la tarea.
  - Depende de: ninguna.

- [x] 1.3 [shared] Migración del `CHECK` del origen.
  - Archivos: crea `services/api/src/shared/infrastructure/database/migrations/1795000000001-AddWebOrderSource.ts` (primera línea `import type { MigrationInterface, QueryRunner } from 'typeorm'`) y `services/api/test/orders/web-source-migration.e2e-spec.ts`.
  - Hace (D2): `up` hace `ALTER TABLE "orders" DROP CONSTRAINT "CK_orders_source"` y la vuelve a crear con `CHECK ("source" IN ('AGENT','STAFF','WEB'))`. `down` corre `SELECT count(*) FROM orders WHERE source = 'WEB'`; si es mayor que 0 lanza `Error('Hay <n> pedidos WEB: no se puede volver atrás')`; si no, vuelve a `('AGENT','STAFF')`. Las migraciones se cargan solas por el patrón de `services/api/src/shared/infrastructure/database/database.config.ts`.
  - Pruebas (OL «The database accepts the web origin»): con `newDataSource()` de `services/api/test/inventory/legacy-migrations.ts`, un `INSERT` de pedido con `source = 'WEB'` (clienta con `insertCustomer` de `services/api/test/orders/orders-sql.ts` y las columnas obligatorias de `orders`) funciona y uno con `'SHOP'` falla con `CK_orders_source`; `db.undoLastMigration()`, llamado una vez, lanza el error con ese pedido `WEB`; borrado el pedido, `db.undoLastMigration()` y `db.runMigrations()` corren. `afterAll` llama a `restoreMigrations(db)` del mismo archivo de ayudas.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/web-source-migration.e2e-spec.ts`; 2) `pnpm --dir services/api test:e2e test/orders/order-migrations.e2e-spec.ts` sigue pasando (corre sin pedidos `WEB`, así que su `undoUntil` pasa por el `down` nuevo sin error); 3) el cierre de la tarea.
  - Depende de: 1.2.

- [x] 1.4 [application] El tope por teléfono vale para todo origen salvo `STAFF`.
  - Archivos: modifica `services/api/src/orders/application/use-cases/place-order.use-case.ts` (paso 6, `create`, y su comentario) y `services/api/src/orders/application/use-cases/place-order.use-case.spec.ts`.
  - Hace (D2): `pairLimit: command.source === 'STAFF' ? null : this.settings.maxPairsPerCustomer`.
  - Pruebas (con los fakes existentes): con origen `WEB` y 3 pares para una clienta nueva, `PairLimitExceededError` y nada creado (OL «Cart over the limit by itself» para `WEB`); con una clienta con un pedido `WEB` `RESERVED` de 2 pares, un pedido `AGENT` de 1 par se rechaza (OL «Web orders count for the agent cap»); con origen `STAFF`, el repositorio recibe `pairLimit` nulo. Siguen pasando, sin cambiar, las pruebas existentes de OL «Order from lines», OL «Agent order has no creator», OL «Staff order is not capped», OL «Staff orders count for the cap», OL «Closed orders do not count», OL «Late payment is not capped» y OL «Third simultaneous pair from the same phone».
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases`; 2) `pnpm --dir services/api test:e2e test/gate/pair-limit-whole-cart.e2e-spec.ts`; 3) `pnpm --dir services/api test:e2e test/gate/late-payment.e2e-spec.ts`; 4) el cierre de la tarea.
  - Depende de: 1.2.

- [x] 1.5 [application] `code` en el resultado del pedido.
  - Archivos: modifica `services/api/src/orders/application/dtos/order.dtos.ts` (`OrderResult` y `toOrderResult`), `services/api/src/orders/application/use-cases/order-results-whitelist.spec.ts` y `services/api/test/orders/orders-read-api.e2e-spec.ts`.
  - Hace (D1): `OrderResult.code: string`; `toOrderResult` lo llena con `OrderCode.fromNumber(order.number as number).toString()`.
  - Pruebas: la prueba de lista blanca sigue sin claves personales y ahora exige `code`; en la e2e, OC «Staff response» (un pedido creado por `POST /orders` y leído por `GET /orders/:id` trae `code` igual a `OrderCode.fromNumber(number)`, con el número real que dé la base); OC «A gap in the numbers»: tras `SELECT setval(pg_get_serial_sequence('orders','number'), 40)`, crear un pedido (41), saltar con `setval(…, 42)` y crear otro (43): sus códigos son `A-0041` y `A-0043`.
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/order-results-whitelist.spec.ts`; 2) `pnpm --dir services/api test:e2e test/orders/orders-read-api.e2e-spec.ts`; 3) el cierre de la tarea.
  - Depende de: 1.1.

## 2. Configuración y límites por IP

- [x] 2.1 [shared] Variables nuevas de la API.
  - Archivos: modifica `services/api/src/shared/infrastructure/config/env.schema.ts`, `services/api/src/shared/infrastructure/config/env.schema.spec.ts` (constante `DEFAULTS`) y `services/api/test/config.e2e-spec.ts` (lista `KEYS`).
  - Hace (D14), cada una con un comentario de una línea: `WEB_ORDER_LIMIT: z.coerce.number().int().min(1).max(1000).default(20)`, `WEB_ORDER_WINDOW_SECONDS: z.coerce.number().int().min(1).max(86400).default(600)` y `WEB_HOLD_PAIRS_LIMIT: z.coerce.number().int().min(1).max(10000).default(200)`.
  - Pruebas: `DEFAULTS` suma las tres; WC «Out-of-range web order settings stop the start» con cada valor del escenario (`compileConfig()` rechaza y el texto nombra la variable).
  - Verifica: 1) `pnpm --dir services/api test src/shared/infrastructure/config/env.schema.spec.ts`; 2) `pnpm --dir services/api test:e2e test/config.e2e-spec.ts`; 3) el cierre de la tarea.
  - Depende de: ninguna.

- [x] 2.2 [shared] Los throttlers nuevos.
  - Archivos: modifica `services/api/src/shared/infrastructure/http/throttling.module.ts` y `services/api/src/shared/infrastructure/http/throttling.spec.ts`.
  - Hace (D7): extrae la fábrica de `forRootAsync` a `export function throttlerOptions(config: ConfigService<Env, true>): ThrottlerOptions[]` y la usa como `useFactory`. Exporta `WEB_ORDER_THROTTLER_NAME = 'web-order'`, `WEB_ORDER_NO_IP_THROTTLER_NAME = 'web-order-no-ip'`, `WEB_ORDER_READ_THROTTLER_NAME = 'web-order-read'`, `WEB_ORDER_NO_IP_LIMIT = 200`, `WEB_ORDER_READ_LIMIT = 120` y `WEB_ORDER_READ_WINDOW_MS = 60_000`. La lista suma, después de `login` y `cart-issue`: `web-order` (`ttl` `WEB_ORDER_WINDOW_SECONDS * 1000`, `limit` `WEB_ORDER_LIMIT`), `web-order-no-ip` (el mismo `ttl`, `limit` 200) y `web-order-read` (`ttl` 60000, `limit` 120).
  - Pruebas: `throttlerOptions` con un `ConfigService` falso (`{ get: (key) => valores[key] }`) que da `WEB_ORDER_LIMIT` 7, `WEB_ORDER_WINDOW_SECONDS` 30, `CART_ISSUE_LIMIT` 20 y `CART_ISSUE_WINDOW_SECONDS` 600 devuelve los cinco throttlers con esos nombres y valores; las pruebas existentes del archivo siguen pasando.
  - Verifica: 1) `pnpm --dir services/api test src/shared/infrastructure/http/throttling.spec.ts`; 2) el cierre de la tarea.
  - Depende de: 2.1.

- [x] 2.3 [infrastructure] `WebOrderThrottlerGuard`.
  - Archivos: crea `services/api/src/orders/infrastructure/http/web-order-throttler.guard.ts` y `services/api/src/orders/infrastructure/http/web-order-throttler.guard.spec.ts`.
  - Hace (D7), con la forma de `services/api/src/orders/infrastructure/http/cart-issue-throttler.guard.ts`: una petición **con** cabecera `x-forwarded-for` cuenta en `web-order` con la clave `web-order:<request.ip>`; una **sin** esa cabecera cuenta en `web-order-no-ip` con la clave `web-order:sin-ip` y escribe con `new Logger('WebOrderThrottler').warn('Pedido web sin IP de la clienta: revisa el proxy y TRUST_PROXY')`, sin datos de la petición. `handleRequest` deja pasar sin contar todo throttler que no sea el que le toca a la petición.
  - Pruebas, calcadas de las del guard de carritos en `services/api/src/shared/infrastructure/http/throttling.spec.ts` (los casos «el guard de carritos cuenta solo `cart-issue`…» y «el rastreador de carritos es `cart:<ip>`»): con `x-forwarded-for` e `ip` `10.0.0.1` la clave es `web-order:10.0.0.1` y no cuenta `web-order-no-ip`; sin la cabecera la clave es `web-order:sin-ip`, cuenta `web-order-no-ip`, no cuenta `web-order` y el `Logger` recibe un aviso; un throttler `login` pasa sin contar.
  - Verifica: 1) `pnpm --dir services/api test src/orders/infrastructure/http/web-order-throttler.guard.spec.ts`; 2) el cierre de la tarea.
  - Depende de: 2.2.

- [x] 2.4 [infrastructure] `PublicOrderReadThrottlerGuard`.
  - Archivos: crea `services/api/src/orders/infrastructure/http/public-order-read-throttler.guard.ts` y `services/api/src/orders/infrastructure/http/public-order-read-throttler.guard.spec.ts`.
  - Hace (D7): con cabecera `x-forwarded-for`, cuenta en `web-order-read` con la clave `web-order-read:<request.ip>`; sin la cabecera no cuenta nada. Todo otro throttler pasa sin contar.
  - Pruebas: con la cabecera, la clave es `web-order-read:10.0.0.1` y cuenta; sin la cabecera, `handleRequest` devuelve verdadero sin contar; un throttler `web-order` pasa sin contar.
  - Verifica: 1) `pnpm --dir services/api test src/orders/infrastructure/http/public-order-read-throttler.guard.spec.ts`; 2) el cierre de la tarea.
  - Depende de: 2.2.

- [x] 2.5 [application] `holdSeconds` y `webHoldPairsLimit` en la configuración del pedido.
  - Archivos: modifica `services/api/src/orders/application/ports/order-settings.ts`, `services/api/src/orders/orders.module.ts` (la fábrica de `ORDER_SETTINGS`), `services/api/test/orders/orders-wiring.e2e-spec.ts` y los once literales de `OrderSettings` en pruebas: `services/api/src/orders/application/use-cases/cancel-get-order.use-case.spec.ts`, `confirm-payment-races.use-case.spec.ts`, `confirm-payment.use-case.spec.ts`, `issue-cart.use-case.spec.ts`, `order-results-whitelist.spec.ts`, `place-order.use-case.spec.ts`, `read-cart.use-case.spec.ts`, `reconcile-open-orders.use-case.spec.ts` y `reconcile-order.use-case.spec.ts` (todos en `services/api/src/orders/application/use-cases/`), `services/api/src/orders/infrastructure/events/reservation-events.subscriber.spec.ts` y `services/api/src/orders/infrastructure/settle/polling-settle-waiter.spec.ts`.
  - Hace (D6, D4): `holdSeconds: number` (de `RESERVATION_TTL_SECONDS`) y `webHoldPairsLimit: number` (de `WEB_HOLD_PAIRS_LIMIT`). En las pruebas, los literales suman `holdSeconds: 1800` y `webHoldPairsLimit: 200`.
  - Pruebas: `orders-wiring.e2e-spec.ts` suma un caso: con `startApp({ env: { RESERVATION_TTL_SECONDS: '900', ORDER_RESERVING_TIMEOUT_SECONDS: '5', WEB_HOLD_PAIRS_LIMIT: '50' } })`, `app.get(ORDER_SETTINGS)` trae `holdSeconds` 900 y `webHoldPairsLimit` 50.
  - Verifica: 1) `pnpm --dir services/api test src/orders`; 2) `pnpm --dir services/api test:e2e test/orders/orders-wiring.e2e-spec.ts`; 3) el cierre de la tarea.
  - Depende de: 2.1.

## 3. Tope global de la web

- [x] 3.1 [domain] [infrastructure] [testing] `CreateGuard.webHoldLimit` en el repositorio de pedidos.
  - Archivos: modifica `services/api/src/orders/domain/orders.repository.port.ts` (`CreateGuard`), `services/api/src/orders/domain/errors/order.errors.ts` (`WebHoldLimitReachedError`), `services/api/src/orders/testing/in-memory-orders.repository.ts`, `services/api/src/orders/testing/orders-repository.contract.ts`, `services/api/src/orders/infrastructure/persistence/typeorm-orders.repository.ts` y `services/api/src/orders/application/use-cases/place-order.use-case.ts`. Ningún otro archivo arma un `CreateGuard` (comprobado con `grep -rln "pairLimit" services/api/src services/api/test`).
  - Hace (D4): `CreateGuard.webHoldLimit: number | null`. `WebHoldLimitReachedError` extiende `ConflictError`, `code` `WEB_HOLD_LIMIT_REACHED`, mensaje «Hay demasiados pares apartados sin pago desde la web». En `TypeOrmOrdersRepository.create`, después de `findByKey` y de la revisión de `pairLimit`, si `webHoldLimit` no es nulo: `SELECT coalesce(sum(l.units), 0) FROM order_lines l JOIN orders o ON o.id = l.order_id WHERE o.source = 'WEB' AND o.status IN ('RESERVING','RESERVED')`; si eso más los pares del pedido nuevo supera `webHoldLimit`, lanza el error y no inserta. Sin candado: es un tope blando. El fake hace la misma cuenta en memoria. `PlaceOrderUseCase` pasa `webHoldLimit: null` (lo llena la tarea 3.2).
  - Pruebas, en una función nueva `webHoldCases(make)` del contrato (corre contra el fake en `services/api/src/orders/testing/in-memory-orders.spec.ts` y contra Postgres en `services/api/test/orders/typeorm-orders.e2e-spec.ts`): con `webHoldLimit` 4 y pedidos `WEB` `RESERVED` por 4 pares, crear uno de 1 par lanza `WebHoldLimitReachedError` y no guarda nada (parte de repositorio de WC «Global limit reached»); con pedidos `WEB` `PAID`, `STAFF` `RESERVED` y `WEB` `RESERVED` por 2 pares cada uno, crear uno de 2 pares funciona (WC «Other orders do not count»); con el tope lleno, la misma clave y la misma huella devuelven `replayed: true` (WC «Retry while the limit is full»); `webHoldLimit` nulo no cuenta.
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/in-memory-orders.spec.ts`; 2) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts`; 3) el cierre de la tarea.
  - Depende de: 1.2.

- [x] 3.2 [application] `PlaceOrderUseCase` pasa el tope global a los pedidos web.
  - Archivos: modifica `services/api/src/orders/application/use-cases/place-order.use-case.ts` y `services/api/src/orders/application/use-cases/place-order.use-case.spec.ts`.
  - Hace (D4): `webHoldLimit: command.source === 'WEB' ? this.settings.webHoldPairsLimit : null`.
  - Pruebas: con origen `WEB` el repositorio recibe `webHoldLimit` igual a `webHoldPairsLimit`; con `AGENT` y `STAFF`, nulo; con el fake lleno, un pedido `WEB` lanza `WebHoldLimitReachedError` y la clienta queda registrada pero no hay pedido.
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/place-order.use-case.spec.ts`; 2) el cierre de la tarea.
  - Depende de: 1.4, 2.5 y 3.1.

## 4. Puertos de lectura

- [x] 4.1 [application] [infrastructure] `CatalogPricingPort.variantIdsBySku`: puerto, fake, contrato y `SqlCatalogPricing`.
  - Archivos: modifica `services/api/src/orders/application/ports/catalog-pricing.port.ts`, `services/api/src/orders/testing/fake-catalog-pricing.ts`, `services/api/src/orders/testing/catalog-pricing.contract.ts`, `services/api/src/orders/testing/fakes.spec.ts` (corre el contrato contra el fake), `services/api/src/orders/infrastructure/persistence/sql-catalog-pricing.ts` y `services/api/test/orders/typeorm-orders.e2e-spec.ts` (corre el contrato contra Postgres).
  - Hace (D3): `variantIdsBySku(skus: string[]): Promise<Map<string, string>>`, con la clave en minúsculas y el id de toda variante que exista, activa o no, publicada o no. El fake guarda las variantes sembradas y responde por SKU en minúsculas. `SqlCatalogPricing` hace una sola consulta: `SELECT lower(v.sku) AS sku, v.id FROM product_variants v WHERE lower(v.sku) = ANY($1::text[])`, con los SKU recortados y en minúsculas; lista vacía da mapa vacío sin consultar. El puerto y su implementación entran juntos porque `SqlCatalogPricing implements CatalogPricingPort` no compila sin el método nuevo.
  - Pruebas, en una función nueva `skuCases(make)` del contrato (el SKU de una variante sembrada se lee con `pricing.price([id])`, porque `addVariant` devuelve solo el id): resuelve un SKU escrito con otras mayúsculas; resuelve una variante inactiva y una de producto inactivo; un SKU desconocido no está en el mapa; lista vacía da mapa vacío.
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/fakes.spec.ts`; 2) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts`; 3) el cierre de la tarea.
  - Depende de: ninguna.

- [x] 4.2 [application] [testing] `LineDescriptionsPort`, `FakeLineDescriptions` y su contrato.
  - Archivos: crea `services/api/src/orders/application/ports/line-descriptions.port.ts`, `services/api/src/orders/testing/fake-line-descriptions.ts` y `services/api/src/orders/testing/line-descriptions.contract.ts`; modifica `services/api/src/orders/testing/fakes.spec.ts`.
  - Hace (D9):
    ```ts
    interface LineDescription {
      variantId: string; productName: string; slug: string; size: string; color: string | null;
      photo: { id: string; revision: number; alt: string } | null;
    }
    interface LineDescriptionsPort {
      describe(variantIds: readonly string[]): Promise<Map<string, LineDescription>>;
    }
    export const LINE_DESCRIPTIONS = Symbol('LineDescriptionsPort');
    ```
    `lineDescriptionsContract(label, make)`: `make()` devuelve `{ port, seed(input) }`, con `input = { productName, slug, size, color, productActive?, variantActive?, photos?: { position, alt, revision, published, deleted? }[] }`; `seed` devuelve el id de la variante (uuid). La foto principal es la de menor `position` que no está `deleted` y está `published`; el fake aplica esa regla en memoria.
  - Pruebas (contrato contra el fake): primero «siembra y describe una variante» (nombre, `slug`, talla, color); después OD «First photo was deleted», una foto no publicada en la posición 0 que cede a la 1, OD «Product without photos», OD «Inactive product», un id desconocido y uno que no es uuid no están, y un lote de 3 variantes de 2 productos.
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/fakes.spec.ts`; 2) el cierre de la tarea.
  - Depende de: ninguna.

- [x] 4.3 [infrastructure] `SqlLineDescriptions`.
  - Archivos: crea `services/api/src/orders/infrastructure/persistence/sql-line-descriptions.ts` y `services/api/test/orders/sql-line-descriptions.e2e-spec.ts`; modifica `services/api/test/orders/orders-sql.ts` (`insertDescribedVariant(db, input)`).
  - Hace (D9): una sola consulta: `product_variants` con `products` y un `LEFT JOIN LATERAL` que toma de `product_photos` la fila de menor `position` cuya fila de `media_assets` existe con `published = true` (`ORDER BY position LIMIT 1`). No filtra por activo. Descarta los ids que no son uuid antes de consultar. `insertDescribedVariant` inserta categoría, producto (con `slug`), variante, y por cada foto una fila de `media_assets` (columnas sin valor por defecto: `id`, `alt`, `width`, `height`, `master_mime`; además `revision` y `published`) y una de `product_photos` (`product_id`, `position`, `media_id`). Una foto `deleted` deja la fila de `product_photos` sin su `media_assets`.
  - Pruebas: el contrato de 4.2 contra Postgres, con un `make` que limpia las tablas del catálogo y de imágenes.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/sql-line-descriptions.e2e-spec.ts`; 2) el cierre de la tarea.
  - Depende de: 4.2.

- [x] 4.4 [domain] Clasificar la búsqueda del personal.
  - Archivos: crea `services/api/src/orders/domain/desk-query.ts` y `services/api/src/orders/domain/desk-query.spec.ts`; modifica `services/api/src/orders/domain/errors/order.errors.ts` (`InvalidDeskQueryError`).
  - Hace (D10): `type DeskSearch = { kind: 'code'; number: number } | { kind: 'phone'; digits: string } | { kind: 'text'; text: string }` y `classifyDeskQuery(raw: string): DeskSearch`: 1) recorta; vacío o de más de 60 caracteres lanza `InvalidDeskQueryError` (`ValidationError`, «La búsqueda debe tener de 1 a 60 caracteres»); 2) si `OrderCode.parse` lo acepta, `code` con su número; 3) si, sin espacios, guiones ni `+`, son solo dígitos y son 5 o más, `phone` con esos dígitos; 4) si no, `text` con el texto recortado.
  - Pruebas: `a12` y `A-0012` dan `code` 12; `ab-7` da `code` con el número de `AB-0007`; `12` y `0000` dan `text`; `34567` da `phone` `34567` y `+591 7123 4567` da `phone` `59171234567`; `SANDALIA` da `text`; `BOT-38` da `text` `BOT-38`; `50%` da `text`; `   ` y un texto de 61 caracteres lanzan `InvalidDeskQueryError`.
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/desk-query.spec.ts`; 2) el cierre de la tarea.
  - Depende de: 1.1.

- [x] 4.5 [domain] [testing] Puerto `OrderDeskReader`, fake y contrato de filas, grupos, páginas y volumen.
  - Archivos: crea `services/api/src/orders/domain/order-desk.reader.port.ts`, `services/api/src/orders/testing/in-memory-order-desk.reader.ts`, `services/api/src/orders/testing/order-desk.reader.contract.ts` y `services/api/src/orders/testing/order-desk.reader.spec.ts`.
  - Hace (D10):
    ```ts
    type DeskGroup = 'awaiting' | 'attention' | 'paid' | 'all';
    interface DeskFilter { group: DeskGroup; onlyPaid: boolean; search: DeskSearch | null; page: number; pageSize: number }
    interface DeskRow {
      id: string; number: number; status: OrderStatus; source: OrderSource; deliveryMode: DeliveryMode;
      totalCents: number; createdAt: Date; expiresAt: Date | null; attentionReason: AttentionReason | null;
      paymentClaimedAt: Date | null; customerPhone: string; customerName: string | null; recipientName: string | null;
      lines: { lineNo: number; variantId: string; sku: string; units: number; priceCents: number; status: LineStatus }[];
    }
    interface OrderDeskReader {
      list(filter: DeskFilter): Promise<{ rows: DeskRow[]; total: number }>;
      webHold(): Promise<{ pairs: number; orders: number }>;
    }
    export const ORDER_DESK_READER = Symbol('OrderDeskReader');
    ```
    Grupos: `awaiting` es `RESERVING`, `RESERVED` o `CONFIRMING`; `attention` es `attentionReason` no nulo; `paid` es `PAID`; `all` no filtra. Con `onlyPaid`, el grupo se ignora y el único filtro de estado es `PAID`. Orden: `createdAt` descendente y después `number` descendente. `expiresAt` es el menor vencimiento de las reservas `ACTIVE` del pedido, o null. `webHold` cuenta los pares y los pedidos `WEB` en `RESERVING` o `RESERVED`. El contrato: `make()` devuelve `{ reader, seed(input) }` con `input = { number?, status, source, createdAt, customer: { phone, name }, recipientName, attentionReason?, paymentClaimedAt?, lines: { sku, productName, units, priceCents, status, reservation?: { status, expiresAt } }[] }`; `seed` devuelve `{ id, number }`. El fake asigna `number` creciente desde 1 si no llega.
  - Pruebas, en `seedCases`, `groupCases`, `pageCases` y `webHoldCases`: primero «siembra y lee un pedido» con todos los campos de `DeskRow`, incluido `expiresAt`; después OD «Default group» (grupo `awaiting`), OD «Attention group», OD «Second page» (25 `PAID`, página 2, 5 filas, `total` 25), OD «Dispatch asks for awaiting orders» y OD «Dispatch asks for the attention group» (con `onlyPaid`), el orden del más nuevo al más viejo, y la parte de lectura de OD «Web hold in the list» (`webHold` da 3 pares y 2 pedidos).
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/order-desk.reader.spec.ts`; 2) el cierre de la tarea.
  - Depende de: 4.4.

- [x] 4.6 [testing] Contrato de búsqueda de `OrderDeskReader` en el fake.
  - Archivos: modifica `services/api/src/orders/testing/order-desk.reader.contract.ts` (función `searchCases`) y `services/api/src/orders/testing/in-memory-order-desk.reader.ts`.
  - Hace (D10, «Búsqueda»): el fake busca con un `DeskSearch` ya clasificado. `code`: el pedido con ese `number`. `phone`: los pedidos cuyo `customerPhone` contiene esos dígitos. `text`: los pedidos en los que el texto aparece, sin distinguir mayúsculas, en `customerName`, `recipientName`, el `productName` de alguna línea o su `sku`; `%` y `_` son texto. La búsqueda se combina con el grupo y con `onlyPaid` como en la tarea 4.5. En Postgres, los pedidos con `number` fijo los siembra `seedDeskOrder`, que crea la tarea 4.7.
  - Pruebas (con `DeskSearch` ya clasificado): OD «Code written loosely», OD «Short number is text» (un `text` `38`), OD «Last digits of the phone», OD «Phone with country code and spaces», OD «The customer only remembers the product», OD «By name» (clienta y quien recibe), OD «A SKU is not a code», OD «Wildcards are literal» (un pedido con «50% off» en el nombre del producto aparece y otro con «500» no), OD «Paid order found from the default screen» (grupo `all`), OD «Search inside a group» y OD «Dispatch searches» (`onlyPaid`).
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/order-desk.reader.spec.ts`; 2) el cierre de la tarea.
  - Depende de: 4.5.

- [x] 4.7 [infrastructure] `SqlOrderDeskReader`: filas, grupos, páginas y volumen.
  - Archivos: crea `services/api/src/orders/infrastructure/persistence/sql-order-desk.reader.ts` y `services/api/test/orders/sql-order-desk.reader.e2e-spec.ts`; modifica `services/api/test/orders/orders-sql.ts` (`seedDeskOrder(db, input)`, que inserta la clienta o la reutiliza por teléfono, producto, variante, pedido con `number` fijo si se pide, con `OVERRIDING SYSTEM VALUE`, líneas y reservas con `holder_ref` igual al id del pedido).
  - Hace (D10): `list` hace dos consultas fijas. La primera filtra, ordena por `created_at DESC, number DESC`, pagina con `LIMIT`/`OFFSET` y trae los ids con `count(*) OVER ()` como total. La segunda trae esos pedidos con la clienta, sus líneas en `json_agg` y `expiresAt` como `min(sr.expires_at)` de las reservas `ACTIVE` de sus líneas (`order_lines.reservation_id`). Filtros: `awaiting` `status IN ('RESERVING','RESERVED','CONFIRMING')`; `attention` `attention_reason IS NOT NULL`; `paid` `status = 'PAID'`; `all` sin filtro; con `onlyPaid`, solo `status = 'PAID'` y ningún filtro de grupo. `webHold` hace una consulta: la suma de `order_lines.units` y la cuenta de pedidos `WEB` en `RESERVING` o `RESERVED`. Con `search` no nulo lanza `Error('búsqueda pendiente')` hasta la tarea 4.8.
  - Pruebas: `seedCases`, `groupCases`, `pageCases` y `webHoldCases` contra Postgres.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/sql-order-desk.reader.e2e-spec.ts`; 2) el cierre de la tarea.
  - Depende de: 4.5.

- [x] 4.8 [infrastructure] `SqlOrderDeskReader`: búsqueda.
  - Archivos: modifica `services/api/src/orders/infrastructure/persistence/sql-order-desk.reader.ts` y `services/api/test/orders/sql-order-desk.reader.e2e-spec.ts`.
  - Hace (D10): las tres formas de búsqueda en la primera consulta. `code`: `o.number = $n`. `phone`: `customers.phone LIKE '%' || $digits || '%'`. `text`: `ILIKE $pattern ESCAPE '\'` sobre `customers.name` y `orders.recipient_name`, y con `EXISTS` sobre `products.name` y `order_lines.sku` de sus líneas; el adaptador escapa `\`, `%` y `_` del texto y lo envuelve en `%…%`.
  - Pruebas: `searchCases` contra Postgres.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/sql-order-desk.reader.e2e-spec.ts`; 2) el cierre de la tarea.
  - Depende de: 4.6 y 4.7.

## 5. Casos de uso

- [x] 5.1 [application] `DescribeOrderLinesUseCase`.
  - Archivos: crea `services/api/src/orders/application/use-cases/describe-order-lines.use-case.ts` y `services/api/src/orders/application/use-cases/describe-order-lines.use-case.spec.ts`; modifica `services/api/src/orders/application/dtos/order.dtos.ts` (tipo `DescribedLine`).
  - Hace (D9): recibe una lista de `{ variantId, sku }` de uno o varios pedidos, llama una sola vez a `LineDescriptionsPort.describe` con los ids sin repetir y devuelve un `Map` por variante; la que falta sale con `productName` igual al SKU, `slug`, `size`, `color` y `photo` nulos.
  - Pruebas: con `FakeLineDescriptions`, una sola llamada al puerto para dos pedidos con una variante repetida; variante ausente con el SKU como nombre; el resultado no tiene claves `name` ni `phone`.
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/describe-order-lines.use-case.spec.ts`; 2) el cierre de la tarea.
  - Depende de: 4.2.

- [x] 5.2 [application] Vista pública por lista blanca.
  - Archivos: crea `services/api/src/orders/application/dtos/public-order.dtos.ts`, `services/api/src/orders/application/support/public-order.ts`, `services/api/src/orders/application/support/public-photo.ts` y `services/api/src/orders/application/support/public-order.spec.ts`.
  - Hace (D5): `PublicOrderResult` y `PublicOrderLineResult` con exactamente las claves del ejemplo JSON de D5; `toPublicOrder(order: OrderResult, descriptions: Map<string, LineDescription>)` copia campo por campo; `earliestActiveExpiry(lines)` da el menor `expiresAt` de las líneas con `reservationStatus` `ACTIVE`, o null; `publicPhoto(photo)` da `{ alt, thumb: '/m/<id>/thumb-<revision>.webp', card: '/m/<id>/card-<revision>.webp' }` o null.
  - Pruebas: WC «Allowed keys only» (recorrido de claves, también anidadas, contra la lista del spec); WC «Line photo» (URL exactas y null sin foto); WC «Reserved order with two lines» y WC «Paid order» con `earliestActiveExpiry`.
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/support/public-order.spec.ts`; 2) el cierre de la tarea.
  - Depende de: 1.5 y 5.1.

- [x] 5.3 [application] `PlaceWebOrderUseCase`.
  - Archivos: crea `services/api/src/orders/application/dtos/web-order.dtos.ts` (`PlaceWebOrderCommand`), `services/api/src/orders/application/use-cases/place-web-order.use-case.ts` y `services/api/src/orders/application/use-cases/place-web-order.use-case.spec.ts`.
  - Hace (D3), con `PlaceWebOrderCommand = { customer: { phone: string; name: string | null }; lines: { sku: string; units: number }[]; deliveryMode: string; ref: string | null; idempotencyKey: string | null }`, cinco funciones privadas en este orden:
    1. `cleanName`: quita los caracteres de control (`\p{Cc}`) salvo los saltos de línea, quita los de dirección (`‎`, `‏`, `‪` a `‮`, `⁦` a `⁩`), cambia cada salto de línea por un espacio, junta los espacios seguidos y recorta. Nulo, vacío o de más de 80 caracteres lanza `FieldValidationError` en `customer.name` («Escribe tu nombre (hasta 80 caracteres)»).
    2. `resolveSkus`: un SKU repetido sin importar mayúsculas da un problema en `lines[i].sku` de la segunda aparición («Ese producto está repetido»); después llama a `variantIdsBySku` y un SKU que no está da un problema en `lines[i].sku` («Ese producto ya no existe»). Con algún problema lanza `FieldValidationError` sin llamar al directorio.
    3. `delegate`: llama a `PlaceOrderUseCase.execute` con `source: 'WEB'`, `cartCode: null`, las líneas con `variantId`, `customer: { phone, name }` con el nombre limpio, `recipientName` igual a ese nombre, `ref`, la clave y `createdBy: null`.
    4. `renameLineFields`: si el delegado lanza `FieldValidationError`, cada campo `lines[i].variantId` pasa a `lines[i].sku` con «Ese producto no está disponible»; los demás campos y los demás errores salen tal cual.
    5. `toView`: describe las líneas con `DescribeOrderLinesUseCase` y devuelve `{ order: toPublicOrder(…), replayed }`.
  - Pruebas, con los fakes de `services/api/src/orders/testing/` y un `PlaceOrderUseCase` real armado con ellos:
    - WC «Missing name» (nulo y solo espacios): 422 en `customer.name`, sin llamar a `CustomerDirectoryPort.register`.
    - WC «Name with line breaks and control characters»: el pedido tiene `recipientName` «Ana María».
    - WC «Unknown SKU»: 422 en `lines[1].sku` y el directorio no registró a nadie.
    - WC «SKU no longer published»: 422 en `lines[0].sku`.
    - WC «Same SKU twice in different case»: 422 en `lines[1].sku` con «Ese producto está repetido» y sin llamar al directorio.
    - WC «Zero units»: 422 en `lines[0].units`.
    - WC «Known customer with another name»: el directorio conserva el nombre conocido y el pedido tiene `recipientName` «Anita».
    - El pedido creado tiene origen `WEB` y `createdBy` nulo (OL «Web order has no creator», parte de aplicación).
    - WC «Retry after the product was unpublished»: crear, despublicar en el fake y repetir con la misma clave devuelve `replayed: true` y el mismo id.
    - Con el repositorio lleno para el tope global, sale `WebHoldLimitReachedError` tal cual.
    - El resultado pasa la lista blanca de 5.2.
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/place-web-order.use-case.spec.ts`; 2) el cierre de la tarea.
  - Depende de: 3.2, 4.1 y 5.2.

- [x] 5.4 [application] `GetPublicOrderUseCase`.
  - Archivos: crea `services/api/src/orders/application/use-cases/get-public-order.use-case.ts` y `services/api/src/orders/application/use-cases/get-public-order.use-case.spec.ts`.
  - Hace (D5): `{ orderId }` → `PublicOrderResult`. Si `isOrderId(orderId)` (de `services/api/src/orders/application/use-cases/reconcile-order.use-case.ts`) es falso, `findById` da null o el origen no es `WEB`, lanza `OrderNotFoundError` sin llamar a `OrderReservationsPort.listByHolder` ni a las descripciones. Si no, lee las reservas, arma el `OrderResult` con `toOrderResult`, describe las líneas y devuelve `toPublicOrder`. No escribe nada.
  - Pruebas: un pedido `WEB` devuelve su vista; WC «Staff order is not public» (los tres casos, y `listByHolder` no se llamó); la lectura no llama a `modify`.
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/get-public-order.use-case.spec.ts`; 2) el cierre de la tarea.
  - Depende de: 5.2.

- [x] 5.5 [application] `GetCheckoutRulesUseCase`.
  - Archivos: crea `services/api/src/orders/application/use-cases/get-checkout-rules.use-case.ts` y `services/api/src/orders/application/use-cases/get-checkout-rules.use-case.spec.ts`; modifica `services/api/src/orders/application/dtos/web-order.dtos.ts` (`CheckoutRulesResult`).
  - Hace (D6): `{ maxPairs: maxPairsPerCustomer, maxLines: cartMaxLines, holdSeconds }` desde `OrderSettings`.
  - Pruebas: con `maxPairsPerCustomer` 3 (un valor distinto del 2 por defecto, para ver que sale de la configuración), `cartMaxLines` 10 y `holdSeconds` 900 devuelve esos valores.
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/get-checkout-rules.use-case.spec.ts`; 2) el cierre de la tarea.
  - Depende de: 2.5 y 5.3.

- [x] 5.6 [application] `ListOrdersUseCase`.
  - Archivos: crea `services/api/src/orders/application/dtos/desk.dtos.ts`, `services/api/src/orders/application/use-cases/list-orders.use-case.ts` y `services/api/src/orders/application/use-cases/list-orders.use-case.spec.ts`.
  - Hace (D10): `ListOrdersQuery { group: string | null; q: string | null; page: string | null; onlyPaid: boolean }`. Valida `group` (`awaiting`, `attention`, `paid`, `all`; nulo es `awaiting`, o `all` si hay `q`) y `page` (entero de 1 o más; nulo es 1) con `FieldValidationError` en su campo; traduce `InvalidDeskQueryError` a `FieldValidationError` en `q`; llama a `list` con `pageSize` 20; describe todas las líneas de la página con una sola llamada a `DescribeOrderLinesUseCase`; si no es `onlyPaid`, llama a `webHold()` y suma `limit` de `webHoldPairsLimit`. Devuelve `ListOrdersResult { items, total, page, pageSize, webHold }`; cada ítem lleva `id`, `number`, `code`, `status`, `source`, `totalCents`, `deliveryMode`, `createdAt`, `expiresAt`, `attentionReason`, `paymentClaimedAt`, `contact: { phone, name, recipientName }` y las líneas descritas.
  - Pruebas, con `InMemoryOrderDeskReader` y `FakeLineDescriptions`: OD «Unknown group» (422 en `group`); `page` `0` y `dos` dan 422 en `page`; OD «Query too long» (422 en `q`); sin grupo y con `q` se pide `all`; OD «Row of a reserved web order»; OD «Web hold in the list» (con `webHoldPairsLimit` 200) y OD «Dispatch does not get the web hold» (`onlyPaid` da `webHold` null y no llama a `webHold()`); una página de 3 pedidos llama una sola vez al puerto de descripciones.
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/list-orders.use-case.spec.ts`; 2) el cierre de la tarea.
  - Depende de: 4.6 y 5.1.

## 6. Rutas y cableado

- [x] 6.1 [infrastructure] Respuestas del personal con líneas descritas.
  - Archivos: modifica `services/api/src/orders/infrastructure/http/orders.dto.ts` (`OrderResponseDto`, `toOrderResponse`), `services/api/src/orders/infrastructure/http/orders.controller.ts` (`POST /orders`, `GET /orders/:id`, `POST /orders/:id/confirm-payment` y `POST /orders/:id/cancel`), `services/api/src/orders/orders.module.ts` (`LINE_DESCRIPTIONS` → `SqlLineDescriptions`, `DescribeOrderLinesUseCase`), `services/api/test/orders/orders-wiring.e2e-spec.ts` (la lista de casos de uso que resuelve `app.get`) y `services/api/test/orders/orders-read-api.e2e-spec.ts`.
  - Hace (D11): cada ruta llama a `DescribeOrderLinesUseCase` con las líneas del resultado y `toOrderResponse(order, contact, descriptions)` responde las líneas con `productName`, `slug`, `size`, `color` y `photo` (`{ id, revision } | null`).
  - Pruebas: OL «Read a described order» (sembrando la variante con `insertDescribedVariant` y una foto) y OL «Confirming returns the described order» (con `drainAll`); las e2e existentes de pedidos siguen pasando, entre ellas OL «Dispatch reads a paid order», OL «Dispatch reads an unpaid order», OL «Unknown order id» y OL «Order id that is not a uuid».
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/orders-read-api.e2e-spec.ts`; 2) `pnpm --dir services/api test:e2e test/orders/orders-payment-api.e2e-spec.ts`; 3) `pnpm --dir services/api test:e2e test/orders/orders-create-api.e2e-spec.ts`; 4) `pnpm --dir services/api test:e2e test/orders/orders-wiring.e2e-spec.ts`; 5) el cierre de la tarea.
  - Depende de: 4.3 y 5.1.

- [x] 6.2 [infrastructure] `GET /orders`.
  - Archivos: modifica `services/api/src/orders/infrastructure/http/orders.controller.ts`, `services/api/src/orders/infrastructure/http/orders.dto.ts` (`listOrdersQuerySchema`: `group`, `q` y `page` como textos opcionales), `services/api/src/orders/orders.module.ts` (`ORDER_DESK_READER` → `SqlOrderDeskReader`, `ListOrdersUseCase`) y `services/api/test/orders/orders-wiring.e2e-spec.ts`; crea `services/api/test/orders/orders-list-api.e2e-spec.ts`.
  - Hace (D10): `@Roles('ATENCION', 'GERENTE', 'DESPACHO')`; `onlyPaid: !seesAllOrders(user)` (la función que ya existe en `orders.controller.ts`); responde `{ items, total, page, pageSize, webHold }`.
  - Pruebas, con pedidos creados por `POST /orders` y `drainAll`: OL «Roles per route» (fila de `GET /orders`); OD «Without session»; OD «Default group», OD «Unknown group», OD «Dispatch asks for awaiting orders», OD «Dispatch asks for the attention group», OD «Dispatch searches», OD «Code written loosely» y OD «The customer only remembers the product» por HTTP; OD «Dispatch does not get the web hold» por HTTP; cada ítem trae `number`, `code`, `contact` y líneas descritas.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/orders-list-api.e2e-spec.ts`; 2) `pnpm --dir services/api test:e2e test/orders/orders-wiring.e2e-spec.ts`; 3) el cierre de la tarea.
  - Depende de: 4.8, 5.6 y 6.1.

- [x] 6.3 [infrastructure] La lista hace consultas fijas.
  - Archivos: crea `services/api/test/orders/orders-list-queries.e2e-spec.ts`.
  - Hace: cuenta las consultas de una petición con la función `countQueries` de `services/api/test/catalog/public-catalog.e2e-spec.ts`. La tarea la copia al archivo nuevo, porque no está exportada.
  - Pruebas: OD «Twenty orders cost the same as two» (la cuenta incluye la consulta de `webHold`).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/orders-list-queries.e2e-spec.ts`; 2) el cierre de la tarea.
  - Depende de: 6.2.

- [x] 6.4 [infrastructure] `POST /public/orders`.
  - Archivos: crea `services/api/src/orders/infrastructure/http/web-orders.dto.ts`, `services/api/src/orders/infrastructure/http/public-orders.controller.ts`, `services/api/src/orders/infrastructure/http/orders.dto.spec.ts` y `services/api/test/orders/public-orders-api.e2e-spec.ts`; modifica `services/api/src/orders/infrastructure/http/orders.dto.ts` (`createStatusCode`), `services/api/src/orders/orders.module.ts` (controlador, `PlaceWebOrderUseCase`, `WebOrderThrottlerGuard`) y `services/api/test/orders/orders-wiring.e2e-spec.ts`.
  - Hace (D3, D11): `createWebOrderSchema = z.object({ customer: z.object({ phone: z.string(), name: z.string().nullish() }), lines: z.array(z.object({ sku: z.string(), units: z.number().int() })), deliveryMode: z.string(), ref: z.string().nullish() })`; solo forma, como `createOrderSchema`: lo demás es 422 del caso de uso. `toPlaceWebOrderCommand(body, idempotencyKey)` pasa `name` y `ref` ausentes a null. `createStatusCode` pasa a recibir `{ order: { status: OrderStatus }; replayed: boolean }`. `PublicOrdersController` (ruta `public/orders`): `POST` con `@Public()`, `@UseGuards(WebOrderThrottlerGuard)`, la cabecera `Idempotency-Key` y el código de `createStatusCode`. La e2e arranca con `startApp({ env: { WEB_ORDER_LIMIT: '1000' } })`.
  - Pruebas: en `orders.dto.spec.ts`, `createStatusCode` da 202 con `RESERVING` o `CONFIRMING`, 200 repetido y 201 nuevo, con un resultado del personal y con uno público. En la e2e, con `drainAll` antes de leer la base: WC «Web order still in transit», WC «Missing idempotency key», WC «Body with the wrong shape», WC «Missing name», WC «Phone not in E.164», WC «Unknown SKU», WC «Same SKU twice in different case», WC «Double submit», WC «Retry after the product was unpublished» y WC «Same key, other content».
  - Verifica: 1) `pnpm --dir services/api test src/orders/infrastructure/http/orders.dto.spec.ts`; 2) `pnpm --dir services/api test:e2e test/orders/public-orders-api.e2e-spec.ts`; 3) `pnpm --dir services/api test:e2e test/orders/orders-wiring.e2e-spec.ts`; 4) el cierre de la tarea.
  - Depende de: 2.3, 5.3 y 6.1.

- [x] 6.5 [infrastructure] `GET /public/orders/:id`.
  - Archivos: modifica `services/api/src/orders/infrastructure/http/public-orders.controller.ts`, `services/api/src/orders/orders.module.ts` (`GetPublicOrderUseCase`, `PublicOrderReadThrottlerGuard`), `services/api/test/orders/orders-wiring.e2e-spec.ts` y `services/api/test/orders/public-orders-api.e2e-spec.ts`.
  - Hace (D5, D7): `GET :id` con `@Public()`, `@UseGuards(PublicOrderReadThrottlerGuard)` y `res.setHeader('Cache-Control', 'no-store')`; devuelve la vista tal cual.
  - Pruebas: WC «Allowed keys only» (por HTTP, en la respuesta del `POST` y en la del `GET`), WC «Follow a web order», WC «Staff order is not public» y WC «Too many reads from one IP» (121 lecturas con `X-Forwarded-For: 203.0.113.9` y `TRUST_PROXY: 'loopback'`; la 121 recibe 429; una lectura sin la cabecera después no recibe 429).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/public-orders-api.e2e-spec.ts`; 2) `pnpm --dir services/api test:e2e test/orders/orders-wiring.e2e-spec.ts`; 3) el cierre de la tarea.
  - Depende de: 2.4, 5.4 y 6.4.

- [x] 6.6 [infrastructure] Pedido web: 201 directo, código, origen, `ref` y tope global por HTTP.
  - Archivos: crea `services/api/test/orders/public-orders-extra.e2e-spec.ts`.
  - Hace: arranca dos aplicaciones de prueba: una con la cola y el despachador encendidos (`startApp({ env: { ORDER_SETTLE_WAIT_MS: '5000', STOCK_QUEUE_WORKER: 'on', EVENT_DISPATCHER: 'on', WEB_ORDER_LIMIT: '1000' } })`) y otra con `startApp({ env: { WEB_HOLD_PAIRS_LIMIT: '4', WEB_ORDER_LIMIT: '1000' } })`.
  - Pruebas: WC «Web order reserved» y WC «Web order without stock» (201 directo); OL «Web order has no creator» (en la base: origen `WEB` y `created_by` nulo); OC «Public response» (con `SELECT setval(pg_get_serial_sequence('orders','number'), 9999)` antes de crear: `code` `B-0001` y sin clave `number`); SPI «Reference reaches the web order» (parte de API: con `ref` `live-nov` en el cuerpo, el pedido guarda `ref` `live-nov`); WC «Global limit reached», WC «Other orders do not count» y WC «Retry while the limit is full» por HTTP (409 `WEB_HOLD_LIMIT_REACHED` y 200 al repetir).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/public-orders-extra.e2e-spec.ts`; 2) el cierre de la tarea.
  - Depende de: 6.5.

- [x] 6.7 [infrastructure] `GET /public/checkout-rules`.
  - Archivos: crea `services/api/src/orders/infrastructure/http/public-checkout-rules.controller.ts` y `services/api/test/orders/checkout-rules-api.e2e-spec.ts`; modifica `services/api/src/orders/orders.module.ts` (controlador y `GetCheckoutRulesUseCase`) y `services/api/test/orders/orders-wiring.e2e-spec.ts`.
  - Hace (D6): `@Public()`, `sendCacheableJson` de `services/api/src/shared/infrastructure/http/cacheable-json.ts`.
  - Pruebas: WC «Default rules» (también `Cache-Control: public, max-age=15` y `ETag`) y WC «Configured rules» (con `startApp({ env })`).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/checkout-rules-api.e2e-spec.ts`; 2) `pnpm --dir services/api test:e2e test/orders/orders-wiring.e2e-spec.ts`; 3) el cierre de la tarea.
  - Depende de: 5.5.

- [x] 6.8 [infrastructure] Límites por IP de los pedidos web.
  - Archivos: crea `services/api/test/orders/public-orders-limit.e2e-spec.ts`.
  - Hace: arranca con `startApp({ env: { WEB_ORDER_LIMIT: '6', WEB_ORDER_WINDOW_SECONDS: '600', TRUST_PROXY: 'loopback' } })` y stock suficiente para 8 pedidos de teléfonos distintos. Para el aviso, espía `Logger.prototype.warn` con `vi.spyOn` (o el equivalente del ejecutor de pruebas de la API).
  - Pruebas: WC «Seventh order in the window» (7 pedidos con `X-Forwarded-For: 203.0.113.1`: el séptimo recibe 429 y `SELECT count(*) FROM orders` vale 6); WC «Different IPs» (el pedido con `X-Forwarded-For: 203.0.113.2` no recibe 429); WC «Separate quotas» (con el cupo de `203.0.113.1` agotado, `POST /public/carts` con esa IP responde 201 y `POST /auth/login` no responde 429); WC «Order without the customer IP» (7 pedidos sin `X-Forwarded-For`: ninguno 429 y 7 avisos).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/public-orders-limit.e2e-spec.ts`; 2) `pnpm --dir services/api test:e2e test/orders/carts-limit-api.e2e-spec.ts` sigue pasando; 3) el cierre de la tarea.
  - Depende de: 6.4.

## 7. Puerta de la API

- [x] 7.1 [infrastructure] Concurrencia de pedidos web.
  - Archivos: crea `services/api/test/orders/public-orders-concurrency.e2e-spec.ts`.
  - Hace: `startApp({ env: { WEB_ORDER_LIMIT: '1000' } })`; las peticiones simultáneas salen con `Promise.all`.
  - Pruebas: prueba nueva, sin escenario de spec, «dos pedidos web por el último par»: una variante con `on_hand` 1, dos pedidos a la vez de teléfonos distintos y `drainAll`: uno queda `RESERVED`, el otro `REJECTED`, `stock_levels.reserved` vale 1 y hay una sola reserva `ACTIVE`. OL «Third simultaneous pair from the same phone at the shop»: tres pedidos a la vez del mismo teléfono, 1 par cada uno: dos 202 y un 409 `PAIR_LIMIT_EXCEEDED`, y `SELECT count(*) FROM orders` vale 2.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/public-orders-concurrency.e2e-spec.ts` pasa tres veces seguidas; 2) el cierre de la tarea.
  - Depende de: 6.4.

- [x] 7.2 [infrastructure] Recorrido de venta completo en la API.
  - Archivos: crea `services/api/test/gate/web-order-flow.e2e-spec.ts`.
  - Pruebas: un producto «Sandalia Mia» con foto; `POST /public/orders` (Ana, `+59171234567`, 1 par, `PICKUP`) y `drainAll`; `GET /public/orders/:id` da `RESERVED` con `expiresAt`; Atención encuentra el pedido en `GET /orders` sin parámetros (con `webHold.pairs` 1), con `q` igual a su código en minúsculas y sin guion, con `q=sandalia` y con `q=34567`; `POST /orders/:id/confirm-payment`, `drainAll` y `GET /orders/:id` dan `PAID`; Despacho lo ve en `GET /orders`; la vista pública da `PAID` con `expiresAt` null (WC «Paid order»); OL «Staff can act on a web order». OD «Contract suites run on both sides» se comprueba con el paso 2 de «Verifica» y con `pnpm --dir services/api test`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/gate/web-order-flow.e2e-spec.ts`; 2) `pnpm --dir services/api test:e2e` completo pasa; 3) `pnpm --dir services/api test` pasa; 4) el cierre de la tarea.
  - Depende de: 6.2, 6.5 y 6.7.

## 8. Tienda: piezas puras

- [x] 8.1 [shop] Carrito en la cookie.
  - Archivos: crea `apps/shop/src/lib/cart.ts` y `apps/shop/src/lib/cart.test.ts`.
  - Hace (D12): `CART_COOKIE = 'carrito'`; `CART_COOKIE_OPTIONS = { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 604800 }` (la página suma `secure` cuando la URL es `https`); `readCart(raw: string | undefined)` valida con una función propia (lista de hasta 50 objetos con `slug` y `sku` de texto y `units` entero de 1 a 50) y da `[]` ante cualquier otra cosa; `writeCart(lines)`; `cartPairs(lines)`; `addLine`, `setUnits` y `removeLine` reciben las reglas `{ maxPairs, maxLines }` y devuelven `{ lines, outcome }` con `outcome` `added`, `over-pairs`, `over-lines` o `unchanged`.
  - Pruebas: SC «What the cookie holds» (el JSON solo tiene `slug`, `sku` y `units`); SC «Tampered cookie» (texto, objeto, unidades negativas y más de 50 líneas dan `[]`); SC «Add the same pair twice»; SC «Third pair» (`over-pairs` y carrito igual); una línea nueva por encima de `maxLines` da `over-lines`; `setUnits` a 0 quita la línea.
  - Verifica: 1) `pnpm --dir apps/shop test src/lib/cart.test.ts`; 2) el cierre de la tarea.
  - Depende de: ninguna.

- [x] 8.2 [shop] Teléfono, mensaje y estados.
  - Archivos: crea `apps/shop/src/lib/phone.ts`, `apps/shop/src/lib/phone.test.ts`, `apps/shop/src/lib/order-message.ts`, `apps/shop/src/lib/order-message.test.ts`, `apps/shop/src/lib/order-status.ts` y `apps/shop/src/lib/order-status.test.ts`.
  - Hace (D12):
    - `toE164Bo(raw)` quita espacios, guiones y paréntesis; `^(\+?591)?([67]\d{7})$` da `+591` y los 8 dígitos; otra cosa da `null`.
    - `centsToDecimal(cents)` da el texto con dos decimales (`28000` → `"280.00"`) para `formatBs`, que ya existe en `apps/shop/src/lib/format.ts` y recibe un decimal.
    - `orderMessage(order)` arma `Pedido <código>`, una línea por cada línea del pedido (`<producto>, talla <talla>[, <color en minúsculas>][ (<n> pares)]`), `Total: <formatBs(centsToDecimal(totalCents))>` y `Quiero pagar.`, separados por saltos de línea.
    - `ORDER_STATUS_TEXT`: el texto de cada estado y su paso siguiente, copiados del requisito «The order page explains each state» de `shop-checkout`.
    - `holdUntil(expiresAt)` con `Intl.DateTimeFormat('es-BO', { timeZone: 'America/La_Paz', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })`.
  - Pruebas: SK «Local number», SK «Number with country code» y SK «Not a Bolivian mobile number» (`toE164Bo`); SK «Message for one pair» y SK «Two units and no color» (texto exacto); `centsToDecimal(28000)` es `"280.00"`; el texto de cada estado del requisito «The order page explains each state» de `shop-checkout`; `holdUntil('2026-12-08T19:40:00Z')` da «15:40» (19:40 UTC es 15:40 en La Paz) y `holdUntil('2026-12-09T03:05:00Z')` da «23:05».
  - Verifica: 1) `pnpm --dir apps/shop test src/lib/phone.test.ts src/lib/order-message.test.ts src/lib/order-status.test.ts`; 2) el cierre de la tarea.
  - Depende de: ninguna.

- [x] 8.3 [shop] Clientes de la API: reglas y pedidos.
  - Archivos: crea `apps/shop/src/lib/checkout-rules.ts`, `apps/shop/src/lib/checkout-rules.test.ts`, `apps/shop/src/lib/orders.ts` y `apps/shop/src/lib/orders.test.ts`; modifica `apps/shop/src/test/api-stub.ts` (`ApiWorld.rules`, `ApiWorld.orders` y `ApiWorld.placeOrder`, y la lista de peticiones recibidas con método, cabeceras y cuerpo).
  - Hace (D12): `checkoutRules()` lee `GET /public/checkout-rules` con caché de 15 s, como `apps/shop/src/lib/settings.ts`, y da `null` si nunca se pudo leer. `placeWebOrder(body, key, clientIp: string | null)` llama a `POST /public/orders` con `Idempotency-Key` y, solo si `clientIp` no es nulo, `X-Forwarded-For: <clientIp>`, con un tiempo máximo de 8 s (cubre la espera de 5 s de la API). `getPublicOrder(id, clientIp: string | null)` llama a `GET /public/orders/<id>` sin caché y con la misma regla de `X-Forwarded-For`. Las dos devuelven `{ ok: true, status, order } | { ok: false, status, body }` o lanzan `OrdersUnavailableError` si la API no responde; `getPublicOrder` con 404 devuelve `null`.
  - Pruebas: las reglas se cachean 15 s; `placeWebOrder` manda `Idempotency-Key` y `X-Forwarded-For` y devuelve `{ ok: false, status: 409, body }` ante un 409; con `clientIp` nulo no manda `X-Forwarded-For` (parte de cliente de SK «Unknown IP»); `getPublicOrder` manda `X-Forwarded-For` con la IP; una API caída lanza `OrdersUnavailableError`; `getPublicOrder` con 404 devuelve `null`.
  - Verifica: 1) `pnpm --dir apps/shop test src/lib/checkout-rules.test.ts src/lib/orders.test.ts`; 2) el cierre de la tarea.
  - Depende de: ninguna.

- [x] 8.4 [shop] La IP de la clienta.
  - Archivos: crea `apps/shop/src/lib/client-ip.ts` y `apps/shop/src/lib/client-ip.test.ts`.
  - Hace (D8): `clientIp(forwardedFor: string | null, socket: () => string): string | null`. Con `forwardedFor` no vacío, devuelve el último valor no vacío de la lista separada por comas, recortado. Sin cabecera, devuelve `socket()`; si `socket` lanza o da `''`, devuelve `null`.
  - Pruebas: `'198.51.100.9, 203.0.113.7'` da `203.0.113.7` (parte de lógica de SK «Invented IP»); `'203.0.113.7'` da `203.0.113.7`; sin cabecera da lo que da `socket`; sin cabecera y con `socket` que lanza, o que da `''`, da `null`.
  - Verifica: 1) `pnpm --dir apps/shop test src/lib/client-ip.test.ts`; 2) el cierre de la tarea.
  - Depende de: ninguna.

## 9. Tienda: páginas

- [x] 9.1 [shop] Protección de origen detrás del proxy.
  - Archivos: crea `apps/shop/src/lib/allowed-domains.ts` y `apps/shop/src/lib/allowed-domains.test.ts`; modifica `apps/shop/astro.config.mjs` y `apps/shop/Dockerfile` (`ARG SITE_URL` en la etapa de construcción, antes de `pnpm build`).
  - Hace (D8): `allowedDomainsFrom(siteUrl: string | undefined)` devuelve `[{ protocol: 'https', hostname }]` para un `SITE_URL` válido, `[]` para uno vacío o ausente, y lanza `Error('SITE_URL no es una URL válida')` para uno inválido. Nunca agrega `localhost`. `astro.config.mjs` importa `./src/lib/allowed-domains.ts` y declara `security: { checkOrigin: true, allowedDomains: allowedDomainsFrom(process.env.SITE_URL) }`.
  - Pruebas: la función con `https://tienda.example.bo`, con `''`, con `undefined` y con `no es url`.
  - Verifica: 1) `pnpm --dir apps/shop test src/lib/allowed-domains.test.ts`; 2) `SITE_URL=https://tienda.example.bo pnpm --dir apps/shop build` termina sin errores (si Astro no puede importar el `.ts` desde su configuración, la tarea se detiene y lo informa); 3) el cierre de la tarea.
  - Depende de: ninguna.

- [x] 9.2 [shop] IP de la clienta y `locals` de prueba.
  - Archivos: modifica `apps/shop/src/middleware.ts`, `apps/shop/src/env.d.ts` (`cartCount: number` y `clientIp: string | null`, obligatorios) y las cinco pruebas que pintan páginas con el contenedor: `apps/shop/src/pages/catalog-page.test.ts`, `apps/shop/src/pages/footer.test.ts`, `apps/shop/src/pages/product-page.test.ts`, `apps/shop/src/pages/product-seo.test.ts` y `apps/shop/src/pages/index.test.ts`; crea `apps/shop/src/test/locals.ts`.
  - Hace (D8, D12): el middleware deja `locals.clientIp = clientIp(context.request.headers.get('x-forwarded-for'), () => context.clientAddress)` y `locals.cartCount = cartPairs(readCart(context.cookies.get(CART_COOKIE)?.value))`. `testLocals(over)` devuelve `{ ref: null, cartCount: 0, clientIp: null, ...over }`. Toda llamada de esas cinco pruebas que pinta una página con el contenedor pasa `locals: testLocals(…)`, también las que hoy no pasan `locals` (como `renderToString(page)` en `index.test.ts` y `container.renderToString(Index)` en `footer.test.ts`). Antes de cerrar, `grep -rln "renderToString\|renderToResponse" apps/shop/src` no debe dar otro archivo que esos cinco; si da otro, también pasa `testLocals`. El cableado del middleware lo comprueba `check:proxy` (9.11), porque el contenedor no corre el middleware: la tarea confirma que, sin `locals`, `Astro.locals.cartCount` llega indefinido en una prueba de página; si no es así, se detiene y lo informa (D12, «Comprobación detrás del proxy»).
  - Pruebas: `pnpm --dir apps/shop test` pasa entero con los `locals` nuevos; SPI «What is stored»: `apps/shop/src/lib/ref.test.ts` sigue pasando sin cambios (la cookie de referencia guarda solo el código).
  - Verifica: 1) `pnpm --dir apps/shop test`; 2) `pnpm --dir apps/shop lint`; 3) el cierre de la tarea.
  - Depende de: 8.1 y 8.4.

- [x] 9.3 [shop] Carrito en la navegación.
  - Archivos: modifica `apps/shop/src/lib/nav.ts`, `apps/shop/src/lib/nav.test.ts`, `apps/shop/src/components/icons.ts` (icono `bag`), `apps/shop/src/components/StoreHeader.astro`, `apps/shop/src/components/MobileBottomNav.astro` y `apps/shop/src/pages/index.test.ts`; crea `apps/shop/src/components/CartNavLink.astro`.
  - Hace (D12): `NAV_LINKS` suma `{ label: 'Carrito', href: '/carrito', icon: 'bag' }` entre Catálogo y Contacto. `CartNavLink` muestra «Carrito» con una insignia con `Astro.locals.cartCount`, y su nombre accesible es «Carrito, 1 par» con 1 y «Carrito, N pares» con otro número (también con 0). `isActive` marca `/carrito` y `/pedido/…` como Carrito. La barra inferior queda con 5 pestañas.
  - Pruebas: SC «Count in the navigation» y SC «One pair in the navigation» en `index.test.ts` con `locals: testLocals({ cartCount: 2 })` y `testLocals({ cartCount: 1 })`; SCP «Primary actions within reach» (la barra inferior tiene 5 enlaces en ese orden); `isActive('/pedido/abc')` marca Carrito.
  - Verifica: 1) `pnpm --dir apps/shop test src/lib/nav.test.ts src/pages/index.test.ts`; 2) el cierre de la tarea.
  - Depende de: 9.2.

- [x] 9.4 [shop] `/carrito`: agregar, cambiar, quitar y la lista.
  - Archivos: crea `apps/shop/src/pages/carrito.astro`, `apps/shop/src/components/CartLine.astro`, `apps/shop/src/test/cookies.ts` y `apps/shop/src/pages/cart-page.test.ts`.
  - Hace (D12, «Carrito»): `POST` lee `accion`: `agregar` (con `slug` y `sku`), `cambiar` (con `sku` y `unidades`) y `quitar` (con `sku`); cambia la cookie `carrito` con `CART_COOKIE_OPTIONS` (más `secure` si la URL es `https`), escribe el aviso en la cookie `carrito_aviso` (`httpOnly`, `sameSite: 'lax'`, `path: '/'`, `maxAge: 60`, `secure` si es `https`) y responde `Astro.redirect('/carrito', 303)`. `GET` lee y borra `carrito_aviso`, pinta las líneas con `catalog.product(slug)`, quita con aviso las que ya no existen, marca «Agotada», muestra el total, el estado vacío con «Ver tu pedido» (enlace a `/pedido/<id>`) si existe la cookie `ultimo_pedido`, y responde con `<meta name="robots" content="noindex">`, `X-Robots-Tag: noindex` y `Cache-Control: no-store`. `setCookies(response)` envuelve `App.getSetCookieFromResponse` de `astro/app`; si el contenedor sí pone `Set-Cookie` en la respuesta, la tarea se detiene y lo informa. Usa `modern-web-guidance` para los formularios.
  - Pruebas (con `stubApi`, `locals: testLocals(…)`, la cookie del carrito en la cabecera `cookie` de la petición y las cookies de la respuesta leídas con `setCookies`): SC «Add without JavaScript», SC «Sold-out variant posted by hand», SC «Third pair», SC «Rules unavailable», SC «Remove a line», SC «Back button after a change» (la respuesta del `POST` es 303), SC «Price changed since adding», SC «Product unpublished», SC «Line sold out», SC «Empty after ordering» y SC «Not indexed»; la cookie `carrito` lleva `HttpOnly` y `SameSite=Lax`.
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/cart-page.test.ts`; 2) el cierre de la tarea.
  - Depende de: 8.3, 9.1 y 9.3.

- [x] 9.5 [shop] Confirmar el pedido: formulario y pedido creado.
  - Archivos: modifica `apps/shop/src/pages/carrito.astro`; crea `apps/shop/src/components/CheckoutForm.astro` y `apps/shop/src/pages/checkout.test.ts`.
  - Hace (D12, «Confirmar»): el formulario lleva nombre, WhatsApp (`type="tel"`, `autocomplete="tel"`), la modalidad como dos opciones de radio («A domicilio» `DELIVERY` y «Recojo en el showroom» `PICKUP`), el texto del apartado con `holdSeconds` en minutos, el campo oculto `clave` (un `GET` lo crea con `crypto.randomUUID()`) y el botón «Confirmar pedido». `accion=confirmar` normaliza el teléfono con `toE164Bo` (si da `null`, error en el campo sin llamar a la API), arma `{ customer: { phone, name }, lines: [{ sku, units }], deliveryMode, ref: Astro.locals.ref }` y llama a `placeWebOrder(body, clave, Astro.locals.clientIp)`. Con 201, 200 o 202: escribe `ultimo_pedido` con el id (`httpOnly`, `sameSite: 'lax'`, `path: '/'`, `maxAge: 604800`, `secure` si es `https`), vacía la cookie `carrito` si el estado es `RESERVED` o `RESERVING` y redirige con 303 a `/pedido/<id>`.
  - Pruebas (con `stubApi`): SK «Confirm a cart» (con `locals: testLocals({ ref: 'live-nov', clientIp: '203.0.113.7' })`: cuerpo, `Idempotency-Key`, `X-Forwarded-For: 203.0.113.7` y `ref`), SK «What she reads before confirming», SK «Not a Bolivian mobile number» (sin llamada a la API), SK «Reserved order» (303 y, con `setCookies`, `ultimo_pedido` y carrito vacío), SK «Order without stock» (carrito conservado), SK «Two customers behind the store server» (dos confirmaciones con `clientIp` distintos en `locals` llegan cada una con su `X-Forwarded-For`) y SK «Unknown IP» (con `clientIp` nulo, la API no recibe `X-Forwarded-For`).
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/checkout.test.ts`; 2) el cierre de la tarea.
  - Depende de: 8.2 y 9.4.

- [x] 9.6 [shop] Confirmar el pedido: errores, límites y un solo envío.
  - Archivos: modifica `apps/shop/src/pages/carrito.astro`, `apps/shop/src/components/CheckoutForm.astro` y `apps/shop/src/pages/checkout.test.ts`; crea `apps/shop/src/scripts/submit-once.ts` y `apps/shop/src/scripts/submit-once.test.ts`.
  - Hace (D12, la tabla de «Confirmar»): ante un error vuelve a pintar `/carrito` con lo escrito y el carrito. 422: cada problema de `customer.*` junto a su campo y cada uno de `lines[i].*` junto a la línea `i`, con la misma clave. 409 `PAIR_LIMIT_EXCEEDED`: «Este número ya tiene el máximo de <maxPairs> pares apartados a la vez. Intenta más tarde o escríbenos por WhatsApp». 409 `WEB_HOLD_LIMIT_REACHED`: «Hay muchos pedidos en este momento. Intenta en unos minutos o escríbenos por WhatsApp», con el enlace `whatsappLink` de la tienda o, sin número, a `/contacto`. 409 `ORDER_IDEMPOTENCY_CONFLICT`: «Tu carrito cambió. Revisa tu pedido y confirma otra vez», con una clave nueva. 429: «Hiciste varios pedidos seguidos. Intenta de nuevo en unos minutos». Otro 4xx, 5xx u `OrdersUnavailableError`: «No pudimos confirmar tu pedido» con el botón «Reintentar», con la misma clave. `submit-once.ts`, con JavaScript, desactiva el botón `[data-submit-once]` al enviar y anuncia «Confirmando…» en una región `aria-live`.
  - Pruebas (con `stubApi`): SK «Error on a line» (422 en `lines[0].sku`), SK «API down», SK «Pair cap reached», SK «Shop busy», SK «Too many orders from the same place», SK «Key used with another cart», SK «Retry after the API did not answer» (misma clave) y SK «Double tap» (dos `POST` con la misma `clave` llegan a la API con la misma `Idempotency-Key` y los dos redirigen al mismo `/pedido/<id>`; el botón lleva `data-submit-once`); en `submit-once.test.ts`, enviar el formulario desactiva el botón.
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/checkout.test.ts src/scripts/submit-once.test.ts`; 2) el cierre de la tarea.
  - Depende de: 9.5.

- [x] 9.7 [shop] Página del pedido.
  - Archivos: crea `apps/shop/src/pages/pedido/[id].astro`, `apps/shop/src/components/OrderLines.astro`, `apps/shop/src/components/OrderStatusBlock.astro`, `apps/shop/src/components/PayCta.astro` y `apps/shop/src/pages/order-page.test.ts`.
  - Hace (D12, «Página del pedido»): lee `getPublicOrder(id, Astro.locals.clientIp)`; con `null` responde 404 con un enlace al catálogo. Pinta el código grande, las líneas con `photo.thumb` (la tienda ya sirve `/m/`), el total y los precios con `formatBs(centsToDecimal(…))`, la modalidad, «Apartado hasta las HH:MM» con `holdUntil`, el bloque del estado con `ORDER_STATUS_TEXT`, «Pagar por WhatsApp» con `whatsappLink` y `orderMessage` y `rel="noreferrer"`, y el enlace «Actualizar estado» a la misma página. Los bloques que cambian con el estado van en `data-live`. Responde con `X-Robots-Tag: noindex`, `<meta name="robots" content="noindex">`, `Cache-Control: no-store` y `Referrer-Policy: no-referrer`.
  - Pruebas (con `stubApi`): SK «Reserved order page», SK «Unknown order», SK «Paid order», SK «Expired order», SK «Rejected order», SK «Message for one pair» (el `href` de `wa.me` lleva el texto), SK «Shop without WhatsApp», SK «Without JavaScript» y SK «Headers of the order page»; la API recibe la lectura con `X-Forwarded-For` de `locals.clientIp`.
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/order-page.test.ts`; 2) el cierre de la tarea.
  - Depende de: 8.2, 8.3 y 9.3.

- [x] 9.8 [shop] La página del pedido se actualiza sola.
  - Archivos: crea `apps/shop/src/scripts/order-live.ts` y `apps/shop/src/scripts/order-live.test.ts`; modifica `apps/shop/src/pages/pedido/[id].astro` (carga el script).
  - Hace (D12): con `document.visibilityState === 'visible'`, cada 10 s pide la misma página con `fetch` y reemplaza los bloques `data-live` como `apps/shop/src/scripts/picker.ts`, sin mover el foco. Sigue mientras el estado (un atributo `data-status` del bloque) sea `RESERVING`, `RESERVED` o `CONFIRMING`; deja de pedir con `PAID`, `CANCELLED`, `REJECTED` o `EXPIRED`. Con la pestaña oculta no pide; al volver a verse pide una vez y retoma. Usa `modern-web-guidance`.
  - Pruebas (como `apps/shop/src/scripts/picker.test.ts`, con temporizadores falsos y un `fetch` falso): SK «Reserving becomes reserved»; SK «Refresh stops on a final state» (con `PAID` deja de pedir); con `CONFIRMING` sigue pidiendo; con la pestaña oculta no pide.
  - Verifica: 1) `pnpm --dir apps/shop test src/scripts/order-live.test.ts`; 2) el cierre de la tarea.
  - Depende de: 9.7.

- [x] 9.9 [shop] El detalle del producto agrega al carrito.
  - Archivos: crea `apps/shop/src/components/AddToCartForm.astro`; modifica `apps/shop/src/pages/p/[slug].astro`, `apps/shop/src/components/InquiryCta.astro` (variante secundaria: enlace con borde) y `apps/shop/src/pages/product-page.test.ts`.
  - Hace (D12, «Detalle del producto…»): «Agregar al carrito» (formulario `POST /carrito` con `accion=agregar`, `slug` y `sku`) como acción principal en el bloque `data-live="cta"` y en la barra fija (`data-live="bar"`), así `picker.ts` lo actualiza al cambiar la talla. «Consultar por WhatsApp» como enlace secundario, que no se muestra sin talla. Sin talla, la acción principal es «Elige tu talla», que lleva al selector. Con todo agotado, la acción principal es «Preguntar cuándo vuelve» (la consulta de siempre, ahora principal) y no hay formulario de agregar. La explicación de lo que ocurre al pedir usa `checkoutRules()`: con reglas dice los minutos de `holdSeconds`; sin reglas omite el tiempo.
  - Pruebas: SCP «Size chosen», SCP «No size chosen yet», SCP «Everything sold out», SCP «The cart form follows the choice» (el HTML con `?talla=38` lleva el SKU de la 38 en el formulario, que es lo que `picker.ts` inserta), SCP «Call to action always reachable on a phone» (la barra lleva el formulario), SCP «Phone product page», SCP «Hold time from the rules», SCP «Rules unavailable on the product page», SPI «No size chosen», SPI «Sold out product», y SPI «Message content», SPI «Selection from the URL», SPI «Shop without WhatsApp» y SCP «Low stock wording» siguen pasando con el enlace secundario.
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/product-page.test.ts src/scripts/picker.test.ts`; 2) el cierre de la tarea.
  - Depende de: 8.3 y 9.4.

- [x] 9.10 [shop] Pie y `robots.txt`.
  - Archivos: modifica `apps/shop/src/components/StoreFooter.astro`, `apps/shop/src/pages/footer.test.ts`, `apps/shop/src/lib/sitemap.ts` y `apps/shop/src/pages/discovery.test.ts`.
  - Hace (D12): el texto del pie «No guardamos datos personales.» pasa a «Usamos tu nombre y tu WhatsApp para atender tu pedido». `buildRobots` suma las líneas `Disallow: /carrito` y `Disallow: /pedido/`.
  - Pruebas: SCP «Footer data line» en `footer.test.ts`; SCP «Private pages excluded» en `discovery.test.ts`; SCP «Sitemap content» sigue pasando y el sitemap no tiene `/carrito` ni `/pedido`.
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/footer.test.ts src/pages/discovery.test.ts src/lib/sitemap.test.ts`; 2) el cierre de la tarea.
  - Depende de: 9.2.

- [x] 9.11 [shop] Comprobación detrás del proxy.
  - Archivos: crea `apps/shop/scripts/check-proxy.mjs`; modifica `apps/shop/package.json` (script `"check:proxy": "node scripts/check-proxy.mjs"`) y `apps/shop/eslint.config.mjs` (un bloque `files: ['scripts/**/*.mjs']` con `languageOptions.globals` de solo lectura para `process`, `console`, `fetch`, `setTimeout`, `clearTimeout`, `URL` y `AbortSignal`).
  - Hace (D12, «Comprobación detrás del proxy»): si falta `apps/shop/dist/server/entry.mjs`, sale con código 1 y «Falta el build: corre SITE_URL=https://tienda.example.bo pnpm --dir apps/shop build». Levanta una API de mentira con `node:http` en un puerto libre (responde `/store-settings`, `/public/checkout-rules`, `/public/catalog/products/<slug>` y `POST /public/orders`, y guarda las cabeceras que recibe), arranca `node dist/server/entry.mjs` con `API_URL` hacia ella y otro puerto libre, y comprueba, saliendo con código distinto de 0 y un mensaje si algo falla:
    1. `GET /contacto` con la cookie del carrito de 1 par pinta «Carrito, 1 par» (el middleware está cableado).
    2. `POST /carrito` con la cookie del carrito de 1 par y los campos de 9.5 (`accion=confirmar`, nombre, WhatsApp, modalidad y `clave`), `Host: tienda.example.bo`, `X-Forwarded-Proto: https`, `Origin: https://tienda.example.bo`, `X-Forwarded-For: 198.51.100.9, 203.0.113.7` y sin `Sec-Fetch-Site` responde 303 (SK «Behind the proxy»), y la API de mentira recibió `X-Forwarded-For: 203.0.113.7` (SK «Invented IP» de punta a punta).
    3. El mismo envío con `Sec-Fetch-Site: cross-site` y `accion=agregar` responde 403, no llega a la API y no trae `Set-Cookie` para `carrito` (SK «Cross-site submission»).
    Cierra los dos procesos al terminar, también si falla. Funciones de 25 líneas como máximo.
  - Verifica: 1) `SITE_URL=https://tienda.example.bo pnpm --dir apps/shop build` y `pnpm --dir apps/shop check:proxy` terminan sin errores; 2) `pnpm --dir apps/shop lint`; 3) el cierre de la tarea.
  - Depende de: 9.1, 9.3 y 9.6.

- [x] 9.12 [shop] Revisión de UX de la tienda.
  - Archivos: corrige solo los archivos de la tienda que esta tarea encuentre en falta, dentro de los creados o modificados por las tareas 9.3 a 9.10; el informe queda en `.ux/reports/`.
  - Hace: corre la skill `ux-check` sobre los archivos de la tienda cambiados en este grupo y corrige lo que marque como bloqueante (Fitts y Hick). Mide con `pnpm --dir apps/shop dev` y las herramientas del navegador, a 360 y 390 px de ancho, `/carrito` con dos líneas, `/pedido/<id>` (con la API de desarrollo) y el detalle de un producto: `document.documentElement.scrollWidth` no pasa del ancho de la ventana, y cada enlace y botón mide al menos 44 px de alto con 8 px hasta su vecino (SC «Phone width», SCP «Every control is large enough», y SCP «360 px» en el catálogo con un producto de nombre de 60 caracteres). Estas medidas son manuales: la tienda no tiene Playwright.
  - Verifica: 1) el informe de `ux-check` en `.ux/reports/` sin bloqueantes; 2) las medidas anotadas en el mensaje del commit; 3) `pnpm --dir apps/shop lint` y `pnpm --dir apps/shop test`; 4) el cierre de la tarea.
  - Depende de: 9.11.

## 10. Panel

- [x] 10.1 [admin] Permisos, menú y proxy.
  - Archivos: modifica `apps/admin/src/lib/session.ts`, `apps/admin/src/lib/session.test.ts`, `apps/admin/src/layouts/AdminLayout.astro`, `apps/admin/src/lib/icons.ts` (icono `receipt`, nuevo) y `apps/admin/src/pages/api/[...path].ts` (importa `allowed` e `isMedia`); crea `apps/admin/src/lib/proxy-paths.ts` y `apps/admin/src/lib/proxy-paths.test.ts`.
  - Hace (D13): `Permission = 'catalog:write' | 'stock:write' | 'orders:write'`; `GRANTS['orders:write'] = ['GERENTE', 'ATENCION']`. Tabla de permisos:

    | Rol | `catalog:write` | `stock:write` | `orders:write` |
    |---|---|---|---|
    | Gerente | sí | sí | sí |
    | Despacho | no | sí | no |
    | Atención | no | no | sí |

    `allLinks` de `AdminLayout.astro` suma `{ href: '/pedidos', label: 'Pedidos', icon: 'receipt' }` para los tres roles. La variable `readOnly` de `AdminLayout.astro` (marca «solo consulta» en el panel) pasa a `!can(session, 'catalog:write') && !can(session, 'stock:write') && !can(session, 'orders:write')`. `ALLOWED`, `isSettings`, `isMedia` y `allowed` pasan de `[...path].ts` a `proxy-paths.ts`; `allowed` acepta además `orders` exacto y `orders/…`.
  - Pruebas: `can` para cada rol y permiso de la tabla; `allowed` acepta `orders`, `orders/abc/confirm-payment`, `catalog/products`, `media` y `store-settings`, y rechaza `orders-x`, `public/orders` y `pedidos`.
  - Verifica: 1) `pnpm --dir apps/admin test src/lib/session.test.ts src/lib/proxy-paths.test.ts`; 2) el cierre de la tarea.
  - Depende de: ninguna.

- [x] 10.2 [admin] Funciones de pedidos.
  - Archivos: crea `apps/admin/src/lib/orders.ts` y `apps/admin/src/lib/orders.test.ts`; modifica `apps/admin/src/lib/media.ts` (`variantUrl` recibe `Pick<MediaItem, 'id' | 'revision'>`, que sigue sirviendo a sus llamadas de hoy).
  - Hace (D13): los tipos de la respuesta de `GET /orders` y `GET /orders/:id`; `GROUPS` (`esperando` → `awaiting`, `atencion` → `attention`, `pagados` → `paid`, `todos` → `all`); `STATUS_TEXT` con los textos de estado del requisito «The order page explains each state» de `shop-checkout`; `ATTENTION_TEXT` con los nueve textos de D13, uno por valor de `ATTENTION_REASONS` (`services/api/src/orders/domain/value-objects/order-values.ts`); `lineText(order)` («Sandalia Mia, talla 37, beige» y « +1 más» si hay más líneas); `timeLeft(expiresAt, now)` («Quedan 12 min»); `webHoldText(webHold)` («Apartados sin pago desde la web: X de N pares, en Y pedidos»); `expiredWithPaymentNotice(order)` (el texto del aviso de D13 si el pedido es `EXPIRED` con `paymentClaimedAt`, si no `null`); `chatLink(order)` (`https://wa.me/<dígitos>?text=` y `encodeURIComponent` de «Hola <nombre>, te escribimos por tu pedido <código>», con el nombre de la clienta, o el de quien recibe, o sin nombre); `CHAT_HINT = 'Escríbele solo si ella te escribió primero'`; `photoUrl(photo)` (`null` o `variantUrl(photo, 'thumb')`).
  - Pruebas: AO «Reserved order row» (textos), AO «More than one line», AO «Order with an open case», AO «Web hold line», AO «Expired order with the payment noted» (texto del aviso), AO «Open the chat» (URL y texto exactos), AO «Order without a name» y AO «Name with symbols» (`Ana & Lu?` codificado como `Ana%20%26%20Lu%3F`); un texto para cada uno de los nueve motivos.
  - Verifica: 1) `pnpm --dir apps/admin test src/lib/orders.test.ts src/lib/media.test.ts`; 2) el cierre de la tarea.
  - Depende de: ninguna.

- [x] 10.3 [admin] Lista, pestañas, búsqueda, volumen y refresco.
  - Archivos: crea `apps/admin/src/pages/pedidos.astro`, `apps/admin/src/components/OrdersBoard.tsx` y `apps/admin/src/components/OrdersBoard.test.tsx`.
  - Hace (D13): la página pasa a la isla si el rol tiene `orders:write`. Pestañas en la URL (`?grupo=`), buscador `<form role="search">` en `?q=` (al buscar no manda `group` y marca «Todos»; Despacho sigue en «Pagados»), lista con filas que abren el detalle, paginación, la línea `webHoldText` arriba de la lista para Atención y Gerente, el aviso `expiredWithPaymentNotice` destacado en su fila, estados de carga, vacío y error con «Reintentar». Refresco: cada 15 s solo con `document.visibilityState === 'visible'`; al ocultarse para; al volver a verse pide una vez y retoma; conserva pestaña, búsqueda, página, desplazamiento y foco, y anuncia «N pedido(s) nuevo(s)» en una región `aria-live`. Sin `orders:write`, solo «Pagados». Usa `modern-web-guidance` y los componentes de `apps/admin/src/components/ui.tsx`.
  - Pruebas (con `fakeApi`, como `apps/admin/src/components/InventoryBoard.test.tsx`): AO «Open the screen», AO «Shareable tab», AO «Web hold line» (se ve para Atención), AO «The customer says she ordered a sandal» (manda `q` sin `group` y marca «Todos»), AO «Nothing found», AO «Expired order with the payment noted» (aviso en la fila), AO «A web order arrives» (con temporizadores falsos), AO «Hidden tab», AO «Dispatch opens Orders» (solo «Pagados», sin la línea del volumen) y AO «API error».
  - Verifica: 1) `pnpm --dir apps/admin test src/components/OrdersBoard.test.tsx`; 2) el cierre de la tarea.
  - Depende de: 10.1 y 10.2.

- [x] 10.4 [admin] Detalle, confirmar pago, cancelar y abrir chat.
  - Archivos: crea `apps/admin/src/components/OrderDetail.tsx`, `apps/admin/src/components/ConfirmDialog.tsx` (nuevo, con `<dialog>` modal como `apps/admin/src/components/MovementSheet.tsx`) y `apps/admin/src/components/OrderDetail.test.tsx`; modifica `apps/admin/src/components/OrdersBoard.tsx` (abre el detalle con `?pedido=`).
  - Hace (D13): el detalle que pide el requisito «The order detail shows what is needed to charge» de `admin-orders`, con el aviso `expiredWithPaymentNotice` destacado. «Confirmar pago» y «Cancelar pedido» solo en `RESERVING`, `RESERVED` y `EXPIRED` y solo con `orders:write`; el diálogo muestra el código y el total; el botón se desactiva mientras se envía. Confirmar: 200 pinta el pedido; 202 muestra «Confirmando…», lee `GET /orders/:id` cada 2 s mientras esté `RESERVING` o `CONFIRMING` y, si a los 30 s sigue así, para y dice «Sigue confirmando; revisa en un momento»; 409 vuelve a leer `GET /orders/:id`, muestra su estado y dice «Este pedido ya no admite esa acción». Cancelar: igual, con «Cancelado». «Abrir chat» con `chatLink`, `target="_blank"`, `rel="noreferrer"` y `CHAT_HINT` al lado, para todos los roles.
  - Pruebas (con `fakeApi`): AO «Confirm a reserved order» (202 y después `PAID`), AO «Payment confirmed at once» (200 `PAID`, sin «Confirmando…»), AO «Still confirming after 30 seconds» (con temporizadores falsos), AO «Double click», AO «Order no longer payable» (vuelve a leer el pedido), AO «Late payment with the pair free» (la API responde el pedido `RESERVED` con `PAYMENT_TO_CONFIRM` y, al confirmar otra vez, `PAID`), AO «Late payment without stock» (la API responde `EXPIRED` con `LATE_PAYMENT_NO_STOCK`), AO «Expired order with the payment noted» (aviso en el detalle), AO «Cancel a reserved order», AO «Paid order cannot be cancelled», AO «Open the chat» (el enlace y la indicación) y AO «Dispatch opens Orders» (nombre, teléfono y «Abrir chat», sin acciones).
  - Verifica: 1) `pnpm --dir apps/admin test src/components/OrderDetail.test.tsx`; 2) el cierre de la tarea.
  - Depende de: 10.3.

- [x] 10.5 [admin] Flujo de Playwright de pedidos.
  - Archivos: crea `apps/admin/e2e/pedidos.spec.ts`; modifica `apps/admin/playwright.config.ts` (agrega `pedidos\.spec\.ts` a `testMatch` de los proyectos `escritorio`, `iphone` y `movil-360`) y `apps/admin/e2e/support/session.ts`.
  - Hace: en `session.ts`, `createProduct` lee la respuesta de `POST /api/catalog/products` y devuelve también `sku` (el de su primera variante, que genera la API); `createWebOrder(sku, phone)` llama directo a la API de flujos, `http://localhost:10018/public/orders`, con `Idempotency-Key` nueva y sin `X-Forwarded-For` (cuenta en el cupo «sin IP», 200 por ventana), porque el proxy del panel no reenvía `public/orders`. El stock se ingresa como en `apps/admin/e2e/flujos.spec.ts`. Cada pedido web usa un teléfono de `uniquePhone()`, una ayuda nueva de `session.ts` que devuelve `+5917` y siete dígitos al azar: los tres proyectos corren el mismo archivo, uno tras otro, contra la misma base, y un teléfono repetido llegaría al tope de 2 pares. La API y la base de flujos (`clic_moda_flows`) las levanta Playwright con `apps/admin/e2e/support/start-api.mjs`; antes hace falta `pnpm docker:up`.
  - Pruebas: un pedido web creado por la API aparece en «Esperando pago» y la línea del volumen dice 1 par; Atención lo busca por «sandalia», lo abre, confirma el pago y ve «Pagado» (con la cola encendida la API puede responder 200 o 202: la prueba solo exige «Pagado»); Despacho ve solo «Pagados», con «Abrir chat» y sin acciones (WA «Dispatch only reads paid orders», AO «Dispatch opens Orders»); Atención ve «Confirmar pago» y «Cancelar pedido» (WA «Attention operates orders»); WA «Orders proxy without session» (`/api/orders` sin sesión da 401); a 360 px no hay desplazamiento horizontal (AO «Phone width»); `apps/admin/e2e/permisos.spec.ts` sigue pasando (WA «Role limits»); abrir `/pedidos` sin sesión lleva a iniciar sesión y, tras hacerlo, vuelve a `/pedidos` (WA «Not signed in»).
  - Verifica: 1) `pnpm test:flows`; 2) el cierre de la tarea.
  - Depende de: 7.2 y 10.4.

- [x] 10.6 [admin] Revisión de UX del panel.
  - Archivos: corrige solo los archivos del panel creados o modificados por las tareas 10.1 a 10.4 que esta tarea encuentre en falta; el informe queda en `.ux/reports/`.
  - Hace: corre la skill `ux-check` sobre esos archivos y corrige los bloqueantes (Fitts y Hick). La medida a 360 px la hace la prueba de Playwright de 10.5.
  - Verifica: 1) el informe en `.ux/reports/` sin bloqueantes; 2) `pnpm --dir apps/admin lint` y `pnpm --dir apps/admin test`; 3) si corrigió algo, `pnpm test:flows`; 4) el cierre de la tarea.
  - Depende de: 10.5.

## 11. Documentación y cierre

- [x] 11.1 [documentación] `ARCHITECTURE.md` §18.
  - Archivos: modifica `services/api/ARCHITECTURE.md`.
  - Hace: §18 suma el punto «El pedido de la tienda y la lista del personal», con una oración por pieza: origen `WEB` y el tope por teléfono para todo origen salvo `STAFF`; tope global de la web en `CreateGuard`; `PlaceWebOrderUseCase`, que resuelve SKU y delega; vista pública por lista blanca; `OrderCode` desde `number`; throttlers `web-order`, `web-order-no-ip` y `web-order-read`; lista y búsqueda con `OrderDeskReader`; descripciones con `LineDescriptionsPort`. La tabla de puertos suma `LineDescriptionsPort` y `OrderDeskReader` con su implementación y su fake, y las ampliaciones de `CatalogPricingPort` y `OrdersRepository`.
  - Verifica: 1) cada nombre citado existe en el código (`grep -rn "<nombre>" services/api/src` de cada clase, función y throttler); 2) el cierre de la tarea.
  - Depende de: 7.2.

- [x] 11.2 [documentación] `docs/database.dbml`.
  - Archivos: modifica `docs/database.dbml`.
  - Hace (D14), con estos textos:
    - nota de `orders.source`: `'AGENT (agente), STAFF (personal) o WEB (tienda); CHECK CK_orders_source'`;
    - nota de `orders.number`: `'creciente y único; de él sale el código legible (A-0001 … A-9999, B-0001, …) sin guardarlo aparte; puede tener huecos'`;
    - `products` suma `slug text [not null, unique, note: 'parte de la URL /p/<slug> de la tienda']`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/docs/dbml.e2e-spec.ts`; 2) el cierre de la tarea.
  - Depende de: 1.3.

- [x] 11.3 [documentación] `.env.example` de la API.
  - Archivos: modifica `services/api/.env.example`.
  - Hace (D14): `WEB_ORDER_LIMIT=20`, `WEB_ORDER_WINDOW_SECONDS=600` y `WEB_HOLD_PAIRS_LIMIT=200`, cada una con su comentario de una línea, y un comentario en `TRUST_PROXY` que pide, en producción, solo la dirección o la subred del contenedor de la tienda.
  - Verifica: 1) `grep -c "^WEB_ORDER_LIMIT=20$\|^WEB_ORDER_WINDOW_SECONDS=600$\|^WEB_HOLD_PAIRS_LIMIT=200$" services/api/.env.example` da 3; 2) el cierre de la tarea.
  - Depende de: 2.1.

- [x] 11.4 [documentación] Avance en la hoja de ruta.
  - Archivos: modifica `openspec/ROADMAP.md`.
  - Hace: marca `web-order-flow` como aplicado en la tabla de avance de la hoja de ruta, con la fecha del día en formato `AAAA-MM-DD`. No cambia nada más.
  - Verifica: 1) `openspec validate --all --strict` sin errores; 2) el cierre de la tarea.
  - Depende de: 10.6.

- [x] 11.5 Verificación completa.
  - Hace: corre `pnpm check:full` desde la raíz con la base levantada, y después `SITE_URL=https://tienda.example.bo pnpm --dir apps/shop build` y `pnpm --dir apps/shop check:proxy`.
  - Verifica: 1) `pnpm check:full` termina sin errores; 2) `pnpm --dir apps/shop check:proxy` termina sin errores; 3) `git status --short` no muestra nada.
  - Depende de: 11.1 a 11.4.

## Workflow follow-up

- Revisar el change con una ronda EGM y dejar en cero los Blocker, Major y Nit antes del apply.
- Archivar el change cuando la tarea 11.5 pase.

## Cómo se cerró

El trabajo se hizo en carriles paralelos y se commiteó por partes, no por tarea. Por eso las líneas del «cierre de la tarea» que hablan de un commit por tarea no se cumplieron al pie de la letra; no se cambiaron. Las casillas se marcaron el 2026-12-15 contra los archivos y pruebas que existen y contra la prueba final de ese día.

- Resultados de esa prueba que tocan a este change: Pruebas de venta: concurrencia y recorrido completo en la API dentro de los 1.558 e2e; panel en navegador (escritorio, iphone y movil-360): 166 pasan y 2 se saltan a propósito (el inicio de sesión se hace una vez por corrida); `check:proxy` de la tienda: 7 puntos ok. Lighthouse de la tienda de `9073661` (línea base): rendimiento 100 en `/catalogo`, `/p/stiletto-luna` y `/`, accesibilidad 98, 100 y 100, SEO 100, LCP 1,45, 1,6 y 1,45 s, CLS 0 (JSON en `apps/shop/lighthouse/`). No se comprobó con teléfonos reales ni en un servidor Linux.
- En general: verify:projects, secrets:scan, lint:all y build:all sin errores; pruebas unitarias de la tienda, el panel y la API: 603, 514 y 2.626, sin fallos; e2e de la API contra Postgres: 1.558 de 1.558 (1 se salta: el contrato contra DeepSeek, sin clave); `openspec validate --all --strict`: 34 de 34.
- No se comprobó: lectores de pantalla reales, teléfonos reales, WhatsApp real, Google real, DeepSeek real ni un servidor Linux.
- Corrida final del 2026-12-15: `pnpm check:full` terminó con salida 0 (unitarias 603 de la tienda, 514 del panel y 2.626 de la API; e2e de la API 1.558 pasan y 1 se salta por falta de clave de DeepSeek; navegador 166 del panel, con 2 saltos a propósito, y 57 de la tienda). La comprobación de `git status --short` limpio se cumple al commitear el árbol, que va enseguida.
