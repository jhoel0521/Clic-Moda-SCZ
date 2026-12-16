# Resolución de la ronda 1

Informe: `consolidated_review_report.md` de esta carpeta. Planes corregidos: `openspec/changes/paid-order-hold/` (POH) y `openspec/changes/order-delivery/` (OD).

Estado al cerrar: **0 bloqueantes, 0 mayores y 0 menores abiertos.** `openspec validate paid-order-hold --strict` y `openspec validate order-delivery --strict` pasan sin errores. Ningún requisito llega a 500 caracteres. Las únicas notas del validador son informativas: los specs base de `admin-orders`, `order-desk`, `web-checkout`, `shop-checkout`, `shop-account-pages` y `customer-order-history` todavía no existen, porque `web-order-flow` y `customer-accounts` no están archivados.

Las decisiones de esta ronda son de diseño. Ninguna se atribuye al dueño; las que él tiene que confirmar están en «Open Questions» de cada `design.md`.

## Conteo

| Plan | Bloqueantes | Mayores | Menores | Resueltos | Descartados con prueba |
|---|---|---|---|---|---|
| POH | 3 | 9 | 19 | 31 | 0 |
| OD | 1 | 7 | 20 | 28 | 0 |

POH-m7 cuenta como resuelto: se corrigió el `env` de la tarea, y la parte de `TRUST_PROXY` resultó falsa (prueba abajo).

## Partes falsas o resueltas de otra forma, con su prueba

- **POH-m7, la parte de `TRUST_PROXY`.** El informe dice que `public-orders-concurrency.e2e-spec.ts:15` usa `TRUST_PROXY: 'loopback'`. No es así: la línea es `startApp({ env: { WEB_ORDER_LIMIT: '1000' } })`, y la prueba usa teléfonos distintos, no IP distintas. POH 4.1 copia ese `env` y usa teléfonos distintos.
- **POH-m10 y POH-m12, «renombrar el escenario».** El validador exige que un bloque MODIFIED conserve todos los nombres de escenario del requisito del spec principal (`openspec/specs/order-lifecycle/spec.md`, `openspec/specs/stock-reservations/spec.md`); si falta uno, `openspec validate --strict` da error. Por eso «Partial sale then late payment» y «Frozen reservation past its hold» conservan el nombre con el contenido reescrito, y lo nuevo va en escenarios aparte: «A late sale cannot follow a cancellation» y SR «Frozen reservations after the migration», bajo «A reservation expires on the server clock». La cobertura que se perdía queda en esos escenarios.

## Preguntas del informe (P-1 a P-8)

| Pregunta | Qué se hizo | Dónde |
|---|---|---|
| P-1 lectura de la puerta | Se mantiene la lectura acotada, escrita una sola vez: la tabla de tres casos de «Cómo se lee la tercera». Goals, Non-Goals y Risks remiten a esa tabla con los mismos casos. | POH `proposal.md`; `design.md` Goals, Non-Goals, Risks y «Open Questions» (para el dueño) |
| P-2 venta con reintentos agotados | La venta y la liberación tienen su propio presupuesto: 12 intentos con espera creciente y tope de 5 min, unos 13,5 min en total. Si se agota, el caso queda abierto y el aviso dice solo lo que se puede hacer. Sin botón nuevo. | POH `design.md` D7; SQ «Failures are retried without double application»; AO «Notice of each case»; tarea 2.4 |
| P-3 pago justo después del vencimiento | Sin cambios: con la reserva vencida, sigue el camino del pago tardío. | POH `design.md` Risks; `proposal.md` (nota de P-3) |
| P-4 dirección de entrega | La escribe el equipo; sin ella no se marca «Preparado»; Atención puede escribirla antes del pago. | OD `design.md` D2, D3 y «Open Questions»; DL «Delivery set before payment» |
| P-5 «Entregado» | Significa que la clienta, o quien recibe, ya tiene el pedido, también a domicilio. Lo dicen el requisito, el diálogo y la página de la clienta. | OD `design.md` Resumen y D8; DL «A paid order has a delivery step»; AO «Deliver with confirmation»; SK «Delivered» |
| P-6 pedidos pagados antes del despliegue | No hay instalación en producción ni pedidos reales. Se quitaron el paso 3 del «Migration Plan» y su riesgo, y el plan lo dice. | OD `design.md` D9 y «Migration Plan» |
| P-7 pedido pagado que no se puede entregar | Fuera de este change. Mientras tanto, la devolución se hace fuera del sistema y el Gerente corrige el inventario con `POST /inventory/commands`, que existe para Gerente y Despacho y que el panel usa desde «Inventario» (`CellPanel.tsx`). | OD `design.md` Non-Goals, Risks y «Open Questions»; `proposal.md` «Out of scope» |
| P-8 autoría de cada paso | Se guarda quién marcó cada paso; el panel muestra solo la hora. | OD `design.md` D1 y D8; AO «Each paid row shows how it is delivered», «Delivered row» |

