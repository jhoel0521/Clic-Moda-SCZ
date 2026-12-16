# Goldfish Review Report

**Target:** `J:\www\Clic Moda SCZ\openspec\changes\orders-reservations\design.md` (líneas 1-673, archivo completo)

Ronda 2 de revisión (etapa 5, Zoom Out). Pregunta principal: ¿es este el diseño más pequeño que pasa la puerta de salida del Bloque 1 de `ROADMAP.md`?

## Reviewer Status

| Reviewer | Status | Archivos leídos |
| --- | --- | --- |
| `egm-zoom-out` | completed | `design.md` (completo), `proposal.md`, `ROADMAP.md`, `config.yaml`, `ARCHITECTURE.md` (completos), el estándar `zoom-out-standard.md`. De `tasks.md` leyó solo las líneas 1-220 de 1644 (más encabezados y las tareas 13.1 y 14.x por búsqueda). Verificó código en `typeorm-stock-processing.adapter.ts`, `stock-command-processor.ts`, `event-dispatcher.ts`, `delivery-policy.ts`, `login-throttler.guard.ts`, `throttler.guard.js` y por búsqueda en `event-deliveries.controller.ts`, `env.schema.ts`, `identity.module.ts`. |
| `egm-inventive-catalyst` | completed | `design.md` (completo), `proposal.md`, `ROADMAP.md`, `config.yaml`, `ARCHITECTURE.md` (completos). De `tasks.md` leyó solo las líneas 1-228 de 1644. Verificó código en `typeorm-stock-processing.adapter.ts` (l.25-155, 186-252), `command-values.ts` (l.28-29), `delivery-policy.ts`, y por búsqueda `ProcessNextStockCommandUseCase`, `processNext(`, `ThrottlerModule`. No miró `node_modules` ni `test/support`. |

Ninguno de los dos revisores leyó `tasks.md` completo. Todo hallazgo que dependa de ese archivo (tareas 1.2, 2.1, 10.x, 13.x) es de **confianza menor**; se marca cuando aplica.

## Resumen

- **Veredicto:** el diseño pasa la puerta, pero no es el más pequeño. Hay un grupo grande de piezas que la puerta no mide (sobre todo el congelamiento interno `FROZEN`) y tres lugares de operación sin regla que los cierre.
- **Conteo tras unir duplicados:** 0 Blocker, 11 Major, 8 Nit.
- **Venta aplicada dos veces:** ninguno de los dos revisores pudo construir una secuencia. Las reglas que lo cierran están en la sección B.

---

# A. Piezas que la puerta no necesita (respuesta a la instrucción 3)

## Prioritized Findings (Blockers -> Major -> Nits)

### Congelamiento interno `FROZEN` completo - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`, `egm-inventive-catalyst` (coinciden)
* **Affected Scope:** l.72, 109-122, 131, 140, 183-184, 194, 302-315, 493, 502, 520-521, 591, 655, 664
* **Discrepancy Description:** El diseño añade el estado `FROZEN`, `frozen_until`, `freezeAll` (repositorio, puerto, adaptador, contrato, fake, caso de uso), `RESERVATION_CONFIRM_HOLD_SECONDS`, el paso `FREEZE` y el «Confirmar pago» en 4 pasos partido en dos `modify`, la marca de vencimiento dentro de la clave de `EXPIRE`, el resultado `NOT_DUE`, el reinicio de `expire_attempts` al congelar y el acoplamiento `closedWatchSeconds = RESERVATION_CONFIRM_HOLD_SECONDS`. La puerta no mide nada de esto: «confirmar dos veces» ya lo garantizan la clave `SELL:<reserva>` (l.72), `SOLD` como estado final (l.175) y el bloqueo de fila de `modify` (l.323); «pago tardío» ya lo cubre la flecha desde `EXPIRED`.
  La razón escrita (l.109, 113, 655) no se sostiene:
  1. Protege una ventana de cerca de 1 s (l.374) sobre un TTL de 1800 s, y `SELL` ya vende una reserva `ACTIVE` vencida si llega antes que el `EXPIRE` (l.91, 98).
  2. La venta parcial se maneja igual (`SALE_NOT_APPLIED` l.257, riesgo l.620, `sale_failed` l.101): el congelamiento solo baja su frecuencia.
  3. Puede acortar la reserva de quien ya pagó: l.111 fija `frozen_until = ahora + 900` aunque a `expires_at` le queden 29 min.
  4. `NOT_DUE` (l.140) solo se justifica por «reloj del procesador hacia atrás», pero barrido y procesador usan el mismo `CLOCK`; la única causa real es la carrera con el congelamiento (l.72).
  5. `ROADMAP.md:110, 465` sitúa el congelamiento en el Bloque 4 y para «una persona»; esta versión interna se paga dos veces.
