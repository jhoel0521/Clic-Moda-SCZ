# Goldfish Review Report

**Target:** `J:\www\Clic Moda SCZ\openspec\changes\orders-reservations\design.md` (`líneas 1-368`, archivo completo)

Las líneas citadas (L) son de `design.md`, salvo que se indique otro archivo.

## Reviewer Status

| Reviewer | Status | Archivos que leyó |
| --- | --- | --- |
| `egm-design` | completed | `design.md`, `proposal.md`, los 6 specs, `ROADMAP.md`, `config.yaml`, `ARCHITECTURE.md`, `feature-spec-standard.md`. Código: `event-dispatcher.ts`, `typeorm-event-deliveries.ts`, `database.config.ts`, `typeorm-stock-processing.adapter.ts`, `stock-command-processor.ts`. Búsquedas parciales: `command-values.ts`, `PostgresDriver.js`, `pg-pool/index.js`, migración `...004-CreateStockTables.ts`. No verificó `request_hash char(64)`, `CK_stock_commands_type` ni `SqlVariantHasMovements`. |
| `egm-structural` | completed | `design.md`, `proposal.md`, los 6 specs, `ROADMAP.md`, `config.yaml`, `ARCHITECTURE.md`, `feature-spec-standard.md`. Código: `typeorm-stock-processing.adapter.ts`, `typeorm-event-deliveries.ts`, migración `...003-CreateStockCommands.ts`, `database.module.ts`, `event-dispatcher.ts` (solo grep). |
| `egm-style` | completed | `design.md`, `proposal.md`, los 6 specs, `ROADMAP.md`, `config.yaml`, `ARCHITECTURE.md`. Código: `typeorm-stock-processing.adapter.ts`, `typeorm-event-deliveries.ts`, `event-dispatcher.ts`, `event-outbox.ts`. Búsquedas puntuales: `inventory.rows.ts`, `typeorm-stock-commands.repository.ts`, `identity.module.ts`. |

Los tres leyeron el objetivo y todos los archivos de contexto. Ninguno informó de archivos ilegibles. No hay hallazgos de confianza baja por falta de lectura.

Los tres reportaron que las dos máquinas de estado cuadran casi del todo con sus diagramas. Cada flecha de D6 tiene su fila y no hay filas que se contradigan directamente. Los problemas están en los hechos que llegan a un estado que la tabla no lista. El estándar de la plantilla (metas, no metas, alternativas descartadas, riesgos) se cumple en la forma. Ningún revisor encontró una secuencia que dé un disponible negativo.

## Prioritized Findings (Blockers -> Major -> Nits)

### 1. Una venta aplicada queda fuera del pedido y un reintento vende el mismo par dos veces - Severity: Blocker
* **Reviewer Lens:** `egm-design` (B1), `egm-structural` (B1), `egm-style` (H1). Coinciden los tres.
* **Affected Scope:** `L176-178`, `L159`, `L182`, `L185`, `L172-173`, `L360`
* **Discrepancy Description**: `reservation.sold` solo tiene fila para un pedido en `CONFIRMING` (L176-177). `reservation.sale_rejected` lleva el pedido a `EXPIRED` (L178). Las dos pueden llegar en cualquier orden entre variantes distintas. El claim ordena por `available_at, seq` (`typeorm-event-deliveries.ts:37`) y una entrega reintentada pasa atrás. El claim de la cola solo ordena dentro de una misma variante (`typeorm-stock-processing.adapter.ts:39-43`).
  1. El pedido tiene las líneas A y B. Está en `CONFIRMING` y se encolan `SELL:A` y `SELL:B`, cada uno en su carril.
  2. `SELL:B` se rechaza o agota reintentos. Se publica `sale_rejected(B)`. `SELL:A` se aplica: A queda `SOLD`, baja `on_hand` y se publica `sold(A)`.
  3. `sale_rejected(B)` llega primero. El pedido pasa a `EXPIRED` y `order.expired` pide liberar las líneas "no vendidas". A todavía figura como no vendida.
  4. `RELEASE:A` da `NOT_APPLICABLE` porque A ya está vendida. `sold(A)` llega con el pedido en `EXPIRED`. No hay fila, y L159 lo deja sin efecto.
  5. Alguien pulsa Reintentar (L185) o llega un pago tardío (L172-173). El pedido aparta de nuevo "las líneas no vendidas", y A cuenta como no vendida.
  6. Se confirma el pago y se ejecuta un segundo `SELL` de A.
  Estado final: el mismo par se descuenta dos veces por un solo pago. Si no hay otro par, el `RESERVE` nuevo se rechaza con un falso `LATE_PAYMENT_NO_STOCK`. Si en cambio se cancela desde `EXPIRED` (L182), queda un pedido `CANCELLED` con un par vendido y descontado, sin camino de devolución. Eso rompe el criterio "0 pares vendidos dos veces" del ROADMAP.
  Variante: el mismo descarte ocurre si el pedido ya volvió a `RESERVING` cuando llega el `sold` viejo. Allí A deja de ser la reserva vigente y L159 lo ignora.
