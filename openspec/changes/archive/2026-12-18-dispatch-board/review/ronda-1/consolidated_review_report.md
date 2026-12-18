# Revisión consolidada, ronda 1: `dispatch-board`

- **Qué se revisó:** `openspec/changes/dispatch-board/` (`proposal.md`, `design.md`, `tasks.md` y las 8 specs), sin commit.
- **Rama y fecha:** `dev`, 2026-12-17. **Revisores:** 17, todos terminaron.
- **Método:** cada mayor lo comprobé en el plan o en el código; lo que no se puede comprobar leyendo va al final.

## Resumen

- El fondo se sostiene: el paso aparte del estado, una transacción por cambio, el cierre como paso y el ingreso por cola.
- La reversa de la migración falla siempre con un pedido cerrado desde «por preparar»; la propia tarea 2.1 la hace fallar. Es el único bloqueante.
- Faltan contratos que hoy hay que adivinar: los CHECK, el JSON, `PUT delivery` y cómo ingresa el par devuelto.
- El teléfono necesita una sola regla para altura, menú, barra y mensaje, y una tabla de nombres.
- **Conteo sin duplicados:** 1 bloqueante, 33 mayores y 9 menores (43 hallazgos). De los 122 en bruto se descartan 11.

## Revisores

| # | Foco | No leyó (según él) |
|---|---|---|
| 01 | Dominio | Specs DB, DK, CB, SC, SAP |
| 02 | Base de datos | Specs OL, AO, CB, SC, SAP |
| 03 | Rutas y roles | AO, CB, SC, SAP; DB desde la línea 80 |
| 04 | Devolución e inventario | 6 specs; AO en parte; `test/inventory` |
| 05 | Tablero | Las 7 specs que no son DB |
| 06 | Página del pedido | Specs salvo AO y DB |
| 07 | Tienda | DB, AO, DK, OL, CB; OD en parte |
| 08 | Fallas y concurrencia | CB, OL, SAP |
| 09 | Seguridad y privacidad | Todo leído; `delete-account` en parte |
| 10 | Día real | `tasks.md`, CB, SAP; sin código |
| 11 | Celular | `proposal.md`, DK, OL, SC, SAP |
| 12 | Orden de tareas | DB desde la línea 121; OD y AO por búsqueda; el resto |
| 13 | Pruebas | `design.md` salvo D5 y D13; `proposal.md` |
| 14 | Lectura ingenua | Todo leído; sin código, por su foco |
| 15 | Estructura de specs | Todo leído |
| 16 | Alcance | Specs, solo los títulos |
| 17 | Experiencia | OL, SAP |

## Hallazgos

### Bloqueante

**DB-01. La reversa falla con un pedido cerrado desde «por preparar»** *(sube a bloqueante: la «Comprueba» de 2.1 crea ese caso y baja, así que falla siempre; en producción la vuelta atrás queda cortada)*
- **Dónde:** `design.md:154`; `tasks.md:45`.
- **Qué falla:** `RETURNED` pasa a `DELIVERED`, pero el CHECK viejo exige `prepared_at` y `prepared_by` fuera de `PENDING`. Un cierre desde `PENDING` («Pair never found», `order-delivery/spec.md:235`) no los tiene.
- **Prueba:** `1795200000002-AddOrderDelivery.ts:20`.
- **Arreglo:** `design.md:154` describe la reversa en este orden:
  1. Quita los CHECK nuevos.
  2. `TERMINAL` pasa a `DELIVERY` con `delivery_address` «Terminal · <ciudad>».
  3. `SENT` pasa a `PREPARED`.
  4. `RETURNED` pasa a `DELIVERED` con `delivered_*` = `returned_*`, y `prepared_*` = `returned_*` si faltaban. «Sin dirección» solo si es `DELIVERY` sin dirección.
  5. Restaura, con su nombre y su texto original, los seis CHECK de `1795200000002` y `CK_orders_delivery_mode` (`CreateOrders.ts:38`).
  6. Borra columnas, índice y tabla.
- **También:** en `design.md` y en `docs/operacion.md` (10.1): «En la versión anterior un cerrado con devolución se ve "Entregado": anota sus códigos antes de revertir». La «Comprueba» de 2.1 suma: «un `RETURNED` cerrado desde `PENDING` baja y vuelve a subir».
- **Revisores:** 01, 02, 08.

### Mayores

**DB-02. D7 no escribe los CHECK, el índice, los tipos ni la tabla del historial**
- **Dónde:** `design.md:148-152`. **Prueba:** `1795200000002-AddOrderDelivery.ts:13-24`. Hay que reescribir tres CHECK que hoy rechazan `TERMINAL` y `RETURNED`; si quedan muy estrictos, fallan los domicilios entregados antes del cambio.
- **Arreglo:** pegar en D7 esta tabla, con los nombres de hoy:
  - `CK_orders_delivery_mode`: `IN ('DELIVERY','PICKUP','TERMINAL')`. `CK_orders_delivery_status`: los 5 pasos. `_paid`, `_delivered` y `_address` no cambian.
  - `_prepared`: `delivery_status IN ('PENDING','RETURNED') OR (prepared_at IS NOT NULL AND prepared_by IS NOT NULL)`.
  - `_ready_address`: `delivery_status IN ('PENDING','RETURNED') OR delivery_mode <> 'DELIVERY' OR delivery_address IS NOT NULL`.
  - Nuevo `_sent`: `delivery_status <> 'SENT' OR (delivery_mode <> 'PICKUP' AND sent_at IS NOT NULL AND sent_by IS NOT NULL)`.
  - Nuevo `_terminal`: `(delivery_mode = 'TERMINAL') = (delivery_city IS NOT NULL)`. Nuevo `_pickup_at`: `pickup_at IS NULL OR delivery_mode = 'PICKUP'`.
  - Nuevo `_tracking`: `tracking IS NULL OR (delivery_mode <> 'PICKUP' AND delivery_status IN ('SENT','DELIVERED','RETURNED'))`.
  - Nuevo `_problem`: los cuatro `problem_*` nulos juntos; `kind` entre sus 4 valores; nota obligatoria con `OTHER`; solo en `PENDING`, `PREPARED` o `SENT`.
  - Nuevo `_returned`: `returned_at`, `returned_by`, `return_reason` y `returned_lines` existen si y solo si el paso es `RETURNED`; motivo entre sus 5 valores; nota obligatoria con `OTHER`.
  - Columnas: `problem_kind varchar(12)`, `return_reason varchar(20)` y la nueva `returned_lines smallint[]` (la usan DB-06, DB-09 y DB-37).
  - Historial: `order_delivery_log` con `kind varchar(20)`, `detail varchar(340)`, `done_by uuid NOT NULL` sin clave foránea (`by` es palabra reservada) y `done_at`. Índice `(order_id, done_at, id)`; el lector ordena `done_at DESC, id DESC`.
  - Índice parcial: `IDX_orders_dispatch_open ON orders (paid_at DESC, number DESC) WHERE status='PAID' AND delivery_status IN ('PENDING','PREPARED','SENT')`.
  - Regla en D1: al volver a `PREPARED` o a `PENDING` se borra el seguimiento. Si no, `_tracking` rechaza un domicilio de antes del cambio que tenga guía y vuelva desde `DELIVERED`.
