# Informe consolidado, ronda 1: orders-reservations

Documentos revisados: `design.md` (368 líneas), `tasks.md` (106 líneas, 57 tareas), los 7 specs delta de `specs/` y `proposal.md`, todos en `openspec/changes/orders-reservations/`. Plan de referencia: `openspec/ROADMAP.md`, «Bloque 1» (puerta de salida, líneas 380-389) y «La reunión del domingo 6» (líneas 43-61).

Notación. `D:n` es una línea de `design.md`, `T n.m` una tarea de `tasks.md`, `R:n` una línea de `ROADMAP.md`. `OL`, `SR`, `CC`, `CR` son los specs nuevos `order-lifecycle`, `stock-reservations`, `cart-codes` y `customer-registry`. `dQ`, `dE` y `dW` son los deltas de `stock-command-queue`, `stock-events` y `warehouse-stock`. Las rutas de código son relativas a `services/api/`.

Prefijos de los hallazgos originales: `Z5-` (zoom_out_report), `C6-` (comprehension_report), `K7-` (critic_report), `Z8-` (intermediate_zoom_out_report), `R9-` (implementation_readiness_report), `CC-` (code_claims_report) y `SP-` (specs_consistency_report).

Regla de severidad. «Minor» pasa a Nit, salvo que deje un escenario o una tarea sin poder probarse o en contradicción. En ese caso pasa a Major, y se indica en el ítem.

---

## 1. Resumen para quien decide

- **`design.md`: listo tras correcciones.** El mecanismo (cola por variante, máquinas literales, eventos) se sostiene. Hay que corregir tres huecos de la máquina del pedido y del comando de reserva (B1, B2, B3) y recortar piezas que la puerta del bloque 1 no pide.
- **Specs: listos tras correcciones.** Les faltan escenarios, literales exactos y los MODIFIED de specs vigentes que el change vuelve falsos. Ninguno contradice el mecanismo.
- **`tasks.md`: necesita rehacerse.** Dos tareas rompen el hook por sí solas (4.4 y 2.1). Las e2e no tienen soporte (suscriptores borrados, espera de 5 s). Hay dependencias hacia adelante y tareas demasiado grandes.
- **Ítems consolidados:** 7 Blocker, 37 Major y 17 Nit (61 en total, a partir de unos 175 hallazgos originales).
- **Lo primero que hay que corregir:** B1, una línea ya vendida que queda fuera del pedido y se vuelve a reservar y vender. Es la primera promesa de la demo mínima («una reserva que nunca vende dos veces el mismo par»). Inmediatamente después va B3 (`holder_ref` y `line_no`), porque cambia la migración de la tarea 1.1 y debe quedar resuelto antes de que empiece cualquier tarea.
- **Lo que recomiendo recortar:** el congelamiento a mano, la prórroga, «Reintentar» y `order.release_requested`. Se mantiene el congelamiento interno de «Confirmar pago».

---

## 2. Estado de los revisores

Las siete pasadas corrieron a la vez, a pedido del dueño. Ninguna vio los hallazgos de otra y nada se editó entre ellas. Hubo 13 corridas de revisores en Claude Sonnet. Todas terminaron y ninguna se reintentó. Cada informe lista los archivos que leyeron sus revisores.

**Decisiones del dueño que se mantienen.** Puede que los revisores no las conocieran. Esta síntesis no las discute: solo revisa cómo están diseñadas.
1. Lo que toca stock pasa por la cola de comandos de stock existente, con un carril por variante (`ARCHITECTURE.md` §12), y los contextos se hablan por eventos. Las acciones propias del pedido (confirmar el pago y cancelar) son escrituras directas que publican su hecho. No todo es asíncrono.
2. Máquinas de estado literales: una acción llega a un estado y la acción decide el estado siguiente.
3. Trabajo continuo, sin fechas por tarea. El único punto fijo es la reunión de socios del domingo 2026-12-06 por la tarde.
4. Arquitectura hexagonal, con puertos y una prueba de contrato por puerto (`openspec/config.yaml`).
5. Las tareas las ejecutan modelos de bajo costo, un agente por tarea y sin memoria de las demás. Cada tarea cierra con un commit, y el hook corre lint, pruebas unitarias y build de los tres proyectos. No corre las e2e.

**Lo que sí está abierto a cambio:** que el congelamiento, la prórroga y el reintento formen parte de este change; el pago tardío en un solo clic; el «cierre previo» de un `RELEASE` que llega antes que su `RESERVE`; que `POST /orders` cree pedidos `STAFF`; el límite de 100 por pasada del barrido; y la espera acotada de 5 s.

Ningún ítem consolidado pide revertir una decisión del dueño, y ningún hallazgo original propuso hacerlo. Z5 y K7 confirman expresamente que reservar con la cola (D2) se mantiene.

| Pasada | Revisor | Estado | Límites de contexto |
| --- | --- | --- | --- |
| Etapa 5, zoom-out (`zoom_out_report.md`) | `egm-zoom-out` | completed | No leyó `specs/`. Leyó solo en parte `command-values.ts`, `delivery-policy.ts` y `database.config.ts` (este último solo por grep). No verificó el tamaño del pool. |
| Etapa 5, zoom-out | `egm-inventive-catalyst` | completed | No leyó `specs/` ni el estándar zoom-out. Leyó solo en parte `event-dispatcher.ts`, `typeorm-event-deliveries.ts` y el adaptador de procesamiento. Del resto solo hizo búsquedas. |
| Etapa 6, comprensión (`comprehension_report.md`) | `egm-comprehension` | completed | Sin archivos de contexto, a propósito: solo `design.md` y `tasks.md`. |
| Etapa 7, crítica (`critic_report.md`) | `egm-design` | completed | Leyó 6 specs, no los 7. No verificó `request_hash`, `CK_stock_commands_type` ni `SqlVariantHasMovements`. |
| Etapa 7 | `egm-structural` | completed | Leyó 6 specs. `event-dispatcher.ts` solo por grep. |
| Etapa 7 | `egm-style` | completed | Leyó 6 specs. Solo búsquedas puntuales en `inventory.rows.ts`, el repositorio de comandos e `identity.module.ts`. |
| Etapa 8, zoom-out intermedio (`intermediate_zoom_out_report.md`) | `egm-zoom-out` | completed | Leyó 3 specs (`order-lifecycle`, `stock-reservations`, `cart-codes`). No verificó en código `CANDIDATES`, `CLAIM`, `parseCommandType` ni `SqlVariantLookup`. No encontró `agents/egm-zoom-out.md` y usó `agents/zoom_out.md`. |
| Etapa 9, preparación (`implementation_readiness_report.md`) | `egm-implementation-readiness` | completed | No abrió `tsconfig.build.json`. ROADMAP, README y dbml solo por búsqueda. |
| Etapa 9 | `egm-codebase-details` | completed | ARCHITECTURE.md y ROADMAP leídos en parte. No leyó `scripts/verify-projects.mjs`, `apps/shop` ni `apps/admin`. |
| Etapa 9 | `egm-style` | completed | No comprobó el `testTimeout` de Vitest. Hizo sobre todo revisión de preparación, no de redacción. |
| Extra, afirmaciones sobre código (`code_claims_report.md`) | `egm-codebase-details` | completed | No ejecutó el throttler ni midió el pool. 5 afirmaciones quedaron sin comprobar. |
| Extra, specs (`specs_consistency_report.md`) | `egm-design` | completed | Los otros specs vigentes solo por búsqueda de palabras. |
| Extra, specs | `egm-structural` | completed | No leyó `ARCHITECTURE.md` ni verificó lo que `design.md` afirma sobre el código. |

---

## 3. Verificación de los Blocker

Comprobé cada candidato contra `design.md`, los specs y el código. La severidad final está en la última columna.

