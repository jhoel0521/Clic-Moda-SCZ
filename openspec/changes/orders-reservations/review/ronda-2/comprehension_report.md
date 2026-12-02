# Revisión de comprensión: orders-reservations (ronda 2)

**Target:** `design.md` (líneas 1-673) y `tasks.md` (líneas 1-1643)

## Estado del revisor

| Revisor | Estado |
| --- | --- |
| `egm:egm-comprehension` | completed |

Los más de 250 escenarios de specs que cita `tasks.md` (CC, CR, OL, SR, SCQ y otros) viven en archivos fuera del alcance. El revisor no pudo verificarlos y los tomó como nombres opacos.

## What this proposes

Propone el Bloque 1 de una tienda con venta por WhatsApp. Reservar y vender pares pasa a ser un comando más de la cola de stock que ya existe, con una fila de espera por variante. Sobre eso se agregan tres cosas:
- Un contexto `orders`, con pedido, líneas, carrito con código y máquina de estados de siete estados.
- Un contexto `customers`, con la clienta identificada por teléfono.
- Un barrido que vence reservas y una conciliación periódica de pedidos.

El pedido no decide con el contenido de los eventos de reserva. Los trata como avisos, lee el estado real de sus reservas y aplica una tabla de reglas. La creación y la confirmación de pago esperan hasta unos 5 s para responder en la misma petición. Si no alcanzan, responden 202. Crear exige clave de idempotencia. El tope de 2 pares por teléfono vale solo para pedidos del agente.

## How the existing system works, per this document

Existe una cola `stock_commands` con tres tipos (RECEIVE, WITHDRAW, ADJUST). Procesa un comando a la vez por variante, por `seq`, con reintentos. Existe `stock_levels` con la columna `reserved`, que nadie escribe todavía. Hay un motor de eventos con una bandeja de salida: cada suscriptor recibe todos los eventos. Los suscriptores se registran solo en cada pasada del despachador. Una entrega que falla se reprograma y pasa detrás de eventos posteriores, y a los 5 intentos queda en «necesita revisión». El tipo de movimiento `SALE` ya existe. Hay un `ClockPort`, un throttler solo en `identity` y un filtro de errores HTTP. `changeStock` no sirve para vender el último par reservado. En las pruebas, `startApp` no admite opciones y `resetCatalog` y `truncateAll` vacían los suscriptores.

## Recorridos paso a paso

Se marca con **[ADIVINADO]** lo que el documento no dice.

### 1. POST /orders hasta RESERVED

1. El controlador exige rol Atención o Gerente y la cabecera `Idempotency-Key`. Zod valida solo la forma (400). El pedido nace con origen `STAFF` y `createdBy` igual al usuario.
2. `PlaceOrder` valida por campo (422). Busca la clave y compara la huella. Si llegó código, lee el carrito. Registra a la clienta en su propia transacción. Lee precios y publicación.
3. `OrdersRepository.create`, en una sola transacción, toma el candado de la clave, consume el código y inserta el pedido `RESERVING` con `attempt = 1`. Cada línea queda `REQUESTED` con su `reservationId`. También guarda `order.placed` en la bandeja de salida. El tope de pares no se revisa porque el origen es `STAFF`.
4. `PlaceOrder` sondea la fila cada 100 ms, hasta `ORDER_SETTLE_WAIT_MS` (5000 por defecto).
5. El despachador (hasta unos 500 ms) entrega `order.placed` a `inventory.order-events`. Ese suscriptor encola los `RELEASE` (ninguno en el primer intento) y luego un `RESERVE` por línea, en una transacción, en el carril de cada variante.
6. La cola (hasta unos 200 ms) procesa el `RESERVE`. `ReservationPolicy` decide. Si caben las unidades, crea la reserva `ACTIVE` con `expires_at = ahora + TTL`, suma a `reserved` y publica `reservation.activated`. Si no caben, o la línea ya está ocupada, la reserva queda `REJECTED` y publica `reservation.rejected`.
7. El despachador entrega el aviso a `orders.reservation-events`. `ReconcileOrder` lee las reservas del titular, que es el id del pedido. Dentro de `modify` aplica las reglas de línea y luego la tabla. Si todas las líneas no vendidas están `ACTIVE`, el pedido pasa a `RESERVED` y publica `order.reserved`. Si una está rechazada y no hay pago, pasa a `REJECTED` y libera las demás.
8. El sondeo ve un estado estable. Responde 201 (también con `REJECTED`). Si se acaba la espera con el pedido en `RESERVING`, responde 202 y quien llama consulta `GET /orders/:id`.

