# Tasks

## Cómo se ejecutan estas tareas

- **Dónde.** Las rutas se escriben completas desde la raíz del repositorio. Las decisiones citadas (D1 a D9, «Anexo A», «Anexo B») son secciones de `openspec/changes/order-delivery/design.md`. Los escenarios se citan con el prefijo de su spec, en `openspec/changes/order-delivery/specs/`: DL (`order-delivery`), OL (`order-lifecycle`), OD (`order-desk`), WC (`web-checkout`), COH (`customer-order-history`), SK (`shop-checkout`), SAP (`shop-account-pages`) y AO (`admin-orders`). Un escenario citado se prueba tal como lo dice su spec.
- **Antes de empezar.** `web-order-flow` y `customer-accounts` están archivados o aplicados. `paid-order-hold` está aplicado: su migración `1795200000001` va antes de la de este change y su prop `message` de `ConfirmDialog` la usa la tarea 6.3. Este change no depende de nada más de `paid-order-hold`.
- **Capas.** Cada tarea de `services/api` lleva su capa: `[domain]`, `[application]`, `[infrastructure]` o `[shared]`; las que solo tocan `testing/` o `test/` llevan `[testing]`; las que tocan documentos, `[docs]`. Una tarea lleva varias capas cuando un tipo cambia en el dominio y en sus implementaciones y tienen que entrar en el mismo commit para que compile. Las de la tienda llevan `[shop]` y las del panel `[admin]`. `domain` no importa frameworks y `application` solo `@nestjs/common` (lo revisa el lint).
- **Qué corre el hook.** `.husky/pre-commit` corre `pnpm verify:projects`, el escaneo de secretos, `pnpm lint:all` (en el panel incluye `astro check`, que revisa los tipos de las pruebas), `pnpm test:all` (solo pruebas unitarias) y `pnpm build:all`. No corre las e2e de la API ni Playwright: la tarea que las nombra en «Verifica» las corre a mano, con la base levantada (`pnpm docker:up`).
- **Cierre de la tarea.** En este orden, desde la raíz: 1) `pnpm --dir <proyecto> format` en cada proyecto que la tarea tocó; 2) si la tarea tocó `services/api`, `pnpm --dir services/api exec tsc --noEmit -p tsconfig.json` sin errores (compila también las pruebas); 3) un commit en español con el formato del repo (`feat(orders): …`, `feat(shop): …`, `feat(admin): …`, `test(orders): …`, `docs: …`) que incluye la casilla marcada `[x]`, sin `Co-Authored-By`, sin enlaces de sesión y nunca con `--no-verify`. En «Verifica», «el cierre de la tarea» nombra estos pasos.
- **Comandos.** Corren en `sh` (Git Bash en Windows), desde la raíz. Una e2e de la API: `pnpm --dir services/api test:e2e <archivo>`, sin `--`. Una prueba unitaria: `pnpm --dir <proyecto> test <archivo>`. Las e2e de la API van en serie, nunca dos a la vez (una sola base `clic_moda_test`).
- **Pedidos pagados en las e2e.** `useTestDatabase` apaga la cola y el despachador: un pedido llega a `PAID` creándolo, confirmando el pago y corriendo `drainAll` (`services/api/test/support/work.ts`), o sembrándolo con SQL (`seedDeskOrder` o `seedAccountOrder` de `services/api/test/orders/orders-sql.ts`) cuando la prueba no mira la venta.
- **Funciones de 25 líneas.** El lint permite como máximo 25 líneas por función, también en pruebas; no cuentan las líneas en blanco ni los comentarios. Un `describe` largo se parte en funciones `xxxCases(make)`.
- **Lo que rompe cada tarea.** Cada tarea lista todas las pruebas y los tipos que su cambio rompe, encontrados con `rg` sobre `services/api/src`, `services/api/test`, `apps/shop/src` y `apps/admin/src`, y los arregla en el mismo commit. Si aparece otro que no está en la lista, es un choque con el texto de la tarea (ver abajo).
- **UI.** Antes de escribir HTML, CSS o JavaScript de cliente, la tarea usa la skill `modern-web-guidance`; sigue `.ux/config.yaml` y `.ux/standard/` y usa solo los tokens de `.ux/standard/tokens.json`. Cada control táctil mide al menos 44 px y queda a 8 px del siguiente; hay una sola acción principal por vista. Los textos usan el vocabulario de D8.
- **Archivos con cambios de otro carril.** Si un archivo que la tarea modifica tiene cambios sin guardar que no son de esta tarea (por ejemplo `apps/admin/e2e/support/session.ts`, `apps/admin/playwright.config.ts`, `apps/admin/src/components/OrdersBoard.tsx` o su prueba), la tarea lo lee entero antes de editar, no descarta esos cambios y lo informa.
- **Si el texto de una tarea choca con el código o con `design.md`**, la tarea se detiene sin dejar cambios sin guardar (descarta los suyos con `git restore` y `git clean` sobre sus archivos) y lo informa; no se decide por cuenta propia.