| Candidato | Resultado | Evidencia | Severidad final |
| --- | --- | --- | --- |
| (a) Una venta aplicada queda fuera del pedido y un reintento o un pago tardío vuelve a reservar y vender la misma línea | **Verificado** | `D:176-178`: `reservation.sold` solo tiene fila con el pedido en `CONFIRMING`. `D:178`: `sale_rejected` lleva a `EXPIRED`. `D:159`: un hecho sin fila no cambia nada. `D:172-173` y `D:185`: el intento nuevo reserva «las líneas no vendidas». Los carriles son independientes por variante (`src/inventory/infrastructure/persistence/typeorm-stock-processing.adapter.ts:31-36`). Las entregas se ordenan por `available_at, e.seq`, y un reintento pasa atrás (`src/shared/infrastructure/events/typeorm-event-deliveries.ts:37`; `delivery-policy.ts:5`). `stock_reservations` solo es única por `id` (`D:263`). Con eso, `sale_rejected(B)` puede llegar antes que `sold(A)`, A sigue como no vendida y se vende dos veces. | Blocker (B1) |
| (b) Pedido atascado en `CONFIRMING` o `RESERVING` sin nada que lo mueva | **`CONFIRMING`: verificado. `RESERVING`: verificado en parte** | Una entrega pasa a `needs_review` tras 5 intentos (`delivery-policy.ts:4,16`; `event-dispatcher.ts:61-64`). Si es la de `order.payment_confirmed`, nunca se encola `SELL`. `D:180` deja `CONFIRMING` sin cambio ante `reservation.expired`. `D:184` da conflicto al cancelar y `D:174` devuelve el pedido al confirmar. `D:353` solo ofrece reintentar la entrega. En `RESERVING` sí se puede cancelar (`D:182`), pero nada lo hace solo, y mientras tanto cuenta para el tope (`D:223`). | Blocker para la fila de `D:180` (B2). El vigilante de `RESERVING` es Major (M3). |
| (c) Par retenido para siempre cuando un `EXPIRE` o `RELEASE` agota sus reintentos, y barrido atascado en las mismas 100 | **`EXPIRE`: verificado. `RELEASE`: verificado en parte. Barrido: verificado en parte** | `idempotency_key` es única en toda la tabla (`src/shared/infrastructure/database/migrations/1794400000003-CreateStockCommands.ts:23`), y la clave de `EXPIRE` no cambia si el vencimiento no cambia (`D:51`). `failed()` marca `PROCESSING_FAILED` sin evento (`typeorm-stock-processing.adapter.ts:227-234`; `D:71`). Durante los reintentos, el comando frena su carril (`:39-43`). Un `RELEASE` agotado retiene el par solo hasta que la reserva vence: 30 min si está `ACTIVE` y hasta 24 h si está `FROZEN`. No es para siempre. Para atascar el barrido hacen falta 100 o más reservas «veneno», porque `D:91` no fija orden ni exclusión. | Major (M2). Exige una caída de base o un fallo determinista, y no lo toca ni la puerta ni la demo. |
| (d) Las ayudas de prueba vacían `event_subscribers` después del arranque | **Verificado** | `startApp` hace `init` (`test/support/http.ts:17-22`). Después, `seedTokens` (`http.ts:33-34`) llama a `resetDatabase` (`test/support/identity.ts:19-20`), que llama a `truncateAll` (`test/support/db.ts:12-19`, todas las tablas salvo `migrations`). `resetCatalog` también la trunca (`http.ts:59-61, 77-78`). `publish` solo crea entregas para las filas que existen (`event-outbox.ts:25-28`). `dispatchOnce` vuelve a registrar (`event-dispatcher.ts:49`), pero ya tarde: el evento quedó publicado sin entregas. Las e2e actuales registran a mano (`test/inventory/inventory-api.e2e-spec.ts:221,274`). Además, `test-db.ts:15-17` no apaga `RESERVATION_SWEEPER` ni baja `ORDER_SETTLE_WAIT_MS`. | Blocker para `tasks.md` (B5). Hay que corregir también el texto de `D:217`. |
| (e) `holder_ref`, `line_no` y el vencimiento no tienen dónde vivir en un comando de reserva | **`holder_ref` y `line_no`: verificado. Vencimiento: verificado en parte** | `CommandRow` no tiene esos campos (`src/inventory/infrastructure/persistence/inventory.rows.ts:21-39`). `D:263` solo agrega `reservation_id`. `D:193`: el `release` lleva `{reservationId, variantId, units}`. `D:72` exige `holder_ref` y `line_no` en la fila de la reserva. El vencimiento ya va dentro de la clave (`D:51`), y `EXPIRE` decide con el `expires_at` de la propia reserva (`D:63`). Si `request_hash` pasa a ser `sha256(clave)`, el vencimiento no necesita columna. | Blocker (B3) |
| (f) La tarea 4.4 rompe lint o build por sí sola | **Verificado** | La firma del puerto está en `src/inventory/application/ports/inventory.ports.ts:44`. La implementan el adaptador (`typeorm-stock-processing.adapter.ts:46,52`) y el fake (`src/inventory/testing/in-memory-stock-processing.ts:19,22`). La llaman el contrato (`stock-command-processing.contract.ts:59-223`) y el caso de uso (`process-next-stock-command.use-case.ts:28`). El hook corre `lint:all`, `test:all` y `build:all` (`.husky/pre-commit:12-18`). | Blocker (B4) |
| (g) Vuelta atrás: un `RESERVE` pendiente frena toda la cola con el código anterior | **Verificado** | `toCommand` corre antes de contar el intento (`typeorm-stock-processing.adapter.ts:86-89`). Con el contador en 0, el error se relanza (`:67-68`) y corta el bucle de candidatos (`:54-57`). El procesador duerme 1 s y repite (`src/inventory/infrastructure/queue/stock-command-processor.ts:47-53`). `CANDIDATES` ordena por `seq` (`:31-36`), así que el comando vuelve a ser el primero. `D:368` lo subestima. | Major (M8). Es un procedimiento de operación y no afecta la puerta ni la demo. |
| (h) Con una venta parcial, `freezeAll` falla y el pedido nunca llega a `PAID` | **Verificado en parte** | `D:83` congela «por `holder_ref` y el conjunto de ids del intento vigente». `D:159` dice que la línea vendida conserva su `reservationId`. `D:165-166` y `D:177` no dicen si «todas activas» y «la última vendida» excluyen las líneas `SOLD`. Es una ambigüedad: leída al pie de la letra, el pedido entra en bucle, de `RESERVED` a `RESERVING` y vuelta (`D:166`, `D:172`). | Se fusiona en B1 (Blocker). |
| (i) El tope de pares no se revisa en «Reintentar» ni en el pago tardío | **Verificado como mecanismo** | `D:223` cuenta solo al crear. `D:172-173` y `D:185` vuelven a `RESERVING` sin contar. Pero el tope solo vale para origen `AGENT` (`D:224`), y la puerta (`R:384`) solo mide la creación. | Major más una pregunta al dueño (M7, P4) |
| R9-B3: nada registra los proveedores nuevos en `InventoryModule` | Verificado (no hay tarea que lo haga; `T 9.6` llega tarde) | `src/inventory/inventory.module.ts:60-89`; `T 5.1`-`5.3`, `T 9.6` | Major (M33). El hook pasa igual. El fallo aparece al arrancar en una e2e y se corrige con una tarea de cableado. |
| R9-B4: `trust proxy` no se puede probar donde se prueba | **Verificado** | `startApp` no pasa por `main.ts` (`test/support/http.ts:17-22`). `main.ts` no fija `trust proxy` (CC fila 29). `T 10.4` necesita la ruta que crea `T 12.1`. | Blocker (B7) |
| R9-B6: faltan firmas de puertos | Verificado | Solo `OrderReservationsPort` tiene firma (`D:85`). | Major (M9). Cada tarea posterior lee las firmas del código ya confirmado. Lo que no puede inventarse (tres códigos de un mismo error) queda como corrección del design. |
| R9-B7: el TTL y los topes no llegan a la política | Verificado | `D:52` (firma de `decide`), `T 3.3`, `T 5.1` | Major (M9) |
| R9-B8: la tarea 2.1 rompe el lint | **Verificado** | `src/shared/infrastructure/events/event-dispatcher.spec.ts:125` llama a `onApplicationBootstrap()` sin `await`, y hoy es síncrono (`event-dispatcher.ts:36`). `.oxlintrc.json:5`: `no-floating-promises` es `error`. | Blocker (B6) |
| No estaba en la lista: `SELL` del último par reservado | **Verificado como riesgo** | El `UPDATE` actual exige `on_hand + delta >= reserved` (`typeorm-stock-processing.adapter.ts:196-197, 201`). Con 1 físico y 1 reservado, reutilizarlo para `SELL` falla. `D:66` dice que bajan los dos, pero no que haga falta una sentencia propia. | Major (M1). Es exactamente el caso de la demo, así que va antes del domingo. |
| Tamaño del pool | **No verificado** | `src/shared/infrastructure/database/database.config.ts:19-31` no fija `poolSize` ni `extra`. Los valores por defecto de `pg-pool` (10 conexiones, espera sin límite) no los comprobé: pnpm lo instala en `node_modules/.pnpm`. | Major (M5), con confianza media |

---

## 4. Ítems de acción consolidados

Cada ítem indica qué archivo cambia, qué está mal, el cambio concreto y quién lo levantó. Cuando las pasadas asignaron severidades distintas, se elige una y se explica por qué.

### Blocker

**B1. Una línea vendida queda fuera del pedido y se vende dos veces; conjuntos de líneas sin definir.** Blocker.
- **Dónde:** `design.md` D6 (`D:159`, `D:164-189`, `D:172-173`, `D:177-178`, `D:185`), D3 (`D:83`, `D:85`), D12 (`D:263`) y Riesgos (`D:360`). Spec `order-lifecycle`, requisitos «Stale or repeated stock facts» (OL:111-120) y «A late payment...» (OL:68-77).
- **Qué está mal:** ver la verificación (a) y (h). Un `sold` que llega con el pedido ya `EXPIRED` no tiene fila. La línea queda como no vendida y un pago tardío la vuelve a reservar y vender. «Todas activas», «a congelar» y «la última vendida» no dicen si excluyen las líneas `SOLD`.
- **Cambio:**
  1. Agregar una regla general en D6: `reservation.sold` de una reserva vigente marca la línea `SOLD` en cualquier estado del pedido. No cambia el estado, salvo en `CONFIRMING`, donde sigue la tabla actual. Si el pedido ya está en `CANCELLED` o `EXPIRED`, además guarda un motivo de atención.
  2. Definir «línea no vendida» por el estado de la línea, no por el del pedido. Los conjuntos «a activar», «a congelar» y «a vender», y la condición «la última», se calculan sobre las líneas que no están `SOLD`.
  3. El estado de una línea solo avanza: nunca vuelve de `SOLD` a `ACTIVE`.
  4. En D12, agregar el índice único parcial `stock_reservations (holder_ref, line_no) WHERE status IN ('ACTIVE','FROZEN','SOLD')`. Depende de B3.
  5. En `order-lifecycle`, agregar dos escenarios: «venta parcial y luego pago tardío no vuelve a vender la línea vendida» y «sold que llega después de sale_rejected».
- **Alternativa:** que `CONFIRMING` solo salga cuando todos los `SELL` del intento hayan respondido. Es más robusta, pero agrega un estado de espera más. Recomiendo las reglas 1 a 4.
- **Quién lo levantó:** Z5-1 (`egm-zoom-out`, `egm-inventive-catalyst`); K7-1 (`egm-design`, `egm-structural`, `egm-style`); K7-2 (`egm-structural` lo marcó Blocker, `egm-design` Major). Se fusiona como Blocker porque (h) es la otra cara del mismo conjunto mal definido. También C6-1 en parte y SP-12 en parte.

**B2. `reservation.expired` con el pedido en `CONFIRMING` lo deja atascado.** Blocker.
- **Dónde:** `design.md` `D:180`, `D:353`. Spec `order-lifecycle`, requisito «An order expires with its reservation» (OL:90-95).
- **Qué está mal:** `D:180` supone que siempre habrá una venta que decida, pero si la entrega de `order.payment_confirmed` quedó en revisión, esa venta nunca existió. El pedido queda con el pago confirmado para siempre, sin motivo de atención, y `Cancelar` da conflicto (`D:184`).
- **Cambio:** reemplazar la fila de `D:180` por esta: «`reservation.expired` vigente | `CONFIRMING` | `EXPIRED` | motivo `SALE_NOT_APPLIED`; publica `order.expired` (libera las no vendidas) y `order.attention_required`». Agregar «cobrando» al requisito de OL:91, con un escenario.
- **Severidad:** Z5 lo marcó Blocker y K7-9 Major. Queda como Blocker porque el cambio es de una sola fila, pero toca la tabla que implementan las tareas 7.4 y 8.5. Corregirlo después obliga a rehacer esas dos tareas. El vigilante de tránsito queda aparte, en M3.
- **Quién lo levantó:** Z5-2 (los dos revisores); K7-9 (`egm-structural`, `egm-style`); SP-section2 (fila `D:180`).

**B3. `holder_ref` y `line_no` no tienen dónde vivir en el comando de reserva.** Blocker.
- **Dónde:** `design.md` D2 (`D:47-48`, `D:70-73`), D6 (`D:193`) y D12 (`D:263`). `tasks.md` 1.1, 3.2, 4.2, 4.5 y 4.6. Spec `stock-reservations`, SR:115.
- **Qué está mal:** `RESERVE` y el cierre previo crean la fila de reserva con `holder_ref` y `line_no`, pero el comando no los guarda y el evento `release` no los lleva. No se dice si esas columnas aceptan nulos.
- **Cambio, opción A (recomendada):**
  - Agregar `holder_ref varchar(64)` y `line_no smallint` a `stock_commands`, con un CHECK que los exija en `RESERVE` y los permita nulos en los demás tipos.
  - Agregar `lineNo` a las líneas de `order.placed`.
  - Declarar en D12 que `stock_reservations.holder_ref` y `line_no` aceptan nulos solo en la fila de cierre previo (`RELEASED` con 0 unidades).
  - `request_hash = sha256(clave de idempotencia + unidades + variante)`, de modo que el vencimiento no necesita columna.
  - Esta opción además hace posible el índice de B1.
- **Cambio, opción B:** sacar `holder_ref` y `line_no` de inventario y relacionar los hechos solo por `reservationId`. Es más simple, pero pierde la protección de base de B1.
- **Quién lo levantó:** R9-B2 (`egm-implementation-readiness`, `egm-codebase-details`); K7-3 (`egm-structural` Blocker, `egm-design` N4, `egm-style` H2); SP-27 (Minor pasado a Blocker por la fusión). Queda como Blocker porque la tarea 1.1 fija el esquema y es la primera que corre.

**B4. La tarea 4.4 rompe lint y build por sí sola.** Blocker.
- **Dónde:** `tasks.md` 4.4, 4.5, 4.6 y 4.7.
- **Qué está mal:** cambia la firma `processNext(decide, now)` y deja sin actualizar a quienes la implementan y la llaman, que se arreglan recién en 4.5 y 4.7. Ver la verificación (f).
- **Cambio:** una sola tarea «cambiar la firma» que toque juntos el puerto, el caso de uso, el adaptador, el fake, los llamados del contrato y los specs que usan la firma. Debe dejar el comportamiento igual: la rama de reserva rechaza con «no implementado», y ningún comando de reserva existe todavía. Además, 4.5 y 4.6 deben traer cada una sus casos de contrato y su fake. 4.7 desaparece como tarea aparte.
- **Quién lo levantó:** R9-B1 (los tres revisores de la etapa 9).

**B5. Las e2e no tienen soporte para suscriptores, espera ni trabajadores.** Blocker.
- **Dónde:** `tasks.md` (nueva tarea 0.1 antes de todo; afecta a 1.3, 2.1, 11.3, 12.x y 13.x). `design.md` D7 (`D:217`) y Riesgos (`D:352`).
- **Qué está mal:**
  - El reset de las pruebas borra `event_subscribers` (verificación d).
  - `test-db.ts` no apaga `RESERVATION_SWEEPER` y deja `ORDER_SETTLE_WAIT_MS` en 5000. El `testTimeout` por defecto de Vitest es 5 s y `vitest.config.e2e.ts` no lo cambia (R9 no lo confirmó), así que cada `POST /orders` esperaría 5 s y respondería 202.
  - 13.2 y 13.6 necesitan los trabajadores encendidos. Las variables se leen al compilar el módulo, y `startApp()` compila e inicia de una vez.
  - La e2e de 2.1 pasa sin probar nada si no hay ningún suscriptor registrado.
  - La 13.5 no dice cómo se lleva un pedido a `EXPIRED`.
