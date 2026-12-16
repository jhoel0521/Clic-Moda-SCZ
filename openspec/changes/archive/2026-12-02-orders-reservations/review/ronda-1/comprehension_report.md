# Informe de comprensión (ronda 1): orders-reservations

**Objetivos:** `design.md` (líneas 1-368) y `tasks.md` (líneas 1-106)

## Estado del revisor

| Revisor | Estado |
| --- | --- |
| `egm-comprehension` | completed |

Resumen: 0 Blocker, 12 Major, 7 Nit. Pasos que el revisor tuvo que adivinar: 9 (A: 3, B: 2, C: 2, D: 2).

---

## What this proposes

Propone que una clienta, identificada por su teléfono, pueda tener un pedido. El pedido aparta el stock de cada línea durante un tiempo limitado, y esa reserva termina en venta, liberación o vencimiento. Para esto se crean dos contextos nuevos, `orders` y `customers`. También se amplía `inventory`: las reservas pasan por la misma cola de stock que ya existe, con cuatro comandos nuevos (`RESERVE`, `RELEASE`, `EXPIRE`, `SELL`). Los tres contextos se hablan por puertos y eventos.

Además se pide que quien crea el pedido o confirma el pago reciba el resultado en la misma petición HTTP. Eso se logra esperando hasta 5 s con sondeo y respondiendo 202 si no alcanza. Se agrega un carrito con código de 8 caracteres, un límite de pares por clienta y un límite por IP para emitir carritos. Las tareas dividen todo en 14 grupos y terminan con una "puerta de salida" de pruebas e2e.

## How the existing system works, per this document

Hoy `stock_commands` es una cola por variante, con reclamo, reintentos e idempotencia. Solo admite `RECEIVE`, `WITHDRAW` y `ADJUST`. El adaptador decide con `StockPolicy` bajo un candado por variante. `stock_levels` ya tiene la columna `reserved`, pero nada la escribe.

Los eventos salen por un outbox (buzón de eventos). El `EventDispatcher` crea las entregas solo cuando corre `dispatchOnce`, y cada suscriptor recibe todos los eventos. Con `EVENT_DISPATCHER=off`, como en las pruebas, no se crean entregas.

La tienda llama a la API solo desde su servidor, y `main.ts` no configura `trust proxy`. El throttler (limitador de peticiones) existe solo en `identity`. Los roles son `GERENTE`, `DESPACHO` y `ATENCION`. `SALE` es un tipo de movimiento editable por el Gerente, pero su código y su clase no cambian.

---

## Recorrido paso a paso (según los documentos)

### A. `POST /orders` hasta `RESERVED`

1. El controlador exige rol `ATENCION` o `GERENTE`, valida el cuerpo y crea el pedido como origen `STAFF`.
2. `PlaceOrder` registra o encuentra a la clienta por teléfono, usando `CustomerDirectoryPort` y `RegisterCustomerUseCase`.
3. Obtiene los precios del servidor con `CatalogPricingPort`. Si viene `cartCode`, toma las líneas del carrito.
4. `OrdersRepository.create` abre una transacción. Toma el candado por clienta y cuenta los pares solo si el origen es `AGENT`. Consume el código del carrito y inserta el pedido en `RESERVING` con `attempt = 1` y un `reservationId` por línea. Publica `order.placed` en la misma transacción.
5. `PlaceOrder` espera con `SettleWaiterPort`, sondeando cada 100 ms hasta 5 s.
6. El despachador entrega `order.placed` a `inventory.order-events`. Ese suscriptor valida el payload y encola un `RELEASE` por cada reserva del intento anterior, que en el primer intento no hay. Luego encola un `RESERVE` por línea, con clave `RESERVE:<reserva>`.
7. La cola procesa cada `RESERVE` en el carril de su variante. Si las unidades caben en el disponible, la reserva queda `ACTIVE` con `expires_at = ahora + TTL`, sube `reserved` y se publica `reservation.activated`. Si no caben, la reserva queda `REJECTED` y se publica `reservation.rejected`.
8. `orders.reservation-events` convierte cada hecho en `ApplyReservationFact`. Este bloquea el pedido y marca la línea `ACTIVE`. Cuando llega la última activación y no hay pago anotado, el pedido pasa a `RESERVED` y publica `order.reserved`.
9. El sondeo ve `RESERVED` y la petición responde 201.
10. Si una línea es rechazada y no hay pago anotado, el pedido pasa a `REJECTED`. Se liberan las demás reservas del intento y la respuesta sigue siendo 201, con el estado en el cuerpo.