- **Revisores:** 02, 01.

**DB-03. El cierre no dice qué deja del seguimiento, de la salida ni del problema**
- **Dónde:** `design.md:68`; `order-delivery/spec.md:232`. Quien escriba `returnChange` decide a ciegas, y el CHECK del seguimiento puede rechazar el cierre de un pedido en camino.
- **Arreglo:** en D1: «`returnChange` conserva `prepared_*`, `sent_*` y `tracking`; borra `problem_*` y, si había problema, anota `PROBLEM_SOLVED` antes de `RETURNED`». En OD, escenario nuevo «Closed from the road»: un `SENT` con guía se cierra, conserva la guía y queda sin problema.
- **Revisores:** 01.

**DB-04. Cerrar un pedido en camino suma al stock un par que no está en el showroom**
- **Dónde:** `order-delivery/spec.md:232,251`; `admin-orders/spec.md:218`; `design.md:281`. **Prueba:** el ingreso es inmediato (`design.md:134-138`) y `RETURNED` no se deshace.
- **Arreglo:**
  - OD: «Con el pedido `SENT`, `restockLines` MUST ir vacía; si no, 422 en `restockLines`». Escenario nuevo «Closed on the road with pairs».
  - AO: en camino, la ventana no muestra casillas y dice «Con el pedido en camino no se marcan pares. Si el par vuelve, vuelve el pedido a Listo y ciérralo desde ahí».
  - D14, fila «Devuelve después de recibirlo»: «Volver a Listo cuando el par esté en el showroom (dos pasos a domicilio o por terminal) y cerrar marcándolo».
  - No se adopta la nota obligatoria con más motivos (09): rompería «Pair never found».
- **Revisores:** 09, 10.

**DB-05. No se dice cómo ingresa un par con la variante apagada ni cómo llega el evento**
- **Dónde:** `design.md:134-140`; tareas 4.1 y 4.2. **Prueba:** `enqueue-stock-command.use-case.ts:62,81-85` lanza `VariantInactiveError` siempre y `resolveType` es privado; `order-event.reader.ts:15` exige `reservationId`; `order-events.subscriber.ts:63` siempre encola reservas.
- **Arreglo:**
  - 4.1: «`EnqueueOrderReturnUseCase` inyecta `STOCK_COMMANDS_REPOSITORY`, `MOVEMENT_TYPES_REPOSITORY` y `CLOCK`, sin `VARIANT_LOOKUP`. Usa `CUSTOMER_RETURN` si existe y está activo; si no, `RECEIVE`. Arma `StockCommand.accept` con `Quantity.positive(units)`, `Reason` «Devolución pedido N» y la clave `order-return:<orderId>:<lineNo>`. Solo captura `IdempotencyConflictError`». Comprobar que la clave cabe en `IdempotencyKey`.
  - 4.2: «`OrderEventView` suma `RETURNED` `{orderId, number, returnedBy, lines:{lineNo, variantId, units}[]}`; `handle` llama a `EnqueueOrderReturnUseCase`, no al encolado de reservas».
  - «Comprueba» suma: una línea de 2 pares (un comando de 2), una línea encolada con la otra fallando, y un comando `REJECTED`.
- **Revisores:** 04.

**DB-06. Si el ingreso falla para siempre, nadie se entera**
- **Dónde:** D6, D14, tareas 4.x. La entrega del evento puede quedar en `needs_review`, que solo se ve por la API. Un `RECEIVE` puede quedar `REJECTED`, y su clave se da por buena. En los dos casos el pedido queda cerrado sin el par.
- **Prueba:** `review-event-deliveries.use-cases.ts:13`; `typeorm-stock-commands.repository.ts:59-69`; `delivery-policy.ts:16`.
- **Arreglo:**
  - **Puerto nuevo de `orders`:** `ReturnRestockPort.statusOf(orderId)` en `application/ports/`, implementado por `SqlReturnRestock`. Lee `stock_commands` por la clave `order-return:<id>:<n>`, igual que `SqlShelfLocations` lee `stock_levels`, así que `orders` no importa `inventory`.
  - **Dónde se anota:** una fila en la tabla de D3 y una tarea nueva 2.6 con el puerto, la clase SQL, el falso, el contrato y su e2e en `test/orders/`.
  - **Quién lo usa:** `DescribeStaffOrderUseCase` (DB-10), solo con un pedido `RETURNED`. Por cada `lineNo` de `returned_lines`, la respuesta trae `restock: [{lineNo, state: 'APPLIED'|'PENDING'|'FAILED'}]`. `FAILED` es `REJECTED`, o el comando falta 10 minutos después de `returned_at`.
  - **Página:** dice por par «Volvió a Inventario», «Registrándose…» o «No volvió a Inventario. Regístralo como Devolución de cliente». Un `REJECTED` no se reintenta solo.
  - **`docs/operacion.md`:** «No cuentes un modelo mientras su par diga "Registrándose…"».
  - **Alternativa descartada:** que el panel lea una ruta de inventario por clave. Pide una ruta nueva, sus roles y la lista del proxy.
- **Revisores:** 04.

**DB-07. «Deshacer» o «Reintentar» tarde deshacen el trabajo de otra persona**
- **Dónde:** `design.md:73`; `order-delivery/spec.md:141-162`. Se pierde el «Deshacer» de A, B vuelve a marcar «Listo» y A reintenta: el pedido vuelve a `PENDING` con el par empacado. **Prueba:** `order-delivery.ts:26-30` decide solo por el estado.
- **Arreglo:**
  - `POST step-back {from, at}`, con `at` = la hora del paso `from` tal como se leyó. La firma queda `stepBackChange(props, from, at, by, now)`.
  - Reglas: en `from` con esa hora, vuelve; ya en el anterior, `SAME`; si no, `CONFLICT`; `at` ausente o inválida, 422 en `at`.
  - OD, escenario nuevo «Retry after someone redid the step»: 409 y sigue `PREPARED`. El tablero, la página y el lote de terminal mandan `at` (DB-30).
  - Risks: «Reintentar un paso hacia adelante después de que otra persona lo deshizo lo hace otra vez; queda en el historial».
- **Revisores:** 08, 14.

**DB-08. El orden de comprobaciones de D1 deja huecos y da dos respuestas a un caso**
- **Dónde:** `design.md:74`; `order-delivery/spec.md:127`. Un recojo `DELIVERED` con «salió» da 200 por «ya hecho» y 409 por «de recojo». **Prueba:** `order-delivery.ts:29-30`.
- **Arreglo:**
  - `design.md:74` pasa a este orden:
    1. No `PAID`, o `RETURNED`: `CONFLICT`.
    2. Paso que no existe en la modalidad (recojo con «salió»): `CONFLICT`.
    3. Ya hecho en el recorrido de su modalidad: `SAME`.
    4. No es el siguiente: `CONFLICT`.
    5. Problema abierto: `PROBLEM_OPEN`.
    6. Domicilio sin dirección al preparar: `ADDRESS_MISSING`.
    7. Cambia.
  - `spec.md:127` dice: «Sobre uno ya `SENT`, o ya `DELIVERED` a domicilio o por terminal, MUST responder 200».
  - 1.2 prueba una tabla: 3 modalidades × 5 pasos × 3 acciones, con y sin problema.
