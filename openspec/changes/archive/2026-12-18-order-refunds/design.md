# Design

## Context

Ver el motivo en `proposal.md`. Lo que ya existe y condiciona el cómo:

- Cerrar con devolución (`RETURNED`) y cancelar con pago anotado (`CANCELLED_WITH_PAYMENT`) ya existen. Ninguno dice si el dinero volvió.
- Las funciones puras de `orders/domain/entities/` deciden, y `OrdersRepository.modify` bloquea la fila del pedido, guarda, publica los eventos y anota el historial en una transacción. Después avisa a la página de la clienta si cambió `visibleState`.
- `modify` lee el pedido con `SELECT … FOR UPDATE` y las líneas en otra consulta, después del bloqueo.
- `confirmClosed` guarda el pago de un pedido cerrado y responde 409 igual: lo que cambia se guarda aunque la respuesta sea un conflicto.
- `CancelOrderCommand` no trae quién cancela.
- El inventario convierte `order.returned` en ingresos con la clave `order-return:<orderId>:<lineNo>`: una sola por línea. Dos devoluciones de la misma línea chocarían.
- El panel lee el historial solo de pedidos `PAID`. Para elegir una opción entre pocas ya tiene `Option` y `OptionGroup` (`components/ui/option.tsx`).

### Lo que dijo el dueño

