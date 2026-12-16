# Design

## Resumen

- El paso de entrega es un dato aparte del estado del pedido: `delivery_status` (`PENDING`, `PREPARED`, `DELIVERED`) con la hora y la persona de cada paso. El pedido sigue `PAID`.
- «Entregado» significa que la clienta, o quien recibe por ella, ya tiene el pedido en la mano, también en un pedido a domicilio.
- Tres rutas nuevas del personal: marcar «preparado», marcar «entregado» y cambiar la modalidad y la dirección de entrega. Las usan los tres roles; Despacho solo sobre pedidos `PAID`.
- La dirección de entrega es un dato personal: va en el contacto del personal y nunca en la vista pública.
- `GET /orders?delivery=` lista los pagados por paso. En el panel, «Pagados» se vuelve la pantalla de Despacho, con tres filtros y un bloque «Entrega» en el detalle.
- La tienda nombra el paso en la página del pedido y en «Mis pedidos».

## Context

Ver `proposal.md` («Why»). Los encabezados del formato de OpenSpec quedan en inglés.

### Decisiones del dueño que este change sigue

Citadas de `openspec/ROADMAP.md`, «Decisiones cerradas»:

- «2026-12-02: la línea de venta de siete pasos. Se paga por WhatsApp, por ahora y siempre.»
- «2026-12-02: un pedido pagado no vence y su par no se revende. Comprar nunca exige una cuenta.»
- «2026-12-08: lo que se registró como pagado no se revende: se entrega o se devuelve el dinero.»
- «2026-12-08: el equipo son 3 personas, no áreas. Despacho también ve el teléfono de la clienta y abre el chat.»
- «2026-12-08: una política de privacidad clara y básica.»

Y la puerta de salida de `order-delivery` en la misma hoja de ruta (copiada en `proposal.md`).

Todo lo demás de este documento es decisión de diseño de este change. Algunas quedan en «Open Questions» para que el dueño las confirme.

### Estado verificado del código

Comprobado el 2026-12-15 sobre la rama `feat/customer-accounts`, antes de aplicar `paid-order-hold`. Las rutas van desde la raíz del repositorio.