- **Revisores:** 01, 14.

**DB-09. El JSON del personal y del tablero se contradice y le faltan formas**
- **Dónde:** `design.md:130` contra `order-delivery/spec.md:110`; `dispatch-board/spec.md:33`; `tasks.md:8,68`. D5 mete nota, guía y problema en `contact`; la spec los pone en el pedido. El panel se escribe en paralelo y tendría que adivinar.
- **Arreglo:** una tabla en D5 que el panel usa como contrato.
  - **En `OrderResult`** (sin datos personales) van solo las horas y las personas de cada paso, `returnReason`, `returnedLines` y `pickupAt` (ISO con `Z`).
  - **De `OrderDispatchData`** salen `note`, `tracking`, `problem: {kind, note, at} | null`, `returnNote` y `restock` (DB-06). `toOrderResponse` los pone en el nivel del pedido, nunca en `OrderResult`; así no falla `order-results-whitelist.spec.ts`. Quién reportó el problema sale de la última entrada `PROBLEM` del historial.
  - **`contact`:** `{phone, name, recipientName, recipientPhone, deliveryAddress, city}`.
    - `recipientPhone` nulo significa «el de la clienta». Si llega igual al de la clienta, se guarda nulo. El formulario lo muestra como sugerencia.
    - `recipient_name` ya existe (`CreateOrders.ts:15`, `varchar(80)`). Con `TERMINAL` se exige en el cuerpo, o guardado y no vacío.
  - **Líneas:** suman `location`.
  - **Historial:** `[{kind, detail, at, by}]`, con `by` = nombre o «Personal».
  - **Ítem del tablero:** `contact: {name, phone, recipientName, city}`, sin dirección, guía ni teléfono de quien recibe; `alert: 'PROBLEM'|'PICKUP_MISSED'|'NOT_CONFIRMED'|null`; `missing: 'ADDRESS'|null`.
  - **Cuerpos:** `PUT note {note}`, `PUT tracking {tracking}`, `POST problem {kind, note?}`, `POST return {reason, note?, restockLines: lineNo[]}` (enteros desde 1, sin repetir), `POST step-back {from, at}`.
  - **`PERSONAL_KEYS` (3.1):** `city`, `recipientPhone`, `recipientName`, `note`, `tracking`, `problem`, `returnNote`, `location` y `restock`.
  - **La lista de DK:** su `contact` sigue sin `recipientPhone`, a propósito. Decirlo.
- **Revisores:** 03, 12, 14, 09, 01. 14-M3 baja: la columna existe, así que es solo claridad.

**DB-10. `DescribeStaffOrderUseCase` no tiene firma**
- **Dónde:** `design.md:104`; tareas 3.1 y 3.6. Si relee el contacto, la respuesta a una acción puede traer la nota o la dirección que otra persona guardó un instante después. Se pierde la protección de `orders.controller.ts:73-77`.
- **Arreglo:** 3.1: `execute({ order: OrderResult, dispatch?: OrderDispatchData }): StaffOrderView`, sin `linkCode`. Sin `dispatch`, lo lee; las acciones pasan el de su propio `modify`. `toOrderResponse` queda como mapeo delgado y `orders.dto.spec.ts` sigue exigiendo que no salga `linkCode`.
- **Revisores:** 03.

**DB-11. En `PUT /delivery` no se distingue «sin enviar» de `null`, y la cita no tiene formato**
- **Prueba:** `orders.dto.ts:39-40` (`.nullish()`); `orders.controller.ts:176` (`?? null`). Un PUT que solo cambia el nombre borraría la cita.
- **Arreglo:**
  - En 3.3 y 3.6, `SetDeliveryCommand` con `address?`, `city?`, `recipientName?`, `recipientPhone?` y `pickupAt?`: `undefined` no toca y `null` borra. El controlador pasa el valor sin `?? null`.
  - `pickupAt` es ISO 8601 con `Z` o con desfase; sin desfase, 422 en `pickupAt`.
- **Revisores:** 03.

**DB-12. Un dato mal escrito con el pedido en camino obliga a deshacer «Salió» y se pierde la guía**
- **Dónde:** `order-delivery/spec.md:71,105-107,142`; `admin-orders/spec.md:80,102-104`; `design.md:273`. Volver un paso borra la guía del Yango en curso y reinicia el plazo del aviso.
- **Arreglo:**
  - OD `:71`: «409 con `CANCELLED`, `REJECTED`, `DELIVERED` o `RETURNED`, y con `SENT` si cambia la modalidad. En `SENT` se corrigen dirección, ciudad, quién recibe y su teléfono, y se conservan la guía y `sentAt`».
  - «Already on the road» pasa a dos casos: corregir la dirección da 200; cambiar a `PICKUP` da 409.
  - AO `:80`: «hasta que se entrega o se cierra; en camino, sin cambiar la modalidad». AO `:104`: «Ya salió. Puedes corregir los datos; para cambiar la modalidad, vuelve un paso».
  - D14, «Cambia la entrega en camino»: «se corrigen los datos; para cambiar de modalidad, primero se vuelve un paso». El rastro lo da DB-13.
- **Revisores:** 10.

**DB-13. El historial no dice qué cambió en la entrega**
- **Dónde:** `design.md:86-88`; `order-delivery/spec.md:213,266`.
- **Qué falla:**
  - Un cambio de dirección o de teléfono dentro de la misma modalidad no deja rastro. Pasa en un envío por cobrar que lleva un tercero.
  - Repetir el mismo problema suma otra entrada y cambia quién lo reportó.
  - Las notas se copian, así que «MUST NOT copiar direcciones ni teléfonos» no se puede cumplir.
- **Arreglo:**
  - El `detail` de `DELIVERY_CHANGED` lleva los nombres de los campos cambiados, sin valores: `mode,address,city,recipientName,recipientPhone,pickupAt`. Todo cambio real anota.
  - El mismo `kind` y la misma `note` ya abiertos dan `SAME`. OD `:213`: «Uno distinto MUST reemplazar al anterior».
  - OD `:266`: «MUST NOT copiar la dirección, la ciudad ni el teléfono de los campos de entrega; las notas se copian tal cual». El formulario dice «No escribas teléfonos ni cuentas en la nota».
  - Escenario nuevo «Only the city changes»: una entrada con `city`.
- **Revisores:** 09, 01.

**DB-14. «Cerrados» ordena por `delivered_at`, y un `RETURNED` no lo tiene**
- **Dónde:** `order-desk/spec.md:21,47-49`; tarea 2.3. **Prueba:** `sql-order-desk.reader.ts:94-97`.
- **Arreglo:** en 2.3:
  - `closed`: `status='PAID' AND delivery_status IN ('DELIVERED','RETURNED')`, ordenado por `COALESCE(delivered_at, returned_at) DESC NULLS LAST, number DESC`.
  - `open`: `IN ('PENDING','PREPARED','SENT')`, ordenado por `paid_at ASC, number ASC`.
- **Revisores:** 02.

