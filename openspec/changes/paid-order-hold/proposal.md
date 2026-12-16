# Proposal

## Why

La regla del dueño es que un pedido pagado no vence y su par no se revende (2026-12-02): lo que se registró como pagado se entrega o se devuelve el dinero (2026-12-08). Hoy la API tiene una excepción: si una persona anota el pago y la venta no llega a aplicarse al inventario (el evento a inventario se pierde o la venta agota sus reintentos), el congelamiento de 15 minutos termina, la reserva vence, el pedido pasa a `EXPIRED` y el par vuelve a la venta. `web-order-flow` la dejó escrita como excepción temporal y la tienda no se abre al público hasta cerrarla. Este change la cierra.

## Glosario

- **Pago anotado:** el pedido tiene `paymentClaimedAt`. Lo deja «Confirmar pago» y nunca se borra. Un pedido con el pago anotado puede estar `RESERVED` o `CONFIRMING`: todavía no está pagado (`PAID`).
- **Reserva congelada:** una reserva `FROZEN`. Antes de este change duraba `RESERVATION_CONFIRM_HOLD_SECONDS` (900 s); después, hasta que se vende o se libera.
- **Venta no aplicada:** un pedido `CONFIRMING` cuya venta no dejó todas sus reservas `SOLD`: el evento `order.payment_confirmed` no llegó a inventario, la venta sigue reintentando o la venta agotó sus reintentos.
- **Cola:** la cola de comandos de stock. Procesa por variante, en orden de llegada, los comandos `RESERVE`, `RELEASE`, `EXPIRE` y `SELL`.
- **Barrido:** la tarea periódica que encola el `EXPIRE` de cada reserva `ACTIVE` vencida.
- **Conciliar:** comparar el pedido con el estado real de sus reservas y aplicar sus reglas. Pasa con cada evento de inventario y en una pasada periódica.
- **Pago tardío:** confirmar el pago de un pedido cuyas reservas ya no se pueden congelar. Aparta los pares de nuevo en un intento nuevo.
- **Plazo de la cola:** `ORDER_RESERVING_TIMEOUT_SECONDS` (120 s por defecto), el tiempo que el pedido le da a la cola para responder.
- **Evento y entrega:** el sistema publica eventos (`order.payment_confirmed`, `order.cancelled`…) y los entrega a sus suscriptores. Una entrega que falla 5 veces queda en «necesita revisión» hasta que el Gerente la reintenta.
- **Caso y aviso:** un caso es el motivo de atención guardado en el pedido (`attentionReason`). Un aviso es el texto destacado que el panel muestra para ese caso.
- **Existencia, reservadas y disponible:** pares en el almacén, pares apartados y la diferencia.
- **El rol Atención y la pestaña «Atención»:** el rol es quien atiende a las clientas; la pestaña de «Pedidos» lista los pedidos con un caso abierto.

## What Changes

- **El congelamiento del pago no tiene plazo.** Al confirmar el pago, las reservas del pedido pasan a `FROZEN` sin fin de congelamiento y el barrido no las vence nunca. Salen solo por la venta o porque el pedido las libera. Desaparece `RESERVATION_CONFIRM_HOLD_SECONDS`; si una instalación la tiene fijada, la API la ignora y arranca igual.
- **Un pedido `CONFIRMING` no vence.** Si la venta no se aplica (una reserva con la venta fallida, o la venta sin respuesta después del plazo de la cola), el pedido sigue `CONFIRMING` con sus pares apartados y abre el caso `SALE_NOT_APPLIED` una sola vez.
- **La venta reintenta unos 13 minutos.** `SELL` y `RELEASE` tienen su propio presupuesto de reintentos, con espera creciente y tope, para que una falla corta de la base no obligue a devolver dinero.
- **Un pedido `RESERVED` con el pago anotado también retiene sus pares.** Pasa en el pago tardío y si el proceso cae entre anotar el pago y congelar. La conciliación congela sus reservas sin plazo y, si nadie confirmó a los 120 s, abre `PAYMENT_TO_CONFIRM`.
- **Una persona cancela un pedido cuya venta ya no puede aplicarse.** Cancelar un `CONFIRMING` con `SALE_NOT_APPLIED` libera sus pares no vendidos y deja `CANCELLED_WITH_PAYMENT`, solo si su venta falló o no está en la cola. Con la venta en la cola, la API responde 409 `SALE_IN_PROGRESS`. La cancelación bloquea antes las ventas de esas reservas, así que un evento de venta que llegue tarde ya no las vende.
- **Un pedido cerrado no retiene pares.** Si la liberación de un pedido cancelado o vencido se pierde, la conciliación periódica la vuelve a pedir.
- **«Pedidos» avisa.** El pedido aparece en la pestaña «Atención» con un aviso que dice qué hacer en cada caso. El detalle ofrece «Cancelar pedido» cuando se puede, y no «Confirmar pago».
- **Base de datos.** Una migración quita la regla que exigía fin de congelamiento, deja sin plazo las reservas `FROZEN` y libera las de pedidos ya cerrados.

## Puerta de salida

Copiada de `openspec/ROADMAP.md` («`paid-order-hold`»), con lo que la prueba:

| Puerta | Escenarios | Tarea |
|---|---|---|
| «con el pago anotado y la venta sin aplicarse (aviso perdido o reintentos agotados, sembrados en una prueba), el pedido no pasa a `EXPIRED`, sus pares siguen apartados sin límite de tiempo y «Pedidos» avisa a una persona» | `order-lifecycle` «Sale notice lost» y «Sale retries exhausted»; `admin-orders` «Paid order with the sale not applied» | 4.1, 5.1 y 5.2 |
| «0 pares de un pedido con el pago anotado vendidos a otro pedido en la prueba de concurrencia» | `order-lifecycle` «No pair of a paid order is sold to another order» | 4.1 |
| «un pedido con el pago anotado solo sale por la venta aplicada o porque una persona lo cancela.» | `order-lifecycle` «Every reading of the reservations keeps the order», «The lost sale is applied later», «A person cancels an order whose sale was not applied», «A late sale cannot follow a cancellation» y «Crash after claiming is held by the reconciliation» | 1.4, 3.2 y 4.1 |

### Cómo se lee la tercera

Este change aplica la tercera cláusula a todo pedido con el pago anotado **que tiene sus pares apartados** al recibir el pago (`RESERVED` o `CONFIRMING`): sus reservas quedan congeladas y solo salen por la venta o por una cancelación. Quedan fuera tres casos en los que el pedido no tenía sus pares apartados cuando llegó el pago. Esta es la única lista; `design.md` la cita sin repetirla.

| Caso | Motivo de atención | Qué pasa con el par | Qué hace la persona |
|---|---|---|---|
| 1. El pago tardío de un pedido cuyo par ya tomó otra clienta | `LATE_PAYMENT_NO_STOCK` | No tiene par: el pedido queda `EXPIRED` | Ofrece otro par o devuelve el dinero y cancela |
| 2. El intento nuevo de un pago tardío que la cola no contesta | `RESERVING_TIMEOUT` o `STOCK_PROCESSING_FAILED` | El intento nuevo no llegó a apartarlo: el pedido queda `EXPIRED` | Confirma el pago otra vez o devuelve el dinero y cancela |
| 3. La reserva `ACTIVE` de un pago tardío que vence antes de que la conciliación la congele | `EXPIRED_WITH_PAYMENT` | Vuelve a la venta. Pide la cola y la conciliación detenidas durante `RESERVATION_TTL_SECONDS` (30 minutos por defecto) | Confirma el pago otra vez: si el par sigue libre, se aparta |

Confirmar el pago sobre una reserva que ya alcanzó su vencimiento, antes de que el barrido la procese, toma el camino del pago tardío (roadmap, «Pedido y reservas») y termina en el caso 1 si otra clienta tomó el par.

Si el dueño lee la puerta de forma literal para esos casos, hace falta un estado que no sea `EXPIRED` para «pagado sin par», y es un change aparte. Es la pregunta abierta de `design.md`.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `stock-reservations`: una reserva `FROZEN` no vence; congelar no fija plazo; la configuración pierde `RESERVATION_CONFIRM_HOLD_SECONDS`; vender una `FROZEN` no depende de su hora; la lectura por titular dice si una venta está pendiente.
- `stock-command-queue`: congelar ya no mueve el vencimiento; `SELL` y `RELEASE` reintentan más tiempo; un `RELEASE` agotado se reabre; las ventas de un pedido que se cancela se bloquean; `overdueReservations` ya no cuenta las `FROZEN` por hora.
- `order-lifecycle`: reglas nuevas para `CONFIRMING`, para `RESERVED` con el pago anotado y para los pedidos cerrados que retienen un par; cancelar un `CONFIRMING` cuya venta ya no puede aplicarse; la respuesta del pedido sin fin de congelamiento y con el estado de la venta por línea.
- `admin-orders`: los avisos de la venta no aplicada y «Cancelar pedido» en ese caso.

## Impact

- **API (`services/api`):** `inventory` (entidad de la reserva, congelamiento, barrido, reintentos, lectura por titular, bloqueo de ventas, reapertura de un `RELEASE`, configuración y su migración) y `orders` (conciliación de `CONFIRMING`, de `RESERVED` y de los cerrados, cancelar, la respuesta del pedido). Sin rutas nuevas; cancelar suma la respuesta 409 `SALE_IN_PROGRESS`.
- **Panel (`apps/admin`):** `apps/admin/src/lib/orders.ts`, `OrderDetail.tsx`, `ConfirmDialog.tsx` y `OrdersBoard.tsx`.
- **Tienda:** sin cambios. Su texto de `CONFIRMING` («Pago recibido, lo estamos confirmando») sigue siendo cierto.
- **Datos:** migración `1795200000001-HoldPaidReservations`; `docs/database.dbml` cambia las notas de `stock_reservations.frozen_until` y de su índice.
- **Fase del roadmap:** Etapa 1 («La línea de venta con personas») de `openspec/ROADMAP.md`. Se aplica después de `web-order-flow`. También va después de `customer-accounts` y antes de `order-delivery`, solo por el número de las migraciones (`1795100000001`, `1795200000001`, `1795200000002`). Cierra la «Excepción temporal» de «Pedido y reservas» y el riesgo «Un pedido con el pago anotado vence». Es condición de la puerta «Abrir la tienda al público».

## Out of scope

- Los tres casos de la tabla de «Cómo se lee la tercera».
- Un botón «Reintentar la venta» en el panel. La venta reintenta sola unos 13 minutos; un evento perdido lo reenvía el Gerente con `POST /inventory/event-deliveries/:id/retry`.
- Un conteo de «Atención» en el menú del panel.
- El congelamiento manual con tope de 24 horas y la prórroga por adjunto, que siguen en `admin-orders-crm`.
- Devoluciones de dinero, reembolsos y el ingreso de un par devuelto, que siguen siendo manuales.
- Preparar y entregar el pedido pagado (`order-delivery`).