- **El pedido.** `Order` (`services/api/src/orders/domain/entities/order.entity.ts`) guarda `deliveryMode` (`DELIVERY` o `PICKUP`, `services/api/src/orders/domain/value-objects/order-values.ts`) y `recipientName`; no guarda dirección. Sus cambios pasan por funciones puras que devuelven un `Change` (`order-reconcile.ts`, `order-confirm.ts`, `order-cancel.ts`) y por `Order.change` / `Order.touching`, que fijan `updatedAt`.
- **Guardar.** `OrdersRepository.modify(id, fn, now)` (`services/api/src/orders/domain/orders.repository.port.ts`) lee con `FOR UPDATE` (`LOCK_ORDER` en `services/api/src/orders/infrastructure/persistence/typeorm-orders.repository.ts`), aplica `fn` y guarda con `UPDATE_ORDER` y `updateParams` (líneas 50-54 y 90-96). `UPDATE_ORDER` escribe hoy `status`, `status_since`, `attempt`, los datos del pago, los motivos y `updated_at`; **no escribe `delivery_mode`**, que solo entra en el `INSERT` (`orderParams`). Las columnas leídas están en `ORDER_COLUMNS` y `OrderRow` (`services/api/src/orders/infrastructure/persistence/order.rows.ts`). El fake copia el pedido con `Order.restore(order.snapshot())` (`services/api/src/orders/testing/in-memory-orders.repository.ts:19`), así que no copia campo por campo.
- **Base.** `orders.delivery_mode` es `varchar(8)` con CHECK `('DELIVERY','PICKUP')` (`1794900000003-CreateOrders.ts`); `payment_claimed_by` es `uuid`. La última migración es `1795100000001-CreateCustomerAccounts.ts`; `paid-order-hold` suma `1795200000001-HoldPaidReservations.ts`. Las pruebas de migración deshacen con `undoUntil(db, '<Clase>')` de `services/api/test/inventory/legacy-migrations.ts`.
- **Rutas.** `OrdersController` (`services/api/src/orders/infrastructure/http/orders.controller.ts`) usa `@Roles` y `seesAllOrders(user)`, y ya tiene `respond(order)` (líneas 46-49), que suma el contacto y las líneas descritas. `GetOrderUseCase` lee `listByHolder` y responde `OrderNotFoundError` a Despacho con un pedido no `PAID` (`onlyPaid`). La respuesta del personal la arma `toOrderResponse(order, contact, described)` (`services/api/src/orders/infrastructure/http/orders.dto.ts`); el contacto sale de `GetOrderContactUseCase` (`OrderContact = { customerPhone, customerName, recipientName }`).
- **Lista.** `ListOrdersUseCase` (`services/api/src/orders/application/use-cases/list-orders.use-case.ts`) valida `group`, `page` y `q`, lanza `FieldValidationError` (422) con cada campo y arma cada ítem con `toListed` (líneas 104-121). `desk.dtos.ts` solo tiene tipos. `SqlOrderDeskReader` (`services/api/src/orders/infrastructure/persistence/sql-order-desk.reader.ts`) filtra con `groupCondition`; la página usa `$1` y `$2`, la búsqueda usa siempre `$3` (líneas 84-94), y el orden `o.created_at DESC, o.number DESC` está escrito dentro de `PAGE_IDS` (líneas 39-44). `ROWS` y `DeskDbRow` no leen `paid_at`. `DeskFilter` y `DeskRow` están en `services/api/src/orders/domain/order-desk.reader.port.ts`.
- **Vista pública.** `publicOrderFrom(row, descriptions)` y `toPublicOrder` (`services/api/src/orders/application/support/public-order.ts`) copian campo por campo de un `AccountOrderRow` (`services/api/src/orders/domain/account-orders.reader.port.ts`), que lee `SqlAccountOrdersReader`, o de un `OrderResult`. Las claves públicas exactas se comprueban en `services/api/src/orders/application/support/public-order.spec.ts` (`ALLOWED_ORDER`, `FORBIDDEN`, `FORBIDDEN_MORE`, líneas 7-14 y 67-69), en `services/api/src/orders/application/use-cases/account-orders.use-cases.spec.ts:56` y en `services/api/test/orders/public-orders-api.e2e-spec.ts` (`ALLOWED`). `order-results-whitelist.spec.ts` solo tiene `PERSONAL_KEYS` (línea 22), las claves personales que un `OrderResult` no lleva.
- **Texto limpio.** `PlaceWebOrderUseCase.cleanName` (`services/api/src/orders/application/use-cases/place-web-order.use-case.ts`) quita caracteres de control (`CONTROL`) y de dirección de escritura (`DIRECTION`), cambia saltos de línea por espacios y junta espacios.
- **Tienda.** `apps/shop/src/lib/order-status.ts` tiene `ORDER_STATUS_TEXT` por estado; lo usan `OrderStatusBlock.astro` y `apps/shop/src/pages/cuenta/pedidos.astro` (`statusOf`). `apps/shop/src/scripts/order-live.ts` deja de leer el pedido en `PAID`. `apps/shop/src/lib/orders.ts` define `PublicOrder` y lo devuelve sin normalizar (`body as PublicOrder`, línea 64). La tienda ya dice «Recojo en el showroom» (`CheckoutForm.astro`, `pedido/[id].astro`).
- **Panel.** `apps/admin/src/components/OrdersBoard.tsx` tiene las pestañas (`Tabs`, con «Pagados» como `grupo=pagados`), `parseView`, `viewSearch`, `listQuery` (Despacho siempre pide `group=paid`; buscar sin pestaña no manda `group`), `OrderRow` y `RowNotice`. `OrderDetail.tsx` ya muestra la modalidad (`DELIVERY = { DELIVERY: 'A domicilio', PICKUP: 'Recojo en el showroom' }`), «Abrir chat» y, con `canOperate`, «Confirmar pago» y «Cancelar pedido». `ConfirmDialog.tsx` muestra «Enviando…» mientras espera; `paid-order-hold` le suma la prop `message`. `apps/admin/src/components/ui.tsx` tiene `Field` (un `input`) y `SelectField`, sin `textarea` ni radios. `normalizeOrder` (`apps/admin/src/lib/orders.ts:166`) lleva el detalle a la forma de la lista. `apps/admin/src/lib/proxy-paths.ts` ya deja pasar `orders/...` con cualquier método. Despacho entra a `/pedidos` (`canOperate` falso). `apps/admin/e2e/support/session.ts:57` (`createWebOrder`) fija `deliveryMode: 'PICKUP'`.
- **Inventario.** `POST /inventory/commands` con `RECEIVE`, `WITHDRAW` o `ADJUST` existe para Gerente y Despacho, y el panel lo usa desde «Inventario» (`apps/admin/src/components/CellPanel.tsx`, «Ingresar» y el ajuste por conteo).
- **Glosario.** `.ux/standard/users.md` define «Recojo» como «Retirar el pedido en el almacén»; `openspec/config.yaml` dice que el almacén «también hace de showroom».

## Goals / Non-Goals

**Goals:**
- Cumplir la puerta de `order-delivery` del roadmap.
- Que el paso de entrega no toque la máquina de estados del pedido ni la de las reservas.
- Que Despacho haga todo su trabajo desde un teléfono de 360 px, con una acción principal por vista.