- **Cambio:**
  1. Crear la tarea 0.1 «Soporte de pruebas»:
     - `resetCatalog` y `truncateAll` vuelven a registrar `registry.names()` después de vaciar. También vale sacar `event_subscribers` del reset de catálogo y registrar tras `truncateAll`.
     - `useTestDatabase` fija `RESERVATION_SWEEPER=off` y `ORDER_SETTLE_WAIT_MS=0`.
     - `startApp({ env, beforeInit })` acepta variables propias y un gancho para registrar un suscriptor de prueba antes de `init`.
     - Una ayuda para avanzar un pedido con `dispatchOnce` y `processNext` hasta que no quede trabajo.
     - Un reloj inyectable, o `RESERVATION_TTL_SECONDS=1`, para llevar un pedido a `EXPIRED`.
  2. Corregir `D:217`: «se registran al arrancar; las pruebas que vacían la base vuelven a registrar».
- **Severidad:** Z8 lo marcó Major y R9 y CC Blocker. Queda como Blocker porque sin esto ninguna prueba de la puerta (13.1 a 13.5) se puede medir.
- **Quién lo levantó:** R9-B5 (los tres); Z8-A; CC-1; C6-10; Z8 (fila R:387, que pregunta cómo se llega a `EXPIRED`).

**B6. La tarea 2.1 rompe el lint.** Blocker.
- **Dónde:** `tasks.md` 2.1.
- **Qué está mal:** ver la verificación. Al volverse asíncrono, el llamado sin `await` de `event-dispatcher.spec.ts:125` queda como promesa suelta.
- **Cambio:** que la tarea diga «actualizar `src/shared/infrastructure/events/event-dispatcher.spec.ts:125` con `await`». La corrección es trivial, pero sin ella el hook rechaza el commit.
- **Quién lo levantó:** R9-B8 (los tres).

**B7. La e2e de `trust proxy` de la tarea 10.4 no puede pasar.** Blocker.
- **Dónde:** `tasks.md` 1.4 y 10.4. `design.md` D9 (`D:233`) y D12 (`D:285`).
- **Qué está mal:** las e2e no pasan por `main.ts`. Además, 10.4 necesita `POST /public/carts`, que crea la 12.1.
- **Cambio:**
  - Crear `configureHttp(app, config)` en `src/shared/infrastructure/http/` y llamarla desde `main.ts` y desde `startApp`. Va en la tarea 1.4, que se verifica con una e2e que lee `request.ip` con `X-Forwarded-For`.
  - Mover la e2e del límite por IP a la tarea de la ruta (12.1).
  - Fijar en D12 cómo se interpreta `TRUST_PROXY` (ver M11).
- **Severidad:** Z8 lo marcó Major y R9 Blocker. Queda como Blocker porque la verificación de la tarea no puede cumplirse, y un agente sin memoria se atasca o la falsea.
- **Quién lo levantó:** R9-B4 (los tres); Z8-B.

### Major

#### Diseño

**M1. `SELL` del último par reservado.**
- **Dónde:** `design.md` D2 (`D:52`, `D:66`).
- **Qué está mal:** si `SELL` reutiliza `changeStock`, falla con `on_hand = reserved = 1`.
- **Cambio:** escribir en D2 que `SELL` usa su propia sentencia: `UPDATE stock_levels SET on_hand = on_hand - u, reserved = reserved - u WHERE variant_id = $1 AND reserved >= u`. Agregar el caso de contrato «vender la última unidad reservada».
- **Quién lo levantó:** K7-11 (`egm-design`).

**M2. Un `EXPIRE` o `RELEASE` agotado deja el par retenido, y el barrido puede atascarse.**
- **Dónde:** `design.md` D2 (`D:51`, `D:71`), D4 (`D:91`) y Riesgos (`D:354`). Spec `stock-reservations`, requisito del barrido (SR:78-87).
- **Cambio:**
  1. El barrido elige las vencidas `ORDER BY expires_at` (o `frozen_until`) y salta las que tienen un `EXPIRE` `PENDING` para ese `reservation_id`.
  2. Si el último `EXPIRE` quedó `REJECTED PROCESSING_FAILED`, vuelve a encolar con un sufijo de generación (`EXPIRE:<id>:<epoch>:<n>`), hasta 3 veces. Después solo registra el error y lo cuenta.
  3. `overdueReservations` cuenta también las reservas vivas de pedidos que ya están en un estado final.
  4. Agregar a SR un escenario con más de 100 vencidas.
- **Severidad:** Z5 lo marcó Blocker y K7 Major. Queda como Major (ver la verificación c).
- **Quién lo levantó:** Z5-3; K7-8; SP-1; SP-26 (Minor pasado a Major porque deja un par retenido sin indicador).

**M3. Pedido `RESERVING` atascado, y encolado no atómico de los comandos de un evento.**
- **Dónde:** `design.md` D6 y Riesgos (`D:353`).
- **Cambio:**
  1. El suscriptor de inventario encola todos los comandos de una entrega en una sola transacción. Si se cae, la entrega se repite y las claves evitan los duplicados.
  2. Agregar un vigilante, que reutiliza el ciclo del barrido o es un caso de uso propio de `orders`. Pasa a `EXPIRED`, con motivo de atención, los pedidos que llevan en `RESERVING` más de `RESERVATION_TTL_SECONDS`.
  3. Si se toma la opción de P1 (tope de congelamiento corto), `CONFIRMING` queda cubierto por B2 y no necesita vigilante.
- **Quién lo levantó:** Z5-2 (parte ii); K7-9 (encolado no atómico).

**M4. La tabla de hechos por estado del pedido está incompleta, y «vigente» se contradice.**
- **Dónde:** `design.md` D6 (`D:159`, `D:164-181`, `D:167`) y D8 (`D:225`). Spec `order-lifecycle`, OL:111-120.
- **Qué está mal:** faltan los cruces `activated` vigente en `CANCELLED`, `EXPIRED`, `REJECTED` o `CONFIRMING`; `rejected` vigente fuera de `RESERVING`; `expired` en `PAID`, `CANCELLED`, `EXPIRED` o `REJECTED`; y `released` en `RESERVING` o `RESERVED`. `D:159` dice que un hecho no vigente «no cambia nada», y `D:167` publica un evento.
- **Cambio:** publicar la matriz completa de 6 hechos por 7 estados, con una acción por celda, incluido «sin cambio». Reescribir `D:159` así: «un hecho que no aplica no cambia el estado; puede publicar eventos solo donde la matriz lo diga». Si se recorta `order.release_requested` (sección 5), todas las celdas de reservas tardías quedan en «sin cambio», porque su `RELEASE` ya está en cola.
- **Quién lo levantó:** C6-1, C6-2, C6-9; K7-4 (los tres); SP-8 (parte); Z5-1 («definir `activated` y `rejected` vigentes en estados finales»); C6 pasos supuestos A3 y D2.

**M5. Congelar usa una segunda transacción y una segunda conexión.**
- **Dónde:** `design.md` D6 (`D:166`, `D:191`) y Riesgos (`D:358`).
- **Qué está mal:** con la fila del pedido bloqueada, el congelamiento abre otra conexión. El pool queda con los valores por defecto (no verificado). Si el proceso cae entre congelar y guardar, se pierde el pago anotado.
- **Cambio, opción A (recomendada):** congelar antes de abrir la transacción del pedido, porque es idempotente, y después `modify`. Así hay una sola conexión a la vez. Si `modify` falla, la confirmación se repite sin efecto doble.
- **Cambio, opción B:** fijar `extra: { max, connectionTimeoutMillis }` en `database.config.ts` y una prueba con el pool al límite.
- **Además:** guardar `paymentClaimedAt` antes de congelar, o abrir un caso cuando vence una reserva `FROZEN` de un pedido con pago en curso. Si se acepta P3 (pago tardío en dos pasos), `ApplyReservationFact` ya no congela, y desaparece el segundo uso de `D:166`.
- **Quién lo levantó:** K7-5 (`egm-design` verificado en código, `egm-structural`, `egm-style`); K7-7 (`egm-style`); CC-6 (lo marcó Nit). Z5-4 lo mencionó con baja confianza. Queda como Major porque cuelga la API sin dar error.

**M6. `ApplyReservationFact` no declara el bloqueo, y no está claro quién publica.**
- **Dónde:** `design.md` D6 (`D:191`, `D:207`).
- **Qué está mal:** si `ApplyReservationFact` no bloquea la fila, una carrera con «Confirmar pago» puede perder el pago anotado. Además, según la regla de capas, un caso de uso no puede llamar a `EventOutbox`, que necesita un `EntityManager` (CC, tabla de capas).
- **Cambio:** escribir en D6: «toda acción y todo hecho pasa por `OrdersRepository.modify(id, fn)`, con `SELECT ... FOR UPDATE`; `fn` es pura y la entidad acumula eventos de dominio; el repositorio los traduce y publica con su `manager`». Agregar una prueba de contrato de la carrera entre un hecho y «Confirmar pago».
- **Quién lo levantó:** K7-6 (`egm-design`); CC-9.

**M7. El tope de pares no se revisa en las acciones del personal.**
- **Dónde:** `design.md` D8 (`D:223-224`). Spec `order-lifecycle`, OL:42-55.
- **Cambio:** depende de P4. Recomiendo la opción «las personas no tienen tope». Escribirlo como excepción explícita en OL:43 y en D8: «el pago tardío y el reintento los hace una persona y no revisan el tope». Si el dueño elige lo contrario, aplicar el candado y el conteo en la transición `EXPIRED` → `RESERVING`. Además, marcar en D8 que limitar el tope a `AGENT` es un desvío frente a R:112.
- **Severidad:** `egm-design` lo vio como Nit. Queda como Major porque los specs y el design no dicen qué se espera.
- **Quién lo levantó:** Z5-6; K7-12 (`egm-structural` Major, `egm-design` Nit); SP-2; C6-18 (Nit); Z8, fila R:112.

**M8. El plan de vuelta atrás no es seguro.**
- **Dónde:** `design.md`, Migration Plan, paso 4 (`D:368`).
- **Cambio:** reescribir el paso en este orden:
  1. Poner `RESERVATION_SWEEPER=off`, `EVENT_DISPATCHER=off` y dejar de crear pedidos.
  2. Esperar a que no quede ningún comando de reserva pendiente, con una consulta por tipo, porque `GET /inventory/queue` cuenta todos.
  3. Cerrar por script las reservas `ACTIVE` y `FROZEN` y dejar `reserved` coherente.
  4. Solo entonces volver al código anterior.
  5. Decir que un solo `RESERVE` pendiente frena la cola de todas las variantes.
- **Severidad:** C6-19 lo marcó Nit. Queda como Major porque un solo `RESERVE` pendiente frena la cola de todas las variantes, incluidos los ingresos y salidas normales.
- **Quién lo levantó:** K7-10 (`egm-design` verificado, `egm-style`); CC-2; C6-19 (Nit).

**M9. Faltan firmas, el decisor no coincide y los ajustes llegan tarde.**
- **Dónde:** `design.md` D2 (`D:49`, `D:52`), D3, D11 (`D:250`) y D12 (`D:287`).
- **Cambio:**
  1. Fijar `ReservationDecider = (cmd, reserva | null, nivel, ahora, ajustes) => ReservationDecision` en `application`. `ReservationPolicy.decide` lo implementa, y la tarea 4.4 debe decir `ReservationPolicy.decide` como decisor.
  2. Pasar el TTL como parámetro de `decide`, o como campo del comando (`expiresAt` calculado al encolar).
  3. Listar en D3 las firmas de `StockReservationsRepository`, `ReservationCommandsRepository`, `OrdersRepository`, `CartsRepository`, `CustomerDirectoryPort`, `CatalogPricingPort` y `SettleWaiterPort`, y la forma de `RESERVATION_SETTINGS` y `ORDER_SETTINGS`.
  4. Separar `CartCodeUnavailableError` en tres clases (`CartCodeConsumedError`, `CartCodeExpiredError`, `CartCodeNotFoundError`), porque el filtro usa un código fijo por clase (`src/shared/infrastructure/http/domain-error.filter.ts:38-43`).
  5. Decidir si `EnqueueReservationCommandUseCase` se exporta. Recomiendo que no: solo lo usa inventario.
