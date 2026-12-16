# Goldfish Review Report: verificación de afirmaciones sobre el código

**Target:** `J:\www\Clic Moda SCZ\openspec\changes\orders-reservations\design.md` (líneas 1-368)

## Reviewer Status

| Reviewer | Status |
| --- | --- |
| `egm-codebase-details` | completed |

Resumen: 59 afirmaciones revisadas. 57 confirmadas, 2 desmentidas en parte, 5 sin poder comprobar (estas últimas no son hallazgos). Las rutas de código son relativas a `services/api/`. En el diseño se cita la línea solo en Context; en el resto se cita la sección.

## 1. Tabla de afirmaciones

| # | Línea / sección | Afirmación | Veredicto | Evidencia |
| --- | --- | --- | --- | --- |
| 1 | L7 | `stock_commands` tiene `seq` por identidad e `idempotency_key` única en toda la tabla | Confirmado | `migrations/1794400000003-CreateStockCommands.ts:6,23` |
| 2 | L7 | `CK_stock_commands_type` admite solo RECEIVE, WITHDRAW, ADJUST | Confirmado | `1794400000003:26` |
| 3 | L7 | `quantity`, `reason`, `operator` NOT NULL; `request_hash` char(64) NOT NULL | Confirmado | `1794400000003:9-13` |
| 4 | L7 | `type_code` NOT NULL con FK a `movement_types` | Confirmado | `1794800000002-AddTypeCodeToStock.ts:14,16` |
| 5 | L8 | `CANDIDATES` y `CLAIM` no miran `type` | Confirmado | `src/inventory/infrastructure/persistence/typeorm-stock-processing.adapter.ts:31-43` |
| 6 | L8 | Candado `NS_PROCESS` con `pg_try_advisory_xact_lock` por variante | Confirmado | adapter `:81` |
| 7 | L8 | El intento se cuenta en otra conexión, fuera de la transacción | Confirmado | adapter `:98-104` |
| 8 | L8 | `stock_levels ... FOR UPDATE` al procesar | Confirmado | adapter `:108` |
| 9 | L8 | `processNext(decide, now)` recibe un `StockDecider` | Confirmado | `src/inventory/application/ports/inventory.ports.ts:28,44` |
| 10 | L8 | Cuatro piezas atadas a `StockCommand` (`ProcessedCommand.command`, `failed()`, el caso de uso, `existing()`/`findById()`) | Confirmado, pero la lista es corta | ports `:33`; adapter `:242-247`; `process-next-stock-command.use-case.ts:29-31`; `typeorm-stock-commands.repository.ts:44,60`. También dependen: `toCommand` en `inTransaction` (adapter `:88`), `enqueue()` (repo `:34`), `reject/apply/levelOf/changeStock/movementFor`, y los fakes y el contrato `src/inventory/testing/in-memory-stock-processing.ts` y `stock-command-processing.contract.ts` |
| 11 | L8 | `parseCommandType` lanza `InvalidCommandTypeError` con un tipo nuevo | Confirmado | `src/inventory/domain/value-objects/command-values.ts:7-11` |
| 12 | L9 | `enqueue()` toma `pg_advisory_xact_lock(NS_ENQUEUE, hashtext(variante))` | Confirmado | repo `:29-32` |
| 13 | L9 | `NS_ENQUEUE = 1`, `NS_PROCESS = 2` | Confirmado | `src/inventory/infrastructure/persistence/inventory.rows.ts:108-109` |
| 14 | L9 | `IdempotencyKey` acepta `^[A-Za-z0-9._:-]{8,64}$` (cabe `:`) | Confirmado | `src/inventory/domain/value-objects/stock-values.vo.ts:48` |
| 15 | L10 | `reserved >= 0` y `reserved <= on_hand` | Confirmado | `1794400000004-CreateStockTables.ts:15-16` |
| 16 | L10 | `StockLevel.available = onHand - reserved` | Confirmado | `src/inventory/domain/entities/stock-level.entity.ts:53-55` |
| 17 | L10 | `StockPolicy` usa `available` | Confirmado | `src/inventory/domain/stock-policy.ts:18` |
| 18 | L10 | Nada escribe `reserved` hoy | Confirmado | adapter `:196-203` solo lo lee y lo devuelve |
| 19 | L11 | `SALE` existe, clase WITHDRAW, `system: false` | Confirmado | `src/inventory/domain/movement-type-seed.ts:20`; `1794800000001-CreateMovementTypes.ts:12` |
| 20 | L11 | El trigger impide cambiar código, clase y `system`, y borrar | Confirmado | `1794800000001:35-43` |
| 21 | L11 | Hay casos de uso para renombrar y desactivar tipos | Confirmado | `rename-movement-type.use-case.ts`, `set-movement-type-active.use-case.ts` |
| 22 | L12 | `EventOutbox.publish` crea una entrega por cada fila de `event_subscribers` | Confirmado | `src/shared/infrastructure/events/event-outbox.ts:25-28` |
| 23 | L12 | Las filas de suscriptores solo las inserta `dispatchOnce` con `registerSubscribers` | Confirmado | `event-dispatcher.ts:49` |
| 24 | L12 | Con `EVENT_DISPATCHER=off` no arranca el bucle; las pruebas lo fijan en `off` | Confirmado | `event-dispatcher.ts:37`; `test/support/test-db.ts:17` |
| 25 | L12 | Las entregas no se filtran por tipo de evento | Confirmado | `event-outbox.ts:27`; `typeorm-event-deliveries.ts:33-41` |
| 26 | L12 | Una entrega por pasada; espera `EVENT_DISPATCH_POLL_MS` (500) si no hubo trabajo | Confirmado | `event-dispatcher.ts:48-54,69-75`; `env.schema.ts:32` |
| 27 | L13 | Otro contexto se alcanza por un puerto (ejemplo `MediaReferencesPort`) | Confirmado | `src/settings/application/ports/media-references.port.ts`; `src/settings/infrastructure/media/media-references.adapter.ts` |
| 28 | L13 | `SqlVariantLookup` es solo lectura sobre `product_variants` | Confirmado | `src/inventory/infrastructure/persistence/sql-variant-lookup.ts:13-16` |
| 29 | L14 | `main.ts` no configura `trust proxy` | Confirmado | `src/main.ts` (14 líneas, sin `app.set`) |
| 30 | L14 | El adaptador HTTP por defecto es Express | Confirmado | `node_modules/@nestjs/core/nest-factory.js:180` |
| 31 | L14 | `ThrottlerModule.forRoot(LOGIN_THROTTLER)` solo está en identity | Confirmado | `src/identity/identity.module.ts:43`; sin otro registro |
| 32 | L14 | Throttler `login`, almacenamiento en memoria por defecto | Confirmado | `login-throttler.guard.ts:9-11` |
| 33 | L14 | El tracker usa el correo; la IP solo si no hay correo | Confirmado | `login-throttler.guard.ts:18-22` |
| 34 | L14 | La tienda llama a la API solo desde su servidor | Confirmado con reserva | `apps/shop/src/lib/api-server.ts:1-4`; no se recorrieron todos los llamadores |
| 35 | L15 | Roles: GERENTE, DESPACHO, ATENCION | Confirmado | `src/identity/domain/value-objects/role.vo.ts:4` |
| 36 | L16 | "Publicado" = producto, categoría y variante activos | Confirmado con matiz (la condición es de producto: `p.active AND c.active AND EXISTS(variante activa)`) | `src/catalog/infrastructure/persistence/sql-public-catalog.reader.ts:16-17` |
| 37 | L16 / Risks | `SqlVariantHasMovements` mira `stock_commands` y bloquea el SKU | Confirmado | `src/catalog/infrastructure/persistence/sql-variant-has-movements.ts:14`; `update-variant.use-case.ts:49` |
| 38 | D2 | `stock_movements` tiene CHECK type IN (RECEIVE, WITHDRAW, ADJUST) y `delta <> 0` | Confirmado | `1794400000004:34-35` |
| 39 | D2 | `command_id` UNIQUE con FK RESTRICT (el `down` no puede borrar comandos SELL) | Confirmado | `1794400000004:29,32` |
| 40 | D2 | La clave más larga (`EXPIRE:<uuid>:<epoch ms>`, 57) cabe en `varchar(64)` | Confirmado | cálculo 7+36+1+13 contra `1794400000003` |
| 41 | D2 | `CommandType` es lo que acepta `POST /inventory/commands` | Confirmado | `enqueue-stock-command.use-case.ts:51` |
| 42 | D2 | `queueStats` cuenta todos los PENDING sin filtrar por tipo | Confirmado | repo `:48-52` |
| 43 | D2 | `request_hash` es SHA-256 hexadecimal de 64 caracteres | Confirmado | `stock-command.entity.ts:56` |
| 44 | D2 | `Reason` admite 3 a 200 caracteres y `Operator` 1 a 100 | Confirmado | `command-values.ts` y `stock-values.vo.ts` |
| 45 | D2 | Un comando ya aceptado se procesa aunque su tipo se desactive | Confirmado | el adaptador no consulta `movement_types.active` |
| 46 | D2 | `failed()` repite reintentos con espera `500·2^(n-1)` y máximo 5 | Confirmado | `command-values.ts:27-30` |
| 47 | D3 | `InventoryModule` exporta los puertos de repositorio; falta el de reservas | Confirmado | `src/inventory/inventory.module.ts:78-87` |
| 48 | D7 | Nest termina los ganchos de arranque antes de `listen` | Confirmado | `node_modules/@nestjs/core/nest-application.js:132,298-302` |
| 49 | D7 | Los suscriptores se registran en el constructor | Confirmado | `src/shared/application/events/event-subscriber.registry.ts:4-5` |
| 50 | D7 / Risks | Registrar al arrancar garantiza entrega "también con el despachador apagado en las pruebas" | Desmentido en parte | Ver hallazgo 1 |
| 51 | D8 | `ref` con `^[a-z0-9_-]{1,32}$` es el formato que ya usa la tienda | Confirmado | `apps/shop/src/lib/ref.ts:3` |
| 52 | D9 | `@Public()` existe y hay guard global de autenticación | Confirmado | `src/health/infrastructure/http/health.controller.ts:12` |
| 53 | D9 | `DomainErrorFilter` traduce `ConflictError` a 409 con `error.code` | Confirmado | `src/shared/infrastructure/http/domain-error.filter.ts:21,38-43` |
| 54 | D8 | No hay más espacios de candado que `NS_ENQUEUE` y `NS_PROCESS` | Confirmado | búsqueda en `src` |
| 55 | Risks | `GET /inventory/queue` existe y devuelve `events.needsReview` | Confirmado | `inventory.controller.ts:82-86`; `get-queue-status.use-case.ts:36-40` |
| 56 | Risks | `POST /inventory/event-deliveries/:id/retry` es solo GERENTE | Confirmado | `event-deliveries.controller.ts:23-24` |
| 57 | Risks | `overdueReservations` no existe aún (es propuesta) | Confirmado | sin coincidencias |
| 58 | Migration Plan | El código anterior fallaría ante una fila `RESERVE` | Desmentido en parte | Ver hallazgo 2 |
| 59 | Migration Plan | `CATALOG_TABLES` de `test/support/http.ts` tiene 8 tablas | Confirmado | `test/support/http.ts:59-68` |

