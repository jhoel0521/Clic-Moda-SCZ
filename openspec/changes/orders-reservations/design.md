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
- **Soporte de pruebas.** `startApp` compila e inicia el módulo sin pasar por `main.ts` (`test/support/http.ts:17-22`). `seedTokens` llama a `resetDatabase` (`test/support/identity.ts:19`), que llama a `truncateAll` (`test/support/db.ts:12-19`) y vacía todas las tablas, y `resetCatalog` vacía `event_subscribers` (`http.ts:59-61`). Después de eso, ningún evento crea entregas hasta la siguiente pasada del despachador.
- **Reloj.** `ClockPort` y `CLOCK` ya existen en `src/inventory/application/ports/inventory.ports.ts:23-26`, con `SystemClock` en `src/inventory/infrastructure/clock/` y `FakeClock` en `src/inventory/testing/fakes.ts`.
- **Otro contexto por un puerto.** `MediaReferencesPort` se define en la aplicación del contexto que lo usa y se implementa en `infrastructure/media`. `SqlVariantLookup` es una lectura SQL de solo lectura sobre tablas de otro contexto.
- **IP de la clienta.** `main.ts` no configura `trust proxy` y crea la app sin tipo de adaptador. El throttler solo está registrado en `identity` (`ThrottlerModule.forRoot(LOGIN_THROTTLER)`, `src/identity/identity.module.ts:43`). El navegador nunca llama a la API: el único `fetch` del cliente pide HTML a la propia tienda (`apps/shop/src/scripts/picker.ts:54`), y las llamadas a la API salen de `apiBase()` en el servidor de la tienda (`apps/shop/src/lib/api-server.ts`). Sin más configuración, `request.ip` es la IP de la tienda.
- **Errores HTTP.** `DomainErrorFilter` traduce por clase base (`ConflictError` a 409, `NotFoundError` a 404) y devuelve `error.code`, que cada clase fija (`src/shared/infrastructure/http/domain-error.filter.ts:15-22, 38-43`).
- **Roles.** `GERENTE`, `DESPACHO` y `ATENCION` (`identity/domain/value-objects/role.vo.ts`).
- **Catálogo.** «Publicado» es la constante `PUBLISHED` de `src/catalog/infrastructure/persistence/sql-public-catalog.reader.ts:16-17`. `SqlVariantHasMovements` bloquea el cambio de SKU si la variante tiene filas en `stock_commands`; desde este change una reserva también lo bloquea, y se acepta.
- **Pool.** `database.config.ts` no fija `poolSize` ni `extra`, y TypeORM pasa `poolSize` al pool solo si se configura (`typeorm/driver/postgres/PostgresDriver.js:1383`), así que valen los valores por defecto de `pg-pool` 3.14.0: como máximo 10 conexiones (`node_modules/.pnpm/pg-pool@3.14.0_pg@8.23.1/node_modules/pg-pool/index.js:89`) y, sin `connectionTimeoutMillis`, una espera sin límite por una conexión libre (`index.js:206` y `:250`). Hoy la única operación que retiene una conexión mientras pide otra es `countAttempt` del adaptador de procesamiento (`typeorm-stock-processing.adapter.ts:89` y `:98-104`): cuenta el intento en otra conexión dentro de la transacción abierta en `:64`. Corre en un único bucle (`StockCommandProcessor`), así que como mucho ocupa 2 conexiones a la vez.
- **Pruebas e2e.** `services/api/vitest.config.e2e.ts` no fija `testTimeout`, así que vale el de Vitest (5 s); una prueba que espera al barrido necesita su propio plazo. `test/support/test-db.ts` apaga `STOCK_QUEUE_WORKER` y `EVENT_DISPATCHER`.
- **Propósito de los specs vigentes.** Un delta no puede cambiar el propósito de un spec existente. Los de `stock-events` y `stock-command-queue` hablan solo de cambios de stock; se amplían a mano al archivar este change para incluir los eventos y comandos de reserva.

## Goals / Non-Goals

**Goals:**
- Una sola fila de espera por variante decide reservas y movimientos, sin duplicar el reclamo, los reintentos ni el orden.
- Máquinas de estado literales para la reserva y el pedido, con su decisión en funciones puras del dominio y una celda por cada hecho en cada estado.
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
- `orders` es nuevo: pedido con líneas y su máquina de estados, carrito con código y `ref`, y la conciliación de pedidos en tránsito.
- `customers` es nuevo y pequeño: la clienta por teléfono. Va aparte porque el canal del bloque 2 la necesita sin depender de pedidos.
- Ningún contexto importa código de otro fuera de un adaptador de infraestructura (patrón `MediaReferencesPort`). Las lecturas cruzadas son SQL de solo lectura (patrón `SqlVariantLookup`). Lo demás viaja por eventos, y cada lado valida con su propio lector la forma del evento que consume.
- Dependencias entre módulos: `orders` importa `InventoryModule` (que exporta los casos de uso `FreezeHolderReservationsUseCase` y `GetReservationStatusUseCase`, ver D3) y `CustomersModule` (que exporta `RegisterCustomerUseCase` y `FindCustomerUseCase`). Ni `inventory` ni `customers` importan `orders`, así que no hay ciclo.

*Alternativa descartada:* un solo contexto `sales` con reserva y pedido. Mezcla la regla de stock con la del pedido y obliga a que el pedido conozca `stock_levels`.

### D2. Reservar es un comando más de la cola de stock

Se cumple `ARCHITECTURE.md` §12 («reutiliza este patrón»). Tipos nuevos en `stock_commands.type`: `RESERVE`, `RELEASE`, `EXPIRE` y `SELL`.

- **Esquema.** Se amplía `CK_stock_commands_type` y se agregan `reservation_id uuid`, `holder_ref varchar(64)` y `line_no smallint`. Un CHECK exige `reservation_id` no nulo exactamente en los cuatro tipos nuevos. Otro exige `holder_ref` y `line_no` no nulos en `RESERVE` y los permite nulos en los demás tipos. `type_code` pasa a aceptar nulos (`DROP NOT NULL`) y un CHECK lo exige nulo exactamente en `RESERVE`, `RELEASE` y `EXPIRE`, porque no son movimientos del kardex. `SELL` usa `type_code = 'SALE'` y su movimiento se guarda con `type = 'WITHDRAW'`, así `stock_movements` y sus CHECK no cambian.
- **Columnas obligatorias compartidas.** `quantity` lleva las unidades de la reserva. `reason` lleva un texto fijo: «Reserva», «Liberación de reserva», «Vencimiento de reserva» o «Venta pedido N», con el número del pedido. `operator` lleva `system:orders` (reservar y liberar), `system:sweeper` (vencer) o el id de la persona que confirmó el pago (vender; es el `confirmedBy` de `order.payment_confirmed`). `request_hash` es `sha256` de la clave de idempotencia, las unidades y la variante. Como el vencimiento ya va dentro de la clave de `EXPIRE`, no necesita columna.
- **Un carril, dos decisiones.** `CANDIDATES` y `CLAIM` no cambian. Después de reclamar, el adaptador despacha por tipo: los tres de siempre siguen por `StockPolicy.decide` sin cambios; los cuatro nuevos van a `ReservationCommandHandler`, en la misma transacción, que lee `stock_levels ... FOR UPDATE`, la reserva por id `FOR UPDATE` y, para `RESERVE`, si el titular ya tiene otra reserva `ACTIVE`, `FROZEN` o `SOLD` en esa línea. El manejador se parte en una función por tipo, de 25 líneas como máximo.
- **Firmas.** Los tipos de la decisión van en `inventory/domain`, igual que `StockDecision`, porque el dominio no puede importar de aplicación: `ReservationDecision`, `ReservationState = { reservation: StockReservation | null; lineHeld: boolean; level: StockLevel }` y `ReservationSettings = { ttlSeconds, confirmHoldSeconds }`. En `inventory/application/ports/inventory.ports.ts` quedan el alias del decisor y el token `RESERVATION_SETTINGS`:
  - `processNext(deciders: { stock: StockDecider; reservation: ReservationDecider }, now: Date): Promise<ProcessedCommand | null>`.
  - `type ReservationDecider = (command: ReservationCommand, state: ReservationState, now: Date, settings: ReservationSettings) => ReservationDecision`. `ReservationPolicy.decide` (dominio) lo implementa y es el que se pasa como decisor. El TTL llega por `settings`, no por el reloj.
  - `ProcessedCommand` pasa a ser una unión con `kind: 'MOVEMENT' | 'RESERVATION'`. `failed()` relee la fila y la convierte según su tipo.
- **`CommandType` no se amplía.** Es la clase de los tipos de movimiento y lo que acepta `POST /inventory/commands`. Los tipos nuevos son una unión aparte (`ReservationCommandType`) y una entidad aparte (`ReservationCommand`) que comparte tabla. `findById` filtra `type IN ('RECEIVE','WITHDRAW','ADJUST')`: un id de comando de reserva responde no encontrado. `existing()` responde conflicto si la clave ya la usa un comando del otro grupo, en vez de fallar al convertir la fila. `queueStats` cuenta todos los pendientes, de los dos grupos.
- **Encolado.** `ReservationCommandsRepository.enqueueAll(comandos)` encola todos los comandos de una entrega en una sola transacción. Toma el candado `NS_ENQUEUE` de cada variante, en orden de id de variante para no bloquearse con otro encolado, y conserva el orden recibido, así que en un mismo carril los `RELEASE` quedan antes que los `RESERVE`. Si la transacción cae, la entrega se repite y las claves evitan duplicados. `EnqueueReservationCommandUseCase` lo usa solo inventario y no se exporta.
- **Claves de idempotencia:** `RESERVE:<reserva>`, `RELEASE:<reserva>`, `SELL:<reserva>` y `EXPIRE:<reserva>:<vencimiento en epoch ms>`. Un `EXPIRE` que se vuelve a encolar tras un fallo (D4) agrega la generación `:<n>`. La clave de `EXPIRE` mide 58 caracteres más los dígitos de `n` (7 del prefijo, 36 del id, 13 del epoch y dos separadores): con `n` de hasta 6 dígitos mide 64 y cabe en `varchar(64)`. A una generación cada 10 minutos, 4 dígitos alcanzan para unos 69 días. Como el vencimiento entra en la clave, uno movido por el congelamiento de «Confirmar pago» se puede volver a encolar.
- **Decisión pura y sentencias.** `ReservationPolicy.decide` devuelve el estado siguiente de la reserva, las variaciones de `reserved` y `on_hand`, el motivo del comando si se rechaza y el hecho a publicar (o ninguno). El adaptador aplica con actualizaciones condicionales y guarda lo que la política decidió. Antes de reservar crea la fila de `stock_levels` si falta, como `changeStock`. Cada tipo tiene su propia actualización de `stock_levels`, y la condición es la garantía de que el disponible nunca queda negativo:
  - `RESERVE`: suma `u` a `reserved` solo si `on_hand - reserved >= u`.
  - `RELEASE` y `EXPIRE`: restan `u` de `reserved` solo si `reserved >= u`.
  - `SELL`: resta `u` de `on_hand` y de `reserved` en la misma actualización, solo si `reserved >= u`, y devuelve los valores resultantes para el saldo del movimiento. No reutiliza `changeStock`, cuya condición falla con el último par reservado (ver Context).
- **Efecto de cada comando** (todo o nada en su transacción):

