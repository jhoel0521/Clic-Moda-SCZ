# Design

## Context

Ver el motivo en `proposal.md`. Lo que ya existe y condiciona el cómo:

- El paso de entrega vive en `orders.delivery_status`, aparte del estado: un pedido pagado sigue `PAID`. Las funciones puras de `orders/domain/entities/order-delivery.ts` deciden y `OrdersRepository.modify` bloquea la fila, guarda y publica los eventos en una transacción.
- `modify` avisa a la página de la clienta cuando cambia `status:deliveryStatus:deliveryMode`. Los pasos y la modalidad nuevos se avisan sin tocar nada.
- El estante está en `stock_levels.location`, por variante. Ninguna respuesta de pedidos lo trae.
- Inventario escucha los eventos del pedido con `OrderEventsSubscriber`. Un ingreso normal (`EnqueueStockCommandUseCase`) rechaza una variante o un tipo desactivados.
- El panel guarda sus pantallas con `no-store`: el navegador no recuerda la posición al volver.
- La ventana `OrderDetail` la abren «Pedidos» y la ficha de «Clientas».
- `ToastProvider` existe, pero solo lo monta la muestra de componentes. `cn` une clases y no anula una con otra.
- Dos fallas actuales que este cambio arregla: la lista no trae la hora de entrega, así que «Entregados» no la puede mostrar; y al vencer la sesión se vuelve a la pantalla sin su filtro, porque se guarda solo la ruta.

### Lo que dijo el dueño