* **Rationale & Recommendation:** Segmentar: quitar `FROZEN` y entregarlo en `admin-orders-crm`. «Confirmar pago» queda en un solo `modify` (`RESERVED` a `CONFIRMING` más `order.payment_confirmed`). Qué se rompe: la retención tras un `SELL` o `RELEASE` agotado pasa de hasta 900 s a hasta el TTL restante (hasta 30 min); ese costo debe aceptarse por escrito (ver B.2). `closedWatchSeconds` necesita valor propio (por ejemplo 900 fijo en `ORDER_SETTINGS`). La carrera «`EXPIRE` ya encolado le gana al `SELL`» termina en `EXPIRED` con `SALE_NOT_APPLIED`, ruta que ya existe. Hay que fijar con una prueba que `SELL` vende una `ACTIVE` ya vencida. Si el equipo decide mantenerlo, debe cambiar la razón por una que se sostenga.

### `Idempotency-Key` obligatoria en `POST /orders` - Severity: Major
* **Reviewer Lens:** `egm-zoom-out` (el catalizador solo lo dio por bien razonado, l.386; lo toma como discrepancia el zoom-out)
* **Affected Scope:** l.378, 386-394, 431, 510; tareas 10.3 y 13.5 (confianza menor: `tasks.md` no leído completo)
* **Discrepancy Description:** `request_hash`, `NS_ORDER_IDEMPOTENCY`, `OrderIdempotencyConflictError` y los códigos 200/201/202 distintos son el bloque más caro fuera de la puerta. Con carrito, el código consumido ya impide el doble y `ReadCart` devuelve el `orderId` (l.380). Con origen `AGENT`, el tope frena el doble de un pedido de 2 pares. Con `STAFF`, el doble es visible y cancelable. `ARCHITECTURE.md` §12 fija el patrón de la cola con clave opcional; el diseño la vuelve obligatoria sin base en el roadmap.
* **Rationale & Recommendation:** Dejar una `idempotency_key` única y opcional con el `ON CONFLICT` de l.394, sin hash ni candado. Se rompe: un doble de una sola línea del agente, o una repetición del personal, crea un segundo pedido. Si se conserva, el catalizador añade que el camino «no devolvió fila, releer, deshacer para no gastar el código» (l.394) es inalcanzable con el candado tomado antes (ver Nit sobre código muerto).

### `ListOpenOrdersByCustomerUseCase` y `findOpenByCustomer` - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** l.377-378, 395, 512, 562; tarea 10.7 (confianza menor)
* **Discrepancy Description:** La razón («se hace ahora para no reabrir puerto, fake, adaptador y contrato») no se sostiene: el tope cuenta pares con SQL dentro de `create` (l.395), sin usar este método. Es trabajo para un consumidor del Bloque 2.
* **Rationale & Recommendation:** Quitarlo ahora. Agregar un método de puerto después es un cambio chico. No se rompe nada de la puerta.