### Carriles y orden

- **Carril API** (`services/api`): grupos 1 a 4, en serie.
- **Carril tienda** (`apps/shop`): grupo 5. Sus pruebas usan `apps/shop/src/test/api-stub.ts`, así que no espera a la API: puede ir en paralelo con los grupos 1 a 4.
- **Carril panel** (`apps/admin`): grupo 6. 6.1 a 6.4 usan pruebas con datos falsos y pueden ir en paralelo con la API y la tienda; 6.5 (Playwright contra la API real) espera al grupo 3.
- Los carriles en paralelo van en otro árbol (`git worktree add`, con `pnpm install:all`). El grupo 7 va al final, con los tres integrados.

## 1. Datos y dominio

- [x] 1.1 [shared] [testing] [docs] Migración `1795200000002-AddOrderDelivery`.
  - Archivos: crea `services/api/src/shared/infrastructure/database/migrations/1795200000002-AddOrderDelivery.ts` (clase `AddOrderDelivery1795200000002`, primera línea `import type { MigrationInterface, QueryRunner } from 'typeorm'`) y `services/api/test/orders/delivery-migration.e2e-spec.ts`; modifica `docs/database.dbml` (las seis columnas y los cinco CHECK, cada uno con su nota).
  - Hace (D1, D9): el `up` y el `down` del design.
  - Pruebas: con `newDataSource()` de `services/api/test/inventory/legacy-migrations.ts`: un pedido sembrado con `seedDeskOrder` de `services/api/test/orders/orders-sql.ts` queda `PENDING`; DL «The database keeps the rule» (cada `UPDATE` falla con su CHECK: `CK_orders_delivery_paid`, `CK_orders_delivery_prepared`, `CK_orders_delivery_delivered`, `CK_orders_delivery_ready_address` y `CK_orders_delivery_address`); `undoUntil(db, 'AddOrderDelivery1795200000002')` deja `orders` sin las columnas nuevas; `afterAll` llama a `restoreMigrations(db)`.
  - Verifica: 1) en serie, `pnpm --dir services/api test:e2e test/orders/delivery-migration.e2e-spec.ts`, `test/orders/order-migrations.e2e-spec.ts` y `test/docs/dbml.e2e-spec.ts`; 2) el cierre de la tarea.
  - Depende de: ninguna.

- [x] 1.2 [domain] [application] Texto limpio, dirección y pasos.
  - Archivos: crea `services/api/src/orders/domain/value-objects/clean-text.ts`, `services/api/src/orders/domain/value-objects/delivery-address.vo.ts` y `services/api/src/orders/domain/value-objects/delivery-address.vo.spec.ts`; modifica `services/api/src/orders/domain/value-objects/order-values.ts` (`DELIVERY_STATUSES`, `DeliveryStatus`) y `services/api/src/orders/application/use-cases/place-web-order.use-case.ts` (`cleanName` usa `cleanText`; `CONTROL` y `DIRECTION` se mudan a `clean-text.ts`).
  - Hace (D2).
  - Pruebas: `DeliveryAddress.parse("  Calle Sucre 123,   Equipetrol ")` da «Calle Sucre 123, Equipetrol»; «abc», 301 caracteres, `null` y un texto de solo caracteres de control dan nulo; 300 caracteres y 5 caracteres pasan; un salto de línea se vuelve espacio. Sigue pasando, sin cambios, `place-web-order.use-case.spec.ts`.
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/value-objects src/orders/application/use-cases/place-web-order.use-case.spec.ts`; 2) el cierre de la tarea.
  - Depende de: ninguna.

- [x] 1.3 [domain] [infrastructure] [testing] El pedido guarda su entrega.
  - Archivos: modifica `services/api/src/orders/domain/entities/order.entity.ts` (`OrderProps` suma `deliveryStatus`, `preparedAt`, `preparedBy`, `deliveredAt`, `deliveredBy`, `deliveryAddress`; `newProps` los inicia en `PENDING` y nulos; getters), `services/api/src/orders/infrastructure/persistence/order.rows.ts` (`ORDER_COLUMNS`, `OrderRow`, la conversión a props), `services/api/src/orders/infrastructure/persistence/typeorm-orders.repository.ts` (`UPDATE_ORDER` y `updateParams` suman `delivery_mode` y las seis columnas; `INSERT_ORDER` y `orderParams` no cambian: un pedido nuevo usa los valores por defecto de la base), `services/api/src/orders/testing/order-builders.ts` (`baseProps` con `PENDING` y nulos) y `services/api/src/orders/testing/orders-repository.contract.ts`.
  - Hace (D1): el pedido lee y guarda los seis campos y la modalidad.
  - Pruebas: en el contrato, un pedido nuevo se lee con `PENDING` y nulos (DL «New order»), y un pedido `PAID` creado con `create` también. Los casos que guardan un paso o cambian la modalidad necesitan los métodos de 1.4 (`modify` recibe la entidad y sus props son privados), así que van en 1.4. El contrato corre contra el fake en `services/api/src/orders/testing/in-memory-orders.spec.ts` y contra Postgres en `services/api/test/orders/typeorm-orders.e2e-spec.ts`.
  - Verifica: 1) `pnpm --dir services/api test src/orders`; 2) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts`; 3) el cierre de la tarea.
  - Depende de: 1.1 y 1.2.