**Non-Goals:**
- Costo de envío, zonas, repartidores o un paso «Enviado» (Open Questions).
- Que la clienta escriba la dirección de entrega en la tienda (Open Questions).
- Cancelar un pedido `PAID` con devolución, por ejemplo con el par dañado o faltante (Open Questions). Mientras tanto se hace fuera del sistema: la devolución del dinero se acuerda en el chat, el Gerente corrige el inventario desde «Inventario» (`POST /inventory/commands`, ajuste por conteo o ingreso), y el pedido queda en «Por preparar».
- Avisos automáticos a la clienta, también un botón «Avisar por WhatsApp» con el texto de cada paso: llegan con el canal de WhatsApp.
- Resaltar un pedido pagado que lleva muchas horas sin preparar: el orden del más antiguo primero ya lo pone arriba.
- Deshacer un paso.

## Decisions

### D1. El paso de entrega es un dato aparte del estado

Columnas nuevas en `orders`:
- `delivery_status varchar(10) NOT NULL DEFAULT 'PENDING'` con CHECK `CK_orders_delivery_status`: `IN ('PENDING','PREPARED','DELIVERED')`.
- `prepared_at timestamptz`, `prepared_by uuid`, `delivered_at timestamptz`, `delivered_by uuid`.
- `delivery_address varchar(300)`.

CHECK nuevos:
- `CK_orders_delivery_paid`: `delivery_status = 'PENDING' OR status = 'PAID'`.
- `CK_orders_delivery_address`: `delivery_address IS NULL OR delivery_mode = 'DELIVERY'`.
- `CK_orders_delivery_prepared`: `delivery_status = 'PENDING' OR (prepared_at IS NOT NULL AND prepared_by IS NOT NULL)`.
- `CK_orders_delivery_delivered`: `delivery_status <> 'DELIVERED' OR (delivered_at IS NOT NULL AND delivered_by IS NOT NULL)`.
- `CK_orders_delivery_ready_address`: `delivery_status = 'PENDING' OR delivery_mode = 'PICKUP' OR delivery_address IS NOT NULL`.

Sin índice nuevo: la lista lee decenas de pedidos pagados, y `admin-orders-crm` lo suma si el tablero lo necesita.

Se guarda quién marcó cada paso (`prepared_by`, `delivered_by`); el panel muestra solo la hora. La persona sirve para aclarar un error con el equipo sin abrir la base a mano.

Por qué: un pedido `PAID` ya es final para las reservas, la conciliación, cancelar y la tienda. Un estado nuevo (`PREPARED`, `DELIVERED` en `OrderStatus`) obligaría a revisar cada regla que pregunta por `PAID`: las reglas de `order-reconcile.ts`, `CANCELLABLE`, `onlyPaid`, el grupo `paid`, `HELD_UNITS`, la vista pública y el sondeo de la tienda. Por eso la hoja de ruta habla de «estados» y este change los guarda como un paso aparte; el seguimiento del roadmap lo corrige.

Alternativa descartada: una tabla de entregas aparte. Un pedido tiene una sola entrega y no hay entregas parciales; una tabla suma una lectura a cada respuesta sin ganar nada.

### D2. Dominio: funciones puras y un objeto de valor

- `services/api/src/orders/domain/value-objects/clean-text.ts`: `cleanText(raw)` con las reglas de `cleanName` (quita control y dirección de escritura, saltos por espacios, junta espacios, recorta). `PlaceWebOrderUseCase.cleanName` pasa a usarla, sin cambiar su comportamiento. Se mueve porque la dirección de entrega necesita las mismas reglas y así hay una sola copia.
- `services/api/src/orders/domain/value-objects/delivery-address.vo.ts`: `DeliveryAddress.parse(raw): DeliveryAddress | null` (texto limpio de 5 a 300 caracteres; si no, nulo). Es un objeto de valor y no una validación suelta del caso de uso para que `Order.setDelivery` reciba un tipo que ya pasó la regla: ningún camino guarda una dirección sin limpiar.
- `services/api/src/orders/domain/value-objects/order-values.ts`: `DELIVERY_STATUSES = ['PENDING', 'PREPARED', 'DELIVERED'] as const` y su tipo `DeliveryStatus`.
- `services/api/src/orders/domain/entities/order-delivery.ts`, funciones puras sobre `OrderProps`:
  - `markPreparedChange(props, by, now)`: `PAID` y `PENDING` → `PREPARED` con `preparedAt` y `preparedBy`; `PREPARED` o `DELIVERED` → `SAME`; `PAID`, `PENDING` y a domicilio sin dirección → `ADDRESS_MISSING`; otro estado → `CONFLICT`.
  - `markDeliveredChange(props, by, now)`: `PAID` y `PREPARED` → `DELIVERED` con `deliveredAt` y `deliveredBy`; `DELIVERED` → `SAME`; si no → `CONFLICT`.
  - `setDeliveryChange(props, mode, address)`: `CANCELLED`, `REJECTED` o paso `DELIVERED` → `CONFLICT`; `PICKUP` guarda la dirección nula aunque se haya enviado una; `DELIVERY` guarda la dirección. Vale en cualquier otro estado, también antes del pago.