- **[ADIVINADO]** Que el despachador y la cola corren en el mismo proceso de la API. El documento lo da por hecho en la latencia, pero no lo dice como requisito.
- **[ADIVINADO]** Que el controlador espera dentro de la misma petición y luego suma `contact`. El documento lo implica en D7 y D11.

### 2. confirm-payment hasta PAID

1. Lee las reservas del titular con `listByHolder`.
2. Primer `modify`: concilia, anota el pago (`paymentClaimedAt` y `paymentClaimedBy`) y devuelve los ids de las reservas vigentes no vendidas a congelar.
3. `freezeAll` congela todas o ninguna, sin transacción del pedido abierta. Cada reserva pasa de `ACTIVE` a `FROZEN` con `frozen_until = ahora + 900 s`.
4. Segundo `modify`, sin releer: si el pedido sigue `RESERVED` y las vigentes son exactamente las congeladas, pasa a `CONFIRMING` y publica `order.payment_confirmed`. Esa carga lleva las líneas y `confirmedBy`.
5. El despachador entrega el evento. El suscriptor de inventario encola un `SELL` por línea.
6. La cola procesa el `SELL`. La reserva queda `SOLD`. `on_hand` y `reserved` bajan. Se escribe un movimiento `WITHDRAW` con tipo `SALE`. Se publican `stock.applied` y `reservation.sold`.
7. El suscriptor de pedidos concilia. Si todas las líneas están `SOLD`, el pedido pasa a `PAID`. Fija `paidAt`, limpia los motivos y publica `order.paid`.
8. La petición responde 200 `PAID`. Si no alcanza el plazo, responde 202.

- **[ADIVINADO]** Cuando hay varias variantes, cada `SELL` va a un carril distinto y el pedido espera a que todas lleguen. Es consecuencia de la regla «todas las líneas SOLD», pero no se narra.

### 3. Pago confirmado con la reserva ya vencida

**Caso A: el barrido aún no procesó el vencimiento.** La reserva sigue `ACTIVE` en la base, con `expires_at` pasado.
1. La conciliación del paso 2 no ve nada raro, porque mira el estado guardado y no la hora.
2. `freezeAll` devuelve `false` porque exige `expires_at > ahora`.
3. El paso 4 inicia el pago tardío. Sube `attempt`, da reservas nuevas a las líneas no vendidas y el pedido vuelve a `RESERVING`. Publica `order.placed` con `lines` y con `release`, que lleva las reservas viejas.
4. Inventario encola primero los `RELEASE` y luego los `RESERVE`. Si el barrido ya había encolado el `EXPIRE`, el `RELEASE` da `NOT_APPLICABLE`.
5. Si hay par libre, el pedido queda `RESERVED` con el pago anotado y `attentionReason = PAYMENT_TO_CONFIRM`. Se publican `order.reserved` y `order.attention_required`. La respuesta es 200 y una persona debe confirmar otra vez.
6. Si no hay par, la reserva nueva queda `REJECTED`. El pedido pasa a `EXPIRED` con `LATE_PAYMENT_NO_STOCK` y abre un caso.

**Caso B: el pedido ya estaba `EXPIRED`.** Se anota el pago y se inicia el pago tardío directamente, con los mismos finales.

- **[ADIVINADO]** Que en el caso A el pedido sigue `RESERVED` hasta ese paso 4. El documento dice que la conciliación de entrada se basa en el estado de la reserva, pero no dice explícitamente que ahí no detecta el vencimiento por hora.

### 4. Cancelar antes de que la reserva llegue a la cola

1. Cancelar lee las reservas. Las que aún no tienen fila no aparecen.
2. En un solo `modify`, concilia y aplica la fila de cancelar. El pedido pasa a `CANCELLED` y publica `order.cancelled`. El `release` de ese evento incluye las reservas vigentes que todavía no tienen fila.
3. Inventario encola un `RELEASE` por cada una. Normalmente ya está encolado el `RESERVE` y queda antes en el mismo carril. El `RESERVE` aparta el par y el `RELEASE` lo libera enseguida.
4. Si el `RELEASE` llega antes (porque `order.placed` falló y se reprogramó), crea una fila `RELEASED` con 0 unidades, sin titular. Queda `APPLIED`. Después el `RESERVE` encuentra la fila y da `NOT_APPLICABLE`, sin apartar.
5. Si había pago anotado, queda además `CANCELLED_WITH_PAYMENT` y `order.attention_required`.

- **[ADIVINADO]** Qué pasa si `order.placed` ni siquiera se entregó cuando se cancela. Lo cubre el mismo mecanismo de cierre previo, pero el documento lo explica solo para una entrega que falló una vez.

### 5. El aviso de una venta aplicada nunca llega al pedido