* **Rationale & Recommendation**: `reservation.sold` debe marcar la línea `SOLD` en cualquier estado del pedido, sin cambiar el estado. Hay que definir "línea no vendida" por el estado de la línea y no por el del pedido. Reintentar, Cancelar y pago tardío deben excluir las líneas `SOLD`, consultando `statusOf` (L85). La alternativa más fuerte es que `CONFIRMING` solo salga cuando todos los `SELL` del intento hayan respondido. Añadir una regla de orden monótono de las líneas, para que un `activated` repetido no devuelva una línea de `SOLD` a `ACTIVE` (L164).

### 2. Con una venta parcial, el pedido no puede llegar a `PAID` - Severity: Major
* **Reviewer Lens:** `egm-structural` (B2, lo marcó Blocker), `egm-design` (M1)
* **Affected Scope:** `L83`, `L85`, `L142-144`, `L165-166`, `L171-173`, `L177`, `L360`
* **Discrepancy Description**: tras una venta parcial, la línea vendida conserva su `reservationId` en estado `SOLD`. L83 dice que `freezeAll` devuelve `false` y no cambia nada si alguna reserva del conjunto no está `ACTIVE` o `FROZEN`. El diseño no dice que `freezeAll`, `extendAll` ni "todas activas" (L165-166) o "la última vendida" (L177) excluyan o cuenten las líneas `SOLD`. Si se lee literal, el pedido nunca sale de `RESERVING`. Si se pasan todos los ids, `freezeAll` siempre falla.
  Bucle: Confirmar pago (L173) lleva a `RESERVING`. Al activarse la última línea, L166 intenta congelar, falla y deja `RESERVED` con `PAYMENT_NOT_HELD`. Confirmar de nuevo (L172) vuelve a `RESERVING`, y nunca llega a `PAID`.
* **Rationale & Recommendation**: definir los tres conjuntos (activas, a congelar y a vender) sobre las líneas no vendidas. Añadir un caso de contrato para este camino. Va junto con el hallazgo 1.

### 3. La cola no tiene dónde guardar `holder_ref` ni `line_no` - Severity: Major
* **Reviewer Lens:** `egm-structural` (B3, lo marcó Blocker), `egm-design` (N4), `egm-style` (H2)
* **Affected Scope:** `L47-48`, `L61`, `L70-73`, `L193`, `L263`
* **Discrepancy Description**: `RESERVE` y el cierre previo de `RELEASE` crean filas de `stock_reservations` con `holder_ref` y `line_no`. D12 solo agrega `reservation_id` a `stock_commands` (L263). `holderRef` entra solo en `request_hash` (L48), que no se puede leer de vuelta. El evento `release` lleva `{reservationId, variantId, units}` (L193), sin esos datos. No se dice si las columnas aceptan nulos. Si son `NOT NULL`, el cierre previo no se puede escribir. Si son nulas, `freezeAll` (por `holder_ref`, L83) y la trazabilidad quedan incoherentes.
* **Rationale & Recommendation**: añadir columnas o un `payload` jsonb a `stock_commands` y declarar la nulabilidad de `stock_reservations`. Decidir si el evento `release` lleva titular y línea.