- **Severidad:** R9 marcó B6 y B7 como Blocker. Quedan como Major porque cada tarea posterior lee lo que la anterior confirmó.
- **Quién lo levantó:** R9-B6, R9-B7; C6-5, C6-12; C6, tareas que nombran piezas sin definir (`ReservationPolicy` como decisor y el export).

**M10. `ClockPort` está duplicado y no tiene contrato.**
- **Dónde:** `design.md` `D:321` y tabla `D:336-347`. `tasks.md` 8.1.
- **Qué está mal:** ya existen `ClockPort` y `CLOCK` en `src/inventory/application/ports/inventory.ports.ts:23-26`.
- **Cambio:** moverlo a `src/shared/application/clock.port.ts`, con un solo `SystemClock`, un solo `FakeClock` y un contrato. Agregar la fila en la tabla de contratos para cumplir R:389.
- **Quién lo levantó:** Z8-D; SP-9; Z5-9d; C6, tareas sin definición (`ClockPort`); Z8, fila R:389; SP-G8.

**M11. Valores sin fijar: candado, `TRUST_PROXY` y throttler.**
- **Dónde:** `design.md` D8 (`D:223`), D9 (`D:233`) y D12 (`D:285`). `tasks.md` 10.4.
- **Cambio:**
  1. Fijar `NS_ORDER_CUSTOMER = 3` en un archivo compartido de espacios de candado (`src/shared/infrastructure/database/advisory-locks.ts`), y mover allí `NS_ENQUEUE` y `NS_PROCESS`.
  2. Para `TRUST_PROXY`: si es un número, se toma como número de saltos; `true` o `false` como booleano; cualquier otro valor, como lista de direcciones o subredes. Usar `NestExpressApplication`. Por defecto vale `loopback`, que es correcto para la demo local. Registrar un aviso al arrancar si llega `X-Forwarded-For` desde una dirección en la que no se confía.
  3. Decidir ya el throttler: un solo `ThrottlerModule.forRootAsync` en un módulo compartido, con los throttlers `login` y `cart-issue`, y que cada guard use solo el suyo. Exigir la prueba de que el inicio de sesión no cambia.
- **Severidad:** las pasadas lo marcaron Nit o Minor. Pasa a Major por la regla, porque la tarea 10.4 deja la decisión abierta.
- **Quién lo levantó:** CC-5; K7-19 (parte); R9-M7; C6-17; SP-22; Z5-14.

**M12. La espera acotada no define qué es «estable» ni qué responde cada ruta.**
- **Dónde:** `design.md` D6 (`D:136`) y D7 (`D:213-215`). Spec `order-lifecycle`, OL:21 y OL:133-146.
- **Cambio:**
  - Nombrar en `D:136` los estados estables: `RESERVED`, `PAID`, `CANCELLED`, `EXPIRED` y `REJECTED`, que corta la espera aunque no sea uno de los cuatro del roadmap.
  - Decir que `ConfirmPayment` espera hasta salir de `RESERVING` y de `CONFIRMING`, es decir, hasta `PAID` o `EXPIRED`.
  - Decir que `EXPIRED` vuelve con 200 en el cuerpo.
  - Si se mantiene «Reintentar», incluirlo en D7 y en OL:134. Si se recorta, no hace falta.
- **Quién lo levantó:** C6-6; SP-5; C6, pasos supuestos A2, B1 y C1.

**M13. El cierre previo no explica cuándo ocurre ni cómo se escribe.**
- **Dónde:** `design.md` D2 (`D:61`, `D:70`). Spec `stock-reservations`, SR:35 y SR:41-43.
- **Cambio:**
  - Explicar en `D:70` el caso real: el despachador entrega en orden de publicación, salvo cuando una entrega falla y pasa atrás (`typeorm-event-deliveries.ts:37`). Un `order.placed` reintentado puede entregarse después de `order.cancelled`.
  - El comando de cierre previo queda `APPLIED` con 0 unidades, porque sí tuvo efecto.
  - La fila se escribe con `INSERT ... ON CONFLICT DO NOTHING`, condicionada al número de filas afectadas.
  - Anotar en SR:35 las dos excepciones a «MUST NOT cambiar nada».
  - En la tarea 11.3, provocar el caso con una entrega de `order.placed` que falla una vez.
- **Quién lo levantó:** C6-3 (Major); K7-14 (`egm-structural`, `egm-design`, `egm-style`, Nit); Z5-13; SP-34; C6, pasos supuestos A1 y D1.

**M14. Piezas que la puerta del bloque 1 no pide.**
- **Dónde:** `design.md` D3, D6, D11 y D12. `tasks.md` 3.2, 4.3, 8.4 y 12.3. Specs OL y SR.
- **Cambio:** aplicar lo que recomienda la sección 5: recortar la ruta y el caso de uso de congelar, toda la prórroga, «Reintentar» y `order.release_requested`, y mantener el resto.
- **Quién lo levantó:** Z5-4, Z5-5, Z5-7; Z8-E1, Z8-E2, Z8-E3, Z8-G5 y Z8-F4; Z8, fila R:111. Ver las contradicciones de la sección 4.4.

**M15. `attentionReason` y el pago anotado no tienen ciclo de vida.**
- **Dónde:** `design.md` D6 (`D:166`, `D:169`, `D:172`, `D:182`, `D:185`, `D:209`).
- **Cambio:**
  - `attentionReason` se limpia solo cuando una persona confirma o cancela con éxito.
  - `paymentClaimedAt` y `paymentClaimedBy` nunca se borran.
  - Un `reservation.rejected` con `PROCESSING_FAILED` y pago anotado usa un motivo propio, `STOCK_PROCESSING_FAILED`.
  - Cancelar un `RESERVING` con pago anotado abre un caso.
  - Si se recorta «Reintentar», desaparece el borrado del pago de `D:185`.
- **Quién lo levantó:** C6-7; K7-16 (`egm-structural`, `egm-style`, `egm-design`); SP-18 (Minor pasado a Major porque se pierde la evidencia de un pago).

**M16. La definición de «publicado» queda duplicada.**
- **Dónde:** `design.md` D9 (`D:231`, `D:238`).
- **Qué está mal:** choca con `ARCHITECTURE.md` §16.
- **Cambio:** reutilizar la condición de `src/catalog/infrastructure/persistence/sql-public-catalog.reader.ts:16-17` como un fragmento SQL exportado, o agregar una prueba que compare los dos resultados.
- **Quién lo levantó:** CC-3.

**M17. Lo que el agente del bloque 2 necesitará.**
- **Dónde:** `design.md` D9 (`D:234`), D7 (`D:215`) y D11 (`D:257`).
- **Cambio en este change (barato):** `ReadCart` con estado `CONSUMED` devuelve también el `orderId`, que ya existe en `carts.order_id`. Así, un reintento del agente encuentra su pedido.
- **Para `sales-agent`:** clave de idempotencia por llamada para pedidos sin carrito, consulta de pedidos abiertos por clienta, vista del pedido sin teléfono ni nombre, y regla de espera tras un 202.
- **Quién lo levantó:** Z8-F1, Z8-F2, Z8-F3 y Z8-F5; SP-24 (Minor pasado a Major porque crea pedidos dobles).

**M18. Las señales que el panel del bloque 4 necesitará.**
- **Dónde:** `design.md` D6 (`D:193-203`, `D:209`).
- **Cambio en este change (barato):** `order.expired` lleva `reason` (`TTL`, `FREEZE_CAP`, `SALE_NOT_APPLIED` o `LATE_PAYMENT_NO_STOCK`). Los eventos ya llevan `orderId`; decir en D6 que la ligazón entre caso y pedido va por `orderId`, no por `customerId`.
- **Para `admin-orders-crm`:** evento de pago tardío exitoso, índice de la lista de pedidos y congelar desde `RESERVING`.
- **Quién lo levantó:** Z8-G1, Z8-G2, Z8-G3 y Z8-G4; Z8, fila R:110.

**M19. La medición de p95 no tiene umbral.**
- **Dónde:** `tasks.md` 13.6 y `design.md` Riesgos (`D:351`).
- **Cambio:** declararla observación fuera de la puerta. Si se quiere que sea puerta, la tarea debe afirmar `p95 <= 2000 ms` con 20 pedidos secuenciales y fallar si se pasa.
- **Quién lo levantó:** Z5-8 (`egm-inventive-catalyst`); R9-M10 (parte 13.6).

**M20. Vender una reserva vencida que el barrido aún no procesó tiene dos lecturas.**
- **Dónde:** `design.md` D2 (`D:63-66`), D3 (`D:82`) y D5 (`D:132`). Spec `stock-reservations`, SR:63-65, SR:67-68 y SR:108.
- **Cambio:**
  - Escribir que `SELL` vende una reserva `ACTIVE` o `FROZEN` aunque su hora ya haya pasado («gana el primero en el carril»).
  - Precisar en SR:63-65 que el escenario es con la fila ya `EXPIRED`.
  - En `freezeAll`, exigir también `frozen_until > ahora` para una reserva `FROZEN`.
  - Agregar el escenario de una `FROZEN` con el tope ya pasado sin barrer.
- **Quién lo levantó:** SP-7; K7-15 (`egm-design`, `egm-style`); SP-36; C6, paso supuesto C2.

#### Specs

**M21. Comportamiento del design sin spec y escenarios que faltan.**
- **Dónde:** specs OL, SR, CC, CR, dQ y dE.
- **Cambio:**
  1. Un escenario por fila de las tablas D2 y D6 que sobreviva al recorte, con el motivo literal. Por ejemplo: `RESERVE` sobre una fila que ya existe, `EXPIRE` antes de tiempo (`NOT_DUE`), confirmar un pedido `REJECTED`, cancelar dos veces, y `expired` en `CONFIRMING` (B2).
  2. Un requisito por suscriptor: inventario convierte `order.placed` en `RELEASE` y luego `RESERVE`, y `order.payment_confirmed` en `SELL`; pedidos aplica `reservation.*`. Cada uno con un escenario de «ningún evento lleva teléfono ni nombre».
  3. En CC: carrito vacío, variante inexistente o no publicada, `ref` inválido, crear con un código inexistente, código gastado tras un pedido rechazado, dos pedidos a la vez con el mismo código, y HTTP 200 con `{status}` para una lectura de un código inexistente.
  4. Escenarios que existen pero no tienen tarea (ver R9-M9): agregarlos a la tarea que construye la pieza.
- **Quién lo levantó:** SP-13, SP-14, SP-16; SP, tabla de la sección 2; R9-M9 (los tres).

**M22. Specs vigentes que el change vuelve falsos sin MODIFIED.**
- **Dónde:** `stock-command-queue` (Q:4, Q:9, Q:86), `warehouse-stock` (W:27), `product-catalog` (PC:60-62), `movement-types` (MT:61-66) y `stock-events` (E:5, E:55).
- **Cambio:** agregar los MODIFIED.
  - Q:86 y MT:61 se acotan a «comandos de movimiento recibidos por las rutas de inventario».
  - En PC:60 se cambia «movimientos» por «movimientos o reservas».
  - E:55 se acota a los eventos de cambio de stock.
  - W:27 aclara que `reserved` cambia sin movimiento.
  - Agregar el escenario «venta con el tipo `SALE` desactivado» en SR.
- **Quién lo levantó:** SP-3, SP-4, SP-11, SP-38; SP, tabla de la sección 3.

**M23. Los specs usan etiquetas donde el design usa literales.**
- **Dónde:** OL, CC, SR, dW y dE (lista en SP-6).
- **Cambio:** poner entre comillas de código el literal exacto (`RESERVING`, `LATE_PAYMENT_NO_STOCK`, `PAIR_LIMIT_EXCEEDED`, `CART_CODE_*`, `SALE`, `NOT_APPLICABLE`, `NOT_DUE`) en cada escenario, sin cambiar el idioma de la prosa.
- **Quién lo levantó:** SP-6.

**M24. dQ debilita un requisito vigente y deja ambiguo «comando de reserva».**
- **Dónde:** dQ:4, dQ:10-12, dQ:23, dQ:33-35 y dQ:47.
- **Cambio:**
  - Redactar «el stock y su movimiento, o el efecto sobre la reserva según su tipo».
  - Nombrar `RESERVE` en dQ:12.
  - Decir en dQ:23 y dQ:35 que solo `RESERVE` y `SELL` publican al agotar los reintentos.
  - Agregar el escenario de un `SELL` agotado.
