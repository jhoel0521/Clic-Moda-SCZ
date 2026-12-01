# Design

## Context

La motivación está en `proposal.md` y el comportamiento en los specs de este change. Estado verificado en el código el 2026-12-01:

- **Cola de stock.** `stock_commands` (migración `1794400000003`) tiene `seq` por identidad, `idempotency_key` única en toda la tabla, `CK_stock_commands_type` limitado a `RECEIVE`, `WITHDRAW` y `ADJUST`, y columnas obligatorias `quantity`, `reason`, `operator` y `request_hash char(64)`. `type_code` es obligatorio y apunta a `movement_types` (migración `1794800000002`).
- **Procesamiento.** `TypeOrmStockProcessingAdapter` elige candidatos con `CANDIDATES` y reclama con `CLAIM`. Ninguna de las dos consultas mira `type`. Después toma el candado `NS_PROCESS` por variante, cuenta el intento en otra conexión, lee `stock_levels ... FOR UPDATE`, decide con el `StockDecider` que recibe `processNext(decide, now)` y aplica. Hay cuatro piezas atadas a `StockCommand`: `ProcessedCommand.command`, `failed()` (relee la fila con `toCommand`), `ProcessNextStockCommandUseCase` (llama a `toCommandResult`) y `TypeOrmStockCommandsRepository.existing()` y `findById()` (llaman a `toCommand`). `parseCommandType` lanza un error con cualquier tipo nuevo.
- **Encolado.** `enqueue()` toma `pg_advisory_xact_lock(NS_ENQUEUE, hashtext(variante))` para que `seq` siga el orden de confirmación. `IdempotencyKey` admite `^[A-Za-z0-9._:-]{8,64}$`, así que las claves con `:` caben.
- **Stock.** `stock_levels` ya tiene `reserved` con `CHECK (reserved <= on_hand)` y `CHECK (reserved >= 0)`. `StockLevel.available` es `on_hand - reserved` y `StockPolicy` ya lo usa. Nada escribe `reserved` todavía.
- **Tipos de movimiento.** `SALE` («Venta», clase `WITHDRAW`) existe, pero es `system: false`: el Gerente puede renombrarlo y desactivarlo. Su código y su clase no cambian nunca y no se borra (lo garantizan triggers).
- **Eventos.** `EventOutbox.publish(manager, evento)` crea una entrega por cada fila de `event_subscribers` en ese momento. Las filas las inserta `EventDispatcher.dispatchOnce` con `registerSubscribers`, solo en cada pasada. Con `EVENT_DISPATCHER=off`, que es como corren las pruebas, la tabla queda vacía y un evento no genera entregas. Las entregas no se filtran por tipo: cada suscriptor recibe todos los eventos. El despachador entrega una por pasada, sigue de inmediato si trabajó y espera `EVENT_DISPATCH_POLL_MS` (500) si no.
- **Otro contexto por un puerto.** `MediaReferencesPort` se define en la aplicación del contexto que lo usa y se implementa en `infrastructure/media` sobre el repositorio de `media`. `SqlVariantLookup` es una lectura SQL de solo lectura sobre tablas de otro contexto.
- **IP de la clienta.** `main.ts` no configura `trust proxy` (adaptador Express). El throttler solo está registrado en `identity` (`ThrottlerModule.forRoot(LOGIN_THROTTLER)`, nombre `login`, almacenamiento en memoria) y `LoginThrottlerGuard.getTracker` usa el correo o `request.ip`. La tienda llama a la API solo desde su servidor (`apps/shop/src/lib/api-server.ts`), así que sin más configuración `request.ip` es la IP de la tienda y todas las clientas compartirían el mismo límite.
- **Roles.** `GERENTE`, `DESPACHO` y `ATENCION` (`identity/domain/value-objects/role.vo.ts`).
- **Catálogo.** «Publicado» es producto, categoría y variante activos (`sql-public-catalog.reader.ts`). `SqlVariantHasMovements` bloquea el cambio de SKU si la variante tiene filas en `stock_commands`; desde este change una reserva también lo bloquea, y se acepta.

## Goals / Non-Goals

**Goals:**
- Una sola fila de espera por variante decide reservas y movimientos, sin duplicar el reclamo, los reintentos ni el orden.
- Máquinas de estado literales para la reserva y el pedido, con su decisión en funciones puras del dominio.
- Quien crea un pedido o confirma un pago sabe el resultado en la misma petición en el caso normal.
- Ninguna entrega repetida, fuera de orden o tardía deja un par retenido ni mueve un pedido dos veces.

**Non-Goals:**
- Filtrar entregas por tipo de evento en el motor de eventos (cada suscriptor ignora lo que no maneja).
- Un aviso en proceso para despertar al despachador y a la cola (solo si la latencia medida lo exige, ver riesgos).
- Más de una instancia de la API: el límite por IP vive en memoria.
- Purga de eventos ejecutados.

## Decisions

### D1. Tres contextos que se hablan por puertos y eventos

- `inventory` se amplía: reserva (`stock_reservations`), cuatro comandos nuevos en la misma cola, `ReservationPolicy`, eventos de reserva, barrido y un suscriptor de los eventos del pedido.
- `orders` es nuevo: pedido con líneas y su máquina de estados, carrito con código y `ref`.
- `customers` es nuevo y pequeño: la clienta por teléfono. Va aparte porque el canal del bloque 2 la necesita sin depender de pedidos.
- Ningún contexto importa código de otro fuera de un adaptador de infraestructura (patrón `MediaReferencesPort`). Las lecturas cruzadas son SQL de solo lectura (patrón `SqlVariantLookup`). Lo demás viaja por eventos, y cada lado valida con su propio lector la forma del evento que consume.

*Alternativa descartada:* un solo contexto `sales` con reserva y pedido. Mezcla la regla de stock con la del pedido y obliga a que el pedido conozca `stock_levels`.

### D2. Reservar es un comando más de la cola de stock

Se cumple `ARCHITECTURE.md` §12 («reutiliza este patrón»). Tipos nuevos en `stock_commands.type`: `RESERVE`, `RELEASE`, `EXPIRE` y `SELL`.