## `paid-order-hold`

### Bloqueantes

| Hallazgo | Qué se cambió | Dónde |
|---|---|---|
| POH-B1 | Con `rg`, se listaron todos los usos de `freeze`, `frozenUntil`, `confirmHoldSeconds` y los casos de vencimiento de `FROZEN`. Se pusieron en la tarea que los rompe, con cada caso reescrito: `stock-command-processing.contract.ts` (`FROZEN` da `NOT_DUE`, el par `['FROZEN','EXPIRE']`, la siembra con `frozenUntil`), `holder-reservations.use-cases.spec.ts`, `reservation-policy.spec.ts:237`, `stock-reservations-repository.contract.ts` (`findDue`, `overdueCount`, `freezeAll`) y los usos de `expireNow`. Una nota dice por qué la tarea no se parte. | `tasks.md` 2.2 (2.3 se queda con `settings`) |
| POH-B2 | Se describe `OrderDetail.tsx` como es hoy: la fase empieza en `idle`; `send` da `confirming` con `IN_TRANSIT`; el sondeo pasa a `slow` a los 30 s; `Actions` se oculta en `confirming` y `slow`; `recover` convierte cualquier 409 en un texto genérico. Cambios: `inTransit = IN_TRANSIT && !isHeldSale`; el sondeo se asienta con `isHeldSale`; `Actions` se oculta solo en `sending` y `confirming`; al abrir un `CONFIRMING` sin caso se ve solo la insignia de hoy. Se agregó la prueba «el caso aparece mientras confirma». | `design.md` «Estado verificado» y D5; AO «Confirming order without a case» y «The case appears while confirming»; `tasks.md` 5.2 |
| POH-B3 | `ARCHITECTURE.md` entra en 2.3. El `rg` se acota a `services/api/src`, `.env.example` y `ARCHITECTURE.md`, y `test/config.e2e-spec.ts` queda como única coincidencia permitida. La nota del índice borrado de `docs/database.dbml` va en 2.1. | `tasks.md` 2.1 y 2.3 |

### Mayores