Pasos que el revisor tuvo que suponer (el documento no los dice):
- Que los eventos se entregan en el orden en que se publicaron.
- Que el "estado estable" que corta la espera incluye `REJECTED`. Lo dicen las líneas 215 y 225, pero no la definición de "estable" de la línea 136.
- Cómo reacciona un pedido que ya está en `RESERVED` cuando le llega una activación tardía "vigente". La tabla no tiene esa fila.

### B. `confirm-payment` hasta `PAID`

Caso normal, con el pedido en `RESERVED`.

1. `ConfirmPayment` bloquea la fila del pedido con `modify` (`FOR UPDATE`).
2. Congela todas las reservas por `OrderReservationsPort.freezeAll`. Es todo o nada. Cada reserva debe estar `ACTIVE` con `expires_at > ahora`, o ya `FROZEN`. Queda `FROZEN` con `frozen_until = ahora + tope`.
3. El pedido pasa a `CONFIRMING`. Se anotan `paymentClaimedAt` y `paymentClaimedBy`, y se publica `order.payment_confirmed` con las líneas y quién confirmó.
4. El suscriptor de inventario encola un `SELL` por línea, con clave `SELL:<reserva>`.
5. La cola procesa cada `SELL`. La reserva pasa a `SOLD`, bajan `on_hand` y `reserved`, y se escribe un movimiento `WITHDRAW` con tipo `SALE`. Se publican `stock.applied` y `reservation.sold`.
6. El suscriptor de pedidos marca cada línea `SOLD`. Con la última, el pedido pasa a `PAID`, se fija `paidAt` y se publica `order.paid`.
7. `ConfirmPayment` ve que el pedido salió de tránsito y responde 200.

Pasos que el revisor tuvo que suponer:
- Que la espera de `ConfirmPayment` sigue hasta `PAID` y no se corta al entrar en `CONFIRMING`. La línea 213 dice "salga de `RESERVING` o `CONFIRMING`", que se puede leer de las dos formas.
- Que `confirmedBy` (el id de la persona) es también el `operator` del `SELL`, como dice la línea 48.

### C. Pago confirmado sobre una reserva ya vencida

Hay dos situaciones, y ambas terminan en el mismo camino.

- **Ya la barrió el reloj.** El pedido está en `EXPIRED`. La fila 173 lo pasa a `RESERVING` como pago tardío.
- **Todavía no la barrió.** El pedido sigue en `RESERVED`, pero `expires_at <= ahora`, así que `freezeAll` devuelve `false`. La fila 172 lo pasa a `RESERVING`, también como pago tardío.

En el pago tardío:
1. Se anota el pago y `attempt` sube en 1. Se crean reservas nuevas solo para las líneas no vendidas. Se publica `order.placed`, con `release` apuntando a las reservas del intento anterior.
2. El suscriptor encola primero los `RELEASE` y luego los `RESERVE`. Así el par propio no bloquea al nuevo `RESERVE`. Liberar una reserva ya vencida da `NOT_APPLICABLE` y no daña nada.
3. Si el stock alcanza, al activarse la última reserva con el pago anotado el pedido pasa a `CONFIRMING`. Se congela, se publica `order.payment_confirmed`, se vende y el pedido queda `PAID`.
4. Si el par se vendió a otra clienta, llega `reservation.rejected` con el pago anotado. El pedido queda `EXPIRED` con motivo `LATE_PAYMENT_NO_STOCK`. Se publican `order.expired` y `order.attention_required`.

Pasos que el revisor tuvo que suponer:
- Que la petición responde 200 con el pedido `EXPIRED` en el cuerpo, igual que `REJECTED` en la creación. El documento solo lo dice de `REJECTED` (línea 215).
- Que el caso "no barrida" cae en la fila 172. Es una deducción a partir de la línea 82.