### 4. La tabla D6 no cubre varios cruces hecho x estado, y L159, L167 y L225 se contradicen - Severity: Major
* **Reviewer Lens:** `egm-structural` (M1), `egm-design` (M2), `egm-style` (H8)
* **Affected Scope:** `L159`, `L164-181`, `L167`, `L169`, `L225`
* **Discrepancy Description**: faltan filas para estos cruces alcanzables:
  * `activated` vigente con el pedido en `CANCELLED`, `EXPIRED`, `REJECTED` o `CONFIRMING`. Es el caso de cancelar con un `RESERVE` aún en cola. L159 solo ignora lo "no vigente", L167 solo cubre las no vigentes, y L225 y el spec prometen liberarla.
  * `rejected` vigente fuera de `RESERVING`. Una implementación literal puede emitir de nuevo `order.expired` o `order.attention_required`.
  * `expired` con el pedido en `PAID`, `CANCELLED`, `EXPIRED` o `REJECTED`.
  * `released` en `RESERVING` y `RESERVED`.
  * `sale_rejected` fuera de `CONFIRMING`, y `sold` fuera de `CONFIRMING` (hallazgo 1).
  En la práctica ningún par se pierde, porque el `release` del evento terminal ya está en cola. Pero esa garantía vive fuera de la tabla.
* **Rationale & Recommendation**: publicar la matriz completa de hechos x estados, con una acción por celda, incluido "sin cambio" y quién publica `release_requested`.

### 5. Dos conexiones por operación con un pool de 10 sin tiempo de espera - Severity: Major
* **Reviewer Lens:** `egm-design` (M4, verificado en código), `egm-structural` (M2), `egm-style` (H4, como conjetura)
* **Affected Scope:** `L85`, `L166`, `L191`, `L213`, `L292`, `L358`
* **Discrepancy Description**: `ConfirmPayment` bloquea la fila del pedido en una transacción (una conexión) y llama a `freezeAll`, que abre otra transacción de inventario (segunda conexión). `ApplyReservationFact` hace lo mismo en L166. `database.config.ts:19-31` no fija `poolSize` ni `extra`. `pg-pool` usa `max = 10` y, sin `connectionTimeoutMillis`, la petición espera sin límite (`pg-pool/index.js:89, 206`, según `egm-design`). Con 10 confirmaciones simultáneas, cada una retiene una conexión y pide la segunda. Todas esperan para siempre, y el despachador, el procesador de cola y el resto del API quedan colgados sin error. El sondeo cada 100 ms de L213 compite por las mismas conexiones.
* **Rationale & Recommendation**: congelar antes de abrir la transacción del pedido, porque es idempotente (L191, L358) y Cancelar libera igual una reserva `FROZEN`. O fijar `poolSize` y un tiempo de espera de conexión, y limitar la concurrencia de confirmaciones. Añadir una prueba con el pool al límite.

### 6. `ApplyReservationFact` no bloquea la fila del pedido - Severity: Major
* **Reviewer Lens:** `egm-design` (M5)
* **Affected Scope:** `L164-171`, `L191`, `L207`
* **Discrepancy Description**: L191 declara el bloqueo solo para las acciones directas. El despachador entrega en serie (`event-dispatcher.ts:69-75`), pero el HTTP es concurrente.
  1. `activated` de la última línea lee el pedido en `RESERVING` sin pago anotado.
  2. En paralelo, Confirmar pago anota el pago y confirma.
  3. El hecho escribe `RESERVED` y publica `order.reserved`.
  Estado final: se pierde la anotación del pago. `ConfirmPayment` responde 200 con el pedido en `RESERVED`, no se congeló nada y la reserva vence a los 30 minutos con la clienta ya pagada.
* **Rationale & Recommendation**: declarar que `ApplyReservationFact` usa `OrdersRepository.modify` con `SELECT ... FOR UPDATE`. Añadir una prueba de contrato de esta carrera.

### 7. Si el proceso muere entre congelar y guardar el pedido, se pierde el pago anotado - Severity: Major
* **Reviewer Lens:** `egm-style` (H4)
* **Affected Scope:** `L191`, `L358`, `L179`
* **Discrepancy Description**: `freezeAll` confirma en la transacción de inventario con el pedido bloqueado en otra conexión. Si el proceso muere antes del commit del pedido, quedan reservas `FROZEN` con el pedido en `RESERVED` y sin `paymentClaimedAt`. Si nadie reintenta, a las 24 h `reservation.expired` lleva el pedido a `EXPIRED` (L179) sin `attention_required`. Una clienta que pagó queda sin rastro.
* **Rationale & Recommendation**: guardar el pago anotado antes de congelar, o abrir un caso de atención cuando venza una reserva `FROZEN` de un pedido con pago en curso.

