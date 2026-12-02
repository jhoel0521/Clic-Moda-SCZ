# Design

## Context

La motivación está en `proposal.md` y el comportamiento en los specs de este change. Este design ya incorpora la revisión de la ronda 1 (ver «Decisiones tras la revisión», al final).

Términos. Un **par** es una unidad de una variante. El **carril** de una variante es su fila de comandos pendientes en `stock_commands`, que se procesa de uno en uno y por orden de `seq`. El **kardex** es el historial de movimientos (`stock_movements`). El **titular** de una reserva es `holder_ref`: el id del pedido, opaco para inventario. El **agente** es el agente de ventas por WhatsApp del bloque 2. Un **Live** es una transmisión en vivo en TikTok o Instagram, el canal donde el negocio vende. El **`ref`** identifica el enlace o la campaña de origen (por ejemplo, un Live); nunca identifica a una persona. «Bloque N» y «puerta de salida» se refieren a `openspec/ROADMAP.md`, sección «Plan de implementación por bloques»; este change es el Bloque 1.

Estado verificado en el código el 2026-12-01 (rutas relativas a `services/api/`):

- **Cola de stock.** `stock_commands` (migración `1794400000003`) tiene `seq` por identidad, `idempotency_key` única en toda la tabla (`src/shared/infrastructure/database/migrations/1794400000003-CreateStockCommands.ts:23`), `CK_stock_commands_type` limitado a `RECEIVE`, `WITHDRAW` y `ADJUST`, y columnas obligatorias `quantity`, `reason`, `operator` y `request_hash char(64)`. `type_code` es obligatorio y apunta a `movement_types` (migración `1794800000002`).
- **Procesamiento.** `TypeOrmStockProcessingAdapter` elige candidatos con `CANDIDATES` (el más antiguo de cada variante, por `seq`) y reclama con `CLAIM` (`src/inventory/infrastructure/persistence/typeorm-stock-processing.adapter.ts:31-43`). Ninguna de las dos consultas mira `type`. `toCommand` convierte la fila antes de contar el intento (`:88`). Después toma el candado `NS_PROCESS` por variante, lee `stock_levels ... FOR UPDATE`, decide con el `StockDecider` que recibe `processNext(decide, now)` (`src/inventory/application/ports/inventory.ports.ts:44`) y aplica. `StockDecider` es el tipo de esa función (en aplicación) y `StockPolicy.decide` (en dominio, junto con `StockDecision`) es quien la implementa.
- **Piezas atadas a `StockCommand`.** `ProcessedCommand.command`; `inTransaction`/`toCommand`, `reject`, `apply` y `movementFor` del adaptador; `failed()`, que relee la fila con `toCommand` (`:227-251`); `ProcessNextStockCommandUseCase` (llama a `toCommandResult`); `TypeOrmStockCommandsRepository.enqueue()`, `existing()` y `findById()`; y los fakes y el contrato de `src/inventory/testing/`. `parseCommandType` lanza un error con cualquier tipo nuevo.
- **La sentencia de stock que `SELL` no puede reutilizar.** `changeStock` hace `UPDATE stock_levels SET on_hand = on_hand + $2 ... WHERE variant_id = $1 AND on_hand + $2 >= reserved` (`typeorm-stock-processing.adapter.ts:196-197`) y lanza un error si no actualiza ninguna fila (`:201`). Con `on_hand = reserved = 1`, restar 1 da `0 >= 1`, falso: no sirve para vender el último par reservado.
- **`failed()`** marca `PROCESSING_FAILED` con `WHERE id = $1 AND status = 'PENDING'` (`:232`), fuera de una transacción y sin publicar nada.
- **Encolado.** `enqueue()` toma `pg_advisory_xact_lock(NS_ENQUEUE, hashtext(variante))` para que `seq` siga el orden de confirmación. `NS_ENQUEUE = 1` y `NS_PROCESS = 2` viven en `src/inventory/infrastructure/persistence/inventory.rows.ts:108-109`. `IdempotencyKey` admite `^[A-Za-z0-9._:-]{8,64}$`, así que las claves con `:` caben.
- **Stock.** `stock_levels` ya tiene `reserved` con `CHECK (reserved <= on_hand)` y `CHECK (reserved >= 0)`. `StockLevel.available` es `on_hand - reserved`, y `StockPolicy` ya rechaza un `ADJUST` por debajo de lo reservado con `BELOW_RESERVED` (`src/inventory/domain/stock-policy.ts`). Nada escribe `reserved` todavía.
- **Tipos de movimiento.** `SALE` («Venta», clase `WITHDRAW`) existe, pero es `system: false`: el Gerente puede renombrarlo y desactivarlo. Su código y su clase no cambian nunca y no se borra (lo garantizan triggers).
- **Eventos.** `EventOutbox.publish(manager, evento)` crea una entrega por cada fila de `event_subscribers` en ese momento (`src/shared/infrastructure/events/event-outbox.ts:25-28`). Las filas las inserta `EventDispatcher.dispatchOnce` con `registerSubscribers`, solo en cada pasada (`event-dispatcher.ts:49`). `onApplicationBootstrap` es síncrono (`:36`). Con `EVENT_DISPATCHER=off`, que es como corren las pruebas, la tabla queda vacía y un evento no genera entregas. Las entregas no se filtran por tipo. El despachador llama al suscriptor sin una transacción abierta (`event-dispatcher.ts:60`), así que cada suscriptor abre la suya. El despachador entrega por `available_at, e.seq` (`typeorm-event-deliveries.ts:37`), y una entrega que falla se reprograma con espera creciente (`src/shared/application/events/delivery-policy.ts:5`), así que pasa detrás de eventos posteriores. Tras 5 intentos queda en «necesita revisión».
- **Soporte de pruebas.** `startApp` compila e inicia el módulo sin pasar por `main.ts` (`test/support/http.ts:17-22`). `seedTokens` (`test/support/http.ts:33`) llama a `resetDatabase` en `:34`. `resetDatabase` se define en `test/support/identity.ts:19` y llama a `truncateAll` (`test/support/db.ts:12-19`), que vacía todas las tablas. `resetCatalog` vacía `event_subscribers` (`http.ts:59-61`). Después de eso, ningún evento crea entregas hasta la siguiente pasada del despachador. La configuración se valida al importar el módulo, así que cambiar `process.env` dentro de una prueba no llega a `ConfigService`: por eso `startApp` pasa a aceptar `startApp({ env, overrides, beforeInit })`: `env` sustituye el proveedor de configuración antes de compilar el módulo (por ejemplo `ORDER_SETTLE_WAIT_MS=0`); `overrides` es una lista de `{ token, useValue }` que sustituye proveedores (el `FakeClock` en `CLOCK`, la `SLEEP` de prueba, un suscriptor que falla para dejar una entrega en «necesita revisión», un repositorio de prueba); y `beforeInit` es un gancho que corre antes de `app.init()`. Una e2e suelta se corre con `pnpm --dir services/api test:e2e <archivo>`, sin `--`. `src/shared/infrastructure/events/event-dispatcher.spec.ts:125` no cambia, porque `onApplicationBootstrap` sigue síncrono.
- **Reloj.** `ClockPort` y `CLOCK` ya existen en `src/inventory/application/ports/inventory.ports.ts:23-26`, con `SystemClock` en `src/inventory/infrastructure/clock/` y `FakeClock` en `src/inventory/testing/fakes.ts`.
- **Otro contexto por un puerto.** `MediaReferencesPort` se define en la aplicación del contexto que lo usa y se implementa en `infrastructure/media`. `SqlVariantLookup` es una lectura SQL de solo lectura sobre tablas de otro contexto.
- **IP de la clienta.** `main.ts` no configura `trust proxy` y crea la app sin tipo de adaptador. El throttler solo está registrado en `identity` (`ThrottlerModule.forRoot(LOGIN_THROTTLER)`, `src/identity/identity.module.ts:43`). El navegador nunca llama a la API: el único `fetch` del cliente pide HTML a la propia tienda (`apps/shop/src/scripts/picker.ts:54`), y las llamadas a la API salen de `apiBase()` en el servidor de la tienda (`apps/shop/src/lib/api-server.ts`). Sin más configuración, `request.ip` es la IP de la tienda.
- **Errores HTTP.** `DomainErrorFilter` traduce por clase base (`ConflictError` a 409, `NotFoundError` a 404) y devuelve `error.code`, que cada clase fija (`src/shared/infrastructure/http/domain-error.filter.ts:15-22, 38-43`). Un `DomainError` sin clase base conocida responde 500 con su código y el mensaje «Error interno» (`:24-25` y `:32`). Las clases base de `src/shared/domain/errors/domain.error.ts` declaran `readonly code = '…'`, que infiere un tipo literal: una subclase con otro código no compila (TS2416). Una validación de Zod en el cuerpo de una ruta responde 400, no 422, y las pruebas existentes lo esperan así.
- **Roles.** `GERENTE`, `DESPACHO` y `ATENCION` (`identity/domain/value-objects/role.vo.ts`).
- **Catálogo.** «Publicado» es la constante `PUBLISHED` de `src/catalog/infrastructure/persistence/sql-public-catalog.reader.ts:16-17`. `SqlVariantHasMovements` bloquea el cambio de SKU si la variante tiene filas en `stock_commands`; desde este change una reserva también lo bloquea, y se acepta.
- **Pool.** `database.config.ts` no fija `poolSize` ni `extra`, y TypeORM pasa `poolSize` al pool solo si se configura (`typeorm/driver/postgres/PostgresDriver.js:1383`), así que valen los valores por defecto de `pg-pool` 3.14.0: como máximo 10 conexiones (`node_modules/.pnpm/pg-pool@3.14.0_pg@8.23.1/node_modules/pg-pool/index.js:89`) y, sin `connectionTimeoutMillis`, una espera sin límite por una conexión libre (`index.js:206` y `:250`). Hoy la única operación que retiene una conexión mientras pide otra es `countAttempt` del adaptador de procesamiento (`typeorm-stock-processing.adapter.ts:89` y `:98-104`): cuenta el intento en otra conexión dentro de la transacción abierta en `:64`. Corre en un único bucle (`StockCommandProcessor`), así que como mucho ocupa 2 conexiones a la vez.
- **Pruebas e2e.** `services/api/vitest.config.e2e.ts` no fija `testTimeout`, así que vale el de Vitest (5 s); una prueba que espera al barrido necesita su propio plazo. `test/support/test-db.ts` apaga `STOCK_QUEUE_WORKER` y `EVENT_DISPATCHER`.
- **Propósito de los specs vigentes.** Un delta no puede cambiar el propósito de un spec existente. Los de `stock-events` y `stock-command-queue` hablan solo de cambios de stock; se amplían a mano al archivar este change para incluir los eventos y comandos de reserva.

## Goals / Non-Goals

**Goals:**
- Una sola fila de espera por variante decide reservas y movimientos, sin duplicar el reclamo, los reintentos ni el orden.
- Máquinas de estado literales para la reserva y el pedido, con su decisión en funciones puras del dominio. El pedido decide con el estado real de sus reservas, con una regla por cada estado y situación de sus líneas, y no con el contenido de cada evento.
- Quien crea un pedido o confirma un pago sabe el resultado en la misma petición en el caso normal.
- Ninguna entrega repetida, fuera de orden o tardía deja un par retenido, vende dos veces una línea ni mueve un pedido dos veces.

**Non-Goals:**
- Congelar a mano y prorrogar una reserva (pasan a `admin-orders-crm`).
- Filtrar entregas por tipo de evento en el motor de eventos (cada suscriptor ignora lo que no maneja).
- Un aviso en proceso para despertar al despachador y a la cola.
- Más de una instancia de la API: el límite por IP vive en memoria.
- Purga de eventos ejecutados.

## Decisions

### D1. Tres contextos que se hablan por puertos y eventos

- `inventory` se amplía: reserva (`stock_reservations`), cuatro comandos nuevos en la misma cola, `ReservationPolicy`, eventos de reserva, barrido y un suscriptor de los eventos del pedido.
- `orders` es nuevo: pedido con líneas y su máquina de estados, carrito con código y `ref`, y la conciliación del pedido con sus reservas.
- `customers` es nuevo y pequeño: la clienta por teléfono. Va aparte porque el canal del bloque 2 la necesita sin depender de pedidos.
- Ningún contexto importa código de otro fuera de un adaptador de infraestructura (patrón `MediaReferencesPort`). Las lecturas cruzadas son SQL de solo lectura (patrón `SqlVariantLookup`). Lo demás viaja por eventos, y cada lado valida con su propio lector la forma del evento que consume.
- Dependencias entre módulos: `orders` importa `InventoryModule` (que exporta solo los casos de uso `FreezeHolderReservationsUseCase` y `ListHolderReservationsUseCase`, ver D3; `EnqueueReservationCommandUseCase` y `SweepDueReservationsUseCase` quedan dentro de `inventory`) y `CustomersModule` (que exporta `RegisterCustomerUseCase` y `FindCustomerUseCase`). Ni `inventory` ni `customers` importan `orders`, así que no hay ciclo.

*Alternativa descartada:* un solo contexto `sales` con reserva y pedido. Mezcla la regla de stock con la del pedido y obliga a que el pedido conozca `stock_levels`.

### D2. Reservar es un comando más de la cola de stock

Se cumple `ARCHITECTURE.md` §12 («reutiliza este patrón»). Tipos nuevos en `stock_commands.type`: `RESERVE`, `RELEASE`, `EXPIRE` y `SELL`.

- **Esquema.** Se amplía `CK_stock_commands_type` y se agregan `reservation_id uuid`, `holder_ref varchar(64)` y `line_no smallint`. Un CHECK exige `reservation_id` no nulo exactamente en los cuatro tipos nuevos. Otro exige `holder_ref` y `line_no` no nulos en `RESERVE` y `SELL`, y nulos en los demás tipos: `RELEASE` y `EXPIRE` toman el titular y la línea de la fila de la reserva. Así todo comando de reserva que puede publicar algo lleva titular y línea, también un `SELL` sin fila. `type_code` pasa a aceptar nulos (`DROP NOT NULL`) y un CHECK lo exige nulo exactamente en `RESERVE`, `RELEASE` y `EXPIRE`, porque no son movimientos del kardex. `SELL` usa `type_code = 'SALE'` y su movimiento se guarda con `type = 'WITHDRAW'`, así `stock_movements` y sus CHECK no cambian.
- **Columnas obligatorias compartidas.** `quantity` lleva las unidades que pide el evento (en `EXPIRE`, las de la fila). Solo `RESERVE` las usa para decidir: `RELEASE`, `EXPIRE` y `SELL` toman siempre las unidades de la fila de la reserva, no las del comando. `reason` lleva un texto fijo: «Reserva», «Liberación de reserva», «Vencimiento de reserva» o «Venta pedido N», con el número del pedido. `operator` lleva `system:orders` (reservar y liberar), `system:sweeper` (vencer) o el id de la persona que confirmó el pago (vender; es el `confirmedBy` de `order.payment_confirmed`). `request_hash` es `sha256` de la clave de idempotencia, las unidades y la variante. Como el vencimiento ya va dentro de la clave de `EXPIRE`, no necesita columna.
- **Un carril, dos decisiones.** `CANDIDATES` y `CLAIM` no cambian. Después de reclamar, el adaptador despacha por tipo: los tres de siempre siguen por `StockPolicy.decide` sin cambios; los cuatro nuevos van a `ReservationCommandHandler`, en la misma transacción, que lee `stock_levels ... FOR UPDATE`, la reserva por id `FOR UPDATE` y, para `RESERVE`, si el titular ya tiene otra reserva `ACTIVE`, `FROZEN` o `SOLD` en esa línea. El manejador se parte en una función por tipo, de 25 líneas como máximo.
- **Firmas.** Los tipos de la decisión van en `inventory/domain`, igual que `StockDecision`, porque el dominio no puede importar de aplicación: `ReservationDecision`, `ReservationState = { reservation: StockReservation | null; lineHeld: boolean; level: StockLevel }` y `ReservationSettings = { ttlSeconds, confirmHoldSeconds }`. En `inventory/application/ports/inventory.ports.ts` quedan el alias del decisor y el token `RESERVATION_SETTINGS`:
  - `processNext(deciders: { stock: StockDecider; reservation: ReservationDecider }, now: Date): Promise<ProcessedCommand | null>`.
  - `type ReservationDecider = (command: ReservationCommand, state: ReservationState, now: Date, settings: ReservationSettings) => ReservationDecision`. `ReservationPolicy.decide` (dominio) lo implementa y es el que se pasa como decisor. El TTL llega por `settings`, no por el reloj.
  - `ProcessedCommand` pasa a ser una unión por `kind`: `{ kind: 'MOVEMENT'; command: StockCommand; movement: StockMovement | null; outcome: ProcessOutcome }` (la forma de hoy) o `{ kind: 'RESERVATION'; command: ReservationCommand; reservation: StockReservation | null; outcome: ProcessOutcome }`, donde `reservation` es la fila tal como quedó (nula si el comando no tocó ninguna). `failed()` relee la fila del comando y la convierte según su tipo.
  - `ProcessNextStockCommandUseCase.execute()` devuelve `ProcessedResult | null` con la misma unión: `{ kind: 'MOVEMENT'; command: StockCommandResult; outcome }` (hoy sin `kind`) o `{ kind: 'RESERVATION'; command: ReservationCommandResult; outcome }`, con `ReservationCommandResult = { id, type, reservationId, status, rejectReason }`. `StockCommandProcessor` solo mira si hubo resultado para decidir si duerme.