- `Order` suma `markPrepared(by, now)`, `markDelivered(by, now)`, `setDelivery(mode, address, now)` y los getters `deliveryStatus`, `preparedAt`, `preparedBy`, `deliveredAt`, `deliveredBy`, `deliveryAddress`. Un resultado `SAME` o `CONFLICT` no toca `updatedAt`. Ningún paso publica eventos.

Por qué la dirección se exige al preparar y no al pagar: el pedido web no la pide (`CheckoutForm.astro`) y el equipo la consigue en el chat. Preparar es el último momento antes de que el par salga. Atención puede escribirla antes del pago, en cuanto la clienta la manda.

### D3. Aplicación: dos casos de uso

- `services/api/src/orders/application/use-cases/advance-delivery.use-case.ts`: `AdvanceDeliveryUseCase` con `{ orderId, step: 'PREPARED' | 'DELIVERED', by, onlyPaid }`. Un id que no es uuid → `OrderNotFoundError` (`isOrderId`). Dentro de un solo `modify`: con `onlyPaid` y un pedido no `PAID`, `NOT_FOUND`; si no, el paso. Después: `NOT_FOUND` → `OrderNotFoundError`; `CONFLICT` → `OrderTransitionConflictError`; `ADDRESS_MISSING` → `DeliveryAddressMissingError` (nuevo, `ConflictError` con código `DELIVERY_ADDRESS_MISSING`, en `services/api/src/orders/domain/errors/order.errors.ts`).
- `services/api/src/orders/application/use-cases/set-delivery.use-case.ts`: `SetDeliveryUseCase` con `{ orderId, deliveryMode, address, onlyPaid }`. Valida antes del `modify`: `deliveryMode` en `DELIVERY_MODES` y, con `DELIVERY`, `DeliveryAddress.parse(address)`; los problemas salen juntos en un `FieldValidationError` (`deliveryMode`, `address`). Con `PICKUP` no mira `address`. Después, como el anterior.
- **Los dos responden como `GetOrderUseCase`:** después del `modify` leen `OrderReservationsPort.listByHolder(order.id)` y devuelven `{ order: toOrderResult(order, snapshots), deliveryAddress }` (`DeliveryResult`). La dirección sale del mismo `modify` que la modalidad, y el controlador la pone en `contact.deliveryAddress`: releer el contacto aparte podría mezclar la modalidad de una edición con la dirección de otra hecha a la vez. Así la respuesta de un `PUT` sobre un pedido `RESERVED` trae `reservationStatus` y `expiresAt` en cada línea, y el panel sigue mostrando «Apartado hasta» después de guardar la entrega; y la de un `PAID` trae los mismos datos de la venta que `GET /orders/:id`.
- `GetOrderContactUseCase` suma `deliveryAddress: order.deliveryAddress` a `OrderContact`.
- `OrderResult` y `toOrderResult` (`services/api/src/orders/application/dtos/order.dtos.ts`) suman `deliveryStatus`, `preparedAt`, `preparedBy`, `deliveredAt` y `deliveredBy`. La dirección no va en `OrderResult`: va solo en el contacto.

Alternativa descartada: responder sin leer reservas. Ahorra una lectura, pero un pedido no pagado vuelve sin el vencimiento de su reserva y la respuesta deja de ser igual a la de `GET /orders/:id`.

Alternativa descartada: un caso de uso por paso (`MarkPreparedUseCase`, `MarkDeliveredUseCase`). Serían dos copias de la misma secuencia; el paso es un dato del comando, como `group` en la lista.

### D4. Rutas

En `OrdersController`, con `@Roles('ATENCION', 'GERENTE', 'DESPACHO')` y `onlyPaid: !seesAllOrders(user)`:

- `POST /orders/:id/prepared` y `POST /orders/:id/delivered`: `@HttpCode(200)`, sin cuerpo; `by` es el id de la sesión. Responden con `this.respond(order)`, que ya existe.
- `PUT /orders/:id/delivery`: cuerpo `{ deliveryMode: string, address?: string | null }` validado con zod en `services/api/src/orders/infrastructure/http/orders.dto.ts` (`setDeliverySchema`: dos campos opcionales de texto, el caso de uso decide). Responde con `this.respond(order)`.

Cada método lleva sus decoradores escritos, como `cancel` (líneas 97-100). Las rutas del personal no llevan `@Public()` ni `@CustomerRoute`, así que `test/accounts/route-separation.e2e-spec.ts` las cubre sin cambios.

### D5. Lista por paso de entrega

