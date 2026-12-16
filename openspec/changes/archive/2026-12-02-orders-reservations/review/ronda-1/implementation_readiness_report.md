# Goldfish Review Report

**Target:** `J:\www\Clic Moda SCZ\openspec\changes\orders-reservations\tasks.md` (`DetailedRange, archivo completo, líneas 1-106`)

Veredicto: las tareas NO están listas para que las ejecuten agentes baratos, uno por tarea y sin memoria. Hay 8 bloqueantes. Dos de ellos dejan el commit rechazado por el hook (4.4 y 2.1). Otros dos hacen imposible la verificación como está escrita (10.4 y las e2e con espera de 5 s). Los demás son huecos de diseño o piezas sin tarea.

## Reviewer Status

| Reviewer | Status | Archivos leídos |
| --- | --- | --- |
| `egm-implementation-readiness` | completed | tasks.md, design.md, proposal.md, los 7 specs, ARCHITECTURE.md, AGENTS.md, config.yaml, package.json raíz y de la API, el estándar y la persona. Código: puertos, módulo y adaptadores de inventory, dispatcher y outbox, `env.schema.ts`, `main.ts`, `identity.module.ts`, guard de login, `.oxlintrc.json`, configuraciones de vitest, `.husky/pre-commit`, helpers de `test/support`. Solo con búsqueda: `docs/database.dbml`, ROADMAP, README. No abrió `tsconfig.build.json`. Todo lo exigido se pudo leer. |
| `egm-codebase-details` | completed | tasks.md, design.md, proposal.md, los 7 specs, AGENTS.md, config.yaml, package.json raíz y de la API, el estándar y la persona, `.husky/pre-commit`, `.oxlintrc.json`, configuraciones de vitest, `.env.example`. Código: casi todo `inventory`, `shared/events`, `identity`, `main.ts`, `app.module.ts`, migraciones, `test/support`, e2e de migraciones. ARCHITECTURE.md solo parcial (encabezados y l.150-175); ROADMAP parcial; README y dbml solo búsqueda. No leyó `scripts/verify-projects.mjs`, `apps/shop` ni `apps/admin`. Los hallazgos que dependen de esos archivos tienen menor confianza. |
| `egm-style` | completed | tasks.md, design.md, proposal.md, los 7 specs, ARCHITECTURE.md, AGENTS.md, config.yaml, package.json raíz y de la API, `.oxlintrc.json`, vitest, `tsconfig.build.json` (solo `exclude`), `.husky/pre-commit`, la persona. Código: inventory, events, identity, `main.ts`, `test/support`, e2e de inventory (l.205-300). ROADMAP, README, dbml y `identity.ts` de pruebas solo por búsqueda. No comprobó el `testTimeout` por defecto de Vitest. Los hallazgos sobre ese plazo tienen menor confianza. |

Nota. `egm-style` hizo sobre todo una revisión de preparación y no de estilo de redacción. Sus hallazgos coinciden con los otros dos y se fusionaron. El único hallazgo de estilo puro son los Nit del final.

## Prioritized Findings (Blockers -> Major -> Nits)

### Blockers