- **Quién lo levantó:** SP-10.

**M25. El pago tardío en el spec no coincide con el design ni con el roadmap.**
- **Dónde:** OL:68-77 y `design.md` `D:172-173`, `D:205`.
- **Cambio:**
  - Cambiar «los mismos pares» por «las líneas no vendidas».
  - Agregar el escenario de un pedido apartado con la reserva vencida sin barrer (el congelamiento falla) y el de «liberar antes de reservar».
  - Resolver P3. Si el dueño elige «vuelve a apartado», se quitan «pasa a cobrando» y «un solo clic» de OL:73.
- **Quién lo levantó:** SP-12; SP-G6; Z8, fila R:113; Z5-9c.

**M26. Redacción que una prueba no puede comprobar.**
- **Dónde:** CC:10, CC:32, CC:36, CC:65, CC:69; OL:46-51, OL:62, OL:73, OL:129-131, OL:141; SR:83; dW:11-12.
- **Cambio:**
  - Escribir los valores: 40 bits en Crockford, 100 por pasada, 20 por 600 s.
  - Indicar en cada escenario la vía de prueba: caso de uso con origen `AGENT`, fake, cabecera simulada o reloj inyectado.
  - Reemplazar «una sola confirmación de pago» por «un solo `paymentClaimedAt` y un solo movimiento `SALE`».
  - OL:141 y SR:83 usan la configuración reducida, no 5 s ni 15 s reales.
- **Severidad:** SP-31 era Minor y pasa a Major porque los escenarios no se pueden probar tal como están.
- **Quién lo levantó:** SP-15, SP-31.

#### Tareas

**M27. El hook no corre las e2e.**
- **Dónde:** `tasks.md`, línea 3 y toda tarea con «`pnpm test:e2e`» o «contra Postgres».
- **Cambio:**
  - Corregir la línea 3: «el hook corre lint, pruebas unitarias y build; las e2e y los contratos contra Postgres se corren a mano antes del commit».
  - Cada tarea nombra su archivo de prueba y el comando exacto, por ejemplo `pnpm --dir services/api test:e2e -- test/orders/place-order.e2e-spec.ts`, con la base levantada.
  - Una sola base, `clic_moda_test`: las e2e y las migraciones van en serie.
- **Quién lo levantó:** R9-M1 (los tres).

**M28. Hay tareas demasiado grandes.**
- **Dónde:** 4.5, 4.7, 8.1, 8.2, 9.1, 10.4 y 12.2.
- **Cambio:** ver la sección 6.
- **Quién lo levantó:** R9-M2 (los tres).

**M29. Hay dependencias hacia adelante.**
- **Dónde:** 4.1, 5.2, 6.2, 8.1, 8.2, 9.1, 9.3, 10.2, 10.4, 11.1 y 11.2.
- **Cambio:** aplicar el orden de la sección 6.
- **Quién lo levantó:** R9-M3 (los tres); Z8-C.

**M30. Las tareas 9.1 y 9.2 no compilan por separado.**
- **Dónde:** `tasks.md` 9.1 y 9.2.
- **Cambio:** que 9.1 cree la clase completa con `modify` y `findById` lanzando «no implementado», o fusionarlas y dividir por responsabilidad dentro de la clase (ver la sección 6).
- **Quién lo levantó:** R9-M4 (`egm-style`).

**M31. La tarea 5.2 rompe una prueba existente.**
- **Dónde:** `tasks.md` 5.2.
- **Cambio:** separar `overdueReservations` en una tarea propia que nombre `src/inventory/application/dtos/stock.dtos.ts:143-147`, `get-queue-status.use-case.ts:20-24` y la prueba `inventory.use-cases.spec.ts:200-204`.
- **Quién lo levantó:** R9-M5; Z8-E4 (mantenerlo, pero declarado como extra).

**M32. `failed()` no es transaccional hoy.**
- **Dónde:** `tasks.md` 4.6.
- **Cambio:** que la tarea diga «reescribir `failed()` (`typeorm-stock-processing.adapter.ts:227-251`) para que use `dataSource.transaction`, manteniendo `WHERE status = 'PENDING'`», y partirla en funciones de 25 líneas o menos.
- **Quién lo levantó:** R9-M6.

**M33. Ninguna tarea cablea los módulos.**
- **Dónde:** `tasks.md` 5.x, 9.6, 11.x y 12.x.
- **Cambio:**
  - Agregar una tarea de cableado de `InventoryModule` antes del barrido: tokens de los repositorios nuevos, `ReservationCommandHandler`, casos de uso, `RESERVATION_SETTINGS` con `useFactory` y exports. Se verifica con una e2e que arranca la API y resuelve cada token con `app.get`.
  - Las tareas 11.x y 12.x dicen «registrar en el módulo».
- **Severidad:** R9 lo marcó Blocker. Queda como Major (ver la sección 3).
- **Quién lo levantó:** R9-B3 (los tres).

**M34. Hay piezas del design sin tarea.**
- **Dónde:** `tasks.md`, en general.
- **Qué falta:**
  - `CartsRepository` y sus fakes, `InMemoryOrdersRepository`.
  - `ReservationDecider` y `dtos/reservation.dtos.ts`.
  - Los eventos del pedido como objetos de valor, con la prueba de lista blanca sin teléfono.
  - Los tres errores del pedido (M9) y su traducción.
  - El 422 por campo para el teléfono.
  - El cableado de `ClockPort` y de los dos `SettleWaiter`.
  - Los nombres de suscriptor.
  - `queueStats` con tipos mezclados.
  - La longitud de `CustomerName`.
- **Cambio:** agregar estas piezas a las tareas de la sección 6.
- **Quién lo levantó:** R9-M8 (los tres); Z8-I; C6, tareas sin definición (`overdueReservations` y los eventos del pedido).

**M35. Verificaciones que no pueden fallar.**
- **Dónde:** 1.1, 1.3, 5.3, 8.1, 9.6, 13.6, 14.1, 14.2 y 14.3.
- **Cambio:** ver la sección 6, regla 7.
- **Quién lo levantó:** R9-M10 (los tres).

**M36. La tarea 1.3 pide un orden que no existe y omite tablas.**
- **Dónde:** `tasks.md` 1.3.
- **Qué está mal:** el orden no importa, porque el `TRUNCATE` es uno solo.
- **Cambio:** agregar `customers`, `orders` y `carts` a `CATALOG_TABLES` (`order_lines` y `stock_reservations` caen por CASCADE). El contrato de «número correlativo» de 9.1 compara dos números seguidos, sin suponer que empiezan en 1.
- **Quién lo levantó:** R9-M11 (los tres).

**M37. La tarea 1.1 debe cuidar el `down` y `type_code`.**
- **Dónde:** `tasks.md` 1.1.
- **Cambio:** decir que:
  - el `up` hace `ALTER COLUMN type_code DROP NOT NULL` con su CHECK;
  - el `down` restaura `NOT NULL` y `CK_stock_commands_type` a los tres tipos;
  - la tarea corre `test/inventory/stock-migrations.e2e-spec.ts`;
  - se usa `import type`;
  - agrega las columnas de B3.
- **Quién lo levantó:** R9-M12 (`egm-style`); CC-5 (falta `DROP NOT NULL`).

### Nit

| Id | Nombre | Archivo y sección | Qué está mal y cambio | Quién lo levantó |
| --- | --- | --- | --- | --- |
| N1 | Términos y referencias sin definir | `design.md` `D:24`, `D:28`, `D:47-49`, `D:72`, `D:136`, `D:217`, `D:231`; `tasks.md` 5.2, 8.1 | Definir «carril», «par = unidad», «kardex», «titular = `holder_ref`», «puerta de salida», «agente» y «bloque N» (con un enlace a ROADMAP). Unificar `EventSubscriberRegistry` con el código. Cambiar la glosa de `CONFIRMING` («cobrando») por «vendiendo». Decir que `confirmedBy` es el `operator` del `SELL` (ya está en `D:48`). | C6-11 (Major; queda como Nit porque el design se lee junto con el roadmap que cita), C6-13, C6-16, C6 paso supuesto B2 |
| N2 | Diagramas y tablas no coinciden | `design.md` D5 (`D:97-115`), D6 (`D:138-157`) | Agregar la flecha del cierre previo, los autolazos (congelar `FROZEN`, `EXPIRE` sin cambio) y `RESERVING` → `RESERVED` con `PAYMENT_NOT_HELD`, si sobrevive a P3. | C6-14, K7-19 (`egm-structural`, `egm-design`, `egm-style`) |
| N3 | `D:69` contradice la fila `D:59` | `design.md` D2 | Cambiar `D:69` por: «el rechazo por `INSUFFICIENT_STOCK` de `RESERVE`, y todo rechazo de `SELL`, publican un evento». La tabla manda, por eso queda como Nit. | C6-4 (Major) |
| N4 | «Una transacción» en `PlaceOrder` no es cierto | `design.md` `D:292`; spec OL:18 | Corregir el texto: la clienta se registra antes, en su propia transacción. Decir en OL que la clienta puede quedar registrada aunque el pedido se rechace por tope o por código. | K7-13 (los tres), SP-8 (parte) |
| N5 | Un `SELL` repetido sobre una reserva `SOLD` hunde el pedido | `design.md` `D:67` | Separar `SOLD` en su propia fila: el comando queda `REJECTED NOT_APPLICABLE` sin evento. | K7-17 |
| N6 | Registrar suscriptores en `onModuleInit` | `design.md` `D:217` | Registrar en `onModuleInit`, que corre antes que todo `onApplicationBootstrap` (incluidos la cola y el barrido). | K7-18 |
| N7 | Faltan alternativas descartadas y riesgos | `design.md` D5, D6, D9, D10, D11; Riesgos | Agregar la alternativa «4 estados contra 7», el formato del código y el throttler. Agregar a Riesgos lo que resulte de M2, M5, M6 y M8. | K7-20, SP-32 |
| N8 | `request_hash` se puede simplificar | `design.md` `D:48` | Usar `sha256` de la clave y las unidades (queda resuelto con B3). | Z5-9a |
| N9 | Detalle de implementación en el design | `design.md` `D:232`, `D:236`, `D:242` | Pasar el SQL de purga y de `ON CONFLICT` a las tareas. | Z5-11 |
| N10 | Mantener la guarda de `failed()` | `design.md` `D:71`; `tasks.md` 4.6 | La rama nueva conserva `WHERE status = 'PENDING'` (`typeorm-stock-processing.adapter.ts:232`). | Z5-15 |
| N11 | Estado de la línea con la reserva congelada | `design.md` `D:159` | Escribir que la línea sigue `ACTIVE` y que la respuesta HTTP muestra el estado de la reserva por `statusOf`. Queda como Nit porque la respuesta ya sale de `statusOf`. | C6-8 (Major) |
| N12 | La lista de piezas atadas a `StockCommand` está incompleta | `design.md` `D:8` | Agregar `inTransaction`/`toCommand`, `enqueue()`, `reject`/`apply`/`movementFor`, y los fakes y el contrato de `src/inventory/testing/`. | CC-4 |
| N13 | Funciones de 25 líneas como máximo y módulos sin ciclos | `design.md` D10, Ubicación | Anotar que `ReservationCommandHandler` se parte por tipo. Declarar que `CustomersModule` exporta `RegisterCustomerUseCase` y que `orders` → `customers` e `orders` → `inventory` no forman un ciclo. | CC-7, CC-8 |
| N14 | Despacho ve teléfono y nombre | `design.md` D11 (`D:251`, `D:257`); CR:5; OL:148-153 | Depende de P5. Ajustar el Purpose de CR:5 a «no viaja en eventos». | Z8-G6, SP-21 |
| N15 | Purga «vencidos sin usar» contra «todos los vencidos» | CC:68; `design.md` `D:236` | Purgar solo los vencidos y no consumidos, porque el consumido guarda el `orderId` que necesita M17. Ajustar `D:236`. | SP-23 |
| N16 | Detalles menores de los specs | SR:97, SR:115; OL:10, OL:21, OL:123, OL:149; CR:9-29, CR:35; CC:39; dW:4; W:19-23 | Decir «por defecto, configurable» en los valores (SP-17). Explicar que «solo termina... al cumplirse el tope» se refiere solo al vencimiento (SP-19). Cambiar «correlativo» por «creciente» (SP-20). Agregar el escenario de `ADJUST` bajo lo reservado con `BELOW_RESERVED` (SP-25). Fijar el orden de bloqueo por id en el congelamiento (SP-28). Completar CC:39 y agregar el 403 de Despacho (SP-29). Agregar los escenarios de nombre en CR (SP-30). Cambiar a 401 sin sesión y 403 con otro rol (SP-35). Agregar `lineNo`, motivo, `rechazado` y el mapeo de motivos (SP-37). Cambiar «quien confirmó» en dW:4 (SP-39). | SP-17, SP-19, SP-20, SP-25, SP-28, SP-29, SP-30, SP-35, SP-37, SP-39 |
| N17 | Detalles menores de las tareas | `tasks.md` línea 3, etiquetas, 8.1, 13.4, 9.4, 1.1, todas, 14.4 | Decir «salvo documentación y configuración». Usar las capas de `config.yaml` en lugar de `[test]` y `[docs]`. `OrdersRepository` es `[domain]`. Fijar el tamaño de la muestra en 13.4 (por ejemplo, 10 carritos). Contar consultas en 9.4. Usar `import type` en 1.1. Listar los archivos de cada tarea. Indicar que 14.4 necesita los servicios levantados y la base de Playwright. | R9-N1 a R9-N8 |