- `DeskFilter` suma `delivery: DeliveryStatus | null`. `ListOrdersQuery` (`desk.dtos.ts`) suma `delivery: string | null`; `ListOrdersUseCase.validate` lo traduce (`pending` → `PENDING`, `prepared` → `PREPARED`, `delivered` → `DELIVERED`) o suma un problema en `delivery`. Sin `delivery`, el filtro lleva `delivery: null`.
- `SqlOrderDeskReader`:
  - La condición sale de un mapa fijo por `DeliveryStatus`, con el valor escrito en el texto (`o.status = 'PAID' AND o.delivery_status = 'PENDING'`), en lugar de la del grupo. No usa un parámetro nuevo: el valor ya pasó la validación, el mapa no acepta otro, y la búsqueda sigue en `$3`.
  - `PAGE_IDS(where, orderBy, limit, offset)` recibe el orden: `o.created_at DESC, o.number DESC` sin `delivery` (como hoy); `o.paid_at ASC, o.number ASC` con `PENDING` o `PREPARED`; `o.delivered_at DESC, o.number DESC` con `DELIVERED`.
  - `ROWS` suma `o.paid_at`, `o.delivery_status` y `o.delivery_address`; `DeskDbRow` suma `paid_at`, `delivery_status` y `delivery_address`; `toRow` los copia.
- `DeskRow` suma `paidAt`, `deliveryStatus` y `deliveryAddress`. `toListed` (`list-orders.use-case.ts`) suma al ítem `paidAt`, `deliveryStatus` y `contact.deliveryAddress`; `ListedOrder` (`desk.dtos.ts`) suma los tipos.
- La ruta lee `delivery` de `listOrdersQuerySchema`. Con `delivery` y `q` juntos, la API combina los dos; el panel no los manda juntos (D8).

Alternativa descartada: valores nuevos de `group` (`paid_pending`, `paid_prepared`, …). `group` es la pestaña y `delivery` un filtro dentro de «Pagados»; mezclarlos duplica la pestaña en tres valores y complica el buscador.

Alternativa descartada: un solo orden para los tres pasos. En «Por preparar» y «Preparados» importa lo que lleva más tiempo esperando; en «Entregados», lo último que salió, que es lo que el equipo vuelve a mirar.

### D6. Vista pública y «Mis pedidos»

- `AccountOrderRow` suma `deliveryStatus`. `SqlAccountOrdersReader`, su fake (`services/api/src/orders/testing/in-memory-account-orders.reader.ts`) y su contrato (`services/api/src/orders/testing/account-orders.reader.contract.ts`) lo leen.
- `publicOrderFrom` copia `deliveryStatus`; `toPublicOrder` lo toma del `OrderResult`. `PublicOrderResult` (`services/api/src/orders/application/dtos/public-order.dtos.ts`) lo suma.
- Las listas de claves:
  - `public-order.spec.ts`: `deliveryStatus` entra en `ALLOWED_ORDER`; `deliveryAddress`, `preparedAt`, `preparedBy`, `deliveredAt` y `deliveredBy` entran en `FORBIDDEN_MORE`.
  - `account-orders.use-cases.spec.ts`: `deliveryStatus` entra en sus claves públicas; `deliveryAddress` en `FORBIDDEN`.
  - `public-orders-api.e2e-spec.ts`: `deliveryStatus` entra en `ALLOWED`.
  - `order-results-whitelist.spec.ts`: `deliveryAddress` entra en `PERSONAL_KEYS` (en la tarea 2.1, cuando el contacto la suma).

### D7. Tienda

- `apps/shop/src/lib/orders.ts`: `PublicOrder.deliveryStatus?: 'PENDING' | 'PREPARED' | 'DELIVERED'`, opcional para leer una API anterior.
- `apps/shop/src/lib/order-status.ts`: `orderStatusText(status, deliveryStatus, deliveryMode): StatusText` toma `deliveryStatus ?? 'PENDING'` y devuelve el texto de `ORDER_STATUS_TEXT`, salvo para un `PAID` preparado o entregado, con los textos del spec `shop-checkout`. Es el único lugar que resuelve el valor ausente.
- `OrderStatusBlock.astro` recibe `deliveryStatus` y `deliveryMode` y usa `orderStatusText`; `pedido/[id].astro` se los pasa. `cuenta/pedidos.astro` usa `orderStatusText(...).title`.
- `privacidad.astro` suma la dirección de entrega a lo que se guarda.
- El sondeo no cambia: se detiene en `PAID`. La clienta ve el paso al abrir la página o con «Actualizar estado». Seguir leyendo un pedido pagado cada 10 s durante días no vale la carga.

### D8. Panel