### D. Cancelar antes de que la reserva llegue a la cola

1. `Cancelar` sobre un pedido en `RESERVING` lo pasa a `CANCELLED`. Publica `order.cancelled` con `release`, que son las reservas del intento.
2. El suscriptor encola un `RELEASE` por cada reserva.
3. Si el `RESERVE` de esa línea aún no se procesó (la línea 70 dice que `order.placed` "aún no se entregaba"), el `RELEASE` llega primero. No hay fila, así que crea una reserva `RELEASED` con 0 unidades y el comando queda `REJECTED` `NOT_APPLICABLE`, sin evento. Cuando llega el `RESERVE`, encuentra la fila, no aparta nada y tampoco publica evento. El par nunca se retiene.
4. Si el `RESERVE` ya estaba encolado antes, no hay cierre previo. Primero se activa la reserva y después el `RELEASE` la libera. Entre un paso y otro llega `reservation.activated` a un pedido ya `CANCELLED`. Lo que ocurre entonces está en el hallazgo 2.

Pasos que el revisor tuvo que suponer:
- Cómo puede un `RELEASE` adelantarse a un `RESERVE` si el despachador procesa las entregas de a una y en orden (hallazgo 3).
- Qué hace el pedido `CANCELLED` con una activación tardía (hallazgo 2).

---

## Hallazgos

**1. Major. Tabla de pedido sin filas para hechos de reserva en estados finales o de otro intento.** design.md 164-181, con 159, 360.
- Los hechos `activated` y `rejected` "vigentes" solo se definen desde `RESERVING`. No hay fila para `sold` o `rejected` en pedido `EXPIRED`, `CANCELLED` o `REJECTED`.
- No hay fila para `reservation.sold` en un pedido `EXPIRED` por venta parcial, aunque el riesgo de la línea 360 lo describe. Tras `SALE_NOT_APPLIED`, las otras líneas pueden seguir vendiéndose, y llegaría un `sold` a un pedido ya `EXPIRED`.
- Tampoco hay fila para `reservation.expired` en `CANCELLED`, `PAID`, `EXPIRED` o `REJECTED`.

**2. Major. "Vigente" se define sin tener en cuenta el estado del pedido.** design.md 159, 167, 225; tasks.md 50.
- La línea 159 dice que "vigente" es la reserva actual de una línea. Una línea de un pedido `CANCELLED` o `REJECTED` conserva su `reservationId`.
- La línea 225 dice que una activación para un pedido ya rechazado "se libera" (`order.release_requested`). Pero la fila 167 solo lo prevé para "no vigente".
- La tarea 7.4 exige un caso para "el pedido cancelado que recibe una activación". El diseño no dice qué hace.
- Hay que decir si "vigente" también exige que el pedido esté en un estado que acepte la reserva.

**3. Major. El cierre previo no explica cómo puede ocurrir.** design.md 70, 24, 12; tasks.md 80.
- Dice que un `RELEASE` llega antes que su `RESERVE` cuando el pedido se cancela mientras "su `order.placed` aún no se entregaba".
- Pero el despachador entrega una por pasada, y `order.placed` se publicó antes que `order.cancelled`. Lo normal es que `RESERVE` se encole antes.
- El documento nunca dice si las entregas conservan el orden de publicación, ni cuándo se rompe (por ejemplo, tras reintentar una entrega en revisión).
- Sin eso no se entiende cuándo se activa este camino, y la tarea 11.3 lo prueba sin explicar cómo se provoca.
- La frase final de la línea 70 ("el `RELEASE` posterior tendría la misma clave que el primero") también es muy difícil de seguir. No dice quién emitiría ese segundo `RELEASE`.

**4. Major. Contradicción en cuándo se publica un evento de rechazo.** design.md 59 y 69.
- La línea 69 dice que el rechazo de `RESERVE` "sí publica un evento".
- La fila 59 dice que un `RESERVE` rechazado por `NOT_APPLICABLE` no publica ninguno.
- Probablemente la línea 69 se refiere solo a `INSUFFICIENT_STOCK`, pero tal como está se contradice.