- **Esquema.** Se amplía `CK_stock_commands_type` y se agrega `reservation_id uuid`. Un CHECK exige que `reservation_id` no sea nulo exactamente en esos cuatro tipos. Otro CHECK exige `type_code` nulo exactamente en `RESERVE`, `RELEASE` y `EXPIRE`, porque no son movimientos del kardex. `SELL` usa `type_code = 'SALE'` y su movimiento se guarda con `type = 'WITHDRAW'`, así `stock_movements` y sus CHECK no cambian.
- **Columnas obligatorias compartidas.** `quantity` lleva las unidades de la reserva. `reason` lleva un texto fijo: «Reserva», «Liberación de reserva», «Vencimiento de reserva» o «Venta pedido N», con el número del pedido. `operator` lleva `system:orders` (reservar y liberar), `system:sweeper` (vencer) o el id de la persona que confirmó el pago (vender). `request_hash` es `sha256` de `[tipo, variante, unidades, reserva, titular o vencimiento]`, para que `existing()` distinga un reintento de una clave reutilizada.
- **Un carril, dos decisiones.** `CANDIDATES` y `CLAIM` no cambian. Después de reclamar, el adaptador despacha por tipo: los tres de siempre siguen por `StockPolicy.decide` sin cambios; los cuatro nuevos van a un manejador de reservas en la misma transacción, que lee `stock_levels ... FOR UPDATE` y `stock_reservations ... FOR UPDATE`. El puerto pasa de `processNext(decide, now)` a `processNext(deciders, now)`, con `deciders = { stock: StockDecider, reservation: ReservationDecider }`. `ProcessedCommand` pasa a ser una unión con `kind: 'MOVEMENT' | 'RESERVATION'`. `failed()` relee la fila y la convierte según su tipo.
- **`CommandType` no se amplía.** Es la clase de los tipos de movimiento y lo que acepta `POST /inventory/commands`. Los tipos nuevos son una unión aparte (`ReservationCommandType`) y una entidad aparte (`ReservationCommand`) que comparte tabla. `findById` filtra `type IN ('RECEIVE','WITHDRAW','ADJUST')`: un id de comando de reserva responde no encontrado. `existing()` responde conflicto si la clave ya la usa un comando del otro grupo, en vez de fallar al convertir la fila. `queueStats` cuenta todos los pendientes.
- **Encolado.** `ReservationCommandsRepository.enqueue` toma el mismo candado `NS_ENQUEUE` por variante que el encolado actual. Claves de idempotencia: `RESERVE:<reserva>`, `RELEASE:<reserva>`, `SELL:<reserva>` y `EXPIRE:<reserva>:<vencimiento en epoch ms>`. La más larga mide 57 caracteres y cabe en `varchar(64)`. Como el vencimiento entra en la clave, uno movido por prórroga o congelamiento se puede volver a encolar.
- **Decisión pura.** `ReservationPolicy.decide(comando, reserva | null, nivel, ahora)` devuelve el estado siguiente de la reserva, las variaciones de `reserved` y `on_hand` y el hecho a publicar (o ninguno). El adaptador solo entrega la acción, aplica con UPDATE condicionales y guarda lo que la política decidió. La base nunca deja el disponible negativo: el UPDATE de `RESERVE` lleva `AND on_hand - reserved >= $unidades`.
- **Efecto de cada comando** (todo o nada en su transacción):

| Comando | Reserva encontrada | Resultado | Comando | Evento |
|---|---|---|---|---|
| `RESERVE` | ninguna, `unidades <= disponible` | crea `ACTIVE`, `expires_at = ahora + TTL`, `reserved += u` | `APPLIED` | `reservation.activated` |
| `RESERVE` | ninguna, `unidades > disponible` | crea `REJECTED` | `REJECTED` `INSUFFICIENT_STOCK` | `reservation.rejected` |
| `RESERVE` | ya existe (por ejemplo, liberada antes) | sin cambio | `REJECTED` `NOT_APPLICABLE` | ninguno |
| `RELEASE` | `ACTIVE` o `FROZEN` | `RELEASED`, `reserved -= u` | `APPLIED` | `reservation.released` |
| `RELEASE` | ninguna | crea `RELEASED` sin unidades (cierre previo) | `REJECTED` `NOT_APPLICABLE` | ninguno |
| `RELEASE` | otro estado | sin cambio | `REJECTED` `NOT_APPLICABLE` | ninguno |
| `EXPIRE` | `ACTIVE` y `expires_at <= ahora`, o `FROZEN` y `frozen_until <= ahora` | `EXPIRED`, `reserved -= u` | `APPLIED` | `reservation.expired` |
| `EXPIRE` | `ACTIVE` o `FROZEN` que aún no vence | sin cambio | `REJECTED` `NOT_DUE` | ninguno |
| `EXPIRE` | otro estado | sin cambio | `REJECTED` `NOT_APPLICABLE` | ninguno |
| `SELL` | `ACTIVE` o `FROZEN` | `SOLD`, `on_hand -= u` y `reserved -= u`, movimiento `WITHDRAW`/`SALE` con `balance_after` | `APPLIED` | `stock.applied` y `reservation.sold` |
| `SELL` | otro estado o ninguna | sin cambio | `REJECTED` `NOT_APPLICABLE` | `reservation.sale_rejected` |

  `RejectReason` suma `NOT_APPLICABLE` y `NOT_DUE`. A diferencia de los comandos de movimiento, el rechazo de `RESERVE` y de `SELL` sí publica un evento, porque el pedido espera la respuesta.
- **Cierre previo.** Un `RELEASE` que llega antes que su `RESERVE` (por ejemplo, un pedido cancelado mientras su `order.placed` aún no se entregaba) deja la reserva cerrada como `RELEASED` con 0 unidades. El `RESERVE` que llega después la encuentra y no aparta nada. Sin esto, el `RELEASE` posterior tendría la misma clave que el primero y nunca se volvería a encolar, y el par quedaría retenido hasta vencer.
- **Reintentos agotados.** Cuando un comando de reserva llega a `PROCESSING_FAILED`, el adaptador marca el comando en una transacción que además, para `RESERVE`, guarda la reserva `REJECTED` y publica `reservation.rejected` con motivo `PROCESSING_FAILED`, y para `SELL` publica `reservation.sale_rejected`. `RELEASE` y `EXPIRE` agotados no publican: un `RELEASE` fallido se resuelve solo cuando la reserva vence, y un `EXPIRE` fallido lo vigila el riesgo de reservas vencidas sin liberar.
- **La fila de la reserva** se escribe al procesar `RESERVE`. Estados guardados: `ACTIVE`, `FROZEN`, `SOLD`, `RELEASED`, `EXPIRED` y `REJECTED`. El estado «solicitada» del diagrama es el comando `RESERVE` pendiente. Guarda `holder_ref` (el id del pedido, opaco para inventario), `line_no`, `variant_id`, `units`, `expires_at`, `frozen_until`, `extended` y fechas.
- **Eventos de reserva.** `aggregateId` es el id de la reserva. Llevan reserva, `holderRef`, `lineNo`, variante, unidades, estado resultante, disponible resultante, motivo (si es un rechazo) y hora. No llevan datos de personas.