### B1. La tarea 4.4 deja lint y build rotos por sí sola - Severity: Blocker
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`
* **Affected Scope:** tarea 4.4 (l.28), con 4.5 (l.29) y 4.7 (l.31)
* **Discrepancy Description**: 4.4 cambia `processNext(decide, now)` por `processNext(deciders, now)` y convierte `ProcessedCommand` en una unión (`services/api/src/inventory/application/ports/inventory.ports.ts:28-45`). El adaptador (`typeorm-stock-processing.adapter.ts:52`) cambia en 4.5. El fake (`in-memory-stock-processing.ts:22`) y el contrato (`stock-command-processing.contract.ts:59,69,76,90,180,197,209,223`) cambian en 4.7. Con solo 4.4 el `implements` del adaptador y del fake no compila y falla el lint con tipos. `in-memory-stock.spec.ts:35` corre el contrato contra el fake, así que también fallan las pruebas. El hook rechaza el commit.
* **Rationale & Recommendation**: reordenar de modo que cada tarea compile. Una opción es una sola tarea con puerto, caso de uso, adaptador, fake, contrato y specs que usan la firma. Otra es mantener la firma vieja y retirarla al final. Además, 4.5 y 4.6 verifican con el contrato que amplía 4.7, que es posterior. El fake debe implementar el comportamiento en la misma tarea que añade el caso de contrato.

### B2. Faltan `holder_ref` y `line_no` (y el vencimiento del `EXPIRE`) en el comando de reserva - Severity: Blocker
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** tareas 1.1 (l.7), 3.2 (l.19), 4.2 (l.26), 4.5 (l.29), 4.6 (l.30)
* **Discrepancy Description**: D2 (design l.72) dice que `RESERVE` crea la reserva con `holder_ref` y `line_no`. D12 (design l.263) solo agrega `reservation_id` a `stock_commands`. `CommandRow` (`inventory.rows.ts:21-39`) no tiene esos campos. `order.placed` lleva solo `{reservationId, variantId, units}` (design l.193). El manejador no tiene de dónde sacar esos datos al insertar la reserva `ACTIVE` o `REJECTED`. Tampoco para el cierre previo (reserva `RELEASED`) ni para 4.6. El vencimiento del `EXPIRE` entra en la clave y en la huella, pero no tiene columna, así que el hash no se puede recalcular al restaurar el comando.
* **Rationale & Recommendation**: decidir en `design.md`. Por ejemplo, columnas `holder_ref` y `line_no` en `stock_commands` con CHECK por tipo y `lineNo` en las líneas de `order.placed`. Reflejarlo en 1.1, 3.2 y 4.2.

### B3. Nada registra los proveedores nuevos en `InventoryModule`, y `RESERVATION_SETTINGS` llega tarde - Severity: Blocker
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`
* **Affected Scope:** tareas 5.1 (l.35), 5.2 (l.36), 5.3 (l.37), 9.6 (l.67), 11.1 (l.78)
* **Discrepancy Description**: el módulo actual está en `inventory.module.ts:60-89`. Ninguna tarea registra los tokens de los dos repositorios nuevos, `ReservationCommandHandler`, los casos de uso de 5.1, `ReservationSweeper` ni `OrderEventsSubscriber`. 5.3 solo agrega exports y su verificación (`build` y `lint`) no puede fallar si falta un registro. El error de inyección aparece al arrancar. Los casos de uso de 5.1 inyectan `RESERVATION_SETTINGS`, cuyo `useFactory` se arma en 9.6, de modo que la e2e de 5.2 no puede arrancar. Tampoco hay tarea que registre controladores y suscriptores en `OrdersModule` (11.x y 12.x).
* **Rationale & Recommendation**: crear una tarea de cableado del módulo `inventory` antes de 5.2, con el `useFactory` de `RESERVATION_SETTINGS`. Que 5.3 se verifique con una e2e que arranque la API. Que 11.x y 12.x digan "registrar en el módulo".

### B4. `trust proxy` no se puede probar donde las tareas lo prueban - Severity: Blocker
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`
* **Affected Scope:** tareas 1.4 (l.10) y 10.4 (l.74)
* **Discrepancy Description**: `trust proxy` irá en `main.ts` (`main.ts:7-12`). `startApp()` (`test/support/http.ts:17-22`) solo compila `AppModule` y nunca pasa por `main.ts`. Sin `trust proxy`, `request.ip` no cambia con `X-Forwarded-For`, así que la e2e de 10.4 no puede pasar. La verificación de 1.4 (`test/config.e2e-spec.ts`) tampoco toca `main.ts`. No se dice cómo se interpreta `TRUST_PROXY` (booleano, número o lista, que Express trata distinto). Además, 10.4 necesita `POST /public/carts`, que se crea en 12.1: es circular.
* **Rationale & Recommendation**: extraer una función `configureHttp(app, config)` que usen `main.ts` y `startApp`. Definir la regla de lectura de `TRUST_PROXY`. Mover la e2e de 10.4 a 12.1 o crear antes la ruta.

### B5. La infraestructura de pruebas e2e no soporta las tareas 2.1, 11.3, 12.x y 13.x - Severity: Blocker
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`
* **Affected Scope:** tareas 1.3 (l.9), 1.4 (l.10), 2.1 (l.14), 11.3 (l.80), 12.2 (l.85), 12.3 (l.86), 13.1 a 13.6 (l.90-95)
* **Discrepancy Description**: cuatro causas, ninguna con tarea.
  - (a) `resetCatalog` (`test/support/http.ts:61`) y `truncateAll` (`test/support/db.ts:12-20`) vacían `event_subscribers`. Con 2.1 los suscriptores se registran una vez al arrancar, así que tras el reset no queda ninguno. `EventOutbox.publish` (`event-outbox.ts:25-29`) solo crea entregas para las filas existentes, y `order.placed` queda sin entregas. Las e2e existentes lo evitan registrando a mano (`inventory-api.e2e-spec.ts:221,274`).
  - (b) `test/support/test-db.ts:14-17` apaga `STOCK_QUEUE_WORKER` y `EVENT_DISPATCHER`. No apaga `RESERVATION_SWEEPER`, que es `on` por defecto, y no baja `ORDER_SETTLE_WAIT_MS` (5000). Cada `POST /orders` o `confirm-payment` espera 5 s y responde 202. `vitest.config.e2e.ts` no fija `testTimeout`.
  - (c) 13.2 y 13.6 piden cola, despachador y barrido encendidos. Las variables se leen al compilar el módulo, así que cambiar `process.env` por prueba no basta. No se dice cómo encenderlos.
  - (d) La e2e de 2.1 ("una entrega por suscriptor") pasaría de forma trivial: no hay suscriptores de producción hasta 11.1 y 11.2 (ARCHITECTURE.md:211). Hay que registrar uno de prueba antes de `app.init()`, y `startApp()` hace compile e init juntos.