- «la mayor parte del uso se ara por celular», con 3 iPhone y 2 Android, y «tiene que verse muy bien» (2026-12-17).
- «no quiero modales […] para ver informacion […] es una pagian show» (2026-12-17).
- Los tamaños mínimos son secundarios: primero «una apgian armoniosa», sin dobles líneas ni contenidos desproporcionados (2026-12-17).
- Aceptó cerrar con devolución el pedido que no se puede entregar, y el tablero en el celular (2026-12-17).
- Tres grupos: recojo solo con cita previa, Yango que ella paga al recibir, y terminal de mañana con envío por cobrar. Atención de 8:00 a 22:00 (2026-12-16).
- El texto de un pedido cerrado «se ecucha muy raro»; para los textos pide «hacer ineneria e y p[sicologia de ventas» (2026-12-17).
- Si alguien pide borrar sus datos: «se borrar su nombre no lo registros de una venta. como un delte on null» (2026-12-17).
- Cuando pagó dos pares y aparece uno: «hay que gestionar deboluciones. si ella quiere paga. hay 2 forma devolvemos el dinero o una nota de devlucion en nuestras cajas» (2026-12-17).

### Palabras de este documento

- **Atención, Gerente y Despacho** son roles; «Despacho» entre comillas es la pantalla. **Agente** es el bot de ventas.
- **Caso:** un pedido o un chat que espera a una persona, en la pantalla «Casos».
- **Dirección** es la de la URL; la del envío se llama siempre «dirección de entrega».
- **Parte 2, 3, 6:** las de «Lo que sigue: pedidos, chat y cobro» del ROADMAP. **`live-order`:** el cambio que muestra el pedido en vivo en la tienda.

### Lo que se decidió en este plan

- «Entregado» no pregunta: se deshace. La regla «Página o ventana» ya lo dice.
- Yango es `DELIVERY`. No se separa de inDrive o Uber: el recorrido es el mismo.
- La tienda no ofrece «terminal»: quien es de otro departamento elige domicilio y el equipo lo cambia.
- El cierre con devolución es un paso de entrega, no un estado nuevo del pedido.
- Avisos a las 2 horas de la cita, 3 horas de Yango y 5 días de terminal.
- En el teléfono, «Despacho» entra al menú y «Clientas» pasa a «Más» para Atención y el Gerente.
- No se pide carnet para la terminal.
- Las devoluciones (dinero o nota, de todo el pedido o de un par) y el borrado de datos a pedido van en dos cambios propios. Tocan caja, fichas, chats y cuentas, que no son despacho. El de devoluciones se publica junto con este, para que un cierre no quede sin su devolución.
- «si ella quiere paga» se lee así: si quiere el par que hay, se lo lleva y paga solo ese; lo demás se le devuelve.

## Goals / Non-Goals

**Goals:**

- Preparar, despachar y entregar sin salir del tablero, con el pulgar.
- Que un toque equivocado, repetido o sin señal nunca deje un pedido mal.
- Que las columnas, los avisos y el orden salgan de una sola lectura.

**Non-Goals:**

- Avisar al panel en vivo: el tablero se lee cada 15 s, como «Pedidos».
- Separar el pedido en varios envíos: un pedido sale entero.
- Enseñar la entrega al agente de ventas. Su vista lleva solo el estado, así que un pedido cerrado con devolución le sigue pareciendo «pagado». Un pedido así lo atiende una persona, y el agente lo aprende en la parte del bot.

## Decisions

### D1. El recorrido

```
PICKUP             PENDING --> PREPARED --------------> DELIVERED
DELIVERY/TERMINAL  PENDING --> PREPARED --> SENT -----> DELIVERED
volver un paso     cada flecha, al reves, de a una
cerrar             PENDING | PREPARED | SENT ---------> RETURNED (final)
                   desde SENT, sin pares que vuelvan a la venta
```

`RETURNED` es un paso y no un `OrderStatus` porque el pago existió y las reservas ya son ventas: la conciliación, la cancelación y los topes siguen viendo un `PAID`. Un estado nuevo tocaría la máquina de estados, la conciliación y los textos de toda la tienda sin dar nada más.

`domain` de `orders`:

| Pieza | Archivo | Qué hace |
|---|---|---|
| Valores | `value-objects/order-values.ts` | `DELIVERY_MODES` suma `TERMINAL`; `DELIVERY_STATUSES` suma `SENT` y `RETURNED`; `REQUEST_MODES`, `PROBLEM_KINDS`, `RETURN_REASONS` |
| Avanzar y editar | `entities/order-delivery.ts` | `markPreparedChange`, `markSentChange` y `markDeliveredChange`, las tres `(props, by, now)`; `setDeliveryChange(props, input, by, now)` |
| Volver | `entities/order-delivery-back.ts` | `stepBackChange(props, from, at, by, now)` |
| Problema | `entities/order-problem.ts` | `reportProblemChange(props, {kind, note}, by, now)`, `solveProblemChange(props, by, now)` |
| Cierre | `entities/order-return.ts` | `returnChange(props, {reason, note, restockLines}, by, now)`; publica `order.returned` |
| Notas | `entities/order-texts.ts` | `setNoteChange(props, note)`, `setTrackingChange(props, tracking)` |
| Datos | `value-objects/` | `destination-city.vo.ts`, `recipient-phone.vo.ts`, `pickup-time.vo.ts`, `dispatch-text.vo.ts` |

- El paso anterior de `DELIVERED` es `SENT` si hay `sentAt`, y `PREPARED` si no. Cubre el recojo y los pedidos a domicilio entregados antes de este cambio.
- `stepBackChange` compara `from` con el paso actual y `at` con la hora de ese paso, al milisegundo. Iguales los dos: vuelve. Ya en el anterior: `SAME`, y el reintento no da error. Otro paso u otra hora: `CONFLICT`. Sin `at`, un «Deshacer» que llega tarde borraría el paso que otra persona acaba de rehacer.
- Al quedar en `PREPARED` o `PENDING` se borra el seguimiento, también desde un `DELIVERED` sin `sentAt`.
- Avanzar mira en este orden y para en el primero que aplica:
  1. No está `PAID`, o está `RETURNED`: `CONFLICT`.
  2. El paso no existe en su modalidad («salió» en un recojo): `CONFLICT`.
  3. Ya se hizo en el recorrido de su modalidad: `SAME`.
  4. No es el paso siguiente: `CONFLICT`.
  5. Problema abierto: `PROBLEM_OPEN`.
  6. «Preparado» a domicilio sin dirección: `ADDRESS_MISSING`.
  7. Cambia.
- `setDeliveryChange` recibe `{ mode, address?, city?, recipientName?, recipientPhone?, pickupAt? }`: `undefined` no toca, null borra. Deja nulo lo ajeno al modo. En `SENT`, un modo distinto es `CONFLICT`; los demás datos se corrigen y se conservan `sent_*` y el seguimiento. Antes de mirar el paso, y sin cambiar nada, devuelve `INVALID` con los campos que no valen frente a lo guardado: `address` con `DELIVERY`, o `city` y `recipientName` con `TERMINAL`, si faltan o llegan null; y `pickupAt` si la cita nueva ya pasó.
- `reportProblemChange` con el mismo tipo y la misma nota ya abiertos es `SAME`: quien lo reportó primero queda.
- `returnChange` conserva `prepared_*`, `sent_*` y el seguimiento, guarda `returnedLines` y borra el problema; si lo había, anota `PROBLEM_SOLVED` y después `RETURNED`. Con `SENT` y pares marcados es un 422: el ingreso es inmediato y ese par no está en el showroom. Repetido con el mismo motivo y el mismo conjunto de líneas, en cualquier orden, `SAME`: la nota no se compara y queda la primera. Con otro motivo u otras líneas, `CONFLICT`.
- `REQUEST_MODES` (`DELIVERY`, `PICKUP`) es lo que valida `application/support/order-request.ts`. Sin separarlo, agregar `TERMINAL` la abriría también en la tienda.
- `RecipientPhone` repite la forma E.164 en `orders`: `domain` no importa otro contexto.

### D2. El historial se escribe con el cambio

`Change` suma `log?: DeliveryLogEntry[]` (`kind`, `detail`, `by`, `at`) y `Order` lo acumula como los eventos, con `pullLog()`. `modify` lo inserta en la misma transacción. Así un paso nunca queda sin su historial, ni al revés. Una función que responde `SAME` no agrega entrada.

| `kind` | `detail` |
|---|---|
| `PREPARED`, `SENT`, `DELIVERED` | null |
| `STEP_BACK` | el paso que se dejó |
| `DELIVERY_CHANGED` | los nombres de lo que cambió, separados por coma: `mode`, `address`, `city`, `recipientName`, `recipientPhone`, `pickupAt`. Nunca los valores. Solo si algo cambió |
| `PROBLEM`, `PROBLEM_SOLVED` | el tipo, o `<tipo>: <nota>` si hay nota |
| `RETURNED` | el motivo, o `<motivo>: <nota>` si hay nota |

Las notas sí se copian tal cual; por eso su campo dice «No escribas teléfonos ni cuentas». El pago no se copia: el lector lo toma de `paid_at` y `payment_claimed_by`.

Alternativa descartada: armar el historial con los eventos. Los eventos no llevan personas ni todos los pasos, y se limpian.

### D3. Puertos nuevos y su contrato

| Puerto | Capa | Implementación | Contrato |
|---|---|---|---|
| `DispatchBoardReader` (`open(limit)`, `deliveredSince(from)`) | `domain/dispatch-board.reader.port.ts` | `SqlDispatchBoardReader` | `testing/dispatch-board.reader.contract.ts` |
| `OrderHistoryReader` (`read(orderId)`) | `domain/order-history.reader.port.ts` | `SqlOrderHistoryReader` (une `users` para el nombre) | `testing/order-history.reader.contract.ts` |
| `ShelfLocationsPort` (`locate(variantIds)`) | `application/ports/shelf-locations.port.ts` | `SqlShelfLocations` | `testing/shelf-locations.contract.ts` |
| `ReturnRestockPort` (`statusOf(orderId, lineNos)`) | `application/ports/return-restock.port.ts` | `SqlReturnRestock` | `testing/return-restock.contract.ts` |

Cada contrato corre contra su doble en memoria y contra Postgres. `OrdersRepository` no cambia de forma: su contrato suma los datos nuevos y el historial. `OrderDeskReader` suma `open` y `closed` al filtro y las horas a la fila:

- `open`: `status='PAID'` y paso `PENDING`, `PREPARED` o `SENT`, por `paid_at ASC, number ASC`.
- `closed`: `status='PAID'` y paso `DELIVERED` o `RETURNED`, por `COALESCE(delivered_at, returned_at) DESC NULLS LAST, number DESC`. Un `RETURNED` no tiene `delivered_at`.

El tablero tiene su propio lector porque pide otra cosa: todo junto, sin páginas, con las líneas agregadas y siempre las mismas consultas.

`SqlReturnRestock` lee `stock_commands` por la clave `order-return:<orderId>:<lineNo>`, como `SqlShelfLocations` lee `stock_levels`: es SQL de lectura y `orders` no importa código de `inventory`. Devuelve el estado de cada comando, o que no existe. `restockState(status, returnedAt, now)`, pura, lo traduce: `APPLIED`; `PENDING`; y `FAILED` si se rechazó o si no existe 10 minutos después del cierre.

El estante va en su propio puerto, y no en `LineDescriptionsPort`, porque ese también alimenta la vista pública. Lo usan el tablero y `DescribeStaffOrderUseCase`, que arma toda respuesta del personal y reemplaza lo que hoy junta `OrdersController` a mano: `execute({ order: OrderResult, dispatch?: OrderDispatchData }): Promise<StaffOrderView>`. Las acciones pasan el `dispatch` de su propio `modify`, para no responder con lo que otra persona guardó un instante después; sin él, lo lee. `StaffOrderView` no lleva `linkCode`, que abre la página pública. `toOrderResponse` queda como un mapeo delgado.

### D4. La lectura del tablero

`GetDispatchBoardUseCase` hace cuatro consultas fijas: los pedidos abiertos con sus líneas, las descripciones, los estantes y los entregados de hoy. Lo demás son funciones puras de `domain`:

- `dispatch-alert.ts`: `dispatchAlert(row, now)` con los plazos como constantes.
- `dispatch-sort.ts`: el orden de «The most urgent order goes first».

Trae todos los abiertos juntos, sin páginas, porque el panel filtra y busca sin red y los números siempre cuadran con las tarjetas. La primera consulta es una sola: `ORDER BY paid_at DESC, number DESC LIMIT 301`, con las líneas en `json_agg` y la clienta unida. Si vuelven 301, `truncated` es `true` y la última se descarta; después se ordena por urgencia. Quedan los 300 más recientes porque los viejos son casi siempre recojos que nadie cerró, y esconder uno recién pagado sería peor. Un índice parcial sobre los abiertos evita recorrer los pedidos viejos. «Hoy» empieza a las 00:00 de La Paz (UTC-4, sin cambio de hora).

### D5. Rutas

| Ruta | Caso de uso | Roles |
|---|---|---|
| `GET /orders/dispatch` (antes de `:id`) | `GetDispatchBoardUseCase` | los tres |
| `GET /orders/:id/history` | `GetOrderHistoryUseCase` | los tres |
| `POST /orders/:id/prepared`, `sent`, `delivered` | `AdvanceDeliveryUseCase` | los tres |
| `POST /orders/:id/step-back` | `StepBackDeliveryUseCase` | los tres |
| `PUT /orders/:id/delivery` | `SetDeliveryUseCase` | los tres |
| `PUT /orders/:id/note`, `tracking` | `SetOrderTextUseCase` | los tres |
| `POST /orders/:id/problem`, `problem/solved` | `OrderProblemUseCase` | los tres |
| `POST /orders/:id/return` | `ReturnOrderUseCase` | Atención y Gerente |

- Todas responden 200 con el pedido, como las actuales. Para Despacho, lo que no está `PAID` es 404.
- `SetDeliveryUseCase` junta todos los campos inválidos en un solo 422. Un `deliveryMode` que no existe es 422 enseguida. Si no, revisa la forma de cada dato que el modo usa (largo, teléfono, hora con desfase) y guarda los errores sin lanzar; lo ajeno al modo no se mira. Dentro de `modify`, en este orden: Despacho con un pedido sin pagar, 404; los errores de forma y el `INVALID` de `setDeliveryChange`, juntos y uno por campo (si un campo tiene los dos, queda el de forma); y después `CONFLICT`, 409. El 422 se lanza ahí mismo, así que no se guarda nada.
- Cada caso de uso nuevo empieza con `isOrderId`: un id que no es uuid es 404 y no llega a Postgres. Los `POST` llevan `@HttpCode(200)`. `sent`, `prepared`, `delivered` y `problem/solved` no piden cuerpo.
- El controlador pasa cada campo de `PUT delivery` sin `?? null`: hoy lo ausente se vuelve null, y cambiar solo el nombre borraría la cita.

**El contrato.** El panel se escribe a la vez que la API y usa esta tabla, no el código del otro.

| Dónde | Claves |
|---|---|
| Nivel del pedido, desde `OrderResult` | las de hoy, más `sentAt`, `sentBy`, `returnedAt`, `returnedBy`, `returnReason`, `returnedLines` (`lineNo[]`) y `pickupAt` |
| Nivel del pedido, desde `OrderDispatchData` | `note`, `tracking`, `returnNote` (texto o null) y `problem` (`{ kind, note, at }` o null) |
| Nivel del pedido, lo suma `DescribeStaffOrderUseCase` | `restock` (`{ lineNo, state }[]`, vacía si no es `RETURNED`), con `ReturnRestockPort` y `restockState` (D3) |
| `contact` del pedido (`GET :id` y las acciones) | `customerPhone` y `customerName`, como hoy, más `recipientName`, `recipientPhone`, `deliveryAddress` y `city` |
| `contact` de la lista y del tablero | `phone` y `name`, como hoy, más lo que piden DK y DB «Each board item…» |
| Cada línea | las de hoy, más `location` (texto o null) |
| `GET :id/history` | `{ items: { kind, detail, at, by }[] }`; `by` es un nombre o «Personal»; el pago es `kind` `PAID` |
| `GET dispatch` | `{ serverNow, items, truncated, deliveredToday }`; cada ítem, las claves de DB «Each board item…», con `problem` como arriba, `alert` `PROBLEM`, `PICKUP_MISSED`, `NOT_CONFIRMED` o null, y `missing` `ADDRESS` o null |

| Cuerpo | Forma |
|---|---|
| `PUT delivery` | `{ deliveryMode, address?, city?, recipientName?, recipientPhone?, pickupAt? }` |
| `PUT note`, `PUT tracking` | `{ note }`, `{ tracking }`; texto o null |
| `POST problem` | `{ kind, note? }` |
| `POST step-back` | `{ from, at }` |
| `POST return` | `{ reason, note?, restockLines }`, con números de línea desde 1, sin repetir |

- Toda hora viaja en ISO 8601. `pickupAt` y `at` exigen `Z` o desfase; sin él, 422 en su campo. Un servidor en UTC leería mal las 15:00 de La Paz.
- `deliveryMode` es obligatorio. Con `DELIVERY` y sin `address`, vale la guardada; si no hay, 422. Igual `city` y `recipientName` con `TERMINAL`. Un null en uno de esos datos que el modo exige es 422 en su campo, no un borrado.
- En los cuerpos nuevos, un campo que falta o no vale es 422 en su campo, y lo decide el caso de uso; solo un tipo equivocado es 400. `note` y `tracking` son la excepción: sin la clave es 400, para que un cuerpo vacío no borre el texto.
- `recipientPhone` nulo es «el de la clienta»: se resuelve en pantalla, y uno igual al de ella se guarda nulo. `recipient_name` ya existe en `orders`; este cambio solo lo deja editar.
- `dispatchDataOf(order)` arma `OrderDispatchData`, que reemplaza a `deliveryAddress` en `OrderContact` y en `DeliveryResult`. Nunca entra en `OrderResult`: `order-results-whitelist.spec.ts` lo cuida con `city`, `recipientName`, `recipientPhone`, `note`, `tracking`, `problem`, `returnNote`, `location` y `restock` en `PERSONAL_KEYS`.
- Quién reportó un problema sale de la última entrada `PROBLEM` del historial.
- `public-order.ts` y `chat-order.ts` copian campo por campo y no cambian. El agente recibe solo código, estado, total, vencimiento y líneas (`viewOf`, en `order-lookup.adapter.ts`).

### D6. Los pares que vuelven

`order.returned` lleva los campos comunes, `returnedBy` y `lines` (`lineNo`, `variantId`, `units`) de `restockLines`. `OrderEventReader` lo lee y `OrderEventsSubscriber` llama a `EnqueueOrderReturnUseCase` (`inventory/application/use-cases`), que por cada línea encola un `StockCommand` de ingreso. `OrderEventView` suma `{ kind: 'RETURNED', orderId, number, returnedBy, lines }`, sin `reservationId`, y `handle` se bifurca: ese tipo va al caso de uso nuevo y los demás siguen al encolado de reservas.

- El caso de uso inyecta `STOCK_COMMANDS_REPOSITORY`, `MOVEMENT_TYPES_REPOSITORY` y `CLOCK`, y arma `StockCommand.accept` con `Quantity.positive(units)`, `Reason` «Devolución pedido N» y `returnedBy` como operador. No pasa por `EnqueueStockCommandUseCase`, que rechaza una variante apagada. Quien aplica el comando no la mira.
- Clave `order-return:<orderId>:<lineNo>` (unos 52 caracteres de 64): si la entrega se repite, no suma dos veces.
- No mira si la variante está activa: el par existe y hay que contarlo.
- Usa `CUSTOMER_RETURN`, o `RECEIVE` si ese tipo está desactivado. Si entre dos intentos cambió el tipo, la clave ya existe con otra huella: ese conflicto (`IdempotencyConflictError`, y solo ese) cuenta como «ya encolado».

Todo por la cola, como cualquier cambio de stock. No hay puertos nuevos en `inventory`.

Si el ingreso falla, la página lo dice (D3) y una persona lo registra a mano. Los reintentos automáticos terminan en unos 8 segundos. Pero una entrega que todavía no se intentó, por ejemplo con la API caída, llega sola cuando la API vuelve, aunque hayan pasado los 10 minutos; y una que agotó sus intentos se puede reintentar por la API. Además, el aviso «No volvió» no se entera de un registro a mano. Por eso `docs/operacion.md` dice «Antes de registrar a mano un par que no volvió, mira en Inventario si ya está», «Antes de reintentar una entrega `order.returned`, mira en Inventario si el par ya se registró a mano» y «No cuentes un modelo mientras su par diga “Registrándose…”».

Alternativa descartada: que el panel registre el ingreso. Con mala señal quedaría el pedido cerrado sin el par, o el par dos veces.

### D7. Datos

Migración `1795700000001-ExtendOrderDispatch`:

| Columna nueva de `orders` | Tipo |
|---|---|
| `sent_at`, `pickup_at`, `problem_at`, `returned_at` | `timestamptz` |
| `sent_by`, `problem_by`, `returned_by` | `uuid`, sin clave foránea, como `prepared_by` |
| `delivery_city` (60), `recipient_phone` (16), `tracking` (200) | `varchar` |
| `warehouse_note`, `problem_note`, `return_note` | `varchar(300)` |
| `problem_kind` (12), `return_reason` (20) | `varchar` |
| `returned_lines` | `smallint[]` |

`delivery_mode` es `varchar(8)` y `TERMINAL` entra justo. Los `CHECK` que ya existen conservan su nombre; `CK_orders_delivery_paid`, `_address` y `_delivered` no cambian.

| `CK_orders_delivery_…` | Regla |
|---|---|
| `mode` (cambia) | `delivery_mode IN ('DELIVERY','PICKUP','TERMINAL')` |
| `status` (cambia) | `delivery_status IN ('PENDING','PREPARED','SENT','DELIVERED','RETURNED')` |
| `prepared` (cambia) | `delivery_status IN ('PENDING','RETURNED') OR (prepared_at IS NOT NULL AND prepared_by IS NOT NULL)` |
| `ready_address` (cambia) | `delivery_status IN ('PENDING','RETURNED') OR delivery_mode <> 'DELIVERY' OR delivery_address IS NOT NULL` |
| `sent` | `delivery_status <> 'SENT' OR (delivery_mode <> 'PICKUP' AND sent_at IS NOT NULL AND sent_by IS NOT NULL)` |
| `terminal` | `(delivery_mode = 'TERMINAL') = (delivery_city IS NOT NULL)` |
| `pickup_at` | `pickup_at IS NULL OR delivery_mode = 'PICKUP'` |
| `tracking` | `tracking IS NULL OR (delivery_mode <> 'PICKUP' AND delivery_status IN ('SENT','DELIVERED','RETURNED'))` |
| `problem` | sin `problem_kind`, los otros tres nulos; con él, entre sus 4 valores, con hora y persona, nota si es `OTHER`, y en `PENDING`, `PREPARED` o `SENT` |
| `returned` | `RETURNED` si y solo si hay `returned_at`, `returned_by`, `return_reason` (entre sus 5 valores) y `returned_lines`; nota si es `OTHER`; en los demás pasos, los cinco nulos |

- `CK_orders_delivery_sent` no exige nada a un `DELIVERED`: los de antes no tienen `sent_at`.
- Tabla `order_delivery_log`: `id` identidad, `order_id` con borrado en cascada, `kind varchar(20)`, `detail varchar(340)`, `done_by uuid NOT NULL` sin clave foránea y `done_at timestamptz NOT NULL`. Índice `IDX_order_delivery_log_order (order_id, done_at, id)`; se lee `done_at DESC, id DESC`. La cascada hace que el borrado por plazo no cambie.
- La migración llena el historial con una entrada `PREPARED` y una `DELIVERED` por cada pedido que ya tenía esa hora, con `detail` nulo.
- `IDX_orders_dispatch_open ON orders (paid_at DESC, number DESC) WHERE status = 'PAID' AND delivery_status IN ('PENDING','PREPARED','SENT')`.

La reversa no pierde pedidos. Va en este orden, porque los `CHECK` viejos rechazan los valores nuevos:

1. Quita los `CHECK` nuevos y los cuatro que cambiaron.
2. `TERMINAL` pasa a `DELIVERY` con la dirección de entrega «Terminal · <ciudad>».
3. `SENT` pasa a `PREPARED`.
4. `RETURNED` pasa a `DELIVERED` con la hora y la persona del cierre, también en «preparado» si faltaba, y «Sin dirección» si es a domicilio y no la tiene.
5. Devuelve los cuatro `CHECK` con su nombre y su texto originales.
6. Borra el índice, la tabla y las columnas.

Se pierden el historial, las notas y las citas. En la versión anterior, un cerrado con devolución se ve «Entregado»: antes de revertir se anotan sus códigos.

### D8. Las pantallas

Boceto de baja fidelidad. A la izquierda, el tablero en el celular; a la derecha, la página del pedido.

```
+------------------------------------+    +------------------------------------+
| [buscar]                  [filtro] |    | < Despacho                         |
+------------------------------------+    +------------------------------------+
| Preparar 5   Listos 4  En camino 2 |    | A-0012                   Bs 280,00 |
| ==========                         |    | (x)----(x)---( )-------( )         |
+------------------------------------+    | Pagado Listo En camino Entregado   |
| ! 1 necesita atencion          ver |    +------------------------------------+
+------------------------------------+    | [foto]  Sandalia Mia               |
| A-0012                   Hoy 15:00 |    |         37 - beige - 1 par         |
| [foto]  Sandalia Mia               |    |         Estante B-3                |
|         37 - beige                 |    +------------------------------------+
|         Estante B-3                |    | Ana                   [Abrir chat] |
| Ana                      ( Listo ) |    | Entrega: Yango             Cambiar |
+------------------------------------+    | Calle Sucre 123, Equipetrol        |
| A-0015                       Yango |    | Nota: llamar antes         Cambiar |
| [foto]  Bota Lucia larg...         |    +------------------------------------+
|         38 - negro  +1 par         |    | Volver a Por preparar              |
|         Estante A-1                |    | Tengo un problema                  |
| Falta la direccion                 |    +------------------------------------+
| Eva                        ( Ver ) |    | Historial                          |
+------------------------------------+    | 10:20 Listo                   Luis |
| A-0012 listo              Deshacer |    | 09:58 Pagado                   Ana |
+------------------------------------+    +------------------------------------+
| Casos Pedidos Despacho Invent. Mas |    | Cerrar con devolucion              |
+------------------------------------+    +------------------------------------+
                                          | (             Salio              ) |
                                          +------------------------------------+
```

En la computadora:

```
+----------------------------------------------------------------------------------------+
| Despacho   [buscar]   [x] Recojo 3  [x] Yango 5  [x] Terminal 3       Entregados hoy 6 |
+----------------------------------------------------------------------------------------+
| Por preparar 5             Listos 4                   En camino 2                      |
| -------------------------  -------------------------  -------------------------        |
| A-0012  Hoy 15:00          A-0009  Yango              A-0007  Yango                    |
| [foto] Sandalia Mia        [foto] Bota Lucia          Salio hace 3 h                   |
| 37 - beige - B-3           38 - negro - A-1           Ya llego? Preguntale             |
| Ana            ( Listo )   Rosa           ( Salio )   Eva        ( Entregado )         |
| -------------------------  -------------------------  -------------------------        |
| A-0015  Yango              Terminal 3                                                  |
| [foto] Bota Lucia          [x] A-0003 Cochabamba                                       |
| Falta la direccion         [x] A-0004 Tarija                                           |
| Eva              ( Ver )   [ ] A-0006 La Paz                                           |
|                                     ( Llevar los 2 )                                   |
+----------------------------------------------------------------------------------------+
```

**Nombres.** Una sola tabla para todas las pantallas. Nada dice «Preparado» ni «A domicilio» en el panel.

| Qué | Texto |
|---|---|
| Modalidad en el panel | «Recojo», «Yango», «Terminal»; en la fila: «Recojo · 19/12, 15:00», «Yango · <dirección de entrega>», «Terminal · Cochabamba» |
| Modalidad en la tienda | «Recojo en el showroom», «Entrega a domicilio», «Envío por terminal» |
| Paso | «Por preparar», «Listo», «En camino», «Entregado», «Cerrado con devolución» |
| Línea de pasos de la página | «Pagado» primero, y después los pasos desde «Listo». Un pedido cerrado muestra solo los que hizo y termina en «Cerrado con devolución» |
| Columna | «Por preparar», «Listos», «En camino» |
| Pestaña del teléfono | «Preparar», «Listos», «En camino» |
| Botón de la tarjeta | «Listo», «Salió», «Entregado», «Ver» |
| Grupo de terminal | «Llevar los N», «Llevar 1», y «Llevar» sin ninguno marcado |
| Franja | «1 necesita atención», «N necesitan atención» |
| Columna vacía | «Todo preparado» con «Ver listos», «Nada listo por ahora», «Nada en camino»; sin ningún pedido, «No hay pedidos por entregar» |
| Mensaje breve | «A-0012 listo», «A-0012 salió», «A-0012 entregado», «N pedidos salieron», «A-0012 volvió a Por preparar», «A-0012 ya está En camino»; con «Deshacer» |
| Ir a la lista | «‹ Despacho», «‹ Pedidos», «‹ Clientas», «‹ Casos» |
| Volver un paso | «Volver a Por preparar», «Volver a Listo», «Volver a En camino» |
| Filtros de «Pagados» | «Por entregar», «Entregados y cerrados» |

**Historial y motivos.** Cada línea del historial sale solo de `kind` y `detail`, con la hora («10:20» si es de hoy, «15/12, 10:20» si no) y la persona. La nota es lo que sigue al primer «: » de `detail`.

| `kind` | Texto |
|---|---|
| `PAID`, `PREPARED`, `SENT`, `DELIVERED` | «Pagado», «Listo», «En camino», «Entregado» |
| `STEP_BACK` | «Se deshizo: » y el paso que se dejó, como «Se deshizo: Entregado» |
| `DELIVERY_CHANGED` | «Cambió la entrega: » y los datos, separados por coma |
| `PROBLEM` | «Problema: » y el tipo; con nota, «. » y la nota |
| `PROBLEM_SOLVED` | «Problema resuelto: » y el tipo |
| `RETURNED` | «Cerrado con devolución: » y el motivo; con nota, «. » y la nota |

| Qué | Texto |
|---|---|
| Datos de la entrega | `mode` «modalidad», `address` «dirección de entrega», `city` «ciudad», `recipientName` «quién recibe», `recipientPhone` «teléfono de quien recibe», `pickupAt` «cita» |
| Tipo de problema | `PAIR_MISSING` «El par no aparece», `PAIR_DAMAGED` «El par está dañado», `NOT_RECEIVED` «No lo recibieron», `OTHER` «Otro» |
| Motivo de cierre, en la ventana y en el historial | `PAIR_MISSING` y `PAIR_DAMAGED` como el problema, `NOT_DELIVERED` «No se pudo entregar», `CUSTOMER_DECLINED` «Ya no lo quiere», `OTHER` «Otro» |

**ux-laws**

- **Fitts:** el botón de la tarjeta se ve de 36 px y se toca en 44, con 8 px o más hasta otro control. La acción principal de la página queda abajo, al alcance del pulgar. «Cerrar con devolución» queda al final, lejos de ella.
- **Hick:** una acción por tarjeta y una principal por página. Tres columnas, tres filtros y, en la página, tres acciones secundarias.
- **Jakob:** columnas como cualquier tablero; pestañas arriba y menú abajo como en las apps del teléfono.
- **Miller:** de cada pedido, la tarjeta muestra siete datos: código, entrega, foto, producto, talla y color, estante y quién recibe.
- **Final:** la columna vacía dice «Todo preparado» y ofrece la siguiente. Para la clienta, «Entregado» cierra con un agradecimiento y una salida si algo no está bien.

Solo `tokens.json` y piezas de `components/ui`. Sin desplegables nativos: la cita usa dos `select` del panel, día y hora.

### D9. El tablero en el celular

`AdminLayout` recibe `mode`: `page`, como hoy, o `board`. Por debajo de 1024 px, `board` hace que solo se desplace la columna:

- Se aplica al contenedor del contenido, no a `body`: entre 768 y 1023 px el menú lateral sigue al lado. El contenedor mide `h-dvh`, en columna y con `overflow-hidden`; `main` lleva `min-h-0 flex-1`, sin sus rellenos de arriba y de abajo y a todo el ancho.
- El título «Despacho» va `sr-only`; buscar y filtro comparten una sola fila. Así entran dos tarjetas completas en 740 px de alto.
- `html` y `body` llevan `overscroll-behavior-y: none` y cada columna `contain`: tirar hacia abajo no recarga la página.
- El final de cada columna deja `4.5rem + env(safe-area-inset-bottom)` para el mensaje, y 4 rem más para el menú por debajo de 768 px.

Las columnas:

- Un contenedor horizontal con `scroll-snap-type: x mandatory` y tres columnas al 100 % del ancho, con `scroll-snap-stop: always`. Cada una se desplaza sola y por eso conserva su altura.
- Las pestañas son botones con `aria-current` dentro de un `nav`, y las columnas, secciones con título. No son `tablist` porque las tres están siempre en la página. Dicen «Preparar», «Listos» y «En camino»; si falta lugar se corta el rótulo con «…», nunca el número.
- Tocar una pestaña la marca, quita `inert` a su columna, usa `scrollTo`, sin animación con «reducir movimiento», y lleva el foco a su título con `focus({ preventScroll: true })`. En ese orden: un elemento `inert` no recibe el foco. Deslizar la marca cuando el desplazamiento se detiene, con `IntersectionObserver`; la posición inicial se pone antes de crearlo.
- `inert` se calcula, no se guarda: lo llevan las columnas que no son la marcada, solo por debajo de 1024 px (`matchMedia`) y con el desplazamiento detenido, es decir, 200 ms sin `scroll`, como en D10. Se quita con el primer `scroll` y al pasar a 1024 px o más, por ejemplo al girar una tableta.
- El gesto de atrás del iPhone, desde el borde, no se puede ni se intenta bloquear: las pestañas son el camino principal.
- Desde 1024 px la misma estructura pasa a una rejilla de tres columnas, sin `inert`. Con 768 px quedarían de unos 140 px al lado del menú; «Casos» corta en el mismo lugar. No hay dos árboles de componentes.

La tarjeta:

- El código es el enlace, con una zona `after:absolute after:inset-0` que cubre la tarjeta. El botón va fuera del enlace y encima: un botón dentro de un enlace no es HTML válido.
- `button.tsx` suma `size`: `default`, que se lleva `min-h-12 px-5 text-base` de la clase base, y `card`, con `relative z-10 min-h-9 px-4 text-sm after:absolute after:inset-x-0 after:-inset-y-1`: se ve de 36 px, se toca en 44 y queda encima de la zona del enlace. Si esas tres clases quedaran en la base, `cn` no las anularía.
- El motivo de un aviso tiene su propia línea, a todo el ancho y cortada con «…».
- La cita se escribe «Hoy 15:00», «Mañana 15:00» o «Vie 19/12 15:00».

### D10. Toques, deshacer y lecturas

- `useStep` guarda qué pedidos están en vuelo: una petición por pedido, y `undoMany` para el grupo de terminal. La tarjeta no se adelanta a la API; mientras tanto su botón dice «Guardando…».
- Cada paso se corta a los 10 s con `AbortController` y dice «No se pudo guardar. Revisa la conexión», con «Reintentar». Si una lectura posterior muestra que sí avanzó, ese aviso se quita.
- «Deshacer», «Volver a…» y el grupo de terminal mandan `at` con la hora del paso que devolvió la API (D1).
- Cuando una tarjeta sale, o una lectura cambia las tarjetas, el orden o el paso que ofrece alguna en la columna que se ve, esa columna ignora los toques 500 ms: el manejador vuelve sin hacer nada y los botones llevan `aria-disabled`, nunca `disabled` ni `inert`, que apagarían el foco. Primero se mueve el foco y después empieza la espera.
- Con 409 se lee el tablero y se dice en qué paso está el pedido.
- El tablero numera sus lecturas y sus pasos. Una lectura que empezó antes del último paso guardado se descarta.
- Un toque está en curso desde `touchstart` o `pointerdown` hasta `touchend`, `touchcancel`, `pointerup` o `pointercancel`, más 200 ms tras el último desplazamiento, y nunca más de 3 s. La lectura que esperaba se aplica al terminar. Salir de la pestaña también lo termina.
- El panel guarda el orden de las tarjetas. Una lectura no lo cambia salvo en los momentos de «Cards keep their place…». Tras un paso, la tarjeta entra al final de su columna nueva, y «Deshacer» la devuelve a su lugar: debajo de la tarjeta que tenía encima al salir, o primera si no tenía ninguna; si esa tarjeta ya no está, al final.
- Los textos con hora usan `serverNow` más lo que pasó desde la lectura, en `America/La_Paz`, no el reloj del teléfono.
- «Llevar los N» envía una petición tras otra con `POST :id/sent`. No hay ruta por lote: son pocos, cada una se puede repetir, y una que falla no detiene a las demás. El lote se fija al tocarlo: mientras se envía, las casillas y el botón llevan `aria-disabled` y no cambian, y cada fila que espera dice «Guardando…».
- Las casillas del grupo guardan los desmarcados, no los marcados: un pedido nuevo entra marcado. Uno con problema no tiene casilla ni cuenta en N.
- `ToastProvider` suma `single` y `tone`, `done` o `warning`. Se monta en `DispatchBoard` y en `OrderPage`. Dura lo mismo que hoy, 6 s, y se queda mientras el dedo o el foco están encima. Con `single`, uno nuevo reemplaza al anterior, pero espera si el dedo o el foco están encima, y su «Deshacer» no acepta toques los primeros 500 ms: así nunca cambia de pedido bajo el dedo. Si esperan varios, queda el último. En el teléfono va encima del menú, o de la barra de la acción si la hay, con la variable `--toast-bottom`.

### D11. La página del pedido

- `pages/pedidos/[id].astro` con la isla `OrderPage`. `OrderDetail.tsx` y `DeliveryBlock.tsx` se parten en piezas y se borran; sus textos y su sondeo de «Confirmando…» se conservan.
- La barra de la acción (`ActionBar`) es `position: fixed` abajo, con relleno de zona segura y la marca `data-action-bar`. Con `sticky` quedaría a mitad de la pantalla en un pedido corto.
- Solo se pinta si hay acción principal. `body:has([data-action-bar])`, en el teléfono, oculta el menú inferior y da a `main` el relleno de la barra. Así el menú vuelve solo al cargar, sin acción o con 404: lo decide lo que se ve, no el servidor. `AdminLayout` no necesita saber en qué paso está el pedido.
- Con el foco en un campo de texto, la barra no se pinta y el menú tampoco: `:has(main :is(textarea, input:not([type=checkbox], [type=radio], [type=button], [type=submit])):focus)`. Las casillas y las opciones no cuentan: en Android reciben el foco al tocarlas. El formulario tiene su propio «Guardar». Ningún estilo mueve bien una barra fija sobre el teclado del iPhone.
- En Android, cerrar el teclado con «atrás» deja el campo con foco. Por debajo de 768 px, `AdminLayout` escucha `visualViewport`: si el alto había bajado más de 150 px con un campo de texto enfocado y vuelve, con `scale` 1, le quita el foco, y así vuelven la barra y el menú. Lo escrito se conserva.
- Orden: pasos, aviso o problema, pares, clienta y entrega, nota, «Volver a…» y «Tengo un problema», historial y, al final, «Cerrar con devolución». «Cancelar pedido» ocupa ese último lugar antes del pago.
- Se lee cada 15 s, con la misma regla del tablero: una lectura que empezó antes de la última respuesta de una acción se descarta, y ninguna se aplica con una acción en vuelo. Un formulario abierto tiene su propio estado: la lectura no lo pisa.
- `pages/pedidos.astro` redirige `?pedido=` en el servidor: con un uuid, a `/pedidos/<id>`; con cualquier otro valor, a `/pedidos/no-encontrado`. El valor recibido nunca va en la redirección: con `../` llevaría a otra pantalla. `pages/pedidos/[id].astro` muestra «No encontramos este pedido», con un enlace a «Pedidos» y el menú, si el id no es un uuid, sin llamar a la API, o si la API responde 404. El enlace del caso pasa a la dirección nueva.
- El seguimiento es un enlace solo si `new URL` da `https:` sin usuario ni clave. Muestra el sitio y lleva `rel="noopener noreferrer"`.

### D12. Volver al mismo lugar

- El tablero guarda columna, filtro y búsqueda (300 ms después de la última tecla) en la dirección con `history.replaceState`. Solo abrir un pedido suma una página al historial: «atrás» no recorre columnas.
- `lib/return-place.ts` guarda en `sessionStorage` la altura de la lista, o de cada columna. Su llave es la ruta con sus filtros, sin la búsqueda, que puede llevar un nombre o un teléfono. Se borra al cerrar la sesión y con un 401.
- Al volver, la lista lee los datos y recién entonces recupera la altura. Hace falta por el `no-store`.
- El enlace de arriba, «‹ Despacho», «‹ Pedidos», «‹ Clientas» o «‹ Casos», es un `<a href>` a la ruta de `document.referrer`, con su consulta, si es del mismo origen y es una de esas cuatro pantallas. Si no, `/despacho` con un `PAID` por entregar (`PENDING`, `PREPARED` o `SENT`) y `/pedidos` con los demás. Se calcula en un efecto, porque el servidor no conoce el `referrer`: si sirve, al montar; si no, al leer el pedido. Hasta entonces dice «‹ Pedidos».
- Al tocarlo usa `history.back()` solo si ese destino es el `referrer` y `history.length > 1`. En una pestaña nueva no hay página anterior y `back()` no haría nada. Sin ese `back()`, volver y después «atrás» regresaría al pedido.
- «Clientas» guarda en la dirección `?q=&pagina=&ficha=<id>`, con el id de la clienta. `pages/clientas.astro` se la pasa a la isla. La ficha se abre si ese id está en la página leída; si no, se quita sin error. El primer disparo del retraso de la búsqueda no vuelve a la página 1.
- Con 401, `client-api.ts` pone en `next` la ruta con su consulta (hoy solo la ruta) y borra las alturas con `clearPlaces()` de `return-place.ts`.

### D13. La tienda

- `lib/order-status.ts`: textos de `SENT`, `TERMINAL` y `RETURNED`; `RETURNED` es final. Los textos y la modalidad salen de mapas con respaldo: un paso o una modalidad que esta tienda no conoce se lee «Pagado», sin línea de entrega. Hoy `PREPARED_TEXT[deliveryMode]` daría `undefined` y la página fallaría.
- Cada texto responde, en este orden, lo que ella se pregunta: qué pasa con su pedido, qué hace ella y quién paga qué. El costo del viaje se dice antes de que llegue, no en la puerta.
- El texto de un cierre vale para todos los motivos (no apareció, se dañó, no lo recibió, no lo quiso, lo devolvió) sin culpar a nadie, y le da a ella la elección entre dinero o saldo a favor. No nombra un plazo que el equipo no pueda cumplir.
- «Listo para recoger» deja de decir «ya puedes recogerlo»: al showroom se va con cita.
- Una página que ya mostró «Entregado» deja de leer. Si el equipo lo deshace, esa página lo muestra al abrirla de nuevo. Seguir leyendo un pedido terminado costaría una conexión por cada página olvidada.

### D14. Casos excepcionales

| Caso | Qué pasa |
|---|---|
| Toque equivocado | «Deshacer» o «Volver a…»; el historial guarda los dos |
| Doble toque | Una petición por pedido y 500 ms sin aceptar otro paso |
| «Deshacer» llega tarde, por mala señal | Solo vale para la hora que se vio; si otra persona ya lo rehízo, no cambia nada |
| Dos personas a la vez | La fila se bloquea: la segunda recibe 200 sin cambio, o 409 y el paso actual |
| Sin señal, o la respuesta se pierde | La tarjeta queda con «Reintentar»; repetir no duplica |
| La lista cambia al tocar | La lectura espera a que se levante el dedo y no reordena las tarjetas |
| Más de 300 pedidos abiertos | Se ven los más recientes y un enlace a los demás |
| Varios pares | «+1 par» en la tarjeta y todos en la página, cada uno con su estante |
| Falta la dirección de entrega | «Ver» en lugar de «Listo»; la página la pide |
| Cambia la entrega ya empacada | Sigue «Listo» con la modalidad nueva |
| Dirección de entrega mal escrita, en camino | Se corrige en la página; la guía del viaje sigue |
| Cambia la modalidad en camino | Primero se vuelve un paso |
| Recojo sin cita | Se prepara y se entrega igual; la tarjeta dice «Sin cita» |
| No vino | Aviso a las 2 horas; se cambia la cita. Si no estaba listo, el aviso lo dice |
| Yango no llega o regresa | Aviso a las 3 horas; problema, volver un paso, «Ya se resolvió» y enviarlo otra vez |
| Uno de terminal no va | Se desmarca y queda para mañana |
| Dos pedidos de una clienta en un envío | Una nota, «va con A-0013», y se marcan por separado |
| Nadie sabe si llegó a su ciudad | Aviso a los 5 días; nunca se cierra solo |
| El par no aparece o está dañado | Problema: el pedido no avanza; otro par por el chat o cierre con devolución |
| Pagó dos pares y aparece uno | Lo acuerda por el chat. Si quiere el que hay, se da el problema por resuelto y el pedido sale con la nota «sale 1 de 2»; el otro par se devuelve con el cambio de devoluciones. Si no, se cierra con devolución |
| Salió otro par por error | Nota «salió 38 en vez de 37»; Atención corrige las dos existencias en Inventario |
| El par devuelto está dañado | Su casilla queda sin marcar y no vuelve a la venta |
| Devuelve después de recibirlo | Con el par ya en el showroom: se vuelve hasta «Listo» y se cierra marcándolo |
| Se cierra en camino | Ningún par vuelve a la venta: todavía no está en el showroom |
| El par devuelto no entra al inventario | La página del pedido lo dice y una persona lo registra |
| Dos personas lo cierran distinto | Vale el primero; la otra lee con qué motivo y pares quedó |
| Se cierra por error | No se deshace: el Gerente corrige el stock con un egreso y se sigue por el chat |
| La venta no se descontó | Sigue `CONFIRMING` y no aparece en el tablero |
| Pedidos a domicilio de antes | Entran como Yango en su mismo paso |
| La clienta tenía la página abierta | Ve cada paso en vivo, también el que se deshace antes de «Entregado» |

## Risks / Trade-offs

- [El tablero se lee cada 15 s y puede mostrar algo viejo] → El servidor decide cada paso y la respuesta corrige la tarjeta.
- [Cualquiera puede deshacer «Entregado» en cualquier momento] → Queda en el historial con su nombre. Con cuentas compartidas, el nombre es el de la cuenta: lo resuelve la parte 6.
- [Este cambio no registra si el dinero ya se devolvió] → La ventana dice cuánto queda a favor de quién y el historial guarda quién cerró y por qué. El cambio de devoluciones lo completa y se publican juntos.
- [Un par registrado a mano sigue diciendo «No volvió a Inventario»] → El texto pide mirar Inventario antes de registrar, y `docs/operacion.md` lo explica. Unirlo pediría que `orders` leyera los movimientos de Inventario.
- [Reintentar un paso hacia adelante después de que otra persona lo deshizo lo hace otra vez] → Es lo que esa persona pidió; queda en el historial y se deshace.
- [Los gestos, la barra de abajo y el teclado no se prueban en un emulador] → 11.3 los revisa a mano en un iPhone y un Android del equipo.
- [La clienta que pide borrar sus datos] → Hoy se borra su cuenta y el pedido pagado queda con nombre y entrega; `/privacidad` lo dice. El cambio de borrado a pedido lo reemplaza.
- [Pedidos de prueba ya entregados en la realidad aparecen «por preparar»] → Se marcan una vez. Solo hay datos de demostración.
- [Una pestaña del panel abierta desde antes no conoce «Salió» y recibe 409 al entregar un Yango] → Al terminar el despliegue el equipo recarga el panel. Va en `docs/operacion.md`.
- [Es un cambio grande] → No se parte: cada mitad pediría su migración, su reversa y sus revisiones, y dejaría el despacho a medias.

## Migration Plan

1. Antes: `live-order` y `long-sessions` probados y archivados.
2. La migración (`migration:run`) y la API. El compose las pone primero: la tienda y el panel esperan a que la API esté sana.
3. La tienda y el panel nuevos, juntos. Entre 2 y 3 nadie puede crear `TERMINAL` ni `SENT`, porque solo el panel nuevo los ofrece; la tienda vieja no llega a verlos.
4. El equipo recarga las pestañas del panel que tenía abiertas.

Para volver atrás, como en `docs/operacion.md`: anotar los códigos cerrados con devolución, detener tienda, panel y API, `migration:revert` con la imagen nueva de la API, y levantar las tres versiones anteriores. Al archivar, el propósito de `order-delivery` se actualiza para nombrar los cinco pasos.