### Contacto y rama de Despacho: `GetOrderContactUseCase`, `FindCustomerUseCase`, `CustomerDirectoryPort.find` - Severity: Major
* **Reviewer Lens:** `egm-zoom-out` (Major), `egm-inventive-catalyst` (Nit); se toma Major
* **Affected Scope:** l.376, 432, 436, 449, 522, 640, 668
* **Discrepancy Description:** El rol de Despacho es propuesta de permisos del tablero (`ROADMAP.md:152`, Bloque 4) y l.640 manda «qué ve Despacho además de `PAID`» a `admin-orders-crm`. Este change fija una parte de eso sin pantalla. La puerta no ve contacto ni Despacho.
* **Rationale & Recommendation:** Diferirlo. `GET /orders/:id` queda para `ATENCION` y `GERENTE`, y `customers` queda solo con `Register`. Conservar la prueba de que los resultados no llevan datos personales. Pasivo: hay que reabrir puerto y fake en el Bloque 4.

### Evento `reservation.released` como aviso del pedido - Severity: Major
* **Reviewer Lens:** `egm-zoom-out` (Major), `egm-inventive-catalyst` (Nit); se toma Major
* **Affected Scope:** l.85, 100, 235, 251, 255, 257, 259, 263, 337, 555
* **Discrepancy Description:** l.337 dice que es «el aviso con el que el pedido concilia una línea liberada», pero l.259 afirma que `RESERVING`, `RESERVED` y `CONFIRMING` con línea `RELEASED` «no ocurren por las rutas». Todo `RELEASE` nace de un `release` del propio pedido (l.263), que ya salió del estado, o de un pago tardío, donde la regla (b) ignora la fila vieja (l.235). Las ramas `RELEASED` de las reglas 4 de `RESERVING` (l.251), 2 de `RESERVED` (l.255) y 2 de `CONFIRMING` (l.257) no tienen efecto.
* **Rationale & Recommendation:** No publicarlo y eliminar la clase `ReservationReleased`, su lector y sus pruebas de dominio. Se conserva `reservation.expired`. Pasivo: el tablero del Bloque 4 pierde una señal que hoy nadie consume.

### Generaciones de `EXPIRE` (D4): `expire_attempts`, `expire_retry_at`, `deferExpiry`, sufijo `:n` - Severity: Major
* **Reviewer Lens:** `egm-zoom-out` (Major), `egm-inventive-catalyst` (Nit); se toma Major
* **Affected Scope:** l.89, 128-140, 501-503, 591, 599, 613
* **Discrepancy Description:** La razón (l.131: «así `findDue` no lee claves ni busca el último comando») es comodidad. El índice por `reservation_id` ya se usa para el `EXPIRE` pendiente (l.133); generación y espera salen de contar los `EXPIRE` previos y su `resolved_at`. El catalizador añade que la rampa (3 generaciones inmediatas y desde la cuarta 10 min) repite 5 intentos de unos 7,5 s contra la misma causa y agrega ramas de contrato (casos 599 s / 600 s).
* **Rationale & Recommendation:** Conservar el reintento ilimitado (l.613) pero con una espera uniforme (por ejemplo `expire_retry_at = ahora + 60 s`) o derivar todo de los `EXPIRE` previos. Se pierden dos columnas, un método de puerto y dos `UPDATE`. Pasivo: la primera recuperación tarda hasta 60 s más.

### Conciliación periódica de pedidos cerrados: `closedWatchSeconds`, `IDX_orders_reconcile` - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** l.343, 467, 493, 621
* **Discrepancy Description:** Cubre un `reservation.sold` perdido para dejar `SALE_AFTER_CLOSE`, pero l.621 admite que la ventana de 900 s deja huecos: es una red sobre otra red. Ya existe `POST /inventory/event-deliveries/:id/retry` (`services/api/src/.../event-deliveries.controller.ts:10`) y conciliar lee el estado real, así que reintentar converge.
* **Rationale & Recommendation:** Quitar el recorrido de cerrados; conservar el de abiertos y el plazo de `RESERVING`. Una venta posterior al cierre con aviso perdido se detecta cuando el Gerente reintenta. Nota: el hallazgo B.1 pide en cambio usar este recorrido para otra cosa; hay que decidir ambas cosas juntas.