- [x] 1.4 [domain] [testing] Los pasos de entrega.
  - Archivos: crea `services/api/src/orders/domain/entities/order-delivery.ts` y `services/api/src/orders/domain/entities/order-delivery.spec.ts`; modifica `services/api/src/orders/domain/entities/order.entity.ts` (`markPrepared`, `markDelivered`, `setDelivery`), `services/api/src/orders/domain/errors/order.errors.ts` (`DeliveryAddressMissingError`) y `services/api/src/orders/testing/orders-repository.contract.ts` (los dos casos de guardado).
  - Hace (D2).
  - Pruebas: con pedidos de `order-builders.ts` y un reloj fijo, cada caso de D2: `PAID`/`PENDING` de recojo → `PREPARED` con hora y persona; a domicilio sin dirección → `ADDRESS_MISSING` sin cambios; `PREPARED` → `SAME`, `preparedBy` intacto; `DELIVERED` → `SAME` sin tocar ninguna hora ni persona (base de DL «Prepared after delivered»); `CONFIRMING` → `CONFLICT`; `markDelivered` desde `PENDING` → `CONFLICT`, desde `PREPARED` → `DELIVERED`, desde `DELIVERED` → `SAME`; `setDelivery` con `PICKUP` y una dirección deja la dirección nula; `setDelivery` sobre un `RESERVED` funciona; con el pedido `DELIVERED`, `CANCELLED` o `REJECTED` → `CONFLICT`; ningún paso publica eventos (`pullEvents()` vacío) y `SAME` no cambia `updatedAt`. En el contrato del repositorio: 1) un pedido `PAID` a domicilio con dirección, marcado «preparado» con `markPrepared` dentro de `modify`, se lee igual con `findById` (paso, `preparedAt`, `preparedBy` y dirección); 2) `modify` con `setDelivery('DELIVERY', dirección)` sobre un pedido de recojo se lee con `DELIVERY` y esa dirección (prueba que `UPDATE_ORDER` escribe `delivery_mode`).
  - Verifica: 1) `pnpm --dir services/api test src/orders`; 2) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts`; 3) el cierre de la tarea.
  - Depende de: 1.3.

## 2. Casos de uso y rutas

- [x] 2.1 [application] [infrastructure] [testing] La respuesta del personal lleva la entrega.
  - Archivos: modifica `services/api/src/orders/application/dtos/order.dtos.ts` (`OrderResult`, `toOrderResult`, `OrderContact`), `services/api/src/orders/application/use-cases/get-order-contact.use-case.ts`, `services/api/src/orders/application/use-cases/get-order-contact.use-case.spec.ts` (el `toEqual` de la línea 24 suma `deliveryAddress`), `services/api/src/orders/infrastructure/http/orders.dto.ts` (`toOrderResponse` copia los cinco campos), `services/api/src/orders/application/use-cases/order-results-whitelist.spec.ts` (`deliveryAddress` entra en `PERSONAL_KEYS`), `services/api/src/orders/application/support/public-order.spec.ts` (el `OrderResult` literal de `orderOf`, líneas 28-29, suma los cinco campos en `PENDING` y nulos; las listas de claves no cambian todavía), `services/api/test/orders/orders-read-api.e2e-spec.ts` (`contactOf`, línea 47, suma `deliveryAddress: null`; `TOP_LEVEL`, línea 99, suma `deliveryStatus`, `preparedAt`, `preparedBy`, `deliveredAt` y `deliveredBy`; `shapeOfReserved` afirma `PENDING` y nulos; `dispatchReadsPaid` afirma `deliveryStatus` `PENDING` y `contact.deliveryAddress`) y `services/api/test/orders/orders-create-validation-api.e2e-spec.ts` (el `contact` esperado de la línea 200 suma `deliveryAddress: null`).
  - Hace (D3).
  - Pruebas: `toOrderResult` trae los cinco campos de entrega; el contacto trae `deliveryAddress`; ningún `OrderResult` trae `deliveryAddress` (la dirección va solo en el contacto); por HTTP, la forma exacta de `GET /orders/:id` con las claves nuevas y OL «Dispatch reads a paid order».
  - Verifica: 1) `pnpm --dir services/api test src/orders/application`; 2) en serie, `pnpm --dir services/api test:e2e test/orders/orders-read-api.e2e-spec.ts` y `test/orders/orders-create-validation-api.e2e-spec.ts`; 3) el cierre de la tarea.
  - Depende de: 1.4.

- [x] 2.2 [application] `AdvanceDeliveryUseCase`.
  - Archivos: crea `services/api/src/orders/application/use-cases/advance-delivery.use-case.ts` y `services/api/src/orders/application/use-cases/advance-delivery.use-case.spec.ts`.
  - Hace (D3): el paso en un `modify` y, después, `listByHolder` y `toOrderResult(order, snapshots)`.
  - Pruebas (con `InMemoryOrdersRepository`, `FakeOrderReservations` de `services/api/src/orders/testing/fake-order-reservations.ts` y `FakeClock`): DL «Pickup order prepared», DL «Prepared twice», DL «Prepared after delivered», DL «Home delivery without address», DL «Unpaid order», DL «Delivered», DL «Skipping a step»; con `onlyPaid` y un pedido `RESERVED`, `OrderNotFoundError` sin cambios (parte de DL «Dispatch on an unpaid order»); un id `abc`, `OrderNotFoundError` sin llamar al repositorio; las líneas de la respuesta traen el `reservationStatus` de sus reservas.
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/advance-delivery.use-case.spec.ts`; 2) el cierre de la tarea.
  - Depende de: 2.1.