## 2. Afirmaciones desmentidas (hallazgos)

### Registrar suscriptores al arrancar no basta en las pruebas e2e - Severity: Major
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** D7; Risks / Trade-offs ("Un suscriptor no registrado pierde eventos")
* **Discrepancy Description**: El diseño dice que registrar al arrancar deja todo evento con su entrega, también con el despachador apagado. Pero `startApp()` hace `app.init()` (`test/support/http.ts:17-22`) y después las suites llaman a `seedTokens`, que llama a `resetDatabase` y `truncateAll` (`test/support/db.ts:12-19`). `truncateAll` vacía todas las tablas salvo `migrations`, incluida `event_subscribers`. `resetCatalog` también la trunca (`http.ts:61`). Tras ese reinicio la tabla queda vacía y `publish` no crea entregas. Las pruebas actuales lo evitan registrando a mano (`test/inventory/inventory-api.e2e-spec.ts:221,274`).
* **Rationale & Recommendation**: La prueba prometida ("publica con el despachador apagado y cuenta entregas") solo pasa si `resetCatalog` y `truncateAll` vuelven a registrar los suscriptores, o si cada prueba lo hace a mano. Decidir quién re-registra y escribirlo en D7 y en la tarea 1.3.

### La vuelta atrás describe un fallo más débil que el real - Severity: Major
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** Migration Plan, paso 4 de la vuelta atrás
* **Discrepancy Description**: El diseño dice que el código anterior "tomaría la fila como candidata y fallaría en `parseCommandType`". Hoy `toCommand` se ejecuta dentro de la transacción antes de contar el intento (adapter `:88-89`). El `catch` de `tryProcess` relanza el error porque `attempt.count === 0` (`:67-70`). La excepción aborta el bucle de candidatos (`:54-57`). `StockCommandProcessor.tick` la registra, duerme 1 s y reintenta (`stock-command-processor.ts:50-53`). `CANDIDATES` ordena por `seq`, así que el mismo comando vuelve a ser el primero. Se detiene la cola de stock de todas las variantes y no se recupera sola. Además `GET /inventory/queue` cuenta pendientes de cualquier tipo (repo `:48-52`), así que no sirve para comprobar que "no queden comandos de reserva pendientes". Y tras la vuelta atrás quedarían reservas `ACTIVE` sin barrido ni liberación, con `reserved` ocupado y ajustes respondiendo `BELOW_RESERVED`.
* **Rationale & Recommendation**: Reescribir el paso 4: vaciar o resolver los comandos de reserva antes de volver atrás, medir con una consulta por tipo (o un contador por tipo) y liberar las reservas activas.