### 4.4 Contradicciones entre pasadas (no se fusionan)

1. **El estado `REJECTED`.** Z5 (`egm-zoom-out`) lo mantiene. Z5-10 (`egm-inventive-catalyst`) propone cambiarlo por `CANCELLED` con un motivo. Recomiendo mantenerlo, porque R:384 y OL:34-36 distinguen «no se pudo apartar» de «lo canceló una persona».
2. **`order.attention_required`.** Z5 (`egm-zoom-out`) lo mantiene; Z5-7 (`egm-inventive-catalyst`) lo ve como sobrante. Recomiendo mantenerlo, porque es la interfaz con el tablero (`D:209`, T 13.5).
3. **Eventos: quitar o agregar.** Z5-7 propone quitar los eventos sin consumidor (`order.reserved`, `order.paid`, `reservation.released`). Z8-G pide más señales para el panel (motivo en `order.expired` y pago tardío exitoso). Recomiendo quitar solo `order.release_requested`, mantener los demás (R:148 cierra el caso con el pago confirmado) y agregar solo `reason` a `order.expired` (M18).
4. **Si hay trabajo adelantado de otros bloques.** Z8 dice que no hay ninguno, y Z5-4 dice que congelar y prorrogar son de la puerta del bloque 4 (R:465). Las dos lecturas tienen apoyo: R:110-111 los lista en «Reservas», pero solo la puerta del bloque 4 los mide. Lo decide P1.
5. **`POST /orders` con origen `STAFF`.** Z8-E1 propone quitarlo. El design y esta síntesis lo mantienen (P6).
6. **`GET /carts/:code`.** Z8-E3 propone quitarlo. Esta síntesis recomienda mantenerlo: con el interruptor global (R:129), una persona atiende el chat y tiene que leer el código.
7. **Severidad de cero Blocker.** Z8 y SP informan cero Blocker. R9 informa 8. La diferencia es de alcance: Z8 y SP miran el design y los specs, y R9 mira la ejecución de las tareas.

---

## 5. Qué puede salir de este change

La puerta del bloque 1 (R:382-389) pide reservar, liberar y vencer, el barrido, el pedido, el tope, el código del carrito, el `ref` y los contratos. No pide congelar a mano ni prorrogar: eso lo mide la puerta del bloque 4 (R:465). Al decidir sobre el congelamiento hay que tener en cuenta que «Confirmar pago» congela todas las reservas para que una venta de varias líneas no pierda una línea contra un `EXPIRE` en el segundo que pasa entre confirmar y vender. Congelar es además lo que detecta una reserva vencida que el barrido aún no procesó (R:387, `D:82`, `D:172`). Por eso se separa el congelamiento interno del manual.

| Pieza | Qué ahorra quitarla | Qué le cuesta a los bloques 2 a 4 | Recomendación |
| --- | --- | --- | --- |
| Estado `FROZEN`, `frozen_until`, `freezeAll`, `RESERVATION_FREEZE_CAP_SECONDS`, índice parcial por `frozen_until`, `NOT_DUE` | Una columna, un índice, una variable, un método del puerto y unas 6 filas de tablas | Sin esto, una venta de varias líneas puede quedar parcial (más casos de B1) y el bloque 4 tendría que agregarlo con una migración | **Mantener**, como paso interno de «Confirmar pago». Opción a considerar: si solo congela la confirmación, el tope puede ser corto (por ejemplo, 15 min). Entonces, con B2, funciona como plazo de `CONFIRMING` sin vigilante. Pero el roadmap fija 24 h para el congelamiento manual (R:110), así que va en P1. |
| `POST /orders/:id/freeze`, `FreezeOrderUseCase`, filas `D:187-188`, requisito OL:104-109 | Una ruta, un caso de uso, sus e2e (parte de 12.3) y un requisito | El bloque 4 los agrega al construir «tomar un caso congela su reserva» (R:465). Allí también resuelve congelar desde `RESERVING` (Z8-G5). | **Pasar a `admin-orders-crm`** |
| Prórroga: `extendAll`, columna `extended`, `RESERVATION_EXTENSION_SECONDS`, `ExtendOrderReservationsUseCase`, prorrogar en la entidad (T 3.2), en el repositorio (T 4.3) y en el contrato, requisito SR:89-94, fila `D:189` | Una columna, una variable, un método, un caso de uso y unas 4 pruebas | La necesita el bloque 4 («un adjunto da 1 sola prórroga», R:465) junto con el aviso al equipo (R:111, Z8-F4) | **Pasar a `admin-orders-crm`.** Se conserva el epoch en la clave de `EXPIRE`, porque congelar cambia el vencimiento. |
| `POST /orders/:id/retry`, `RetryOrderUseCase`, filas `D:185-186`, requisito OL:97-102 | Una ruta, un caso de uso, sus e2e, y además el hueco del tope (M7) y el borrado del pago (M15) | Ninguno: el roadmap no lista «reintentar» (R:116, R:453). Una persona crea un pedido nuevo. | **Recortar** (P2). Se conserva el método de dominio «intento nuevo», que usa el pago tardío. |
| `order.release_requested` (`D:167`, `D:202`, `D:225`) | Un evento, una rama del suscriptor y varias celdas de la matriz M4 | Ninguno | **Recortar**, con esta condición escrita en D6: «todo evento que deja un estado lleva en `release` todas las reservas del intento que no están en un estado final». Con eso y con el cierre previo, una activación tardía ya tiene su `RELEASE` en cola. |
| `order.reserved`, `order.paid`, `reservation.released` | Tres objetos de valor y unas entregas más por pasada | El bloque 4 cierra el caso con el pago confirmado (R:148), y el agente del bloque 2 informa «apartado» | **Mantener** |
| `order.attention_required`, `attentionReason` | Poco | Es la interfaz con el tablero (`D:209`) | **Mantener** |
| Estado `REJECTED` | Tres filas de conflicto | R:384 y OL:34-36 | **Mantener** |
| Cierre previo (`D:61`, `D:70`) | Una fila de D2 | Ninguno, pero sin él un `RELEASE` adelantado deja el par retenido hasta que vence. Pasa cuando una entrega de `order.placed` se reintenta (M13). | **Mantener**, con la explicación de M13 |
| `POST /orders` con origen `STAFF` | Una ruta | El panel no crea pedidos (R:453), pero las e2e de la puerta lo usan y el personal toma pedidos por llamada (R:75) | **Mantener** (P6) |
| `GET /carts/:code` | Una ruta | El personal la necesita con el agente apagado (R:129) | **Mantener** |
| `overdueReservations` | Una tarea y la prueba que rompe (M31) | Es la vigilancia de M2 | **Mantener**, en su propia tarea |
| Medición de p95 (T 13.6) | Una tarea sin umbral | Ninguno | **Pasar a observación** fuera de la puerta (M19) |
| `ClockPort` propio de `orders` | Un puerto, un fake y un contrato | Ninguno | **Reutilizar el de `shared`** (M10) |
| `ref` directo en `POST /orders` | Una regla | Los pedidos del chat sin carrito llegan desde el Live (R:92) | **Mantener** |
| `SettleWaiterPort`, `PollingSettleWaiter`, `CustomerDirectoryPort`, contexto `customers` | — | Los piden R:114 y R:374 | **Mantener** |
| Pago tardío en un solo clic (`D:166`, `D:170`, `PAYMENT_NOT_HELD`) | Las filas `D:166` y `D:170`, el motivo `PAYMENT_NOT_HELD`, el congelamiento dentro de `ApplyReservationFact` (segundo uso de M5) y un requisito de OL | Ninguno: R:113 dice «vuelve a apartado» | **Recortar si el dueño acepta P3**: el pedido vuelve a `RESERVED` con el pago anotado y el motivo `LATE_PAYMENT`, y la persona confirma de nuevo |

En total, se quitan 2 rutas, 3 casos de uso, 1 método de puerto, 1 columna, 1 variable, 1 evento y unas 12 filas de las tablas D5 y D6. En las tareas desaparecen 8.4 (casi entera), la mitad de 12.3 y partes de 3.2, 4.3 y 7.3. Si además se acepta P3, salen 2 filas más y un motivo de atención.

---

## 6. Reescritura de la lista de tareas

Reglas que debe cumplir el nuevo `tasks.md` para que un agente de bajo costo por tarea termine y confirme con el hook en verde:

1. **Un cambio de firma va con todos sus usos.** Si una tarea cambia un puerto, una interfaz o un tipo, toca en el mismo commit a quienes lo implementan (adaptador y fake), a quienes lo llaman (casos de uso, contrato y specs) y las pruebas que comparan el objeto entero. Aplica a 4.4 (B4), 2.1 (B6), 5.2 / `overdueReservations` (M31) y 9.1/9.2 (M30).
2. **Una primera tarea construye el soporte de e2e** que usan las demás (B5): volver a registrar suscriptores tras el reset, `RESERVATION_SWEEPER=off`, `ORDER_SETTLE_WAIT_MS=0`, `startApp({ env, beforeInit })`, una ayuda para drenar la cola y las entregas, y `configureHttp` compartida (B7).
3. **Cada pieza trae su fake y su caso de contrato** en la misma tarea. No hay una tarea «ampliar el contrato» separada al final (la antigua 4.7).
4. **Cada tarea nombra los archivos** que crea y modifica, la prueba que agrega y el comando exacto que corre antes del commit. Si la verificación es e2e o un contrato contra Postgres, la tarea lo dice, porque el hook no la corre (M27).
5. **Tamaño.** Una tarea entra en unas 2 horas y toca una responsabilidad. Divisiones:
   - 4.5 se parte en 4.5a (`RESERVE` + `RELEASE` + cierre previo + 50 del último par) y 4.5b (`EXPIRE` + `SELL` + último par vendido + `SALE` desactivado + vender contra vencer en los dos órdenes).
   - 8.1 se parte en 8.1a (`OrdersRepository` + `CartsRepository` + fakes) y 8.1b (los demás puertos + fakes + `ClockPort` de `shared`).
   - 8.2 se parte en 8.2a (crear con líneas) y 8.2b (crear con código, `ref` y espera).
   - 9.1 se parte en 9.1a (clase completa con stubs, `create` con pedido, líneas y eventos) y 9.1b (candado, conteo de tope y consumo del código).
   - 12.2 se parte en 12.2a (`POST /orders`) y 12.2b (`GET /orders/:id` y roles).
   - 10.4 se reparte entre 1.4 (`configureHttp`), la tarea de throttler compartido (decidida en M11) y la e2e en 12.1.