- [x] 2.3 [application] `SetDeliveryUseCase`.
  - Archivos: crea `services/api/src/orders/application/use-cases/set-delivery.use-case.ts` y `services/api/src/orders/application/use-cases/set-delivery.use-case.spec.ts`.
  - Hace (D3): valida, guarda en un `modify` y responde como `AdvanceDeliveryUseCase`.
  - Pruebas (las mismas piezas que 2.2): DL «Address of a home delivery», DL «Delivery set before payment» (las líneas traen `reservationStatus` `ACTIVE` y su `expiresAt`), DL «Switch to pickup», DL «Pickup ignores the address», DL «Address too short or missing», DL «Delivered order», DL «Unknown mode»; con `onlyPaid` y un pedido `RESERVED`, `OrderNotFoundError` sin cambios.
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/set-delivery.use-case.spec.ts`; 2) el cierre de la tarea.
  - Depende de: 2.1.

- [x] 2.4 [infrastructure] [testing] [docs] Las tres rutas.
  - Archivos: modifica `services/api/src/orders/infrastructure/http/orders.controller.ts`, `services/api/src/orders/infrastructure/http/orders.dto.ts` (`setDeliverySchema`), `services/api/src/orders/orders.module.ts`, `services/api/test/orders/orders-payment-api.e2e-spec.ts` (el caso de roles por ruta) y `services/api/ARCHITECTURE.md` (en el contexto `orders`: el paso de entrega como dato aparte del estado, las tres rutas y que la dirección de entrega va solo en el contacto); crea `services/api/test/orders/orders-delivery-api.e2e-spec.ts`.
  - Hace (D4): cada ruta lleva sus decoradores escritos, como `cancel`, y responde con `this.respond(order)`, que ya existe.
  - Pruebas: en `orders-payment-api.e2e-spec.ts`, OL «Roles per route» con las tres rutas nuevas, OL «Unknown order id» y OL «Order id that is not a uuid» con las seis peticiones; en `orders-delivery-api.e2e-spec.ts`, DL «Prepared then delivered» con Despacho (con un reloj inyectado), DL «Delivered twice at the same time» con dos `POST` en `Promise.all`, DL «Home delivery without address», DL «Address of a home delivery», DL «Dispatch on an unpaid order» y DL «Unknown mode» por HTTP, y DL «Staff reads a delivered order».
  - Verifica: 1) en serie, `pnpm --dir services/api test:e2e test/orders/orders-delivery-api.e2e-spec.ts`, `test/orders/orders-payment-api.e2e-spec.ts`, `test/orders/orders-read-api.e2e-spec.ts` (sigue pasando sin cambios) y `test/accounts/route-separation.e2e-spec.ts`; 2) el cierre de la tarea.
  - Depende de: 2.2 y 2.3.

## 3. Lista por paso y vista pública

- [x] 3.1 [domain] [application] [infrastructure] [testing] El lector de la lista filtra por paso.
  - Archivos: modifica `services/api/src/orders/domain/order-desk.reader.port.ts` (`DeskFilter.delivery`; `DeskRow` suma `paidAt`, `deliveryStatus` y `deliveryAddress`), `services/api/src/orders/infrastructure/persistence/sql-order-desk.reader.ts` (el mapa de condiciones por paso; `PAGE_IDS(where, orderBy, limit, offset)`; `ROWS`, `DeskDbRow` y `toRow` con `paid_at`, `delivery_status` y `delivery_address`), `services/api/src/orders/testing/in-memory-order-desk.reader.ts` (`rowOf` y el filtro), `services/api/src/orders/testing/order-desk.reader.contract.ts` (`listAll`, línea 69, suma `delivery: null`; los casos nuevos), `services/api/src/orders/application/use-cases/list-orders.use-case.ts` (solo pasa `delivery: null` en el filtro) y `services/api/src/orders/application/use-cases/list-orders.use-case.spec.ts` (el filtro esperado de la línea 41 suma `delivery: null`).
  - Hace (D5, la parte del lector).
  - Pruebas: en el contrato (fake en `services/api/src/orders/testing/order-desk.reader.spec.ts`, Postgres en `services/api/test/orders/sql-order-desk.reader.e2e-spec.ts`, sembrando con `paid_at` y `delivered_at` fijos): OD «Orders to prepare, oldest first», OD «Delivered, newest first», OD «Group is ignored», OD «Step and search together» (la búsqueda sigue en `$3`); la fila de un `PAID` a domicilio trae `paidAt`, `deliveryStatus` y `deliveryAddress`; sin `delivery`, el orden sigue siendo el de hoy.
  - Verifica: 1) `pnpm --dir services/api test src/orders`; 2) `pnpm --dir services/api test:e2e test/orders/sql-order-desk.reader.e2e-spec.ts`; 3) el cierre de la tarea.
  - Depende de: 2.4.

- [x] 3.2 [application] [infrastructure] [testing] `GET /orders?delivery=`.
  - Archivos: modifica `services/api/src/orders/application/dtos/desk.dtos.ts` (`ListOrdersQuery.delivery`; `ListedOrder` suma `paidAt`, `deliveryStatus` y `contact.deliveryAddress`), `services/api/src/orders/application/use-cases/list-orders.use-case.ts` (`validate` traduce `delivery`; `toListed` suma los tres campos), `services/api/src/orders/application/use-cases/list-orders.use-case.spec.ts` (`query`, línea 34, suma `delivery: null`; el `contact` esperado de la línea 129 suma `deliveryAddress: null`), `services/api/src/orders/infrastructure/http/orders.dto.ts` (`listOrdersQuerySchema`), `services/api/src/orders/infrastructure/http/orders.controller.ts` (pasa `delivery`) y `services/api/test/orders/orders-list-api.e2e-spec.ts`.
  - Hace (D5, la parte del caso de uso y la ruta).
  - Pruebas: en el caso de uso, OD «Unknown step», `pending`/`prepared`/`delivered` llegan al lector como `PENDING`/`PREPARED`/`DELIVERED`, OD «Row of a reserved web order» y OD «Row of a paid home delivery»; en la e2e de la lista, OD «Orders to prepare, oldest first», OD «Unknown step» y OD «Row of a paid home delivery» por HTTP con Despacho.
  - Verifica: 1) `pnpm --dir services/api test src/orders`; 2) `pnpm --dir services/api test:e2e test/orders/orders-list-api.e2e-spec.ts`; 3) el cierre de la tarea.
  - Depende de: 3.1.

- [x] 3.3 [domain] [application] [infrastructure] [testing] La vista pública y «Mis pedidos» llevan el paso.
  - Archivos: modifica `services/api/src/orders/domain/account-orders.reader.port.ts`, `services/api/src/orders/application/dtos/public-order.dtos.ts`, `services/api/src/orders/application/support/public-order.ts`, `services/api/src/orders/application/support/public-order.spec.ts` (`deliveryStatus` en `ALLOWED_ORDER`; `deliveryAddress`, `preparedAt`, `preparedBy`, `deliveredAt` y `deliveredBy` en `FORBIDDEN_MORE`; el `AccountOrderRow` literal de la línea 119 suma `deliveryStatus`), `services/api/src/orders/application/use-cases/account-orders.use-cases.spec.ts` (`deliveryStatus` en las claves públicas que comprueba la línea 56; `deliveryAddress` en `FORBIDDEN`), `services/api/src/orders/infrastructure/persistence/sql-account-orders.reader.ts`, `services/api/src/orders/testing/in-memory-account-orders.reader.ts` (el literal de la línea 41), `services/api/src/orders/testing/account-orders.reader.contract.ts`, `services/api/test/orders/public-orders-api.e2e-spec.ts` (`deliveryStatus` en `ALLOWED`) y `services/api/test/orders/customer-orders.e2e-spec.ts`.
  - Hace (D6).
  - Pruebas: WC «Allowed keys only» con un pedido a domicilio con dirección, WC «Delivery step in the public view», COH «Two orders» y DL «The address never leaves staff routes» (las dos respuestas y las filas de `domain_events` del pedido, recorridas como texto); el contrato del lector de cuentas trae `deliveryStatus` (fake en `services/api/src/orders/testing/account-orders.reader.spec.ts`, Postgres en `services/api/test/orders/sql-account-orders.reader.e2e-spec.ts`).
  - Verifica: 1) `pnpm --dir services/api test src/orders`; 2) en serie, `pnpm --dir services/api test:e2e test/orders/sql-account-orders.reader.e2e-spec.ts`, `test/orders/public-orders-api.e2e-spec.ts` y `test/orders/customer-orders.e2e-spec.ts`; 3) el cierre de la tarea.
  - Depende de: 2.4.

## 4. Puerta de la API

- [x] 4.1 [testing] Flujo completo de entrega.
  - Archivos: crea `services/api/test/gate/order-delivery.e2e-spec.ts`.
  - Hace: un pedido `WEB` a domicilio de 1 par; Atención confirma el pago y corre `drainAll`; Despacho lo ve en `GET /orders?delivery=pending`, intenta «preparado» (409 `DELIVERY_ADDRESS_MISSING`), guarda la dirección de entrega con `PUT /orders/:id/delivery`, marca «preparado» (aparece en `delivery=prepared`) y «entregado» (aparece en `delivery=delivered`); `GET /public/orders/:id` trae `deliveryStatus` `DELIVERED` y no la dirección.
  - Pruebas: las de «Hace».
  - Verifica: 1) `pnpm --dir services/api test:e2e test/gate/order-delivery.e2e-spec.ts`; 2) el cierre de la tarea.
  - Depende de: 3.2 y 3.3.

## 5. La tienda nombra el paso

- [x] 5.1 [shop] [docs] Textos del paso de entrega.
  - Archivos: modifica `apps/shop/src/lib/orders.ts` (`PublicOrder.deliveryStatus?`), `apps/shop/src/lib/order-status.ts`, `apps/shop/src/lib/order-status.test.ts`, `apps/shop/src/components/OrderStatusBlock.astro`, `apps/shop/src/pages/pedido/[id].astro`, `apps/shop/src/pages/order-page.test.ts`, `apps/shop/src/pages/cuenta/pedidos.astro`, `apps/shop/src/pages/account-lists.test.ts`, `.ux/standard/users.md` (la fila «Recojo»: «Retirar el pedido en el showroom, que es el almacén») y `.ux/standard/CHANGELOG.md` (la versión siguiente a la última del archivo, con ese cambio y su motivo).
  - Hace (D7, y el glosario de D8). Como `deliveryStatus` es opcional, los `PublicOrder` literales de las pruebas de la tienda no cambian.
  - Pruebas: `orderStatusText` para cada combinación de `PAID` con los tres pasos y las dos modalidades, para cada otro estado (igual que `ORDER_STATUS_TEXT`) y con `deliveryStatus` ausente (igual que `PENDING`); en la página, SK «Paid order», SK «Ready for pickup», SK «Ready to send», SK «Delivered» y SK «Paid order without the step»; en «Mis pedidos», SAP «Delivered order in the list» y SAP «Order in the list».
  - Verifica: 1) `pnpm --dir apps/shop test src/lib/order-status.test.ts src/lib/orders.test.ts src/pages/order-page.test.ts src/pages/account-lists.test.ts`; 2) `pnpm --dir apps/shop lint`; 3) la skill `ux-check` sobre los archivos de la tienda que la tarea tocó; 4) el cierre de la tarea.
  - Depende de: ninguna (carril tienda).

- [x] 5.2 [shop] La política de privacidad nombra la dirección.
  - Archivos: modifica `apps/shop/src/pages/privacidad.astro` y `apps/shop/src/pages/privacy.test.ts`.
  - Hace (D7): suma «la dirección de entrega de un pedido a domicilio» a lo que se guarda y que la ve solo el equipo para entregar.
  - Pruebas: SAP «Privacy page content».
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/privacy.test.ts`; 2) el cierre de la tarea.
  - Depende de: 5.1.