**Vocabulario.** Un término por concepto, en el panel y en la tienda:
- Modalidad: «Recojo en el showroom» y «A domicilio», como ya dicen la tienda y el panel. El glosario de `.ux/standard/users.md` pasa a «Recojo: retirar el pedido en el showroom, que es el almacén», con su entrada en `.ux/standard/CHANGELOG.md`.
- Paso: «Por preparar», «Preparado», «Entregado»; los filtros, en plural: «Por preparar», «Preparados», «Entregados» (`?entrega=preparar|preparados|entregados`).
- Dato: «Dirección de entrega», en la etiqueta, en los avisos y en los errores.
- La tienda le habla a la clienta con «Listo para recoger» y «Listo para enviar» para el paso «Preparado»: es el mismo paso dicho desde su lado.

**Piezas.**
- `apps/admin/src/lib/orders.ts`: tipo `DeliveryStatus`; `Order` suma `paidAt`, `deliveryStatus`, `preparedAt`, `deliveredAt` y `contact.deliveryAddress`, con valores por defecto en `normalizeOrder` (`PENDING` y nulos); `DELIVERY_FILTERS = { preparar: 'pending', preparados: 'prepared', entregados: 'delivered' }`; `deliveryStepText(order, now)` («Pagado hace 2 h», «Preparado», «Entregado el 15/12, 15:00», en `America/La_Paz`); `nextDeliveryAction(order)` (`'address' | 'prepare' | 'deliver' | null`); `receiverName(order)` (`recipientName` si existe; si no, `contact.name`; si no, «la clienta»).
- `OrdersBoard.tsx`: `parseView` lee `entrega` (por defecto `preparar` en «Pagados»); `viewSearch` la escribe; `listQuery` manda `delivery` cuando la vista es «Pagados» y no hay texto de búsqueda. Con texto de búsqueda no manda `delivery` ni marca un filtro: Despacho encuentra cualquier pedido pagado por código, nombre o teléfono. Una fila de filtros (`DeliveryFilters`, enlaces con `aria-current="page"` en el activo) bajo las pestañas en «Pagados». `OrderRow` suma, en «Pagados», la modalidad, la dirección de entrega o «Falta la dirección de entrega», y `deliveryStepText`. Un texto vacío por filtro.
- `apps/admin/src/components/ui.tsx` suma `TextAreaField`, igual a `Field` pero con `textarea` (etiqueta visible, ayuda con `aria-describedby`, error con icono y `aria-invalid`). Los radios de la modalidad van escritos en `DeliveryBlock`, en un `fieldset` con `legend`: es su único uso y no justifica un componente.
- `apps/admin/src/components/DeliveryBlock.tsx` (nuevo): el bloque «Entrega» del detalle. Muestra la modalidad, la dirección de entrega y el paso con su hora (la persona no se muestra); la acción principal de `nextDeliveryAction`; «Editar entrega» como acción secundaria, que abre un formulario en el mismo bloque. «Marcar entregado» abre `ConfirmDialog` con el título «¿Ana ya recibió el pedido A-0012?» (con `receiverName`), el `message` «Márcalo cuando el pedido esté en sus manos, también si va a domicilio.» y los botones «Marcar entregado» y «Volver». Mientras espera, el diálogo dice «Enviando…», su texto de siempre. Cada envío del bloque desactiva su botón y lo cambia a «Guardando…» hasta la respuesta.
- `OrderDetail.tsx`: con el pedido `PAID`, `DeliveryBlock` va antes de las demás acciones y su acción es la principal de la vista; «Abrir chat» queda secundaria. Lo ven los tres roles. Fuera de `PAID`, y si el pedido no está cancelado ni rechazado, `DeliveryBlock` muestra solo la modalidad, la dirección de entrega y «Editar entrega» para quien opera (Atención y Gerente), sin acción principal.
- No hace falta tocar `proxy-paths.ts`: ya deja pasar `orders/...`.

**Cómo se hace** (lo que se ve está en los escenarios de `admin-orders`):
- Formulario: `fieldset` con `legend` «¿Cómo se entrega?» y dos radios; con «A domicilio», `TextAreaField` «Dirección de entrega» con la ayuda «Calle, número, zona y una referencia». Se valida al guardar, no al escribir. El error va bajo el campo y el foco pasa al campo. Lo escrito se conserva con cualquier error, también uno de red. «Guardar» queda activo.
- Después de marcar: una región `aria-live="polite"` del bloque anuncia el paso nuevo y el foco pasa a la acción principal nueva o, si ya no hay, al texto del paso. Al cerrar el diálogo, el foco vuelve al botón que lo abrió.
- Un 409 muestra el motivo en palabras en el bloque y vuelve a leer el pedido con `GET /orders/:id`. Un error de red muestra «No se pudo guardar. Revisa la conexión» con «Reintentar».
- Fechas: «Pagado hace 2 h» lleva la fecha y la hora completas en `title` y en un `time` con `datetime`.
- Tamaños: en el teléfono, la acción principal del bloque ocupa el ancho del bloque y mide al menos 44 px; los filtros son tres enlaces de al menos 44 px de alto, separados 8 px, en una fila que cabe a 360 px (si no cabe, la fila se desplaza sola, nunca la página).
- Cómo termina: para Despacho, el flujo termina cuando el pedido pasa a «Entregados»; el bloque muestra «Entregado el 15/12, 15:00» con un enlace «Volver a Preparados».