6. **Sin dependencias hacia adelante.** Orden corregido abajo. Errores, eventos del pedido y `CartCode` + `CartsRepository` van antes de los casos de uso que los usan. El fake de clientas va en 6.2. El token `RESERVATION_SETTINGS` (o el TTL como parámetro) va antes de 3.3.
7. **Verificaciones que pueden fallar:**
   - 1.1 se verifica con la e2e de migración de 1.2, que inserta un `RESERVE` sin `reservation_id` y espera el error.
   - 1.3 se verifica con una e2e que llama a `resetCatalog` y comprueba que las tablas nuevas quedan vacías.
   - Las tareas de cableado (5.0 y 9.6) se verifican con una e2e que arranca la API y resuelve cada token nuevo con `app.get`.
   - 8.1 deja de tener «pruebas de los fakes»: los fakes se prueban con el contrato de la tarea de infraestructura.
   - 13.6 pasa a observación, o lleva un `expect(p95).toBeLessThanOrEqual(2000)`.
   - 14.1 se verifica con una búsqueda que encuentre cada nombre de puerto nuevo en la sección.
   - 14.2 se verifica con una lista de columnas comparada contra `information_schema.columns`.
   - 14.3 se verifica con `openspec validate --all`, más una búsqueda de la fila del bloque 1 en «Avance».
8. **Paralelismo solo en árboles de trabajo separados** (`git worktree`). Todos los commits comparten el árbol y el hook corre lint, pruebas y build de todo: el hook de un agente ve los cambios sin confirmar de otro. Nunca dos e2e ni dos migraciones a la vez (una sola base de pruebas, `fileParallelism: false`).
9. **Las decisiones abiertas no van en las tareas.** La 10.4 decidía el throttler («si no, registrar en un módulo compartido»); eso pasa al design (M11).

**Orden corregido de grupos:**

| Orden | Grupo | Contenido | Puede correr en paralelo con |
| --- | --- | --- | --- |
| 1 | 0. Soporte de pruebas (nuevo) | Regla 2 | — |
| 2 | 1. Migraciones y configuración | 1.1 (con B3 y M37), 1.2, 1.3 (M36), 1.4 con `configureHttp` | 3, 6, 7, 10-dominio, en otro árbol de trabajo |
| 3 | 2. Registro de suscriptores | 2.1 con el spec del despachador (B6) | 3, 6, 7, 10-dominio |
| 4 | 3. Dominio de la reserva | 3.1, 3.2 (sin prórroga), 3.3 (con TTL como parámetro), 3.4 (eventos y puertos con firmas de M9, `ReservationDecider`) | 6, 7, 10-dominio |
| 5 | 4. Persistencia y procesamiento de inventario | 4.1, 4.2 (con el caso de clave cruzada), 4.3 (sin prórroga), 4.4 (cambio de firma atómico), 4.5a, 4.5b, 4.6 | Ninguno (en serie: `inventory.rows.ts`, adaptador, fake, contrato) |
| 6 | 5. Cableado y barrido de inventario | 5.0 cableado del módulo (M33), 5.1, 5.2 (barrido con M2), 5.3 `overdueReservations` (M31) | 6, 7, 10-dominio |
| 7 | 6. Clientas | 6.1, 6.2 (con fake), 6.3 | 3, 7, 10-dominio |
| 8 | 7. Dominio del pedido | 7.0 errores y eventos del pedido (M34), 7.1, 7.2, 7.3 (sin congelar ni reintentar), 7.4 (matriz M4) | 3, 6, 10-dominio |
| 9 | 10-dominio. Carrito, dominio y puerto | 10.1 + puerto `CartsRepository` y su fake | 3, 6, 7 |
| 10 | 8. Aplicación del pedido | 8.1a, 8.1b, 8.2a, 8.2b, 8.3, 8.4 (solo `GetOrder`), 8.5 | Ninguno (comparten `orders/testing`) |
| 11 | 9. Infraestructura del pedido | 9.1a, 9.1b, 9.2, 9.3a (reservas), 9.3b (clientas), 9.4, 9.5, 9.6 cableado | 9.4 y 9.5 entre sí |
| 12 | 10-infra. Carrito | 10.2 casos de uso, 10.3 repositorio, throttler compartido | Ninguno |
| 13 | 11. Suscriptores | 11.1, 11.2, 11.3 (provoca el cierre previo, M13) | 11.1 y 11.2 entre sí |
| 14 | 12. Rutas | 12.1 (+ e2e de IP), 12.2a, 12.2b, 12.3 (confirmar y cancelar) | Ninguno |
| 15 | 13. Puerta | 13.1 a 13.5; 13.6 como observación | Ninguno (e2e) |
| 16 | 14. Documentación | 14.1, 14.2, 14.3, 14.4 | 14.1, 14.2 y 14.3 entre sí |

---

## 7. Quién corrige qué

### 7(a) Lo puede corregir el autor solo

Son contradicciones, afirmaciones falsas, filas faltantes o tareas faltantes:

- **B1** (reglas de `sold` y de líneas no vendidas, índice único), **B2** (fila `D:180`), **B3** (opción A).
- **B4, B5, B6, B7:** reescritura de tareas.
- **M1, M2, M3, M4, M5 (opción A), M6.**
- **M8, M9, M10, M11, M12, M13** (redacción).
- **M15** (salvo lo que dependa de P2 y P3), **M16.**
- **M17 y M18:** solo las partes baratas de este change; el resto, anotado para los changes siguientes.
- **M19 a M24, M26, M27 a M37.**
- **N1 a N13, N15 a N17.**

### 7(b) Necesitan una decisión del dueño

Cada pregunta va en lenguaje de negocio, con la opción recomendada primero.

- **P1. Congelar a mano y prorrogar: ¿se construyen ahora o junto con el panel?** Opciones: (1) con el panel, en el bloque 4 (recomendada: la puerta del bloque 1 no lo pide y ahorra una ruta, dos casos de uso, una columna y una variable); (2) ahora, como está. Con la opción 1, «Confirmar pago» sigue congelando por dentro para proteger las ventas de varias líneas. Subpregunta: ¿ese congelamiento interno puede durar 15 minutos en vez de 24 horas? Recomiendo que sí, y que el tope de 24 h quede para el congelamiento manual del bloque 4.
- **P2. Si un pedido vence sin pago, ¿la persona lo reactiva con un botón o crea uno nuevo?** Opciones: (1) crea uno nuevo (recomendada: quita una ruta, el hueco del tope y el borrado del pago anotado); (2) botón «Reintentar».
- **P3. Cuando llega el pago de un pedido vencido y el par sigue libre, ¿el pedido queda pagado de una vez o vuelve a «apartado» para que la persona confirme otra vez?** Opciones: (1) vuelve a apartado con el aviso «pago recibido, confirmar» (recomendada: es lo que dice el roadmap en R:113 y quita dos filas, un motivo y el congelamiento dentro del suscriptor); (2) queda pagado en un solo clic, como dice el design.
- **P4. ¿El tope de 2 pares por teléfono vale también cuando una persona del equipo actúa (pago tardío o pedido creado por el personal)?** Opciones: (1) no, las personas no tienen tope (recomendada: coincide con R:112, «más pares pasa a una persona»); (2) sí, también para el personal.
- **P5. ¿Despacho ve el teléfono y el nombre de la clienta en cualquier pedido?** Opciones: (1) solo en pedidos con pago confirmado (recomendada: es la propuesta de R:152); (2) en cualquier pedido, como dice el design; (3) decidirlo en el bloque 4 y por ahora no darle acceso.
- **P6. ¿El equipo crea pedidos a mano, por ejemplo cuando la clienta llama?** Opciones: (1) sí, se mantiene `POST /orders` para el personal (recomendada: además lo usan las pruebas de la puerta); (2) no; entonces cada prueba de la puerta llama al caso de uso directamente.

---

## 8. Qué corregir antes de la reunión del domingo 2026-12-06

**Antes del domingo.** Son los ítems que rompen la puerta del bloque 1 o la demo mínima, o que impiden ejecutar las tareas:

- **B1 a B7.**
  - B1 rompe «una reserva que nunca vende dos veces el mismo par».
  - B2 cambia la tabla que implementan las tareas 7.4 y 8.5: corregirlo después obliga a rehacerlas.
  - B3 cambia la primera migración.
  - B4 a B7 impiden cerrar tareas o medir la puerta.
- **M1.** La venta del último par es el caso de la demo y de la tarea 13.5.
- **M4.** La matriz la implementa la tarea 7.4, y B1 depende de ella.
- **M6.** Barato, y lo exige la regla de capas para que compile.
- **M9, M10 (contrato de `ClockPort`, R:389), M11** (la decisión del throttler bloquea 10.4), **M12** (las respuestas 201/200 que miden 13.x), **M13** (11.3).
- **M14** y las respuestas a **P1, P2 y P3.** Recortar ahorra tiempo y quita filas que de otro modo habría que construir y probar.
- **M19** (13.6 no puede cerrarse sin esto) y **M20.**
- **M21 a M26:** solo los escenarios que respaldan las pruebas 13.1 a 13.5, más M25 (R:387).
- **M27 a M37:** la reescritura de `tasks.md`.
- **M7:** solo el texto, una vez respondida P4.
- **M17, parte barata:** el `orderId` en un código consumido, antes de empezar el bloque 2. El agente está en la demo.
- **M5 (opción A):** es barato y vale la pena hacerlo ahora, aunque la demo no lo toque.

**Solo importan para el piloto o el lanzamiento:**

- **M2** (`EXPIRE` agotado y barrido), **M3** (vigilante de `RESERVING`), **M5 opción B** (tamaño del pool).
- **M8** (vuelta atrás), **M15** (ciclo de vida de la atención), **M16** (publicado duplicado).
- **M17** (resto, en `sales-agent`) y **M18** (resto, en `admin-orders-crm`).
- **M22** (MODIFIED de specs vigentes; conviene antes de archivar el change).
- **P5** y los Nit N1 a N17. N6 y N15 conviene hacerlos de paso.

---

## 9. Matriz de trazabilidad

Cada hallazgo original, con el ítem que lo absorbe. «S10» significa que se trata en la sección 10.

**zoom_out_report.md (Z5)**

| Hallazgo | Ítem |
| --- | --- |
| Z5-1 Venta aplicada dos veces (Blocker) | B1 |
| Z5-2 Pedido atascado en `CONFIRMING`/`RESERVING` (Blocker) | B2, M3 |
| Z5-3 Par retenido cuando `EXPIRE` agota (Blocker) | M2 |
| Z5-4 Congelar y prorrogar no los mide la puerta (Major) | M14, P1, M5 (mención del pool) |
| Z5-5 `Retry` innecesario (Major) | M14, P2 |
| Z5-6 Límite de pares eludible (Major) | M7, P4 |
| Z5-7 Eventos sin consumidor (Major) | M14, contradicciones 2 y 3 |
| Z5-8 p95 sin umbral (Major) | M19 |
| Z5-9a `request_hash` (Nit) | N8 |
| Z5-9b `ref` directo (Nit) | S10 |
| Z5-9c Confirmar en `RESERVING` como 409 (Nit) | M25, P3 |
| Z5-9d `ClockPort` duplicado (Nit) | M10 |
| Z5-10 Estado `REJECTED` (Nit) | Contradicción 1, S10 |
| Z5-11 Detalle de implementación (Nit) | N9 |
| Z5-12 Puertos que podrían ser funciones (Nit) | S10 |
| Z5-13 `RELEASE` sin reserva: `REJECTED` con efecto (Nit) | M13 |
| Z5-14 `TRUST_PROXY` en silencio (Nit) | M11 |
| Z5-15 Condición de `failed()` (Nit) | N10 |
| Z5 desacuerdos `REJECTED` y `attention_required` | Contradicciones 1 y 2 |

**comprehension_report.md (C6)**