## 6. «Pagados» es la pantalla de Despacho

- [x] 6.1 [admin] Datos y textos de la entrega.
  - Archivos: modifica `apps/admin/src/lib/orders.ts`, `apps/admin/src/lib/orders.test.ts` (el `order()` de la línea 34 suma `paidAt`, `deliveryStatus`, `preparedAt`, `deliveredAt` y `contact.deliveryAddress`; el `contact` esperado de la línea 168 suma `deliveryAddress: null`) y `apps/admin/src/components/OrdersBoard.test.tsx` (solo el `order()` de las líneas 26-38, con los mismos campos, para que `astro check` pase).
  - Hace (D8): los tipos, `normalizeOrder` con sus valores por defecto, `DELIVERY_FILTERS`, `deliveryStepText`, `nextDeliveryAction` y `receiverName`.
  - Pruebas: `deliveryStepText` con un pedido pagado hace 2 h («Pagado hace 2 h»), uno `PREPARED` («Preparado») y uno `DELIVERED` el 15/12 a las 19:00 UTC («Entregado el 15/12, 15:00»); `nextDeliveryAction` da `address` a domicilio sin dirección, `prepare`, `deliver` y nulo; `receiverName` da `recipientName`, si no `contact.name`, si no «la clienta»; `normalizeOrder` llena `deliveryStatus` con `PENDING` y los demás con nulo si faltan.
  - Verifica: 1) `pnpm --dir apps/admin test src/lib/orders.test.ts src/components/OrdersBoard.test.tsx`; 2) `pnpm --dir apps/admin lint`; 3) el cierre de la tarea.
  - Depende de: ninguna (carril panel).