- **`CommandType` no se amplía.** Es la clase de los tipos de movimiento y lo que acepta `POST /inventory/commands`. Los tipos nuevos son una unión aparte (`ReservationCommandType`) y una entidad aparte (`ReservationCommand`) que comparte tabla. `findById` filtra `type IN ('RECEIVE','WITHDRAW','ADJUST')`: un id de comando de reserva responde no encontrado. `existing()` responde conflicto si la clave ya la usa un comando del otro grupo, en vez de fallar al convertir la fila. `queueStats` cuenta todos los pendientes, de los dos grupos.
- **Encolado.** `ReservationCommandsRepository.enqueueAll(comandos)` encola todos los comandos de una entrega en una sola transacción. Toma el candado `NS_ENQUEUE` de cada variante, en orden de id de variante para no bloquearse con otro encolado, y conserva el orden recibido, así que en un mismo carril los `RELEASE` quedan antes que los `RESERVE`. Si la transacción cae, la entrega se repite y las claves evitan duplicados. `EnqueueReservationCommandUseCase` lo usa solo inventario y no se exporta.
- **Claves de idempotencia:** `RESERVE:<reserva>`, `RELEASE:<reserva>`, `SELL:<reserva>` y `EXPIRE:<reserva>:<vencimiento en epoch ms>`. La generación 0 de un vencimiento no lleva sufijo; las siguientes (D4) agregan `:<n>`. La clave de `EXPIRE` mide 58 caracteres más los dígitos de `n` (7 del prefijo, 36 del id, 13 del epoch y dos separadores): con `n` de hasta 6 dígitos mide 64 y cabe en `varchar(64)`. A una generación cada 10 minutos, 4 dígitos alcanzan para unos 69 días. El vencimiento entra en la clave por una carrera concreta. Congelar exige que la reserva no haya vencido según el `ahora` de «Confirmar pago», que se toma al empezar la petición; el barrido usa su propio `ahora`. Si el barrido encola el `EXPIRE` del vencimiento original justo cuando vence y la confirmación, con un `ahora` un poco anterior, congela antes de que la cola lo procese, ese `EXPIRE` queda `NOT_DUE` (la reserva está `FROZEN` y no vence). Al terminar el congelamiento la reserva tiene otro vencimiento, y su `EXPIRE` necesita otra clave; con la misma, la clave ya usada impediría encolarlo y el par quedaría retenido. Fuera de esa carrera, una reserva congelada nunca tuvo un `EXPIRE`.
- **Decisión pura y sentencias.** `ReservationPolicy.decide` devuelve el estado siguiente de la reserva, las variaciones de `reserved` y `on_hand`, el motivo del comando si se rechaza y el hecho a publicar (o ninguno). El adaptador aplica con actualizaciones condicionales y guarda lo que la política decidió. Antes de reservar crea la fila de `stock_levels` si falta, como `changeStock`. Cada tipo tiene su propia actualización de `stock_levels`, y la condición es la garantía de que el disponible nunca queda negativo:
  - `RESERVE`: suma `u` a `reserved` solo si `on_hand - reserved >= u`.
  - `RELEASE` y `EXPIRE`: restan `u` de `reserved` solo si `reserved >= u`.
  - `SELL`: resta `u` de `on_hand` y de `reserved` en la misma actualización, solo si `reserved >= u`, y devuelve los valores resultantes para el saldo del movimiento. No reutiliza `changeStock`, cuya condición falla con el último par reservado (ver Context).
- **Efecto de cada comando** (todo o nada en su transacción):

| Comando | Reserva encontrada | Resultado | Comando | Evento |
|---|---|---|---|---|
| `RESERVE` | ninguna, la línea libre, `unidades <= disponible` | crea `ACTIVE`, `expires_at = ahora + TTL`, `reserved += u` | `APPLIED` | `reservation.activated` |
| `RESERVE` | ninguna, la línea libre, `unidades > disponible` | crea `REJECTED` con `reject_reason = INSUFFICIENT_STOCK` | `REJECTED` `INSUFFICIENT_STOCK` | `reservation.rejected` |
| `RESERVE` | ninguna, y el titular ya tiene otra `ACTIVE`, `FROZEN` o `SOLD` en esa línea | crea `REJECTED` con `reject_reason = LINE_ALREADY_HELD` | `REJECTED` `LINE_ALREADY_HELD` | `reservation.rejected` |
| `RESERVE` | ya existe (por ejemplo, la fila de un cierre previo) | sin cambio | `REJECTED` `NOT_APPLICABLE` | ninguno |
| `RELEASE` | `ACTIVE` o `FROZEN` | `RELEASED`, `reserved -= u` | `APPLIED` | `reservation.released` |
| `RELEASE` | ninguna | crea `RELEASED` con 0 unidades (cierre previo) | `APPLIED` | ninguno |
| `RELEASE` | `SOLD`, `RELEASED`, `EXPIRED` o `REJECTED` | sin cambio | `REJECTED` `NOT_APPLICABLE` | ninguno |
| `EXPIRE` | `ACTIVE` con `expires_at <= ahora`, o `FROZEN` con `frozen_until <= ahora` | `EXPIRED`, `reserved -= u` | `APPLIED` | `reservation.expired` |
| `EXPIRE` | `ACTIVE` o `FROZEN` que aún no vence | sin cambio de estado; anota el intento de vencimiento en la fila (D4) | `REJECTED` `NOT_DUE` | ninguno |
| `EXPIRE` | `SOLD`, `RELEASED`, `EXPIRED`, `REJECTED` o ninguna | sin cambio | `REJECTED` `NOT_APPLICABLE` | ninguno |
| `SELL` | `ACTIVE` o `FROZEN`, aunque su hora ya haya pasado | `SOLD`, `on_hand -= u` y `reserved -= u`, movimiento `WITHDRAW`/`SALE` con `balance_after` | `APPLIED` | `stock.applied` y `reservation.sold` |
| `SELL` | `SOLD` (venta repetida) | sin cambio | `REJECTED` `NOT_APPLICABLE` | ninguno |
| `SELL` | `RELEASED`, `EXPIRED`, `REJECTED` o ninguna | sin cambio | `REJECTED` `NOT_APPLICABLE` | `reservation.sale_rejected` |

  `RejectReason` suma `NOT_APPLICABLE`, `NOT_DUE` y `LINE_ALREADY_HELD`. Los comandos de movimiento siguen sin publicar al rechazarse. De los comandos de reserva, publican al rechazarse solo `RESERVE` (por stock insuficiente o línea ocupada) y `SELL` sobre una reserva `RELEASED`, `EXPIRED`, `REJECTED` o inexistente, porque el pedido espera esa respuesta. Un `SELL` sobre una reserva `SOLD` (venta repetida) no publica.
- **Una actualización de stock sin efecto es un error.** Si la actualización de `stock_levels` de un `RELEASE`, un `EXPIRE` o un `SELL` no cambia ninguna fila (su condición no se cumple), el manejador lanza un error: la transacción se deshace, el comando se reintenta y, agotado, queda `PROCESSING_FAILED`. No ocurre si `reserved` es coherente con las reservas vivas.
- **Qué conservan las filas cerradas.** Una fila `REJECTED` guarda las unidades pedidas, `expires_at` y `frozen_until` nulos y su `reject_reason`. Una `RELEASED`, `EXPIRED` o `SOLD` conserva sus unidades, `expires_at` y `frozen_until` como estaban, como historia; solo la de cierre previo tiene 0 unidades y fechas nulas.
- **Vender contra vencer.** `SELL` vende una reserva `ACTIVE` o `FROZEN` aunque su hora ya haya pasado y el barrido todavía no la haya procesado: gana el primer comando del carril. Si el `EXPIRE` llega antes, la reserva ya es `EXPIRED` y la venta se rechaza.
- **Línea ocupada.** El índice único parcial `stock_reservations (holder_ref, line_no) WHERE status IN ('ACTIVE','FROZEN','SOLD')` (D12) es la protección de base contra vender dos veces la misma línea de un pedido. El manejador lo consulta antes de insertar y decide `LINE_ALREADY_HELD`, de modo que el índice nunca dispara un error, que se tomaría por fallo transitorio y agotaría los reintentos.
- **Cierre previo.** El despachador entrega en orden de publicación, salvo cuando una entrega falla y se reprograma: entonces pasa detrás de eventos posteriores (`typeorm-event-deliveries.ts:37`). Así, un `order.placed` que falló una vez puede entregarse después del `order.cancelled` del mismo pedido, y el `RELEASE` llega antes que su `RESERVE`. El `RELEASE` deja la reserva cerrada como `RELEASED` con 0 unidades (`holder_ref` y `line_no` nulos, porque `RELEASE` no los lleva) y su comando queda `APPLIED`, porque tuvo efecto. La fila se inserta solo si no existe una con ese id. El `RESERVE` que llega después la encuentra y no aparta nada. Como no tiene titular, la lectura por titular del pedido no la ve: la línea sigue sin fila, y eso no cambia nada, porque solo ocurre con reservas que el pedido ya dejó. Sin esto, el `RESERVE` tardío apartaría un par que nadie libera hasta que vence.
- **Reintentos agotados.** `failed()` pasa a correr en una transacción (`dataSource.transaction`) y conserva la guarda `WHERE status = 'PENDING'`. Todo lo demás depende de esa guarda: solo si el cambio del comando a `REJECTED` afectó una fila, en esa misma transacción, para `RESERVE` guarda la reserva `REJECTED` con `reject_reason = PROCESSING_FAILED` (la fila se inserta solo si no existe: puede existir la de un cierre previo, y entonces no se toca) y publica `reservation.rejected` con ese motivo; para `SELL`, marca `sale_failed = true` en la fila de la reserva, si la fila existe (en un pedido `CONFIRMING` siempre existe, porque se congeló), y publica `reservation.sale_rejected` con motivo `PROCESSING_FAILED`. La venta fallida queda así como estado de la reserva, que el pedido lee al conciliar (D6); el evento es solo el aviso. Si la guarda no afectó ninguna fila (otro proceso ya resolvió el comando), no guarda ni publica nada. `RELEASE` y `EXPIRE` agotados no publican: el barrido vuelve a encolar el vencimiento sin límite de generaciones (D4), así que la reserva se libera sola cuando se corrige la causa, y `overdueReservations` la cuenta mientras tanto.
- **La fila de la reserva** se escribe al procesar `RESERVE` (o el `RELEASE` de un cierre previo). Estados guardados: `ACTIVE`, `FROZEN`, `SOLD`, `RELEASED`, `EXPIRED` y `REJECTED`. El estado «solicitada» del diagrama es el comando `RESERVE` pendiente. Guarda `holder_ref`, `line_no`, `variant_id`, `units`, `expires_at`, `frozen_until`, `reject_reason` (el motivo del rechazo, solo en `REJECTED`: `INSUFFICIENT_STOCK`, `LINE_ALREADY_HELD` o `PROCESSING_FAILED`), `sale_failed` (si un `SELL` de esta reserva agotó sus reintentos) y fechas. El pedido lee estas columnas por titular para conciliar (D3 y D6).
- **Eventos de reserva.** `aggregateId` es el id de la reserva. Llevan reserva, `holderRef`, `lineNo`, variante, unidades, estado resultante, disponible resultante, motivo (si es un rechazo) y hora. No llevan datos de personas. Para el pedido son solo avisos: no decide con su contenido, sino con el estado de las reservas que lee al recibirlos (D6). Un `reservation.sale_rejected` de un `SELL` sin fila (del manejador o de `failed()`) lleva el titular y la línea del comando, `status: null` (no hay reserva) y el disponible de la variante en ese momento. Cada evento se guarda con `EventOutbox` en la misma transacción que el cambio de la reserva y del stock.

*Alternativa descartada 1:* reservar con una escritura transaccional directa (un `UPDATE stock_levels ... WHERE on_hand - reserved >= u` en la petición). Es más rápida, pero abre un segundo camino de escritura sobre `stock_levels` que compite con la cola: una salida en cola y una reserva directa se cruzan sin orden de llegada común, y §12 pide reutilizar el patrón. *Alternativa descartada 2:* una cola separada para reservas. Duplica el reclamo, los reintentos y el orden, y deja dos filas de espera para la misma variante sin orden entre ellas. *Alternativa descartada 3:* relacionar los hechos solo por `reservationId`, sin `holder_ref` ni `line_no` en inventario. Es más simple, pero pierde la protección de base contra vender dos veces una línea.

### D3. El congelamiento de «Confirmar pago» es una escritura directa

Congelar no cambia unidades, así que no hace fila. Es un UPDATE condicional sobre `stock_reservations` que compite sin riesgo con `EXPIRE`, porque el manejador de `EXPIRE` lee la fila `FOR UPDATE` y decide con el estado ya confirmado. En este change solo congela «Confirmar pago»: protege una venta de varias líneas para que no pierda una línea contra un `EXPIRE` en el segundo que pasa entre confirmar y vender, y detecta una reserva vencida que el barrido aún no procesó.

- **Congelar:** `ACTIVE` con `expires_at > ahora` pasa a `FROZEN` con `frozen_until = ahora + RESERVATION_CONFIRM_HOLD_SECONDS` (900 s por defecto). Una reserva ya `FROZEN` con `frozen_until > ahora` cuenta como congelada y su plazo no se mueve, así que una confirmación repetida no toma por error el camino del pago tardío. Exigir `expires_at > ahora` y `frozen_until > ahora` impide revivir una reserva vencida que el barrido aún no procesó.
- **Todas o ninguna:** una lista vacía devuelve `true` sin cambiar nada. Los ids repetidos se tratan una vez. Se bloquean `FOR UPDATE`, en orden de id, las reservas pedidas (las vigentes de las líneas no vendidas). Si algún id no tiene fila, es de otro titular o no cumple la regla de arriba (por ejemplo, está `SOLD` o `RELEASED`), no se cambia ninguna y se devuelve `false`.
- **Plazo corto.** El congelamiento dura lo que tarda la venta. Por la tabla de conciliación de D6, una reserva vencida en un pedido `CONFIRMING` lo lleva a `EXPIRED` con `SALE_NOT_APPLIED`, así que este plazo es el límite del estado `CONFIRMING` mientras alguna reserva siga viva. Si las ventas ya se aplicaron y su aviso se perdió, lo resuelve la conciliación periódica (D6). El tope de 24 horas llegará con el congelamiento manual en `admin-orders-crm`.
- Congelar cambia el vencimiento, así que pone en 0 `expire_attempts` y en nulo `expire_retry_at` (D4).
- No existe «descongelar»: una reserva `FROZEN` termina por `SELL` o `RELEASE` en cualquier momento, o por `EXPIRE` al pasar `frozen_until`.
- **Puerto en `orders`:** `OrderReservationsPort` (`orders/application/ports`):
  - `listByHolder(holderRef: string): Promise<ReservationSnapshot[]>`: todas las reservas del titular en una sola lectura, vigentes o de intentos anteriores. `ReservationSnapshot = { reservationId, lineNo, status, rejectReason, expiresAt, frozenUntil, saleFailed }` es un tipo de `orders/domain`, porque la función pura `reconcile` del pedido lo recibe. Una reserva sin fila todavía (su `RESERVE` sigue pendiente) no aparece, ni la fila de un cierre previo, que no tiene titular.
  - `freezeAll(holderRef: string, reservationIds: string[], now: Date): Promise<boolean>`: congela todas o ninguna, con las reglas de arriba.
  
  Lo implementa `InventoryOrderReservationsAdapter` (`orders/infrastructure/inventory`) sobre dos casos de uso de aplicación que `InventoryModule` exporta: `FreezeHolderReservationsUseCase` (congela las reservas de un titular con el plazo de `RESERVATION_SETTINGS`, que solo inventario conoce) y `ListHolderReservationsUseCase` (lee las reservas de un titular por el índice de `holder_ref`). El adaptador no usa el repositorio de `inventory`, que no se exporta.

*Alternativa descartada:* un comando `FREEZE` en la cola. Agrega latencia y un viaje de ida y vuelta por eventos a una acción que la persona espera ver al instante, sin proteger ninguna unidad.

### D4. Barrido de reservas vencidas

`ReservationSweeper` (`inventory/infrastructure/queue`) sigue el patrón de `StockCommandProcessor`. Cada `RESERVATION_SWEEP_MS` (por defecto 15000; la configuración rechaza más de 30000) llama a `SweepDueReservationsUseCase` y espera con la ayuda `SLEEP` (D7).

**Generaciones.** Un vencimiento es el par (reserva, hora de vencimiento): `expires_at` si la reserva está `ACTIVE`, `frozen_until` si está `FROZEN`. Su primer `EXPIRE` es la generación 0 y su clave no lleva sufijo (`EXPIRE:<reserva>:<epoch>`). Las siguientes llevan `:<n>` (`EXPIRE:<reserva>:<epoch>:<n>`). «El último `EXPIRE`» de una reserva es el de mayor `seq` entre los de esa reserva y ese vencimiento.

`SweepDueReservationsUseCase`:
**Estado del vencimiento en la fila.** `stock_reservations` guarda `expire_attempts` (la generación del próximo `EXPIRE` de su vencimiento actual; 0 al crearse y al congelarse) y `expire_retry_at` (desde cuándo puede encolarse; nulo si ya puede). Cuando un `EXPIRE` de generación n queda `NOT_DUE`, el manejador, en su transacción, pone `expire_attempts = n + 1` y `expire_retry_at` = la hora de resolución si n + 1 es 1, 2 o 3, o esa hora más 600 s desde la 4. `failed()` hace lo mismo cuando un `EXPIRE` agota sus reintentos. Así `findDue` no lee claves ni busca el último comando.

1. Pide `findDue(ahora, 100)`. La consulta toma las reservas vencidas (`ACTIVE` con `expires_at <= ahora`, `FROZEN` con `frozen_until <= ahora`) con `expire_retry_at` nulo o `<= ahora` y sin un `EXPIRE` `PENDING` (por el índice de `reservation_id`), ordenadas por su hora de vencimiento:
   - devuelve la generación `expire_attempts`: 0 la primera vez; 1, 2 y 3 en la pasada siguiente a cada `NOT_DUE` o fallo; desde la 4, cuando pasaron 10 minutos o más desde el anterior. Sin límite de generaciones.
   
   Devuelve hasta 100 `DueReservation = { reservationId, variantId, units, dueAt, generation }`, con la generación a encolar. Las que espera no ocupan el lote, así que una vencida nueva entra en la pasada siguiente. Un `EXPIRE` `APPLIED`, o `REJECTED` con `NOT_APPLICABLE`, deja la reserva en un estado final, que no está vencida: no vuelve a aparecer.