| Comando | Reserva encontrada | Resultado | Comando | Evento |
|---|---|---|---|---|
| `RESERVE` | ninguna, la línea libre, `unidades <= disponible` | crea `ACTIVE`, `expires_at = ahora + TTL`, `reserved += u` | `APPLIED` | `reservation.activated` |
| `RESERVE` | ninguna, la línea libre, `unidades > disponible` | crea `REJECTED` | `REJECTED` `INSUFFICIENT_STOCK` | `reservation.rejected` |
| `RESERVE` | ninguna, y el titular ya tiene otra `ACTIVE`, `FROZEN` o `SOLD` en esa línea | crea `REJECTED` | `REJECTED` `LINE_ALREADY_HELD` | `reservation.rejected` |
| `RESERVE` | ya existe (por ejemplo, la fila de un cierre previo) | sin cambio | `REJECTED` `NOT_APPLICABLE` | ninguno |
| `RELEASE` | `ACTIVE` o `FROZEN` | `RELEASED`, `reserved -= u` | `APPLIED` | `reservation.released` |
| `RELEASE` | ninguna | crea `RELEASED` con 0 unidades (cierre previo) | `APPLIED` | ninguno |
| `RELEASE` | `SOLD`, `RELEASED`, `EXPIRED` o `REJECTED` | sin cambio | `REJECTED` `NOT_APPLICABLE` | ninguno |
| `EXPIRE` | `ACTIVE` con `expires_at <= ahora`, o `FROZEN` con `frozen_until <= ahora` | `EXPIRED`, `reserved -= u` | `APPLIED` | `reservation.expired` |
| `EXPIRE` | `ACTIVE` o `FROZEN` que aún no vence | sin cambio | `REJECTED` `NOT_DUE` | ninguno |
| `EXPIRE` | `SOLD`, `RELEASED`, `EXPIRED`, `REJECTED` o ninguna | sin cambio | `REJECTED` `NOT_APPLICABLE` | ninguno |
| `SELL` | `ACTIVE` o `FROZEN`, aunque su hora ya haya pasado | `SOLD`, `on_hand -= u` y `reserved -= u`, movimiento `WITHDRAW`/`SALE` con `balance_after` | `APPLIED` | `stock.applied` y `reservation.sold` |
| `SELL` | `SOLD` (venta repetida) | sin cambio | `REJECTED` `NOT_APPLICABLE` | ninguno |
| `SELL` | `RELEASED`, `EXPIRED`, `REJECTED` o ninguna | sin cambio | `REJECTED` `NOT_APPLICABLE` | `reservation.sale_rejected` |

  `RejectReason` suma `NOT_APPLICABLE`, `NOT_DUE` y `LINE_ALREADY_HELD`. Los comandos de movimiento siguen sin publicar al rechazarse. De los comandos de reserva, publican al rechazarse solo `RESERVE` (por stock insuficiente o línea ocupada) y `SELL` sobre una reserva `RELEASED`, `EXPIRED`, `REJECTED` o inexistente, porque el pedido espera esa respuesta. Un `SELL` sobre una reserva `SOLD` (venta repetida) no publica.
- **Vender contra vencer.** `SELL` vende una reserva `ACTIVE` o `FROZEN` aunque su hora ya haya pasado y el barrido todavía no la haya procesado: gana el primer comando del carril. Si el `EXPIRE` llega antes, la reserva ya es `EXPIRED` y la venta se rechaza.
- **Línea ocupada.** El índice único parcial `stock_reservations (holder_ref, line_no) WHERE status IN ('ACTIVE','FROZEN','SOLD')` (D12) es la protección de base contra vender dos veces la misma línea de un pedido. El manejador lo consulta antes de insertar y decide `LINE_ALREADY_HELD`, de modo que el índice nunca dispara un error, que se tomaría por fallo transitorio y agotaría los reintentos.
- **Cierre previo.** El despachador entrega en orden de publicación, salvo cuando una entrega falla y se reprograma: entonces pasa detrás de eventos posteriores (`typeorm-event-deliveries.ts:37`). Así, un `order.placed` que falló una vez puede entregarse después del `order.cancelled` del mismo pedido, y el `RELEASE` llega antes que su `RESERVE`. El `RELEASE` deja la reserva cerrada como `RELEASED` con 0 unidades (`holder_ref` y `line_no` nulos, porque `RELEASE` no los lleva) y su comando queda `APPLIED`, porque tuvo efecto. La fila se inserta solo si no existe una con ese id. El `RESERVE` que llega después la encuentra y no aparta nada. Sin esto, el `RESERVE` tardío apartaría un par que nadie libera hasta que vence.
- **Reintentos agotados.** `failed()` pasa a correr en una transacción (`dataSource.transaction`) y conserva la guarda `WHERE status = 'PENDING'`. Todo lo demás depende de esa guarda: solo si el cambio del comando a `REJECTED` afectó una fila, en esa misma transacción, para `RESERVE` guarda la reserva `REJECTED` (la fila se inserta solo si no existe: puede existir la de un cierre previo, y entonces no se toca) y publica `reservation.rejected` con motivo `PROCESSING_FAILED`; para `SELL`, publica `reservation.sale_rejected` con ese motivo. Si la guarda no afectó ninguna fila (otro proceso ya resolvió el comando), no guarda ni publica nada. `RELEASE` y `EXPIRE` agotados no publican: el barrido vuelve a encolar el vencimiento sin límite de generaciones (D4), así que la reserva se libera sola cuando se corrige la causa, y `overdueReservations` la cuenta mientras tanto.
- **La fila de la reserva** se escribe al procesar `RESERVE` (o el `RELEASE` de un cierre previo). Estados guardados: `ACTIVE`, `FROZEN`, `SOLD`, `RELEASED`, `EXPIRED` y `REJECTED`. El estado «solicitada» del diagrama es el comando `RESERVE` pendiente. Guarda `holder_ref`, `line_no`, `variant_id`, `units`, `expires_at`, `frozen_until` y fechas.
- **Eventos de reserva.** `aggregateId` es el id de la reserva. Llevan reserva, `holderRef`, `lineNo`, variante, unidades, estado resultante, disponible resultante, motivo (si es un rechazo) y hora. No llevan datos de personas. Cada evento se guarda con `EventOutbox` en la misma transacción que el cambio de la reserva y del stock.

*Alternativa descartada 1:* reservar con una escritura transaccional directa (un `UPDATE stock_levels ... WHERE on_hand - reserved >= u` en la petición). Es más rápida, pero abre un segundo camino de escritura sobre `stock_levels` que compite con la cola: una salida en cola y una reserva directa se cruzan sin orden de llegada común, y §12 pide reutilizar el patrón. *Alternativa descartada 2:* una cola separada para reservas. Duplica el reclamo, los reintentos y el orden, y deja dos filas de espera para la misma variante sin orden entre ellas. *Alternativa descartada 3:* relacionar los hechos solo por `reservationId`, sin `holder_ref` ni `line_no` en inventario. Es más simple, pero pierde la protección de base contra vender dos veces una línea.

### D3. El congelamiento de «Confirmar pago» es una escritura directa

Congelar no cambia unidades, así que no hace fila. Es un UPDATE condicional sobre `stock_reservations` que compite sin riesgo con `EXPIRE`, porque el manejador de `EXPIRE` lee la fila `FOR UPDATE` y decide con el estado ya confirmado. En este change solo congela «Confirmar pago»: protege una venta de varias líneas para que no pierda una línea contra un `EXPIRE` en el segundo que pasa entre confirmar y vender, y detecta una reserva vencida que el barrido aún no procesó.

- **Congelar:** `ACTIVE` con `expires_at > ahora` pasa a `FROZEN` con `frozen_until = ahora + RESERVATION_CONFIRM_HOLD_SECONDS` (900 s por defecto). Una reserva ya `FROZEN` con `frozen_until > ahora` cuenta como congelada y su plazo no se mueve, así que una confirmación repetida no toma por error el camino del pago tardío. Exigir `expires_at > ahora` y `frozen_until > ahora` impide revivir una reserva vencida que el barrido aún no procesó.
- **Todas o ninguna:** se bloquean `FOR UPDATE`, en orden de id, las reservas pedidas (las de las líneas no vendidas del intento vigente, filtradas además por `holder_ref`). Si alguna no cumple, no se cambia ninguna y se devuelve `false`.
- **Plazo corto.** El congelamiento dura lo que tarda la venta. Por la fila de la matriz de D6 para un vencimiento en `CONFIRMING`, un `reservation.expired` en `CONFIRMING` lleva el pedido a `EXPIRED` con `SALE_NOT_APPLIED`, así que este plazo es el límite del estado `CONFIRMING` mientras alguna reserva siga viva; si las ventas ya se aplicaron y su hecho se perdió, lo resuelve la conciliación (D6). El tope de 24 horas llegará con el congelamiento manual en `admin-orders-crm`.
- No existe «descongelar»: una reserva `FROZEN` termina por `SELL` o `RELEASE` en cualquier momento, o por `EXPIRE` al pasar `frozen_until`.
- **Puerto en `orders`:** `OrderReservationsPort` (`orders/application/ports`):
  - `freezeAll(orderId: string, reservationIds: string[], now: Date): Promise<boolean>`
  - `statusOf(reservationIds: string[]): Promise<ReservationView[]>`, con `ReservationView = { reservationId, status, expiresAt, frozenUntil, rejectReason }`. Una reserva sin fila todavía (su `RESERVE` sigue pendiente) no aparece.
  
  Lo implementa `InventoryOrderReservationsAdapter` (`orders/infrastructure/inventory`) sobre dos casos de uso de aplicación que `InventoryModule` exporta: `FreezeHolderReservationsUseCase` (congela las reservas de un titular con el plazo de `RESERVATION_SETTINGS`, que solo inventario conoce) y `GetReservationStatusUseCase`. El adaptador no usa el repositorio de `inventory`, que no se exporta.

*Alternativa descartada:* un comando `FREEZE` en la cola. Agrega latencia y un viaje de ida y vuelta por eventos a una acción que la persona espera ver al instante, sin proteger ninguna unidad.

### D4. Barrido de reservas vencidas

`ReservationSweeper` (`inventory/infrastructure/queue`) sigue el patrón de `StockCommandProcessor`. Cada `RESERVATION_SWEEP_MS` (por defecto 15000; la configuración rechaza más de 30000) llama a `SweepDueReservationsUseCase`, que:

1. Busca hasta 100 reservas vencidas (`ACTIVE` con `expires_at <= ahora`, `FROZEN` con `frozen_until <= ahora`), ordenadas por su hora de vencimiento. Salta las que ya tienen un `EXPIRE` `PENDING` y las que esperan su turno tras un fallo (desde la generación 4, mientras no pasaron los 10 minutos). Así las que esperan no ocupan el lote, y una vencida nueva entra en la pasada siguiente.
2. Encola un `EXPIRE` por cada una con la clave de su vencimiento.
3. Si el último `EXPIRE` de esa reserva quedó `REJECTED` con `PROCESSING_FAILED`, vuelve a encolar con la clave de generación siguiente (`EXPIRE:<reserva>:<epoch>:<n>`). Las generaciones 1 a 3 se encolan seguidas, en las pasadas siguientes. Desde la 4, se encola una generación nueva cada 10 minutos (contados desde que se resolvió la anterior), sin límite. Cada generación fallida registra un error con la reserva y la generación. Así, cuando se corrige la causa, la reserva se libera sola, sin intervenir la base a mano.

**Sin esperar cuando hay trabajo.** Si una pasada encola 100 comandos `EXPIRE` (el lote lleno se cuenta por comandos encolados, no por filas leídas), la siguiente corre de inmediato, igual que `StockCommandProcessor`, que no duerme cuando trabajó. Una pasada que encola menos de 100 espera `RESERVATION_SWEEP_MS`. El reloj solo encola; nunca cambia un estado. `RESERVATION_SWEEPER=off` lo apaga, y con él la conciliación de pedidos (D6). Peor caso para una reserva: un periodo de barrido (como mucho 30 s) más el tiempo de encolar las anteriores en lotes seguidos y la espera de la cola, así que el par vuelve en menos de 60 s también con cientos de vencidas a la vez. La e2e de la puerta mide ese peor caso permitido: `RESERVATION_SWEEP_MS=30000`, `RESERVATION_TTL_SECONDS=1`, la cola encendida y un `testTimeout` propio mayor que 60 s, y comprueba que el par vuelve en 60 s o menos desde el vencimiento.