Por qué sin permiso nuevo: los tres roles marcan los pasos (el equipo son 3 personas) y todos los que entran a `/pedidos` son esos tres.

### D9. Migración

`1795200000002-AddOrderDelivery` (clase `AddOrderDelivery1795200000002`, en `services/api/src/shared/infrastructure/database/migrations/`): `up` suma las columnas y los cinco CHECK de D1. Los pedidos que ya existen quedan `PENDING`. `down` borra los CHECK y las columnas (se pierden los pasos y las direcciones; lo dice un comentario).

No hay una instalación en producción ni pedidos reales: no hace falta marcar los pedidos `PAID` viejos.

## Risks / Trade-offs

- **[Un toque equivocado en «Entregado»]** No se puede deshacer. Mitigación: el diálogo con el código, el nombre de quien recibe y qué significa «Entregado». Corregirlo pide al desarrollador (Open Questions).
- **[La clienta no ve el cambio sin recargar]** La página deja de leer en `PAID`. Se acepta: el equipo le escribe por WhatsApp en cada paso.
- **[La dirección de entrega es un dato personal nuevo]** Mitigación: va solo en el contacto del personal, las listas de claves la prohíben en la vista pública y en «Mis pedidos», y la política de privacidad la nombra.
- **[Modalidad equivocada en un pedido web]** La clienta eligió «A domicilio» o «Recojo en el showroom» en la tienda; el equipo la corrige en el panel con lo que diga el chat.
- **[La modalidad cambia con el pedido ya preparado]** Se permite hasta «Entregado», porque la clienta puede cambiar de idea con el par ya en la bolsa. La página de la clienta pasa de «Listo para enviar» a «Listo para recoger» (o al revés) sin aviso; el equipo se lo dice en el chat, que es donde acordaron el cambio.
- **[Pedido pagado que no se puede entregar]** Un par dañado o faltante no tiene salida en el sistema: el pedido queda en «Por preparar». Mientras el dueño decide (Open Questions), el dinero se devuelve fuera del sistema y el Gerente corrige el inventario desde «Inventario».

## Migration Plan

No hay una instalación en producción ni pedidos reales, así que no hay datos que corregir.

1. Desplegar la API: la migración corre sola. No hay variables nuevas.
2. Desplegar la tienda y el panel, en cualquier orden: la tienda lee un `deliveryStatus` ausente como `PENDING`.

Vuelta atrás: el `down` borra las columnas; la API anterior no las lee.

## Open Questions

Para el dueño. Cada una tiene un valor inicial con el que este change se aplica.

| Pregunta | Opciones | Valor inicial | Quién decide |
|---|---|---|---|
| ¿Quién escribe la dirección de entrega, y cuándo? | (a) el equipo, en el panel, con lo que dice el chat; Atención puede escribirla antes del pago; sin dirección no se marca «Preparado»; (b) la clienta, en el formulario de la tienda al elegir «A domicilio» | (a) | El dueño |
| ¿Cuánto cuesta el envío y dónde se cobra? | (a) fuera del sistema, se acuerda en el chat; (b) un monto fijo sumado al total; (c) por zona | (a) | El dueño |
| ¿Se puede deshacer un paso? | (a) no, el diálogo de «Entregado» es la protección; (b) el Gerente puede volver un paso atrás | (a) | El dueño, si aparece un error real |
| ¿Qué pasa con un pedido pagado que no se puede entregar (par dañado o faltante)? | (a) fuera del sistema: devolución en el chat y ajuste de inventario del Gerente; el pedido queda en «Por preparar»; (b) el Gerente lo cancela con devolución en el sistema, en un change propio | (a) | El dueño |

Ninguna cambia los specs de este change: (b) de la primera suma un campo a la tienda, (b) o (c) de la segunda cambian el total, y (b) de la cuarta suma una salida al pedido `PAID`, cada una en un change propio.

## Para los changes siguientes

- **`admin-orders-crm`:** el tablero puede contar pedidos por paso de entrega con `delivery_status`; si la lista crece, ahí va un índice sobre `(delivery_status, paid_at)`.
- **`whatsapp-channel` y el agente:** avisar a la clienta al preparar o entregar pide un evento (`order.delivery_advanced`) que este change no publica a propósito.

## Anexo A. Ubicación de cada pieza