2. Encola cada `EXPIRE` con `ReservationCommandsRepository.enqueueAll`, una reserva por llamada. Un error al encolar una reserva no detiene la pasada: el caso de uso pone `expire_retry_at = ahora + 600 s` en esa reserva con `StockReservationsRepository.deferExpiry` (así cien reservas cuyo encolado falla siempre no tapan a las demás), y lo devuelve en su resultado, `{ created, failed: [{ reservationId, error }] }`, y `ReservationSweeper` lo registra con la reserva (la aplicación no registra; lo hace la infraestructura). Una clave que ya existía no crea comando.
3. El error de una generación fallida lo registra `failed()` del adaptador de procesamiento, al agotar los reintentos de un `EXPIRE`: conoce el comando y lee la generación de su clave (0 si no tiene sufijo), y en la misma transacción actualiza `expire_attempts` y `expire_retry_at`. Así, cuando se corrige la causa, la reserva se libera sola, sin intervenir la base a mano.

Un `NOT_DUE` con la reserva todavía vencida solo ocurre si el reloj del procesador va atrás del barrido; por eso sigue el mismo ritmo que un fallo y no reencola en cada pasada.

**Sin esperar cuando hay trabajo.** Si una pasada crea 100 comandos `EXPIRE` nuevos, la siguiente corre de inmediato, igual que `StockCommandProcessor`, que no duerme cuando trabajó. El lote lleno se cuenta por comandos creados: no cuentan las filas leídas, ni una clave que ya existía, ni una reserva cuyo encolado falló. Una pasada que crea menos de 100 pide a `SLEEP` una pausa de `RESERVATION_SWEEP_MS`. Si la pasada entera falla (por ejemplo, la consulta), `ReservationSweeper` registra el error y espera su periodo. El reloj solo encola; nunca cambia un estado. `RESERVATION_SWEEPER=off` lo apaga, y con él la conciliación periódica de pedidos (D6). Peor caso para una reserva: un periodo de barrido (como mucho 30 s) más el tiempo de encolar las anteriores en lotes seguidos y la espera de la cola, así que el par vuelve en menos de 60 s también con cientos de vencidas a la vez. La e2e de la puerta mide ese peor caso permitido: `RESERVATION_SWEEP_MS=30000`, `RESERVATION_TTL_SECONDS=1`, la cola encendida y un `testTimeout` propio de 90 s, y comprueba que el par vuelve en 60 s o menos desde el vencimiento. Esa prueba mide solo el disponible de la variante, no el estado del pedido, así que el TTL de 1 s no compite con la latencia de la respuesta. Las pruebas que vencen un pedido ya apartado usan el reloj inyectado, no un TTL corto.

**Vigilancia.** El estado de la cola (`GET /inventory/queue`) suma `overdueReservations`: las reservas `ACTIVE` o `FROZEN` vencidas hace 60 s o más (hora de vencimiento `<= ahora - 60 s`), más las `ACTIVE` o `FROZEN` cuyo `RELEASE` quedó `REJECTED` con `PROCESSING_FAILED`. Inventario no conoce el estado de los pedidos, así que mide la retención por sus propios comandos. El número lo ve todo el personal que ya ve el estado de la cola (Gerente, Despacho y Atención, `inventory.controller.ts:82`); el registro de la API tiene un error por cada generación fallida con la reserva afectada.

*Alternativa descartada:* vencer en la lectura (tratar como libre una reserva con `expires_at` pasado). Haría que el disponible dependa de la hora de la consulta y no del estado guardado, y el roadmap pide vencimientos persistidos.

### D5. Máquina de la reserva

```
                                RESERVE pendiente ("solicitada")
                                                |
                           u <= disponible      |  u > disponible, línea ya ocupada, o reintentos agotados
                        +-----------------------+--------------------------------------+
                        |                                                              |
                        v                                                              v
                      ACTIVE -- congelar (Confirmar pago) --> FROZEN               REJECTED
                      | ^  |                                  | ^  |
                      +-+  |                                  +-+  |
 EXPIRE aún no vence:      |                                       | congelar otra vez, o EXPIRE
 sin cambio (NOT_DUE)      |                                       | aún no vence: sin cambio
                           |                                       |
                           |                                       |
                           +--------------------+------------------+
                                                | desde ACTIVE o FROZEN
                           +--------------------+------------------+
                           | SELL               | RELEASE          | EXPIRE vencido
                           v                    v                  v
                         SOLD               RELEASED            EXPIRED
                                                ^
                                                | RELEASE sin fila: cierre previo con 0 unidades

```

`REJECTED`, `SOLD`, `RELEASED` y `EXPIRED` son finales: cualquier comando que llegue a ellos los deja sin cambio, y un `RESERVE` que encuentra una fila ya existente tampoco la cambia; esas filas de la tabla no tienen flecha. `ACTIVE` vence al pasar `expires_at`; `FROZEN`, al pasar `frozen_until`.

| Acción | Estado al que llega | Estado en que lo deja | Qué decide por dentro |
|---|---|---|---|
| `RESERVE` | (sin fila) | `ACTIVE` | línea libre y `u <= on_hand - reserved` con la fila del nivel bloqueada |
| `RESERVE` | (sin fila) | `REJECTED` | `u > disponible` (`INSUFFICIENT_STOCK`) o línea ocupada (`LINE_ALREADY_HELD`) |
| `RESERVE` agotado (`failed()`) | (sin fila) | `REJECTED` | reintentos agotados: inserta la fila con `PROCESSING_FAILED` si no existe; una fila de cierre previo no cambia |
| `RESERVE` | cualquier fila | sin cambio | la reserva ya existe: no aparta dos veces |
| congelar | `ACTIVE` | `FROZEN` | `expires_at > ahora`; fija `frozen_until` |
| congelar | `FROZEN` | `FROZEN` (sin cambio) | `frozen_until > ahora`: éxito sin mover el plazo |
| `SELL` | `ACTIVE`, `FROZEN` | `SOLD` | baja `on_hand` y `reserved`; escribe el movimiento |
| `RELEASE` | `ACTIVE`, `FROZEN` | `RELEASED` | baja `reserved` |
| `RELEASE` | (sin fila) | `RELEASED` | cierre previo con 0 unidades |
| `EXPIRE` | `ACTIVE`, `FROZEN` | `EXPIRED` | `expires_at` o `frozen_until` ya pasó |
| `EXPIRE` | `ACTIVE`, `FROZEN` | sin cambio | todavía no vence (`NOT_DUE`) |
| `EXPIRE` | (sin fila) | sin fila | `NOT_APPLICABLE`; no publica |
| `SELL` | (sin fila) | sin fila | `NOT_APPLICABLE`; publica `reservation.sale_rejected` con el titular y la línea del comando |
| `SELL` | `RELEASED`, `EXPIRED`, `REJECTED` | sin cambio | `NOT_APPLICABLE`; publica `reservation.sale_rejected` |
| `SELL` | `SOLD` | sin cambio | venta repetida: `NOT_APPLICABLE`; no publica |
| congelar | cualquier otro caso (sin fila, otro titular, `ACTIVE` vencida, `FROZEN` con el plazo pasado, finales) | sin cambio | `freezeAll` devuelve `false` y no congela ninguna |
| cualquiera | `SOLD`, `RELEASED`, `EXPIRED`, `REJECTED` | sin cambio | los finales no se reabren |

La carrera entre vender y vencer la resuelve el carril: el comando que llega primero gana y el otro encuentra un estado final.

*Alternativa descartada:* un estado «vencida pendiente» que el barrido marque antes de encolar. Agrega un estado y una escritura fuera de la cola sin proteger nada que el carril no proteja ya.

### D6. Máquina del pedido

Dominio puro en `orders/domain` (`Order`, `OrderLine`, `OrderStatus`). Estados: `RESERVING` (apartando), `RESERVED` (apartado), `CONFIRMING` (vendiendo), `PAID` (pago confirmado), `CANCELLED` (cancelado), `EXPIRED` (vencido) y `REJECTED` (rechazado). Estables: `RESERVED`, `PAID`, `CANCELLED`, `EXPIRED` y `REJECTED`. De tránsito: `RESERVING` y `CONFIRMING`, en los que el pedido espera la respuesta del stock. Finales: `PAID`, `CANCELLED` y `REJECTED`. `EXPIRED` no es final, porque un pago tardío lo reabre. `REJECTED` es el pedido que no se pudo apartar.

**Líneas.** Cada línea guarda su `lineNo`, su `reservationId` vigente y el estado de esa reserva desde el punto de vista del pedido: `REQUESTED`, `ACTIVE`, `SOLD`, `RELEASED`, `EXPIRED` o `REJECTED` (con el motivo del rechazo). Una reserva congelada figura `ACTIVE` en la línea; la respuesta HTTP muestra el estado real de la reserva, leído con `listByHolder`.

- «Línea no vendida» es una línea que no está `SOLD`, se mire en el estado que se mire el pedido. Los conjuntos «a reservar», «a congelar» y «a vender» se calculan sobre las líneas no vendidas.
- El estado de una línea solo avanza: `REQUESTED`, después `ACTIVE`, después `RELEASED`, `EXPIRED` o `REJECTED`. Desde `REQUESTED` puede saltar directo a cualquiera de los otros, y a `SOLD` se llega desde cualquiera. `SOLD` nunca retrocede.
- La única excepción es el intento nuevo (pago tardío): da un `reservationId` nuevo a cada línea no vendida y la deja `REQUESTED`.

**Las reservas avisan; el pedido lee.** Un evento `reservation.*` es solo un aviso para conciliar: el pedido no decide con su contenido. Los eventos se pierden (una entrega en «necesita revisión»), se repiten o llegan fuera de orden (D2, «Cierre previo»), y decidir con cada uno obligaba a una regla por hecho y por estado que siempre dejaba huecos. El pedido decide con el estado real de todas sus reservas, leído de una vez.

`ReconcileOrderUseCase` (`orders/application`) concilia un pedido:
1. Lee con `OrderReservationsPort.listByHolder(orderId)` todas las reservas del titular, vigentes o de intentos anteriores, en una sola consulta. Una consulta es una foto coherente: si una reserva quedó `REJECTED` con `LINE_ALREADY_HELD` por otra `SOLD`, la `SOLD` aparece en la misma lectura.
2. Llama a `OrdersRepository.modify`, y dentro la entidad aplica la función pura `Order.reconcile(snapshots, readAt, now, reservingTimeoutSeconds)`: primero las reglas de líneas y después la tabla de conciliación. `readAt` es la hora tomada justo antes de la lectura.

Si la lectura falla, el caso de uso aplica `Order.reconcileWithoutRead` (solo la regla del plazo de `RESERVING`, para que un error de lectura no deje un pedido apartando para siempre) y devuelve el error. Una fila leída cuya línea no existe en el pedido se ignora y se devuelve. Quien llama registra los dos.

Recibe `{ orderId, reservationId }` y devuelve `{ order, readError, ignored }`, o `null` si no existe ningún pedido con ese id ni con esa reserva. No registra nada: la aplicación no tiene registro. Quien lo llama decide: `ReservationEventsSubscriber` registra un aviso con la reserva y da la entrega por ejecutada, y la conciliación periódica no puede recibir un id inexistente.

**Métodos de `Order`** (todos puros; acumulan los eventos de dominio que `modify` publica):
- `Order.place({ id, customerId, source, deliveryMode, ref, recipientName, cartCode, createdBy, lines: [{ lineNo, variantId, sku, units, priceCents, reservationId }] }, now)`: crea el pedido `RESERVING` con `attempt = 1` y acumula `order.placed`; `ref`, `recipientName`, `cartCode` y `createdBy` pueden ser nulos.
- `reconcile(snapshots, readAt, now, reservingTimeoutSeconds): ReconcileReport`: reglas de líneas y tabla de conciliación. `readAt` es la hora de la lectura; `now`, la de aplicarla (fija `statusSince`). Devuelve las filas ignoradas (de una línea que el pedido no tiene).
- `reconcileWithoutRead(now, reservingTimeoutSeconds): void`: solo la regla del plazo de `RESERVING`, con las líneas del propio pedido; la usa la conciliación cuando la lectura falla. Su `release` lleva las reservas vigentes no vendidas.
- `claimPayment(by, now): void`: anota `paymentClaimedAt` y `paymentClaimedBy` si no estaban.
- `confirmPayment(by, snapshots, now): ConfirmStep`: paso 2 de «Confirmar pago», después de `reconcile`; devuelve `{ kind: 'DONE' }`, `{ kind: 'CONFLICT' }` (en `CANCELLED` y `REJECTED`, después de anotar el pago y guardar `PAYMENT_ON_CLOSED_ORDER`) o `{ kind: 'FREEZE', reservationIds }`, y en `EXPIRED` llama a `startAttempt`.
- `completeConfirmation(frozen: boolean, frozenIds, by, snapshots, now): ConfirmStep`: paso 4.
- `startAttempt(snapshots, now): void`: intento nuevo (pago tardío). Calcula el `release` con las reservas de las líneas antes de darles ids nuevos, limpia `attentionReason` y `expireReason`, y publica `order.placed`.
- `cancel(snapshots, now): 'DONE' | 'CONFLICT'`: la fila de cancelar, después de `reconcile`.

La lectura se hace antes de abrir la transacción del pedido, así que puede ser vieja cuando se aplica. La regla del plazo de `RESERVING` usa la hora de la lectura y no la de aplicarla: una lectura hecha antes de cumplirse el plazo no vence el pedido aunque se aplique después, porque otra lectura más nueva podría traer todas las reservas `ACTIVE`. Fuera de esa regla, una lectura vieja tampoco hace daño: el estado de las reservas en inventario solo avanza, el de las líneas también, y `reconcile` solo aplica un cambio de línea que la hace avanzar. Una lectura vieja aplicada después de una nueva no cambia nada, y la siguiente conciliación aplica lo que faltara.

**Reglas de líneas** (dentro de `reconcile`, en este orden y por número de línea):
- (a) Si alguna reserva leída del titular para esa línea está `SOLD`, la línea queda `SOLD` con el id de esa reserva, sea o no la vigente. Una venta ya hecha no se deshace, y el índice único de D2 garantiza que hay a lo sumo una por línea.
- (b) Si no, se mira la fila de la reserva vigente de la línea (el `reservationId` que la línea tiene ahora): sin fila, la línea no cambia; `ACTIVE` o `FROZEN`, la línea pasa a `ACTIVE`; `RELEASED`, `EXPIRED` o `REJECTED`, la línea toma ese estado (con el motivo, si es un rechazo).
- Un cambio que no hace avanzar la línea se ignora.

Por (b), una lectura hecha antes de un intento nuevo no encuentra fila para las reservas nuevas y deja esas líneas como están. Por (a), una línea ocupada por una reserva `SOLD` de un intento anterior queda vendida aunque el `RESERVE` nuevo se haya rechazado con `LINE_ALREADY_HELD`. Si la ocupa una reserva viva de un intento anterior cuya liberación falló, la línea queda `REJECTED` y aplica la tabla (con pago anotado, `STOCK_PROCESSING_FAILED`). `LINE_ALREADY_HELD` no tiene regla propia en el pedido.

**Tabla de conciliación.** Después de las reglas de líneas, el estado del pedido se decide por su estado y la situación de sus líneas. Se aplica la primera regla de su estado que se cumpla; si no se cumple ninguna, el pedido no cambia de estado ni publica nada. «Con pago» es que el pedido tiene el pago anotado (`paymentClaimedAt`). «Vendida ahora» es una línea que pasó a `SOLD` en esta conciliación. La «primera línea rechazada» es la de menor `lineNo`.

| Estado | Regla, en orden | Resultado | Flecha |
|---|---|---|---|
| `PAID` | ninguna | no cambia | — |
| `CANCELLED`, `REJECTED` | alguna línea vendida ahora | no cambia de estado; guarda `SALE_AFTER_CLOSE` y publica `order.attention_required` | — |
| `EXPIRED` | 1. todas las líneas `SOLD` | `PAID`. Inalcanzable por las rutas: un pedido solo vence desde `CONFIRMING` con alguna línea terminada sin vender, y esa línea ya no se vende; se prueba en el dominio con el estado construido | (l) |
| | 2. alguna línea vendida ahora | no cambia de estado; `SALE_AFTER_CLOSE` y `order.attention_required` | — |
| `RESERVING` | 1. todas las líneas `SOLD` | `PAID` | (d) |
| | 2. alguna no vendida `REJECTED`, sin pago | `REJECTED` con el motivo de la primera línea rechazada (`INSUFFICIENT_STOCK`, `PROCESSING_FAILED` o `LINE_ALREADY_HELD`); `order.rejected` | (b) |
| | 3. alguna no vendida `REJECTED`, con pago | `EXPIRED` con `LATE_PAYMENT_NO_STOCK` si el motivo de la primera línea rechazada es `INSUFFICIENT_STOCK`, y con `STOCK_PROCESSING_FAILED` en otro caso; `order.expired` y `order.attention_required` con ese motivo | (c) |
| | 4. alguna no vendida `EXPIRED` o `RELEASED` | `EXPIRED` con `TTL`; `order.expired`. Con pago, además `EXPIRED_WITH_PAYMENT` y `order.attention_required` | (c) |
| | 5. todas las no vendidas `ACTIVE` | `RESERVED`; `order.reserved`. Con pago, además `PAYMENT_TO_CONFIRM` y `order.attention_required` | (a) |
| | 6. `statusSince <= readAt - ORDER_RESERVING_TIMEOUT_SECONDS` (el plazo o más, medido a la hora de la lectura) | `EXPIRED` con `RESERVING_TIMEOUT`; `order.expired` y `order.attention_required` | (c) |
| `RESERVED` | 1. todas las líneas `SOLD` | `PAID`. Inalcanzable por las rutas (una venta solo se encola desde `CONFIRMING`); se prueba en el dominio con el estado construido | (h) |
| | 2. alguna no vendida `EXPIRED`, `RELEASED` o `REJECTED` | `EXPIRED` con `TTL`; `order.expired`. Con pago, además `EXPIRED_WITH_PAYMENT` y `order.attention_required` | (g) |
| `CONFIRMING` | 1. todas las líneas `SOLD` | `PAID` | (i) |
| | 2. alguna no vendida `EXPIRED`, `RELEASED` o `REJECTED`, o cuya reserva vigente tiene la venta fallida | `EXPIRED` con `SALE_NOT_APPLIED`; `order.expired` y `order.attention_required` | (j) |