**Vigilancia.** El estado de la cola (`GET /inventory/queue`) suma `overdueReservations`: las reservas `ACTIVE` o `FROZEN` vencidas hace más de 60 s, más las `ACTIVE` o `FROZEN` cuyo `RELEASE` quedó `REJECTED` con `PROCESSING_FAILED`. Inventario no conoce el estado de los pedidos, así que mide la retención por sus propios comandos. El Gerente ve el número en el estado de la cola y, en el registro de la API, un error por cada generación fallida con la reserva afectada.

*Alternativa descartada:* vencer en la lectura (tratar como libre una reserva con `expires_at` pasado). Haría que el disponible dependa de la hora de la consulta y no del estado guardado, y el roadmap pide vencimientos persistidos.

### D5. Máquina de la reserva

```
                                RESERVE pendiente ("solicitada")
                                                |
                           u <= disponible      |  u > disponible, o línea ya ocupada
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
| `RESERVE` | cualquier fila | sin cambio | la reserva ya existe: no aparta dos veces |
| congelar | `ACTIVE` | `FROZEN` | `expires_at > ahora`; fija `frozen_until` |
| congelar | `FROZEN` | `FROZEN` (sin cambio) | `frozen_until > ahora`: éxito sin mover el plazo |
| `SELL` | `ACTIVE`, `FROZEN` | `SOLD` | baja `on_hand` y `reserved`; escribe el movimiento |
| `RELEASE` | `ACTIVE`, `FROZEN` | `RELEASED` | baja `reserved` |
| `RELEASE` | (sin fila) | `RELEASED` | cierre previo con 0 unidades |
| `EXPIRE` | `ACTIVE`, `FROZEN` | `EXPIRED` | `expires_at` o `frozen_until` ya pasó |
| `EXPIRE` | `ACTIVE`, `FROZEN` | sin cambio | todavía no vence (`NOT_DUE`) |
| cualquiera | `SOLD`, `RELEASED`, `EXPIRED`, `REJECTED` | sin cambio | los finales no se reabren |

La carrera entre vender y vencer la resuelve el carril: el comando que llega primero gana y el otro encuentra un estado final.

*Alternativa descartada:* un estado «vencida pendiente» que el barrido marque antes de encolar. Agrega un estado y una escritura fuera de la cola sin proteger nada que el carril no proteja ya.

### D6. Máquina del pedido

Dominio puro en `orders/domain` (`Order`, `OrderLine`, `OrderStatus`). Estados: `RESERVING` (apartando), `RESERVED` (apartado), `CONFIRMING` (vendiendo), `PAID` (pago confirmado), `CANCELLED` (cancelado), `EXPIRED` (vencido) y `REJECTED` (rechazado). Estables: `RESERVED`, `PAID`, `CANCELLED`, `EXPIRED` y `REJECTED`. De tránsito: `RESERVING` y `CONFIRMING`, en los que el pedido espera la respuesta del stock. Finales: `PAID`, `CANCELLED` y `REJECTED`. `EXPIRED` no es final, porque un pago tardío lo reabre. `REJECTED` es el pedido que no se pudo apartar.

**Líneas.** Cada línea guarda su `lineNo`, su `reservationId` vigente y el estado de esa reserva desde el punto de vista del pedido: `REQUESTED`, `ACTIVE`, `SOLD`, `RELEASED`, `EXPIRED` o `REJECTED`. Una reserva congelada sigue `ACTIVE` en la línea; la respuesta HTTP muestra el estado real de la reserva leído con `statusOf`.

- El estado de una línea solo avanza: de `REQUESTED` a cualquier otro, y de `ACTIVE` a `SOLD`, `RELEASED` o `EXPIRED`. La única excepción es el intento nuevo (pago tardío), que reinicia las líneas no vendidas a `REQUESTED` con una reserva nueva.
- Una línea `SOLD` no cambia nunca más: ni vuelve a `ACTIVE` ni recibe reserva nueva.
- «Línea no vendida» es una línea que no está `SOLD`, se mire en el estado que se mire el pedido. Los conjuntos «a reservar», «a congelar» y «a vender», y la condición «todas activas», se calculan sobre las líneas no vendidas.
- Un intento nuevo (pago tardío) da `reservationId` nuevo a cada línea no vendida y la deja `REQUESTED`. `SOLD` nunca retrocede.
- Las reservas «no finales» de un intento son las de las líneas `REQUESTED` o `ACTIVE`.

**Hechos de reserva.** Un hecho es **vigente** si su `reservationId` es el vigente de la línea `lineNo` de su `holderRef` y además hace avanzar el estado de esa línea. Un hecho que no es vigente (repetido, de un intento anterior o de otro pedido) no cambia nada, con una excepción: `reservation.sold` se aplica por `holderRef` y `lineNo`, sea o no la reserva vigente, porque una venta ya hecha no se puede deshacer. Esa línea queda `SOLD` con el `reservationId` vendido. Un `reservation.rejected` con `LINE_ALREADY_HELD` es la excepción contraria: aunque sea de la reserva vigente, no cambia la línea (ver la tabla de motivos).

**Liberar al salir.** Los eventos que llevan al pedido a `CANCELLED`, `REJECTED` o `EXPIRED` (`order.cancelled`, `order.rejected` y `order.expired`), y el `order.placed` de un intento nuevo, llevan en `release` todas las reservas no finales del intento que dejan. `order.paid` no lleva `release`: con todas las líneas `SOLD` no queda nada que liberar. Por eso una activación tardía no necesita evento propio: su `RELEASE` ya está en cola. Como comparte carril con su `RESERVE` y se encoló después, se procesa después y la libera; si llegara antes, el cierre previo (D2) impide que el `RESERVE` aparte.

**Evaluar el apartado.** Tras cambiar una línea con el pedido en `RESERVING`:
- si todas las líneas están `SOLD`, pasa a `PAID`, fija `paidAt`, limpia `attentionReason` y publica `order.paid`;
- si no, y todas las líneas no vendidas están `ACTIVE`, pasa a `RESERVED` y publica `order.reserved`. Si el pedido tiene el pago anotado, guarda además el motivo `PAYMENT_TO_CONFIRM` y publica `order.attention_required`: hay un pago recibido y una persona tiene que confirmarlo otra vez.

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

Flechas: (a) las no vendidas, todas `ACTIVE`; (b) reserva rechazada sin pago anotado; (c) reserva rechazada con pago anotado, reserva vencida o conciliación sin resolver; (d) todas las líneas `SOLD`; (e) confirmar pago y congelar; (f) confirmar pago sin poder congelar (pago tardío); (g) reserva vencida; (h) confirmar pago con todas las líneas `SOLD`, o un `sold` que deja todas `SOLD`; (i) todas las líneas `SOLD`; (j) venta rechazada o reserva vencida; (k) confirmar pago (pago tardío); (l) confirmar pago con todas las líneas `SOLD`; (m) cancelar. Las filas que dejan el estado sin cambio no tienen flecha. La conciliación (abajo) aplica los mismos hechos que llegan por evento, así que puede disparar cualquiera de las flechas de hechos. Todo paso a `PAID` ((d), (h), (i) y (l)) limpia `attentionReason`.

**Acciones de una persona y de la conciliación:**

| Acción | Estado al que llega | Estado en que lo deja | Qué decide por dentro | Flecha |
|---|---|---|---|---|
| Crear (`PlaceOrder`) | (nuevo) | `RESERVING` | clave de idempotencia (D8); tope de pares solo si el origen es `AGENT`; consume el código; un `reservationId` por línea; `attempt = 1`; publica `order.placed` | crear |
| Confirmar pago | `RESERVING` | sin cambio | anota el pago (`paymentClaimedAt`, `paymentClaimedBy`) si no estaba; al apartarse irá a `RESERVED` con `PAYMENT_TO_CONFIRM` | — |
| Confirmar pago, todas las líneas `SOLD` | `RESERVED`, `EXPIRED` | `PAID` | fija `paidAt`; limpia `attentionReason` y el motivo de vencimiento; publica `order.paid` | (h), (l) |
| Confirmar pago, congelamiento logrado | `RESERVED` | `CONFIRMING` | anota el pago si no estaba; limpia `attentionReason`; publica `order.payment_confirmed` con las líneas no vendidas y `confirmedBy` | (e) |
| Confirmar pago, congelamiento fallido | `RESERVED` | `RESERVING` | pago tardío: anota el pago si no estaba, `attempt + 1`, reservas nuevas para las líneas no vendidas; publica `order.placed` con `release` | (f) |
| Confirmar pago | `EXPIRED` | `RESERVING` | pago tardío, igual que la fila anterior, sin intentar congelar | (k) |
| Confirmar pago | `CONFIRMING`, `PAID` | sin cambio | devuelve el pedido | — |
| Confirmar pago | `CANCELLED`, `REJECTED` | sin cambio | conflicto `ORDER_TRANSITION_CONFLICT` | — |
| Cancelar | `RESERVING`, `RESERVED`, `EXPIRED` | `CANCELLED` | publica `order.cancelled` con `release`; limpia `attentionReason`, salvo con pago anotado (siempre lo hay si alguna línea está `SOLD`): motivo `CANCELLED_WITH_PAYMENT` y `order.attention_required`. Se permite aunque haya líneas `SOLD`: su existencia no vuelve sola, porque la devolución es un ingreso manual por inventario y queda fuera de este change | (m) |
| Cancelar | `CANCELLED` | sin cambio | devuelve el pedido | — |
| Cancelar | `CONFIRMING`, `PAID`, `REJECTED` | sin cambio | conflicto `ORDER_TRANSITION_CONFLICT` | — |
| Conciliación, sin resolver | `RESERVING` con `statusSince <= ahora - ORDER_RESERVING_TIMEOUT_SECONDS`, después de aplicar los hechos leídos | `EXPIRED` | motivo `RESERVING_TIMEOUT`; publica `order.expired` y `order.attention_required` | (c) |

**Hechos de reserva por estado** (matriz completa, 6 hechos por 7 estados). «Sin cambio» significa que el pedido no cambia ni publica nada. Las celdas con un hecho que solo puede repetirse dicen «sin cambio».

| Hecho | `RESERVING` | `RESERVED` | `CONFIRMING` | `PAID` | `CANCELLED` | `EXPIRED` | `REJECTED` |
|---|---|---|---|---|---|---|---|
| `reservation.activated` vigente | línea `ACTIVE`; evaluar el apartado: (a), (d) | no ocurre: la línea ya está `ACTIVE` (repetido); sin cambio | repetido; sin cambio | repetido; sin cambio | línea `ACTIVE`; sin cambio de estado: su `RELEASE` ya está en cola | línea `ACTIVE`; sin cambio de estado: su `RELEASE` ya está en cola | línea `ACTIVE`; sin cambio de estado: su `RELEASE` ya está en cola |
| `reservation.rejected` vigente | según la tabla de motivos de abajo: (b), (c) o sin cambio | no ocurre: las líneas no vendidas ya están `ACTIVE`; sin cambio | no ocurre; sin cambio | no ocurre; sin cambio | línea `REJECTED` (con `LINE_ALREADY_HELD`, la línea no cambia); sin cambio de estado | línea `REJECTED` (con `LINE_ALREADY_HELD`, la línea no cambia); sin cambio de estado | línea `REJECTED`; sin cambio de estado |
| `reservation.released` vigente | línea `RELEASED`; sin cambio de estado (no ocurre por diseño) | línea `RELEASED`; sin cambio de estado (no ocurre por diseño) | línea `RELEASED`; sin cambio de estado (no ocurre por diseño) | no ocurre: todas las líneas están `SOLD`; sin cambio | línea `RELEASED`; sin cambio de estado | línea `RELEASED`; sin cambio de estado | línea `RELEASED`; sin cambio de estado |
| `reservation.expired` vigente | sin pago: `EXPIRED` con motivo `TTL` y `order.expired` (c). Con pago: lo mismo, más `EXPIRED_WITH_PAYMENT` y `order.attention_required` (c) | sin pago: `EXPIRED` con motivo `TTL` y `order.expired` (g). Con pago: lo mismo, más `EXPIRED_WITH_PAYMENT` y `order.attention_required` (g) | `EXPIRED`, `SALE_NOT_APPLIED`, `order.expired` y `order.attention_required` (j) | no ocurre: todas las líneas están `SOLD`; sin cambio | línea `EXPIRED`; sin cambio de estado | línea `EXPIRED`; sin cambio de estado | línea `EXPIRED`; sin cambio de estado |
| `reservation.sold` (por línea) | línea `SOLD`; evaluar el apartado: (a), (d) | línea `SOLD`; si todas `SOLD`, `PAID`, `paidAt`, sin motivo de atención, y `order.paid` (h) | línea `SOLD`; si todas `SOLD`, `PAID`, `paidAt`, sin motivo de atención, y `order.paid` (i) | repetido: la línea ya está `SOLD`; sin cambio | línea `SOLD`; `SALE_AFTER_CLOSE` y `order.attention_required` | línea `SOLD`; `SALE_AFTER_CLOSE` y `order.attention_required` | línea `SOLD`; `SALE_AFTER_CLOSE` y `order.attention_required` |
| `reservation.sale_rejected` vigente | la línea no cambia (su reserva ya terminó por otro hecho); sin cambio | la línea no cambia; sin cambio | `EXPIRED`, `SALE_NOT_APPLIED`, `order.expired` y `order.attention_required` (j) | no ocurre; sin cambio | la línea no cambia; sin cambio | la línea no cambia; sin cambio | la línea no cambia; sin cambio |

**`reservation.rejected` en `RESERVING`, por motivo de la reserva y pago anotado:**

| Motivo de la reserva | Sin pago anotado | Con pago anotado |
|---|---|---|
| `INSUFFICIENT_STOCK` | línea `REJECTED`; `REJECTED` con `INSUFFICIENT_STOCK` y `order.rejected` (b) | línea `REJECTED`; `EXPIRED` con `LATE_PAYMENT_NO_STOCK`, `order.expired` y `order.attention_required` (c) |
| `LINE_ALREADY_HELD` | no cambian ni el pedido ni la línea, que sigue `REQUESTED` esperando el hecho de la reserva que la ocupa | igual que sin pago |
| `PROCESSING_FAILED` | línea `REJECTED`; `REJECTED` con `PROCESSING_FAILED` y `order.rejected` (b) | línea `REJECTED`; `EXPIRED` con `STOCK_PROCESSING_FAILED`, `order.expired` y `order.attention_required` (c) |

`LINE_ALREADY_HELD` no dice que falte stock: dice que la línea ya está ocupada por otra reserva del mismo pedido. En la práctica esa reserva ya está `SOLD`, porque el `RELEASE` del intento anterior se procesa antes en el mismo carril y una reserva viva habría quedado `RELEASED`. Su `reservation.sold` está en camino: cuando llega, marca la línea `SOLD` y se vuelve a evaluar el apartado. Si ese hecho no llega, la conciliación lee la reserva `SOLD` y lo aplica; si aun así el pedido no se resuelve, lo corta con `RESERVING_TIMEOUT`.

Notas a la matriz:
- `reservation.released` vigente en `RESERVING`, `RESERVED` o `CONFIRMING` no ocurre por diseño: solo el pedido pide liberar, y lo hace al salir del intento. Si ocurriera, solo se marca la línea.
- `reservation.sold` en `RESERVED`: una venta solo se encola en `CONFIRMING`, y una línea vendida antes de un intento nuevo ya está `SOLD` al llegar a `RESERVED`. La celda existe para que la matriz quede completa. El cambio a `PAID` desde `RESERVED` por un hecho `sold` usa la flecha (h) del diagrama.
- «No ocurre» marca las celdas que el diseño hace imposibles; si ocurrieran, el pedido no cambia.

**Por qué una venta parcial no vende dos veces la misma línea.** Si en `CONFIRMING` llega `sale_rejected` o `expired` de una línea, el pedido pasa a `EXPIRED` y `order.expired` pide liberar las demás líneas no vendidas, que siguen `FROZEN`. Su `SELL` se encoló antes, en el mismo carril, así que se procesa primero: si vende, la `RELEASE` posterior da `NOT_APPLICABLE` y el `reservation.sold` llega con el pedido `EXPIRED`, que marca la línea `SOLD` y abre un caso con `SALE_AFTER_CLOSE`. Un pago tardío posterior solo reserva las líneas no vendidas. Si el `sold` aún no llegó cuando se paga tarde, la línea recibe una reserva nueva, pero su `RESERVE` encuentra la línea ocupada por la reserva `SOLD` y se rechaza con `LINE_ALREADY_HELD`. Ese rechazo no cambia el pedido ni la línea (no es un pago tardío sin stock): la línea sigue esperando, el `sold` llega, la marca `SOLD` con la reserva vendida y se vuelve a evaluar el apartado. En ningún orden la misma línea se vende dos veces, y el pedido no se cierra por un falso «sin stock».

**Acciones directas.** Toda acción, todo hecho y la conciliación pasan por `OrdersRepository.modify(id, fn, now)`: el repositorio bloquea la fila con `SELECT ... FOR UPDATE`, llama a `fn`, que es pura y trabaja sobre la entidad, guarda la entidad y publica con su propio `manager` los eventos de dominio que la entidad acumuló, en la misma transacción. Así ningún caso de uso toca `EventOutbox`, que necesita un `EntityManager`, y una carrera entre un hecho y «Confirmar pago» no pierde el pago anotado: las dos esperan la misma fila. Cada cambio de estado fija `statusSince = ahora`.

**Confirmar pago sin una segunda conexión.** `ConfirmPayment` lee el pedido sin bloquearlo y, si está `RESERVED` con líneas no vendidas, llama a `freezeAll` antes de abrir la transacción del pedido. Congelar es idempotente. Después llama a `modify`, y `fn` recibe el resultado del congelamiento como dato de entrada y vuelve a mirar el estado: si el pedido ya no está `RESERVED`, aplica la fila de su estado actual. Así hay una sola conexión a la vez. Si el proceso cae entre congelar y guardar, el pedido sigue `RESERVED` con las reservas congeladas: repetir la confirmación las encuentra congeladas y sigue, y si nadie la repite, vencen al pasar el plazo corto de D3.

**Eventos del pedido.** Todos llevan `orderId`, `number`, `customerId`, `attempt` y el estado resultante; nunca teléfono ni nombre. La relación entre un caso del tablero y su pedido va por `orderId`, no por `customerId`. Las reservas viajan como `{ reservationId, variantId, units }` y las líneas nuevas como `{ reservationId, lineNo, variantId, units }`, porque inventario necesita la variante para elegir el carril y la línea para la protección de D2:

| Evento | Carga propia |
|---|---|
| `order.placed` | `lines` (reservas nuevas, con `lineNo`), `release` (reservas no finales del intento anterior) |
| `order.reserved` | ninguna |
| `order.payment_confirmed` | `lines` (reservas a vender), `confirmedBy` |
| `order.paid` | ninguna |
| `order.cancelled`, `order.rejected` | `release` |
| `order.expired` | `release`, `reason` (`TTL`, `SALE_NOT_APPLIED`, `LATE_PAYMENT_NO_STOCK`, `STOCK_PROCESSING_FAILED` o `RESERVING_TIMEOUT`) |
| `order.attention_required` | `reason` |

Se mantienen `order.reserved`, `order.paid` y `reservation.released` aunque hoy nadie los consuma: el agente del bloque 2 usa `order.reserved` para informar «apartado», el tablero del bloque 4 cierra el caso con `order.paid` (pago confirmado) y lo reabre con `order.reserved` más `PAYMENT_TO_CONFIRM`, y `reservation.released` es el hecho con el que el pedido marca la línea liberada.

**Pago tardío sin bloquearse a sí mismo.** Desde `RESERVED` con un congelamiento fallido, las reservas propias todavía `ACTIVE` pueden estar ocupando el último par, y el `RESERVE` del intento nuevo se rechazaría con un falso `LATE_PAYMENT_NO_STOCK`. Por eso `order.placed` lleva `release` con las reservas del intento anterior, y el suscriptor de inventario encola todos los `RELEASE` antes que los `RESERVE`, en una sola transacción (D2). Como comparten carril y `seq` sigue el orden de confirmación, la liberación se procesa primero. Liberar una reserva ya vencida o liberada da `NOT_APPLICABLE` y no hace daño. Si el par sigue libre, el pedido vuelve a `RESERVED` con el pago anotado y el motivo `PAYMENT_TO_CONFIRM`, publica `order.reserved` y `order.attention_required` con `PAYMENT_TO_CONFIRM`, y una persona confirma otra vez. Esos dos eventos son la señal de pago tardío exitoso con la que el tablero del bloque 4 reabre el caso; no hace falta un evento propio. Si no, queda `EXPIRED` con `LATE_PAYMENT_NO_STOCK`.

**Suscriptores.** `OrderEventsSubscriber` (`inventory/infrastructure/events`, nombre `inventory.order-events`) convierte `order.placed` en `RELEASE` y luego `RESERVE`, `order.payment_confirmed` en `SELL`, y todo evento con `release` en `RELEASE`, con sus claves de idempotencia y todos en una transacción. `ReservationEventsSubscriber` (`orders/infrastructure/events`, nombre `orders.reservation-events`) convierte cada `reservation.*` en `ApplyReservationFactUseCase`, que solo marca líneas y cambia el estado: nunca congela. Los dos ignoran sin error los tipos que no manejan, `stock.applied` incluido. Cada uno valida el payload con su propio lector Zod (`OrderEventReader` en inventario, `ReservationEventReader` en pedidos), y una prueba alimenta cada lector con el payload real que produce el otro contexto.

**Conciliación de pedidos en tránsito.** Si una entrega queda en «necesita revisión», un pedido puede quedar `RESERVING` o `CONFIRMING` sin que nada lo mueva: por ejemplo, las ventas se aplicaron (reservas `SOLD`, stock descontado) pero el `reservation.sold` no llegó. `ReconcileTransitOrdersUseCase` (`orders/application`), llamado por `TransitOrdersReconciler` (`orders/infrastructure/queue`) con el mismo periodo y el mismo interruptor del barrido (`RESERVATION_SWEEP_MS`, `RESERVATION_SWEEPER`), toma hasta 100 pedidos por pasada que llevan en `RESERVING` más de `ORDER_RESERVING_TIMEOUT_SECONDS` (120 s por defecto) o en `CONFIRMING` más de `ORDER_CONFIRMING_TIMEOUT_SECONDS` (120 s), contados desde `statusSince`. Para cada uno lee con `OrderReservationsPort.statusOf` el estado real de sus reservas vigentes y aplica por `modify` los mismos hechos que habría recibido por evento (`ACTIVE`, `SOLD`, `RELEASED`, `EXPIRED` y `REJECTED` con su motivo), que son idempotentes. Si después de conciliar un `RESERVING` sigue sin resolverse, queda `EXPIRED` con `RESERVING_TIMEOUT`. Un `CONFIRMING` cuyas reservas siguen `ACTIVE` o `FROZEN` no cambia: lo resuelve el vencimiento del congelamiento. El plazo es propio y no el TTL de la reserva: un pedido normal sale de `RESERVING` en cerca de 1 s, y esperar 30 minutos dejaría a la clienta sin respuesta y contando para el tope; además, una prueba que baja el TTL no dispara la conciliación.

**Caso abierto y su ciclo de vida.** En este bloque, «abrir un caso» es guardar `attentionReason` en el pedido y publicar `order.attention_required`. El tablero del bloque 4 se suscribirá a ese evento.
- Motivos: `PAYMENT_TO_CONFIRM`, `LATE_PAYMENT_NO_STOCK`, `SALE_NOT_APPLIED`, `STOCK_PROCESSING_FAILED`, `RESERVING_TIMEOUT`, `EXPIRED_WITH_PAYMENT`, `SALE_AFTER_CLOSE` y `CANCELLED_WITH_PAYMENT`.
- `EXPIRED_WITH_PAYMENT`: venció una reserva vigente de un pedido `RESERVING` o `RESERVED` que tenía el pago anotado (por ejemplo, un `RESERVED` con `PAYMENT_TO_CONFIRM` que nadie volvió a confirmar a tiempo). `order.expired` lleva el motivo `TTL` y el caso queda abierto.
- Un motivo nuevo reemplaza al anterior. `attentionReason` se limpia solo cuando una persona confirma (el pedido pasa a `CONFIRMING`), cuando el pedido llega a `PAID`, o cuando se cancela sin pago anotado; cancelar con pago anotado lo cambia a `CANCELLED_WITH_PAYMENT`.
- **Motivo de vencimiento.** El pedido guarda `expireReason` (el mismo `reason` de `order.expired`) al entrar en `EXPIRED`, y lo limpia al salir de `EXPIRED` por un pago tardío o al llegar a `PAID`. Al cancelar un pedido `EXPIRED` se conserva como historia.
- Se mantiene `order.attention_required` aunque hoy nadie lo consuma: es la única interfaz entre el pedido y el tablero de casos del bloque 4, que abre y reabre casos con él sin leer la tabla de pedidos.
- `paymentClaimedAt` y `paymentClaimedBy` se fijan una vez y nunca se borran.

*Alternativa descartada 1:* los cuatro estados del roadmap (apartado, pago confirmado, cancelado, vencido) sin estados de tránsito. Obligaría a responder «apartado» antes de que el stock conteste, o a guardar el tránsito fuera del estado. Los cuatro del roadmap son los estables de esta máquina, junto con `REJECTED`. *Alternativa descartada 2:* que `CONFIRMING` espere a que respondan todos los `SELL` antes de salir. Es más robusto ante una venta parcial, pero agrega un estado de espera. Las reglas de líneas y el índice de D2 cierran el mismo hueco.

### D7. La respuesta en la misma petición

`PlaceOrder` y `ConfirmPayment` hacen su escritura directa y luego esperan con `SettleWaiterPort` a que el pedido llegue a un estado estable (`RESERVED`, `PAID`, `CANCELLED`, `EXPIRED` o `REJECTED`). `PlaceOrder` espera hasta salir de `RESERVING`. `ConfirmPayment` espera hasta salir de `RESERVING` y de `CONFIRMING`: termina en `PAID`, en `RESERVED` (pago tardío con el par libre, con `PAYMENT_TO_CONFIRM`) o en `EXPIRED`. Confirmar un pedido que ya está `CONFIRMING` espera igual que la primera vez; uno `PAID` responde de inmediato. El plazo es `ORDER_SETTLE_WAIT_MS` (por defecto 5000) y el sondeo de la fila, cada 100 ms. Los comandos de `PlaceOrder` y `ConfirmPayment` aceptan una espera máxima opcional (`maxWaitMs`), acotada por la de configuración: el agente del bloque 2 tiene su propio presupuesto de tiempo por mensaje. La ruta HTTP usa la de configuración. La implementación real (`PollingSettleWaiter`, infraestructura) usa temporizadores. El fake resuelve sin esperar, así que la aplicación se prueba sin temporizadores reales.

- HTTP: 201 al crear y 200 al confirmar, con el pedido en estado estable, también si es `REJECTED` o `EXPIRED` (van en el cuerpo con su motivo, no como error). 202 con el pedido en tránsito si la espera se agota; quien llama consulta `GET /orders/:id`. Una repetición con la misma clave de idempotencia responde 200 con el pedido si está estable o 202 si sigue en tránsito; 201 solo cuando se crea.
- Latencia esperada: una pasada del despachador para `order.placed` (hasta 500 ms), una de la cola (hasta 200 ms) y otra del despachador para `reservation.activated` (hasta 500 ms). Cerca de 1 s. Un pago tardío hace la misma vuelta.
- **Latencia con umbral.** Una e2e crea 20 pedidos seguidos por `POST /orders`, con stock y con la cola y el despachador encendidos (y su propio `testTimeout`). Los 20 deben responder 201 y el p95 de la duración de la petición debe ser de 2000 ms o menos; si no, la prueba falla.
- **Resultados sin datos personales.** `PlaceOrder`, `ConfirmPayment`, `CancelOrder` y `GetOrder` devuelven el pedido con `customerId` y nunca el teléfono ni el nombre de la clienta ni el nombre de quien recibe (`recipientName`). Las rutas del personal agregan el contacto en un paso aparte: `GetOrderContactUseCase` (`orders/application`) devuelve `{ customerPhone, customerName, recipientName }`, leyendo la clienta con `CustomerDirectoryPort.find` y el nombre de quien recibe del pedido, y el controlador lo suma a la respuesta HTTP. Despacho ve ese contacto en un pedido `PAID`, porque coordina la entrega. Así el agente, que llamará a los casos de uso dentro del proceso, no recibe datos personales por construcción. Una prueba recorre el resultado de cada caso de uso, también los objetos anidados, y comprueba que no aparece ninguna de las claves `phone`, `name`, `customerName`, `customerPhone` ni `recipientName`.
- **Pedidos abiertos de una clienta.** `ListOpenOrdersByCustomerUseCase` (`orders/application`, sin ruta HTTP en este bloque) devuelve los pedidos `RESERVING`, `RESERVED` o `CONFIRMING` de una clienta, el mismo conjunto que cuenta el tope, sin datos personales. Lo usará el agente del bloque 2.
- **Por qué estas tres piezas van en este change y no en el bloque 2.** La lectura de pedidos abiertos comparte el predicado del tope y vive en el repositorio de este contexto: hacerla después reabre el puerto, el fake, el adaptador y el contrato. La forma del resultado sin datos personales se fija al definir los casos de uso, que se definen aquí. Y sin clave de idempotencia, un reintento tras un 202 crea un pedido doble, que es un defecto de esta API y no del agente.
- **Registro de suscriptores al arrancar.** `EventDispatcher` registra los suscriptores en `onModuleInit`, que Nest espera y que corre antes de cualquier `onApplicationBootstrap` (incluidos la cola, el barrido y la conciliación) y antes de `listen`. Los suscriptores se registran en `EventSubscriberRegistry` desde sus constructores, que corren antes. Así ningún evento publicado por una petición queda sin entrega, también con el despachador apagado. `onApplicationBootstrap` sigue síncrono y solo arranca el bucle. `dispatchOnce` sigue registrando por si se agrega un suscriptor en caliente. Las pruebas que vacían la base vuelven a registrar `registry.names()` después de vaciar.
- **`ReadCart` y el agente.** Un código ya consumido se lee como `{ status: 'CONSUMED', orderId }`, con el `orderId` de `carts.order_id`. Así, el agente del bloque 2 que reintenta tras un 202 encuentra su pedido.

*Alternativa descartada:* responder siempre 202 y que quien llama consulte. Obligaría al agente y al panel a sondear en el caso normal, que se resuelve en cerca de 1 s.

### D8. Límite por teléfono y carrito entero

- **Crear es idempotente.** `POST /orders` acepta la cabecera opcional `Idempotency-Key`, con el mismo formato que la de inventario (`^[A-Za-z0-9._:-]{8,64}$`; otro formato responde 422). `orders` guarda `idempotency_key` (única) y `request_hash`, una huella `sha256` del contenido: origen, teléfono normalizado, código o líneas, modalidad, `ref` y nombre de quien recibe. Misma clave y mismo contenido: devuelve el pedido original en su estado actual (con la misma espera de D7), sin crear nada, sin contar para el tope y sin tocar el código del carrito. Misma clave y otro contenido: `OrderIdempotencyConflictError` (409 `ORDER_IDEMPOTENCY_CONFLICT`). Registrar a la clienta antes (D10) es idempotente, así que repetirlo no cambia nada.
- **Pasos de `PlaceOrder`.** (1) Si llegó clave, busca el pedido con `OrdersRepository.findByIdempotencyKey`, compara la huella y devuelve el pedido o lanza el conflicto, antes de leer el carrito: un reintento secuencial cuyo código ya consumió ese mismo pedido recibe su pedido y no `CART_CODE_CONSUMED`. (2) Si no existe, lee el carrito (sus líneas dan las variantes y unidades), registra a la clienta y lee precios y publicación con `CatalogPricingPort`. Si alguna variante no existe, está inactiva o no está publicada, también cuando viene de un carrito emitido antes, lanza `FieldValidationError` (422) con el error en `lines[i].variantId` (o `cartCode` con el índice de la línea del carrito), no crea nada y no gasta el código. (3) Llama a `create`, que vuelve a comprobar la clave bajo su candado por si dos llegan a la vez.
- **Orden de los pasos en `OrdersRepository.create`**, todos en una transacción: (1) si llegó clave, tomar el candado consultivo de transacción `NS_ORDER_IDEMPOTENCY` sobre la clave y después buscarla; si existe, comparar la huella y devolver el pedido o lanzar el conflicto; (2) tomar el candado de la clienta y contar sus pares, si el origen es `AGENT`; (3) consumir el código del carrito, si lo hay; (4) insertar el pedido, sus líneas y `order.placed`. Con el candado, una segunda petición con la misma clave espera a que la primera confirme y en el paso 1 encuentra su pedido, aunque traiga el mismo código de carrito (sin el candado llegaría al paso 3 y recibiría `CART_CODE_CONSUMED`). El índice único de la clave queda como última defensa: si aun así falla el paso 4, el repositorio lo trata como el paso 1.
- `ORDER_MAX_PAIRS_PER_CUSTOMER` (2) se aplica al crear, dentro de la transacción de `OrdersRepository.create`, con el candado consultivo de transacción `NS_ORDER_CUSTOMER` sobre el id de la clienta. Cuenta las unidades de las líneas de la clienta en pedidos `RESERVING`, `RESERVED` y `CONFIRMING`, de cualquier origen (también los `STAFF`). `PAID` no cuenta: esos pares ya están vendidos y no retienen stock. Si con el pedido nuevo se pasa, no se crea nada y se lanza `PairLimitExceededError` (409, código `PAIR_LIMIT_EXCEEDED`), que el agente usará para pasar el caso a una persona. Vale también para un carrito que por sí solo supera el límite. Solo lo puede lanzar el caso de uso con origen `AGENT`; `POST /orders` nunca lo devuelve.
- **Solo vale para pedidos de origen `AGENT`.** Las acciones de una persona no tienen tope: un pedido de origen `STAFF` y un pago tardío no lo revisan. El pedido guarda su origen. En este bloque `POST /orders` crea pedidos `STAFF`, y el agente del bloque 2 llamará al caso de uso con origen `AGENT`. Por eso la prueba de la puerta de salida llama al caso de uso con origen `AGENT` contra Postgres.
- **Desvío frente al roadmap.** `ROADMAP.md` («Reservas») dice «un mismo teléfono puede tener 2 pares apartados como máximo» sin distinguir quién aparta. Aquí el tope limita al agente, y una persona puede apartar más (es lo que el roadmap llama «un pedido con más pares pasa a una persona»).
- Los espacios de candado viven en `src/shared/infrastructure/database/advisory-locks.ts`: `NS_ENQUEUE = 1` y `NS_PROCESS = 2` (que salen de `inventory.rows.ts`), `NS_ORDER_CUSTOMER = 3` y `NS_ORDER_IDEMPOTENCY = 4`.
- «Entero o no» es un estado final: mientras llegan las respuestas puede haber líneas apartadas un momento, pero al rechazarse una, `order.rejected` libera las demás. Una que se activa después ya tiene su `RELEASE` en cola (D6, «Liberar al salir»).

*Alternativa descartada:* un `UNIQUE` o un contador en `customers`. Obliga a mantener un contador consistente con los estados del pedido; el candado consultivo con conteo es más simple y exacto.

### D9. Código del carrito

- `POST /public/carts` (`@Public()`) recibe `{ lines: [{ variantId, units }], ref? }`. Valida el tamaño (`CART_MAX_LINES`, `CART_MAX_UNITS`) y que cada variante exista y esté publicada (producto, categoría y variante activos), con la misma condición que el catálogo público. `PUBLISHED` (`sql-public-catalog.reader.ts:16-17`) exige producto y categoría activos y al menos una variante activa del producto, pero no comprueba la variante pedida. Pasa a un fragmento SQL exportado en `src/catalog/infrastructure/persistence/published.sql.ts`, que usan `sql-public-catalog.reader.ts` y `SqlCatalogPricing` (un adaptador de infraestructura, como permite D1); `SqlCatalogPricing` exige además que la variante pedida esté activa. Ignora cualquier precio. El `ref` cumple `^[a-z0-9_-]{1,32}$`, el mismo formato que `apps/shop/src/lib/ref.ts`. Devuelve `{ code, expiresAt }`. Un carrito inválido responde 422 por campo.
- **Código:** objeto de valor `CartCode`. Son 8 caracteres en base32 de Crockford sacados de 5 bytes de `crypto.randomBytes` (40 bits). La lectura normaliza mayúsculas y las letras ambiguas (`O` a `0`, `I` y `L` a `1`). `code` es la clave primaria: si choca, se reintenta hasta 3 veces.
- **Límite por IP:** `CartIssueThrottlerGuard` usa el throttler `cart-issue` (`CART_ISSUE_LIMIT` por `CART_ISSUE_WINDOW_SECONDS`, 20 por 600 s) y `getTracker` devuelve `cart:<request.ip>`. Hay un solo `ThrottlerModule.forRootAsync` en un módulo compartido (`src/shared/infrastructure/http/throttling.module.ts`) con los throttlers `login` y `cart-issue`; `identity` deja de registrar el suyo y cada guard evalúa solo el throttler con su nombre. Una prueba comprueba que el límite de inicio de sesión no cambia. El almacenamiento del throttler es en memoria, por instancia.
- **IP de la clienta:** la tienda reenvía la IP de la clienta en `X-Forwarded-For` desde su servidor (en el bloque 3). `configureHttp(app, config)` (`src/shared/infrastructure/http/configure-http.ts`) fija `app.set('trust proxy', ...)` sobre una `NestExpressApplication`; la llaman `main.ts` y `startApp` de las pruebas, así que lo mismo que corre en producción se prueba en las e2e. `TRUST_PROXY` se interpreta así: un número es la cantidad de saltos; `true` o `false`, un booleano; cualquier otro valor, una lista de direcciones o subredes separadas por comas (incluye nombres de Express como `loopback`). Por defecto vale `loopback`, correcto para la demo local. En producción se fija a la dirección o subred del servidor de la tienda; lo configura `production-deploy`, y la tienda reenvía la cabecera desde `shop-storefront-v2`. Si llega `X-Forwarded-For` desde una dirección en la que no se confía, se registra un aviso una sola vez por proceso.
- `GET /carts/:code` (`ATENCION`, `GERENTE`) se mantiene aunque el agente lea el código por su herramienta: con el agente apagado por el interruptor global, una persona atiende el chat y tiene que leer el código. Responde 200 con las líneas (nombre, talla, color, SKU, precio, subtotal, disponible y si alcanza para las unidades pedidas, recalculados en ese momento), o 200 con `{ status: 'NOT_FOUND' | 'EXPIRED' }` o `{ status: 'CONSUMED', orderId }`. Leer no consume.
- **Consumo:** `OrdersRepository.create` consume el código en la misma transacción que inserta el pedido, marcándolo consumido con el id del pedido solo si no estaba consumido ni vencido. Si no marca ninguno, lee por qué y lanza `CartCodeConsumedError`, `CartCodeExpiredError` o `CartCodeNotFoundError` (409 con `CART_CODE_CONSUMED`, `CART_CODE_EXPIRED` o `CART_CODE_NOT_FOUND`; el filtro da un código fijo por clase) y no se crea nada. Si el pedido falla por el límite, la transacción se deshace y el código sigue vigente. Si el pedido luego queda `REJECTED`, el código queda gastado.
- **Purga:** al emitir un carrito se borran como mucho 100 carritos vencidos y no consumidos, en una sola operación acotada, sin temporizador propio. Los consumidos se conservan porque guardan el `orderId`.
- **`ref`:** se guarda en el carrito y se copia al pedido. Un pedido sin carrito puede recibirlo directo (los pedidos del Live que no pasan por la tienda). Si llegan los dos, manda el del carrito.
- **Precio y disponibilidad:** `CatalogPricingPort` (`orders/application/ports`), con la implementación `SqlCatalogPricing` (`orders/infrastructure/persistence`): una consulta de solo lectura sobre `product_variants`, `products`, `categories` y `stock_levels` para un conjunto de variantes, sin N+1. El precio se copia a la línea del pedido al crearlo (`price_cents`).

*Alternativa descartada 1:* un código más corto o solo numérico. Con 6 dígitos hay un millón de combinaciones y se puede adivinar emitiendo y leyendo; 40 bits con el límite por IP no. *Alternativa descartada 2:* registrar un segundo `ThrottlerModule.forRoot` en `orders`. No está garantizado que no pise el de `identity`; un solo registro con dos throttlers con nombre evita la duda.

### D10. Clientas

`RegisterCustomerUseCase` (`customers/application`) registra o encuentra por teléfono, con el objeto de valor `PhoneNumber` (E.164: `^\+[1-9][0-9]{7,14}$` después de quitar espacios y guiones) y un `CustomerName` opcional (1 a 80 caracteres, sin espacios al inicio ni al final). Es idempotente en una sola escritura: si el teléfono no existe, crea la clienta; si existe, la devuelve, conserva el nombre que ya tenía y completa el nombre solo si faltaba. Dos registros simultáneos del mismo teléfono resuelven contra la unicidad del teléfono y devuelven la misma clienta. No tiene ruta HTTP en este bloque. `CustomersModule` exporta el caso de uso. `orders` lo usa por `CustomerDirectoryPort` (`orders/application/ports`), implementado por `CustomersDirectoryAdapter` (`orders/infrastructure/customers`). El canal lo usará desde el bloque 2. El teléfono nunca viaja en un evento.

`PlaceOrder` registra a la clienta antes, en su propia transacción, y después crea el pedido en otra. Si el pedido se rechaza por el tope o por el código, la clienta queda registrada, y eso se acepta: registrar es idempotente y no aparta nada.

*Alternativa descartada:* registrar a la clienta dentro de la transacción del pedido. Obligaría a `orders` a escribir en la tabla de `customers` o a compartir la transacción entre contextos.

### D11. Rutas HTTP

| Ruta | Roles | Respuesta |
|---|---|---|
| `POST /public/carts` | pública, con límite por IP | 201 `{ code, expiresAt }`; 422 por campo; 429 |
| `GET /carts/:code` | `ATENCION`, `GERENTE` | 200 con líneas o con el estado del código |
| `POST /orders` (cabecera opcional `Idempotency-Key`) | `ATENCION`, `GERENTE` | 201, 200 o 202 al repetir una clave; 409 `CART_CODE_CONSUMED`, `CART_CODE_EXPIRED`, `CART_CODE_NOT_FOUND`, `ORDER_IDEMPOTENCY_CONFLICT`; 422 por campo |
| `GET /orders/:id` | `ATENCION`, `GERENTE`; `DESPACHO` solo si el pedido es `PAID` | 200; 404 `ORDER_NOT_FOUND` |
| `POST /orders/:id/confirm-payment` | `ATENCION`, `GERENTE` | 200, 202; 404 `ORDER_NOT_FOUND`; 409 `ORDER_TRANSITION_CONFLICT` |
| `POST /orders/:id/cancel` | `ATENCION`, `GERENTE` | 200; 404 `ORDER_NOT_FOUND`; 409 `ORDER_TRANSITION_CONFLICT` |

Sin sesión, toda ruta que no es pública responde 401; con sesión y otro rol, 403. Despacho que pide un pedido que no está `PAID` recibe 404 `ORDER_NOT_FOUND`, igual que con un id inexistente, para no revelar qué pedidos existen.

`POST /orders` recibe `{ customer: { phone, name? }, cartCode? | lines?, deliveryMode: 'DELIVERY' | 'PICKUP', ref?, recipientName? }`, con exactamente uno de `cartCode` o `lines`. El pedido de respuesta lleva `id`, `number` (creciente y legible; puede tener huecos), estado, origen, modalidad, `ref`, clienta (`customerId`) y contacto (teléfono y nombre de la clienta y nombre de quien recibe, que el controlador suma con `GetOrderContactUseCase`; el resultado del caso de uso no los trae), líneas con `lineNo`, variante, SKU, unidades, precio, estado de su reserva y vencimiento (leídos por `OrderReservationsPort.statusOf`), total, intento, `paymentClaimedAt`, `paymentClaimedBy`, `paidAt`, `rejectReason`, `expireReason`, `attentionReason` y fechas.

Errores del pedido: `PairLimitExceededError`, `CartCodeConsumedError`, `CartCodeExpiredError` y `CartCodeNotFoundError` extienden `ConflictError`; `OrderTransitionConflictError` extiende `ConflictError` con `ORDER_TRANSITION_CONFLICT`; `OrderIdempotencyConflictError` extiende `ConflictError` con `ORDER_IDEMPOTENCY_CONFLICT`; `OrderNotFoundError` extiende `NotFoundError` con `ORDER_NOT_FOUND`.

`POST /orders` se mantiene para el personal porque el negocio cierra ventas por llamada; además lo usan las e2e de la puerta.

### D12. Datos y configuración

Migraciones nuevas (cada una con su `down`):

1. `1794900000001-AddStockReservations`:
   - Amplía `stock_commands`: CHECK de tipo con los siete tipos; `reservation_id uuid`, `holder_ref varchar(64)` y `line_no smallint` con sus CHECK (D2); `ALTER COLUMN type_code DROP NOT NULL` con el CHECK que lo exige nulo solo en `RESERVE`, `RELEASE` y `EXPIRE`; índice por `reservation_id`.
   - Crea `stock_reservations`: `id uuid` como clave primaria (el `reservationId` que genera `orders`), `variant_id` con FK a `product_variants`, `holder_ref varchar(64)`, `line_no smallint`, `units int CHECK (units >= 0)`, `status varchar(10)` con CHECK, `expires_at`, `frozen_until`, `created_at`, `updated_at` y `resolved_at`.
   - CHECK de coherencia: `ACTIVE` exige `expires_at`; `FROZEN` exige `frozen_until`; `holder_ref` y `line_no` solo pueden ser nulos en la fila de cierre previo (`RELEASED` con 0 unidades).
   - Índices: parciales para el barrido (`expires_at WHERE status = 'ACTIVE'`, `frozen_until WHERE status = 'FROZEN'`), por `holder_ref`, y el único parcial `(holder_ref, line_no) WHERE status IN ('ACTIVE','FROZEN','SOLD')`.
   - El `down` restaura `type_code NOT NULL` y `CK_stock_commands_type` con los tres tipos, y se niega a correr si existe algún comando de reserva (lanza un error con la cantidad). Los `SELL` tienen movimientos inmutables que apuntan a ellos y no se pueden borrar sin romper el kardex.
2. `1794900000002-CreateCustomers`: `customers` (`id`, `phone varchar(16) UNIQUE`, `name varchar(80)`, fechas).
3. `1794900000003-CreateOrders`:
   - `orders`: `id`, `number bigint` por identidad y único, `customer_id` con FK, `source`, `status`, `delivery_mode`, `ref`, `recipient_name`, `attempt`, `status_since`, `payment_claimed_at`, `payment_claimed_by`, `paid_at`, `reject_reason`, `expire_reason`, `attention_reason`, `cart_code`, `created_by`, `idempotency_key varchar(64)` (única, nula si no llegó clave), `request_hash char(64)`, fechas, con CHECK de valores, índice `(customer_id, status)` e índice parcial `status_since WHERE status IN ('RESERVING','CONFIRMING')` para la conciliación.
   - `order_lines`: `order_id`, `line_no`, `variant_id` con FK, `units > 0`, `price_cents > 0`, `sku`, `reservation_id` único, `reservation_status`; clave `(order_id, line_no)`.
   - `carts`: `code char(8)` como clave primaria, `lines jsonb`, `ref`, `expires_at`, `consumed_at`, `order_id`, `created_at`, con índice por `expires_at`.

Variables nuevas en `env.schema.ts`:

| Variable | Por defecto | Límites |
|---|---|---|
| `RESERVATION_TTL_SECONDS` | 1800 | 1 a 86400 |
| `RESERVATION_CONFIRM_HOLD_SECONDS` | 900 | 60 a 3600 |
| `RESERVATION_SWEEPER` | `on` | `on` u `off` |
| `RESERVATION_SWEEP_MS` | 15000 | 100 a 30000 |
| `ORDER_MAX_PAIRS_PER_CUSTOMER` | 2 | 1 a 20 |
| `ORDER_SETTLE_WAIT_MS` | 5000 | 0 a 15000 |
| `ORDER_RESERVING_TIMEOUT_SECONDS` | 120 | 5 a 3600 |
| `ORDER_CONFIRMING_TIMEOUT_SECONDS` | 120 | 5 a 3600 |
| `CART_MAX_LINES` | 10 | 1 a 50 |
| `CART_MAX_UNITS` | 10 | 1 a 50 |
| `CART_TTL_SECONDS` | 86400 | 60 a 604800 |
| `CART_ISSUE_LIMIT` | 20 | 1 a 1000 |
| `CART_ISSUE_WINDOW_SECONDS` | 600 | 1 a 86400 |
| `TRUST_PROXY` | `loopback` | número de saltos, `true`/`false`, o lista de direcciones o subredes (D9) |

La aplicación no puede leer `ConfigService`. Los valores llegan por dos tokens:
- `RESERVATION_SETTINGS` (`inventory/application/ports`): `{ ttlSeconds, confirmHoldSeconds }`.
- `ORDER_SETTINGS` (`orders/application/ports`): `{ maxPairsPerCustomer, settleWaitMs, settlePollMs, reservingTimeoutSeconds, confirmingTimeoutSeconds, cartMaxLines, cartMaxUnits, cartTtlSeconds }`. `settlePollMs` vale 100 `reservingTimeoutSeconds` toma `ORDER_RESERVING_TIMEOUT_SECONDS` y `confirmingTimeoutSeconds`, `ORDER_CONFIRMING_TIMEOUT_SECONDS`. Un valor fuera de rango impide arrancar la API.

Cada módulo los arma desde `ConfigService` con `useFactory`.

### Puertos nuevos y firmas

Repositorios (`domain`):
- `StockReservationsRepository` (`inventory/domain`): `findDue(now, limit): Promise<DueReservation[]>` (ordenadas por vencimiento, sin las que tienen un `EXPIRE` pendiente ni las que esperan su turno tras un fallo, con la generación siguiente); `freezeAll(holderRef, reservationIds, now, holdSeconds): Promise<boolean>`; `statusOf(reservationIds): Promise<ReservationView[]>`; `overdueCount(now): Promise<number>`. No se exporta fuera de `inventory`.
- `ReservationCommandsRepository` (`inventory/domain`): `enqueueAll(commands: ReservationCommand[]): Promise<void>`.
- `OrdersRepository` (`orders/domain`): `create(order: Order, guard: { idempotency: { key: string; requestHash: string } | null; pairLimit: number | null; cartCode: CartCode | null }, now): Promise<{ order: Order; replayed: boolean }>` (pasos en el orden de D8); `findByIdempotencyKey(key): Promise<Order | null>`; `findOpenByCustomer(customerId): Promise<Order[]>` (`RESERVING`, `RESERVED` o `CONFIRMING`); `modify(id, fn: (order: Order) => void, now): Promise<Order>`; `findById(id): Promise<Order | null>`; `findInTransitSince(reservingBefore: Date, confirmingBefore: Date, limit): Promise<string[]>`.
- `CartsRepository` (`orders/domain`): `insert(cart: Cart): Promise<boolean>` (false si el código choca); `purgeExpired(now, limit): Promise<number>`; `findByCode(code: CartCode): Promise<Cart | null>`.
- `CustomersRepository` (`customers/domain`): `register(phone: PhoneNumber, name: CustomerName | null): Promise<Customer>`; `findById(id): Promise<Customer | null>`.

Servicios (`application`):
- `OrderReservationsPort`: ver D3. Casos de uso que `inventory` exporta para su adaptador: `FreezeHolderReservationsUseCase.execute({ holderRef, reservationIds, now }): Promise<boolean>` y `GetReservationStatusUseCase.execute(reservationIds): Promise<ReservationView[]>`.
- `CustomerDirectoryPort`: `register(phone: string, name: string | null): Promise<string>` (id de la clienta); `find(id): Promise<{ id, phone, name } | null>`. Lo implementa `CustomersDirectoryAdapter` sobre `RegisterCustomerUseCase` y `FindCustomerUseCase`, que `CustomersModule` exporta.
- `CatalogPricingPort`: `price(variantIds: string[]): Promise<Map<string, VariantPricing>>`, con `VariantPricing = { variantId, sku, productName, size, color, priceCents, available, published }`.
- `SettleWaiterPort`: `waitUntil(orderId, settled: (status: OrderStatus) => boolean, timeoutMs): Promise<Order>`.
- `ClockPort` y `CLOCK` pasan a `src/shared/application/clock.port.ts`, con un solo `SystemClock` (`src/shared/infrastructure/clock/`) y un solo `FakeClock` (`src/shared/testing/`). `inventory` y `orders` usan el mismo. Lo provee un módulo compartido que importan los dos.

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
 orders.reservation-events --> ApplyReservationFact (modify): linea ACTIVE; si estan todas,
                  RESERVED + order.reserved  (1 transaccion)
                     |
                     v
 PlaceOrder ve RESERVED en el sondeo --> 201
```