*Alternativa descartada 1:* reservar con una escritura transaccional directa (un `UPDATE stock_levels ... WHERE on_hand - reserved >= u` en la petición). Es más rápida, pero abre un segundo camino de escritura sobre `stock_levels` que compite con la cola: una salida en cola y una reserva directa se cruzan sin orden de llegada común, y §12 pide reutilizar el patrón. *Alternativa descartada 2:* una cola separada para reservas. Duplica el reclamo, los reintentos y el orden, y deja dos filas de espera para la misma variante sin orden entre ellas.

### D3. Prórroga y congelamiento son escrituras directas

No cambian unidades, así que no hacen fila. Son UPDATE condicionales sobre `stock_reservations`, y compiten sin riesgo con `EXPIRE`, porque el manejador de `EXPIRE` lee la fila `FOR UPDATE` y decide con el estado ya confirmado.

- **Prorrogar:** `ACTIVE`, `extended = false` y `expires_at > ahora`. Suma `RESERVATION_EXTENSION_SECONDS` una sola vez.
- **Congelar:** `ACTIVE` con `expires_at > ahora` pasa a `FROZEN` con `frozen_until = ahora + RESERVATION_FREEZE_CAP_SECONDS`. Una reserva ya `FROZEN` cuenta como congelada y su tope no se mueve. Así «Congelar el pedido» seguido de «Confirmar pago», o una confirmación repetida, no toman por error el camino del pago tardío. Exigir `expires_at > ahora` impide revivir una reserva vencida que el barrido aún no procesó.
- **Todas o ninguna:** se bloquean `FOR UPDATE` todas las reservas del pedido (por `holder_ref` y el conjunto de ids del intento vigente). Si alguna no cumple, no se cambia ninguna y se devuelve `false`.
- No existe «descongelar»: termina por `SELL`, `RELEASE` o `EXPIRE` al cumplirse el tope.
- **Puerto en `orders`:** `OrderReservationsPort` (`orders/application/ports`) con `freezeAll(orderId, reservationIds, ahora): boolean`, `extendAll(orderId, reservationIds, ahora): number` y `statusOf(orderId): ReservationView[]` (estado, `expiresAt`, `frozenUntil` por reserva). Lo implementa `InventoryOrderReservationsAdapter` (`orders/infrastructure/inventory`) sobre `StockReservationsRepository`, el puerto de repositorio de `inventory`, que el módulo de `inventory` exporta.

*Alternativa descartada:* comandos `FREEZE` y `EXTEND` en la cola. Agregan latencia y un viaje de ida y vuelta por eventos a una acción que una persona espera ver al instante, sin proteger ninguna unidad.

### D4. Barrido de reservas vencidas

`ReservationSweeper` (`inventory/infrastructure/queue`) sigue el patrón de `StockCommandProcessor`. Cada `RESERVATION_SWEEP_MS` (por defecto 15000; la configuración rechaza más de 30000) llama a `SweepDueReservationsUseCase`. El caso de uso busca hasta 100 reservas vencidas (`ACTIVE` con `expires_at <= ahora`, `FROZEN` con `frozen_until <= ahora`) y encola un `EXPIRE` por cada una. El reloj solo encola; nunca cambia un estado. `RESERVATION_SWEEPER=off` lo apaga. Peor caso: 15 s de barrido + 200 ms de cola, así que el par vuelve en menos de 60 s.

*Alternativa descartada:* vencer en la lectura (tratar como libre una reserva con `expires_at` pasado). Haría que el disponible dependa de la hora de la consulta y no del estado guardado, y el roadmap pide vencimientos persistidos.

### D5. Máquina de la reserva

```
                  RESERVE pendiente = solicitada
                               |
            u <= disponible    |    u > disponible
            +------------------+----------------------------+
            |                                               |
            v                                               v
  +---->  ACTIVE  ---- congelar ---->  FROZEN            REJECTED
  |        |   |                         |
  +--------+   |                         |
 prorroga unica|                         |
               +-----------+-------------+
                           | ACTIVE o FROZEN
         +-----------------+---------------------+
         |                 |                     |
         | SELL            | RELEASE             | EXPIRE vencido
         v                 v                     v
        SOLD           RELEASED               EXPIRED
```

`REJECTED` es final desde que nace. `ACTIVE` vence al pasar `expires_at`; `FROZEN`, al pasar `frozen_until`.

| Acción | Estado al que llega | Estado en que lo deja | Qué decide por dentro |
|---|---|---|---|
| `RESERVE` | (sin fila) | `ACTIVE` o `REJECTED` | `u <= on_hand - reserved` con la fila del nivel bloqueada |
| `RESERVE` | cualquier fila | sin cambio | la reserva ya existe: no aparta dos veces |
| prorrogar | `ACTIVE` | `ACTIVE` | `extended = false` y `expires_at > ahora`; suma la prórroga |
| congelar | `ACTIVE` | `FROZEN` | `expires_at > ahora`; fija `frozen_until` |
| congelar | `FROZEN` | `FROZEN` | ya congelada: éxito sin mover el tope |
| `SELL` | `ACTIVE`, `FROZEN` | `SOLD` | baja `on_hand` y `reserved`; escribe el movimiento |
| `RELEASE` | `ACTIVE`, `FROZEN` | `RELEASED` | baja `reserved` |
| `RELEASE` | (sin fila) | `RELEASED` | cierre previo con 0 unidades |
| `EXPIRE` | `ACTIVE`, `FROZEN` | `EXPIRED` o sin cambio | vence solo si `expires_at` o `frozen_until` ya pasó |
| cualquiera | `SOLD`, `RELEASED`, `EXPIRED`, `REJECTED` | sin cambio | los finales no se reabren |

La carrera entre vender y vencer la resuelve el carril: el comando que llega primero gana y el otro encuentra un estado final.

### D6. Máquina del pedido

Dominio puro en `orders/domain` (`Order`, `OrderLine`, `OrderStatus`). Nombres: `RESERVING` (apartando), `RESERVED` (apartado), `CONFIRMING` (cobrando), `PAID` (pago confirmado), `CANCELLED` (cancelado), `EXPIRED` (vencido) y `REJECTED` (rechazado). Los cuatro del roadmap son los estables. `RESERVING` y `CONFIRMING` son de tránsito: el pedido espera la respuesta del stock. `REJECTED` es el pedido que no se pudo apartar.