- [x] 6.2 [admin] Filtros y filas de «Pagados».
  - Archivos: modifica `apps/admin/src/components/OrdersBoard.tsx` y `apps/admin/src/components/OrdersBoard.test.tsx`.
  - Hace (D8): `parseView`, `viewSearch` y `listQuery` con `entrega` (sin `delivery` cuando hay texto de búsqueda); el componente `DeliveryFilters`; la fila con la modalidad, la dirección de entrega y el paso; el texto vacío de cada filtro («No hay pedidos por preparar», «No hay pedidos preparados», «Todavía no hay entregas»).
  - Pruebas (con `fetch` falso). Las pruebas de hoy que miran la consulta de «Pagados» (líneas 66 y 151) siguen pasando: solo afirman `group=paid`, y la de la línea 151 suma que pide `delivery=pending`. Nuevas: AO «Dispatch lands on orders to prepare» (pide `group=paid&delivery=pending`), AO «Filter kept on reload», AO «Nothing to prepare», AO «Dispatch searches a delivered order» (la URL pedida tiene `q` y no `delivery`; ningún filtro con `aria-current`), AO «Home delivery without address» y AO «Delivered row»; los filtros son enlaces con `aria-current="page"` en el activo.
  - Verifica: 1) `pnpm --dir apps/admin test src/components/OrdersBoard.test.tsx`; 2) el cierre de la tarea.
  - Depende de: 6.1.