### La definición de "publicado" se duplica contra ARCHITECTURE.md §16 - Severity: Major
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** D9 (`SqlCatalogPricing` y contrato "solo publicadas")
* **Discrepancy Description**: ARCHITECTURE.md §16 (línea 200) dice que "publicado" tiene una sola definición compartida por listado, detalle, filtros y sitemap. D9 añade una segunda definición SQL en otro contexto. El linter lo permite, pero abre la divergencia que §16 quiere evitar.
* **Rationale & Recommendation**: Reutilizar una sola constante o consulta, o documentar la duplicación y añadir una prueba que compare ambas.

### Lista de piezas atadas a `StockCommand` incompleta - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** Context L8; D2
* **Discrepancy Description**: Ver fila 10 de la tabla. Faltan `inTransaction`, `enqueue()`, varias funciones del adaptador y los fakes y el contrato de pruebas.
* **Rationale & Recommendation**: Ampliar la lista para que el plan de tareas cubra también `src/inventory/testing/*`.

### Valores sin fijar - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** D8, D9, D12
* **Discrepancy Description**: Falta el valor y la ubicación de `NS_ORDER_CUSTOMER` (los existentes son 1 y 2 y viven en `inventory.rows.ts`; el espacio es de toda la base y no puede importarse de otro contexto sin romper D1). `TRUST_PROXY` no dice cómo se convierte la cadena de entorno (`loopback`, número, `true` o CIDR) ni cuál es el valor de producción. `app.set(...)` solo existe en `NestExpressApplication`, y `main.ts` usa `NestFactory.create(AppModule)` sin genérico (`nest-express-application.interface.d.ts:40`). D9 deja abierto si un segundo `ThrottlerModule.forRoot` pisa al de identity. La migración 1 no menciona `ALTER COLUMN type_code DROP NOT NULL` ni su CHECK.
* **Rationale & Recommendation**: Fijar cada valor y cada regla en el diseño.