Confirmar el pago repite la vuelta: `ConfirmPayment` congela, pasa a `CONFIRMING` y publica `order.payment_confirmed`. El suscriptor de inventario encola `SELL`. La cola deja la reserva `SOLD`, baja la existencia y publica `stock.applied` y `reservation.sold`. El suscriptor de pedidos deja el pedido `PAID` y `ConfirmPayment` responde 200.

### Ubicación de cada pieza

**`inventory`**
- *domain:* `StockReservation` (entidad), `ReservationStatus`, `ReservationCommand` (entidad, comparte tabla), `ReservationCommandType`, `ReservationPolicy`, eventos `ReservationActivated`, `ReservationRejected`, `ReservationReleased`, `ReservationExpired`, `ReservationSold`, `ReservationSaleRejected` (objetos de valor), `ReservationId` y `HolderRef` (objetos de valor), `RejectReason` ampliado, `ReservationDecision`, `ReservationState` y `ReservationSettings`, puertos `StockReservationsRepository` y `ReservationCommandsRepository`.
- *application:* `EnqueueReservationCommandUseCase` (no se exporta), `SweepDueReservationsUseCase`, `FreezeHolderReservationsUseCase` y `GetReservationStatusUseCase` (exportados), `ProcessNextStockCommandUseCase` (ahora con los dos decisores), `ReservationDecider` y el token `RESERVATION_SETTINGS` en `inventory.ports.ts`, comandos y resultados en `dtos/reservation.dtos.ts`, `overdueReservations` en `stock.dtos.ts` y en `GetQueueStatusUseCase`.
- *infrastructure:* `TypeOrmStockProcessingAdapter` ampliado con `ReservationCommandHandler` (archivo propio, misma transacción, una función por tipo), `TypeOrmReservationCommandsRepository`, `TypeOrmStockReservationsRepository`, filas y conversores en `inventory.rows.ts`, `ReservationSweeper` (`queue/`), `OrderEventsSubscriber` y `OrderEventReader` (`events/`). `InventoryModule` registra los tokens nuevos, `RESERVATION_SETTINGS` con `useFactory`, y exporta `FreezeHolderReservationsUseCase` y `GetReservationStatusUseCase`.
- *testing:* fakes en memoria de los dos repositorios nuevos, `InMemoryStockProcessing` con reservas, y suites de contrato.