- [x] 6.3 [admin] El bloque «Entrega».
  - Archivos: crea `apps/admin/src/components/DeliveryBlock.tsx` y `apps/admin/src/components/DeliveryBlock.test.tsx`; modifica `apps/admin/src/components/ui.tsx` (`TextAreaField`).
  - Hace (D8, «Piezas» y «Cómo se hace»): el bloque con sus acciones, el formulario y el diálogo (`ConfirmDialog` con `message`, de `paid-order-hold`).
  - Pruebas (el bloque solo, con `fetch` falso): AO «Prepare from the phone» (el anuncio y el foco; el ancho de 360 px lo prueba 6.5), AO «Deliver with confirmation», AO «Receiver named in the dialog», AO «Dialog closed without marking», AO «Missing address», AO «Double tap», AO «Add the address», AO «Address rejected», AO «Network error while marking» y AO «Edit after someone delivered» (un 409 y la nueva lectura de `GET /orders/:id`); los radios van en un `fieldset` con `legend`; `TextAreaField` lleva etiqueta visible, ayuda con `aria-describedby` y, con error, `aria-invalid`; el bloque no muestra a la persona que marcó el paso.
  - Verifica: 1) `pnpm --dir apps/admin test src/components/DeliveryBlock.test.tsx`; 2) `pnpm --dir apps/admin lint`; 3) el cierre de la tarea.
  - Depende de: 6.1.

- [x] 6.4 [admin] El detalle usa el bloque.
  - Archivos: modifica `apps/admin/src/components/OrderDetail.tsx` y `apps/admin/src/components/OrderDetail.test.tsx`.
  - Hace (D8, `OrderDetail.tsx`): con el pedido `PAID`, `DeliveryBlock` va antes de las demás acciones; fuera de `PAID`, sin cancelar ni rechazar, solo para quien opera. La fila «Modalidad» de los datos del pedido no cambia. La prueba de la línea 194 («Detalle: Despacho — … sin acciones») pasa a llamarse «… sin «Confirmar pago» ni «Cancelar pedido»», porque Despacho ahora tiene la acción del bloque.
  - Pruebas: AO «Dispatch opens Orders» (la parte del detalle: nombre, teléfono, «Abrir chat» y el bloque, sin «Confirmar pago» ni «Cancelar pedido»), AO «Delivery block before payment»; en un pedido `PAID`, la acción del bloque es el único botón principal de la vista; un pedido `CANCELLED` no muestra «Editar entrega».
  - Verifica: 1) `pnpm --dir apps/admin test src/components/OrderDetail.test.tsx src/components/DeliveryBlock.test.tsx`; 2) `pnpm --dir apps/admin lint`; 3) la skill `ux-check` sobre `OrdersBoard.tsx`, `OrderDetail.tsx`, `DeliveryBlock.tsx` y `ui.tsx`, sin hallazgos bloqueantes; 4) el cierre de la tarea.
  - Depende de: 6.2 y 6.3.