```
  crear                               confirmar pago, congela
    |                               +-------------------------+
    v                               |                         v
 RESERVING --- todas activas ---> RESERVED               CONFIRMING --- todas vendidas ---> PAID
  |  |  |                           |                         ^   |
  |  |  +--- todas activas, con pago anotado, congela --------+   |
  |  |                              |                             |
  |  |                              | vence una reserva           | venta no aplicada
  |  | rechazada, con pago anotado  v                             |
  |  +-------------------------> EXPIRED <------------------------+
  |                                 |
  | rechazada, sin pago             +--- reintentar o pago tardio ---> RESERVING
  v
 REJECTED

 cancelar:                              RESERVING, RESERVED o EXPIRED ---> CANCELLED
 confirmar pago sin poder congelar:     RESERVED ---> RESERVING  (pago tardio)
 vence una reserva antes de apartarse:  RESERVING ---> EXPIRED
```

Cada línea guarda su `reservationId` vigente y el estado de esa reserva (`REQUESTED`, `ACTIVE`, `SOLD`, `RELEASED`, `EXPIRED`, `REJECTED`). Un hecho sobre una reserva que no es la vigente de ninguna línea, o que ya está aplicado, no cambia nada.

| Acción | Estado al que llega | Estado en que lo deja | Qué decide por dentro |
|---|---|---|---|
| Crear (`PlaceOrder`) | (nuevo) | `RESERVING` | límite de pares si el origen es `AGENT`; consume el código; un `reservationId` por línea; `attempt = 1`; publica `order.placed` |
| `reservation.activated` vigente, faltan otras | `RESERVING` | `RESERVING` | marca la línea `ACTIVE` |
| `reservation.activated` vigente, la última, sin pago | `RESERVING` | `RESERVED` | publica `order.reserved` |
| `reservation.activated` vigente, la última, con pago anotado | `RESERVING` | `CONFIRMING` | congela todas por el puerto; publica `order.payment_confirmed`. Si no se pudo congelar: `RESERVED`, motivo `PAYMENT_NOT_HELD` y `order.attention_required` |
| `reservation.activated` no vigente | cualquiera | sin cambio | publica `order.release_requested` con esa reserva |
| `reservation.rejected` vigente, sin pago | `RESERVING` | `REJECTED` | guarda el motivo; publica `order.rejected` con las demás reservas del intento a liberar |
| `reservation.rejected` vigente, con pago anotado | `RESERVING` | `EXPIRED` | motivo `LATE_PAYMENT_NO_STOCK`; publica `order.expired` (libera las demás) y `order.attention_required` |
| Confirmar pago | `RESERVING` | `RESERVING` | anota el pago (`paymentClaimedAt`, `paymentClaimedBy`) si no estaba; seguirá a `CONFIRMING` al apartarse |
| Confirmar pago | `RESERVED` | `CONFIRMING` | congela todas por el puerto («todas o ninguna»); publica `order.payment_confirmed` con las líneas y quién confirmó |
| Confirmar pago, congelamiento fallido | `RESERVED` | `RESERVING` | pago tardío: anota el pago, `attempt + 1`, reservas nuevas para las líneas no vendidas; publica `order.placed` con las reservas anteriores a liberar |
| Confirmar pago | `EXPIRED` | `RESERVING` | pago tardío, igual que la fila anterior |
| Confirmar pago | `CONFIRMING`, `PAID` | sin cambio | devuelve el pedido |
| Confirmar pago | `CANCELLED`, `REJECTED` | sin cambio | conflicto |
| `reservation.sold` vigente, faltan otras | `CONFIRMING` | `CONFIRMING` | marca la línea `SOLD` |
| `reservation.sold` vigente, la última | `CONFIRMING` | `PAID` | fija `paidAt`; publica `order.paid` |
| `reservation.sale_rejected` vigente | `CONFIRMING` | `EXPIRED` | motivo `SALE_NOT_APPLIED`; publica `order.expired` (libera las no vendidas) y `order.attention_required` |
| `reservation.expired` vigente | `RESERVING`, `RESERVED` | `EXPIRED` | publica `order.expired` con las demás reservas a liberar |
| `reservation.expired` vigente | `CONFIRMING` | sin cambio | la venta de esa reserva será rechazada y decidirá |
| `reservation.released` vigente | cualquiera | sin cambio | marca la línea `RELEASED` |
| Cancelar | `RESERVING`, `RESERVED`, `EXPIRED` | `CANCELLED` | publica `order.cancelled` con las reservas del intento a liberar |
| Cancelar | `CANCELLED` | sin cambio | devuelve el pedido |
| Cancelar | `CONFIRMING`, `PAID`, `REJECTED` | sin cambio | conflicto |
| Reintentar | `EXPIRED` | `RESERVING` | `attempt + 1` sin pago anotado; reservas nuevas para las líneas no vendidas; publica `order.placed` con las anteriores a liberar |
| Reintentar | otro | sin cambio | conflicto |
| Congelar el pedido | `RESERVED` | `RESERVED` | congela todas por el puerto; si no se pudo, conflicto |
| Congelar el pedido | otro | sin cambio | conflicto |
| Prorrogar (solo caso de uso) | `RESERVED` | `RESERVED` | prorroga cada reserva vigente una vez; devuelve cuántas se prorrogaron |

**Acciones directas.** Cada una es un caso de uso que bloquea la fila del pedido (`OrdersRepository.modify(id, cambio)`, con `SELECT ... FOR UPDATE`), aplica la acción en la entidad, guarda y publica los eventos que la entidad acumuló con `EventOutbox` en la misma transacción. El congelamiento por el puerto corre con la fila del pedido bloqueada, en la transacción de `inventory`. Si la del pedido falla después, las reservas quedan congeladas y el pedido sigue `RESERVED`; reintentar la confirmación las encuentra congeladas y sigue bien, porque congelar es idempotente.

**Eventos del pedido.** Todos llevan `orderId`, `number`, `customerId`, `attempt` y el estado resultante; nunca teléfono ni nombre. Las reservas viajan como `{ reservationId, variantId, units }`, porque inventario necesita la variante para elegir el carril:

| Evento | Carga propia |
|---|---|
| `order.placed` | `lines` (reservas nuevas), `release` (reservas del intento anterior) |
| `order.reserved` | ninguna |
| `order.payment_confirmed` | `lines` (reservas a vender), `confirmedBy` |
| `order.paid` | ninguna |
| `order.cancelled`, `order.expired`, `order.rejected` | `release` |
| `order.release_requested` | `release` |
| `order.attention_required` | `reason` |