| Hallazgo | Qué se cambió | Dónde |
|---|---|---|
| POH-M1 | Se recuperaron «responde 200», «publica `order.attention_required`» y «El motivo de vencimiento se conserva». El texto queda por debajo de 500 caracteres. | OL «An order can be cancelled» |
| POH-M2 | MODIFIED de «The caller learns the outcome in the same request» y de «The order response carries its full state»: «Frozen reservation on an active line» dice `frozenUntil` nulo y `saleFailed`/`salePending` falsos. | `specs/order-lifecycle` |
| POH-M3 | Cancelar un `CONFIRMING` solo vale cuando la venta ya no puede aplicarse. El dato es `salePending` en la lectura de reservas, un `EXISTS` sobre un `SELL` pendiente. Con un `SELL` en la cola, la respuesta es 409 `SALE_IN_PROGRESS` y el panel pide esperar. La carrera con un `order.payment_confirmed` tardío se cierra con `blockSales`: en una transacción, bajo el candado de la variante, ocupa las claves `SELL:<id>` con comandos `REJECTED`/`NOT_APPLICABLE`, o devuelve falso si alguna está pendiente. Así una venta tardía no puede seguir a la cancelación y el diálogo dice siempre la verdad. | `design.md` D4; OL «A confirming order is cancelled only when its sale cannot arrive»; SQ «The sales of an order being cancelled are blocked»; SR «A reservation's holder can read all its reservations»; tareas 1.3, 2.5, 2.6 y 3.2 |
| POH-M4 | La conciliación también recorre los pedidos cerrados (`CANCELLED`, `EXPIRED`, `REJECTED`) que tienen una línea `ACTIVE`. A los 120 s de cerrados, libera con `releaseAll`, que encola `RELEASE` y reabre un `RELEASE` agotado (`reopenExhausted`). El estado de la cola cuenta `ACTIVE` o `FROZEN` con un `RELEASE` agotado. La migración encola `RELEASE` para las `FROZEN` de pedidos ya cerrados. | `design.md` D6 (paso 4) y D8; OL «A closed order releases the pairs it still holds»; SQ «An exhausted release can be reopened» y «The queue status reports retained reservations»; tareas 1.4, 2.1, 2.6 y 3.3 |
| POH-M5 | Presupuesto propio para `SELL` y `RELEASE` (P-2). Los tres avisos dicen solo lo que se puede hacer; el de la venta agotada pide devolver el dinero y cancelar, sin prometer un reintento. Se revisó la convivencia con los 120 s y con el bloqueo de otros comandos de la misma variante. | `design.md` D7 y Risks; AO «Notice of each case»; tarea 2.4 |
| POH-M6 | `undoUntil(db, 'HoldPaidReservations1795200000001')`, con la clase fijada en la tarea. | `tasks.md` 2.1 |
| POH-M7 | `ConfirmDialog` suma la prop opcional `message`; el texto está solo en el spec; «Cancelar pedido» conserva la variante `secondary` (es destructiva). Si la prueba del diálogo no existe, la tarea la crea. | `design.md` D5; AO «An order is cancelled from the detail»; `tasks.md` 5.2 |
| POH-M8 | Cada escenario nuevo o modificado lo cita una tarea: los dos ADDED de pago tardío en 3.1; SR «EXPIRE in every state», «Sale of an overdue reservation not yet swept» y «Sale of a reservation frozen long ago» en 2.2; «Confirming with live reservations waits» en 1.1. | `tasks.md` |
| POH-M9 | Una sola lista de exclusiones, como tabla (caso, motivo, par, qué hace la persona), con `RESERVATION_TTL_SECONDS` nombrado. Goals dice «Cumplir la puerta con la lectura de `proposal.md`». La aprobación queda en «Open Questions» (P-1). | `proposal.md` «Cómo se lee la tercera»; `design.md` Goals, Non-Goals y «Open Questions» |

### Menores