### Rama de `SELL` sin fila (`holder_ref` y `line_no` obligatorios en `SELL`, `reservation.sale_rejected` con `status: null`) - Severity: Major
* **Reviewer Lens:** `egm-inventive-catalyst`
* **Affected Scope:** l.62, 93, 95, 101, 103, 191, 211, 235, 593
* **Discrepancy Description:** La razón (l.62: «todo comando que puede publicar lleva titular y línea») no se sostiene. l.101 admite que en `CONFIRMING` la fila siempre existe, así que no es alcanzable por las rutas. El pedido decide por lectura de filas y no por el contenido del evento (l.211); la regla (b) dice «sin fila, la línea no cambia» (l.235). Un `CONFIRMING` sin filas no cumple ninguna regla de la conciliación.
* **Rationale & Recommendation:** `SELL` sobre una reserva inexistente responde `NOT_APPLICABLE` sin publicar; `holder_ref` y `line_no` quedan obligatorios solo en `RESERVE` y se simplifica el CHECK `CK_stock_commands_holder` (tarea 2.1, confianza menor). Pasivo: una venta sobre una fila borrada a mano solo deja el comando `REJECTED`.

### Otros Nit sobre piezas innecesarias - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out` y `egm-inventive-catalyst` (según el caso)
* **Affected Scope:** varias, detalle abajo
* **Discrepancy Description / Recommendation:**
  * `order.reserved` y `order.paid` (l.337, 339, 352, 362-373, 641): nadie los consume en este change; el agente recibe el estado en la misma petición o consulta `GET /orders/:id`. Se pueden agregar en el Bloque 4 con dos líneas de dominio. (zoom-out)
  * `maxWaitMs` en `PlaceOrder` y `ConfirmPayment` (l.362, 641): parámetro para el Bloque 2; `ORDER_SETTLE_WAIT_MS` ya acota. Agregarlo después no rompe a nadie. (ambos)
  * `CartCodeUnavailableError`, reintento de 3 veces, `CollidingCartsRepository`, fila 500 de D11 (l.406, 429, 451, 564): YAGNI por palabras del propio documento («con 40 bits no ocurre en la práctica»). (zoom-out)
  * `parseTrustProxy` propio y aviso único por proceso (l.408, 487, 616; tarea 1.2, confianza menor): Express ya acepta número, booleano, cadena o lista, y `proxy-addr` 2.0.8 está en `node_modules` (según zoom-out). El aviso consulta una propiedad interna de Express (`trust proxy fn`) que el catalizador no pudo verificar. Se conserva `configureHttp` compartido. (ambos)
  * `Order.reconcileWithoutRead` y `readError` (l.217, 224): rama extra sobre un caso que el siguiente pase ya repite. Si se quita, un fallo persistente de lectura retrasa el vencimiento de `RESERVING`. (zoom-out)
  * Token `SLEEP` nuevo (l.366): `stock-command-processor.ts:11` y `event-dispatcher.ts:18` ya tienen cada uno un `sleep` local que el diseño no unifica; quedan tres formas de esperar. (zoom-out)
  * Código muerto en `OrdersRepository.create` (l.394): con `NS_ORDER_IDEMPOTENCY` tomado antes de buscar la clave, ninguna otra transacción llega al `INSERT ... ON CONFLICT DO NOTHING` con la misma clave; la rama «sin fila, releer, deshacer para no gastar el código» es inalcanzable. Elegir un solo mecanismo: (A) candado con el índice único como red sin rama propia, o (B) insertar primero con `ON CONFLICT` y consumir el código después (permite FK en `carts.order_id` y elimina el candado, pero obliga a que el conteo del tope excluya el pedido recién insertado). (catalizador)
  * Altitud: hay detalle de implementación en secciones de arquitectura (firmas de `Order` l.221-229, algoritmo de `PollingSettleWaiter` l.364, fórmula del p95 l.375, configuración de la e2e del barrido l.142); pertenece a `tasks.md`. (zoom-out)