**Pago tardío sin bloquearse a sí mismo.** Desde `RESERVED` con un congelamiento fallido, las reservas propias todavía `ACTIVE` pueden estar ocupando el último par, y el `RESERVE` del intento nuevo se rechazaría con un falso `LATE_PAYMENT_NO_STOCK`. Por eso `order.placed` lleva `release` con las reservas del intento anterior, y el suscriptor de inventario encola todos los `RELEASE` antes que los `RESERVE`, uno detrás de otro. Como comparten carril y `seq` sigue el orden de confirmación, la liberación se procesa primero. Liberar una reserva ya vencida o liberada da `NOT_APPLICABLE` y no hace daño.

**Suscriptores.** `OrderEventsSubscriber` (`inventory/infrastructure/events`, nombre `inventory.order-events`) convierte `order.placed` en `RELEASE` y luego `RESERVE`, `order.payment_confirmed` en `SELL`, y todo evento con `release` en `RELEASE`, con sus claves de idempotencia. `ReservationEventsSubscriber` (`orders/infrastructure/events`, nombre `orders.reservation-events`) convierte cada `reservation.*` en `ApplyReservationFactUseCase`. Los dos ignoran sin error los tipos que no manejan, `stock.applied` incluido. Cada uno valida el payload con su propio lector Zod (`OrderEventReader` en inventario, `ReservationEventReader` en pedidos), y una prueba alimenta cada lector con el payload real que produce el otro contexto.

**Caso abierto.** En este bloque, «abrir un caso» es guardar `attentionReason` en el pedido (`LATE_PAYMENT_NO_STOCK`, `SALE_NOT_APPLIED`, `PAYMENT_NOT_HELD`) y publicar `order.attention_required`. El tablero del bloque 4 se suscribirá a ese evento.

### D7. La respuesta en la misma petición

`PlaceOrder` y `ConfirmPayment` hacen su escritura directa y luego esperan con `SettleWaiterPort` (`orders/application/ports`) a que el pedido salga de `RESERVING` o `CONFIRMING`. El plazo es `ORDER_SETTLE_WAIT_MS` (por defecto 5000) y el sondeo de la fila, cada 100 ms. La implementación real (`PollingSettleWaiter`, infraestructura) usa temporizadores. El fake resuelve sin esperar, así que la aplicación se prueba sin temporizadores reales.

- HTTP: 201 al crear o 200 al confirmar, con el pedido en estado estable; 202 con el pedido en tránsito si la espera se agota, y quien llama consulta `GET /orders/:id`. Un pedido `REJECTED` va en el cuerpo con su estado y motivo, no como error.
- Latencia esperada: una pasada del despachador para `order.placed` (hasta 500 ms), una de la cola (hasta 200 ms) y otra del despachador para `reservation.activated` (hasta 500 ms). Cerca de 1 s. Un pago tardío hace dos vueltas, cerca de 2 s.
- **Registro de suscriptores al arrancar.** `EventDispatcher` pasa a registrar los suscriptores en `onApplicationBootstrap` y espera a que termine, antes de mirar `EVENT_DISPATCHER`. Nest termina los ganchos de arranque antes de `listen`, y los suscriptores se registran en `EventSubscriberRegistry` desde sus constructores, que corren antes. Así ningún evento publicado por una petición queda sin entrega, también con el despachador apagado en las pruebas. `dispatchOnce` sigue registrando por si se agrega un suscriptor en caliente.

*Alternativa descartada:* responder siempre 202 y que quien llama consulte. Obligaría al agente y al panel a sondear en el caso normal, que se resuelve en cerca de 1 s.

### D8. Límite por teléfono y carrito entero

- `ORDER_MAX_PAIRS_PER_CUSTOMER` (2) se aplica al crear, dentro de la transacción de `OrdersRepository.create`, con `pg_advisory_xact_lock(NS_ORDER_CUSTOMER, hashtext(customerId))`. Cuenta las unidades de la clienta en `RESERVING`, `RESERVED` y `CONFIRMING`, de cualquier origen. Si con el pedido nuevo se pasa, no se crea nada y se lanza `PairLimitExceededError` (409, código `PAIR_LIMIT_EXCEEDED`), que el agente usará para pasar el caso a una persona. Vale también para un carrito que por sí solo supera el límite.
- Solo se aplica a pedidos de origen `AGENT`. Los de origen `STAFF` no tienen tope. El pedido guarda su origen. En este bloque `POST /orders` crea pedidos `STAFF` (lo usa una persona), y el agente del bloque 2 llamará al caso de uso con origen `AGENT`. Por eso la prueba de la puerta de salida llama al caso de uso con origen `AGENT` contra Postgres.
- «Entero o no» es un estado final: mientras llegan las respuestas puede haber líneas apartadas un momento, pero al rechazarse una se liberan las demás (`order.rejected`), y una que se active después para un pedido ya rechazado se libera (`order.release_requested`).

*Alternativa descartada:* un `UNIQUE` o un contador en `customers`. Obliga a mantener un contador consistente con los estados del pedido; el candado consultivo con conteo es más simple y exacto.

### D9. Código del carrito