**DB-15. Con más de 300 abiertos, el tablero esconde los recién pagados**
- **Dónde:** `design.md:113`; `dispatch-board/spec.md:24-26,88-90`. Los recojos que nadie cierra se acumulan; el día que pasen de 300, un pedido recién pagado no aparece.
- **Arreglo:**
  - D4: «El tope deja los 300 pagados más recientes. La primera consulta es una sola (`ORDER BY paid_at DESC, number DESC LIMIT 301`, con las líneas en `json_agg`). Si vuelven 301, `truncated` es `true` y se descarta la última. Después se ordena por urgencia».
  - El escenario «Too many orders» dice «los 300 pagados más recientes».
  - Texto del tablero: «Hay más de 300 pedidos sin entregar. Se ven los 300 más recientes; los más antiguos están en Pedidos», con enlace a `/pedidos?grupo=pagados&entrega=por-entregar`, que va del más antiguo al más nuevo.
  - D3 suma una línea: por qué hay un lector aparte de `OrderDeskReader` (sin páginas, líneas agregadas, cuatro consultas fijas).
- **Revisores:** 08, 02, 16. 16-M4 baja a menor: solo faltaba esa justificación.

**DB-16. El orden de despliegue no se puede cumplir, y el panel viejo no «sigue funcionando»**
- **Dónde:** `design.md:292,294-301`. El compose arranca la API con su migración, y la tienda y el panel después. Una pestaña vieja del panel da 409 al entregar un domicilio `PREPARED`, y no conoce `SENT`.
- **Prueba:** `docker-compose.coolify.yml:34-36,60-62,83`; `apps/admin/src/lib/orders.ts:269-283`.
- **Arreglo:**
  - Migration Plan: 1) la API con su migración; 2) la tienda y el panel, juntos; 3) nadie crea `TERMINAL` ni `SENT` antes de que el panel nuevo esté arriba.
  - El riesgo pasa a: «Las pestañas del panel abiertas antes del despliegue se recargan». Va también en `docs/operacion.md` (10.1).
  - La vuelta atrás se alinea con `docs/operacion.md:180`. 11.2 suma un paso con una pestaña vieja abierta.
- **Revisores:** 08, 03.

**DB-17. `/privacidad` quedaría falsa sobre qué se comparte y qué queda**
- **Dónde:** `shop-account-pages/spec.md:6,19`; tarea 9.2. Hoy la página dice «ni los compartimos con nadie» y que quedan «el nombre y el WhatsApp». Pero la dirección de un pedido pagado ya queda para siempre, y este cambio suma ciudad, quién recibe y su teléfono, cita y notas.
- **Prueba:** `privacidad.astro:51,63-65,137-140`; `retention-conditions.ts:7` solo borra lo no pagado.
- **Arreglo A (propuesto, ver decisión 1):**
  - 9.2 reescribe `privacidad.astro`: la lista de `:30-35`; `:51` («salvo con quien lleva el paquete»); y `:137-141` («…y los datos de entrega: dirección o ciudad, nombre y teléfono de quien recibe, cita y notas»).
  - SAP `:6` y su escenario dicen lo mismo.
- **Arreglo B (si el dueño quiere un plazo):**
  - Columna `shipping_erased_at`; `_ready_address` y `_terminal` eximen las filas borradas.
  - Tarea en el grupo 2 con `retention`: a los N días de `delivered_at` o `returned_at` borra dirección, ciudad, teléfono de quien recibe, guía y notas.
  - Requisito con escenarios y el texto con el plazo.
- **Revisores:** 07, 09.

**DB-18. El texto de la tienda para un pedido cerrado es falso en dos casos**
- **Dónde:** `shop-checkout/spec.md:28-30`. Dice «No pudimos entregarlo» también cuando ella no lo quiso o lo devolvió tras recibirlo, y la tienda no recibe el motivo.
- **Arreglo:** THEN: «la página dice "Cerrado con devolución" y "Cerramos tu pedido y te devolvemos tu dinero. Te escribimos por WhatsApp para coordinarlo. Si tienes dudas, escríbenos con tu código."». El mismo título en «Mis pedidos». Ver la decisión 2.
- **Revisores:** 07.

**DB-19. El teléfono: altura del tablero, menú, barra, mensaje y teclado (una sola solución)**
- **Dónde:** D9, D10, D11 (`design.md:222-224,236,242-243`); 5.2, 5.3; `admin-orders/spec.md:151-159`.
- **Qué falla:**
  - La página y la columna hacen scroll a la vez. Se ven unas 2 tarjetas, o 1,5 con el aviso de casos (estimación sin medir).
  - Una barra `sticky` flota a mitad de pantalla en un pedido corto.
  - Con `focus` fijo desde el servidor, puede no quedar ni barra ni menú.
  - `scroll-padding-bottom` no resuelve el teclado.
  - `ToastProvider` no está montado en ninguna pantalla real, y `useToast` lanza un error sin él.
- **Prueba:** `AdminLayout.astro:48-49,79,81-103,106`; `toast.tsx:16-19,38`. `ToastProvider` solo aparece en la muestra.
- **Arreglo:** en D9, D11 y 5.3; reemplaza el `focus` de `tasks.md:117`.
  - **`AdminLayout`:** recibe `mode: 'page' | 'board'`.
  - **`board`, por debajo de 1024 px:** se aplica al contenedor del contenido (`AdminLayout.astro:79`), no a `body`. `body` conserva `md:flex`, para que entre 768 y 1023 px el menú lateral quede al lado.
    - El contenedor va en `h-dvh` y en columna, con `overflow-hidden`.
    - `main` con `min-h-0 flex-1`, sin `pt-5` ni `pb-[6.5rem…]`, a todo el ancho.
    - El `h1` va `sr-only`; «Despacho», buscar y filtro van en una fila.
    - Cada columna con `overflow-y-auto overscroll-y-contain`; `html` y `body` con `overscroll-behavior-y: none`.
    - Relleno final de la columna: `calc(4.5rem + env(safe-area-inset-bottom))` para el mensaje, más 4 rem del menú solo por debajo de 768 px.
  - **Página del pedido:**
    - `ActionBar` es `position: fixed` abajo, a todo el ancho, con `pb-safe` y `data-action-bar`. Solo se pinta si hay acción principal; cargando, sin acción o con 404, no hay barra y se ve el menú.
    - `global.css`: `body:has([data-action-bar])` oculta el menú inferior y da a `main` el `padding-bottom` de la barra más la zona segura.
    - Con el foco en un `input`, `textarea` o `select` de la página, la barra se oculta y el formulario usa su «Guardar». Se quita `scroll-padding-bottom`.
    - Orden en AO: «Volver a …» y «Tengo un problema» antes del historial; «Cerrar con devolución» al final.
  - **Mensaje breve:** `ToastProvider` suma `single` y `tone: 'done' | 'warning'`. Se monta en `DispatchBoard` y `OrderPage`. En el móvil va en `bottom: var(--toast-bottom)`: sobre el menú, o sobre la barra cuando existe (`:has`).
  - **Escenarios nuevos:** DB «A 360 × 740, sin aviso de casos, se ven dos tarjetas completas con su botón, y tirar hacia abajo no recarga»; AO «Short order: la barra queda en el borde inferior».
  - **Pruebas:** 8.1 y 8.2 comprueban por estilo calculado el `env(safe-area-inset-bottom)` de la barra y del final de la columna. 11.3 suma una revisión a mano en un iPhone y un Android reales (barra, última tarjeta, teclado abierto). Playwright no emula la zona segura ni el teclado.