**Situaciones que las rutas no alcanzan.** Además de las reglas 1 de `RESERVED` y de `EXPIRED`, estas situaciones de líneas no ocurren por las rutas y se prueban solo en el dominio, con el estado construido: `RESERVING` con una reserva vigente `SOLD` o `RELEASED` (un intento nuevo no vende, y la fila de un cierre previo no tiene titular); `RESERVED` con una línea `REJECTED` o `RELEASED`; `CONFIRMING` con una línea `RELEASED` o `REJECTED` (solo el pedido pide liberar, y lo hace al salir del estado).

En `CONFIRMING`, si no se cumple ninguna regla, las reservas siguen vivas con la venta en camino; el fin del congelamiento (D3) acota la espera. Todo paso a `PAID` fija `paidAt`, limpia `attentionReason` y `expireReason` y publica `order.paid`. Todo paso a `EXPIRED` guarda `expireReason`, y todo paso a `REJECTED`, `rejectReason`. Todo paso a `EXPIRED` o `REJECTED` publica su evento con `release`. Cada cambio de estado fija `statusSince = ahora`; una conciliación que no cambia el estado no lo toca.

**`release`: qué se libera al salir.** Sale de la lectura real, no de las líneas: toda reserva leída del titular que esté `ACTIVE` o `FROZEN` y que el pedido deja, más las vigentes que todavía no tienen fila. El pedido deja todas sus reservas no vendidas al pasar a `EXPIRED`, `REJECTED` o `CANCELLED`, y todas las del intento anterior al empezar uno nuevo. Una vigente sin fila va igual, porque su `RESERVE` puede seguir en cola: el `RELEASE` comparte su carril y se encoló después, así que la libera; si llegara antes, el cierre previo (D2) impide que aparte. Una lectura vieja solo puede sumar el `RELEASE` de una reserva que ya terminó, que da `NOT_APPLICABLE`. Las reservas de intentos anteriores ya recibieron su `RELEASE` al empezar el intento siguiente. Si esa liberación agotó sus reintentos, la lectura las encuentra `ACTIVE` o `FROZEN` y van otra vez en `release`, pero la clave `RELEASE:<reserva>` ya existe y no se crea otro comando: la reserva queda retenida hasta su vencimiento, cuando la vence el barrido (Riesgos, «Reserva vencida que no se libera»). `order.paid` no lleva `release`: con todas las líneas `SOLD` no queda nada que liberar.

```
                               crear
                                 |
                                 v
   +----------(k)----------> RESERVING ---------(b)---------> REJECTED
   |                         ^  |  |  |
   |   +---------(f)---------+  |  |  +---------------(d)---------------+
   |   |                       (a) |                                    |
   |   |                        |  +-----------(c)------------+         |
   |   |                        v                             |         |
   |   +--------------------- RESERVED -------------(h)-------|------+  |
   |                            |  |                          |      |  |
   |                           (e) +---------(g)---------+    |      |  |
   |                            |                        |    |      |  |
   |                            v                        v    v      v  v
   |                        CONFIRMING ------(j)------> EXPIRED      PAID
   |                            |                        |  |        ^  ^
   |                            +----------------(i)-----|--|--------+  |
   |                                                     |  +----(l)----+
   +-----------------------------------------------------+


   (m) cancelar:  RESERVING, RESERVED o EXPIRED ---> CANCELLED
```

Flechas de la conciliación (tabla de arriba): (a) las no vendidas, todas `ACTIVE`; (b) alguna rechazada, sin pago; (c) alguna rechazada con pago, alguna vencida o liberada, o el plazo de `RESERVING` cumplido; (d), (h), (i) y (l) todas las líneas `SOLD`; (g) alguna vencida, liberada o rechazada; (j) alguna vencida, liberada, rechazada o con la venta fallida. Flechas de las acciones de una persona (tabla de abajo): (e) confirmar pago y congelar; (f) confirmar pago sin poder congelar (pago tardío); (k) confirmar pago de un pedido vencido (pago tardío); (m) cancelar. Las filas que dejan el estado sin cambio no tienen flecha.

**Acciones de una persona.** Confirmar pago y cancelar concilian antes de decidir: leen las reservas del titular y, dentro de `modify`, aplican `reconcile` y después su propia regla sobre el estado que queda. Si la regla es un conflicto, `modify` guarda igual lo que cambió la conciliación y el caso de uso lanza el error después.

| Acción | Estado tras conciliar | Estado en que lo deja | Qué decide por dentro | Flecha |
|---|---|---|---|---|
| Crear (`PlaceOrder`) | (nuevo) | `RESERVING` | clave de idempotencia obligatoria (D8); tope de pares solo si el origen es `AGENT`; consume el código; un `reservationId` por línea; `attempt = 1`; publica `order.placed` | crear |
| Confirmar pago | `PAID`, `CONFIRMING` | sin cambio | devuelve el pedido | — |
| Confirmar pago | `CANCELLED`, `REJECTED` | sin cambio | anota el pago si no estaba, guarda `PAYMENT_ON_CLOSED_ORDER` y publica `order.attention_required` (la clienta pagó un pedido cerrado y alguien tiene que devolverlo o rehacer la venta); después, conflicto `ORDER_TRANSITION_CONFLICT` | — |
| Confirmar pago | `RESERVING` | sin cambio | anota el pago (`paymentClaimedAt`, `paymentClaimedBy`) si no estaba; al apartarse irá a `RESERVED` con `PAYMENT_TO_CONFIRM` (regla 5 de `RESERVING`) | — |
| Confirmar pago | `EXPIRED` | `RESERVING` | pago tardío: anota el pago si no estaba, `attempt + 1`, reservas nuevas para las líneas no vendidas, limpia `expireReason`; publica `order.placed` con `lines` y `release` | (k) |
| Confirmar pago, paso 2 | `RESERVED` | sin cambio | anota el pago si no estaba y devuelve las reservas vigentes no vendidas a congelar | — |
| Confirmar pago, paso 4, congelamiento logrado | `RESERVED`, con las reservas vigentes no vendidas iguales a las congeladas | `CONFIRMING` | limpia `attentionReason`; publica `order.payment_confirmed` con las líneas no vendidas y `confirmedBy` | (e) |
| Confirmar pago, paso 4, congelamiento fallido | `RESERVED` | `RESERVING` | pago tardío, igual que desde `EXPIRED`, con la lectura del paso 1 para el `release` | (f) |
| Confirmar pago, paso 4, congelamiento logrado pero con otras reservas vigentes | `RESERVED` | sin cambio | devuelve el pedido; la persona confirma otra vez | — |
| Cancelar | `RESERVING`, `RESERVED`, `EXPIRED` | `CANCELLED` | publica `order.cancelled` con `release`; limpia `attentionReason`, salvo con pago anotado (siempre lo hay si alguna línea está `SOLD`): motivo `CANCELLED_WITH_PAYMENT` y `order.attention_required`. Se permite aunque haya líneas `SOLD`: su existencia no vuelve sola, porque la devolución es un ingreso manual por inventario y queda fuera de este change | (m) |
| Cancelar | `CANCELLED` | sin cambio | devuelve el pedido | — |
| Cancelar | `CONFIRMING`, `PAID`, `REJECTED` | sin cambio | conflicto `ORDER_TRANSITION_CONFLICT` | — |

**Confirmar pago, paso a paso.** Nunca retiene dos conexiones a la vez, y cada paso toma la hora del reloj en el momento en que corre:
1. Lee las reservas del titular con `listByHolder`.
2. Un `modify` concilia con esa lectura, anota el pago si no estaba (salvo en `PAID` y `CONFIRMING`) y decide con la tabla de acciones. El orden importa: si anotara el pago antes de conciliar, un pedido `RESERVED` con una reserva ya vencida pasaría a `EXPIRED` con `EXPIRED_WITH_PAYMENT` y un caso abierto, y en el mismo paso empezaría el pago tardío, dejando un caso que ya no vale. Conciliando primero, pasa a `EXPIRED` con `TTL`, se anota el pago y empieza el pago tardío. El `release` de ese `order.expired` y el del `order.placed` nuevo pueden repetir reservas; la clave `RELEASE:<reserva>` evita el comando doble.
3. Si el paso 2 devolvió reservas a congelar, llama a `freezeAll` con esos ids, sin ninguna transacción del pedido abierta.
4. Otro `modify`, sin volver a leer: si el pedido sigue `RESERVED` y sus reservas vigentes no vendidas son exactamente las congeladas, pasa a `CONFIRMING` y publica `order.payment_confirmed`; si no se pudo congelar, empieza el pago tardío; si el estado cambió entretanto, aplica la fila de la tabla de acciones para ese estado.

El pago queda anotado desde el paso 2. Si el proceso cae después, el pedido sigue `RESERVED` con el pago anotado: repetir la confirmación encuentra las reservas congeladas (congelar es idempotente) y sigue a `CONFIRMING`; si nadie la repite, las reservas vencen al pasar su plazo y la conciliación deja el pedido `EXPIRED` con `TTL` y `EXPIRED_WITH_PAYMENT`, con el caso abierto. Dos confirmaciones a la vez congelan las mismas reservas; la primera que llega al paso 4 pasa el pedido a `CONFIRMING`, y la segunda lo encuentra `CONFIRMING` y lo devuelve: hay un solo `order.payment_confirmed` y un solo `SELL` por reserva.

**Cancelar** lee las reservas del titular y, en un solo `modify`, concilia y aplica su fila. El `release` sale de esa lectura.

**Por qué una venta parcial no vende dos veces la misma línea.** Si en `CONFIRMING` una línea vence, se libera o su venta falla, el pedido pasa a `EXPIRED` y `order.expired` pide liberar las demás reservas vivas, que siguen `FROZEN`. Su `SELL` se encoló antes, en el mismo carril, así que se procesa primero: si vende, el `RELEASE` posterior da `NOT_APPLICABLE` y la reserva queda `SOLD`. La siguiente conciliación del pedido (por el aviso `reservation.sold`, o por la periódica, que revisa los `EXPIRED` recientes) marca la línea `SOLD` y guarda `SALE_AFTER_CLOSE`. Un pago tardío reserva solo las líneas no vendidas. Si al pagar tarde la línea todavía no figuraba `SOLD`, recibe una reserva nueva, pero su `RESERVE` encuentra la línea ocupada por la reserva `SOLD` (índice único de D2) y se rechaza con `LINE_ALREADY_HELD`, sin apartar. Al conciliar, la lectura trae las dos reservas y la regla (a) deja la línea `SOLD` con la reserva vendida, así que el pedido no se cierra por un falso «sin stock». En ningún orden la misma línea se vende dos veces: el índice impide dos reservas `SOLD` para la misma línea, y una línea `SOLD` no recibe reserva nueva.

**Por qué una venta nunca se pierde.** Una venta aplicada deja la reserva `SOLD` en la misma transacción que baja la existencia (D2). Desde ahí el pedido la ve en cualquier lectura por titular, sea o no la reserva vigente, por la regla (a). Si el aviso `reservation.sold` se pierde, la conciliación periódica lee la reserva `SOLD`: un pedido `CONFIRMING` sigue en su recorrido mientras no salga de ese estado, y uno `EXPIRED`, `CANCELLED` o `REJECTED`, durante `RESERVATION_CONFIRM_HOLD_SECONDS` desde que cambió de estado, tiempo de sobra para que el carril procese un `SELL` ya encolado. Una venta que no se pudo aplicar tampoco queda sin respuesta: o la reserva terminó (`EXPIRED`, `RELEASED` o `REJECTED`), o sigue viva con la venta fallida marcada, y las dos situaciones están en la tabla.

**Acciones directas.** Toda acción sobre un pedido existente, todo aviso y la conciliación periódica pasan por `OrdersRepository.modify(id, fn, now)`; crear usa `OrdersRepository.create` (D8). `modify` bloquea la fila con `SELECT ... FOR UPDATE`, llama a `fn`, que es pura y trabaja sobre la entidad, guarda la entidad, publica con su propio `manager` los eventos de dominio que la entidad acumuló, en la misma transacción, y devuelve el pedido y lo que `fn` devolvió. Así ningún caso de uso toca `EventOutbox`, que necesita un `EntityManager`, y una carrera entre una conciliación y «Confirmar pago» no pierde el pago anotado: las dos esperan la misma fila.

**Eventos del pedido.** Todos llevan `orderId`, `number`, `customerId`, `attempt` y el estado resultante; nunca teléfono ni nombre. La relación entre un caso del tablero y su pedido va por `orderId`, no por `customerId`. Las reservas a liberar viajan como `{ reservationId, variantId, units }` y las líneas como `{ reservationId, lineNo, variantId, units }`, porque inventario necesita la variante para elegir el carril y el titular y la línea para la protección de D2:

| Evento | Carga propia |
|---|---|
| `order.placed` | `lines` (reservas nuevas, con `lineNo`), `release` (en un intento nuevo, ver «`release`»; vacío en el primero) |
| `order.reserved` | ninguna |
| `order.payment_confirmed` | `lines` (reservas a vender, con `lineNo`), `confirmedBy` |
| `order.paid` | ninguna |
| `order.cancelled`, `order.rejected` | `release` |
| `order.expired` | `release`, `reason` (`TTL`, `SALE_NOT_APPLIED`, `LATE_PAYMENT_NO_STOCK`, `STOCK_PROCESSING_FAILED` o `RESERVING_TIMEOUT`) |
| `order.attention_required` | `reason` |

Se mantienen `order.reserved`, `order.paid` y `reservation.released` aunque hoy nadie los consuma como dato: el agente del bloque 2 usa `order.reserved` para informar «apartado», el tablero del bloque 4 cierra el caso con `order.paid` (pago confirmado) y lo reabre con `order.reserved` más `PAYMENT_TO_CONFIRM`, y `reservation.released` es el aviso con el que el pedido concilia una línea liberada.

**Pago tardío sin bloquearse a sí mismo.** Desde `RESERVED` con un congelamiento fallido, las reservas propias todavía `ACTIVE` pueden estar ocupando el último par, y el `RESERVE` del intento nuevo se rechazaría con un falso `LATE_PAYMENT_NO_STOCK`. Por eso `order.placed` lleva `release` con las reservas del intento anterior, y el suscriptor de inventario encola todos los `RELEASE` antes que los `RESERVE`, en una sola transacción (D2). Como comparten carril y `seq` sigue el orden de confirmación, la liberación se procesa primero. Liberar una reserva ya vencida o liberada da `NOT_APPLICABLE` y no hace daño. Si el par sigue libre, la conciliación devuelve el pedido a `RESERVED` con el pago anotado y el motivo `PAYMENT_TO_CONFIRM` (regla 5 de `RESERVING`), publica `order.reserved` y `order.attention_required` con `PAYMENT_TO_CONFIRM`, y una persona confirma otra vez. Esos dos eventos son la señal de pago tardío exitoso con la que el tablero del bloque 4 reabre el caso; no hace falta un evento propio. Si no, queda `EXPIRED` con `LATE_PAYMENT_NO_STOCK` (regla 3).

**Suscriptores.** `OrderEventsSubscriber` (`inventory/infrastructure/events`, nombre `inventory.order-events`) convierte `order.placed` en `RELEASE` y luego `RESERVE`, `order.payment_confirmed` en `SELL` (con `holder_ref` y `line_no` de cada línea), y todo evento con `release` en `RELEASE`, con sus claves de idempotencia y todos en una transacción. `ReservationEventsSubscriber` (`orders/infrastructure/events`, nombre `orders.reservation-events`) toma de cada `reservation.*` el `holderRef` y el `reservationId` y llama a `ReconcileOrderUseCase`, que busca el pedido por `holderRef` y, si no viene, por `reservationId` (`OrdersRepository.findIdByReservationId`; `order_lines.reservation_id` es único). Si no existe ningún pedido, registra un aviso con la reserva y termina sin error. Un `holderRef` que no es un uuid se trata igual que un pedido inexistente: el caso de uso no consulta la base con él (busca solo por `reservationId`, y si tampoco encuentra, devuelve `null`). Nunca congela. Los dos ignoran sin error los tipos que no manejan, `stock.applied` incluido. Cada uno valida el payload con su propio lector Zod (`OrderEventReader` en inventario, `ReservationEventReader` en pedidos), y una prueba alimenta cada lector con el payload real que produce el otro contexto.

**Conciliación periódica.** Es la red de seguridad para los avisos perdidos. `ReconcileOpenOrdersUseCase` (`orders/application`), llamado por `OrdersReconciler` (`orders/infrastructure/queue`) con el mismo periodo y el mismo interruptor del barrido (`RESERVATION_SWEEP_MS`, `RESERVATION_SWEEPER`) y que espera entre pasadas con la ayuda `SLEEP` (D7), recorre por id, de forma pareja, los pedidos `RESERVING`, `RESERVED` y `CONFIRMING`, y los `EXPIRED`, `CANCELLED` y `REJECTED` con `statusSince > ahora - RESERVATION_CONFIRM_HOLD_SECONDS` (los que cerraron o vencieron hace menos que ese plazo). Mirar también los `CANCELLED` y `REJECTED` recientes hace que una venta aplicada después del cierre, cuyo aviso se perdió, igual deje `SALE_AFTER_CLOSE`. Cada pasada toma hasta 100 con `OrdersRepository.findForReconciliation(afterId, closedSince, 100)`, ordenados por id y mayores que el último id de la pasada anterior, que `OrdersReconciler` recuerda en memoria; si la pasada trae menos de 100, la siguiente vuelve a empezar desde el principio. A cada uno le aplica `ReconcileOrderUseCase`. Si la pasada trae 100, la siguiente corre sin esperar, como el barrido; si trae menos, pide a `SLEEP` una pausa del periodo. Si la pasada entera falla, `OrdersReconciler` registra el error y espera su periodo. Un error con un pedido no detiene a los demás: el caso de uso devuelve `{ reconciled, failed: [{ orderId, error }] }` y `OrdersReconciler` registra cada error con el id del pedido, como también los errores de lectura y las filas ignoradas que devuelve `ReconcileOrderUseCase`. Como conciliar es idempotente y lee el estado real, no hacen falta plazos por estado para elegir qué pedidos mirar: el único plazo es el de `RESERVING` (`ORDER_RESERVING_TIMEOUT_SECONDS`, 120 s por defecto), que usa la tabla. Ese plazo es propio y no el TTL de la reserva: un pedido normal sale de `RESERVING` en cerca de 1 s, y esperar 30 minutos dejaría a la clienta sin respuesta y contando para el tope; además, una prueba que baja el TTL no lo dispara. Con N pedidos en el recorrido, una vuelta completa toma N/100 pasadas, redondeado hacia arriba.