- `POST /public/carts` (`@Public()`) recibe `{ lines: [{ variantId, units }], ref? }`. Valida el tamaño (`CART_MAX_LINES`, `CART_MAX_UNITS`) y que cada variante exista, esté activa y publicada (producto, categoría y variante activos). Ignora cualquier precio. El `ref` cumple `^[a-z0-9_-]{1,32}$`, el mismo formato que `apps/shop/src/lib/ref.ts`. Devuelve `{ code, expiresAt }`.
- **Código:** objeto de valor `CartCode`. Son 8 caracteres en base32 de Crockford sacados de 5 bytes de `crypto.randomBytes` (40 bits). La lectura normaliza mayúsculas y las letras ambiguas (`O` a `0`, `I` y `L` a `1`). `code` es la clave primaria: si choca, se reintenta hasta 3 veces.
- **Límite por IP:** `CartIssueThrottlerGuard` extiende `ThrottlerGuard` con un throttler llamado `cart-issue` (`CART_ISSUE_LIMIT` por `CART_ISSUE_WINDOW_SECONDS`) y `getTracker` devuelve `cart:<request.ip>`. La tienda reenvía la IP de la clienta en `X-Forwarded-For` desde su servidor (en el bloque 3), y `main.ts` fija `app.set('trust proxy', TRUST_PROXY)`, limitado a la dirección de la tienda (por defecto `loopback`). Sin eso, `request.ip` es la de la tienda y todas las clientas comparten un solo límite. El almacenamiento del throttler es en memoria, por instancia. Hay que comprobar al implementar que un segundo `ThrottlerModule.forRoot` en `orders` no pisa el de `identity`; si lo pisa, se registra una sola vez en un módulo compartido con los dos throttlers con nombre.
- `GET /carts/:code` (`ATENCION`, `GERENTE`) devuelve las líneas con nombre, talla, color, SKU, precio, subtotal, estado de disponibilidad y si alcanza para las unidades pedidas, recalculados en ese momento, o `{ status: 'NOT_FOUND' | 'EXPIRED' | 'CONSUMED' }`. Leer no consume.
- **Consumo:** `OrdersRepository.create` consume el código en la misma transacción que inserta el pedido, con `UPDATE carts SET consumed_at = ahora, order_id = $pedido WHERE code = $1 AND consumed_at IS NULL AND expires_at > ahora`. Si no actualiza ninguna fila, lanza `CartCodeUnavailableError` (409, con el motivo) y no se crea nada. Si el pedido falla por el límite, la transacción se deshace y el código sigue vigente. Si el pedido luego queda `REJECTED`, el código queda gastado.
- **Purga:** al emitir un carrito se borran hasta 100 vencidos (`DELETE ... WHERE ctid IN (SELECT ... LIMIT 100)`), sin temporizador propio.
- **`ref`:** se guarda en el carrito y se copia al pedido. Un pedido sin carrito puede recibirlo directo. Si llegan los dos, manda el del carrito.
- **Precio y disponibilidad:** `CatalogPricingPort` (`orders/application/ports`), con la implementación `SqlCatalogPricing` (`orders/infrastructure/persistence`): una consulta de solo lectura sobre `product_variants`, `products`, `categories` y `stock_levels` para un conjunto de variantes, sin N+1. El precio se copia a la línea del pedido al crearlo (`price_cents`).

### D10. Clientas

`RegisterCustomerUseCase` (`customers/application`) registra o encuentra por teléfono, con el objeto de valor `PhoneNumber` (E.164: `^\+[1-9][0-9]{7,14}$` después de quitar espacios y guiones) y un `CustomerName` opcional (1 a 80). Es idempotente con `INSERT ... ON CONFLICT (phone) DO UPDATE SET name = COALESCE(customers.name, EXCLUDED.name) RETURNING id`. No tiene ruta HTTP en este bloque. `orders` lo usa por `CustomerDirectoryPort` (`orders/application/ports`), implementado por `CustomersDirectoryAdapter` (`orders/infrastructure/customers`), que invoca el caso de uso de `customers`. El canal lo usará desde el bloque 2. El teléfono nunca viaja en un evento.

### D11. Rutas HTTP

| Ruta | Roles | Respuesta |
|---|---|---|
| `POST /public/carts` | pública, con límite por IP | 201 `{ code, expiresAt }` |
| `GET /carts/:code` | `ATENCION`, `GERENTE` | 200 con líneas o estado del código |
| `POST /orders` | `ATENCION`, `GERENTE` | 201, 202; 409 `PAIR_LIMIT_EXCEEDED`, `CART_CODE_CONSUMED`, `CART_CODE_EXPIRED`, `CART_CODE_NOT_FOUND`; 422 por campo |
| `GET /orders/:id` | `ATENCION`, `GERENTE`, `DESPACHO` | 200 |
| `POST /orders/:id/confirm-payment` | `ATENCION`, `GERENTE` | 200, 202; 409 |
| `POST /orders/:id/cancel` | `ATENCION`, `GERENTE` | 200; 409 |
| `POST /orders/:id/freeze` | `ATENCION`, `GERENTE` | 200; 409 |
| `POST /orders/:id/retry` | `ATENCION`, `GERENTE` | 200, 202; 409 |

`POST /orders` recibe `{ customer: { phone, name? }, cartCode? | lines?, deliveryMode: 'DELIVERY' | 'PICKUP', ref?, recipientName? }`, con exactamente uno de `cartCode` o `lines`. El pedido de respuesta lleva `id`, `number` (correlativo legible), estado, origen, modalidad, `ref`, clienta (id, teléfono y nombre: la ruta es solo para el personal), líneas con variante, SKU, unidades, precio, estado de su reserva y vencimiento (leídos por `OrderReservationsPort.statusOf`), total, intento, pago anotado y confirmado, motivo de rechazo y de atención, y fechas.

### D12. Datos y configuración

Migraciones nuevas (cada una con su `down`):

1. `1794900000001-AddStockReservations`: amplía `stock_commands` (CHECK de tipo, `reservation_id` con su CHECK, `type_code` nulo solo para `RESERVE`, `RELEASE` y `EXPIRE`, índice por `reservation_id`) y crea `stock_reservations`. Esta tabla tiene `id uuid` como clave primaria (el `reservationId` que genera `orders`), `variant_id` con FK a `product_variants`, `holder_ref varchar(64)`, `line_no smallint`, `units int CHECK (units >= 0)`, `status varchar(10)` con CHECK, `expires_at`, `frozen_until`, `extended bool`, `created_at`, `updated_at` y `resolved_at`. Lleva CHECK de coherencia (`ACTIVE` exige `expires_at`, `FROZEN` exige `frozen_until`), índices parciales para el barrido (`expires_at WHERE status = 'ACTIVE'`, `frozen_until WHERE status = 'FROZEN'`) e índice por `holder_ref`.
2. `1794900000002-CreateCustomers`: `customers` (`id`, `phone varchar(16) UNIQUE`, `name varchar(80)`, fechas).
3. `1794900000003-CreateOrders`: `orders` (`id`, `number bigint` por identidad y único, `customer_id` con FK, `source`, `status`, `delivery_mode`, `ref`, `recipient_name`, `attempt`, `payment_claimed_at`, `payment_claimed_by`, `paid_at`, `reject_reason`, `attention_reason`, `cart_code`, `created_by`, fechas, con CHECK de valores e índice `(customer_id, status)`), `order_lines` (`order_id`, `line_no`, `variant_id` con FK, `units > 0`, `price_cents > 0`, `sku`, `reservation_id` único, `reservation_status`; clave `(order_id, line_no)`) y `carts` (`code char(8)` como clave primaria, `lines jsonb`, `ref`, `expires_at`, `consumed_at`, `order_id`, `created_at`, con índice por `expires_at`).

El `down` de la migración 1 se niega a correr si existe algún comando de reserva (lanza un error con la cantidad). Los `SELL` tienen movimientos inmutables que apuntan a ellos y no se pueden borrar sin romper el kardex.

Variables nuevas en `env.schema.ts`:

| Variable | Por defecto | Límites |
|---|---|---|
| `RESERVATION_TTL_SECONDS` | 1800 | 1 a 86400 |
| `RESERVATION_EXTENSION_SECONDS` | 1800 | 1 a 7200 |
| `RESERVATION_FREEZE_CAP_SECONDS` | 86400 | 60 a 172800 |
| `RESERVATION_SWEEPER` | `on` | `on` u `off` |
| `RESERVATION_SWEEP_MS` | 15000 | 100 a 30000 |
| `ORDER_MAX_PAIRS_PER_CUSTOMER` | 2 | 1 a 20 |
| `ORDER_SETTLE_WAIT_MS` | 5000 | 0 a 15000 |
| `CART_MAX_LINES` | 10 | 1 a 50 |
| `CART_MAX_UNITS` | 10 | 1 a 50 |
| `CART_TTL_SECONDS` | 86400 | 60 a 604800 |
| `CART_ISSUE_LIMIT` | 20 | 1 a 1000 |
| `CART_ISSUE_WINDOW_SECONDS` | 600 | 1 a 86400 |
| `TRUST_PROXY` | `loopback` | valor de `trust proxy` de Express |

La aplicación no puede leer `ConfigService`. Las duraciones llegan por dos tokens de valores: `RESERVATION_SETTINGS` (`inventory/application/ports`: TTL, prórroga y tope) y `ORDER_SETTINGS` (`orders/application/ports`: máximo de pares, espera, y tamaño y vigencia del carrito). Cada módulo los arma desde `ConfigService` con `useFactory`.

### Recorrido de un pedido por la línea

```
 POST /orders --> PlaceOrder: registra clienta, bloquea por clienta, cuenta pares,
                  consume codigo, inserta pedido RESERVING + order.placed  (1 transaccion)
                     |
                     v  despachador
 inventory.order-events: RELEASE del intento anterior, luego RESERVE por linea
                     |
                     v  cola, carril de la variante
 ReservationPolicy: ACTIVE o REJECTED + reservation.activated o .rejected  (1 transaccion)
                     |
                     v  despachador
 orders.reservation-events --> ApplyReservationFact: linea ACTIVE; si estan todas,
                  RESERVED + order.reserved  (1 transaccion)
                     |
                     v
 PlaceOrder ve RESERVED en el sondeo --> 201
```

Confirmar el pago repite la vuelta: `ConfirmPayment` congela, pasa a `CONFIRMING` y publica `order.payment_confirmed`. El suscriptor de inventario encola `SELL`. La cola deja la reserva `SOLD`, baja la existencia y publica `stock.applied` y `reservation.sold`. El suscriptor de pedidos deja el pedido `PAID` y `ConfirmPayment` responde 200.

### Ubicación de cada pieza

**`inventory`**
- *domain:* `StockReservation` (entidad), `ReservationStatus`, `ReservationCommand` (entidad, comparte tabla), `ReservationCommandType`, `ReservationPolicy`, eventos `ReservationActivated`, `ReservationRejected`, `ReservationReleased`, `ReservationExpired`, `ReservationSold`, `ReservationSaleRejected` (objetos de valor), `ReservationId` y `HolderRef` (objetos de valor), `RejectReason` ampliado, puertos `StockReservationsRepository` y `ReservationCommandsRepository`.
- *application:* `EnqueueReservationCommandUseCase`, `SweepDueReservationsUseCase`, `ProcessNextStockCommandUseCase` (ahora con los dos deciders), `ReservationDecider` y el token `RESERVATION_SETTINGS` en `inventory.ports.ts`, comandos y resultados en `dtos/reservation.dtos.ts`.
- *infrastructure:* `TypeOrmStockProcessingAdapter` ampliado con `ReservationCommandHandler` (archivo propio, misma transacción), `TypeOrmReservationCommandsRepository`, `TypeOrmStockReservationsRepository`, filas y conversores en `inventory.rows.ts`, `ReservationSweeper` (`queue/`), `OrderEventsSubscriber` y `OrderEventReader` (`events/`).
- *testing:* fakes en memoria de los dos repositorios nuevos, `InMemoryStockProcessing` con reservas, y suites de contrato.

**`orders`**
- *domain:* `Order`, `OrderLine`, `OrderStatus`, `OrderSource`, `DeliveryMode`, `AttentionReason`, `CartCode`, `Cart`, `Ref`, `Units`, eventos del pedido (objetos de valor), errores (`PairLimitExceededError`, `CartCodeUnavailableError`, `OrderTransitionConflictError`), puertos `OrdersRepository` y `CartsRepository`.
- *application:* `PlaceOrderUseCase`, `ConfirmPaymentUseCase`, `CancelOrderUseCase`, `FreezeOrderUseCase`, `RetryOrderUseCase`, `ExtendOrderReservationsUseCase`, `ApplyReservationFactUseCase`, `GetOrderUseCase`, `IssueCartUseCase`, `ReadCartUseCase`; puertos `OrderReservationsPort`, `CustomerDirectoryPort`, `CatalogPricingPort`, `SettleWaiterPort`, `ClockPort` y el token `ORDER_SETTINGS`; DTOs de comando y resultado.
- *infrastructure:* `TypeOrmOrdersRepository` (bloqueo por clienta, conteo, consumo del código y outbox), `TypeOrmCartsRepository`, `SqlCatalogPricing`, `InventoryOrderReservationsAdapter` (`inventory/`), `CustomersDirectoryAdapter` (`customers/`), `PollingSettleWaiter`, `ReservationEventsSubscriber` y `ReservationEventReader` (`events/`), `OrdersController`, `CartsController`, `PublicCartsController`, `CartIssueThrottlerGuard`, DTOs Zod de petición y respuesta.

**`customers`**
- *domain:* `Customer`, `PhoneNumber`, `CustomerName`, puerto `CustomersRepository`.
- *application:* `RegisterCustomerUseCase`.
- *infrastructure:* `TypeOrmCustomersRepository`.

**`shared`**
- *infrastructure/events:* registro de suscriptores en el arranque de `EventDispatcher`.
- *infrastructure/config:* variables nuevas.
- `main.ts`: `trust proxy`.

### Puertos nuevos y su prueba de contrato