### 8. Un `RELEASE` o `EXPIRE` agotado deja el par retenido y el barrido se atasca - Severity: Major
* **Reviewer Lens:** `egm-design` (M3), `egm-structural` (M6, m2), `egm-style` (H6, H10)
* **Affected Scope:** `L51`, `L71`, `L91`, `L275`, `L354`
* **Discrepancy Description**:
  * La clave `EXPIRE:<reserva>:<ms>` queda ocupada por el comando `REJECTED`. La reserva sigue `ACTIVE` y vencida, y el barrido (hasta 100, sin orden ni exclusión declarados) la vuelve a elegir en cada pasada. Con 100 reservas así, no se encolan los vencimientos nuevos. Eso rompe el criterio de 60 s del ROADMAP.
  * Un `RELEASE` agotado sobre una reserva `FROZEN` de un pedido cancelado "se resuelve cuando vence". Para `FROZEN` son hasta 24 h (L275). Son pares retenidos sin pedido, sin evento ni alarma. `overdueReservations` no las cuenta porque aún no vencieron.
  * L354 dice que "lo atiende el Gerente", pero no existe ninguna ruta que re-encole el comando.
* **Rationale & Recommendation**: incluir una generación o contador en la clave del `EXPIRE`, o excluir del barrido las reservas con `EXPIRE` rechazado. Declarar un orden por antigüedad. Añadir una ruta del Gerente para re-encolar. Contar en las métricas las reservas retenidas por pedidos terminales.

### 9. `CONFIRMING` solo sale por eventos y los encolados múltiples no son atómicos - Severity: Major
* **Reviewer Lens:** `egm-structural` (M4, M5), `egm-style` (H7)
* **Affected Scope:** `L180`, `L184`, `L205`, `L207`, `L353`
* **Discrepancy Description**: si la entrega de `order.payment_confirmed` queda en `needs_review` (por ejemplo, por una falla del lector Zod), o falla antes de encolar todos los `SELL`, nadie emite `sale_rejected` y el pedido sigue en `CONFIRMING`. La fila L180 deja `CONFIRMING` sin cambio ante `reservation.expired` "porque la venta decidirá". Las reservas `FROZEN` vencen a las 24 h y nada resuelve el pedido. Cancelar da conflicto (L184).
  Con varias líneas, el suscriptor encola un comando por transacción. Una caída a medias deja solo algunos `RESERVE` o `SELL`. Con `RESERVE` el pedido se recupera solo cuando vence una reserva activa, al cabo del TTL de 30 min con pares retenidos, y L353 no lo dice.
* **Rationale & Recommendation**: encolar todos los comandos de una entrega en una sola transacción, o hacer el encolado idempotente y reanudable. Dar a `CONFIRMING` una salida de la persona o por tiempo.

### 10. El plan de vuelta atrás no es seguro - Severity: Major
* **Reviewer Lens:** `egm-design` (M6, verificado en código), `egm-style` (H3)
* **Affected Scope:** `L368`
* **Discrepancy Description**:
  * Con el código anterior, `CANDIDATES` no mira `type` (`typeorm-stock-processing.adapter.ts:31-43`). Para un `RESERVE`, `toCommand` lanza `InvalidCommandTypeError` antes de contar el intento. El procesador captura el error, duerme 1 s y repite el mismo primer candidato. Un solo comando pendiente congela todos los carriles de todas las variantes, incluidos los ingresos y salidas normales. L368 lo subestima.
  * "Esperar a que no queden comandos pendientes" no es estable mientras corran el barrido y el despachador, que siguen encolando `EXPIRE` y `RELEASE`.
  * Con la cola en cero se vuelve al código anterior, y las reservas `ACTIVE` y `FROZEN` (hasta 24 h) quedan sin quien las libere. `reserved` queda alto para siempre y `ADJUST` choca con `BELOW_RESERVED` y con el `CHECK (reserved <= on_hand)`.
* **Rationale & Recommendation**: el procedimiento debe, en orden, poner `RESERVATION_SWEEPER=off` y `EVENT_DISPATCHER=off`, esperar cero comandos de reserva, cerrar por script todas las reservas `ACTIVE` y `FROZEN` y dejar `reserved` en 0, y solo entonces revertir el código.