- «No hay saldo a fabor eso hace que tengamos un dinero virtual […] mejor si nunca retenemos su dienro» (2026-12-17). Reemplaza lo que había dicho ese día: dinero «o una nota de devlucion en nuestras cajas».
- «explicame el proceso en maquina de estado porque asi lo estamos construyendo todo» (2026-12-17).
- «hay que gestionar deboluciones» cuando pagó dos pares y aparece uno (2026-12-17).
- El celular primero, «tiene que verse muy bien»; ver información va en una página, no en una ventana (2026-12-17).
- Los textos para la clienta, con «ineneria e y p[sicologia de ventas» (2026-12-17).
- Sobre llevar la caja completa o solo anotar las devoluciones: «Nose como o aremos» (2026-12-17). Sigue abierto.

### Palabras de este documento

- **Devolución:** dinero que hay que darle a la clienta, con su estado. **Cierre:** el «Cerrar con devolución» de `dispatch-board`. **Registrar** una devolución es pasarla a `DONE`; **anotar dinero por devolver** es abrirla.
- **Apartar un par:** sacarlo del pedido con una devolución `PAIRS`.
- **Viva:** una devolución que no está `VOID`.
- **Atención, Gerente y Despacho** son roles.
- **Pago anotado:** `paymentClaimedAt` no nulo: alguien del equipo anotó que la clienta pagó.
- **Paso** es `deliveryStatus`; **estado** es el `status` del pedido o de la devolución, según de cuál se hable. `RETURNED` es un paso: un pedido cerrado con devolución sigue `PAID`.
- **Corregir** es la ruta `reopen`. El «Deshacer» del mensaje hace lo mismo.
- **`key`:** un uuid que cada ventana crea al abrirse y repite en cada reintento. Dice qué intento llega.

### Lo que se decidió en este plan

- Solo se anota la devolución; no hay caja. Se puede sumar después leyendo estas mismas filas.
- Una devolución tiene tres estados, y un pedido puede tener varias.
- Nacen solas al cerrar, al cancelar con pago y al confirmar un pago en un pedido cancelado o rechazado. Un pedido vencido con pago no abre una: todavía se puede revivir. Un pedido tiene como mucho una `UNUSED`.
- Se registra una sola vez y por un medio. Si se devuelve en dos partes, primero se anota el resto como «Otro motivo» y después se registra lo enviado, con una nota.
- Devolver menos que el monto pide una nota: cubre la rebaja acordada en el chat, porque el pedido guarda el precio de lista.
- Un par no se aparta con el pedido en camino: todavía no está en el showroom.
- Un par devuelto después de la entrega no cambia el paso: el pedido se entregó.
- La pestaña muestra las de otro día como aviso. No hay plazo prometido a la clienta.
- A la clienta se le dice el monto solo cuando ya se devolvió: antes puede cambiar.
- Abrir, registrar, corregir y quitar es de Atención y el Gerente. Despacho solo lo ve.
- El par que se marca «Vuelve a la venta» se suma solo al inventario, igual que en el cierre.
- «Mis pedidos» no lleva las devoluciones: la clienta las ve en la página del pedido, a un toque.

## Goals / Non-Goals

**Goals:**

- Que no se pierda de vista ningún dinero por devolver, venga de un cierre, de una cancelación o de un par suelto.
- Que dos personas no devuelvan lo mismo sin enterarse.
- Que el almacén prepare solo los pares que salen.

**Non-Goals:**

- Los de «Fuera de alcance» de `proposal.md`.
- Impedir que alguien registre sin haber pagado. Queda su nombre y la hora.
- Mostrar a la clienta qué par se apartó: se habla por el chat.

## Decisions

### D1. El recorrido

```
                 cerrar con devolucion              RETURN
                 pago en un cancelado o rechazado   UNUSED
                 apartar un par                     PAIRS
                 otro motivo                        EXTRA
                              |
                              v
        quitar          +-----------+   registrar
     +----------------- |    DUE    | ------------------+
     |                  +-----------+                   |
     v                    ^       ^                     v
+---------+   corregir    |       |    corregir    +---------+
|  VOID   | --------------+       +--------------- |  DONE   |
+---------+   (menos PAIRS)                        +---------+
```

| Estado | En el panel | En la tienda |
|---|---|---|
| `DUE` | «Por devolver Bs X» | «Tu dinero está seguro y te lo devolvemos…» |
| `DONE` | «Devuelto Bs X por QR» | «Te devolvimos Bs X el 17/12.» |
| `VOID` | En el historial. En el bloque, solo la última si todas están quitadas, o la `UNUSED` con el caso abierto | Nada |

Va aparte del estado del pedido porque el pago existió y un pedido puede tener varias devoluciones. Un estado «reembolsado» en `OrderStatus` tocaría la conciliación, la cancelación y los topes, y no serviría para un par de dos.

Una `PAIRS` quitada no vuelve: sus pares ya están otra vez en el pedido, que pudo avanzar. Se abre otra.

### D2. Las reglas en `domain`

| Pieza | Archivo en `orders/domain/` | Qué hace |
|---|---|---|
| Valores | `value-objects/refund-values.ts` | `REFUND_KINDS`, `REFUND_STATUSES`, `REFUND_METHODS`, `REFUND_MAX_CENTS` (2.000.000) |
| Datos y cuentas | `entities/order-refund.ts` | Tipos `OrderRefund` y `RefundLine`; `unitsOut(refunds, lineNo)`, `unitsLeft(props, lineNo)`, `pairsCents(props)` (precio de los pares que quedan), `addRefund(change, data, by, now)` y `refundDetail(code, cents, note)`. `OrderRefund` lleva las claves de «Pedido del personal» de D4 más `lastKey`; `RefundLine` es `{ lineNo, units, restock }` |
| Abrir | `entities/order-refund-open.ts` | `openRefundChange(props, input, by, now)` |
| Registrar, corregir, quitar | `entities/order-refund-settle.ts` | `settleRefundChange`, `reopenRefundChange`, `voidRefundChange` |
| Evento | `events/order-events.ts` | `OrderPairsReturned` (`order.pairs_returned`) |
| Errores | `errors/order.errors.ts` | `ORDER_REFUND_CONFLICT` (409) y `ORDER_REFUND_NOT_FOUND` (404) |

`OrderProps` suma `refunds: OrderRefund[]`, vacía al crear. Cada función devuelve `Change` más `result`: `DONE`, `SAME`, `CONFLICT` (paso o estado del pedido), `REFUND_CONFLICT`, `REFUND_NOT_FOUND` o `INVALID` con sus `fields`. Cada acción para en la primera que aplica:

Métodos de `Order`: `openRefund(input, by, now)`, `settleRefund(no, input, by, now)`, `reopenRefund(no, at, by, now)` y `voidRefund(no, input, by, now)`. `cancel` pasa a `cancel(snapshots, by, now, salesBlocked)`.

**Abrir**, con `no`:
1. Ya existe ese `no`: mismos `kind`, líneas (en cualquier orden), monto, nota y persona es `SAME`, y la respuesta trae su estado actual, también `VOID`; si no, `REFUND_CONFLICT`.
2. `no` no es el siguiente: `REFUND_CONFLICT`.
3. El pedido no está `PAID`, salvo una `EXTRA` en un `CANCELLED` o `REJECTED` con el pago anotado; o es `PAIRS` y el paso es `SENT` o `RETURNED`: `CONFLICT`.
4. Líneas repetidas, que no existen, con más unidades de las que quedan, o que dejan sin pares a un pedido sin entregar: `INVALID` en `lines`.
5. Abre. Si es `PAIRS` en `PREPARED`, vuelve a `PENDING` como `stepBackChange`, con su anotación. Guarda `afterDelivery` según el paso. Publica el evento si hay líneas con `restock`.

**Registrar**, con `key`: no existe, `REFUND_NOT_FOUND`; `DONE` con esa `key`, `SAME`; `DONE` con otra, `VOID`, o `DUE` cuya `lastKey` es la que llega, `REFUND_CONFLICT`; monto o nota inválidos, `INVALID`; registra y guarda la `key` en `lastKey`.

**Corregir**, con `at`: no existe, `REFUND_NOT_FOUND`; `DUE`, `SAME` sin mirar `at`; una `PAIRS` `VOID`, o `at` distinta al milisegundo de `doneAt` (si está `DONE`) o de `voidedAt` (si está `VOID`), `REFUND_CONFLICT`; vuelve a `DUE` y borra lo registrado o la quita, menos `lastKey`.

**Quitar**, con `key`: no existe, `REFUND_NOT_FOUND`; `VOID`, `SAME`; `DONE`, o `DUE` cuya `lastKey` es la que llega, `REFUND_CONFLICT`; una `PAIRS` fuera de los pasos de la spec, `CONFLICT`; nota inválida, `INVALID`; quita y guarda la `key` en `lastKey`. Si era `PAIRS` sin `afterDelivery` y el pedido estaba `PREPARED`, vuelve a `PENDING`.

Con la `key`, tres casos dejan de pasar sin aviso. Una respuesta perdida repite la misma `key` y recibe 200. Otro teléfono, aunque use la misma cuenta, trae otra `key` y recibe 409. Y un reintento que llega después de que alguien corrigió ese registro encuentra su propia `key` en una `DUE` y recibe 409, sin pisar la corrección.

Lo que cambia en lo que ya existe:

| Archivo | Cambio |
|---|---|
| `order-return.ts` | Después de cerrar, `addRefund` `RETURN` por `pairsCents`. Una línea sin pares es inválida en `restockLines`. `order.returned` lleva `unitsLeft`, no las unidades de la línea. |
| `order-cancel.ts` | Recibe `by`. Con pago anotado, además del caso, abre `UNUSED` por el total. |
| `order-confirm.ts` | `confirmClosed` anota el pago y responde 409, como hoy. Sin ninguna `UNUSED`, la abre por el total y abre el caso. Con una `DUE` o `DONE`, no abre nada más. Con una `VOID`, abre el caso sin otra devolución, para que alguien corrija la quitada. |
| `order-delivery-back.ts` | Desde `DELIVERED`, con una `PAIRS` viva y `afterDelivery`, `REFUND_CONFLICT`. Va después de mirar `SAME` y la hora. |

**El caso de atención** es el motivo de atención del pedido (`attentionReason`). Al registrar o quitar la `UNUSED`, si ese motivo es `CANCELLED_WITH_PAYMENT` o `PAYMENT_ON_CLOSED_ORDER`, se limpia. Registrar, quitar o corregir otra devolución no lo toca. Al corregir la `UNUSED`, si el pedido no tiene motivo de atención, vuelve: `CANCELLED_WITH_PAYMENT` si está `CANCELLED` y `PAYMENT_ON_CLOSED_ORDER` si está `REJECTED`; si ya tiene uno, queda como está. Se escribe sin `flagAttention`, para no publicar otro aviso.

### D3. Puertos

Ningún puerto nuevo. Cambian tres:

| Puerto | Cambio | Contrato |
|---|---|---|
| `OrdersRepository` | Misma forma: guarda y lee `refunds` | `testing/orders-refunds-repository.contract.ts`, nuevo |
| `OrderDeskReader` | Grupo `refund`, `refundDue` en la fila y `refundsDue(): Promise<number>` | `testing/order-desk.reader.contract.ts` |
| `ReturnRestockPort` | `statusOf(orderId, refs)`, con `refs` `{ refundNo: number \| null; lineNo }[]`; devuelve un estado o null por cada una, en el mismo orden | `testing/return-restock.contract.ts` |

`DispatchBoardReader` conserva su forma: las líneas del tablero llegan con las unidades que salen. `AccountOrdersReader` no cambia. Cada contrato corre contra su doble en memoria y contra Postgres.

- `refundDue` y `refundsDue` salen de subconsultas sobre `order_refunds WHERE status = 'DUE'`, nunca de un `JOIN` dentro de la consulta de las filas: esa ya une `order_lines` con `json_agg`, y cada línea saldría una vez por devolución. `refundsDue` es `count(DISTINCT order_id)`.
- El grupo `refund` filtra con `EXISTS (… 'DUE')` y ordena por la `opened_at` más antigua de sus `DUE`, y después por `number`.
- El tablero une `order_lines` con una subconsulta que suma las `units` de `order_refund_lines` de las `PAIRS` que no son `VOID`, por `(order_id, line_no)`. Resta eso a `units` y deja fuera las líneas que quedan en 0, sin otra consulta.

`TypeOrmOrdersRepository` lee las devoluciones en consultas aparte, **después** del bloqueo, como las líneas: dentro de la consulta que espera el bloqueo se leerían las de antes. Las leen los dos caminos que arman un pedido, `loadOrder` y `findByKey`. Guarda cada devolución con `INSERT … ON CONFLICT (order_id, refund_no) DO UPDATE` y sus líneas con `DO NOTHING`, porque no cambian. `visibleState` suma el número y el estado de cada devolución viva.

### D4. Rutas

| Ruta | Caso de uso | Cuerpo |
|---|---|---|
| `POST /orders/:id/refunds` | `OpenRefundUseCase` | `{ no, kind, lines?, amountCents?, note? }`; `lines` es `{ lineNo, units, restock }[]` |
| `POST /orders/:id/refunds/:no/done` | `SettleRefundUseCase` | `{ amountCents, method, note?, key }` |
| `POST /orders/:id/refunds/:no/reopen` | `ReopenRefundUseCase` | `{ at }` |
| `POST /orders/:id/refunds/:no/void` | `VoidRefundUseCase` | `{ note, key }` |

- Solo Atención y Gerente. Responden 200 con el pedido completo, como las demás, desde `DescribeStaffOrderUseCase` con los datos de su propio `modify`.
- Van en `http/order-refunds.controller.ts`. Los cuerpos validan solo la forma; un campo que falta o no vale es 422 y lo decide el caso de uso, con todos los inválidos juntos. Un tipo equivocado es 400.
- `kind` acepta solo `PAIRS` y `EXTRA`: los otros dos nacen solos, y pedirlos es 422 en `kind`. Los campos que no son de su motivo se ignoran, salvo `note`, opcional en `PAIRS`.
- Un id que no es uuid es 404 `ORDER_NOT_FOUND`. Un `:no` que no es un entero de 1 o más es 404 `ORDER_REFUND_NOT_FOUND`. El pedido se busca primero: con un id que no existe, siempre `ORDER_NOT_FOUND`, sea cual sea `:no`.
- `at` exige `Z` o desfase.
- `orders.controller.ts` pasa a `CancelOrderUseCase` quién cancela. `CancelOrderCommand.by` es obligatorio.
- `no` es el mayor número del pedido más 1, contando las `VOID`. `at` es `doneAt` si la devolución está `DONE` y `voidedAt` si está `VOID`. `key` es un uuid.
- En el cuerpo todo es `nullish`, también `lineNo`, `units` y `restock` dentro de `lines`. Lo que falta, un `amountCents` que no es entero o una `key` que no es uuid es 422 en su campo. Solo un tipo equivocado es 400.
- Errores: 404 `ORDER_NOT_FOUND` (el pedido) u `ORDER_REFUND_NOT_FOUND` (`:no`); 409 `ORDER_TRANSITION_CONFLICT` (el paso o el estado del pedido) u `ORDER_REFUND_CONFLICT` (la devolución); 422 con los campos que fallan, entre `kind`, `lines`, `amountCents`, `note`, `method`, `at`, `key` y `no`.
- `support/delivery-refusals.ts` suma `REFUND_NOT_FOUND` y `REFUND_CONFLICT`. `NOT_FOUND` sigue siendo el pedido.

**El contrato entre la API y las pantallas.** El panel y la tienda se escriben con esta tabla.

| Dónde | Claves |
|---|---|
| Pedido del personal: `refunds[]` | `no`, `kind`, `status`, `amountCents`, `note`, `openedAt`, `openedBy`, `afterDelivery`, `returnedCents`, `method`, `doneNote`, `doneAt`, `doneBy`, `voidNote`, `voidedAt`, `voidedBy`, `lines[]`; lo que no aplica, null |
| `refunds[].lines[]` | `lineNo`, `units`, `restock`, `state` (`APPLIED`, `PENDING`, `FAILED`, o null si no vuelve a la venta) |
| Línea del pedido del personal | suma `outUnits` |
| `GET /orders` | `refundsDue` (número, o null para Despacho), `serverNow` y, por ítem, `refundDue` (`{ cents, since }`, o null si no debe nada o si lee Despacho) |
| Vista pública: `refunds[]` | Sin las `VOID`: `status` (`DUE` o `DONE`), `cents` (lo devuelto, `returnedCents`) y `at` (`doneAt`); los dos null en una `DUE` |
| Historial | `kind` `REFUND_DUE`, `REFUND_DONE`, `REFUND_BACK` o `REFUND_VOID`; `detail` `<código> <centavos>` y, si hay nota, `: <nota>` |

- El código de `detail` es el motivo en `REFUND_DUE` y `REFUND_VOID`, el medio en `REFUND_DONE`, y en `REFUND_BACK` el medio que se borra, o `VOID`. En `REFUND_BACK`, los centavos y la nota son los que se borran: `returnedCents` y `doneNote` si estaba `DONE`, y `amountCents` y `voidNote` si estaba `VOID`. En `REFUND_DUE`, `amountCents` y `note`; en `REFUND_DONE`, `returnedCents` y `doneNote`; en `REFUND_VOID`, `amountCents` y `voidNote`. Ejemplo: `QR 25000: Pagó 250 por la rebaja`.
- `openedBy`, `doneBy` y `voidedBy` son ids, como `preparedBy`. El panel muestra nombres solo en el historial, que ya los resuelve.
- `refunds` y `outUnits` del personal no van en `OrderResult`. `refunds` va en `OrderDispatchData`, y `dispatchDataOf` lo arma desde la entidad. `staff-order-view.ts` suma `outUnits` a cada línea con `unitsOut` sobre esas devoluciones, y `DescribeStaffOrderUseCase` toma de ahí las líneas con `restock`.
- `lastKey` no sale en ninguna respuesta.
- La vista pública con devoluciones es un tipo nuevo, `PublicOrderView`: `PublicOrderResult` más `refunds`. `toPublicOrder` recibe las devoluciones del pedido y lo devuelve; `publicOrderFrom` y `publicOrderBody` no cambian. `GetPublicOrderUseCase` las toma de la entidad y `POST /public/orders` manda `[]`. «Mis pedidos» y `ChatOrderResult` siguen con lo de hoy, sin devoluciones.
- `order-results-whitelist.spec.ts` y `FORBIDDEN_KEYS` del agente suman `refunds`, `refundDue`, `refundsDue`, `amountCents`, `returnedCents`, `method`, `doneNote`, `voidNote`, `openedBy`, `doneBy`, `voidedBy`, `afterDelivery` y `outUnits`.

### D5. Los pares que vuelven

`order.pairs_returned` lleva los campos comunes, `refundNo`, `returnedBy` y `lines` (`lineNo`, `variantId`, `units`). `OrderEventReader` lo lee como otra forma de `RETURNED`, con `refundNo`, y `OrderEventsSubscriber` llama al mismo `EnqueueOrderReturnUseCase`.

- La clave es `order-return:<orderId>:<lineNo>` sin `refundNo`, como hoy, y `order-refund:<orderId>:<refundNo>:<lineNo>` con él: unos 55 caracteres de 64. Así dos devoluciones de una línea suman dos veces, y una entrega repetida, ninguna.
- Un evento propio, y no `order.returned` con un dato más, porque ese significa «el pedido se cerró».
- `restockState` no cambia: un ingreso que no existe 10 minutos después de abrir la devolución es `FAILED`.
- La vista del lector lleva `refundNo: number | null`: `order.returned`, también los ya guardados, da null. `orderReturnKey(orderId, lineNo, refundNo = null)` devuelve la clave de hoy con null y la `order-refund:…` con número. El suscriptor pasa `refundNo`.
- Quitar una devolución no descuenta el stock: el par pudo venderse. La ventana dice qué hacer según el ingreso de cada línea (`APPLIED`, `PENDING` o `FAILED`) y enlaza a Inventario. Si el equipo lo descuenta, un cierre posterior que lo marque «Vuelve a la venta» lo suma bien; si no, queda uno de más (Risks).

### D6. Datos

Migración `1795800000001-AddOrderRefunds`.

**`order_refunds`**, clave primaria `(order_id, refund_no)`, con borrado en cascada desde `orders`:

| Columna | Tipo |
|---|---|
| `refund_no` | `smallint`, 1 o más |
| `kind` (8), `status` (8), `method` (10) | `varchar` |
| `amount_cents`, `returned_cents` | `integer` |
| `note`, `done_note`, `void_note` | `varchar(300)` |
| `opened_at`, `done_at`, `voided_at` | `timestamptz` |
| `opened_by`, `done_by`, `voided_by` | `uuid`, sin clave foránea |
| `after_delivery` | `boolean NOT NULL DEFAULT false` |
| `last_key` | `uuid`: la `key` del último registro o de la última quita. Corregir no la borra |

| `CK_order_refunds_…` | Regla |
|---|---|
| `kind`, `amount` | Entre sus 4 valores; `amount_cents > 0` |
| `extra` | `kind <> 'EXTRA'`, o la nota no está vacía |
| `opened_by` | `opened_by IS NOT NULL OR kind = 'UNUSED'`: solo el relleno de pedidos anteriores va sin persona |
| `due` | `status = 'DUE'`: todo lo de registrar y de quitar, nulo, menos `last_key` |
| `done` | `status = 'DONE'`: `returned_cents`, medio (`QR`, `TRANSFER` o `CASH`), hora, persona y `last_key` no nulos; `returned_cents` entre 1 y `amount_cents`; nota no vacía si es menor; lo de quitar, nulo |
| `void` | `status = 'VOID'`: nota no vacía, y hora, persona y `last_key` no nulas; lo de registrar, nulo |

Las tres últimas van en un solo `CHECK`, `CK_order_refunds_state`, unidas con `OR`. Cada dato obligatorio se pide con `IS NOT NULL`, porque un `CHECK` deja pasar un resultado nulo, y cada nota obligatoria, con `IS NOT NULL AND length(btrim(…)) > 0`; en `extra`, `kind <> 'EXTRA' OR (note IS NOT NULL AND length(btrim(note)) > 0)`.

**`order_refund_lines`**, clave primaria `(order_id, refund_no, line_no)`, con `units > 0` y `restock`. Borrado en cascada desde `order_refunds`, y clave foránea a `order_lines (order_id, line_no)` con `ON DELETE CASCADE`: el borrado por plazo borra primero las líneas y después el pedido.

Índice `IDX_order_refunds_due ON order_refunds (opened_at, order_id) WHERE status = 'DUE'`.

**Lo que ya existe.** Por cada `CANCELLED` o `REJECTED` con `CANCELLED_WITH_PAYMENT` o `PAYMENT_ON_CLOSED_ORDER`, o con `SALE_AFTER_CLOSE` y `payment_claimed_at` no nulo, una `UNUSED` `DUE` por el total, desde `status_since` y a nombre de `payment_claimed_by`, con su `REFUND_DUE` en el historial si hay persona. El total es `SUM(units * price_cents)` con `JOIN order_lines`: un pedido sin líneas no entra. Los `RETURNED` no se rellenan: nacen con `dispatch-board`, que sale en el mismo despliegue.

**Reversa.** Borra las anotaciones `REFUND_*`, las dos tablas y nada más. Los casos de atención que se cerraron con su devolución siguen cerrados; por eso, al volver a subir, el relleno no abre otra vez una `UNUSED` que ya se había registrado o quitado.

`IDLE_ACCOUNT` suma: ningún pedido de la cuenta con una devolución `DUE`. Un pedido con devolución siempre tiene pago, así que el borrado por plazo de pedidos sin pago no lo alcanza.

### D7. Las pantallas del panel

```
 Pedidos (360 px)                        Pagina del pedido
+------------------------------------+  +------------------------------------+
| Pedidos                            |  | < Pedidos                          |
| [Esperando pago] [Atencion]        |  | A-0012   Cerrado con devolucion    |
| [Por devolver (2)] [Pagados]       |  |                                    |
| [Todos]                            |  | +--------------------------------+ |
|                                    |  | | Devolucion                     | |
| +--------------------------------+ |  | | Por devolver Bs 280,00         | |
| | A-0009  Maria                  | |  | | Pedido cerrado, desde el 17/12 | |
| | (!) Por devolver Bs 200,00     | |  | |                                | |
| |     hace 3 dias                | |  | | [   Registrar devolucion     ] | |
| +--------------------------------+ |  | | [   Pedirle su QR            ] | |
| +--------------------------------+ |  | | No hay nada que devolver       | |
| | A-0012  Ana                    | |  | +--------------------------------+ |
| | Por devolver Bs 280,00         | |  |                                    |
| |     desde hoy                  | |  | Pares                              |
| +--------------------------------+ |  | [foto] Mocasin 37 cafe             |
+------------------------------------+  +------------------------------------+

 Registrar devolucion (hoja)            Anotar dinero por devolver (hoja)
+------------------------------------+  +------------------------------------+
| Registrar devolucion               |  | Anotar dinero por devolver         |
| Primero devuelve el dinero y       |  | (o) Un par no sale o lo devolvio   |
| despues registralo: esta pantalla  |  | ( ) Otro motivo                    |
| no envia nada.                     |  |                                    |
|                                    |  | [x] Mocasin 37 cafe   Bs 200,00    |
| Monto   [ 280,00              ]    |  |     [ ] Vuelve a la venta          |
| ( ) QR  ( ) Transferencia          |  | [ ] Sandalia 36       Bs 280,00    |
| ( ) Efectivo                       |  |                                    |
| Nota    [                     ]    |  | Hay que devolverle Bs 200,00 a     |
|                                    |  | Ana. El pedido sale con 1 par.     |
| [     Ya devolvi Bs 280,00     ]   |  | [ Anotar Bs 200,00 por devolver ]  |
| [            Volver            ]   |  | [            Volver            ]   |
+------------------------------------+  +------------------------------------+
```

Piezas, en `apps/admin/src/`:

- `components/pedidos/RefundSection.tsx`: el bloque. `RefundDialog.tsx` registra, `OpenRefundDialog.tsx` abre y `VoidRefundDialog.tsx` quita. Las tres son hojas sobre `components/ui/dialog.tsx`: mueven dinero.
- El motivo y el medio usan `Option` dentro de `OptionGroup` (`components/ui/option.tsx`), con el error debajo del grupo, como en `OrderProblem.tsx`. No hay pieza nueva.
- `lib/refunds.ts`: tipos, textos por motivo y medio, y tres funciones:
  - `sinceText(since, serverNow)`: «desde hoy», «desde ayer» o «hace N días», en días de Bolivia y con la hora del servidor.
  - `parseMoney`: «250,50» y «250.50» son 25050; «1.250,00», «1250,00» y «1.250» son 125000; letras, tres decimales o «1,250» no valen.
  - `unitsLeft(line)`, que es `units - outUnits`. La usan `ReturnDialog`, `RestockNote` (`pairsBack` y `backText`), `returnedSummary` de `useOrderActions` y el importe de `OrderSummary`.
- `lib/delivery-steps.ts` suma los cuatro `kind` del historial, y `StepSubject` suma `afterDelivery?: boolean`: `subjectOfOrder` lo pone si hay una `PAIRS` viva con `afterDelivery`, el tablero no lo pone, y `backAction` devuelve null con él. `lib/orders.ts`, el grupo `devolver`, los tipos y `refunds: []` en `normalizeOrder`.

| Motivo | Texto en el bloque |
|---|---|
| `RETURN` | «Pedido cerrado» |
| `UNUSED` | «Pagó un pedido cancelado» o «Pagó un pedido rechazado» |
| `PAIRS` | Los pares: «Mocasín 37 café» o «Mocasín 37 café, 1 par de 2» |
| `EXTRA` | La nota |

- «Registrar devolución» es la acción principal del bloque y va dentro de él: la barra de abajo sigue siendo de la entrega. Un pedido cerrado o cancelado no tiene barra.
- Con dos o más devoluciones, cada una va en su tarjeta, con su motivo como título. «Registrar devolución» es principal solo en la más antigua y secundaria en las demás, y «Pedirle su QR» sale una sola vez. La hoja de registro nombra el motivo.
- El bloque dice la fecha («desde el 17/12»), que no depende del reloj del teléfono. La lista dice «desde hoy» o «hace N días» con `serverNow`.
- «Anotar dinero por devolver» queda al final de la página, encima de «Cerrar con devolución». Se ofrece en un pedido `PAID`, y en uno cancelado o rechazado con el pago anotado.
- En su hoja, una línea con varios pares que quedan muestra una casilla por par («Mocasín 37 café, 1 de 2»), con la `Checkbox` de hoy. «Vuelve a la venta» va una vez por línea.
- Con un solo motivo posible, la hoja lo muestra como título, sin opciones. En un pedido cerrado, cancelado o rechazado dice «El pedido ya se cerró: aquí solo se anota dinero por otro motivo.»
- En un pedido por preparar dice «Si el almacén ya lo está empacando, avísale.». Con un problema abierto, «Después toca «Ya se resolvió» para que el almacén pueda seguir.»
- En un pedido entregado, el resumen dice «Hay que devolverle Bs 200,00 a Ana. Ya recibió el pedido: no cambia de paso.». Si ya no le quedan pares, muestra «Otro motivo» como título y dice «Aquí solo se anota dinero por otro motivo.»
- En las tres hojas el pie son dos filas a todo el ancho: arriba el botón que confirma y debajo «Volver», con `data-safe`, como en `ReturnDialog`. El foco inicial queda en «Volver».
- El monto lleva `inputMode="decimal"` y `enterKeyHint="done"`, y al tocarlo se selecciona entero.
- «Corregir» y el «Deshacer» del mensaje hacen lo mismo, con la hora que se vio.
- Las hojas de registrar y de quitar fijan al abrirse su `key` (`crypto.randomUUID()`), y la de anotar, su `no`: el mayor `no` de `refunds` más 1, contando las `VOID`. Los repite en cada reintento, aunque la lectura automática traiga otras devoluciones. Una ventana que se abre de nuevo trae valores nuevos. La ruta de abrir no lleva `key`.
- `RefundSection` recibe `onRegister`, `onReopen`, `onVoid` y `failure`. Las tres funciones devuelven `'saved' | 'conflict' | 'failed'`. Con `'conflict'` la hoja se cierra, porque la llamada lleva `conflictScope: 'page'`, como el cierre; con `'failed'` sigue abierta con el error y lo escrito. Monta las hojas de registrar y de quitar solo cuando se abren. Un fallo de «Corregir» o del «Deshacer» se dice dentro del bloque.
- El bloque aparece también en un pedido `CANCELLED` o `REJECTED`. El historial se lee si el pedido está `PAID` o tiene devoluciones.
- Una devolución quitada sale del bloque, salvo dos: la última, si todas están quitadas, y la `UNUSED` mientras el pedido tenga `CANCELLED_WITH_PAYMENT` o `PAYMENT_ON_CLOSED_ORDER`. Esas dicen «No había nada que devolver», con su motivo, y ofrecen «Corregir» si no son `PAIRS`.
- Un 409 cierra la ventana, trae el pedido de nuevo y lo explica en la página. `Scope` suma `refund`. `Call` suma `refund: { action: 'open' | 'done' | 'reopen' | 'void'; no: number }`, y `explain` pasa `thrown.code` a `conflictText`, que elige la fila de la tabla de abajo por `action`, el código y el estado de esa `no` en el pedido releído (`freshReader`). En «Volver un paso», `stepConflict` da su fila con `ORDER_REFUND_CONFLICT`. En «Anotar», un 200 cuya devolución `no` llega `VOID` no se da por bueno: la hoja se cierra y la página dice la fila de «Anotar, 200».
- Estados: botón ocupado mientras envía, error en la ventana sin perder lo escrito, lista vacía «No hay dinero por devolver», y sin conexión, el `NETWORK` de hoy («No se pudo guardar. Revisa la conexión»).

| Acción | Respuesta | Texto en la página |
|---|---|---|
| Registrar | `ORDER_REFUND_CONFLICT`, y quedó `DONE` | «Esta devolución ya estaba registrada. Si tú también devolviste el dinero, ella lo recibió dos veces: avisa al Gerente.» |
| Registrar | `ORDER_REFUND_CONFLICT`, y quedó `DUE` | «Tu registro se guardó y alguien lo corrigió después. Mira cómo quedó antes de hacerlo otra vez.» |
| Quitar | `ORDER_REFUND_CONFLICT`, y quedó `DUE` | «Ya la habías quitado y alguien la corrigió después. Mira cómo quedó antes de hacerlo otra vez.» |
| Registrar | `ORDER_REFUND_CONFLICT`, y quedó `VOID` | «Esta devolución ya se quitó: no hay nada que registrar.» |
| Quitar | `ORDER_REFUND_CONFLICT`, y quedó `DONE` | «Ya está registrada como devuelta: primero toca «Corregir».» |
| Quitar la devolución de un par | `ORDER_TRANSITION_CONFLICT` | «Ese pedido ya no puede recibir el par: hay que devolver su dinero.» |
| Anotar | `ORDER_REFUND_CONFLICT` | «Alguien anotó otra devolución en este pedido. Mira cómo quedó antes de anotar otra.» |
| Anotar | `ORDER_TRANSITION_CONFLICT` | «El pedido ya salió o se cerró: ahora no se puede apartar un par.» |
| Anotar | 200 con la devolución `VOID` | «Esa devolución ya se había quitado.» |
| Corregir | `ORDER_REFUND_CONFLICT` | «Otra persona ya cambió esta devolución. Mira cómo quedó.» |
| Volver un paso | `ORDER_REFUND_CONFLICT` | «Tiene un par devuelto después de la entrega: no vuelve un paso.» |

Leyes de ux-kit:

- **Fitts:** «Registrar devolución» ocupa el ancho del bloque. «No hay nada que devolver» va abajo, como enlace, separado.
- **Hick:** una acción principal por bloque y dos o tres opciones por grupo.
- **Jakob:** hojas, pestañas y mensajes iguales a los de «Despacho» y «Pedidos».
- **Miller:** la fila suma un solo dato, en una línea: monto y desde cuándo.
- **Final:** al registrar, el bloque dice «Devuelto» y la fila sale de la pestaña. Para la clienta, el cierre es un agradecimiento y una salida al catálogo.

A 360 px las pestañas ocupan como mucho tres filas, sin cortar ningún nombre.

### D8. La tienda

`PublicOrder` suma `refunds?: PublicRefund[]`, con `PublicRefund` igual a `{ status: 'DUE' | 'DONE'; cents: number | null; at: string | null }`. Una API anterior no las manda: se leen como ninguna.

- `orderStatusText(status, deliveryStatus, deliveryMode, refunds = [])` devuelve `{ title, next, extra }`. `extra` es una lista de textos, y `OrderStatusBlock` pinta un `<p>` por cada uno dentro de `data-live="status"`.
- `isFinalOrder(status, deliveryStatus, refunds = [])`.
- La fecha es `dd/mm` en `America/La_Paz`, del `at` de la devolución.
- «Mis pedidos» no cambia: usa solo el título.

| Pedido | Con una `DUE` | Todas `DONE` |
|---|---|---|
| `RETURNED` | «Tu dinero está seguro y te lo devolvemos…» | «Te devolvimos…» y «Gracias por tu confianza. Aquí estamos cuando quieras tu próximo par.» |
| `CANCELLED`, `REJECTED` | Lo mismo, en lugar de su texto de hoy | «Te devolvimos…» y «Si quieres, arma un pedido nuevo desde el catálogo.» |
| Los demás `PAID` | Su texto y «Además, tenemos dinero para devolverte en este pedido…» | Su texto y «Te devolvimos…» |

- Las `VOID` no llegan. Con una `DONE` y otra `DUE` salen las dos cosas: primero cada «Te devolvimos…» y después el texto de la `DUE`. El cierre («Gracias…» o «Si quieres…») va solo si no queda ninguna `DUE`.
- En `RETURNED`, `CANCELLED` y `REJECTED` con alguna `DONE`, `next` es `''` y todo va en `extra`: primero cada «Te devolvimos…» y al final el texto de la `DUE` o el cierre. Con solo una `DUE`, `next` es el texto de la `DUE` y `extra` queda vacía. En los demás `PAID`, `next` es el de su paso. `OrderStatusBlock` no pinta `next` si está vacío.
- Un `RETURNED` sin ninguna devolución viva dice «No hay dinero por devolver en este pedido. Si tienes alguna duda, escríbenos por WhatsApp con tu código.»
- Los textos no dicen «completo» ni «una parte»: la clienta no ve el motivo, y el detalle se le cuenta por WhatsApp.
- `isFinalOrder` es falso mientras haya una `DUE`: la página sigue en vivo hasta que se registra. `data-final` sale de ahí.
- No nombra un plazo que el equipo no pueda cumplir.
- Quien tiene abierto un pedido entregado ya no recibe avisos. Si después se le devuelve un par, lo ve al recargar.

### D9. Casos excepcionales

| Caso | Qué pasa |
|---|---|
| Pagó dos pares y aparece uno | Se aparta el otro. El problema sigue abierto: quien aparta el par toca «Ya se resolvió» y el pedido sale con uno |
| Aparece el par que faltaba | Si el pedido no salió, se quita la devolución y vuelve a «Por preparar». Si ya salió, se devuelve su dinero |
| El par ya estaba en el paquete | El pedido vuelve a «Por preparar» |
| El almacén empaca los dos justo antes | Atención le avisa; el tablero muestra solo el par que queda en la siguiente lectura |
| Devuelve el par que recibió | Se aparta; el pedido sigue «Entregado» |
| El par vuelve dañado | «Vuelve a la venta» queda sin marcar |
| Quiere otro par a cambio | Se le devuelve el dinero y hace un pedido nuevo |
| Pagó con rebaja del chat | Se registra lo que pagó, con una nota |
| Pagó de más o dos veces | «Otro motivo» con el monto, también en un pedido cancelado o rechazado con pago |
| Lo devuelve en dos partes | Primero se anota el resto como «Otro motivo» y después se registra lo enviado, con una nota |
| Detalle en el zapato y se queda con él | «Otro motivo» con la rebaja |
| Rebaja ya devuelta y después devuelve el par | La devolución es por el precio; se registra lo que falta, con una nota |
| Pagó un pedido vencido | Sigue en «Atención»: se confirma si el par se libera, o se cancela y queda por devolver |
| Se confirmó por error el pago de otro pedido | Se cierra y se quita la devolución con el motivo |
| Se cerró el pedido equivocado | Se quita la devolución con una nota y se hace un pedido nuevo con el mismo pago. En Inventario, el par tiene que quedar una vez: si al cerrar se marcó «Vuelve a la venta», no se toca, porque el pedido nuevo lo aparta; si no se marcó, se suma ahí antes de hacer el pedido nuevo |
| Se confirma otra vez el pago de un cancelado ya devuelto | No se abre otra devolución. Si de verdad pagó otra vez, «Otro motivo» |
| Se confirma un pago de un cancelado o rechazado cuya devolución se quitó, y de verdad pagó | El caso vuelve a «Atención». Se toca «Corregir» en la quitada y se registra: el caso se cierra |
| Se confirma un pago de un cancelado o rechazado cuya devolución se quitó, y tampoco había nada que devolver | Se toca «Corregir» en la quitada y otra vez «No hay nada que devolver», con el motivo: el caso se cierra |
| Registró el medio equivocado | «Deshacer» o «Corregir» |
| Dos personas la registran | La segunda lee que ya estaba registrada y que avise al Gerente si también devolvió el dinero |
| La misma cuenta en dos teléfonos | La segunda recibe el mismo aviso, como si fueran dos personas |
| Reintento después de una corrección | 409: el registro se había guardado y alguien lo corrigió |
| Se pierde la respuesta | Repetir no duplica: la ventana repite su `no` y su `key` |
| Cierra mientras otra persona aparta un par | Vale la primera; la otra recibe 409 |
| No contesta o no manda su QR | Sigue «Por devolver», con sus días a la vista. No vence ni se vuelve saldo |
| Dos devoluciones en un pedido | Una tarjeta por devolución, con su motivo. La principal es la más antigua y «Pedirle su QR» sale una vez. La fila suma las pendientes |
| La cuenta pasa un año sin uso | No se borra mientras haya dinero por devolver |
| Cancelados o rechazados con pago, de antes de este cambio | Aparecen «Por devolver». Se registran los que aún se deben, cuando se devuelvan. De los que ya se devolvieron, los rechazados se registran, con el monto y el medio que se usaron y la nota «Devuelto antes del cambio, el <fecha>», y los cancelados se quitan, con la nota «Ya devuelto antes del cambio» |

## Risks / Trade-offs

- [Dos personas pueden devolver el dinero antes de que la primera lo registre] → El bloque pide registrarlo enseguida y la segunda recibe 409 con qué hacer. Evitarlo del todo pediría reservar la devolución antes de pagar, un paso más cada vez.
- [El almacén puede empacar los dos pares si Atención aparta uno mientras lo prepara] → La ventana de apartar pide avisarle, y al abrir el pedido el par dice «No sale: va con devolución». Comparar los pares al marcar «Listo» cambiaría el contrato del tablero por un caso raro.
- [Alguien puede registrar sin haber pagado] → Queda su nombre y la hora, y la clienta ve «Te devolvimos…». Con cuentas compartidas el nombre es el de la cuenta: lo resuelve la parte 6.
- [Solo se anota: nadie compara con el banco] → Se acepta. La caja, si se hace, lee estas filas.
- [El aviso de otro día es fijo] → Es una marca para el equipo, no un plazo prometido.
- [Las notas pueden traer una cuenta o un teléfono] → La ventana pide no escribirlos; las notas no salen de las rutas del personal.
- [Se quita la devolución de un par que volvió a la venta y nadie lo descuenta] → La ventana lo pide según el ingreso. Descontarlo solo pediría un evento más, para un error que se ve en el conteo.
- [`last_key` guarda solo el último intento] → Si alguien corrige, registra y vuelve a corregir mientras otra ventana sigue abierta con un envío perdido, ese reintento entraría. Pide dos correcciones seguidas; se acepta.
- [Se corrige una devolución registrada y la página de la clienta ya terminó] → Sigue diciendo «Te devolvimos» hasta que la recarga. Se acepta, como «entregado» por error.
- [Una clienta con un cancelado o rechazado ya devuelto antes de este cambio lee «te lo devolvemos»] → Solo hasta que el equipo revisa «Por devolver», justo después de publicar. La tienda no puede salir después del panel: `dispatch-board` exige publicarlos juntos.
- [Un rechazado con pago cuya devolución se quita dice «No se te cobró nada»] → Solo se quita si el pago no era de ella; los ya devueltos se registran.
- [En los rechazados de antes que ya se devolvieron, la clienta lee «Te devolvimos Bs X el <día>» con el día del registro, no con el día en que se le devolvió] → El monto es cierto, y la nota del registro guarda la fecha real. Son muy pocos: solo nacen al confirmar un pago sobre un rechazado.
- [Este cambio modifica requisitos que todavía no están archivados] → `dispatch-board` se archiva primero. `openspec validate` lo recuerda hasta entonces.

## Migration Plan

1. Se publica junto con `dispatch-board`: la API con sus migraciones, y después la tienda y el panel, juntos. No se publica sin él: sus `RETURNED` quedarían sin devolución.
2. Si `dispatch-board` ya estuviera publicado, el orden es el mismo. Una pestaña vieja del panel sigue funcionando sin mostrar las devoluciones; el equipo la recarga.
3. Enseguida, el equipo abre «Por devolver» y revisa los pedidos de antes. Los que aún debe los registra cuando los devuelva. De los que ya devolvió, los rechazados los registra, con el monto y el medio que usó y la nota «Devuelto antes del cambio, el <fecha>», y los cancelados los quita, con la nota «Ya devuelto antes del cambio». Un rechazado se quita solo si el pago no era de ella.

Para volver atrás, como en `docs/operacion.md`, con una migración más que deshacer primero, `1795800000001`. Antes se anotan los códigos de «Por devolver» y los pares apartados de pedidos sin entregar: la versión anterior los muestra enteros y el almacén los prepararía todos. Al volver a subir, las devoluciones abiertas después del despliegue no vuelven solas: cada cierre se anota otra vez con «Otro motivo» y su monto. Una `SALE_AFTER_CLOSE` ya devuelta vuelve a «Por devolver»: si el pedido está rechazado, se registra con la nota «Devuelto antes del cambio, el <fecha>», y si está cancelado, se quita con la nota «Ya devuelto antes del cambio».

## Open Questions

- Llevar la caja completa. No bloquea: no cambia los estados ni los datos de este cambio.