| Puerto | Capa | Implementación real | Fake | Contrato (fake y Postgres) |
|---|---|---|---|---|
| `StockReservationsRepository` | `inventory/domain` | `TypeOrmStockReservationsRepository` | `InMemoryStockReservations` | `stock-reservations-repository.contract.ts`: congelar todas o ninguna, congelar idempotente, prórroga única, no revivir una vencida, buscar vencidas |
| `ReservationCommandsRepository` | `inventory/domain` | `TypeOrmReservationCommandsRepository` | sobre `InMemoryStockStore` | `reservation-commands-repository.contract.ts`: claves, conflicto entre grupos, orden con comandos de movimiento |
| `StockCommandProcessingPort` (ampliado) | `inventory/application` | `TypeOrmStockProcessingAdapter` | `InMemoryStockProcessing` | `stock-command-processing.contract.ts` ampliado: cada fila de la tabla de D2, 50 reservas del último par, carril mezclado, venta contra vencimiento, cierre previo, reintentos agotados con evento |
| `OrdersRepository` | `orders/domain` | `TypeOrmOrdersRepository` | `InMemoryOrdersRepository` | `orders-repository.contract.ts`: límite por clienta, consumo del código en la misma transacción, número correlativo, eventos guardados con el cambio |
| `CartsRepository` | `orders/domain` | `TypeOrmCartsRepository` | `InMemoryCartsRepository` | `carts-repository.contract.ts`: emisión, lectura sin consumo, purga acotada |
| `CustomersRepository` | `customers/domain` | `TypeOrmCustomersRepository` | `InMemoryCustomersRepository` | `customers-repository.contract.ts`: idempotencia, también a la vez, nombre conservado |
| `OrderReservationsPort` | `orders/application` | `InventoryOrderReservationsAdapter` | `FakeOrderReservations` | `order-reservations.contract.ts` |
| `CustomerDirectoryPort` | `orders/application` | `CustomersDirectoryAdapter` | `FakeCustomerDirectory` | `customer-directory.contract.ts` |
| `CatalogPricingPort` | `orders/application` | `SqlCatalogPricing` | `FakeCatalogPricing` | `catalog-pricing.contract.ts`: solo publicadas, precio del servidor, disponibilidad con reservadas |
| `SettleWaiterPort` | `orders/application` | `PollingSettleWaiter` | `ImmediateSettleWaiter` | `settle-waiter.contract.ts` (con un reloj y un temporizador inyectados) |

## Risks / Trade-offs

- **[La espera tarda más de lo previsto]** Si al medir el p95 de crear un pedido supera 2 s → se agrega un aviso en proceso que despierte al despachador y a la cola al publicar, sin cambiar el contrato. La espera ya devuelve 202 al agotarse, así que nadie se queda colgado.
- **[Un suscriptor no registrado pierde eventos]** Hoy el registro solo ocurre en `dispatchOnce`. → D7: registro en el arranque, antes de `listen`, con una prueba que publica con el despachador apagado y cuenta entregas.
- **[Pedido atascado en tránsito]** Si una entrega queda en «necesita revisión», el pedido sigue `RESERVING` o `CONFIRMING`. → El estado de la cola ya muestra las entregas en revisión y el Gerente las reintenta (`POST /inventory/event-deliveries/:id/retry`). Un `RESERVING` se puede cancelar. Un comando de reserva que agota sus reintentos publica el rechazo (D2), así que la cola nunca deja al pedido sin respuesta. Un `CONFIRMING` atascado solo se destraba reintentando la entrega; se documenta en el runbook.
- **[Reserva vencida que no se libera]** Si un `EXPIRE` agota sus reintentos, su clave ya existe y el barrido no puede volver a encolarlo. → El barrido registra un error por cada reserva vencida cuyo `EXPIRE` ya quedó rechazado, y el estado de la cola suma `overdueReservations`. Es un fallo de base de datos, no de negocio, y lo atiende el Gerente.
- **[El tipo `SALE` lo edita el Gerente]** Puede renombrarlo o desactivarlo. → La venta de una reserva usa el código `SALE`, que no cambia nunca ni se borra (triggers), y no valida que esté activo: es un camino del sistema, como un comando ya aceptado. Renombrarlo solo cambia el nombre en el historial. Una prueba desactiva `SALE` y vende igual.
- **[IP real detrás de la tienda]** Sin `trust proxy`, todas las clientas comparten la IP de la tienda y el límite. → `TRUST_PROXY` limitado a la dirección de la tienda y `X-Forwarded-For` desde el servidor de la tienda (bloque 3). Confiar en cualquier origen dejaría falsificar la IP, por eso el valor por defecto es `loopback`. El límite vive en memoria por instancia; con varias instancias haría falta un almacenamiento compartido.
- **[Entregas de más]** Cada suscriptor recibe todos los eventos, incluidos `stock.applied` y los de su propio contexto. → Ignorar un tipo desconocido es una sola comparación. Si el volumen molesta, se agrega un filtro por tipo en el registro.
- **[Congelamiento fuera de la transacción del pedido]** El puerto congela en la transacción de inventario. Si la del pedido falla después, quedan reservas congeladas y el pedido `RESERVED`. → Congelar es idempotente y el tope de 24 h las vence igual. Reintentar la confirmación continúa sin efectos dobles.
- **[Una reserva bloquea el cambio de SKU]** `SqlVariantHasMovements` mira `stock_commands`. → Se acepta: una variante con pedidos no debería cambiar de SKU.
- **[Venta parcial]** Si en un pedido de varias líneas una venta se aplica y otra no, el pedido queda `EXPIRED` con `SALE_NOT_APPLIED` y líneas `SOLD`. → Reintentar o pagar tarde solo vuelve a apartar las líneas no vendidas, y la persona ve el caso.
- **[Carga del despachador]** 50 pedidos simultáneos generan cientos de entregas que un despachador de un solo hilo procesa en fila. → La puerta se comprueba por estados finales tras vaciar cola y entregas. Las respuestas que pasen de 5 s salen como 202, no como error.

## Migration Plan

1. Aplicar las tres migraciones. No cambian datos existentes. La prueba de migración comprueba que los comandos anteriores quedan iguales y que la migración se deshace sin comandos de reserva.
2. Desplegar la API. Los suscriptores se registran al arrancar, el barrido arranca y, mientras nadie cree pedidos, no hay ningún comando de reserva.
3. La tienda y el panel no cambian en este bloque.
4. **Vuelta atrás.** Primero dejar de crear pedidos y esperar a que no queden comandos de reserva pendientes (`GET /inventory/queue`). El código anterior no puede leer una fila `RESERVE` pendiente: la tomaría como candidata y fallaría en `parseCommandType`. Con la cola sin pendientes de reserva, el código anterior funciona sobre el esquema nuevo. El `down` de la migración 1 solo corre si no existe ningún comando de reserva. Si ya hubo ventas, el esquema se queda y se vuelve atrás solo el código.