- **Revisores:** 05, 06, 11, 13, 17.

**DB-20. Entre 768 y 1023 px las tres columnas miden unos 140 px**
- **Prueba:** `AdminLayout.astro:49,96` (menú lateral de 256 px desde `md`); `CaseBoard.tsx:109` corta en `lg` por eso.
- **Arreglo:** 768 pasa a 1024 en `design.md:226` y en `dispatch-board/spec.md:153` («A menos de 1024 px…», «Desde 1024 px…»).
- **Revisores:** 05.

**DB-21. La tarjeta a 360 px: el botón chico, el motivo y el enlace**
- **Dónde:** `design.md:171-179,212`; `dispatch-board/spec.md:142,172,209`.
- **Qué falla:** `Button` no tiene tamaño chico y `cn` no anula clases (`button.tsx:9`; `utils.ts:3-6`). El motivo junto al botón no cabe en una línea. Un enlace que contiene un botón y una casilla es HTML inválido.
- **Arreglo:**
  - 6.2 lista `button.tsx`: variante `size: 'card'` con `min-h-9 px-4 text-sm relative after:absolute after:-inset-y-1 after:inset-x-0`. Se ve de 36 px y se toca en 44.
  - El motivo va en su propia fila, a todo el ancho y cortado con «…». El botón nunca comparte fila con un texto de más de 18 caracteres.
  - El código es el `<a>`, con `after:absolute after:inset-0`. El botón y la casilla van fuera, con `relative z-10`.
  - La cita se escribe «Hoy 15:00», «Mañana 15:00» o «Vie 19/12 15:00».
- **Revisores:** 05, 11, 06.

**DB-22. Hace falta una sola tabla de nombres, que quepa a 360 px**
- **Qué falla:**
  - La pestaña dice «Camino» en el diseño y «En camino» en la spec.
  - La modalidad es «A domicilio» en la lista y «Yango» en el tablero.
  - El código viejo dice «Preparado».
  - «Volver» arriba navega y «Volver un paso» abajo deshace.
  - La franja «con problema» cuenta avisos que no son problemas.
  - Las columnas vacías no tienen texto.
- **Prueba:** `design.md:164,227`; `dispatch-board/spec.md:74,142,153,163`; `admin-orders/spec.md:42,65,67-69,75-77,80`; `apps/admin/src/lib/orders.ts:269`.
- **Arreglo:** pegar esta tabla en D8 y copiarla tal cual en las specs. Los anchos son estimaciones de los revisores; los comprueba 11.3.

| Qué | Texto |
|---|---|
| Modalidad en el panel | «Recojo», «Yango», «Terminal»; en la fila: «Recojo · 19/12, 15:00», «Yango · <dirección>», «Terminal · Cochabamba» |
| Modalidad en la tienda | «Recojo en el showroom», «Entrega a domicilio», «Envío por terminal» |
| Paso | «Por preparar», «Listo», «En camino», «Entregado», «Cerrado con devolución»; nunca «Preparado» |
| Título de columna | «Por preparar», «Listos», «En camino» |
| Pestaña (por debajo de 1024 px) | «Preparar», «Listos», «En camino»; el número con `tabular-nums`; se corta con «…» el rótulo, nunca el número |
| Botón de tarjeta | «Listo», «Salió», «Entregado», «Ver» |
| Grupo de terminal | «Llevar los N», «Llevar 1», «Llevar» (desactivado) |
| Franja | «N necesitan atención» («1 necesita atención») |
| Columna vacía | «Todo preparado» con «Ver listos»; «Nada listo por ahora»; «Nada en camino»; tablero vacío: «No hay pedidos por entregar» |
| Mensaje breve | «A-0012 listo», «A-0012 salió», «A-0012 entregado», «N pedidos salieron», «A-0012 volvió a Por preparar», «A-0012 ya está En camino»; acción «Deshacer» |
| Enlace de arriba | «‹ Despacho», «‹ Pedidos», «‹ Clientas», «‹ Casos» |
| Volver un paso (página) | «Volver a Por preparar», «Volver a Listo», «Volver a En camino» |
| Filtros de «Pagados» | «Por entregar», «Entregados y cerrados» |

- **Revisores:** 05, 11, 15, 17, 14.

**DB-23. Las esperas no tienen límite: el dedo y la petición**
- **Dónde:** `design.md:231,234`; `dispatch-board/spec.md:186-198`. **Prueba:** `client-api.ts:77`, `fetch` sin `AbortController`. La tarjeta puede quedar en «Guardando…» y las lecturas en pausa. El «dedo apoyado» no tiene final definido, y el scroll cancela los eventos de puntero.
- **Arreglo:**
  - En D10, 6.1 y 7.1: cada paso se corta a los 10 s con `AbortController` y dice «No se pudo guardar. Revisa la conexión», con «Reintentar».
  - «Toque en curso» va de `touchstart` o `pointerdown` a `touchend`, `touchcancel`, `pointerup` o `pointercancel`, más 200 ms tras el último `scroll` de una columna. Tope de 3 s; se libera con `visibilitychange`. La lectura aplazada se aplica al liberarse.
  - DB, escenario nuevo «Request that never answers».
- **Revisores:** 05, 08, 17.

**DB-24. Una lectura de fondo reordena las tarjetas justo antes del toque**
- **Dónde:** `dispatch-board/spec.md:62-63,186-195`; D10.
- **Qué falla:**
  - Una cita que entra en sus 2 horas sube su tarjeta entre que la persona mira y toca, y el toque, sin pregunta, cae en otro pedido.
  - No se dice dónde entra la tarjeta tras un paso.
  - No se dice con qué reloj se escriben «hace 3 h» u «hoy».
- **Arreglo:** en D10 y en «The board stays fresh…»:
  - Una lectura de fondo actualiza cada tarjeta en su lugar; las nuevas entran al final y las que ya no están salen.
  - El orden por urgencia se aplica al abrir, al cambiar de columna o de filtro, al volver a la pestaña y al tocar la franja.
  - Si una lectura quita o agrega tarjetas en la columna visible, la columna ignora los toques 500 ms.
  - Tras un paso, la tarjeta entra al final de la columna nueva; «Deshacer» la devuelve a su lugar.
  - Las horas relativas usan `serverNow` más la diferencia con el reloj del teléfono, en `America/La_Paz`.
  - Escenario nuevo «Order does not move while the person looks». La espera del dedo (DB-23) sigue haciendo falta, porque una tarjeta que sale igual sube a la siguiente.
- **Revisores:** 17, 08.

**DB-25. «Inertes 500 ms» apaga el foco que la spec mueve a la tarjeta siguiente**
- **Dónde:** `design.md:232`; `dispatch-board/spec.md:184`.
- **Arreglo:** D10: «La columna ignora el toque: el manejador vuelve sin hacer nada y los botones llevan `aria-disabled="true"`, nunca `inert` ni `disabled`. Primero se mueve el foco y después empieza el bloqueo».
- **Revisores:** 05, 11.