### Dos conexiones por petición con el pool por defecto - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** D6
* **Discrepancy Description**: La transacción del pedido retiene una conexión mientras inventario toma otra. `database.config.ts` no fija el tamaño del pool (10 por defecto en `pg`). Con la puerta de salida de 50 confirmaciones simultáneas el pool podría agotarse.
* **Rationale & Recommendation**: Fijar el tamaño del pool o liberar el bloqueo antes.

### Límite `max-lines-per-function: 25` - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `ReservationCommandHandler`, repositorio de pedidos
* **Discrepancy Description**: `.oxlintrc.json:6` lo marca como error; el manejador con 11 filas de decisión deberá partirse en funciones.
* **Rationale & Recommendation**: Anotarlo como condicionante en el plan de tareas.

### Importación entre módulos sin dibujar - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** `CustomersDirectoryAdapter`, `InventoryModule`
* **Discrepancy Description**: El adaptador invoca `RegisterCustomerUseCase` de otro contexto. Es legal, pero ARCHITECTURE.md §14-16 solo ejemplifica con repositorios. No se dice que `CustomersModule` lo exporte ni que los módulos `orders`, `inventory` y `customers` no formen ciclos.
* **Rationale & Recommendation**: Declarar los exports y confirmar que no hay ciclos.

## 3. Ubicaciones por capa que el linter rechazaría

Reglas (`.oxlintrc.json`): `domain` prohíbe `@nestjs/*`, `typeorm`, `zod`, `express`, `pg`, `application` e `infrastructure`. `application` prohíbe `@nestjs/*` salvo `@nestjs/common`, `typeorm`, `zod`, `express`, `pg` e `infrastructure`.