1. El `SELL` se aplicó: la reserva está `SOLD` y el kardex tiene el movimiento. La entrega de `reservation.sold` a `orders.reservation-events` queda en «necesita revisión».
2. El pedido sigue `CONFIRMING`. La petición original habrá respondido 202.
3. `OrdersReconciler`, con el barrido encendido, cada `RESERVATION_SWEEP_MS` (15 s por defecto), toma hasta 100 pedidos. Incluye los `RESERVING`, `RESERVED` y `CONFIRMING`. Incluye también los `EXPIRED`, `CANCELLED` y `REJECTED` con menos de 900 s en ese estado.
4. Lee las reservas por titular. La regla (a) marca la línea `SOLD`, sea o no la vigente. Con todas vendidas, el pedido pasa a `PAID`.
5. Si el pedido ya había salido a `EXPIRED`, `CANCELLED` o `REJECTED` dentro de esos 900 s, se queda en ese estado. Guarda `SALE_AFTER_CLOSE` y publica `order.attention_required`.
6. Pasados los 900 s ya no se mira, y el pedido no guarda `SALE_AFTER_CLOSE`. El documento lo acepta como riesgo. El Gerente puede reintentar la entrega por `POST /inventory/event-deliveries/:id/retry`.
7. Con `RESERVATION_SWEEPER=off` no hay conciliación periódica.

- **[ADIVINADO]** Que el 202 de la petición original es la respuesta en este caso. D7 lo dice solo para el plazo agotado en general.

**Total de pasos adivinados: 6** (2 en el recorrido 1, 1 en cada uno de los recorridos 2, 3, 4 y 5).

## Hallazgos

Resumen: 1 Blocker, 3 Major, 17 Nit.

### Blocker

**B1. `RESERVATION_TTL_SECONDS=1` es imposible con la validación de configuración que define el propio change.**
- **Dónde:**
  - design.md 481 y 489: `ORDER_RESERVING_TIMEOUT_SECONDS` tiene mínimo 5 y debe ser menor que el TTL. Si no, la API no arranca.
  - tasks.md 105 (tarea 1.1): lo implementa con `superRefine`.
  - design.md 142 y 343 usan TTL 1.
  - tasks.md 338 (4.6), 598 (6.6), 993 (12.7) y 1075 (14.2) arrancan con `RESERVATION_TTL_SECONDS: '1'`.
- **Por qué:** con TTL 1 la regla exige un plazo de `RESERVING` menor que 1, y el mínimo es 5. Ningún valor válido existe. Con el plazo por defecto (120) tampoco arranca. Ninguna de esas pruebas sube el TTL ni baja el plazo. Estas pruebas no pueden arrancar tal como están escritas, incluida la puerta de 60 s. O se cambia la regla de D12, o esas pruebas deben usar un TTL de 6 o más, o bajar el mínimo del plazo. D6 (343) dice además «una prueba que baja el TTL no lo dispara», lo cual presupone que bajar el TTL es posible.

### Major

**M1. La puerta de 60 s afirma algo que su propio TTL corto desmiente.**
- **Dónde:** design.md 142 («esa prueba mide solo el disponible, no el estado del pedido, así que el TTL de 1 s no compite con la latencia de la respuesta») frente a tasks.md 1075-1078 (tarea 14.2).
- **Por qué:** la tarea exige que `POST /orders` responda 201 `RESERVED` con el `expiresAt` de la línea. La respuesta tarda cerca de 1 s (design.md 374) y el TTL es de 1 s. La reserva puede vencer antes de la respuesta. Entonces el pedido queda `EXPIRED` por `TTL`, la respuesta no es 201 `RESERVED`, y la prueba falla o es inestable. Es lo contrario de lo que dice D4. Lo mismo vale para 12.7 (tasks.md 993, sondeo hasta ver el estado) con TTL 1.

**M2. «Un pedido solo vence desde `CONFIRMING`» contradice la tabla.**
- **Dónde:** design.md 246 (fila `EXPIRED`, regla 1).
- **Por qué:** la misma tabla manda pedidos a `EXPIRED` desde `RESERVING` (reglas 3, 4 y 6, flecha c) y desde `RESERVED` (regla 2, flecha g). La frase intenta justificar por qué «todas `SOLD`» es inalcanzable desde `EXPIRED`, pero así redactada es falsa. Debería decir algo como «solo desde `CONFIRMING` puede quedar vendida alguna línea».

**M3. `startAttempt` da ids nuevos de reserva a cada línea, pero no se dice de dónde salen.**
- **Dónde:** design.md 209, 226 y 228; tasks.md 697 (`restartWith(reservationId)`) y 729 (`startAttempt(snapshots, now)`).
- **Por qué:** `Order.place` recibe los ids de quien llama (tasks.md 699), pero `startAttempt` y `confirmPayment` son métodos puros sin parámetro de ids. Falta decir quién los genera (¿`randomUUID` dentro del dominio, o un parámetro nuevo?). Sin eso, las pruebas de dominio de OL «Release of a new attempt» y similares no son deterministas.