* **Rationale & Recommendation**: añadir una tarea de infraestructura de pruebas antes de 2.1 y 11.3. Debe incluir un helper que vuelva a registrar suscriptores tras cada reset, ajustes de `test-db.ts` y una forma de armar la app con trabajadores encendidos.

### B6. Faltan las firmas de puertos y tipos (la tarea obliga a inventarlas) - Severity: Blocker
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** tareas 3.3 (l.20), 3.4 (l.21), 4.2 (l.26), 4.3 (l.27), 4.4 (l.28), 5.1 (l.35), 6.1 (l.41), 8.1 (l.54), 9.1 a 9.5, 10.3 (l.73), 11.x
* **Discrepancy Description**: solo `OrderReservationsPort` tiene firma en el diseño (D3, l.85). Faltan:
  - el tipo de retorno de `ReservationPolicy.decide` y `ReservationDecider`;
  - los métodos de `StockReservationsRepository` y `ReservationCommandsRepository`;
  - `OrdersRepository.create/modify/findById`, `CartsRepository`, `CustomersRepository`, `CatalogPricingPort`, `CustomerDirectoryPort` y `SettleWaiterPort`;
  - la forma de `RESERVATION_SETTINGS` y `ORDER_SETTINGS`;
  - cómo `CartCodeUnavailableError` produce tres códigos (`CART_CODE_CONSUMED`, `_EXPIRED` y `_NOT_FOUND`, D11 l.250), cuando el filtro usa un `code` fijo por clase (`domain.error.ts:11-26`, `domain-error.filter.ts:38-43`);
  - un método para ver si el `EXPIRE` quedó rechazado (5.1), que ningún puerto define.
* **Rationale & Recommendation**: añadir las firmas al diseño o a cada tarea. Con modelos baratos y sin memoria, cada tarea las inventaría de forma distinta.

### B7. El TTL y los segundos de prórroga y tope no llegan a la política ni a los repositorios - Severity: Blocker
* **Reviewer Lens:** `egm-codebase-details`, `egm-style`
* **Affected Scope:** tareas 3.2 (l.19), 3.3 (l.20), 4.3 (l.27), 5.1 (l.35)
* **Discrepancy Description**: `ReservationPolicy.decide(comando, reserva, nivel, ahora)` no recibe el TTL, pero `RESERVE` fija `expires_at = ahora + TTL`. Prorrogar, congelar y los repositorios de 4.3 necesitan los segundos de prórroga y de tope (D3). El token `RESERVATION_SETTINGS` nace en 5.1, que es posterior a 3.x y 4.3.
* **Rationale & Recommendation**: pasar los segundos como parámetro o campos del comando, o mover el token antes de la tarea 3.2.