| Pieza del diseño | Capa | Veredicto |
| --- | --- | --- |
| `ReservationPolicy`, `Order`, `OrderLine`, `CartCode` (`node:crypto`), `PhoneNumber` | domain | Permitido (`node:crypto` no está restringido; ya lo usa `stock-command.entity.ts`) |
| Eventos de reserva y de pedido como objetos de valor | domain | Permitido (patrón `StockApplied`) |
| `OrderEventReader`, `ReservationEventReader` con Zod | infrastructure | Permitido; en `application` se rechazaría |
| Tokens `RESERVATION_SETTINGS` y `ORDER_SETTINGS` con `useFactory` sobre `ConfigService` | application (token) y módulo (fábrica) | Permitido: evita `@nestjs/config` en `application` |
| `ReservationDecider` y los casos de uso | application | Permitido |
| D6: caso de uso que publica con `EventOutbox` | application | **Rechazado**: `EventOutbox` está en `shared/infrastructure` y exige `EntityManager` de TypeORM. Solo es viable dentro de `TypeOrmOrdersRepository` (`modify`/`create`): la entidad acumula eventos de dominio como objetos de valor, el repositorio los traduce a `PublishableEvent` y los publica con su `manager`, y el callback de `modify` es una función pura. D6 debe decirlo así |
| `InventoryOrderReservationsAdapter` usando `StockReservationsRepository` | orders/infrastructure | Permitido, alineado con §14-16 |
| `CustomersDirectoryAdapter` | orders/infrastructure | Permitido |
| `SqlCatalogPricing` | orders/infrastructure | Permitido, pero choca con §16 (hallazgo 3) |
| `PollingSettleWaiter` con temporizadores | infrastructure | Permitido |
| Controladores y DTOs Zod | infrastructure/http | Permitido (ARCHITECTURE.md §5) |

## 4. No se pudo comprobar (no son hallazgos)

* Qué pasa con dos `ThrottlerModule.forRoot` de nombres distintos en `@nestjs/throttler` 6.7.1 (no se ejecutó).
* El tamaño real del pool de `pg` bajo TypeORM 1.1.2 (se asumió 10).
* Que `apps/shop` no llame a la API desde el navegador fuera de `api-server.ts`.
* Las cifras de latencia (aprox. 1 s y 2 s) y los tiempos del barrido (son estimaciones).
* Numeración y contenido de las migraciones nuevas (propuestas, no existen).

## 5. Archivos leídos por el revisor

Estándar y persona: `implementation-readiness-standard.md`, `codebase_details.md`. Objetivo y contexto: `design.md` (completo), `ARCHITECTURE.md`, `AGENTS.md`, `package.json`, `docs/database.dbml`, `.oxlintrc.json`, `tasks.md` (búsquedas).

En `services/api/src`: `main.ts`, `app.module.ts`, `inventory/inventory.module.ts`, `typeorm-stock-processing.adapter.ts`, `typeorm-stock-commands.repository.ts`, `inventory.rows.ts`, `sql-variant-lookup.ts`, `stock-command-processor.ts`, los casos de uso `process-next-stock-command`, `enqueue-stock-command` y `get-queue-status`, `inventory.ports.ts`, `command-values.ts`, `stock-values.vo.ts`, `stock-level.entity.ts`, `stock-command.entity.ts`, `stock-policy.ts`, `stock-commands.repository.port.ts`, `movement-type-seed.ts`, `inventory.controller.ts`, `event-outbox.ts`, `event-dispatcher.ts`, `events.module.ts`, `typeorm-event-deliveries.ts`, `event-subscriber.registry.ts`, `event-deliveries.port.ts`, `event.types.ts`, `env.schema.ts`, `database.config.ts`, `database.module.ts`, `domain-error.filter.ts`, las migraciones `1794400000003`, `1794400000004`, `1794800000001` y `1794800000002`, `identity.module.ts`, `login-throttler.guard.ts`, `role.vo.ts`, `sql-variant-has-movements.ts`, `sql-public-catalog.reader.ts`.

En `services/api/test/support`: `http.ts`, `test-db.ts`, `identity.ts`, `db.ts`. En las apps: `apps/shop/src/lib/api-server.ts`, `apps/shop/src/lib/ref.ts`, `apps/admin/src/lib/stock.ts`. En `node_modules`: `@nestjs/core/nest-application.js`, `nest-factory.js`, `@nestjs/platform-express/interfaces/nest-express-application.interface.d.ts`.