| Hallazgo | Qué se cambió | Dónde |
|---|---|---|
| POH-m1 | Condición escrita: `paymentClaimedAt <= readAt - reservingTimeoutSeconds` y `attentionReason` nulo, con los bordes de 119 s (nada) y 120 s (caso). | `design.md` D3; tarea 1.2 |
| POH-m2 | Lista cerrada de archivos en 1.1 (los specs de conciliación, `order-confirm.spec.ts`, `reconcile-open-orders.use-case.spec.ts` y las tres e2e). | `tasks.md` 1.1 |
| POH-m3 | 1.5, la antigua 1.4, dice qué agrega: la matriz completa de estado, reserva y pago. | `tasks.md` 1.5 |
| POH-m4 | `FreezeHolderReservationsUseCase` pierde `settings` en el constructor. | `design.md` D1; tarea 2.2 |
| POH-m5 | Coma agregada. | `tasks.md` 3.1 |
| POH-m6 | «Verifica» de 2.2 y 3.1 corre en serie `order-failures`, `order-reconcile-first`, `order-lost-notices`, `order-preclose` y `orders-settle`. | `tasks.md` 2.2 y 3.1 |
| POH-m7 | `env` fijado a `{ WEB_ORDER_LIMIT: '1000' }`, con teléfonos distintos. La parte de `TRUST_PROXY` es falsa (ver arriba). | `tasks.md` 4.1 |
| POH-m8 | Nota: el carril del panel no se despliega antes que la API. | `tasks.md`, encabezado y 5.1 |
| POH-m9 | Nota: entre 1.1 y 2.3 no se despliega por separado. | `tasks.md`; `design.md` «Migration Plan» |
| POH-m10 | Ver «Hallazgos falsos o resueltos de otra forma». Contenido reescrito («no hay pago tardío…») y el escenario nuevo «A late sale cannot follow a cancellation». | OL |
| POH-m11 | El texto suma «o, si está `RESERVED`, para pasar a `CONFIRMING`». | OL «An order with the payment noted keeps its pairs» |
| POH-m12 | «No pair of a paid order…» describe su setup completo. Lo de la migración va en el escenario nuevo SR «Frozen reservations after the migration», bajo «A reservation expires on the server clock». | OL; SR |
| POH-m13 | Glosario corto en el proposal. Se usa «evento» para el sistema y «aviso» para el panel, «el rol Atención» y «la pestaña «Atención»». El requisito AO se llama «An order with the payment noted and no sale applied stands out». | `proposal.md`; specs |
| POH-m14 | Textos partidos en oraciones cortas, con «inventario» y sin «entregues». `ATTENTION_TEXT.SALE_NOT_APPLIED` pasa a «La venta no se descontó del inventario», y la tarea lo dice. | AO; `design.md` D5; tarea 5.1 |
| POH-m15 | Fuera del alcance, como Non-Goal: la puerta se cumple con la pestaña «Atención». | `design.md` Non-Goals |
| POH-m16 | `reservationsToHold` se define una vez, en `order-hold.ts`. `isHeldSale` está definido. El «Por qué» va junto al texto que explica. | `design.md` D3 y D5 |
| POH-m17 | Las pruebas viven solo en tasks y los textos solo en el spec; el design remite a ellos. | `design.md`; `tasks.md` |
| POH-m18 | 2.2 no se parte, y la tarea explica por qué: no compila por partes. 5.1 se partió en 5.1 (lib) y 5.2 (componentes). | `tasks.md` 2.2, 5.1 y 5.2 |
| POH-m19 | Sin «BREAKING». D1 suma las alternativas `'infinity'` y `freeze(now, until \| null)`. D5 deja cuatro ayudas (`isHeldSale`, `canCancel`, `orderNotice`, `detailNotice`), porque la lista no trae datos por línea. D6 aclara qué pasa con los `EXPIRED` viejos con `SALE_NOT_APPLIED`. | `proposal.md`; `design.md` D1, D5 y D6 |

## `order-delivery`

### Bloqueantes

| Hallazgo | Qué se cambió | Dónde |
|---|---|---|
| OD-B1 | Con `rg` se buscaron todos los literales y comparaciones exactas de `OrderResult`, `OrderContact`, `DeskFilter`, `DeskRow`, `ListOrdersQuery`, `AccountOrderRow`, las listas de claves y el `Order` del panel. Cada uno va en la tarea que lo rompe. **2.1:** `public-order.spec.ts:28-29` (`orderOf`), `get-order-contact.use-case.spec.ts:24`, `order-results-whitelist.spec.ts` (`PERSONAL_KEYS`), `orders-read-api.e2e-spec.ts` (`contactOf` :47 y :77, `TOP_LEVEL` :99 y :125) y `orders-create-validation-api.e2e-spec.ts:200`. Estas dos e2e se mueven a 2.1, porque fallan cuando `toOrderResponse` copia los campos y no en 2.4. OL «Dispatch reads a paid order», que vive en `orders-read-api.e2e-spec.ts`, también pasa a 2.1; 2.4 solo cita los escenarios de `orders-payment-api.e2e-spec.ts`, que sí lista. **3.1:** `order-desk.reader.contract.ts:69` (`listAll`) y `list-orders.use-case.spec.ts:41`. **3.2:** `list-orders.use-case.spec.ts:34` y `:129`. **3.3:** `public-order.spec.ts:7, 14 y 119`, `account-orders.use-cases.spec.ts:14 y 56`, `in-memory-account-orders.reader.ts:41` y `public-orders-api.e2e-spec.ts` (`ALLOWED`). **6.1:** `apps/admin/src/lib/orders.test.ts:34 y 168` y `OrdersBoard.test.tsx:26-38`, para que pase `astro check`. Lo que cambia de comportamiento en el panel también se buscó: `OrdersBoard.test.tsx:66 y 151` siguen pasando (6.2); el título de `OrderDetail.test.tsx:194` (6.4) y el de `e2e/pedidos.spec.ts:82` (6.5) dejan de decir «sin acciones», porque Despacho ahora tiene la acción del bloque. Los `PublicOrder` de las pruebas de la tienda no se rompen, porque el campo es opcional. Una regla del encabezado obliga a parar si aparece otro. | `tasks.md` 2.1, 3.1, 3.2, 3.3 y 6.1; encabezado |