**Caso abierto y su ciclo de vida.** En este bloque, «abrir un caso» es guardar `attentionReason` en el pedido y publicar `order.attention_required`. El tablero del bloque 4 se suscribirá a ese evento.
- Motivos: `PAYMENT_TO_CONFIRM`, `LATE_PAYMENT_NO_STOCK`, `SALE_NOT_APPLIED`, `STOCK_PROCESSING_FAILED`, `RESERVING_TIMEOUT`, `EXPIRED_WITH_PAYMENT`, `SALE_AFTER_CLOSE`, `CANCELLED_WITH_PAYMENT` y `PAYMENT_ON_CLOSED_ORDER`.
- `PAYMENT_ON_CLOSED_ORDER`: se confirmó el pago de un pedido `CANCELLED` o `REJECTED` (también uno que la conciliación de esa misma llamada dejó `REJECTED`). El pago queda anotado, el pedido no cambia de estado y la respuesta es 409.
- La conciliación previa a una acción puede publicar un `order.attention_required` justo antes de los eventos de esa acción (por ejemplo, `EXPIRED` con `TTL` y después el `order.placed` del pago tardío). El tablero del bloque 4 se guía por el último estado y el último motivo del pedido, no por la cuenta de avisos.
- `EXPIRED_WITH_PAYMENT`: venció una reserva vigente de un pedido `RESERVING` o `RESERVED` que tenía el pago anotado (por ejemplo, un `RESERVED` con `PAYMENT_TO_CONFIRM` que nadie volvió a confirmar a tiempo). `order.expired` lleva el motivo `TTL` y el caso queda abierto.
- Un motivo nuevo reemplaza al anterior. `attentionReason` se limpia solo cuando una persona confirma (el pedido pasa a `CONFIRMING`), cuando empieza un intento nuevo, cuando el pedido llega a `PAID`, o cuando se cancela sin pago anotado; cancelar con pago anotado lo cambia a `CANCELLED_WITH_PAYMENT`.
- **Motivo de vencimiento.** El pedido guarda `expireReason` (el mismo `reason` de `order.expired`) al entrar en `EXPIRED`, y lo limpia al salir de `EXPIRED` por un pago tardío o al llegar a `PAID`. Al cancelar un pedido `EXPIRED` se conserva como historia.
- Se mantiene `order.attention_required` aunque hoy nadie lo consuma: es la única interfaz entre el pedido y el tablero de casos del bloque 4, que abre y reabre casos con él sin leer la tabla de pedidos.
- `paymentClaimedAt` y `paymentClaimedBy` se fijan una vez y nunca se borran.
- **Motivo de rechazo.** `rejectReason` del pedido `REJECTED` es el de la primera línea rechazada: `INSUFFICIENT_STOCK`, `PROCESSING_FAILED` o `LINE_ALREADY_HELD`. El último no ocurre por las rutas (solo un intento nuevo comparte línea con otra reserva, y un intento nuevo siempre lleva el pago anotado), pero la tabla lo admite.

*Alternativa descartada 1:* los cuatro estados del roadmap (apartado, pago confirmado, cancelado, vencido) sin estados de tránsito. Obligaría a responder «apartado» antes de que el stock conteste, o a guardar el tránsito fuera del estado. Los cuatro del roadmap son los estables de esta máquina, junto con `REJECTED`. *Alternativa descartada 2:* que `CONFIRMING` espere a que respondan todos los `SELL` antes de salir. Es más robusto ante una venta parcial, pero agrega un estado de espera. Las reglas de líneas y el índice de D2 cierran el mismo hueco.

*Alternativa descartada 3:* decidir con el contenido de cada evento de reserva, con una regla por hecho y por estado del pedido. Fue el diseño de las vueltas anteriores. Cada verificación encontraba un hueco nuevo con un evento perdido, repetido o fuera de orden. Leer el estado real convierte todos esos casos en uno: el pedido llega a lo mismo sin importar cuántos avisos reciba ni en qué orden.

### D7. La respuesta en la misma petición

`PlaceOrder` y `ConfirmPayment` hacen su escritura directa y luego esperan con `SettleWaiterPort` a que el pedido llegue a un estado estable (`RESERVED`, `PAID`, `CANCELLED`, `EXPIRED` o `REJECTED`). `PlaceOrder` espera hasta salir de `RESERVING`. `ConfirmPayment` espera hasta salir de `RESERVING` y de `CONFIRMING`: termina en `PAID`, en `RESERVED` (pago tardío con el par libre, con `PAYMENT_TO_CONFIRM`) o en `EXPIRED`. Confirmar un pedido que ya está `CONFIRMING` espera igual que la primera vez; uno `PAID` responde de inmediato. El plazo es `ORDER_SETTLE_WAIT_MS` (por defecto 5000) y el sondeo de la fila, cada 100 ms. Los comandos de `PlaceOrder` y `ConfirmPayment` aceptan una espera máxima opcional (`maxWaitMs`), acotada por la de configuración: el agente del bloque 2 tiene su propio presupuesto de tiempo por mensaje. La ruta HTTP usa la de configuración. El fake (`ImmediateSettleWaiter`) lee el pedido una vez y lo devuelve sin esperar, así que la aplicación se prueba sin temporizadores reales.

**Cómo espera `PollingSettleWaiter`** (`orders/infrastructure/settle`). Lee el pedido con `OrdersRepository.findById`; si `settled(status)` es verdadero o se cumplió el plazo (`ClockPort.now() >= inicio + timeoutMs`), lo devuelve; si no, pide a `SLEEP` una pausa de `settlePollMs` y vuelve a leer.

**La ayuda de espera `SLEEP`.** Hay una sola forma de esperar en este change: el token `SLEEP` (`src/shared/infrastructure/clock/sleep.ts`), con el tipo `Sleep = (ms: number) => Promise<void>`, que en producción usa `setTimeout` de `node:timers/promises`. Lo provee `ClockModule` junto con `CLOCK`. Lo usan `PollingSettleWaiter`, `ReservationSweeper` y `OrdersReconciler`, los tres en infraestructura. Es una ayuda de infraestructura inyectable, no un puerto: la aplicación no la ve y no lleva prueba de contrato, así que la lista de puertos con contrato no cambia. Las pruebas la sustituyen (`overrideProvider(SLEEP)`, o la opción `overrides` de `startApp`) por una que avanza el `FakeClock` en `ms`, resuelve enseguida y registra cada pausa pedida; así se observa si una pasada esperó o no.

- HTTP, sin ambigüedad:
  - `POST /orders` que crea el pedido: 201 si al terminar la espera el pedido está estable (también `REJECTED`, con su motivo en el cuerpo); 202 si la espera se agotó con el pedido `RESERVING`.
  - `POST /orders` que repite una clave ya usada con el mismo contenido: 200 si el pedido está estable; 202 si sigue en tránsito. Nunca 201.
  - `POST /orders/:id/confirm-payment`: 200 con el pedido estable (también `EXPIRED`, con su motivo); 202 si la espera se agotó con el pedido `RESERVING` o `CONFIRMING`.
  
  Quien recibe 202 consulta `GET /orders/:id`.
- Latencia esperada: una pasada del despachador para `order.placed` (hasta 500 ms), una de la cola (hasta 200 ms) y otra del despachador para `reservation.activated` (hasta 500 ms). Cerca de 1 s. Un pago tardío hace la misma vuelta.
- **Latencia con umbral.** Una e2e crea 20 pedidos seguidos por `POST /orders`, con stock y con la cola y el despachador encendidos (y su propio `testTimeout`). Los 20 deben responder 201 y el p95 de la duración de la petición debe ser de 2000 ms o menos; si no, la prueba falla. El p95 se calcula por rango más cercano: se ordenan las 20 duraciones de menor a mayor y se toma la 19.ª (`ceil(0,95 × 20) = 19`).
- **Resultados sin datos personales.** `PlaceOrder`, `ConfirmPayment`, `CancelOrder` y `GetOrder` devuelven el pedido con `customerId` y nunca el teléfono ni el nombre de la clienta ni el nombre de quien recibe (`recipientName`). Las rutas del personal agregan el contacto en un paso aparte: `GetOrderContactUseCase` (`orders/application`) devuelve `{ customerPhone, customerName, recipientName }`, leyendo la clienta con `CustomerDirectoryPort.find` y el nombre de quien recibe del pedido, y el controlador lo suma a la respuesta HTTP. Despacho ve ese contacto en un pedido `PAID`, porque coordina la entrega. Así el agente, que llamará a los casos de uso dentro del proceso, no recibe datos personales por construcción. Una prueba recorre el resultado de cada caso de uso, también los objetos anidados, y comprueba que no aparece ninguna de las claves `phone`, `name`, `customerName`, `customerPhone` ni `recipientName`.
- **Pedidos abiertos de una clienta.** `ListOpenOrdersByCustomerUseCase` (`orders/application`, sin ruta HTTP en este bloque) devuelve los pedidos `RESERVING`, `RESERVED` o `CONFIRMING` de una clienta, el mismo conjunto que cuenta el tope, sin datos personales. Lo usará el agente del bloque 2.
- **Por qué estas tres piezas van en este change y no en el bloque 2.** La lectura de pedidos abiertos comparte el predicado del tope y vive en el repositorio de este contexto: hacerla después reabre el puerto, el fake, el adaptador y el contrato. La forma del resultado sin datos personales se fija al definir los casos de uso, que se definen aquí. Y sin clave de idempotencia, un reintento tras un 202 o un corte crea un pedido doble, que es un defecto de esta API y no del agente; por eso la clave es obligatoria (D8).
- **Registro de suscriptores al arrancar.** `EventDispatcher` registra los suscriptores en `onModuleInit`, que Nest espera y que corre antes de cualquier `onApplicationBootstrap` (incluidos la cola, el barrido y la conciliación) y antes de `listen`. Los suscriptores se registran en `EventSubscriberRegistry` desde sus constructores, que corren antes. Así ningún evento publicado por una petición queda sin entrega, también con el despachador apagado. `onApplicationBootstrap` sigue síncrono y solo arranca el bucle. `dispatchOnce` sigue registrando por si se agrega un suscriptor en caliente. Las pruebas que vacían la base vuelven a registrar `registry.names()` después de vaciar.
- **`ReadCart` y el agente.** Un código ya consumido se lee como `{ status: 'CONSUMED', orderId }`, con el `orderId` de `carts.order_id`. Así, el agente del bloque 2 que reintenta tras un 202 encuentra su pedido.

*Alternativa descartada:* responder siempre 202 y que quien llama consulte. Obligaría al agente y al panel a sondear en el caso normal, que se resuelve en cerca de 1 s.

### D8. Límite por teléfono y carrito entero

- **Crear es idempotente, con clave obligatoria.** Sin clave, un pedido creado por `POST /orders` se duplica si la persona repite la petición tras un 202 o un corte. Por eso `POST /orders` exige la cabecera `Idempotency-Key` y el comando de `PlaceOrder` exige `idempotencyKey`, también con origen `AGENT`. Sin clave, o con una que no cumple el formato de inventario (`^[A-Za-z0-9._:-]{8,64}$`), el caso de uso lanza `FieldValidationError` (422) en el campo `idempotencyKey` y no crea nada. `orders` guarda `idempotency_key` (no nula, única) y `request_hash`, una huella `sha256` del contenido: origen, teléfono normalizado, código o líneas (ordenadas por variante, así que el mismo contenido en otro orden no es conflicto), modalidad, `ref` y nombre de quien recibe. La misma variante dos veces en `lines` responde 422 en `lines[i].variantId` (la segunda aparición). Misma clave y mismo contenido: devuelve el pedido original en su estado actual (con la misma espera de D7), sin crear nada, sin contar para el tope y sin tocar el código del carrito. Misma clave y otro contenido: `OrderIdempotencyConflictError` (409 `ORDER_IDEMPOTENCY_CONFLICT`). Registrar a la clienta antes (D10) es idempotente, así que repetirlo no cambia nada.
- **Pasos de `PlaceOrder`**, en este orden:
  1. Valida lo que no necesita leer nada: la clave (`idempotencyKey`), uno y solo uno de `cartCode` y `lines` (`cartCode`), el tamaño y las unidades de las líneas (`lines`, `lines[i].units`), las variantes repetidas (`lines[i].variantId`), `deliveryMode` y `ref`. Un error responde 422 por campo y no crea nada.
  2. Busca el pedido con `OrdersRepository.findByIdempotencyKey`, compara la huella y devuelve el pedido o lanza el conflicto, antes de leer el carrito: un reintento secuencial cuyo código ya consumió ese mismo pedido recibe su pedido y no `CART_CODE_CONSUMED`.
  3. Si llegó código, lee el carrito. Si no existe, venció o ya está consumido, lanza en ese momento su error (409 `CART_CODE_NOT_FOUND`, `CART_CODE_EXPIRED` o `CART_CODE_CONSUMED`) sin registrar a la clienta ni crear nada. Si sirve, sus líneas dan las variantes y unidades.
  4. Registra a la clienta (D10; un teléfono o un nombre inválido responde 422 en `customer.phone` o `customer.name` sin crear nada).
  5. Lee precios y publicación con `CatalogPricingPort`. Si alguna variante no existe, está inactiva o no está publicada, también cuando viene de un carrito emitido antes, lanza `FieldValidationError` (422) con el error en `lines[i].variantId`, o en `cartLines[i].variantId` si viene del carrito (`i` es el índice de la línea en el carrito), no crea nada y no gasta el código.
  6. Llama a `create`, que vuelve a comprobar la clave bajo su candado por si dos llegan a la vez, y vuelve a comprobar el código al consumirlo, por si otro pedido lo consumió entre el paso 3 y este.
- **Orden de los pasos en `OrdersRepository.create`**, todos en una transacción: (1) tomar el candado consultivo de transacción `NS_ORDER_IDEMPOTENCY` sobre la clave y después buscarla; si existe, comparar la huella y devolver el pedido o lanzar el conflicto; (2) tomar el candado de la clienta y contar sus pares, si el origen es `AGENT`; (3) consumir el código del carrito, si lo hay; (4) insertar el pedido, sus líneas y `order.placed`. Con el candado, una segunda petición con la misma clave espera a que la primera confirme y en el paso 1 encuentra su pedido, aunque traiga el mismo código de carrito (sin el candado llegaría al paso 3 y recibiría `CART_CODE_CONSUMED`). El índice único de la clave queda como última defensa, sin abortar la transacción: el paso 4 inserta el pedido con `INSERT ... ON CONFLICT (idempotency_key) DO NOTHING RETURNING id`; si no devuelve fila, otra petición ya guardó esa clave, y el repositorio vuelve a leerla en la misma transacción y la trata como el paso 1 (devuelve el pedido o lanza el conflicto). Como el código del carrito se consumió en el paso 3 de esta misma transacción, ese caso deshace la transacción antes de devolver, para no gastar el código.
- `ORDER_MAX_PAIRS_PER_CUSTOMER` (2) se aplica al crear, dentro de la transacción de `OrdersRepository.create`, con el candado consultivo de transacción `NS_ORDER_CUSTOMER` sobre el id de la clienta. Cuenta las unidades de las líneas de la clienta en pedidos `RESERVING`, `RESERVED` y `CONFIRMING`, de cualquier origen (también los `STAFF`). `PAID` no cuenta: esos pares ya están vendidos y no retienen stock. Si con el pedido nuevo se pasa, no se crea nada y se lanza `PairLimitExceededError` (409, código `PAIR_LIMIT_EXCEEDED`), que el agente usará para pasar el caso a una persona. Vale también para un carrito que por sí solo supera el límite. Solo lo puede lanzar el caso de uso con origen `AGENT`; `POST /orders` nunca lo devuelve.
- **Solo vale para pedidos de origen `AGENT`.** Las acciones de una persona no tienen tope: un pedido de origen `STAFF` y un pago tardío no lo revisan. Eso permite superar el tope también con pedidos del agente, y se acepta: una clienta tiene un pedido del agente de 2 pares que vence; como `EXPIRED` no cuenta, el agente le crea otro de 2 pares; después Atención confirma el pago tardío del primero, que vuelve a apartar sin revisar el tope, y la clienta queda con 4 pares apartados. Lo decidió una persona, que es quien puede apartar más. El pedido guarda su origen. En este bloque `POST /orders` crea pedidos `STAFF`, y el agente del bloque 2 llamará al caso de uso con origen `AGENT`. Por eso la prueba de la puerta de salida llama al caso de uso con origen `AGENT` contra Postgres.
- **Desvío frente al roadmap.** `ROADMAP.md` («Reservas») dice «un mismo teléfono puede tener 2 pares apartados como máximo» sin distinguir quién aparta. Aquí el tope limita al agente, y una persona puede apartar más (es lo que el roadmap llama «un pedido con más pares pasa a una persona»).
- Los espacios de candado viven en `src/shared/infrastructure/database/advisory-locks.ts`: `NS_ENQUEUE = 1` y `NS_PROCESS = 2` (que salen de `inventory.rows.ts`), `NS_ORDER_CUSTOMER = 3` y `NS_ORDER_IDEMPOTENCY = 4`.
- «Entero o no» es un estado final: mientras llegan las respuestas puede haber líneas apartadas un momento, pero al rechazarse una, `order.rejected` libera las demás. Una que se activa después ya tiene su `RELEASE` en cola (D6, «`release`»).

*Alternativa descartada:* un `UNIQUE` o un contador en `customers`. Obliga a mantener un contador consistente con los estados del pedido; el candado consultivo con conteo es más simple y exacto.

### D9. Código del carrito