**DB-26. Pestañas y deslizar: el historial del navegador, el foco y las columnas que no se ven**
- **Dónde:** `design.md:222-225`; `dispatch-board/spec.md:127,153-158`. Si cada deslizamiento o filtro suma una entrada al historial, «atrás» recorre columnas. Tab y el lector de pantalla entran en columnas fuera de vista y las desplazan solas. El observador marca la pestaña del medio al pasar.
- **Arreglo:**
  - D9 y D12: columna, filtro y búsqueda se guardan con `history.replaceState` (la búsqueda con 300 ms de retraso). Solo abrir un pedido suma una entrada. DB-27 depende de esto. Escenario nuevo: «tras deslizar a Listos, atrás sale del tablero».
  - **Por debajo de 1024 px:**
    - Al detenerse el scroll, las columnas no elegidas llevan `inert`, y se les quita al arrastrar.
    - Tocar una pestaña hace `scrollTo` y lleva el foco al título de la columna (`tabindex=-1`).
    - El observador marca la pestaña solo cuando el scroll se detiene. El `scrollTo` inicial va sin animación y antes de crearlo.
    - `scroll-snap-stop: always` y `px-1` para el anillo de foco.
  - D9: el gesto del borde del iPhone no se puede bloquear; las pestañas son el camino principal.
- **Revisores:** 11, 05.

**DB-27. «Volver» como enlace hace un bucle con «atrás» y no conoce el origen**
- **Dónde:** `design.md:249-251`; `admin-orders/spec.md:162`. Pedido, «Volver» y «atrás» regresan al pedido; abierto desde Casos, vuelve a una lista vieja. Ninguna tarea crea el enlace ni guarda las columnas. **Prueba:** `CaseCard.tsx:63`; hoy no existe `return-place`.
- **Arreglo:** en D12, 6.2 y 7.1:
  - «‹ <Destino>» es un `<a href>`. El destino es la ruta de `document.referrer` si es del mismo origen y es `/despacho`, `/pedidos`, `/clientas` o `/casos`, con su consulta. Si no, `/despacho` para un `PAID` y `/pedidos` para los demás.
  - Al tocarlo, si el referrer es ese destino, hace `history.back()`; si no, navega.
  - `return-place.ts` solo guarda alturas, de la lista y de cada columna; se quita «la última lista visitada».
  - Tareas: 6.2 guarda y recupera la altura de las columnas; 7.1 crea el enlace.
  - No comprobado: si el proxy pone `Referrer-Policy`. Sin referrer vale el destino por defecto.
- **Revisores:** 06, 12, 17.

**DB-28. La lectura de 15 s de la página puede devolverla a un paso viejo**
- **Dónde:** `design.md:244` contra `:234`. **Prueba:** `OrderDetail.tsx:46-53` y `DeliveryBlock.tsx:46-55` hacen `setOrder` sin guarda.
- **Arreglo:** en D11 y 7.1, `useOrderActions` numera sus lecturas y sus acciones. Descarta una lectura que empezó antes de la última respuesta de una acción, y no aplica ninguna mientras haya una acción en vuelo. Prueba con una lectura lenta.
- **Revisores:** 06.

**DB-29. La ficha de la clienta en la URL no se puede construir con lo listado**
- **Dónde:** `design.md:252`; tarea 7.6. **Prueba:** `clientas.astro:12` no lee la URL; en `CustomersBoard.tsx:25-37,234` la ficha recibe la fila entera y el retraso de la búsqueda vuelve a la página 1.
- **Arreglo:** 7.6 suma `src/pages/clientas.astro`, que pasa `Astro.url.search`. La URL lleva `?q=&pagina=&ficha=<id de la clienta>`, nunca el teléfono. La ficha se abre si ese id está en la página leída; si no, se quita de la URL sin error. El primer disparo del retraso no pone la página en 1.
- **Revisores:** 06. 16-M5 se descarta: sin esto, «Back to the customer» falla al quitar la ventana.

**DB-30. El grupo de terminal no dice qué muestra cada fila ni qué pasa con un pedido trabado**
- **Dónde:** `dispatch-board/spec.md:74,107-125`; `design.md:202-206`. Un pedido con problema entra marcado y su 409 se lee «No se pudo guardar». No hay enlace a la página, ni deshacer parcial, ni escenario del deshacer.
- **Arreglo:**
  - Requisito: cada fila muestra el código (enlace), la ciudad, quién recibe, el primer par con su estante y «+N par». Una fila con aviso `PROBLEM` entra sin casilla, con su motivo y «Ver», y no cuenta en N. Un 409 dice el motivo en palabras («Tiene un problema abierto», «Ya salió»).
  - `:74` dice que los de terminal solo salen por el grupo.
  - «Deshacer» manda `step-back` con `from` `SENT` y `at` = el `sentAt` de cada pedido. Si no vuelven todos: «2 de 3 volvieron a Listos», y nombra a los demás.
  - Escenarios nuevos: «Undo the whole group» y «Partial undo».
- **Revisores:** 14, 15, 17.

**DB-31. Nadie arma el tablero: 6.3 a 6.5 solo «crean» piezas**
- **Prueba:** `tasks.md:126-140`.
- **Arreglo:** 6.3, 6.4 y 6.5 dicen «Modifica `DispatchBoard.tsx` y `DispatchColumn.tsx`: monta X». 6.5: «el grupo va al final de "Listos"». 6.1 suma `undoMany` en `useStep`. 6.3 suma `DispatchTabs.test.tsx`.
- **Revisores:** 12.

**DB-32. «Los grupos 1 y 2 compilan al cerrar 2.2» es falso, y quien haga 2.2 se detendría**
- **Prueba:** `sql-order-desk.reader.ts:85` (un `Record<DeliveryStatus, …>` de tres claves); `orders.controller.ts:76-77`; `tasks.md:12`.
- **Arreglo:** `tasks.md:9` pasa a: «Compilan al cerrar 2.3. En el grupo 3, `orders.controller.ts`, `orders.dto.ts` y `orders.dto.spec.ts` quedan rotos desde 3.1 hasta 3.6: no es un choque». 3.6 lista `orders.dto.spec.ts`.
- **Revisores:** 12, 01.

**DB-33. Pruebas existentes que se rompen y no están en ninguna tarea**
- **Prueba:** comprobé `delivery-migration.e2e-spec.ts:64-66`, `order-migrations.e2e-spec.ts:105,138`, `orders-read-api.e2e-spec.ts:84,140,147` y `orders-sql.ts:136-145`.
- **Arreglo:** sumar a cada tarea:
  - **2.1:** `test/orders/delivery-migration.e2e-spec.ts` (el valor inválido de `:64` pasa a `'LOST'`; los nombres de los CHECK se conservan) y `test/orders/order-migrations.e2e-spec.ts` (columnas e índices).
  - **2.2:** `test/orders/orders-sql.ts`; `deliveryValues` conoce `SENT`, `RETURNED`, la ciudad, la cita y el cierre.
  - **2.5:** `src/privacy/testing/in-memory-retention.harness.ts`, `in-memory-retention.repository.ts`, `retention-orders.cases.ts` y `test/privacy/retention-sql.ts`, con `logOf(orderId)`.
  - **3.1:** `test/orders/orders-read-api.e2e-spec.ts`.
  - **3.2 y 3.3:** la firma nueva de `execute`, `order-live-notices.e2e-spec.ts` y `public-orders-live-api.e2e-spec.ts`.
  - **3.6:** `orders-payment-api.e2e-spec.ts` (OL «Roles per route», «Unknown order id» y «Order id that is not a uuid» para las rutas nuevas), y DK «Unknown step» y «Group is ignored» en `orders-list-api.e2e-spec.ts`.
  - **7.6:** `src/components/casos/CaseBoard.test.tsx:248`.
  - **9.1:** `e2e/support/orders.ts` (`setDeliveryMode` con `TERMINAL` y `{city, recipientName}`; ayudantes `sent`, `stepBack` y `returnOrder`), `src/pages/order-page.test.ts` y `src/pages/account-lists.test.ts`.