### Mayores

| Hallazgo | Qué se cambió | Dónde |
|---|---|---|
| OD-M1 | `UPDATE_ORDER` y `updateParams` suman `delivery_mode` y las seis columnas; `orderParams` sale de la tarea. El contrato suma el caso «`PICKUP` → `DELIVERY` con dirección», y el pedido `PAID` del caso de los seis campos es a domicilio. Esos dos casos van en 1.4: `modify` recibe la entidad y sus props son privados, así que sin `markPrepared` y `setDelivery` el contrato no puede guardarlos. 1.3 prueba solo la lectura. | `design.md` «Estado verificado» y Anexo B; `tasks.md` 1.3 y 1.4 |
| OD-M2 | Los dos casos de uso responden como `GetOrderUseCase`: después del `modify` leen `listByHolder`. Escenario nuevo «Delivery set before payment»: las líneas traen `reservationStatus` y `expiresAt`. | `design.md` D3; DL; tareas 2.2 y 2.3 |
| OD-M3 | Las listas están en `public-order.spec.ts`: `deliveryStatus` va en `ALLOWED_ORDER` y los cinco campos privados en `FORBIDDEN_MORE`. `deliveryAddress` va en `PERSONAL_KEYS`, en 2.1. También `account-orders.use-cases.spec.ts` y `public-orders-api.e2e-spec.ts`. | `design.md` D6; tareas 2.1 y 3.3 |
| OD-M4 | La condición se escribe con un literal que sale de un mapa fijo por el valor validado, sin parámetro nuevo; la búsqueda sigue en `$3`. `PAGE_IDS(where, orderBy, limit, offset)`. `ROWS`, `DeskDbRow` y `toRow` suman `paid_at`, `delivery_status` y `delivery_address`. Escenario nuevo OD «Step and search together». | `design.md` D5; tarea 3.1 |
| OD-M5 | Con texto de búsqueda, el panel no manda `delivery` ni marca un filtro. Escenario AO «Dispatch searches a delivered order», probado en 6.2. | AO «The Paid tab is the dispatch list»; `design.md` D8; tarea 6.2 |
| OD-M6 | Se quitaron el paso 3 del «Migration Plan» y el riesgo de los pedidos viejos (P-6). | `design.md` D9 y «Migration Plan» |
| OD-M7 | `apps/admin/e2e/support/session.ts` entra en 6.5 con `createWebOrder(sku, phone, deliveryMode = 'PICKUP')`. La regla del encabezado obliga a leer primero un archivo con cambios de otro carril. | `tasks.md` 6.5 y encabezado |

### Menores