- `POST /public/carts` (`@Public()`) recibe `{ lines: [{ variantId, units }], ref? }`. Valida el tamaño (`CART_MAX_LINES`, `CART_MAX_UNITS`) y que cada variante exista y esté publicada (producto, categoría y variante activos), con la misma condición que el catálogo público. `PUBLISHED` (`sql-public-catalog.reader.ts:16-17`) exige producto y categoría activos y al menos una variante activa del producto, pero no comprueba la variante pedida. Pasa a un fragmento SQL exportado en `src/catalog/infrastructure/persistence/published.sql.ts`, que usan `sql-public-catalog.reader.ts` y `SqlCatalogPricing` (un adaptador de infraestructura, como permite D1); `SqlCatalogPricing` exige además que la variante pedida esté activa. Ignora cualquier precio. El `ref` cumple `^[a-z0-9_-]{1,32}$`, el mismo formato que `apps/shop/src/lib/ref.ts`. Devuelve `{ code, expiresAt }`. Un carrito inválido responde 422 por campo.
- **Código:** objeto de valor `CartCode`. Son 8 caracteres en base32 de Crockford sacados de 5 bytes de `crypto.randomBytes` (40 bits). La lectura normaliza mayúsculas y las letras ambiguas (`O` a `0`, `I` y `L` a `1`). `code` es la clave primaria: `CartsRepository.insert` devuelve `false` si el código ya existe, y `IssueCartUseCase` genera otro y reintenta hasta 3 veces (4 intentos en total). Si los cuatro chocan, lanza `CartCodeUnavailableError` (código `CART_CODE_UNAVAILABLE`), que extiende `DomainError` sin clase base de estado: el filtro responde 500 con `{ statusCode: 500, error: 'CART_CODE_UNAVAILABLE', message: 'Error interno' }` (`domain-error.filter.ts:24-25` y `:32`), y no se guarda ningún carrito. Con 40 bits no ocurre en la práctica; la prueba lo provoca con un repositorio de prueba (`CollidingCartsRepository`, en `orders/testing`) que envuelve al fake en memoria y devuelve `false` en los primeros N `insert`.
- **Límite por IP:** `CartIssueThrottlerGuard` usa el throttler `cart-issue` (`CART_ISSUE_LIMIT` por `CART_ISSUE_WINDOW_SECONDS`, 20 por 600 s) y `getTracker` devuelve `cart:<request.ip>`. Hay un solo `ThrottlerModule.forRootAsync` en un módulo compartido (`src/shared/infrastructure/http/throttling.module.ts`) con los throttlers `login` y `cart-issue`; `identity` deja de registrar el suyo y cada guard evalúa solo el throttler con su nombre. Una prueba comprueba que el límite de inicio de sesión no cambia. El almacenamiento del throttler es en memoria, por instancia.
- **IP de la clienta:** la tienda reenvía la IP de la clienta en `X-Forwarded-For` desde su servidor (en el bloque 3). `configureHttp(app, config)` (`src/shared/infrastructure/http/configure-http.ts`) fija `app.set('trust proxy', ...)` sobre una `NestExpressApplication`; la llaman `main.ts` y `startApp` de las pruebas, así que lo mismo que corre en producción se prueba en las e2e. `TRUST_PROXY` se interpreta así: un número es la cantidad de saltos; `true` o `false`, un booleano; cualquier otro valor, una lista de direcciones o subredes separadas por comas (incluye nombres de Express como `loopback`). Una lista vacía o con una entrada que no es dirección, subred ni nombre de Express impide arrancar (D12). Por defecto vale `loopback`, correcto para la demo local. En producción se fija a la dirección o subred del servidor de la tienda; lo configura `production-deploy`, y la tienda reenvía la cabecera desde `shop-storefront-v2`. Si llega `X-Forwarded-For` desde una dirección en la que no se confía, se registra un aviso una sola vez por proceso.
- `GET /carts/:code` (`ATENCION`, `GERENTE`) se mantiene aunque el agente lea el código por su herramienta: con el agente apagado por el interruptor global, una persona atiende el chat y tiene que leer el código. Responde 200 con las líneas (`variantId`, `productName`, `size`, `color`, `sku`, `units`, `priceCents`, `subtotalCents`, `available` y `enough`, que dice si el disponible alcanza para las unidades pedidas, todos recalculados en cada lectura, así que dos lecturas reflejan un cambio de disponibilidad entre ellas), o 200 con `{ status: 'NOT_FOUND' | 'EXPIRED' }` o `{ status: 'CONSUMED', orderId }`. Un código vigente responde `{ status: 'VALID', code, ref, expiresAt, lines, totalCents }`, con `ref` nulo si el carrito no lo trae. `ReadCartUseCase` devuelve la misma unión. Leer no consume.
- **Consumo:** `OrdersRepository.create` consume el código en la misma transacción que inserta el pedido, marcándolo consumido con el id del pedido solo si no estaba consumido ni vencido. Un código está vencido si `expires_at <= ahora` (el plazo o más). Si no marca ninguno, lee por qué y lanza `CartCodeConsumedError`, `CartCodeExpiredError` o `CartCodeNotFoundError` (409 con `CART_CODE_CONSUMED`, `CART_CODE_EXPIRED` o `CART_CODE_NOT_FOUND`; el filtro da un código fijo por clase) y no se crea nada. Si el pedido falla por el límite, la transacción se deshace y el código sigue vigente. Si el pedido luego queda `REJECTED`, el código queda gastado.
- **Purga:** al emitir un carrito, después de validarlo y antes de insertarlo, se borran como mucho 100 carritos vencidos (`expires_at <= ahora`) y no consumidos, en una sola operación acotada, sin temporizador propio. Los consumidos se conservan porque guardan el `orderId`.
- **`ref`:** se guarda en el carrito y se copia al pedido. Un pedido sin carrito puede recibirlo directo (los pedidos del Live que no pasan por la tienda). Si llegan los dos, manda el del carrito.
- **Precio y disponibilidad:** `CatalogPricingPort` (`orders/application/ports`), con la implementación `SqlCatalogPricing` (`orders/infrastructure/persistence`): una consulta de solo lectura sobre `product_variants`, `products`, `categories` y `stock_levels` para un conjunto de variantes, sin N+1. El precio se copia a la línea del pedido al crearlo (`price_cents`).

*Alternativa descartada 1:* un código más corto o solo numérico. Con 6 dígitos hay un millón de combinaciones y se puede adivinar emitiendo y leyendo; 40 bits con el límite por IP no. *Alternativa descartada 2:* registrar un segundo `ThrottlerModule.forRoot` en `orders`. No está garantizado que no pise el de `identity`; un solo registro con dos throttlers con nombre evita la duda.

### D10. Clientas

`RegisterCustomerUseCase` (`customers/application`) registra o encuentra por teléfono, con el objeto de valor `PhoneNumber` (E.164: `^\+[1-9][0-9]{7,14}$` después de quitar espacios y guiones) y un `CustomerName` opcional: se recortan los espacios al inicio y al final y después se valida el largo (1 a 80 caracteres), así que «  Ana  » se guarda «Ana» y un nombre de solo espacios es inválido. Es idempotente en una sola escritura: si el teléfono no existe, crea la clienta; si existe, la devuelve, conserva el nombre que ya tenía y completa el nombre solo si faltaba. Dos registros simultáneos del mismo teléfono resuelven contra la unicidad del teléfono y devuelven la misma clienta. No tiene ruta HTTP en este bloque. `CustomersModule` exporta el caso de uso. `orders` lo usa por `CustomerDirectoryPort` (`orders/application/ports`), implementado por `CustomersDirectoryAdapter` (`orders/infrastructure/customers`). `PhoneNumber` y `CustomerName` lanzan `ValidationError` de `customers`; el adaptador los traduce a `FieldValidationError` del pedido en `customer.phone` y `customer.name`, para que `POST /orders` responda 422 por campo y `orders` no dependa de los errores de otro contexto. El canal lo usará desde el bloque 2. El teléfono nunca viaja en un evento.

`PlaceOrder` registra a la clienta antes, en su propia transacción, y después crea el pedido en otra. Un código de carrito que no existe, venció o ya se consumió se rechaza antes de registrar a la clienta (paso 3 de D8), así que en ese caso no queda registrada. Si el pedido se rechaza después, por el tope o porque otro pedido consumió el código entre la lectura y `create`, la clienta queda registrada, y eso se acepta: registrar es idempotente y no aparta nada.

*Alternativa descartada:* registrar a la clienta dentro de la transacción del pedido. Obligaría a `orders` a escribir en la tabla de `customers` o a compartir la transacción entre contextos.

### D11. Rutas HTTP

| Ruta | Roles | Respuesta |
|---|---|---|
| `POST /public/carts` | pública, con límite por IP | 201 `{ code, expiresAt }`; 400 por forma; 422 por campo; 429; 500 `CART_CODE_UNAVAILABLE` (D9) |
| `GET /carts/:code` | `ATENCION`, `GERENTE` | 200 con líneas o con el estado del código |
| `POST /orders` (cabecera obligatoria `Idempotency-Key`) | `ATENCION`, `GERENTE` | 201 al crear con el pedido estable; 202 al crear si la espera se agota; 200 o 202 al repetir una clave (D7); 409 `CART_CODE_CONSUMED`, `CART_CODE_EXPIRED`, `CART_CODE_NOT_FOUND`, `ORDER_IDEMPOTENCY_CONFLICT`; 400 por forma; 422 por campo |
| `GET /orders/:id` | `ATENCION`, `GERENTE`; `DESPACHO` solo si el pedido es `PAID` | 200; 404 `ORDER_NOT_FOUND` |
| `POST /orders/:id/confirm-payment` | `ATENCION`, `GERENTE` | 200, 202; 404 `ORDER_NOT_FOUND`; 409 `ORDER_TRANSITION_CONFLICT` |
| `POST /orders/:id/cancel` | `ATENCION`, `GERENTE` | 200; 404 `ORDER_NOT_FOUND`; 409 `ORDER_TRANSITION_CONFLICT` |

Sin sesión, toda ruta que no es pública responde 401; con sesión y otro rol, 403. Despacho que pide un pedido que no está `PAID` recibe 404 `ORDER_NOT_FOUND`, igual que con un id inexistente, para no revelar qué pedidos existen. El controlador lo decide por roles: si quien consulta no tiene `ATENCION` ni `GERENTE`, llama a `GetOrderUseCase` con `onlyPaid: true`, y el caso de uso lanza `OrderNotFoundError` si el pedido no está `PAID`.

**400 o 422.** Los esquemas Zod de las rutas validan solo tipos y forma (que `customer` sea un objeto, que `lines` sea una lista de objetos con `variantId` texto y `units` entero, que `deliveryMode` sea texto); un fallo ahí responde 400, como ya esperan las pruebas existentes. Toda validación de negocio sale de los casos de uso con `FieldValidationError` (422) y el campo:
- `customer.phone`: no cumple E.164 (D10);
- `customer.name`: más de 80 caracteres o vacío tras recortar (D10);
- `idempotencyKey`: falta o no cumple el formato (D8);
- `cartCode`: llegan a la vez código y líneas, o no llega ninguno de los dos;
- `lines`: lista vacía, o más líneas o unidades que `CART_MAX_LINES` y `CART_MAX_UNITS` (también en `POST /public/carts`);
- `lines[i].units`: menos de 1;
- `lines[i].variantId` y `cartLines[i].variantId`: variante inexistente, inactiva o no publicada (D8 y D9), o repetida en `lines`;
- `deliveryMode`: no es `DELIVERY` ni `PICKUP`;
- `ref`: no cumple `^[a-z0-9_-]{1,32}$`.

`POST /orders` recibe `{ customer: { phone, name? }, cartCode? | lines?, deliveryMode, ref?, recipientName? }`, con exactamente uno de `cartCode` o `lines`, y la cabecera `Idempotency-Key`. El pedido de respuesta lleva `id`, `number` (creciente y legible; puede tener huecos), estado, origen, modalidad, `ref`, clienta (`customerId`), `createdBy` (el id de la persona que creó el pedido; nulo si lo creó el agente) y contacto (teléfono y nombre de la clienta y nombre de quien recibe, que el controlador suma con `GetOrderContactUseCase`; el resultado del caso de uso no los trae), líneas con `lineNo`, variante, SKU, unidades, precio, estado de la línea y estado real de su reserva con vencimiento y fin de congelamiento (leídos con `OrderReservationsPort.listByHolder`), total, intento, `paymentClaimedAt`, `paymentClaimedBy`, `paidAt`, `rejectReason`, `expireReason`, `attentionReason` y fechas.

Errores del pedido: `PairLimitExceededError`, `CartCodeConsumedError`, `CartCodeExpiredError` y `CartCodeNotFoundError` extienden `ConflictError`; `OrderTransitionConflictError` extiende `ConflictError` con `ORDER_TRANSITION_CONFLICT`; `OrderIdempotencyConflictError` extiende `ConflictError` con `ORDER_IDEMPOTENCY_CONFLICT`; `OrderNotFoundError` extiende `NotFoundError` con `ORDER_NOT_FOUND`; `CartCodeUnavailableError` extiende `DomainError` con `CART_CODE_UNAVAILABLE` (D9). **Cambio en `shared`:** las clases base de `src/shared/domain/errors/domain.error.ts` declaran hoy `readonly code = '…'`, que infiere un tipo literal, y una subclase con otro código no compila (TS2416). Pasan a declarar `readonly code: string = '…'`, con el mismo valor por defecto, para que cada error del pedido fije el suyo.

`POST /orders` se mantiene para el personal porque el negocio cierra ventas por llamada; además lo usan las e2e de la puerta.

### D12. Datos y configuración

Migraciones nuevas (cada una con su `down`):

1. `1794900000001-AddStockReservations`:
   - Amplía `stock_commands`: CHECK de tipo con los siete tipos; `reservation_id uuid`, `holder_ref varchar(64)` y `line_no smallint` con sus CHECK (D2: `holder_ref` y `line_no` no nulos en `RESERVE` y `SELL`, nulos en los demás); `ALTER COLUMN type_code DROP NOT NULL` con el CHECK que lo exige nulo solo en `RESERVE`, `RELEASE` y `EXPIRE`; índice por `reservation_id`.
   - Crea `stock_reservations`: `id uuid` como clave primaria (el `reservationId` que genera `orders`), `variant_id` con FK a `product_variants`, `holder_ref varchar(64)`, `line_no smallint`, `units int CHECK (units >= 0)`, `status varchar(10)` con CHECK, `reject_reason varchar(20)` (nulo) con CHECK de valores (`INSUFFICIENT_STOCK`, `LINE_ALREADY_HELD`, `PROCESSING_FAILED`), `sale_failed boolean NOT NULL DEFAULT false`, `expire_attempts smallint NOT NULL DEFAULT 0 CHECK (expire_attempts >= 0)`, `expire_retry_at timestamptz` (nulo; D4), `expires_at`, `frozen_until`, `created_at`, `updated_at` y `resolved_at`.
   - CHECK de coherencia: `ACTIVE` exige `expires_at`; `FROZEN` exige `frozen_until`; `reject_reason` no nulo si y solo si el estado es `REJECTED`; `holder_ref` y `line_no` solo pueden ser nulos en la fila de cierre previo (`RELEASED` con 0 unidades).
   - Índices: parciales para el barrido (`expires_at WHERE status = 'ACTIVE'`, `frozen_until WHERE status = 'FROZEN'`), por `holder_ref` (la lectura por titular), y el único parcial `(holder_ref, line_no) WHERE status IN ('ACTIVE','FROZEN','SOLD')`.
   - El `down` restaura `type_code NOT NULL` y `CK_stock_commands_type` con los tres tipos, y se niega a correr si existe algún comando de reserva (lanza un error con la cantidad). Los `SELL` tienen movimientos inmutables que apuntan a ellos y no se pueden borrar sin romper el kardex.
2. `1794900000002-CreateCustomers`: `customers` (`id`, `phone varchar(16) UNIQUE`, `name varchar(80)`, fechas).
3. `1794900000003-CreateOrders`:
   - `orders`: `id uuid`, `number bigint` por identidad y único, `customer_id` con FK, `source`, `status`, `delivery_mode`, `ref varchar(32)` (nulo), `recipient_name varchar(80)` (nulo), `attempt`, `status_since`, `payment_claimed_at` (nulo), `payment_claimed_by uuid` (nulo), `paid_at` (nulo), `reject_reason`, `expire_reason` y `attention_reason` (nulos), `cart_code char(8)` (nulo), `created_by uuid` (el id de la persona que creó el pedido; nulo si lo creó el agente), `idempotency_key varchar(64) NOT NULL UNIQUE`, `request_hash char(64) NOT NULL`, fechas, con CHECK de valores, índice `(customer_id, status)` e índice parcial `(id) WHERE status <> 'PAID'` para el recorrido de la conciliación periódica (la consulta filtra además los cerrados por `status_since`).
   - `order_lines`: `order_id`, `line_no`, `variant_id` con FK, `units > 0`, `price_cents > 0`, `sku`, `reservation_id` único, `reservation_status`, `reject_reason` (nulo); clave `(order_id, line_no)`.
   - `carts`: `code char(8)` como clave primaria, `lines jsonb`, `ref`, `expires_at`, `consumed_at` (nulo), `order_id uuid` (nulo), `created_at`, con índice por `expires_at`. `order_id` no tiene clave foránea: `OrdersRepository.create` consume el código (paso 3 de D8) antes de insertar el pedido (paso 4) en la misma transacción, y una FK inmediata fallaría; además, un carrito consumido se conserva como historia aunque el pedido no se lea nunca desde el carrito.

Variables nuevas en `env.schema.ts`. Cada una es un entero dentro de sus límites, salvo las dos que dicen otra cosa; un valor por debajo del mínimo, por encima del máximo o que no es del tipo pedido impide arrancar la API, y el error nombra la variable:

| Variable | Por defecto | Límites | Capacidad |
|---|---|---|---|
| `RESERVATION_TTL_SECONDS` | 1800 | 1 a 86400 | `stock-reservations` |
| `RESERVATION_CONFIRM_HOLD_SECONDS` | 900 | 60 a 3600 | `stock-reservations` |
| `RESERVATION_SWEEPER` | `on` | `on` u `off` | `stock-reservations` |
| `RESERVATION_SWEEP_MS` | 15000 | 100 a 30000 | `stock-reservations` |
| `ORDER_MAX_PAIRS_PER_CUSTOMER` | 2 | 1 a 20 | `order-lifecycle` |
| `ORDER_SETTLE_WAIT_MS` | 5000 | 0 a 15000 | `order-lifecycle` |
| `ORDER_RESERVING_TIMEOUT_SECONDS` | 120 | 5 a 3600 | `order-lifecycle` |
| `CART_MAX_LINES` | 10 | 1 a 50 | `cart-codes` |
| `CART_MAX_UNITS` | 10 | 1 a 50 | `cart-codes` |
| `CART_TTL_SECONDS` | 86400 | 60 a 604800 | `cart-codes` |
| `CART_ISSUE_LIMIT` | 20 | 1 a 1000 | `cart-codes` |
| `CART_ISSUE_WINDOW_SECONDS` | 600 | 1 a 86400 | `cart-codes` |
| `TRUST_PROXY` | `loopback` | número de saltos, `true`/`false`, o lista de direcciones o subredes (D9); una lista vacía o con una entrada que no es dirección, subred ni nombre de Express impide arrancar | `cart-codes` |