### 11. `SELL` de la última unidad reservada fallaría si reutiliza `changeStock` - Severity: Major
* **Reviewer Lens:** `egm-design` (N6, verificado en código)
* **Affected Scope:** `L52`, `L66`
* **Discrepancy Description**: el `UPDATE` existente exige `on_hand + delta >= reserved` (`typeorm-stock-processing.adapter.ts:194-201`). Un `SELL` del último par reservado tiene `on_hand = reserved = 1` y `delta = -1`, así que `0 >= 1` falla con "rompería una invariante". Cada venta del último par agotaría los reintentos y terminaría en `sale_rejected`.
* **Rationale & Recommendation**: D2 debe decir que `SELL` usa su propia sentencia (`on_hand -= u, reserved -= u`) y cubrir ese caso en la prueba de contrato.

### 12. El tope de pares no se aplica en Reintentar ni en pago tardío - Severity: Major (`egm-design` lo ve como Nit)
* **Reviewer Lens:** `egm-structural` (M3), `egm-design` (N2)
* **Affected Scope:** `L172-173`, `L185`, `L223`
* **Discrepancy Description**: el conteo solo ocurre al crear el pedido y no cuenta `EXPIRED`. La clienta tiene el pedido A de 2 pares en `EXPIRED`, crea el pedido B de 2 pares (pasa el tope) y luego se reintenta A. Queda con 4 pares retenidos, con el tope en 2.
* **Rationale & Recommendation**: declarar si es intencional por ser una acción humana. Si no, aplicar el candado y el conteo también en las transiciones a `RESERVING`.

### 13. La transacción única de PlaceOrder no es cierta - Severity: Nit
* **Reviewer Lens:** `egm-structural` (m1), `egm-design` (N1), `egm-style` (H9)
* **Affected Scope:** `L242`, `L292`, `L223`
* **Discrepancy Description**: L292 dice "registra clienta ... (1 transacción)". D10 registra la clienta por `CustomerDirectoryPort`, con su propio repositorio, y el candado de D8 necesita el `customerId` antes de abrir la transacción. Si el pedido se rechaza por `PAIR_LIMIT_EXCEEDED`, queda una clienta sin pedido. Es inocuo por el `ON CONFLICT`, pero contradice "no se crea nada".
* **Rationale & Recommendation**: corregir el texto. Si el adaptador abre la transacción de `customers` desde dentro de la del pedido, se suma al problema del hallazgo 5.

### 14. El cierre previo del `RELEASE` deja un `REJECTED` con efecto - Severity: Nit
* **Reviewer Lens:** `egm-structural` (m3, m4), `egm-design` (N4, N5), `egm-style` (H2)
* **Affected Scope:** `L61`, `L70`, `L71`
* **Discrepancy Description**: el cierre previo escribe una fila de reserva y deja el comando `REJECTED NOT_APPLICABLE`, pero el spec de la cola dice que `REJECTED` significa que el efecto no ocurrió. El camino `PROCESSING_FAILED` de `RESERVE` "guarda la reserva `REJECTED`" y no debe pisar una fila existente. El `UPDATE ... WHERE status='PENDING'` actual no revisa filas afectadas. Un COMMIT ambiguo podría dejar `reserved` filtrado, sin reserva viva que lo respalde.
* **Rationale & Recommendation**: documentar la excepción o usar `APPLIED`. Condicionar la escritura de la reserva y del evento al rowcount, y usar `ON CONFLICT DO NOTHING`.

### 15. Una reserva `FROZEN` vencida cuenta como congelada - Severity: Nit
* **Reviewer Lens:** `egm-design` (N3), `egm-style` (H5)
* **Affected Scope:** `L82`, `L125`, `L66`
* **Discrepancy Description**: solo `ACTIVE` exige `expires_at > ahora`. Una `FROZEN` con `frozen_until <= ahora` que el barrido aún no procesó permite avanzar a `CONFIRMING`. `SELL` aplica a `ACTIVE` o `FROZEN` sin mirar vencimiento. Según quién llegue primero, la venta se aplica o el pedido pasa a `EXPIRED` por `SALE_NOT_APPLIED`.
* **Rationale & Recommendation**: exigir `frozen_until > ahora` también en `FROZEN`.

### 16. `attentionReason` y el pago anotado no tienen ciclo de vida definido - Severity: Nit
* **Reviewer Lens:** `egm-structural` (m6, m8), `egm-style` (H8), `egm-design` (N8)
* **Affected Scope:** `L166`, `L169`, `L172`, `L182`, `L185`, `L209`
* **Discrepancy Description**:
  * Nunca se limpia `attentionReason`. Un pedido `PAID` puede conservar `SALE_NOT_APPLIED`.
  * Reintentar (L185) borra `paymentClaimedAt` y `paymentClaimedBy` de un pedido con `LATE_PAYMENT_NO_STOCK`, y la persona que ya verificó el pago pierde el dato.
  * Se puede cancelar un pedido `RESERVING` con pago anotado sin aviso.
  * Un `reservation.rejected` por `PROCESSING_FAILED` con pago anotado deja `LATE_PAYMENT_NO_STOCK`, que lleva a un diagnóstico equivocado.
  * L166 y L172 tratan el mismo fallo de congelamiento de forma opuesta, sin justificarlo.