**`orders`**
- *domain:* `Order`, `OrderLine`, `OrderStatus`, `OrderSource`, `DeliveryMode`, `AttentionReason`, `CartCode`, `Cart`, `Ref`, `Units`, eventos del pedido (objetos de valor), errores (D11), puertos `OrdersRepository` y `CartsRepository`.
- *application:* `PlaceOrderUseCase`, `ConfirmPaymentUseCase`, `CancelOrderUseCase`, `ApplyReservationFactUseCase`, `ReconcileTransitOrdersUseCase`, `GetOrderUseCase`, `GetOrderContactUseCase`, `ListOpenOrdersByCustomerUseCase`, `IssueCartUseCase`, `ReadCartUseCase`; puertos `OrderReservationsPort`, `CustomerDirectoryPort`, `CatalogPricingPort`, `SettleWaiterPort` y el token `ORDER_SETTINGS`; DTOs de comando y resultado.
- *infrastructure:* `TypeOrmOrdersRepository` (bloqueo por clienta, conteo, consumo del código, `modify` y outbox), `TypeOrmCartsRepository`, `SqlCatalogPricing`, `InventoryOrderReservationsAdapter` (`inventory/`), `CustomersDirectoryAdapter` (`customers/`), `PollingSettleWaiter`, `TransitOrdersReconciler` (`queue/`), `ReservationEventsSubscriber` y `ReservationEventReader` (`events/`), `OrdersController`, `CartsController`, `PublicCartsController`, `CartIssueThrottlerGuard`, DTOs Zod de petición y respuesta.