### B8. La tarea 2.1 rompe el lint por sí sola - Severity: Blocker
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`
* **Affected Scope:** tarea 2.1 (l.14)
* **Discrepancy Description**: `onApplicationBootstrap` pasa a ser asíncrono. `event-dispatcher.spec.ts:125` lo llama sin `await`, y `typescript/no-floating-promises` es `error` en `.oxlintrc.json:5`. El hook rechaza el commit.
* **Rationale & Recommendation**: nombrar en la tarea la actualización de ese spec.

### Majors

### M1. El hook no corre las pruebas e2e ni las de contrato contra Postgres - Severity: Major
* **Reviewer Lens:** los tres
* **Affected Scope:** línea 3 y las tareas 1.1, 1.2, 1.3, 4.1 a 4.7 (lado Postgres), 6.3, 9.1 a 9.6, 10.3, 10.4, 11.3, 12.1 a 12.3, 13.1 a 13.6
* **Discrepancy Description**: `.husky/pre-commit:5-18` corre `verify:projects`, `lint-staged`, `lint:all`, `test:all` y `build:all`. `services/api/vitest.config.ts:10` solo incluye `**/*.spec.ts`. Los `*.e2e-spec.ts` (`vitest.config.e2e.ts:8`) no corren. Toda tarea con "`pnpm test:e2e` pasa" o "contra Postgres" entra al repositorio aunque falle. Además comparten una sola base `clic_moda_test` (`vitest.config.e2e.ts:11`, `fileParallelism: false`), de modo que dos agentes no pueden correr e2e ni `migration:run` a la vez. Ninguna tarea nombra el archivo de prueba ni el comando exacto.
* **Rationale & Recommendation**: corregir la línea 3 ("el hook corre lint, pruebas unitarias y build; las e2e y contratos contra Postgres se corren aparte antes del commit"). Nombrar en cada tarea el archivo y el comando exacto, con la base arriba.

### M2. Tareas demasiado grandes para 2 horas - Severity: Major
* **Reviewer Lens:** los tres
* **Affected Scope:** 4.5 (l.29), 4.7 (l.31), 8.1 (l.54), 8.2 (l.55), 9.1 (l.62), 10.4 (l.74), 12.2 (l.85); límite en 5.2, 8.4, 9.3, 12.1, 11.3 y 13.x
* **Discrepancy Description**:
  - 4.5: cuatro comandos, dos lecturas `FOR UPDATE`, movimiento `SALE` y eventos, con funciones de 25 líneas.
  - 4.7: reescribir `InMemoryStockProcessing` (hoy 96 líneas, sin reservas) y ampliar el contrato.
  - 8.1: seis puertos más token y fakes con comportamiento.
  - 8.2 y 12.2: cada una reúne varios casos de uso o rutas.
  - 9.1: candado, conteo, consumo del código, número correlativo, pedido, líneas y eventos.
  - 10.4: tiene un refactor condicional ("y, si no, registrar los dos en un módulo compartido").
  - 5.2 incluye también `overdueReservations`.
* **Rationale & Recommendation**: dividir (por ejemplo 4.5 en `RESERVE`+`RELEASE` y `EXPIRE`+`SELL`, 4.7 en dos, 9.1 por responsabilidad). Cada pieza debe traer su caso de contrato y su fake.

### M3. Dependencias hacia adelante - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`
* **Affected Scope:** tareas 4.1, 5.2, 6.2, 8.1, 8.2, 9.1, 9.3, 10.2, 10.4, 11.1, 11.2
* **Discrepancy Description**:
  - 4.1 (l.25) necesita 4.2 para el caso de clave cruzada, y el fake de `existing()` también cambia.
  - 5.2 (l.36) necesita 9.6 y el cableado del módulo.
  - 6.2 (l.42) usa el fake de 6.3.
  - 8.2 (l.55) y 9.1 (l.62) necesitan `Cart`, `CartCode` y `CartsRepository` con su fake (10.1 y 10.3).
  - 10.2 (l.72) necesita `CatalogPricingPort` (8.1) y `InMemoryCartsRepository` (10.3).
  - 9.3 (l.64) necesita 4.3, 5.3 y las exportaciones de `CustomersModule`.
  - 10.4 (l.74) necesita la ruta de 12.1.
  - 11.1 (l.78) necesita las clases de eventos del pedido, que no tienen tarea. 11.2 (l.79) necesita 3.4 y 8.5.
* **Rationale & Recommendation**: reordenar. Mover 10.1 y el puerto y fake de carritos antes de 8.2 y 9.1. Mover el fake de clientas a 6.1 o 6.2.

### M4. 9.1 y 9.2 no compilan por separado - Severity: Major
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** tareas 9.1 (l.62), 9.2 (l.63)
* **Discrepancy Description**: `TypeOrmOrdersRepository implements OrdersRepository` debe implementar todo el puerto. 9.1 solo hace `create`, y `modify` y `findById` llegan en 9.2.
* **Rationale & Recommendation**: fusionar o dejar métodos provisionales que lancen "no implementado".

### M5. La tarea 5.2 rompe pruebas existentes y no nombra lo que toca - Severity: Major
* **Reviewer Lens:** `egm-codebase-details`, `egm-implementation-readiness`
* **Affected Scope:** tarea 5.2 (l.36)
* **Discrepancy Description**: `overdueReservations` cambia `QueueStatusResult` (`stock.dtos.ts:143-147`), el constructor de `GetQueueStatusUseCase` (`get-queue-status.use-case.ts:20-24`) y el puerto de reservas (un conteo nuevo). `inventory.use-cases.spec.ts:200-204` compara el objeto completo con `toEqual` y fallará. La tarea no lo nombra.
* **Rationale & Recommendation**: nombrar estos archivos y actualizar esa prueba en 5.2.

### M6. `failed()` no es transaccional hoy - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-style`
* **Affected Scope:** tarea 4.6 (l.30)
* **Discrepancy Description**: `failed()` (`typeorm-stock-processing.adapter.ts:227-251`) usa `dataSource.query` suelto. La tarea pide "en la misma transacción", lo que exige reestructurarla y respetar las 25 líneas. No se dice.
* **Rationale & Recommendation**: decirlo en la tarea o dividirla.

### M7. La tarea 10.4 deja una decisión abierta y puede romper el login - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-style`
* **Affected Scope:** tarea 10.4 (l.74)
* **Discrepancy Description**: `ThrottlerModule.forRoot(LOGIN_THROTTLER)` está solo en `identity.module.ts:43` y el guard de login extiende `ThrottlerGuard` (`login-throttler.guard.ts:16`). Si se registran los dos throttlers en un módulo compartido, cada guard aplica los dos límites, lo que puede romper `test/identity/auth-login.e2e-spec.ts` (según `egm-style`; no leyó esa prueba). `LOGIN_THROTTLER` es una constante estática, y `CART_ISSUE_LIMIT` y `CART_ISSUE_WINDOW_SECONDS` hay que leerlos de `ConfigService` con `forRootAsync`.
* **Rationale & Recommendation**: decidir el diseño final en el diseño, no en la tarea, y exigir la prueba de no regresión del login.

### M8. Piezas del diseño sin tarea - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`
* **Affected Scope:** diseño completo frente a las tareas
* **Discrepancy Description**: ninguna tarea construye:
  - el puerto `CartsRepository` (`orders/domain`, design l.320) ni `InMemoryCartsRepository` y `InMemoryOrdersRepository`;
  - `ReservationDecider`, `ReservationDecision` y `dtos/reservation.dtos.ts`;
  - los nueve eventos del pedido como objetos de valor (`order.placed`, `.reserved`, `.payment_confirmed`, `.paid`, `.cancelled`, `.expired`, `.rejected`, `.release_requested`, `.attention_required`) ni su prueba de lista blanca sin teléfono (3.4 cubre solo los de reserva);
  - los errores `PairLimitExceededError`, `CartCodeUnavailableError` y `OrderTransitionConflictError` y su traducción (7.1 dice solo "errores del pedido");
  - el mapeo 422 por campo para teléfono inválido (D11 l.257);
  - el cableado de `ClockPort` de `orders` (ya existe `CLOCK` en `inventory.ports.ts:23-26`; no se decide si reutilizarlo) y de `ImmediateSettleWaiter` y `PollingSettleWaiter` en `OrdersModule`;
  - los nombres de suscriptor `inventory.order-events` y `orders.reservation-events` (design l.207);
  - el cambio de `QueueStatusResult` y `GetQueueStatusUseCase` (design l.354).
  
  Las variables (13), las rutas (8) y los demás puertos y contratos sí tienen tarea.
* **Rationale & Recommendation**: añadir tareas o ampliar las existentes.

### M9. Escenarios de los specs sin tarea que los verifique - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`
* **Affected Scope:** specs frente a las tareas 4.7, 8.2, 8.3, 9.1, 10.2, 12.1, 12.2, 13.x
* **Discrepancy Description**: no tienen verificación:
  - order-lifecycle: "Invalid phone"; "Staff order is not capped"; "Cart over the limit by itself"; "Multi-variant cart with stock"; "Rejected order in the body" (201 con `REJECTED`, 12.2 lista solo 201, 202, 409, 422); "Payment claimed but not held"; "Reservation expires" y "Cancel a reserved order" de extremo a extremo; "Freeze while checking a receipt".
  - cart-codes: "Expired code" al crear el pedido; "Unknown code"; "Cart too large"; "Unpublished variant"; "ref con formato inválido".
  - customer-registry: "Events never carry the phone" (evento del pedido).
  - warehouse-stock: "Attention confirms a payment" (operador del movimiento `SALE` igual a quien confirmó).
  - stock-reservations: "Frozen reservation is not expired by its original deadline"; "Freeze cap reached".
  - stock-command-queue: por HTTP, "Query a reservation command by id" (404) y "Staff key collides" (409), que solo se prueban en el repositorio (4.1); "Mixed lane" (el fake de `queueStats` en `in-memory-stock-commands.repository.ts:36-43` no cuenta comandos de reserva); "Only movements and sales write the history".
  - stock-events: "Sale of a reserved pair" con ambos eventos; "Activated reservation event" con el disponible resultante; "Failure inside the transaction" para comandos de reserva.
* **Rationale & Recommendation**: añadir los casos a las tareas indicadas.

### M10. Verificaciones que no pueden fallar - Severity: Major
* **Reviewer Lens:** los tres
* **Affected Scope:** 1.1 (l.7), 1.3 (l.9), 5.3 (l.37), 8.1 (l.54), 9.6 (l.67), 13.6 (l.95), 14.1 (l.99), 14.2 (l.100), 14.3 (l.101)
* **Discrepancy Description**:
  - 1.1 se verifica a mano en la base de desarrollo, y 1.2 no prueba los CHECK.
  - 1.3 "sigue pasando" no puede fallar por lo nuevo.
  - 5.3: `build` y `lint` pasan aunque falte un export.
  - 8.1: "pruebas de los fakes" se prueban a sí mismas.
  - 9.6: "la API arranca" es manual.
  - 13.6: "valor anotado en `design.md`" y la condición "si supera 2 s" es una decisión humana.
  - 14.1 y 14.2 son por inspección.
  - 14.3: `openspec validate --all` no está entre los scripts de `package.json` y no comprueba el contenido de ROADMAP ni README (según `egm-style`).
* **Rationale & Recommendation**: reemplazar por una prueba o un comando con umbral que pueda fallar.

### M11. La tarea 1.3 pide un "orden correcto" que no existe y omite tablas - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`
* **Affected Scope:** tarea 1.3 (l.9)
* **Discrepancy Description**: `resetCatalog` hace un solo `TRUNCATE ... CASCADE` (`http.ts:77-78`), así que el orden no importa. Sí hay que listar `customers`, `orders` y `carts`, que no caen por CASCADE desde `product_variants` (`order_lines` y `stock_reservations` sí). `resetCatalog` no usa `RESTART IDENTITY` (a diferencia de `truncateAll`, `db.ts:19`), por lo que el contrato de "número correlativo" de 9.1 no puede suponer que empieza en 1.
* **Rationale & Recommendation**: reescribir la tarea y el contrato de 9.1.

### M12. La tarea 1.1 debe cuidar el `down` frente a pruebas existentes - Severity: Major
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** tarea 1.1 (l.7)
* **Discrepancy Description**: `test/inventory/stock-migrations.e2e-spec.ts:40,60,78` deshace con `undoUntil` las migraciones posteriores. El `down` debe devolver `type_code` a NOT NULL (`1794800000002:14`) y `CK_stock_commands_type` a `('RECEIVE','WITHDRAW','ADJUST')` (`1794400000003-CreateStockCommands.ts:26`).
* **Rationale & Recommendation**: decirlo en la tarea.

### Nits

* **Línea 3 (encabezado).** Dice "todas son de `services/api` salvo las de documentación", pero 1.4 toca `.env.example` y 13.6 toca `design.md`. Reescribir como "salvo documentación y configuración".
* **Etiquetas `[test]` y `[docs]`** (1.2, 4.7, 11.3, 13.x, 14.x). `openspec/config.yaml` pide las capas `domain`, `application`, `infrastructure` y `shared`.
* **8.1 (l.54).** `OrdersRepository` es de dominio pero la tarea va como `[application]`.
* **13.4 (l.93).** "100 %" sin tamaño de muestra.
* **9.4 (l.65).** "Una consulta por conjunto" no tiene prueba que cuente consultas (el patrón está en ARCHITECTURE.md:199).
* **1.1 (l.7).** La migración debe usar `import type` (ARCHITECTURE.md:130).
* **Ninguna tarea lista rutas de archivo** (crear, modificar, borrar). Con agentes baratos y sin lista blanca de escritura, cada uno decide dónde escribir. Es el hallazgo de límites de archivo del estándar.
* **14.4 (l.102).** `pnpm check:full` incluye `test:flows` (Playwright, otra base) y necesita servicios arriba. Decirlo en la tarea.
* **Lo que está bien.** Los reviewers confirmaron que existen y coinciden con la tarea: `CATALOG_TABLES` (`http.ts:59`), el patrón de `stock-migrations.e2e-spec.ts` con `undoUntil` y `restoreMigrations`, `NS_ENQUEUE` (`inventory.rows.ts:108`), `existing()` y `findById` (`typeorm-stock-commands.repository.ts:39,55`), `failed()` (`typeorm-stock-processing.adapter.ts:227`), `StockCommandProcessor`, los timestamps de migración `1794900000001..3` (posteriores a `1794800000004`), la clave `EXPIRE` de 57 caracteres (cabe en `IdempotencyKey`, `stock-values.vo.ts:48`), y que `main.ts` no tiene `trust proxy`.

## Tabla por tarea

"Cabe" = un agente la termina en 2 horas solo con design.md, specs y código. "Build" = deja lint, pruebas y build pasando por sí sola. "Falla" = la verificación es un comando o prueba que puede fallar. "Parcial" cuenta como no en los totales de abajo solo si se indica. Se marca "(e2e)" cuando la verificación no la corre el hook.

| Tarea | Cabe | Build | Falla | Depende de |
| --- | --- | --- | --- | --- |
| 1.1 | sí | sí | no (manual) | ninguna |
| 1.2 | sí | sí | sí (e2e) | 1.1 |
| 1.3 | sí | sí | parcial (no puede fallar por lo nuevo) | 1.1 |
| 1.4 | sí | sí | parcial (no toca `main.ts`) | ninguna |
| 2.1 | sí (ajustada) | no (lint, spec l.125) | parcial (pasa trivial sin suscriptor de prueba) | tarea de pruebas e2e (B5) |
| 3.1 | sí | sí | sí | ninguna |
| 3.2 | sí | sí | sí | 3.1 |
| 3.3 | sí | sí | sí | 3.2; TTL de 5.1 (B7) |
| 3.4 | sí | sí | sí (solo reservas) | 3.1, 3.2 |
| 4.1 | sí | sí | parcial (caso de clave cruzada necesita 4.2) | 1.1, 3.4; 4.2 (posterior) |
| 4.2 | sí (justa) | sí | sí (e2e) | 3.4, 4.1 |
| 4.3 | sí (justa) | sí | sí (e2e) | 3.4; ajustes de 5.1 (posterior) |
| 4.4 | sí | no | sí | 4.5 y 4.7 (posteriores) |
| 4.5 | no | no (depende de 4.4) | parcial (depende de 4.7) | 4.4, 4.2, 4.3; 4.7 (posterior) |
| 4.6 | sí | no (depende de 4.4) | parcial (depende de 4.7) | 4.5; 4.7 (posterior) |
| 4.7 | no | sí | sí (e2e) | 4.4, 4.5, 4.6 |
| 5.1 | sí | sí | sí | 4.2, 4.3 |
| 5.2 | no (justa) | no (specs y módulo) | parcial | 5.1; 9.6 (posterior) |
| 5.3 | sí | sí | no | 5.1; cableado (B3) |
| 6.1 | sí | sí | sí | ninguna |
| 6.2 | sí | sí | sí | 6.1; fake de 6.3 (posterior) |
| 6.3 | sí | sí | sí (e2e) | 6.1, 6.2 |
| 7.1 | sí | sí | sí | ninguna |
| 7.2 | sí | sí | sí | 7.1 |
| 7.3 | sí | sí | sí | 7.2 |
| 7.4 | sí | sí | sí | 7.3 |
| 8.1 | no | sí | no (débil) | 7.x, 3.4, 5.1 |
| 8.2 | no | sí | sí | 8.1; 10.1 y 10.3 (posteriores) |
| 8.3 | sí | sí | sí | 7.3, 8.1 |
| 8.4 | sí (justa) | sí | sí | 7.3, 8.1 |
| 8.5 | sí | sí | sí | 7.4, 8.1 |
| 9.1 | no | no (9.2 incompleto) | sí (e2e) | 1.3, 8.1; 10.1 y 10.3 (posteriores) |
| 9.2 | sí | sí | sí (e2e) | 9.1 |
| 9.3 | sí (justa) | sí | sí (e2e) | 4.3, 5.3, 6.3 |
| 9.4 | sí | sí | sí (e2e) | 8.1 |
| 9.5 | sí | sí | sí | 8.1 |
| 9.6 | sí (absorbe cableado) | sí | parcial ("la API arranca" es manual) | 8.x, 9.x, 5.x |
| 10.1 | sí | sí | sí | ninguna |
| 10.2 | sí | sí | sí | 8.1; fake de 10.3 (posterior) |
| 10.3 | sí | sí | sí (e2e) | 10.1, 1.3 |
| 10.4 | no | sí | no (irrealizable como está) | 1.4; 12.1 (posterior) |
| 11.1 | sí | sí | sí | 4.2, 5.1, 7.2 |
| 11.2 | sí | sí | sí | 3.4, 8.5 |
| 11.3 | sí (justa) | sí | sí (e2e) | 2.1, 9.6, 11.1, 11.2, B5 |
| 12.1 | sí (justa) | sí | sí (e2e) | 10.4 (circular), 9.6 |
| 12.2 | no | sí | sí (e2e) | 9.6, 8.2 |
| 12.3 | sí | sí | sí (e2e) | 12.2 |
| 13.1 | sí (justa) | sí | sí (e2e) | 11.3, B5 |
| 13.2 | sí (justa) | sí | sí (e2e, plazo no definido) | 5.2, B5 |
| 13.3 | sí | sí | sí (e2e) | 9.1, 11.3 |
| 13.4 | sí | sí | sí (e2e) | 12.1, 12.2 |
| 13.5 | sí (justa) | sí | sí (e2e) | 12.3 |
| 13.6 | sí | sí | no | 13.1, B5 |
| 14.1 | sí | sí | no | todo lo anterior |
| 14.2 | sí | sí | no | 1.x |
| 14.3 | sí | sí | parcial (no valida el contenido) | todo lo anterior |
| 14.4 | sí | sí | sí | todo lo anterior |

### Cuántas tareas fallan cada comprobación (57 tareas)

* No caben en 2 horas: 7 (4.5, 4.7, 8.1, 8.2, 9.1, 10.4, 12.2). Dudosas: 5.2, 8.4, 9.3, 12.1, 11.3 y 13.1 a 13.5.
* No dejan lint, pruebas y build pasando por sí solas: 6 (2.1, 4.4, 4.5, 4.6, 5.2, 9.1).
* Verificación que no puede fallar: 7 (1.1, 5.3, 8.1, 10.4, 13.6, 14.1, 14.2). Otras 6 son parciales (1.3, 1.4, 2.1, 5.2, 9.6, 14.3).
* Verificación que no corre en el hook (e2e o contrato contra Postgres): más de 30 tareas (M1).

## Orden y paralelismo

**Tareas que necesitan algo que construye una posterior:** 4.1 (de 4.2), 4.4 (de 4.5 y 4.7), 4.5 y 4.6 (de 4.7), 3.3 y 4.3 (del token de 5.1), 5.2 (de 9.6 y del cableado), 6.2 (de 6.3), 8.1 y 8.2 (de 10.1 y 10.3), 9.1 (de 9.2 y de 10.x), 10.2 (de 10.3), 10.4 (de 12.1), 11.1 (de las clases de eventos del pedido), 11.3 y 13.x (de la infraestructura de pruebas, B5).

**Pueden correr a la vez sin tocar los mismos archivos**, siempre que ninguna corra e2e ni migraciones al mismo tiempo (comparten la base `clic_moda_test` y la de desarrollo):
* 1.1, 1.4 y 2.1. 1.3 también, pero edita `test/support/http.ts`, así que no a la vez que la tarea de B5.
* Las cadenas de dominio 3.x, 6.x, 7.x y 10.1 (carpetas distintas). 3.1 y 3.2 comparten `command-values.ts` e `ids.vo.ts`: van en serie.
* 9.4 y 9.5, después de 8.1.
* 11.1 y 11.2.
* 14.1, 14.2 y 14.3, después de todo lo demás.

**Deben ir en serie:**
* 4.1 a 4.7 (`inventory.rows.ts`, `InMemoryStockStore`, adaptador, fake y contrato).
* 7.2, 7.3 y 7.4 (la entidad `Order`).
* 9.1 y 9.2 (la misma clase).
* 12.1 a 12.3 (módulos y controladores).
* 5.2, 5.3, 9.6 y 11.1 (editan `inventory.module.ts` o `app.module.ts`).
* Todo lo que corre e2e o migraciones, y todo el bloque 13.
* Todos los commits comparten un solo árbol de trabajo y el hook corre lint, pruebas y build de todo: el hook de un agente ve los cambios sin confirmar de otro.

## Archivos leídos por los reviewers (resumen)

Todos los archivos de GoldfishContext se leyeron completos, salvo lo anotado en la tabla de Reviewer Status. Ningún reviewer falló, y ninguno hubo que reintentar. Los hallazgos que dependen de ARCHITECTURE.md (leído solo en parte por `egm-codebase-details`), de `test/identity/auth-login.e2e-spec.ts` (no leído por nadie), de `scripts/verify-projects.mjs` y de `tsconfig.build.json` completo son de menor confianza. En concreto: la afirmación de B1 sobre `nest build` se apoya en el lint con tipos y en la lectura de `exclude`, y el riesgo de M7 sobre el login no se comprobó con una prueba.