| Hallazgo | Ítem |
| --- | --- |
| C6-1 Tabla sin hechos en estados finales | M4, B1 |
| C6-2 «Vigente» sin estado del pedido | M4 |
| C6-3 Cierre previo sin explicación | M13 |
| C6-4 Contradicción `D:59`/`D:69` | N3 |
| C6-5 `ReservationDecider` contra 4.4 | M9, B4 |
| C6-6 Los cuatro estables sin nombre | M12 |
| C6-7 `Reintentar` borra el pago | M15, P2 |
| C6-8 Línea sin estado congelado | N11 |
| C6-9 Regla general contra fila 167 | M4 |
| C6-10 e2e con espera de 5 s | B5 |
| C6-11 Referencias a bloques y agente | N1 |
| C6-12 Exportación de `EnqueueReservationCommandUseCase` | M9 |
| C6-13 Términos sin definir | N1 |
| C6-14 Diagrama y tabla | N2 |
| C6-15 «Cuatro piezas» y cinco nombres | S10 |
| C6-16 `CONFIRMING` = «cobrando» | N1 |
| C6-17 `TRUST_PROXY` y dirección de la tienda | M11 |
| C6-18 Conteo del tope ignora estados | M7 |
| C6-19 Vuelta atrás y `queueStats` | M8 |
| Tareas sin definición: `ClockPort` | M10 |
| Tareas sin definición: `overdueReservations` | M34, M31 |
| Tareas sin definición: `ReservationPolicy` como decisor | M9 |
| Tareas sin definición: export de `EnqueueReservationCommandUseCase` | M9 |
| Tareas sin definición: eventos del pedido sin tarea | M34 |
| Paso supuesto A1 (orden de entrega) | M13 |
| Paso supuesto A2 (`REJECTED` estable) | M12 |
| Paso supuesto A3 (activación tardía en `RESERVED`) | M4 |
| Paso supuesto B1 (espera hasta `PAID`) | M12 |
| Paso supuesto B2 (`confirmedBy` = `operator`) | N1 |
| Paso supuesto C1 (200 con `EXPIRED`) | M12 |
| Paso supuesto C2 (caso «no barrida») | M20 |
| Paso supuesto D1 (cómo se adelanta el `RELEASE`) | M13 |
| Paso supuesto D2 (`CANCELLED` con activación) | M4 |

**critic_report.md (K7)**

| Hallazgo | Ítem |
| --- | --- |
| K7-1 Venta aplicada fuera del pedido (Blocker) | B1 |
| K7-2 Venta parcial nunca llega a `PAID` | B1 |
| K7-3 Cola sin `holder_ref`/`line_no` | B3 |
| K7-4 Cruces hecho × estado | M4 |
| K7-5 Dos conexiones, pool de 10 | M5 |
| K7-6 `ApplyReservationFact` sin bloqueo | M6 |
| K7-7 Muerte entre congelar y guardar | M5 |
| K7-8 `RELEASE`/`EXPIRE` agotado, barrido atascado | M2 |
| K7-9 `CONFIRMING` solo por eventos; encolado no atómico | B2, M3 |
| K7-10 Vuelta atrás no segura | M8 |
| K7-11 `SELL` del último par | M1 |
| K7-12 Tope en reintento y pago tardío | M7 |
| K7-13 Transacción única de `PlaceOrder` | N4 |
| K7-14 Cierre previo `REJECTED` con efecto | M13 |
| K7-15 `FROZEN` vencida cuenta como congelada | M20 |
| K7-16 `attentionReason` y pago sin ciclo de vida | M15 |
| K7-17 `SELL` duplicado sobre `SOLD` | N5 |
| K7-18 Registro de suscriptores y barrido | N6 |
| K7-19 Diagrama D5 y valor del candado | N2, M11 |
| K7-20 Alternativas y riesgos | N7 |

**intermediate_zoom_out_report.md (Z8)**

| Hallazgo | Ítem |
| --- | --- |
| Z8-A e2e pierden eventos | B5 |
| Z8-B Tarea 10.4 incumplible | B7 |
| Z8-C Dependencias hacia adelante | M29 |
| Z8-D `ClockPort` duplicado sin contrato | M10 |
| Z8-E1 `POST /orders` `STAFF` | M14, P6, contradicción 5 |
| Z8-E2 `retry` | M14, P2 |
| Z8-E3 `GET /carts/:code` | M14, contradicción 6, S10 |
| Z8-E4 `overdueReservations` | M31 |
| Z8-F1 Idempotencia de «apartar par» | M17 |
| Z8-F2 Pedidos por clienta | M17 |
| Z8-F3 Vista sin datos personales | M17 |
| Z8-F4 Aviso de prórroga | M14 |
| Z8-F5 Espera tras 202 | M17 |
| Z8-G1 Motivo en `order.expired` | M18 |
| Z8-G2 Pago tardío exitoso | M18 |
| Z8-G3 Índice de la lista de pedidos | M18 |
| Z8-G4 Ligazón por `customerId` | M18 |
| Z8-G5 `freeze` en `RESERVING` | M14, P1 |
| Z8-G6 Vista de Despacho | N14, P5 |
| Z8-I Reglas sin tarea | M34, M10 |
| Tabla R:110 (caso abierto sin señal) | M18 |
| Tabla R:111 (prórroga sin aviso) | M14 |
| Tabla R:112 (tope solo `AGENT`, desvío sin marcar) | M7 |
| Tabla R:113 (pago tardío llega a `PAID`) | M25, P3 |
| Tabla R:387 (13.5 no dice cómo llegar a `EXPIRED`) | B5 |
| Tabla R:389 (contrato de `ClockPort`) | M10 |
| Resumen «0 Blocker» | Contradicción 7 |

**implementation_readiness_report.md (R9)**

| Hallazgo | Ítem |
| --- | --- |
| R9-B1 Tarea 4.4 | B4 |
| R9-B2 `holder_ref`, `line_no`, vencimiento | B3 |
| R9-B3 Registro en `InventoryModule` | M33 |
| R9-B4 `trust proxy` | B7 |
| R9-B5 Infraestructura e2e | B5 |
| R9-B6 Firmas faltantes | M9 |
| R9-B7 TTL y topes | M9 |
| R9-B8 Tarea 2.1 y lint | B6 |
| R9-M1 El hook no corre e2e | M27 |
| R9-M2 Tareas grandes | M28 |
| R9-M3 Dependencias hacia adelante | M29 |
| R9-M4 9.1 y 9.2 | M30 |
| R9-M5 5.2 rompe pruebas | M31 |
| R9-M6 `failed()` no transaccional | M32 |
| R9-M7 10.4 y throttler | M11 |
| R9-M8 Piezas sin tarea | M34 |
| R9-M9 Escenarios sin tarea | M21 |
| R9-M10 Verificaciones que no fallan | M35, M19 |
| R9-M11 Tarea 1.3 | M36 |
| R9-M12 Tarea 1.1 `down` | M37 |
| R9-N1 a R9-N8 (línea 3, etiquetas, 8.1, 13.4, 9.4, `import type`, rutas de archivo, 14.4) | N17 |

**code_claims_report.md (CC)**

| Hallazgo | Ítem |
| --- | --- |
| CC-1 Registrar al arrancar no basta en e2e | B5 |
| CC-2 Vuelta atrás más débil que el fallo real | M8 |
| CC-3 «Publicado» duplicado | M16 |
| CC-4 Lista de piezas incompleta | N12 |
| CC-5 Valores sin fijar (candado, `TRUST_PROXY`, `NestExpressApplication`, throttler, `DROP NOT NULL`) | M11, M37 |
| CC-6 Dos conexiones con el pool por defecto | M5 |
| CC-7 `max-lines-per-function` | N13 |
| CC-8 Importación entre módulos | N13 |
| CC-9 Tabla de capas: `EventOutbox` en `application` | M6 |
| CC filas 50 y 58 (desmentidas en parte) | B5, M8 |

**specs_consistency_report.md (SP)**

| Hallazgo | Ítem |
| --- | --- |
| SP-1 Barrido de 100 | M2 |
| SP-2 Tope eludible | M7 |
| SP-3 `SALE` desactivado contra `movement-types` | M22 |
| SP-4 Eventos sin número de orden | M22 |
| SP-5 Reintentar sin regla de espera | M12 |
| SP-6 Etiquetas contra literales | M23 |
| SP-7 Vender activa vencida | M20 |
| SP-8 Huecos del design (`D:159`/`D:167`, transacción) | M4, N4 |
| SP-9 `ClockPort` sin contrato | M10 |
| SP-10 dQ debilita requisito | M24 |
| SP-11 Afirmaciones vigentes falsas | M22 |
| SP-12 Pago tardío en el spec | M25, B1 |
| SP-13 Suscriptores y eventos sin spec | M21 |
| SP-14 Escenarios de cart-codes | M21 |
| SP-15 Redacción no comprobable | M26 |
| SP-16 Filas sin escenario, OL:80 | M21 |
| SP-17 Configuración de duraciones (Minor) | N16 |
| SP-18 Reintentar borra el pago (Minor) | M15 |
| SP-19 Congelar se lee mal (Minor) | N16 |
| SP-20 «Correlativo» (Minor) | N16 |
| SP-21 Despacho con teléfono (Minor) | N14 |
| SP-22 `trust proxy` y login (Minor) | M11 |
| SP-23 Purga (Minor) | N15 |
| SP-24 Crear sin carrito no idempotente (Minor) | M17 |
| SP-25 Ajuste bajo lo reservado (Minor) | N16 |
| SP-26 `RELEASE` agotado sin indicador (Minor) | M2 |
| SP-27 Fila de cierre previo y `type_code` (Minor) | B3, M37 |
| SP-28 Orden de bloqueo del congelamiento (Minor) | N16 |
| SP-29 Lectura de carrito con más campos (Minor) | N16 |
| SP-30 customer-registry (Minor) | N16 |
| SP-31 Prerrequisitos de escenarios (Minor) | M26 |
| SP-32 Alternativas faltantes (Minor) | N7 |
| SP-33 Los deltas no abren igual (Nit) | S10 |
| SP-34 «MUST NOT cambiar nada» con excepciones (Nit) | M13 |
| SP-35 401 contra 403 (Nit) | N16 |
| SP-36 Redundancia en el congelamiento (Nit) | M20 |
| SP-37 Estados y carga incompletos (Nit) | N16 |
| SP-38 Purpose de E:5 (Nit) | M22 |
| SP-39 dW:4 solo Atención (Nit) | N16 |
| SP, tabla de la sección 2 (comportamiento sin spec) | M21 |
| SP, tabla de la sección 3 (vigentes falsos) | M22 |
| SP, puerta punto 6 (parcial) | M25 |
| SP, puerta punto 8 (falta) | M10 |

---

## 10. Hallazgos equivocados o que no aplican

- **C6-15** («`D:8` dice cuatro piezas y enumera cinco»): **equivocado.** La cuarta pieza es `TypeOrmStockCommandsRepository`, con sus dos métodos `existing()` y `findById()`, así que son cuatro. CC fila 10 confirma que la lista es correcta en número, aunque se queda corta en alcance (N12).
- **Z5-12** (puertos que podrían ser funciones): **no aplica como cambio.** El propio hallazgo concluye «se pueden dejar»: un contrato por puerto es regla del proyecto (`openspec/config.yaml`).
- **Z5-10** (quitar `REJECTED`): **no se adopta.** R:384 y OL:34-36 necesitan distinguir «no se pudo apartar» de «lo canceló una persona», y lo usa la prueba 13.1.
- **Z5-9b** (`ref` directo en `POST /orders` sobra): **no se adopta.** Los pedidos que entran por el chat desde el Live, sin pasar por la tienda (R:92), solo tienen el `ref` directo.
- **Z8-E3** (quitar `GET /carts/:code`): **no se adopta.** Con el interruptor global (R:129), una persona atiende el chat y tiene que leer el código.
- **Z8-E1** (quitar `POST /orders` `STAFF`): **depende de P6.** Las e2e de la puerta y el pedido por llamada lo usan.
- **SP-33** (los deltas no abren igual): **no aplica.** Es el formato de OpenSpec: los deltas MODIFIED no llevan `## Purpose`. `openspec validate --all` lo confirma en la tarea 14.3.
- **Z5-4**, afirmación de que «50 confirmaciones simultáneas» agotan el pool: **exagerada.** La puerta lanza 50 creaciones (13.1), no 50 confirmaciones. Confirmar a la vez solo se prueba con 2 (13.5). El riesgo de M5 sigue en pie para la operación real.
- **R9-B3, R9-B6 y R9-B7 como Blocker:** **severidad bajada a Major.** El hook pasa igual, y las tareas posteriores leen el código ya confirmado (ver la sección 3).
- **Z8, «0 Blocker»:** sus hallazgos A y B son Blocker para ejecutar las tareas (B5 y B7). La diferencia es de alcance y no de hecho.
- **K7-5**, cifras del pool (`max = 10`, espera sin límite): **no verificadas** en esta síntesis. No es que estén mal: `pg-pool` está en `node_modules/.pnpm`. El ítem se mantiene con confianza media.
- **Hallazgos que piden revertir una decisión del dueño:** ninguno. Los recortes que propone esta síntesis (congelar a mano, prórroga, reintento, `order.release_requested`) caen todos en la lista de lo que está abierto a cambio.