| Pieza | Capa | Archivo | Crea o modifica |
|---|---|---|---|
| `DELIVERY_STATUSES` | domain | `services/api/src/orders/domain/value-objects/order-values.ts` | modifica |
| `cleanText` | domain | `services/api/src/orders/domain/value-objects/clean-text.ts` | crea |
| `DeliveryAddress` | domain | `services/api/src/orders/domain/value-objects/delivery-address.vo.ts` | crea |
| `markPreparedChange`, `markDeliveredChange`, `setDeliveryChange` | domain | `services/api/src/orders/domain/entities/order-delivery.ts` | crea |
| `Order` (métodos y getters) | domain | `services/api/src/orders/domain/entities/order.entity.ts` | modifica |
| `DeliveryAddressMissingError` | domain | `services/api/src/orders/domain/errors/order.errors.ts` | modifica |
| `DeskFilter.delivery`, `DeskRow` | domain | `services/api/src/orders/domain/order-desk.reader.port.ts` | modifica |
| `AccountOrderRow.deliveryStatus` | domain | `services/api/src/orders/domain/account-orders.reader.port.ts` | modifica |
| `AdvanceDeliveryUseCase` | application | `services/api/src/orders/application/use-cases/advance-delivery.use-case.ts` | crea |
| `SetDeliveryUseCase` | application | `services/api/src/orders/application/use-cases/set-delivery.use-case.ts` | crea |
| `OrderResult`, `OrderContact` | application | `services/api/src/orders/application/dtos/order.dtos.ts` | modifica |
| `ListOrdersQuery`, `ListedOrder` | application | `services/api/src/orders/application/dtos/desk.dtos.ts` | modifica |
| `PublicOrderResult` | application | `services/api/src/orders/application/dtos/public-order.dtos.ts` | modifica |
| `publicOrderFrom`, `toPublicOrder` | application | `services/api/src/orders/application/support/public-order.ts` | modifica |
| `ListOrdersUseCase`, `toListed` | application | `services/api/src/orders/application/use-cases/list-orders.use-case.ts` | modifica |
| `GetOrderContactUseCase` | application | `services/api/src/orders/application/use-cases/get-order-contact.use-case.ts` | modifica |
| `PlaceWebOrderUseCase.cleanName` usa `cleanText` | application | `services/api/src/orders/application/use-cases/place-web-order.use-case.ts` | modifica |
| Filas y guardado (`ORDER_COLUMNS`, `OrderRow`, `UPDATE_ORDER`, `updateParams`) | infrastructure | `services/api/src/orders/infrastructure/persistence/order.rows.ts`, `typeorm-orders.repository.ts` | modifica |
| `SqlOrderDeskReader` (`PAGE_IDS`, `ROWS`, `DeskDbRow`, `toRow`) | infrastructure | `services/api/src/orders/infrastructure/persistence/sql-order-desk.reader.ts` | modifica |
| `SqlAccountOrdersReader` | infrastructure | `services/api/src/orders/infrastructure/persistence/sql-account-orders.reader.ts` | modifica |
| Rutas y esquemas | infrastructure | `services/api/src/orders/infrastructure/http/orders.controller.ts`, `orders.dto.ts` | modifica |
| Registro de los casos de uso | infrastructure | `services/api/src/orders/orders.module.ts` | modifica |
| Fakes y contratos | testing | `services/api/src/orders/testing/in-memory-order-desk.reader.ts`, `in-memory-account-orders.reader.ts`, `orders-repository.contract.ts`, `order-desk.reader.contract.ts`, `account-orders.reader.contract.ts`, `order-builders.ts` | modifica |
| Migración | shared | `services/api/src/shared/infrastructure/database/migrations/1795200000002-AddOrderDelivery.ts` | crea |
| Esquema documentado | docs | `docs/database.dbml` | modifica |
| Rutas y paso de entrega del contexto `orders` | docs | `services/api/ARCHITECTURE.md` | modifica |
| Glosario | docs | `.ux/standard/users.md`, `.ux/standard/CHANGELOG.md` | modifica |

La tienda y el panel listan sus archivos en D7, D8 y en sus tareas.

## Anexo B. Pruebas de contrato por puerto

No hay puertos nuevos. Cambian tres:

| Puerto | Implementación | Fake | Contrato |
|---|---|---|---|
| `OrdersRepository` | `TypeOrmOrdersRepository` | `InMemoryOrdersRepository` | `orders-repository.contract.ts` suma: un pedido `PAID` a domicilio guardado con los seis campos se lee igual; `modify` que pasa de `PICKUP` a `DELIVERY` con dirección se lee igual |
| `OrderDeskReader` | `SqlOrderDeskReader` | `InMemoryOrderDeskReader` | `order-desk.reader.contract.ts` suma: filtro `delivery` con sus dos órdenes, combinado con la búsqueda; los campos nuevos de la fila |
| `AccountOrdersReader` | `SqlAccountOrdersReader` | `InMemoryAccountOrdersReader` | `account-orders.reader.contract.ts` suma `deliveryStatus` |