---

# B. Los tres lugares con más riesgo (respuesta a la instrucción 4)

### B.1 Pedido pagado atascado en `CONFIRMING` hasta unos 900 s y luego `EXPIRED` sin venta - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`, `egm-inventive-catalyst` (coinciden)
* **Affected Scope:** l.88, 111, 113, 133, 257, 261, 297, 302, 307, 312-313, 321, 343
* **Secuencia:**
  1. Una persona confirma el pago en `RESERVED`. Paso 3 congela con `frozen_until = ahora + 900` (l.111) y paso 4 pasa a `CONFIRMING` y publica `order.payment_confirmed` (l.302, 312-313).
  2. El suscriptor `inventory.order-events` falla 5 veces en unos 7,5 s (esperas 0,5, 1, 2, 4 s; `services/api/src/shared/application/events/delivery-policy.ts:4-5`) y la entrega queda en `needs_review`. Basta una caída corta de la base.
  3. No se encola ningún `SELL`. `CONFIRMING` tiene solo dos reglas y ninguna se cumple porque ninguna reserva cambió (l.257, 261: «las reservas siguen vivas con la venta en camino»). La conciliación solo relee; nadie vuelve a publicar (l.343).
  4. La persona no puede cancelar (conflicto, l.307) ni volver a confirmar (l.297).
  5. A los 900 s el barrido encola `EXPIRE` (l.88, 133). El pedido pasa a `EXPIRED` con `SALE_NOT_APPLIED` y se abre el caso (l.257). La clienta pagó y no hubo venta.
* **Regla que lo cierra:** ninguna dentro del diseño. Solo el reintento manual del Gerente y solo antes de los 900 s. Sin `FROZEN` (hallazgo A.1) la espera sube al TTL restante, hasta 30 min.
* **Rationale & Recommendation:** Que la conciliación de un `CONFIRMING` sin ninguna reserva vendida ni fallida vuelva a publicar `order.payment_confirmed` (o encole el `SELL`), de forma idempotente por `SELL:<reserva>` (l.72). Además, la razón de l.321 («tiempo de sobra para que el carril procese un `SELL` ya encolado») supone que el `SELL` ya se encoló, lo cual depende de esta misma entrega.

### B.2 Par retenido bajo un pedido cerrado: nadie reenvía el `release` a inventario - Severity: Major
* **Reviewer Lens:** `egm-zoom-out` (variantes A, `order.cancelled` y `order.placed` tardío), `egm-inventive-catalyst` (variantes A y B)
* **Affected Scope:** l.81, 100, 101, 144, 238, 245, 246-247, 253, 261, 263, 305, 343, 475, 609, 613
* **Secuencia 1 (cancelación con entrega fallida):**
  1. `PlaceOrder` con 2 líneas: las dos `RESERVE` quedan `ACTIVE` (l.81) y el pedido pasa a `RESERVED` (l.252).
  2. Una persona cancela. `CANCELLED` publica `order.cancelled` con `release` (l.263, 305).
  3. La entrega a `inventory.order-events` agota 5 intentos (unos 7,5 s) y queda `needs_review`.
  4. Nadie encola el `RELEASE`. Las reservas siguen `ACTIVE` hasta `expires_at` (30 min por defecto).
  5. La conciliación vigila el `CANCELLED` durante 900 s (l.343) pero la tabla solo tiene la regla de vender (l.245): no reemite `release`.
  6. `overdueReservations` no lo muestra: cuenta vencidas hace 60 s o más (l.144).