Además, `ORDER_RESERVING_TIMEOUT_SECONDS` MUST ser menor que `RESERVATION_TTL_SECONDS`: si es mayor o igual, la API no arranca y el error nombra las dos variables. Si no, un pedido podría vencer por plazo cuando sus reservas ya vencieron, o al revés, con resultados distintos según el orden.

La aplicación no puede leer `ConfigService`. Los valores llegan por dos tokens:
- `RESERVATION_SETTINGS` (`inventory/application/ports`): `{ ttlSeconds, confirmHoldSeconds }`.
- `ORDER_SETTINGS` (`orders/application/ports`): `{ maxPairsPerCustomer, settleWaitMs, settlePollMs, reservingTimeoutSeconds, closedWatchSeconds, cartMaxLines, cartMaxUnits, cartTtlSeconds }`. `settlePollMs` vale 100; `reservingTimeoutSeconds` toma `ORDER_RESERVING_TIMEOUT_SECONDS`, y `closedWatchSeconds`, `RESERVATION_CONFIRM_HOLD_SECONDS` (cuánto tiempo la conciliación periódica sigue mirando un pedido `EXPIRED`, `CANCELLED` o `REJECTED`, D6).

Cada módulo los arma desde `ConfigService` con `useFactory`.

### Puertos nuevos y firmas

Repositorios (`domain`):
- `StockReservationsRepository` (`inventory/domain`):
  - `findDue(now, limit): Promise<DueReservation[]>`, con `DueReservation = { reservationId, variantId, units, dueAt, generation }`: las reservas vencidas a las que esta pasada tiene que encolar un `EXPIRE`, ordenadas por `dueAt` (`expires_at` o `frozen_until`), con la generación que toca (0 si no hay ninguna). Las reglas de D4 se resuelven dentro de esta consulta: no devuelve las que tienen el último `EXPIRE` `PENDING` ni las que esperan los 10 minutos desde la generación 4, así que no ocupan el lote.
  - `freezeAll(holderRef, reservationIds, now, holdSeconds): Promise<boolean>` (D3; pone en 0 `expire_attempts` y en nulo `expire_retry_at` de las que congela).
  - `deferExpiry(reservationId, until): Promise<void>`: fija `expire_retry_at` tras un encolado fallido (D4).
  - `findByHolder(holderRef): Promise<HolderReservationRow[]>`, con las columnas de `ReservationSnapshot` (D3).
  - `overdueCount(now): Promise<number>`.
  
  No se exporta fuera de `inventory`.
- `ReservationCommandsRepository` (`inventory/domain`): `enqueueAll(commands: ReservationCommand[]): Promise<number>`, que devuelve cuántos comandos creó (una clave que ya existía no cuenta).
- `OrdersRepository` (`orders/domain`):
  - `create(order: Order, guard: { idempotency: { key: string; requestHash: string }; pairLimit: number | null; cartCode: CartCode | null }, now): Promise<{ order: Order; replayed: boolean }>` (pasos en el orden de D8);
  - `findByIdempotencyKey(key): Promise<Order | null>`;
  - `findOpenByCustomer(customerId): Promise<Order[]>` (`RESERVING`, `RESERVED` o `CONFIRMING`);
  - `modify<T>(id, fn: (order: Order) => T, now): Promise<{ order: Order; result: T }>`;
  - `findById(id): Promise<Order | null>`;
  - `findIdByReservationId(reservationId): Promise<string | null>` (por la reserva vigente de una línea, que `order_lines.reservation_id` guarda y es única; la conciliación solo la usa cuando el aviso no trae `holderRef`);
  - `findForReconciliation(afterId: string | null, closedSince: Date, limit): Promise<string[]>`: ids mayores que `afterId`, por id ascendente, de pedidos `RESERVING`, `RESERVED` o `CONFIRMING`, o `EXPIRED`, `CANCELLED` o `REJECTED` con `status_since > closedSince`.
- `CartsRepository` (`orders/domain`): `insert(cart: Cart): Promise<boolean>` (false si el código choca); `purgeExpired(now, limit): Promise<number>`; `findByCode(code: CartCode): Promise<Cart | null>`.
- `CustomersRepository` (`customers/domain`): `register(phone: PhoneNumber, name: CustomerName | null): Promise<Customer>`; `findById(id): Promise<Customer | null>`.

Servicios (`application`):
- `OrderReservationsPort`: `listByHolder(holderRef): Promise<ReservationSnapshot[]>` y `freezeAll(holderRef, reservationIds, now): Promise<boolean>` (D3). Casos de uso que `inventory` exporta para su adaptador: `FreezeHolderReservationsUseCase.execute({ holderRef, reservationIds, now }): Promise<boolean>` y `ListHolderReservationsUseCase.execute(holderRef): Promise<HolderReservationView[]>`.
- `CustomerDirectoryPort`: `register(phone: string, name: string | null): Promise<string>` (id de la clienta; los errores de validación salen como `FieldValidationError` en `customer.phone` y `customer.name`, D10); `find(id): Promise<{ id, phone, name } | null>`. Lo implementa `CustomersDirectoryAdapter` sobre `RegisterCustomerUseCase` y `FindCustomerUseCase`, que `CustomersModule` exporta.
- `CatalogPricingPort`: `price(variantIds: string[]): Promise<Map<string, VariantPricing>>`, con `VariantPricing = { variantId, sku, productName, size, color, priceCents, available, published }`.
- `SettleWaiterPort`: `waitUntil(orderId, settled: (status: OrderStatus) => boolean, timeoutMs): Promise<Order>`. `PollingSettleWaiter` usa además la ayuda de espera `SLEEP` (D7), que no es un puerto.
- `ClockPort` y `CLOCK` pasan a `src/shared/application/clock.port.ts`, con un solo `SystemClock` (`src/shared/infrastructure/clock/system-clock.ts`) y un solo `FakeClock` (`src/shared/testing/fake-clock.ts`). Los provee `ClockModule` (`src/shared/infrastructure/clock/clock.module.ts`), que registra `{ provide: CLOCK, useClass: SystemClock }` y la ayuda de espera `{ provide: SLEEP, useValue: sleep }` (D7), y los exporta; lo importan `InventoryModule` (que deja de registrar el suyo, `inventory.module.ts:74`) y `OrdersModule`. Las pruebas lo sustituyen con `overrideProvider(CLOCK).useValue(fakeClock)`.

### Recorrido de un pedido por la línea

```
 POST /orders --> PlaceOrder: busca la clave; lee el carrito (sus lineas) o las lineas del cuerpo;
                  precios; registra clienta (su transaccion); luego en otra transaccion:
                  bloquea por clienta, cuenta pares, consume codigo,
                  inserta pedido RESERVING + order.placed
                     |
                     v  despachador
 inventory.order-events: RELEASE del intento anterior, luego RESERVE por linea (1 transaccion)
                     |
                     v  cola, carril de la variante
 ReservationPolicy: ACTIVE o REJECTED + reservation.activated o .rejected  (1 transaccion)
                     |
                     v  despachador
 orders.reservation-events --> ReconcileOrder: lee las reservas del titular;
                  modify: reconcile -> lineas ACTIVE; si estan todas,
                  RESERVED + order.reserved  (1 transaccion)
                     |
                     v
 PlaceOrder ve RESERVED en el sondeo --> 201
```

Confirmar el pago repite la vuelta: `ConfirmPayment` lee las reservas, concilia y anota el pago, congela, pasa a `CONFIRMING` y publica `order.payment_confirmed`. El suscriptor de inventario encola `SELL`. La cola deja la reserva `SOLD`, baja la existencia y publica `stock.applied` y `reservation.sold`. El suscriptor de pedidos concilia, el pedido queda `PAID` y `ConfirmPayment` responde 200. Si algún aviso se pierde, la conciliación periódica lleva el pedido al mismo estado.

### Ubicación de cada pieza

**`inventory`**
- *domain:* `StockReservation` (entidad, con `rejectReason` y `saleFailed`), `ReservationStatus`, `ReservationCommand` (entidad, comparte tabla), `ReservationCommandType`, `ReservationPolicy`, eventos `ReservationActivated`, `ReservationRejected`, `ReservationReleased`, `ReservationExpired`, `ReservationSold`, `ReservationSaleRejected` (objetos de valor), `ReservationId` y `HolderRef` (objetos de valor), `RejectReason` ampliado, `ReservationDecision`, `ReservationState` y `ReservationSettings`, `DueReservation`, `HolderReservationRow` (la fila que devuelve `findByHolder`), puertos `StockReservationsRepository` y `ReservationCommandsRepository`.
- *application:* `EnqueueReservationCommandUseCase` y `SweepDueReservationsUseCase` (no se exportan: los usan solo el suscriptor y el barrido de `inventory`), `FreezeHolderReservationsUseCase` y `ListHolderReservationsUseCase` (exportados), `ProcessNextStockCommandUseCase` (ahora con los dos decisores y el resultado por `kind`, D2), `ReservationDecider` y el token `RESERVATION_SETTINGS` en `inventory.ports.ts`, comandos y resultados en `dtos/reservation.dtos.ts` (`ReservationCommandResult`, `HolderReservationView`), `overdueReservations` en `stock.dtos.ts` y en `GetQueueStatusUseCase`.
- *infrastructure:* `TypeOrmStockProcessingAdapter` ampliado con `ReservationCommandHandler` (archivo propio, misma transacción, una función por tipo) y `failed()` en una transacción, `TypeOrmReservationCommandsRepository`, `TypeOrmStockReservationsRepository`, filas y conversores en `inventory.rows.ts`, `ReservationSweeper` (`queue/`), `OrderEventsSubscriber` y `OrderEventReader` (`events/`). `InventoryModule` registra los tokens nuevos, `RESERVATION_SETTINGS` con `useFactory`, importa `ClockModule`, y exporta `FreezeHolderReservationsUseCase` y `ListHolderReservationsUseCase`.
- *testing:* `InMemoryStockReservations` e `InMemoryReservationCommands` (sobre `InMemoryStockStore`), `InMemoryStockProcessing` con reservas, un decisor de prueba que siempre lanza (para agotar reintentos), y las suites de contrato.

**`orders`**
- *domain:* `Order` (con `reconcile`, `reconcileWithoutRead`, `claimPayment`, `confirmPayment`, `completeConfirmation`, `startAttempt` y `cancel`, todas funciones puras; ver D6), `ReconcileReport`, `ConfirmStep`, `OrderLine`, `OrderStatus`, `LineStatus`, `OrderSource`, `DeliveryMode`, `AttentionReason` (con `PAYMENT_ON_CLOSED_ORDER`), `ExpireReason`, `OrderRejectReason`, `ReservationSnapshot`, `CartCode`, `Cart`, `Ref`, `Units`, eventos del pedido (objetos de valor), errores (D11), puertos `OrdersRepository` y `CartsRepository`.
- *application:* `PlaceOrderUseCase`, `ConfirmPaymentUseCase`, `CancelOrderUseCase`, `ReconcileOrderUseCase`, `ReconcileOpenOrdersUseCase`, `GetOrderUseCase`, `GetOrderContactUseCase`, `ListOpenOrdersByCustomerUseCase`, `IssueCartUseCase`, `ReadCartUseCase`; puertos `OrderReservationsPort`, `CustomerDirectoryPort`, `CatalogPricingPort`, `SettleWaiterPort` y el token `ORDER_SETTINGS`; DTOs de comando y resultado.
- *infrastructure:* `TypeOrmOrdersRepository` (bloqueo por clienta, conteo, consumo del código, `modify` y outbox), `TypeOrmCartsRepository`, `SqlCatalogPricing`, `InventoryOrderReservationsAdapter` (`inventory/`), `CustomersDirectoryAdapter` (`customers/`), `PollingSettleWaiter` (`settle/`), `OrdersReconciler` (`queue/`), `ReservationEventsSubscriber` y `ReservationEventReader` (`events/`), `OrdersController`, `CartsController`, `PublicCartsController`, `CartIssueThrottlerGuard`, DTOs Zod de petición y respuesta (solo forma, D11). `OrdersModule` importa `InventoryModule`, `CustomersModule` y `ClockModule`.
- *testing* (`orders/testing`): `InMemoryOrdersRepository`, `InMemoryCartsRepository`, `CollidingCartsRepository` (envuelve al anterior y reporta choque en los primeros N `insert`, D9), `FakeOrderReservations` (reservas por titular que la prueba fija o hace avanzar, y `freezeAll` con las reglas de D3), `FakeCustomerDirectory`, `FakeCatalogPricing`, `ImmediateSettleWaiter`, una `SLEEP` de prueba que avanza el `FakeClock` y registra las pausas, y las suites de contrato.

**`customers`**
- *domain:* `Customer`, `PhoneNumber`, `CustomerName`, puerto `CustomersRepository`.
- *application:* `RegisterCustomerUseCase` y `FindCustomerUseCase` (exportados por `CustomersModule`).
- *infrastructure:* `TypeOrmCustomersRepository`.
- *testing* (`customers/testing`): `InMemoryCustomersRepository` y su suite de contrato.

**`catalog`**
- *infrastructure:* `published.sql.ts` con el fragmento `PUBLISHED` exportado.

**`shared`**
- *domain:* `domain.error.ts` con `readonly code: string` en las clases base (D11).
- *application:* `clock.port.ts` (`ClockPort`, `CLOCK`).
- *infrastructure/clock:* `SystemClock`, `sleep.ts` (`SLEEP`, `Sleep`) y `ClockModule`. *testing:* `FakeClock` y la `SLEEP` de prueba.
- *infrastructure/database:* `advisory-locks.ts`.
- *infrastructure/events:* registro de suscriptores en `onModuleInit` de `EventDispatcher`.
- *infrastructure/http:* `configure-http.ts` (`configureHttp`) y `throttling.module.ts`.
- *infrastructure/config:* variables nuevas.
- `main.ts`: crea una `NestExpressApplication` y llama a `configureHttp`.

### Pruebas de contrato por puerto

Un contrato por puerto, que corre contra el fake y contra la implementación real, es regla del proyecto (`openspec/config.yaml`); por eso se mantiene aunque algunos puertos sean pequeños.

| Puerto | Capa | Implementación real | Fake | Contrato (fake y Postgres) |
|---|---|---|---|---|
| `StockReservationsRepository` | `inventory/domain` | `TypeOrmStockReservationsRepository` | `InMemoryStockReservations` | `stock-reservations-repository.contract.ts`: congelar todas o ninguna (id sin fila, de otro titular, `SOLD`, `RELEASED`, ids repetidos), congelar idempotente, no revivir una vencida (`ACTIVE` ni `FROZEN`), leer por titular con línea, estado, motivo de rechazo, vencimientos y venta fallida, sin la fila de un cierre previo; buscar vencidas en orden de vencimiento con su generación (0 sin sufijo; tras `NOT_DUE` o un fallo, 1 a 3 en la pasada siguiente y desde la 4 solo con 10 minutos o más, a 599 s no y a 600 s sí; ninguna con `EXPIRE` pendiente); contar las retenidas; `expire_attempts` y `expire_retry_at` (actualizados por `NOT_DUE`, por `failed()` y por `deferExpiry`; puestos a 0 y nulo al congelar); `freezeAll` con lista vacía |
| `ReservationCommandsRepository` | `inventory/domain` | `TypeOrmReservationCommandsRepository` | `InMemoryReservationCommands` | `reservation-commands-repository.contract.ts`: claves, conflicto entre grupos, orden con comandos de movimiento, encolado de varios en una transacción, cuenta de creados sin las claves repetidas, titular y línea obligatorios en `RESERVE` y `SELL` |
| `StockCommandProcessingPort` (ampliado) | `inventory/application` | `TypeOrmStockProcessingAdapter` | `InMemoryStockProcessing` | `stock-command-processing.contract.ts` ampliado: cada fila de la tabla de D2, unidades de `RELEASE`, `EXPIRE` y `SELL` tomadas de la fila, 50 reservas del último par, vender la última unidad reservada, venta con `SALE` desactivado, carril mezclado, vender contra vencer en los dos órdenes, cierre previo, línea ocupada por `ACTIVE`, `FROZEN` y `SOLD`, `RESERVE` sobre una variante sin fila de nivel, reintentos agotados con evento (`RESERVE` con la fila `REJECTED` y su motivo, `SELL` con la venta fallida marcada, `SELL` sin fila con estado nulo y el titular y la línea del comando) y sin pisar una fila de cierre previo, `EXPIRE` agotado sin evento y con el error de su generación registrado, `failed()` sin efecto cuando otro proceso ya resolvió el comando, `SELL` sobre una `FROZEN` vencida sin barrer |
| `OrdersRepository` | `orders/domain` | `TypeOrmOrdersRepository` | `InMemoryOrdersRepository` | `orders-repository.contract.ts`: clave de idempotencia (búsqueda por clave, repetida, repetida a la vez con el mismo código de carrito y las dos reciben el mismo pedido, con otro contenido, sin contar para el tope ni tocar el código), límite por clienta, consumo del código en la misma transacción, pedidos abiertos por clienta, número creciente (compara dos seguidos), eventos guardados con el cambio, `modify` devuelve el resultado de `fn` y guarda aunque el caso de uso lance después, carrera entre una conciliación y «Confirmar pago», `statusSince` solo en cada cambio de estado, búsqueda por `reservationId`, recorrido para la conciliación (estados incluidos, `EXPIRED`, `CANCELLED` y `REJECTED` dentro y fuera de la ventana, por id desde `afterId`, hasta el límite) |
| `CartsRepository` | `orders/domain` | `TypeOrmCartsRepository` | `InMemoryCartsRepository` | `carts-repository.contract.ts`: emisión, choque de código (`insert` devuelve `false`), lectura sin consumo, purga acotada que conserva los consumidos |
| `CustomersRepository` | `customers/domain` | `TypeOrmCustomersRepository` | `InMemoryCustomersRepository` | `customers-repository.contract.ts`: idempotencia, también a la vez, nombre conservado, nombre completado |
| `OrderReservationsPort` | `orders/application` | `InventoryOrderReservationsAdapter` (sobre los casos de uso exportados de `inventory`) | `FakeOrderReservations` | `order-reservations.contract.ts`: leer por titular (vigentes y de intentos anteriores, con línea, estado, motivo de rechazo, vencimientos y venta fallida; sin las que no tienen fila); congelar todas o ninguna con el plazo de inventario (otro titular, sin fila, `SOLD`, `RELEASED`, ids repetidos) |
| `CustomerDirectoryPort` | `orders/application` | `CustomersDirectoryAdapter` | `FakeCustomerDirectory` | `customer-directory.contract.ts`: registrar y encontrar; teléfono y nombre inválidos como error por campo |
| `CatalogPricingPort` | `orders/application` | `SqlCatalogPricing` | `FakeCatalogPricing` | `catalog-pricing.contract.ts`: solo publicadas, variante inactiva de un producto con otra activa, precio del servidor, disponibilidad con reservadas |
| `SettleWaiterPort` | `orders/application` | `PollingSettleWaiter` | `ImmediateSettleWaiter` | `settle-waiter.contract.ts` (con el `FakeClock` y la `SLEEP` de prueba): devuelve al cumplirse la condición, devuelve el pedido en tránsito al agotar el plazo, con plazo 0 no pide ninguna pausa |
| `ClockPort` (movido a `shared`) | `shared/application` | `SystemClock` | `FakeClock` | `clock.contract.ts`: la hora avanza y nunca retrocede; el fake avanza solo cuando se le pide |