**`customers`**
- *domain:* `Customer`, `PhoneNumber`, `CustomerName`, puerto `CustomersRepository`.
- *application:* `RegisterCustomerUseCase` y `FindCustomerUseCase` (exportados por `CustomersModule`).
- *infrastructure:* `TypeOrmCustomersRepository`.

**`catalog`**
- *infrastructure:* `published.sql.ts` con el fragmento `PUBLISHED` exportado.

**`shared`**
- *application:* `clock.port.ts` (`ClockPort`, `CLOCK`).
- *infrastructure/clock:* `SystemClock`. *testing:* `FakeClock`.
- *infrastructure/database:* `advisory-locks.ts`.
- *infrastructure/events:* registro de suscriptores en `onModuleInit` de `EventDispatcher`.
- *infrastructure/http:* `configure-http.ts` (`configureHttp`) y `throttling.module.ts`.
- *infrastructure/config:* variables nuevas.
- `main.ts`: crea una `NestExpressApplication` y llama a `configureHttp`.

### Pruebas de contrato por puerto

Un contrato por puerto, que corre contra el fake y contra la implementación real, es regla del proyecto (`openspec/config.yaml`); por eso se mantiene aunque algunos puertos sean pequeños.

| Puerto | Capa | Implementación real | Fake | Contrato (fake y Postgres) |
|---|---|---|---|---|
| `StockReservationsRepository` | `inventory/domain` | `TypeOrmStockReservationsRepository` | `InMemoryStockReservations` | `stock-reservations-repository.contract.ts`: congelar todas o ninguna, congelar idempotente, no revivir una vencida (`ACTIVE` ni `FROZEN`), buscar vencidas en orden, sin las que tienen `EXPIRE` pendiente ni las que esperan tras un fallo, contar las retenidas |
| `ReservationCommandsRepository` | `inventory/domain` | `TypeOrmReservationCommandsRepository` | sobre `InMemoryStockStore` | `reservation-commands-repository.contract.ts`: claves, conflicto entre grupos, orden con comandos de movimiento, encolado de varios en una transacción |
| `StockCommandProcessingPort` (ampliado) | `inventory/application` | `TypeOrmStockProcessingAdapter` | `InMemoryStockProcessing` | `stock-command-processing.contract.ts` ampliado: cada fila de la tabla de D2, 50 reservas del último par, vender la última unidad reservada, venta con `SALE` desactivado, carril mezclado, vender contra vencer en los dos órdenes, cierre previo, línea ocupada, reintentos agotados con evento y sin pisar una fila de cierre previo |
| `OrdersRepository` | `orders/domain` | `TypeOrmOrdersRepository` | `InMemoryOrdersRepository` | `orders-repository.contract.ts`: clave de idempotencia (búsqueda por clave, repetida, repetida a la vez con el mismo código de carrito y las dos reciben el mismo pedido, con otro contenido, sin contar para el tope ni tocar el código), límite por clienta, consumo del código en la misma transacción, pedidos abiertos por clienta, número creciente (compara dos seguidos), eventos guardados con el cambio, carrera entre un hecho y «Confirmar pago», `statusSince` en cada cambio, pedidos en tránsito por plazo |
| `CartsRepository` | `orders/domain` | `TypeOrmCartsRepository` | `InMemoryCartsRepository` | `carts-repository.contract.ts`: emisión, choque de código, lectura sin consumo, purga acotada que conserva los consumidos |
| `CustomersRepository` | `customers/domain` | `TypeOrmCustomersRepository` | `InMemoryCustomersRepository` | `customers-repository.contract.ts`: idempotencia, también a la vez, nombre conservado, nombre completado |
| `OrderReservationsPort` | `orders/application` | `InventoryOrderReservationsAdapter` (sobre los casos de uso exportados de `inventory`) | `FakeOrderReservations` | `order-reservations.contract.ts`: congelar todas o ninguna con el plazo de inventario, estado con motivo de rechazo, reserva sin fila omitida |
| `CustomerDirectoryPort` | `orders/application` | `CustomersDirectoryAdapter` | `FakeCustomerDirectory` | `customer-directory.contract.ts` |
| `CatalogPricingPort` | `orders/application` | `SqlCatalogPricing` | `FakeCatalogPricing` | `catalog-pricing.contract.ts`: solo publicadas, precio del servidor, disponibilidad con reservadas |
| `SettleWaiterPort` | `orders/application` | `PollingSettleWaiter` | `ImmediateSettleWaiter` | `settle-waiter.contract.ts` (con un reloj y un temporizador inyectados) |
| `ClockPort` (movido a `shared`) | `shared/application` | `SystemClock` | `FakeClock` | `clock.contract.ts`: la hora avanza y nunca retrocede; el fake avanza solo cuando se le pide |