* **Secuencia 2 (`order.placed` tardío, sin `RELEASE` previo):**
  1. La entrega de `order.placed` cae en `needs_review`; pasados 120 s el pedido queda `EXPIRED` con `RESERVING_TIMEOUT` (l.253), con `release` en `order.expired` (l.263).
  2. Esa entrega también cae en revisión.
  3. El Gerente reintenta primero `order.placed` (l.609 lo invita a reintentar «las entregas»). El `RESERVE` no encuentra fila y crea una reserva `ACTIVE` bajo un pedido cerrado (l.81; la fila de cierre previo, l.100, no existe).
  4. La tabla de `EXPIRED` solo tiene las reglas 1 y 2 (l.246-247): ninguna libera. El `release` solo se publica en la transición (l.261), que ya pasó.
  5. El par queda retenido hasta `expires_at` (1800 s por defecto; hasta 86400 s por D12, l.475) y no es visible en `overdueReservations`.
* **Secuencia 3 (`SELL` y `RELEASE` agotados, más probable según el catalizador):**
  1. Un bloqueo o saturación de unos 7,5 s en la variante agota los intentos del `SELL` (`services/api/src/inventory/domain/value-objects/command-values.ts:28-29`). l.101 marca `sale_failed = true` y la reserva queda `FROZEN`.
  2. `SELL:<reserva>` es única en toda la tabla (l.16, 72), así que ese `SELL` nunca se reintenta.
  3. La conciliación de `CONFIRMING` deja el pedido `EXPIRED` con `SALE_NOT_APPLIED` (l.257).
  4. El `RELEASE:<reserva>` comparte carril y causa; si también agota, no publica (l.101) y su clave ya existe (l.263).
  5. La persona confirma otra vez (pago tardío, l.300); el `RESERVE` nuevo choca con la reserva `FROZEN` vieja y se rechaza con `LINE_ALREADY_HELD` (l.238). El pedido vuelve a `EXPIRED` con `STOCK_PROCESSING_FAILED`.
  6. La clienta pagada espera hasta `frozen_until` (hasta 900 s) más el barrido.
* **Regla que lo cierra:** ninguna, salvo el vencimiento por TTL y el barrido (l.88, 113). l.609 cubre solo avisos de inventario hacia pedidos y l.613 solo el `RELEASE` agotado. El cierre previo (l.100) evita la secuencia 2 solo si el `RELEASE` llega antes que el `RESERVE`.
* **Rationale & Recommendation:** La red de seguridad cubre un sentido (inventario hacia pedidos) y deja el otro sin red. Que la conciliación de pedidos cerrados (`CANCELLED`, `EXPIRED`, `REJECTED`) detecte reservas `ACTIVE` o `FROZEN` bajo un pedido cerrado y reemita `release`. Esto contradice parcialmente la recomendación de quitar el recorrido de cerrados (A, «Conciliación periódica de pedidos cerrados»); conviene decidir las dos juntas.

### B.3 Cola de todas las variantes detenida porque `failed()` lanza error - Severity: Major
* **Reviewer Lens:** `egm-zoom-out` (dependiente de código verificado; el catalizador no lo planteó)
* **Affected Scope:** l.15, 101, 636
* **Secuencia:**
  1. Un `RESERVE` o `SELL` agota sus 5 intentos. `failed()` ahora corre en una transacción y escribe más (fila `REJECTED`, `sale_failed`, evento; l.101).
  2. Una de esas escrituras falla de forma persistente (por ejemplo un CHECK de `stock_reservations` o un error al publicar el evento).
  3. La transacción se deshace y el comando sigue `PENDING` con `attempts >= 5`; `failed()` no mueve `available_at` en la rama agotada (`services/api/src/inventory/infrastructure/persistence/typeorm-stock-processing.adapter.ts:229-234`).
  4. `tryProcess` propaga el error y `processNext` aborta el `for` (`:54-58`). `StockCommandProcessor.tick` registra, duerme 1 s y vuelve a elegir el mismo comando, el más antiguo por `seq` (`stock-command-processor.ts:47-54`; `CANDIDATES` en `:31-36`).
  5. Quedan detenidas las demás variantes, incluidos ingresos y salidas normales.