Además de los contratos, el dominio del pedido tiene pruebas unitarias de `reconcile`: una por cada regla de la tabla de conciliación (también las que las rutas no alcanzan, con el estado construido), más la lectura vieja, la repetida y la de un intento anterior.

## Risks / Trade-offs

- **[La espera tarda más de lo previsto]** La latencia del caso normal se estima en cerca de 1 s. → Una e2e con umbral (D7) crea 20 pedidos seguidos y falla si el p95 pasa de 2000 ms. Si falla, se agrega un aviso en proceso que despierte al despachador y a la cola, sin cambiar el contrato. La espera ya devuelve 202 al agotarse, así que nadie se queda colgado.
- **[Un suscriptor no registrado pierde eventos]** Hoy el registro solo ocurre en `dispatchOnce`, y las pruebas vacían `event_subscribers`. → D7: registro en `onModuleInit`, antes de `listen`, con una prueba que publica con el despachador apagado y cuenta entregas. Las ayudas de prueba que vacían la base vuelven a registrar después de vaciar.
- **[Avisos perdidos]** Si una entrega queda en «necesita revisión», el pedido no recibe el aviso de una reserva, también con las ventas ya aplicadas. → El pedido no depende de los avisos: la conciliación periódica (D6) recorre los pedidos `RESERVING`, `RESERVED`, `CONFIRMING` y los `EXPIRED` recientes, lee el estado real de sus reservas y aplica la tabla. Un `RESERVING` sin resolver queda `EXPIRED` con `RESERVING_TIMEOUT` a los 120 s o más, y un `CONFIRMING` con reservas vivas termina cuando vence el congelamiento corto (D3). El estado de la cola muestra las entregas en revisión y el Gerente las reintenta (`POST /inventory/event-deliveries/:id/retry`).
- **[El barrido apagado]** Con `RESERVATION_SWEEPER=off` no corren ni el barrido ni la conciliación periódica: las reservas vencidas no se liberan y un pedido cuyo aviso se perdió no se concilia. → Es un interruptor para pruebas y para la vuelta atrás; en operación normal está `on`, y el estado de la cola muestra `overdueReservations` si se deja apagado.
- **[Carrera entre una conciliación y «Confirmar pago»]** Un aviso `reservation.expired` puede llegar mientras una persona confirma. → Las dos pasan por `OrdersRepository.modify`, que bloquea la fila del pedido: una espera a la otra, y «Confirmar pago» concilia primero y decide con el estado que queda (D6). Una prueba de contrato cubre la carrera.
- **[Vuelta atrás con reservas vivas]** El código anterior no puede leer un comando de reserva pendiente, y un solo `RESERVE` pendiente frena la cola de todas las variantes. → El plan de migración fija el orden: apagar barrido y despachador, esperar a que no queden comandos de reserva pendientes, cerrar por script las reservas vivas y solo entonces volver al código anterior.
- **[Reserva vencida que no se libera]** Un `EXPIRE` o un `RELEASE` agotado deja el par retenido. → El barrido vuelve a encolar el vencimiento con una clave de generación: 3 generaciones seguidas y después una cada 10 minutos, sin límite (D4). Cuando se corrige la causa, la reserva se libera sola, sin intervenir la base a mano. Mientras tanto, el Gerente ve `overdueReservations` en el estado de la cola y un error por generación en el registro de la API. Un `RELEASE` agotado retiene el par hasta el vencimiento de la reserva (30 min si está `ACTIVE`, 15 min si está `FROZEN`) y desde ahí lo atiende el mismo barrido.
- **[Muchas vencidas a la vez]** Tras un Live puede haber cientos de vencidas. → El barrido las toma en orden de vencimiento, salta las que ya tienen `EXPIRE` pendiente y, si una pasada llena el lote de 100, corre la siguiente sin esperar (D4). Así la puerta de 60 s vale también con cientos de vencidas.
- **[El tipo `SALE` lo edita el Gerente]** Puede renombrarlo o desactivarlo. → La venta de una reserva usa el código `SALE`, que no cambia nunca ni se borra (triggers), y no valida que esté activo: es un camino del sistema, como un comando ya aceptado. Renombrarlo solo cambia el nombre en el historial. Una prueba desactiva `SALE` y vende igual.
- **[IP real detrás de la tienda]** Sin `trust proxy`, todas las clientas comparten la IP de la tienda y el límite. → `TRUST_PROXY` limitado a la dirección de la tienda y `X-Forwarded-For` desde el servidor de la tienda (bloque 3). Confiar en cualquier origen dejaría falsificar la IP, por eso el valor por defecto es `loopback`, y un aviso señala una cabecera de un origen no confiable. `trust proxy` también cambia `request.ip` del límite de inicio de sesión; una prueba comprueba que no cambia su comportamiento. El límite vive en memoria por instancia.
- **[Entregas de más]** Cada suscriptor recibe todos los eventos, incluidos `stock.applied` y los de su propio contexto. → Ignorar un tipo desconocido es una sola comparación. Si el volumen molesta, se agrega un filtro por tipo en el registro.
- **[Pool de conexiones]** El pool tiene como máximo 10 conexiones y una espera sin límite por una libre (Context). Un bloqueo sin salida solo ocurre si varias operaciones retienen una conexión mientras piden otra. → Hoy solo `countAttempt` lo hace, y corre en un único bucle, así que retiene como mucho 2 conexiones a la vez. Ninguna operación nueva de este change pide una segunda conexión con una transacción abierta: conciliar, «Confirmar pago» y cancelar leen las reservas antes de abrir la transacción del pedido, y «Confirmar pago» congela entre sus dos `modify` (D6); `OrdersRepository.create` y `modify` hacen todo con su propio `manager`; el manejador de reservas trabaja dentro de la transacción del adaptador y `failed()` usa una sola transacción. Por eso las peticiones simultáneas esperan su turno en el pool, pero nunca se bloquean entre sí.
- **[Una reserva bloquea el cambio de SKU]** `SqlVariantHasMovements` mira `stock_commands`. → Se acepta: una variante con pedidos no debería cambiar de SKU.
- **[Venta parcial]** Si en un pedido de varias líneas una venta se aplica y otra no, el pedido queda `EXPIRED` con `SALE_NOT_APPLIED` y líneas `SOLD`. → Un pago tardío solo vuelve a apartar las líneas no vendidas, el índice de línea ocupada impide vender dos veces la misma, la regla (a) de D6 marca vendida una línea ocupada por una reserva `SOLD`, y la persona ve el caso. Si se cancela, la existencia de la línea vendida vuelve solo con un ingreso manual.
- **[Venta después de cerrar sin aviso]** La conciliación periódica deja de mirar un pedido `EXPIRED`, `CANCELLED` o `REJECTED` cuando lleva `RESERVATION_CONFIRM_HOLD_SECONDS` o más en ese estado. Si un `SELL` todavía en el carril se aplica después de eso y su aviso `reservation.sold` queda en «necesita revisión», el pedido no guarda `SALE_AFTER_CLOSE`. → Se acepta: el `SELL` se encoló antes del cierre en el mismo carril y se procesa en segundos, mucho antes de 900 s; la venta queda en el kardex y en la reserva `SOLD`, y el Gerente ve la entrega en revisión; al reintentarla, el pedido concilia y abre el caso.
- **[Costo de la conciliación periódica]** Cada pasada lee las reservas de hasta 100 pedidos y bloquea su fila un momento. → Con N pedidos abiertos, una vuelta toma N/100 pasadas (con 1000 pedidos abiertos, 10 pasadas de 15 s); conciliar sin cambios no escribe estado ni publica, y los avisos que llegan por evento resuelven el caso normal sin esperar la vuelta.
- **[Carga del despachador]** 50 pedidos simultáneos generan cientos de entregas que un despachador de un solo hilo procesa en fila. → La puerta se comprueba por estados finales tras vaciar cola y entregas. Las respuestas que pasen de 5 s salen como 202, no como error.

## Migration Plan

1. Aplicar las tres migraciones. No cambian datos existentes. La prueba de migración comprueba que los comandos anteriores quedan iguales, que un `RESERVE` o un `SELL` sin `reservation_id`, sin `holder_ref` o sin `line_no` se rechaza, que una reserva `REJECTED` sin `reject_reason` se rechaza, y que la migración se deshace sin comandos de reserva.
2. Desplegar la API. Los suscriptores se registran al arrancar, el barrido y la conciliación arrancan y, mientras nadie cree pedidos, no hay ningún comando de reserva.
3. La tienda y el panel no cambian en este bloque.
4. **Vuelta atrás**, en este orden:
   1. Poner `RESERVATION_SWEEPER=off` y `EVENT_DISPATCHER=off`, y dejar de crear pedidos.
   2. Esperar a que no quede ningún comando de reserva pendiente, con una consulta por tipo (`SELECT count(*) FROM stock_commands WHERE status = 'PENDING' AND type IN ('RESERVE','RELEASE','EXPIRE','SELL')`), porque `GET /inventory/queue` cuenta todos los tipos juntos.
   3. Cerrar por script las reservas `ACTIVE` y `FROZEN` (pasarlas a `RELEASED` y restar sus unidades de `reserved`), dejando `reserved` coherente con las reservas vivas.
   4. Solo entonces volver al código anterior. El `down` de la migración 1 solo corre si no existe ningún comando de reserva. Si ya hubo ventas, el esquema se queda y se vuelve atrás solo el código.
   
   Por qué este orden: el código anterior no puede leer una fila `RESERVE` pendiente. `toCommand` falla antes de contar el intento (`typeorm-stock-processing.adapter.ts:86-89`), el error corta el bucle de candidatos y `CANDIDATES` vuelve a elegir el mismo comando primero. Un solo `RESERVE` pendiente frena la cola de todas las variantes, incluidos los ingresos y salidas normales.

## Para los changes siguientes

- **`admin-orders-crm` (bloque 4):** congelar a mano (`POST /orders/:id/freeze`, `FreezeOrderUseCase`, congelar también desde `RESERVING`, tope de 24 horas con su propia variable); la prórroga única (`extendAll`, columna `extended`, `RESERVATION_EXTENSION_SECONDS`, `ExtendOrderReservationsUseCase`, aviso al equipo); el motivo `FREEZE_CAP` en `order.expired`; el índice para la lista de pedidos; qué ve Despacho además de los pedidos `PAID`; permisos de Atención en la pantalla de inventario.
- **`sales-agent` (bloque 2):** la conducta del agente tras un 202: reintentar con su misma clave de idempotencia, o consultar el pedido por su id o leer el código consumido, que trae el `orderId`, en lugar de crear otro; y pasar su presupuesto de tiempo como espera máxima (`maxWaitMs`) al crear y confirmar.
- **`shop-storefront-v2` (bloque 3):** dos specs vigentes dejan de ser exactos cuando la tienda envíe carritos y los pedidos registren a la clienta: la línea del pie «no se guardan datos personales» (`openspec/specs/shop-catalog-pages/spec.md:76`) y el `ref` «solo en una cookie» (`openspec/specs/shop-product-inquiry/spec.md:51`). Ese change modifica los dos.
- **`whatsapp-channel` (bloque 2):** registrar a la clienta con `RegisterCustomerUseCase` al recibir el primer mensaje; la señal de «adjunto recibido» que pedirá la prórroga de `admin-orders-crm`.

## Diferencias con el roadmap

Una tarea de documentación llevará esta tabla a `openspec/ROADMAP.md`.

| Punto del roadmap | Qué dice el roadmap | Qué hace este design | Por qué |
|---|---|---|---|
| «Reservas», estados del pedido | Cuatro estados: apartado, pago confirmado, cancelado y vencido | Siete: los cuatro (`RESERVED`, `PAID`, `CANCELLED`, `EXPIRED`) más `RESERVING`, `CONFIRMING` y `REJECTED` | Reservar y vender pasan por la cola, así que el pedido necesita estados de espera, y «no se pudo apartar» es distinto de «lo canceló una persona» (D6) |
| «Reservas», mecanismo de reserva | La primera decisión del design es si reservar es un comando de la cola o una escritura directa | Comando de la cola en el carril de la variante, con la respuesta en la misma petición | Un solo orden de llegada por variante y el patrón de `ARCHITECTURE.md` §12 (D2, D7) |
| «Reservas», tope por teléfono | 2 pares apartados como máximo por teléfono | El tope vale solo para pedidos del agente; el personal no tiene tope | Un pedido con más pares pasa a una persona, que tiene que poder apartarlo (D8) |
| «Reservas», congelar a mano y prórroga | Una persona congela hasta 24 horas; un adjunto da una prórroga de 30 minutos | No se construyen aquí; pasan a `admin-orders-crm` (bloque 4) | La puerta del bloque 1 no los mide, y los disparan el panel y el canal |
| «Reservas», congelamiento interno | No existe | «Confirmar pago» congela las reservas 15 minutos mientras se aplica la venta | Protege una venta de varias líneas y pone un límite al estado `CONFIRMING` (D3) |
| «Reservas», pago tardío | Si el par sigue libre el pedido vuelve a apartado; si no, se abre un caso | Igual, con un intento nuevo solo para las líneas no vendidas, y el aviso `PAYMENT_TO_CONFIRM` para que una persona confirme otra vez | Una persona confirma cada pago, y una línea ya vendida no se vuelve a vender (D6) |
| «Código del carrito», consumo | El código se consume cuando el agente aparta | Se consume al crear el pedido, aunque después el pedido quede `REJECTED` | Crear el pedido es el paso que aparta; habilitar otra vez el código tras un rechazo abriría carreras (D9) |
| «Código del carrito», demo | En la demo, el botón abre el simulador del panel | Fuera de este change | El botón llega con la tienda (bloque 3) y el simulador con el canal (bloque 2) |

## Decisiones tras la revisión

La revisión completa está en `review/ronda-1/consolidated_review_report.md`. El dueño no respondió las preguntas P1 a P6: las resolvió quien planifica este change, con `openspec/ROADMAP.md` y los hechos del negocio. El dueño puede cambiarlas; cada una dice qué partes del design tocaría.

- **P1.** Congelar a mano y prorrogar pasan a `admin-orders-crm`. Se mantienen el estado `FROZEN` y `freezeAll` como paso interno de «Confirmar pago», con `RESERVATION_CONFIRM_HOLD_SECONDS` (900 s) en lugar de `RESERVATION_FREEZE_CAP_SECONDS`. Como un vencimiento en `CONFIRMING` lleva el pedido a `EXPIRED` con `SALE_NOT_APPLIED`, ese plazo es el límite de `CONFIRMING` mientras haya reservas vivas. Se conserva el vencimiento dentro de la clave de `EXPIRE`, por la carrera entre el barrido y el congelamiento que explica D2 («Claves de idempotencia»). Cambiarla toca D3, D5 y D11.
- **P2.** Sale «Reintentar» (`POST /orders/:id/retry`, `RetryOrderUseCase`). Si un pedido vence sin pago, la persona crea uno nuevo. Se conserva en el dominio el intento nuevo, que usa el pago tardío. Cambiarla toca D6 y D11.
- **P3.** El pago tardío vuelve a apartar, como dice el roadmap: con el par libre, el pedido vuelve a `RESERVED` con el pago anotado y el motivo `PAYMENT_TO_CONFIRM`, y una persona confirma otra vez; sin par, queda `EXPIRED` con `LATE_PAYMENT_NO_STOCK`. Salen el pago en un solo clic, el motivo `PAYMENT_NOT_HELD` y el congelamiento al recibir el aviso de una reserva. Cambiarla toca D6.
- **P4.** El tope de 2 pares vale solo para pedidos de origen `AGENT`. Las acciones del personal no tienen tope (D8).
- **P5.** Despacho solo lee pedidos `PAID`; los demás le responden 404 `ORDER_NOT_FOUND` (D11).
- **P6.** Se mantiene `POST /orders` para el personal, porque el negocio cierra ventas por llamada (D11).

Además se recortó `order.release_requested`: todo evento que deja un estado lleva en `release` las reservas que el pedido deja, leídas del estado real (D6, «`release`»). `orders` usa el `ClockPort` movido a `shared` en lugar de uno propio. Lo que los revisores propusieron quitar y se mantiene tiene su razón escrita en su decisión: `GET /carts/:code` (D9), `POST /orders` para el personal (D11), `order.reserved`, `order.paid` y `reservation.released` (D6), y un contrato por puerto («Pruebas de contrato por puerto»).

En la quinta vuelta de corrección, el pedido dejó de decidir con el contenido de cada evento de reserva: concilia con el estado real de sus reservas (D6), y una conciliación periódica cubre los avisos perdidos. La clave de idempotencia de `POST /orders` pasó a ser obligatoria (D8).