| Hallazgo | Qué se cambió | Dónde |
|---|---|---|
| OD-m1 | «por preparar y preparados, del pago más antiguo al más nuevo; entregados, de la entrega más reciente a la más antigua». | `proposal.md` |
| OD-m2 | `receiverName`: `recipientName`, si no el nombre de la clienta, si no «la clienta». Escenario AO «Receiver named in the dialog». | `design.md` D8; AO; tarea 6.1 |
| OD-m3 | `toListed` está en `list-orders.use-case.ts`; `desk.dtos.ts` solo tiene tipos. | `design.md` «Estado verificado», D5 y Anexo A |
| OD-m4 | `deliveryStatus?` es opcional, y `orderStatusText` resuelve `?? 'PENDING'`, probado en `order-status.test.ts`. Escenario SK «Paid order without the step». | `design.md` D7; SK; tarea 5.1 |
| OD-m5 | `in-memory-orders-store.ts` sale de 1.3 y del Anexo A: el fake copia con `Order.restore(order.snapshot())`. | `tasks.md` 1.3; `design.md` |
| OD-m6 | «Responde con `this.respond(order)`, que ya existe», con los decoradores de cada ruta escritos, como `cancel`. | `design.md` D4; tarea 2.4 |
| OD-m7 | `test/docs/dbml.e2e-spec.ts` está en «Verifica» de OD 1.1 y de POH 2.1. | `tasks.md` de los dos |
| OD-m8 | `ui.tsx` suma `TextAreaField`, dentro de la tarea 6.3. Los radios se escriben en `DeliveryBlock`, en un `fieldset`. El diálogo conserva «Enviando…» y los botones del bloque dicen «Guardando…». | `design.md` D8; tarea 6.3 |
| OD-m9 | `services/api/ARCHITECTURE.md` entra en el Anexo A y en la tarea 2.4. | `design.md`; `tasks.md` 2.4 |
| OD-m10 | Lo verificable de D8 pasa a escenarios AO: foco y anuncio en «Prepare from the phone»; «Dialog closed without marking»; «Edit after someone delivered» (un 409 en palabras y una nueva lectura); «Delivery block before payment»; «Dispatch screen on a phone» (44 px y 8 px). D8 deja solo el cómo. | AO; `design.md` D8 |
| OD-m11 | El requisito dice 422 con otro modo, que vale antes del pago y que de recojo ignora la dirección. Escenarios «Delivery set before payment» y «Pickup ignores the address». | DL «The delivery mode and address are set by staff» |
| OD-m12 | Escenario «Prepared after delivered». | DL |
| OD-m13 | El MODIFIED dice «ve solo la pestaña «Pagados»» y conserva el nombre «Dispatch opens Orders» con ese contenido. El escenario del ADDED pasa a «Dispatch lands on orders to prepare». En POH, «Cancelar pedido como única acción que cambia el estado del pedido». | AO de OD y de POH |
| OD-m14 | Escenario DL «Dispatch on an unpaid order» (404 en las tres rutas), y el requisito lo dice. | DL; tareas 2.2 y 2.4 |
| OD-m15 | Tres CHECK más (`CK_orders_delivery_prepared`, `CK_orders_delivery_delivered`, `CK_orders_delivery_ready_address`) y cinco casos en «The database keeps the rule». | `design.md` D1; DL; tarea 1.1 |
| OD-m16 | Se permite cambiar la modalidad hasta «Entregado», con un riesgo escrito: la página de la clienta cambia sin aviso y el equipo se lo dice en el chat. | `design.md` Risks |
| OD-m17 | Un término por concepto. Modalidad: «Recojo en el showroom», como ya dicen la tienda y el panel, y el glosario de `.ux/standard/users.md` se ajusta en 5.1 con su entrada en el CHANGELOG, en la versión siguiente a la última del archivo. Filtros: «Por preparar», «Preparados», «Entregados». Dato: «Dirección de entrega». | `design.md` D8; AO; tarea 5.1 |
| OD-m18 | Non-Goal, riesgo y pregunta abierta, con el arreglo de mientras tanto (P-7). | `design.md`; `proposal.md` |
| OD-m19 | Cada punto se decide en una frase. Se guarda la persona (P-8). Se quita el índice `IDX_orders_paid_delivery`. Se conserva `DeliveryAddress` como objeto de valor, para que `setDelivery` reciba un tipo ya validado. D5 escribe dos alternativas descartadas. «Avisar por WhatsApp» y resaltar un pedido viejo quedan como Non-Goals. | `design.md` D1, D2, D5 y Non-Goals |
| OD-m20 | La dependencia de POH es por el orden de las migraciones y por la prop `message`. «Workflow follow-up» de los dos planes actualiza el roadmap (también «estados» → paso de entrega). 3.1 se partió en 3.1 (lector) y 3.2 (caso de uso y ruta), y 6.3 en 6.3 (bloque) y 6.4 (detalle). | `proposal.md` Impact de los dos; `tasks.md` de los dos |

## Fuera de estos planes

- `services/api/test/orders/web-source-migration.e2e-spec.ts:47-50` deshace con `undoLastMigration()`. Desde `1795100000001-CreateCustomerAccounts` ya no deshace la suya, así que la pasada completa de e2e puede fallar ahí. No es de estos planes, y el archivo no tiene cambios sin guardar. POH 6.1 y OD 7.1 lo nombran como falla conocida, para que no detenga la tarea.
- POH `proposal.md`: la fila de la puerta que cita el panel apunta a 4.1, 5.1 y 5.2, después de partir 5.1.