- **Revisores:** 02, 03, 13, 07, 12.

**DB-34. El escenario «Changed when it is already packed» da 422 tal como está** *(mayor y no bloqueante: el código correcto falla la prueba, pero no daña datos)*
- **Dónde:** `order-delivery/spec.md:101-103` contra `:165`.
- **Arreglo:** WHEN: «Atención guarda `TERMINAL` con "Cochabamba" y "Luis Rojas" en un recojo `PREPARED` con cita».
- **Revisores:** 15.

### Menores

**DB-35. Avisos: el orden entre ellos y el texto según el paso** *(14-M1 baja: el desempate por número ya es determinista)*
- **Arreglo:** en «The most urgent order goes first», los avisos van en el orden `PROBLEM`, `PICKUP_MISSED`, `NOT_CONFIRMED`, luego por la hora de su paso y luego por número; escenario nuevo con dos avisos. `PICKUP_MISSED` vale en `PENDING` y en `PREPARED`, con texto por paso: «No vino a su cita» (`PREPARED`) y «Pasó su cita y no está listo» (`PENDING`).
- **Revisores:** 14, 10, 15.

**DB-36. Textos de la tienda incompletos** *(07-M2 y 07-M3 bajan: no hay nada falso, y los textos de terminal ya están en SC `:22,26,61`)*
- **Arreglo:**
  - SC: requisito con la línea de modalidad de DB-22. Un paso o una modalidad desconocidos se leen «Pagado» sin lanzar error; hoy pasa en `[id].astro:89` y `order-status.ts:80`.
  - «Listo para recoger» conserva «Muestra tu código al llegar». Los textos de «En camino», según la decisión 2.
  - 9.1: `PREPARED_TEXT` suma `TERMINAL`. Se quita la línea de «Mis pedidos», que no tiene escenario.
- **Revisores:** 07, 14.

**DB-37. Un segundo cierre con otros datos da 200 y descarta lo pedido**
- **Arreglo:** con `returned_lines` (DB-02), el mismo motivo y las mismas líneas dan 200; si son distintos, 409 `ORDER_TRANSITION_CONFLICT`, y la ventana dice «Ya lo cerró otra persona con otro motivo o pares».
- **Revisores:** 08.

**DB-38. Faltan filas en D14** *(10-M2 y 10-M4 bajan: son procedimientos sin código, y el cambio de par ya va por el chat)*
- **Arreglo:**
  - «Falta uno de dos pares»: según la decisión 3.
  - «Sale otro par»: «nota "salió 38 en vez de 37"; Atención corrige las dos existencias en Inventario; las líneas no cambian».
  - «Dos pedidos de una clienta, un envío»: «nota "va con A-00NN"; se marcan por separado».
  - «Cierre por error»: «el Gerente corrige el stock con un egreso y se avisa por el chat; el pedido sigue cerrado».
  - «Yango no llega»: suma «resolverlo» antes de enviar otra vez.
- **Revisores:** 10, 14.

**DB-39. Detalles de rutas**
- **Arreglo:** 3.5 y 3.6: cada caso de uso nuevo empieza con `isOrderId`; los POST llevan `@HttpCode(200)`; `sent` y `problem/solved` no llevan cuerpo.
- **Revisores:** 03.

**DB-40. Seguridad menor**
- **Arreglo:**
  - El seguimiento es enlace solo si `new URL(x)` da `https:` sin usuario ni clave. Muestra el host y lleva `rel="noopener noreferrer"`.
  - `?pedido=` redirige solo si es un uuid; si no, «No encontramos este pedido».
  - La llave de `return-place` no lleva `q`; se borra al cerrar la sesión y con un 401.
- **Revisores:** 09.

**DB-41. Escenarios sin dueño y nivel de prueba** *(13-M5 baja: otros requisitos ya prueban esos caminos)*
- **Arreglo:**
  - 1.2 cita OD «New order», «Prepared then delivered» y «Home delivery goes through the road».
  - OD suma `order.returned` al requisito de eventos sin datos personales. 3.7 suma «entregado con entregado».
  - 8.2 suma `cases.spec.ts` (menú por rol a 360 px) y `pedidos.spec.ts` (AO «Old link», «Open from the list», «Direct link»).
  - 3.1 suma las claves de DB-09 a `FORBIDDEN_KEYS` de `agent/testing/order-lookup.contract.ts`.
  - 8.1 y 11.3 dicen «iPhone 15 (393 px)», como `playwright.config.ts:33-37`.
- **Revisores:** 13, 15, 09, 12.

**DB-42. Tareas: piezas de la ventana vieja sin dueño, firmas y una dependencia** *(12-M5 y 12-M6 bajan: la spec ya define la conducta y las pruebas corren todas en 11.1)*
- **Arreglo:**
  - 7.2: «`ActionBar` lleva "Confirmar pago" antes del pago; "Cancelar pedido" va entre las secundarias, con `ConfirmDialog`».
  - 7.1: «`OrderPage` lleva el sondeo de "Confirmando…"».
  - Escribir las firmas de `markSentChange`, `setDeliveryChange(props, input, now)`, `reportProblemChange`, `solveProblemChange` y `returnChange`. 1.5 declara `PICKUP_PAST`.
  - 4.2: «el e2e publica `OrderReturned` con `EventOutbox.publish`».
- **Revisores:** 12.

**DB-43. Frases perdidas y ambiguas**
- **Arreglo:**
  - Devolver tres frases de las specs vigentes: «separados 8 px» (AO), «con etiqueta visible» (formulario de entrega) y «sin espacios de más ni caracteres de control» (dirección).
  - Escribir «el rol Despacho» o «la pantalla Despacho».
  - «Undo a delivery later» suma «salvo un domicilio entregado antes del cambio, que vuelve a Listo».
  - Un glosario de cinco líneas en `design.md`: roles, casos, URL frente a dirección de entrega, `live-order` y las partes.
  - La cita va hasta 14 días, en el VO y en el formulario.
  - «Entregados hoy N» lleva a «Entregados y cerrados», donde los de hoy van primero.
- **Revisores:** 15, 14.

## Choques entre arreglos (ya resueltos arriba)

- **DB-04 contra D14:** «Devuelve después de recibirlo» ahora vuelve hasta Listo antes de cerrar.
- **DB-12:** reescribe la fila de D14, OD «Already on the road» y AO «Order on the road».
- **DB-07:** el tablero, la página y el lote de terminal (DB-30) mandan `at`.
- **DB-02 contra volver un paso:** el CHECK del seguimiento obliga a borrar la guía al volver a Listo o a Por preparar.
- **DB-15:** el tablero muestra los más nuevos y «Pedidos» empieza por los más viejos; se complementan.
- **DB-24:** el orden por urgencia se aplica solo en los momentos que nombra.
- **DB-25 y DB-26:** `inert` nunca en la columna elegida, solo en las ocultas del teléfono.
- **DB-19:** reemplaza el `focus` de 5.3 y D11, y usa el corte de 1024 px de DB-20.
- **`returned_lines` (DB-02):** lo usan DB-06, DB-09 y DB-37.
- **DB-27:** necesita el `replaceState` de DB-26.