* **Regla que lo cierra:** ninguna. l.636 describe este mecanismo solo para `toCommand`; l.101 no dice qué pasa si falla `failed()`.
* **Rationale & Recommendation:** Tratamiento explícito: si `failed()` lanza, marcar `REJECTED` sin efectos secundarios y registrar el error, o saltar el candidato.

### B.4 Venta aplicada dos veces
No se pudo construir una secuencia. Reglas que lo cierran (ambos revisores coinciden):
* Misma línea con dos reservas vivas: `UQ_stock_reservations_line` y la consulta del manejador antes de insertar (l.83, 99, 461-463; el índice incluye `SOLD`).
* Mismo `SELL` repetido: clave `SELL:<reserva>` (l.16, 72) y `SOLD` como estado final (l.175); `NOT_APPLICABLE` sin publicar (l.92-93).
* Reentrega de `order.payment_confirmed`: un `SELL` sobre `RELEASED`, `EXPIRED` o `REJECTED` da `NOT_APPLICABLE` (l.93, 98, 319).
* Intento nuevo con línea ya vendida: la regla (a) deja la línea `SOLD` (l.234, 319).
* Dos confirmaciones o carrera con cancelar: bloqueo de fila de `OrdersRepository.modify` (l.323) y fila `PAYMENT_ON_CLOSED_ORDER` (l.298).
* `WITHDRAW` manual no se lleva un par reservado: condición `on_hand + $2 >= reserved` (`typeorm-stock-processing.adapter.ts:196-197`).
* Lo que sí puede ocurrir es una venta aplicada sobre un pedido ya cerrado sin marca `SALE_AFTER_CLOSE`; l.621 lo acepta con razón que se sostiene mientras el carril avance en segundos.

---

# C. Otras observaciones

* **Throttlers con nombre (zoom-out):** `node_modules/@nestjs/throttler/dist/throttler.guard.js:76` recorre todos los throttlers registrados. D9 (l.407) dice «cada guard evalúa solo el suyo» sin explicar el mecanismo; la tarea 13.1 lo resuelve con un `handleRequest` que devuelve `true`, así que no es hallazgo. Conviene subir esa explicación a D9. Confianza menor (depende de `tasks.md`).
* **Pool de conexiones (zoom-out):** l.27 y l.618 son consistentes con `countAttempt` (`typeorm-stock-processing.adapter.ts:89, 98-104`). Sin contradicción.
* **Contradicción con el roadmap (catalizador):** fuera de las ya listadas en «Diferencias con el roadmap» (l.645-658), no se encontró ninguna.
* **Razones del diseño que sí se sostienen (catalizador y zoom-out):** `CONFIRMING` y `REJECTED` (l.203, 651), `GET /carts/:code` (l.409), `POST /orders` para el personal (l.453), `order.attention_required` (l.352), un contrato por puerto (l.587), `SELL` en la cola de comandos con `UQ_stock_reservations_line` (l.99), `SettleWaiterPort` (l.362; lo exige `ROADMAP.md:114`) y el reloj en `shared`.
* **Dependencia a decidir en conjunto:** quitar `FROZEN` (A.1) alarga la retención de B.1 y B.2 hasta 30 min; quitar el recorrido de cerrados (A) contradice la corrección de B.2. Conviene que el autor decida estos tres puntos en bloque.

## Archivos leídos (consolidado)

Leídos completos por ambos revisores: `design.md`, `proposal.md`, `ROADMAP.md`, `config.yaml`, `ARCHITECTURE.md`. Leído solo parcialmente por ambos: `tasks.md` (zoom-out: l.1-220 más búsquedas; catalizador: l.1-228 de 1644). No leído por ninguno: el resto de `tasks.md`.