### Nit

- **N1. Datos de `release` sin origen.** design.md 263 y 325; tasks.md 708 y 710. `release` viaja como `{ reservationId, variantId, units }`, pero `ReservationSnapshot` (design.md 117) no trae `variantId` ni `units`. Hay que inferir que salen de la línea por `lineNo`.
- **N2. Plazo agotado de `expire_attempts`.** design.md 72, 114, 131 y 140. Se dice que `expire_attempts` vuelve a 0 «al congelarse». En la carrera que describe D2, el `EXPIRE` viejo da `NOT_DUE` después de congelar y escribe `expire_attempts = 1` sobre el vencimiento nuevo. D4 140 dice que `NOT_DUE` con la reserva vencida solo pasa si el reloj va atrás, y no menciona este otro caso.
- **N3. Términos usados antes de explicarse.** design.md 35, 113, 209 y 226 (pago tardío); 298 y 311 («abrir un caso», definido en 345); 35 (conciliar, definido en 211); 614 («la puerta de 60 s»); 91 (`stock.applied`, nunca presentado); 392 (`FieldValidationError`, no definido en el design). Un lector nuevo tiene que adelantarse varias secciones para entenderlos.
- **N4. Estructura de D4 rota.** design.md 130-138. El párrafo «Estado del vencimiento en la fila» queda metido entre «SweepDueReservationsUseCase:» y su lista numerada. El punto 3 repite lo de ese párrafo.
- **N5. Riesgo de costo con tiempo equivocado.** design.md 622 («10 pasadas de 15 s») frente a design.md 343. D6 dice que una pasada de 100 corre la siguiente sin esperar, así que 1000 pedidos no tardan 150 s.
- **N6. `LINE_ALREADY_HELD` dice que no ocurre y luego se describe cómo ocurre.** design.md 354 frente a 238 y 319. 354 lo declara inalcanzable por las rutas. 238 y 319 describen un `RELEASE` agotado y una `SOLD` previa que sí lo producen.
- **N7. La fila de pago tardío omite una limpieza.** design.md 300 frente a 228 y 350. La fila dice que limpia `expireReason`. `startAttempt` y la lista de 350 dicen que también limpia `attentionReason`.
- **N8. La clienta puede quedar registrada tras un 422 de variante.** design.md 392 frente a 421. D10 enumera los casos aceptados (tope y código consumido entre lectura y `create`) pero no el 422 por variante del paso 5, que ocurre después de registrar a la clienta.
- **N9. «Menos de 60 s» frente a «60 s o menos».** design.md 142 y 614 frente a tasks.md 1078.
- **N10. La revisión se llama «ronda 1» y luego «quinta vuelta».** design.md 5 frente a 673.
- **N11. Cuenta de casos que no coincide con la lista.** tasks.md 800 (tarea 10.1) y 1024 (tarea 13.4) dicen «los ocho casos de OL Field errors» y la lista de 10.1 nombra seis.
- **N12. Referencia colgante en 10.8.** tasks.md 848 dice «(ver informe)» y no hay informe en el documento. Además, `lastId`, `readErrors` e `ignored` no aparecen en la firma de design.md 343 (`{ reconciled, failed }`).
- **N13. Nombre distinto del parámetro de `findForReconciliation`.** tasks.md 700 (`expiredSince`) frente a design.md 516 y tasks.md 897 (`closedSince`).
- **N14. Oración duplicada en 5.10.** tasks.md 501: «El fake igual; El fake cambia on_hand y reserved…» repite lo ya dicho en 5.7.
- **N15. Tarea citada equivocada.** tasks.md 936 (tarea 11.9) dice que los suscriptores «todavía no existen (tarea 12.2)». El suscriptor de inventario es la 12.1.
- **N16. Nombres que el design no define.** tasks.md 1132 (`N17`); `FakeSleep` (tareas 1.3 y siguientes; el design solo dice «una SLEEP de prueba»); `OrderResult.settled`, `replayed` y `totalCents` (tasks.md 797); `STOCK_QUEUE_POLL_MS` y `EVENT_DISPATCH_POLL_MS` (tasks.md 1139; design.md 374 da solo «500 ms» y «200 ms»).
- **N17. Tareas de documentación que el design no menciona.** tasks.md 15.2 (`docs/database.dbml`), 15.4 (README), 15.5 (`.env.example`). El design solo prevé la tabla del roadmap.