## Decisiones para el dueño

1. **¿Se borran algún día los datos de entrega de un pedido ya entregado?** Hoy la dirección de un pedido pagado queda para siempre. Este cambio suma el nombre y el teléfono de quien recibe, la ciudad, la cita y las notas.
   - **Propuesta:** no borrarlos por ahora, y que la página de privacidad lo diga claro (DB-17 A).
   - Si prefiere un plazo, por ejemplo 90 días, se suma una tarea a este mismo cambio (DB-17 B).
2. **Qué le promete la tienda a la clienta.** Propuestas:
   - Pedido cerrado: «Cerramos tu pedido y te devolvemos tu dinero. Te escribimos por WhatsApp para coordinarlo», sin prometer un plazo.
   - Yango en camino: «Tu pedido ya salió. Pagas el viaje al recibirlo. Ten tu celular a mano.»
   - Terminal en camino: «Ya está en la terminal. Te escribimos por WhatsApp con los datos para recogerlo. El envío se paga al recogerlo.»
3. **Si de dos pares solo aparece uno.**
   - **Propuesta:** si ella quiere el que hay, sale ese. Se anota «sale 1 de 2, devolver Bs X», se devuelve la diferencia a mano y el sistema no parte el pedido.
   - Si no lo quiere, se cierra con devolución.

## Descartados

- **01-M5:** el agente no ve el paso. `viewOf` copia solo el código, el estado, el total, el vencimiento y las líneas (`order-lookup.adapter.ts:41-50`), así que `design.md:45` es correcto.
- **10-m2:** el aviso tras deshacer una entrega es cierto, porque el pedido necesita atención hasta cerrarse; además, DB-04 lo lleva a Listo.
- **13-M2:** citar un requisito prueba todos sus escenarios (`tasks.md:6`), y 8.1 cita los tres requisitos.
- **16-M1 (partir el change):** cada parte necesitaría sus dos rondas y su migración con reversa. El cierre con devolución lo fijó el dueño, y «no puedes quedarte a media». Correr las pruebas por grupo contradice `tasks.md:7`.
- **16-M2 (quitar el problema):** es lo que impide preparar o enviar un par que falta, y alimenta los avisos.
- **16-M3 (quitar el historial):** «Deshacer» borra horas y personas; el historial es el único rastro de un «Entregado» sin pregunta (`design.md:289`).
- **16-M5 (quitar «volver al mismo lugar»):** es consecuencia de cambiar la ventana por una página; sin esto, la lista empeora.
- **16-m1:** el envío lo cobra quien lleva el paquete, no la tienda; no hay monto que anotar.
- **16-m2:** los nombres del diseño son los que usan las tareas; moverlos crea desajustes.
- **17-m3:** «Pedidos · Por entregar» es el respaldo del tope y de la búsqueda.
- **17-m5:** D13 lo acepta de forma explícita, y esa solución no falla.

## Trazabilidad (122)

| Informe | Mayores (M) y menores (m), en orden |
|---|---|
| 01 | M1 DB-08 · M2 DB-01 · M3 DB-03 y DB-02 · M4 DB-09 · M5 desc. · m1 DB-13 · m2 DB-32 |
| 02 | M1 DB-01 · M2 DB-14 · M3 DB-02 · M4 DB-02 · M5 DB-33 · m1 DB-15 |
| 03 | M1 DB-09 · M2 DB-10 · M3 DB-11 · M4 DB-33 · m1 DB-16 · m2 DB-39 |
| 04 | M1 DB-06 · M2 DB-05 · m1 DB-05 · m2 DB-06 · m3 DB-05 |
| 05 | M1 DB-19 · M2 DB-20 · M3 DB-21 · M4 DB-25 · M5 DB-23 · M6 DB-22 · M7 DB-19 · m1 DB-26 |
| 06 | M1 DB-27 · M2 DB-19 · M3 DB-19 · M4 DB-28 · M5 DB-29 · M6 DB-19 · m1 DB-19 · m2 DB-21 |
| 07 | M1 DB-18 · M2 DB-36 (baja) · M3 DB-36 (baja) · M4 DB-17 · m1 DB-33 · m2 DB-36 y DB-18 · m3 DB-36 |
| 08 | M1 DB-07 · M2 DB-15 · M3 DB-16 · M4 DB-23 · M5 DB-01 · m1 DB-37 · m2 DB-24 |
| 09 | M1 DB-17 · M2 DB-13 · M3 DB-04 · m1 DB-13 · m2 DB-09 · m3 DB-41 · m4 DB-40 |
| 10 | M1 DB-12 · M2 DB-38 (baja) · M3 DB-04 · M4 DB-38 (baja) · m1 DB-35 · m2 desc. · m3 DB-38 · m4 DB-38 |
| 11 | M1 DB-19 · M2 DB-19 · M3 DB-22 · M4 DB-21 · M5 DB-26 · M6 DB-26 · M7 DB-19 · m1 DB-25 |
| 12 | M1 DB-32 · M2 DB-09 · M3 DB-31 · M4 DB-27 · M5 DB-42 (baja) · M6 DB-42 (baja) · m1 DB-42, DB-33 y DB-41 |
| 13 | M1 DB-33 · M2 desc. · M3 DB-19 · M4 DB-33 · M5 DB-41 (baja) · m1 DB-41 · m2 DB-41 |
| 14 | M1 DB-35 (baja) · M2 DB-30 · M3 DB-09 (baja) · M4 DB-09 · m1 DB-22 · m2 DB-43 · m3 DB-07, DB-30 y DB-38 · m4 DB-08, DB-09, DB-36 y DB-43 |
| 15 | M1 DB-22 · M2 DB-22 · M3 DB-34 · m1 DB-35 · m2 DB-30 · m3 DB-43 · m4 DB-41 · m5 DB-43 y DB-35 |
| 16 | M1 desc. · M2 desc. · M3 desc. · M4 DB-15 (baja) · M5 desc. · m1 desc. · m2 desc. |
| 17 | M1 DB-24 · M2 DB-23 · M3 DB-22 y DB-27 · m1 DB-22 · m2 DB-30 · m3 desc. · m4 DB-19 · m5 desc. |

**Totales:** 78 mayores y 44 menores en bruto (122). Quedan 111 en 43 hallazgos y se descartan 11.

## No comprobado leyendo

- **En un teléfono real:** `dvh`, `overscroll-behavior` y `:has` en los iPhone del equipo (no sé qué iOS tienen); el gesto de atrás contra el deslizamiento; `inert` junto con `scroll-snap`; el teclado contra la barra; los anchos de texto a 360 px, que son estimaciones de los revisores.
- **En el código o la configuración:** el largo máximo de `IdempotencyKey`; si el proxy pone `Referrer-Policy`; que exista el tipo sembrado `CUSTOMER_RETURN` (me baso en 04).