## Risks / Trade-offs

- **[La espera tarda más de lo previsto]** La latencia del caso normal se estima en cerca de 1 s. → Una e2e con umbral (D7) crea 20 pedidos seguidos y falla si el p95 pasa de 2000 ms. Si falla, se agrega un aviso en proceso que despierte al despachador y a la cola, sin cambiar el contrato. La espera ya devuelve 202 al agotarse, así que nadie se queda colgado.
- **[Un suscriptor no registrado pierde eventos]** Hoy el registro solo ocurre en `dispatchOnce`, y las pruebas vacían `event_subscribers`. → D7: registro en `onModuleInit`, antes de `listen`, con una prueba que publica con el despachador apagado y cuenta entregas. Las ayudas de prueba que vacían la base vuelven a registrar después de vaciar.
- **[Pedido atascado en tránsito]** Si una entrega queda en «necesita revisión», el pedido puede quedar `RESERVING` o `CONFIRMING`, también con las ventas ya aplicadas y su hecho perdido. → La conciliación (D6) lee el estado real de las reservas a los 120 s y aplica los hechos que faltan; un `RESERVING` sin resolver queda `EXPIRED` con `RESERVING_TIMEOUT`, y un `CONFIRMING` con reservas vivas termina cuando vence el congelamiento corto (D3). El estado de la cola muestra las entregas en revisión y el Gerente las reintenta (`POST /inventory/event-deliveries/:id/retry`).
- **[El barrido apagado]** Con `RESERVATION_SWEEPER=off` no corren ni el barrido ni la conciliación: las reservas vencidas no se liberan y los pedidos en tránsito no se concilian. → Es un interruptor para pruebas y para la vuelta atrás; en operación normal está `on`, y el estado de la cola muestra `overdueReservations` si se deja apagado.
- **[Carrera entre un hecho y «Confirmar pago»]** Un `reservation.expired` puede llegar mientras una persona confirma. → Las dos pasan por `OrdersRepository.modify`, que bloquea la fila del pedido: una espera a la otra y la segunda aplica la fila de la matriz para el estado que dejó la primera. Una prueba de contrato cubre la carrera.
- **[Vuelta atrás con reservas vivas]** El código anterior no puede leer un comando de reserva pendiente, y un solo `RESERVE` pendiente frena la cola de todas las variantes. → El plan de migración fija el orden: apagar barrido y despachador, esperar a que no queden comandos de reserva pendientes, cerrar por script las reservas vivas y solo entonces volver al código anterior.
- **[Reserva vencida que no se libera]** Un `EXPIRE` o un `RELEASE` agotado deja el par retenido. → El barrido vuelve a encolar el vencimiento con una clave de generación: 3 generaciones seguidas y después una cada 10 minutos, sin límite (D4). Cuando se corrige la causa, la reserva se libera sola, sin intervenir la base a mano. Mientras tanto, el Gerente ve `overdueReservations` en el estado de la cola y un error por generación en el registro de la API. Un `RELEASE` agotado retiene el par hasta el vencimiento de la reserva (30 min si está `ACTIVE`, 15 min si está `FROZEN`) y desde ahí lo atiende el mismo barrido.
- **[Muchas vencidas a la vez]** Tras un Live puede haber cientos de vencidas. → El barrido las toma en orden de vencimiento, salta las que ya tienen `EXPIRE` pendiente y, si una pasada llena el lote de 100, corre la siguiente sin esperar (D4). Así la puerta de 60 s vale también con cientos de vencidas.
- **[El tipo `SALE` lo edita el Gerente]** Puede renombrarlo o desactivarlo. → La venta de una reserva usa el código `SALE`, que no cambia nunca ni se borra (triggers), y no valida que esté activo: es un camino del sistema, como un comando ya aceptado. Renombrarlo solo cambia el nombre en el historial. Una prueba desactiva `SALE` y vende igual.
- **[IP real detrás de la tienda]** Sin `trust proxy`, todas las clientas comparten la IP de la tienda y el límite. → `TRUST_PROXY` limitado a la dirección de la tienda y `X-Forwarded-For` desde el servidor de la tienda (bloque 3). Confiar en cualquier origen dejaría falsificar la IP, por eso el valor por defecto es `loopback`, y un aviso señala una cabecera de un origen no confiable. `trust proxy` también cambia `request.ip` del límite de inicio de sesión; una prueba comprueba que no cambia su comportamiento. El límite vive en memoria por instancia.
- **[Entregas de más]** Cada suscriptor recibe todos los eventos, incluidos `stock.applied` y los de su propio contexto. → Ignorar un tipo desconocido es una sola comparación. Si el volumen molesta, se agrega un filtro por tipo en el registro.
- **[Pool de conexiones]** El pool tiene como máximo 10 conexiones y una espera sin límite por una libre (Context). Un bloqueo sin salida solo ocurre si varias operaciones retienen una conexión mientras piden otra. → Hoy solo `countAttempt` lo hace, y corre en un único bucle, así que retiene como mucho 2 conexiones a la vez. Ninguna operación nueva de este change pide una segunda conexión con una transacción abierta: «Confirmar pago» congela antes de abrir la transacción del pedido (D6), `ApplyReservationFact` no congela, `OrdersRepository.create` y `modify` hacen todo con su propio `manager`, el manejador de reservas trabaja dentro de la transacción del adaptador y `failed()` usa una sola transacción. Por eso las peticiones simultáneas esperan su turno en el pool, pero nunca se bloquean entre sí.
- **[Una reserva bloquea el cambio de SKU]** `SqlVariantHasMovements` mira `stock_commands`. → Se acepta: una variante con pedidos no debería cambiar de SKU.
- **[Venta parcial]** Si en un pedido de varias líneas una venta se aplica y otra no, el pedido queda `EXPIRED` con `SALE_NOT_APPLIED` y líneas `SOLD`. → Un pago tardío solo vuelve a apartar las líneas no vendidas, el índice de línea ocupada impide vender dos veces la misma, `LINE_ALREADY_HELD` no cierra el pedido, y la persona ve el caso. Si se cancela, la existencia de la línea vendida vuelve solo con un ingreso manual.
- **[Carga del despachador]** 50 pedidos simultáneos generan cientos de entregas que un despachador de un solo hilo procesa en fila. → La puerta se comprueba por estados finales tras vaciar cola y entregas. Las respuestas que pasen de 5 s salen como 202, no como error.