**5. Major. `ReservationDecider` y `ReservationPolicy` no cuadran con la tarea 4.4.** design.md 49, 52, 315; tasks.md 28.
- El diseño dice que el puerto recibe `deciders = { stock: StockDecider, reservation: ReservationDecider }`, y `ReservationDecider` vive en `application`.
- La tarea 4.4 dice que el caso de uso "pasa `StockPolicy` y `ReservationPolicy`", que son clases de dominio.
- Ninguna tarea crea `ReservationDecider`. La línea 8 ya mezclaba `StockDecider` y `StockPolicy`, y nunca se explica la diferencia.

**6. Major. "Los cuatro estables del roadmap" no se nombran.** design.md 136, 215.
- Hay siete estados. El texto solo dice que `RESERVING` y `CONFIRMING` son de tránsito y que `REJECTED` es el que no se pudo apartar.
- Un lector que no tiene el roadmap tiene que adivinar cuáles son los otros cuatro (probablemente `RESERVED`, `PAID`, `CANCELLED` y `EXPIRED`).
- Eso importa porque la espera de D7 depende de "estable". `REJECTED` se devuelve en un 201, es decir, se trata como estable.

**7. Major. `Reintentar` borra el pago anotado, también en pedidos que ya pagaron.** design.md 185, con 169, 178, 173.
- Un pedido llega a `EXPIRED` con pago anotado en `LATE_PAYMENT_NO_STOCK` y en `SALE_NOT_APPLIED`.
- La fila 185 dice que `Reintentar` deja el pedido en `RESERVING` "sin pago anotado". Se perdería el registro de un pago que la clienta sí hizo.
- Falta aclarar si eso es intencional. La fila 173 sí conserva el pago.

**8. Major. Las líneas del pedido no tienen estado para una reserva congelada.** design.md 159, 72, 85.
- Las líneas guardan `REQUESTED`, `ACTIVE`, `SOLD`, `RELEASED`, `EXPIRED` o `REJECTED`. La reserva guardada puede estar además en `FROZEN`.
- No se dice qué estado tiene la línea tras congelar. Probablemente sigue `ACTIVE`, pero habría que escribirlo.
- `statusOf` (línea 85) sí devuelve el estado de la reserva, así que la respuesta HTTP y la línea podrían mostrar cosas distintas.

**9. Major. La regla general de "hecho no vigente" choca con una fila.** design.md 159 y 167.
- La línea 159 dice que un hecho no vigente "no cambia nada".
- La fila 167 dice que una activación no vigente publica `order.release_requested`.
- Hay que decir que el pedido sin cambio de estado sí puede publicar eventos.

**10. Major. La prueba e2e de la línea completa no dice cómo evitar la espera.** tasks.md 80; design.md 213.
- La tarea 11.3 corre con "el despachador y la cola apagados" y avanza a mano con `dispatchOnce` y `processNext`.
- Pero `PlaceOrder` y `ConfirmPayment` esperan hasta 5 s. Con todo apagado, cada petición esperaría 5 s y respondería 202.
- No se dice que la prueba configure `ORDER_SETTLE_WAIT_MS=0` ni cómo se adelanta mientras la petición espera.

**11. Major. Referencias a bloques, roadmap y "agente" sin explicación.** design.md 28, 38, 209, 223, 224; tasks.md 88.
- Aparecen "el canal del bloque 2", "el tablero del bloque 4", "la tienda en el bloque 3" y "el agente del bloque 2".
- No se dice qué es cada bloque ni qué es "el agente". Hay que inferir que es un asistente conversacional automático, por el origen `AGENT`.
- "Puerta de salida" (línea 224 y tareas 13.x) se usa sin definir.

**12. Major. `EnqueueReservationCommandUseCase` se exporta, pero nada fuera de `inventory` lo necesita.** design.md 315, 85; tasks.md 35, 37.
- La tarea 5.3 exporta el caso de uso desde el módulo `inventory`. El diseño solo lo nombra en la lista de piezas y nunca dice quién lo llama ni para qué.
- La línea 85 solo exporta `StockReservationsRepository`.
- El suscriptor de pedidos está dentro de `inventory`, así que no necesita exportarlo.