- [x] 6.5 [admin] Flujo de Despacho en el teléfono.
  - Archivos: crea `apps/admin/e2e/despacho.spec.ts`; modifica `apps/admin/playwright.config.ts` (suma `despacho\.spec\.ts` a los proyectos `movil-360` e `iphone`) `apps/admin/e2e/support/session.ts` (`createWebOrder(sku, phone, deliveryMode: 'PICKUP' | 'DELIVERY' = 'PICKUP')`, así las llamadas de `pedidos.spec.ts` no cambian) y `apps/admin/e2e/pedidos.spec.ts` (solo el título de la línea 82, «Despacho ve solo «Pagados», con «Abrir chat» y sin acciones», pasa a «… sin «Confirmar pago» ni «Cancelar pedido»»: Despacho ahora ve «Marcar preparado»; lo que afirma sigue igual).
  - Hace: con las ayudas de `apps/admin/e2e/support/session.ts`, un pedido web de recojo y otro a domicilio, pagados por Atención por la API; Despacho, a 360 px, abre `/pedidos`, ve los dos en «Por preparar», agrega la dirección de entrega del de domicilio, marca los dos «preparado», pasa a «Preparados», marca uno «entregado» aceptando el diálogo y lo encuentra en «Entregados».
  - Pruebas: las de «Hace», más AO «Dispatch screen on a phone», AO «Prepare from the phone» a 360 px y AO «Dispatch opens Orders» (solo la pestaña «Pagados»).
  - Verifica: 1) `pnpm --dir apps/admin test:e2e e2e/despacho.spec.ts`; 2) `pnpm --dir apps/admin test:e2e e2e/pedidos.spec.ts` sigue pasando; 3) el cierre de la tarea.
  - Depende de: 6.4 y 3.2.

## 7. Cierre

- [x] 7.1 [testing] Pasada completa.
  - Archivos: ninguno, salvo los que haya que arreglar (se nombran en el commit).
  - Hace: corre toda la batería con los tres carriles integrados. Una falla conocida que no es de este plan: `services/api/test/orders/web-source-migration.e2e-spec.ts` deshace con `undoLastMigration()` y, desde `1795100000001-CreateCustomerAccounts`, ya no deshace la suya. Si falla solo esa prueba, no es un choque con la tarea: se informa y la tarea sigue.
  - Pruebas: las existentes.
  - Verifica: 1) `pnpm --dir services/api test:e2e` completo, una sola vez; 2) `pnpm test:all`; 3) `pnpm --dir apps/admin test:e2e`; 4) si algo falló, el cierre de la tarea con los arreglos.
  - Depende de: 4.1, 5.2 y 6.5.

## Workflow follow-up

- Revisar el change y archivarlo con `opsx:archive`. Con él archivado, la etapa 1 de `openspec/ROADMAP.md` tiene todos sus changes.
- Al archivar, actualizar `openspec/ROADMAP.md`: «preparado» y «entregado» son el paso de entrega de un pedido `PAID`, no estados nuevos del pedido (líneas 121 y 230); el orden de la etapa 1 dice que `order-delivery` va después de `paid-order-hold` solo por las migraciones; y las preguntas abiertas de `design.md` (dirección de entrega, costo de envío, deshacer un paso, pedido pagado que no se puede entregar) pasan a la lista de decisiones pendientes del dueño.

## Cómo se cerró

El trabajo se hizo en carriles paralelos y se commiteó por partes, no por tarea. Por eso las líneas del «cierre de la tarea» que hablan de un commit por tarea no se cumplieron al pie de la letra; no se cambiaron. Las casillas se marcaron el 2026-12-15 contra los archivos y pruebas que existen y contra la prueba final de ese día.

- Resultados de esa prueba que tocan a este change: Panel en navegador (escritorio, iphone y movil-360): 166 pasan, 2 se saltan a propósito; Despacho en el teléfono se probó a 360 px en el navegador, no en teléfonos reales. Las migraciones nuevas corrieron sin errores sobre una copia de la base de desarrollo con datos.
- En general: verify:projects, secrets:scan, lint:all y build:all sin errores; pruebas unitarias de la tienda, el panel y la API: 603, 514 y 2.626, sin fallos; e2e de la API contra Postgres: 1.558 de 1.558 (1 se salta: el contrato contra DeepSeek, sin clave); `openspec validate --all --strict`: 34 de 34.
- No se comprobó: lectores de pantalla reales, teléfonos reales, WhatsApp real, Google real, DeepSeek real ni un servidor Linux.
- Corrida final del 2026-12-15: `pnpm check:full` terminó con salida 0 (unitarias 603 de la tienda, 514 del panel y 2.626 de la API; e2e de la API 1.558 pasan y 1 se salta por falta de clave de DeepSeek; navegador 166 del panel, con 2 saltos a propósito, y 57 de la tienda). La comprobación de `git status --short` limpio se cumple al commitear el árbol, que va enseguida.