* **Rationale & Recommendation**: definir cuándo se limpia cada campo, y un motivo propio para el fallo técnico.

### 17. `SELL` duplicado sobre una reserva ya `SOLD` hunde un pedido bien vendido - Severity: Nit
* **Reviewer Lens:** `egm-structural` (m7)
* **Affected Scope:** `L67`
* **Discrepancy Description**: la fila agrupa `SOLD` con "otro estado o ninguna" y publica `sale_rejected`. Una venta duplicada que llegue a procesarse llevaría el pedido a `EXPIRED`. La clave `SELL:<reserva>` lo evita en el camino normal.
* **Rationale & Recommendation**: tratar `SOLD` como éxito idempotente, sin evento.

### 18. El registro de suscriptores no cubre la cola ni el barrido - Severity: Nit
* **Reviewer Lens:** `egm-design` (N7)
* **Affected Scope:** `L217`
* **Discrepancy Description**: `StockCommandProcessor` arranca en su propio `onApplicationBootstrap` (`stock-command-processor.ts:27-31`), y el barrido seguirá ese patrón. Un evento `reservation.*` publicado antes de que existan las filas de `event_subscribers` no tiene entregas, y el pedido queda atascado sin aviso. Ocurre solo en el primer arranque o con una base reiniciada.
* **Rationale & Recommendation**: registrar en `onModuleInit`, que Nest ejecuta antes de cualquier `onApplicationBootstrap`.

### 19. Diagrama D5 sin flecha para el cierre previo, y nombre de candado sin fijar - Severity: Nit
* **Reviewer Lens:** `egm-structural` (m5), `egm-design`, `egm-style` (H11)
* **Affected Scope:** `L97-115`, `L128`, `L223`
* **Discrepancy Description**: la fila "`RELEASE` sin fila a `RELEASED`" (L128) no tiene flecha en el diagrama. También faltan las flechas de los autolazos (congelar `FROZEN`, `EXPIRE` sin cambio). `NS_ORDER_CUSTOMER` debe tener un valor distinto de `NS_ENQUEUE = 1` y `NS_PROCESS = 2` (`inventory.rows.ts:108-109`), y el diseño no lo fija.
* **Rationale & Recommendation**: añadir la flecha del cierre previo y fijar el valor del candado.

### 20. Faltan alternativas descartadas y riesgos - Severity: Nit
* **Reviewer Lens:** `egm-design` (N9)
* **Affected Scope:** `L136`, `L349-361`
* **Discrepancy Description**: no hay alternativa descartada para los tres estados extra (`RESERVING`, `CONFIRMING`, `REJECTED`) frente a los cuatro del ROADMAP, ni para congelar fuera de la fila bloqueada del pedido. La sección de riesgos no recoge los hallazgos 5, 6, 8 y 10.
* **Rationale & Recommendation**: añadirlas al corregir los hallazgos anteriores.

## Verificado y sin hallazgo

* `CANDIDATES` y `CLAIM` no miran `type` (`typeorm-stock-processing.adapter.ts:31-43`).
* `failed()` relee con `toCommand` (`:242-250`).
* `parseCommandType` lanza con tipos nuevos (`command-values.ts:7-11`, `inventory.rows.ts:67, 97`).
* Entregas por `available_at, seq` (`typeorm-event-deliveries.ts:37`).
* Una entrega por cada fila de `event_subscribers` (`event-outbox.ts:25-28`).
* No hay `trust proxy` en `src`. `ThrottlerModule.forRoot` solo aparece en `identity.module.ts:43`.
* `levelOf` devuelve nivel vacío si no hay fila, así que `RESERVE` sin existencias se rechaza bien.
* No encontraron un camino a disponible negativo: `RESERVE` tiene guarda en el `UPDATE` y `BELOW_RESERVED` frena los ajustes.
* No hay ciclo de bloqueos de filas en el orden pedido, reservas, `stock_levels` (`egm-structural`).