**13. Nit. Términos propios usados sin definir o antes de definir.**
- "Carril" (líneas 49, 205, 299) nunca se define. Se entiende que es el orden de procesamiento de una variante.
- "Par" y "par retenido" (línea 24). Nunca se dice que las unidades equivalen a pares, aunque `ORDER_MAX_PAIRS_PER_CUSTOMER` cuenta unidades (líneas 223 y 278).
- "Kardex" (línea 47).
- "`ref`" aparece en la línea 38 y recién se detalla en 231 y 237. Solo se describe su formato, no para qué sirve.
- "Cierre previo" se usa en la tabla (línea 61) y se explica en la línea 70.
- "`overdueReservations`" (tasks.md 36) solo se define en un riesgo (design.md 354). D4 no lo menciona.
- "`ClockPort`" (tasks.md 54) solo aparece en la lista de la línea 321. Nunca se dice qué hace.
- "`EventSubscriberRegistry`" (línea 217) es un nombre nuevo, distinto de `registerSubscribers` y `event_subscribers` (línea 12).
- "titular" (línea 48) y `holder_ref` (línea 72) nombran lo mismo.
- "El riesgo de reservas vencidas sin liberar" (línea 71) apunta a un riesgo que en la línea 354 se llama "Reserva vencida que no se libera".

**14. Nit. Diagrama del pedido y tabla no coinciden del todo.** design.md 138-157, 166, 189, 97-115, 128.
- El diagrama no muestra `RESERVING -> RESERVED` con `PAYMENT_NOT_HELD` (fila 166). Esa transición solo está en la tabla.
- Ni el diagrama ni la tabla muestran qué pasa si falla el congelamiento cuando el pago estaba anotado. La línea 166 lo trata, pero la fila de `Confirmar pago | RESERVED` no menciona que ya haya pago anotado.
- El diagrama de la reserva (líneas 97-115) no dibuja el cierre previo (`RELEASE` sin fila -> `RELEASED`), que sí está en la tabla de la línea 128.

**15. Nit. La línea 8 dice "cuatro piezas" y enumera cinco.** design.md 8. Las piezas son `ProcessedCommand.command`, `failed()`, `ProcessNextStockCommandUseCase`, `existing()` y `findById()`.

**16. Nit. `CONFIRMING` se glosa como "cobrando".** design.md 136. En realidad el pago ya se confirmó. El estado espera la venta en inventario.

**17. Nit. `TRUST_PROXY` y la dirección de la tienda.** design.md 233, 356.
- Se dice que `TRUST_PROXY` se limita "a la dirección de la tienda" y que el valor por defecto es `loopback`.
- Eso solo sirve si la tienda corre en la misma máquina. No dice cuál es el valor real en producción.
- La línea 233 también deja abierto con un "hay que comprobar" si el segundo `ThrottlerModule.forRoot` pisa al de `identity`, aunque la tarea 10.4 ya cubre el caso.

**18. Nit. El conteo del límite de pares ignora algunos estados.** design.md 223.
- Cuenta `RESERVING`, `RESERVED` y `CONFIRMING`, pero no `PAID` ni `EXPIRED`.
- Un pedido que vuelve de `EXPIRED` a `RESERVING` por pago tardío o reintento puede dejar a la clienta por encima del tope sin que nada lo revise.
- Si esto es intencional, falta decirlo.

**19. Nit. El runbook de vuelta atrás pide algo que la cola no distingue.** design.md 50, 368.
- Dice esperar a que no queden "comandos de reserva pendientes" mirando `GET /inventory/queue`.
- `queueStats` cuenta todos los pendientes, sin separar reserva de movimiento. Habría que esperar a que no quede ninguno.

---

## Tareas que nombran algo que el diseño no define

- `ClockPort` (tarea 8.1).
- `overdueReservations` (tarea 5.2): solo existe en el riesgo de la línea 354.
- `ReservationPolicy` pasado como decisor (tarea 4.4): el diseño dice `ReservationDecider`.
- `EnqueueReservationCommandUseCase` exportado (tarea 5.3): el diseño no explica el uso.
- Eventos del pedido como objetos de valor (design.md 320): ninguna tarea del grupo 7 los crea ni los prueba con una verificación equivalente a la de 3.4.