## Migration Plan

1. Aplicar las tres migraciones. No cambian datos existentes. La prueba de migración comprueba que los comandos anteriores quedan iguales, que un `RESERVE` sin `reservation_id` o sin `holder_ref` se rechaza, y que la migración se deshace sin comandos de reserva.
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

- **P1.** Congelar a mano y prorrogar pasan a `admin-orders-crm`. Se mantienen el estado `FROZEN` y `freezeAll` como paso interno de «Confirmar pago», con `RESERVATION_CONFIRM_HOLD_SECONDS` (900 s) en lugar de `RESERVATION_FREEZE_CAP_SECONDS`. Como un vencimiento en `CONFIRMING` lleva el pedido a `EXPIRED` con `SALE_NOT_APPLIED`, ese plazo es el límite de `CONFIRMING` mientras haya reservas vivas. Se conserva el vencimiento dentro de la clave de `EXPIRE`. Cambiarla toca D3, D5 y D11.
- **P2.** Sale «Reintentar» (`POST /orders/:id/retry`, `RetryOrderUseCase`). Si un pedido vence sin pago, la persona crea uno nuevo. Se conserva en el dominio el intento nuevo, que usa el pago tardío. Cambiarla toca D6 y D11.
- **P3.** El pago tardío vuelve a apartar, como dice el roadmap: con el par libre, el pedido vuelve a `RESERVED` con el pago anotado y el motivo `PAYMENT_TO_CONFIRM`, y una persona confirma otra vez; sin par, queda `EXPIRED` con `LATE_PAYMENT_NO_STOCK`. Salen el pago en un solo clic, el motivo `PAYMENT_NOT_HELD` y el congelamiento dentro de `ApplyReservationFact`. Cambiarla toca D6.
- **P4.** El tope de 2 pares vale solo para pedidos de origen `AGENT`. Las acciones del personal no tienen tope (D8).
- **P5.** Despacho solo lee pedidos `PAID`; los demás le responden 404 `ORDER_NOT_FOUND` (D11).
- **P6.** Se mantiene `POST /orders` para el personal, porque el negocio cierra ventas por llamada (D11).

Además se recortó `order.release_requested`: todo evento que deja un estado lleva en `release` las reservas no finales del intento (D6). `orders` usa el `ClockPort` movido a `shared` en lugar de uno propio. Lo que los revisores propusieron quitar y se mantiene tiene su razón escrita en su decisión: `GET /carts/:code` (D9), `POST /orders` para el personal (D11), `order.reserved`, `order.paid` y `reservation.released` (D6), y un contrato por puerto («Pruebas de contrato por puerto»).
