# Design

## Resumen

- Al confirmar el pago, las reservas del pedido quedan congeladas sin plazo. El barrido ya no vence una reserva congelada.
- Un pedido `CONFIRMING` cuya venta no llega al inventario no vence: sigue `CONFIRMING`, con sus pares apartados, y abre el caso `SALE_NOT_APPLIED` una sola vez.
- La venta (`SELL`) y la liberación (`RELEASE`) reintentan durante unos 13 minutos, no 7,5 s, para que una falla corta de la base no obligue a devolver dinero.
- Un pedido `RESERVED` con el pago anotado (pago tardío o caída a mitad de la confirmación) también congela sus reservas al conciliar.
- Una persona puede cancelar el pedido cuya venta ya no puede aplicarse. Si la venta sigue en la cola, la API responde 409 y el panel dice que espere.
- Una reserva congelada de un pedido ya cerrado, cuya liberación se perdió, la vuelve a liberar la conciliación periódica.
- «Pedidos» muestra el caso en la pestaña «Atención», con un aviso que dice qué hacer.

## Context

Ver `proposal.md` («Why» y «Glosario»). Los encabezados `## Context`, `## Goals / Non-Goals`, `## Decisions`, `## Risks / Trade-offs`, `## Migration Plan` y `## Open Questions` son los del formato de OpenSpec y quedan en inglés.

### Decisiones del dueño que este change sigue

Citadas de `openspec/ROADMAP.md`, «Decisiones cerradas»:

- «2026-12-02: un pedido pagado no vence y su par no se revende. Comprar nunca exige una cuenta.»
- «2026-12-08: lo que se registró como pagado no se revende: se entrega o se devuelve el dinero.»

Y la puerta de salida de `paid-order-hold` en la misma hoja de ruta (copiada en `proposal.md`). Todo lo demás de este documento es decisión de diseño de este change. La lectura de la tercera cláusula de la puerta («Cómo se lee la tercera», en `proposal.md`) también es una decisión de diseño, pendiente de que el dueño la apruebe (Open Questions).

### Estado verificado del código

Comprobado el 2026-12-15 sobre la rama `feat/customer-accounts`. Las rutas van desde la raíz del repositorio.

- **Congelar.** `ConfirmPaymentUseCase` (`services/api/src/orders/application/use-cases/confirm-payment.use-case.ts`) llama en su paso 3 a `OrderReservationsPort.freezeAll(holderRef, ids, now)`. Lo implementa `InventoryOrderReservationsAdapter` (`services/api/src/orders/infrastructure/inventory/inventory-order-reservations.adapter.ts`) con `FreezeHolderReservationsUseCase` (`services/api/src/inventory/application/use-cases/freeze-holder-reservations.use-case.ts`), que pasa `this.settings.confirmHoldSeconds` a `StockReservationsRepository.freezeAll(holderRef, ids, now, holdSeconds)`.
- **La reserva.** `StockReservation` (`services/api/src/inventory/domain/entities/stock-reservation.entity.ts`) tiene `dueAt()` (`expiresAt` si `ACTIVE`, `frozenUntil` si `FROZEN`), `isDue(now)`, `canFreeze(now)` (viva y con `dueAt` por delante) y `freeze(now, holdSeconds)`. `ReservationPolicy.decide` (`services/api/src/inventory/domain/reservation-policy.ts`) responde `NOT_DUE` a un `EXPIRE` si `!row.isDue(now)`. Un `SELL` sobre una `ACTIVE` o `FROZEN` se aplica sin mirar la hora, y sobre una `RELEASED` termina `NOT_APPLICABLE` sin tocar el stock.
- **SQL de reservas.** `TypeOrmStockReservationsRepository` (`services/api/src/inventory/infrastructure/persistence/typeorm-stock-reservations.repository.ts`): `FREEZE_ACTIVE` fija `frozen_until = $2`; `freezable(row, now)` exige un vencimiento por delante; `DUE` toma `ACTIVE` con `expires_at <= $1` o `FROZEN` con `frozen_until <= $1`; `OVERDUE` cuenta las vivas vencidas hace 60 s o más por `CASE status WHEN 'ACTIVE' THEN expires_at ELSE frozen_until END`, o con un `RELEASE` agotado; `BY_HOLDER` lee `id, line_no, status, reject_reason, expires_at, frozen_until, sale_failed`.
- **La cola.** Toma por variante el comando `PENDING` más antiguo: un comando que espera su reintento detiene a los siguientes de la misma variante. `RETRY_POLICY` (`services/api/src/inventory/domain/value-objects/command-values.ts`) es `{ maxAttempts: 5, backoffMs: n => 500 * 2 ** (n - 1) }`, unos 7,5 s en total. La usan `failed()` de `services/api/src/inventory/infrastructure/persistence/typeorm-stock-processing.adapter.ts` (línea 260) y de `services/api/src/inventory/testing/in-memory-stock-processing.ts` (línea 277). Un `SELL` agotado marca `sale_failed` y publica `reservation.sale_rejected`; un `RELEASE` agotado no publica nada. Las claves de los comandos de reserva se insertan con `ON CONFLICT (idempotency_key) DO NOTHING` (`services/api/src/inventory/infrastructure/persistence/typeorm-reservation-commands.repository.ts`), bajo un candado por variante.
- **La entrega de eventos.** `services/api/src/shared/application/events/delivery-policy.ts`: 5 intentos con la misma espera, después «necesita revisión». El Gerente la reintenta con `POST /inventory/event-deliveries/:id/retry`; no hay pantalla para eso. `GET /inventory/queue` informa `events.needsReview` y `overdueReservations`.
- **Base.** `1794900000001-AddStockReservations.ts` crea `CK_stock_reservations_frozen` (`status <> 'FROZEN' OR frozen_until IS NOT NULL`) y el índice `IDX_stock_reservations_due_frozen`. La última migración es `1795100000001-CreateCustomerAccounts.ts`.
- **El pedido.** `services/api/src/orders/domain/entities/order-reconcile.ts` tiene `confirmingRules` (vence con `SALE_NOT_APPLIED` si una línea no vendida terminó o su reserva vigente tiene `saleFailed`), `reservedRules`, `closedRules`, `flagAttention` (publica siempre) y `reservingOverdue(props, at, seconds)`. Las reglas de línea se aplican en cualquier estado: una reserva `FROZEN` deja la línea `ACTIVE`. `order-cancel.ts` tiene `CANCELLABLE = ['RESERVING', 'RESERVED', 'EXPIRED']`. `order-confirm.ts` tiene `unsoldIds` sin exportar.
- **Conciliar.** `ReconcileOrderUseCase` (`services/api/src/orders/application/use-cases/reconcile-order.use-case.ts`) lee las reservas, aplica `Order.reconcile` dentro de `OrdersRepository.modify` y devuelve `{ order, readError, ignored }`. La pasada periódica pide los ids con `findForReconciliation`, cuyo SQL (`FOR_RECONCILIATION`, `services/api/src/orders/infrastructure/persistence/typeorm-orders.repository.ts`) toma solo `RESERVING`, `RESERVED` y `CONFIRMING`. `order_lines.reservation_status` guarda el estado de la línea.
- **Cancelar.** `CancelOrderUseCase` (`services/api/src/orders/application/use-cases/cancel-order.use-case.ts`) lee las reservas y en un solo `modify` concilia y cancela; el `release` de `order.cancelled` sale de esa lectura.
- **Inventario manual.** `POST /inventory/commands` (Gerente y Despacho) acepta `RECEIVE`, `WITHDRAW` y `ADJUST`: es el ingreso de un par devuelto.
- **Panel.** `apps/admin/src/components/OrderDetail.tsx`: la fase empieza en `idle`; «Confirmando…» aparece solo tras pulsar «Confirmar pago» y recibir un 202 (`send` devuelve `confirming` si el estado está en `IN_TRANSIT`); el sondeo lee cada 2 s y se asienta cuando el estado sale de `IN_TRANSIT`, o pasa a `slow` a los 30 s; `Actions` no se muestra si el estado no está en `ACTIONABLE` o la fase es `confirming` o `slow`; un 409 vuelve a leer el pedido y muestra «Este pedido ya no admite esa acción». Al abrir un `CONFIRMING`, el detalle muestra la insignia «Pago recibido, lo estamos confirmando» y ninguna acción. `ConfirmDialog.tsx` pinta solo el título, el código y el total. `OrdersBoard.tsx` muestra `expiredWithPaymentNotice` en `RowNotice`. La lista (`GET /orders`) no trae el estado de las reservas por línea; el detalle (`GET /orders/:id`) sí.

## Goals / Non-Goals

**Goals:**
- Cumplir la puerta de `paid-order-hold` con la lectura de `proposal.md`, «Cómo se lee la tercera»: los tres casos de su tabla quedan fuera.
- Que un pedido con el pago anotado y sus reservas congeladas salga solo por la venta o por una cancelación de una persona.
- Que la venta no aplicada abra un caso una sola vez, y que el aviso diga solo lo que se puede hacer.
- Que una cancelación nunca deje un par vendido y otro devuelto sin que el diálogo lo haya dicho.
- Cambiar lo mínimo: la máquina de la reserva y la del pedido conservan sus estados y sus eventos.

**Non-Goals:**
- Los tres casos de la tabla de «Cómo se lee la tercera» (`proposal.md`): el pago tardío sin stock, el intento nuevo que la cola no contesta y la reserva que vence antes de congelarse. Siguen terminando en `EXPIRED` con un caso para una persona.
- Un botón «Reintentar la venta». La venta reintenta sola unos 13 minutos (D7), y el evento perdido lo reenvía el Gerente.
- El congelamiento manual con plazo y la prórroga por adjunto (`admin-orders-crm`).
- Un conteo de «Atención» en el menú del panel. La puerta se cumple con la pestaña «Atención».
- Cambios en la tienda.

## Decisions

### D1. Una reserva congelada no tiene plazo

- `StockReservation.freeze(now)` pasa una `ACTIVE` que no venció a `FROZEN` con `frozenUntil` nulo, `expireAttempts` 0 y `expireRetryAt` nulo. Una `FROZEN` no cambia.
- `dueAt()` de una `FROZEN` es nulo, así que `isDue` es falso y un `EXPIRE` sobre ella termina `NOT_DUE` sin escribir la generación, también si es una `FROZEN` de antes con `frozenUntil` pasado.
- `canFreeze(now)` es verdadero para una `ACTIVE` con `expiresAt` por delante y para toda `FROZEN`.
- `StockReservationsRepository.freezeAll(holderRef, ids, now)` pierde `holdSeconds`. `FREEZE_ACTIVE` fija `frozen_until = NULL`. `freezable(row, now)` acepta `FROZEN` sin mirar fechas. `DUE` toma solo `ACTIVE` con `expires_at <= $1`.
- `FreezeHolderReservationsUseCase` pierde `settings` del constructor.
- `ReservationSettings` queda `{ ttlSeconds }`. `RESERVATION_CONFIRM_HOLD_SECONDS` sale del esquema, de `inventory.module.ts`, de `.env.example` y de `services/api/ARCHITECTURE.md`. Una instalación que la tenga fijada arranca igual: el esquema no es estricto.

Por qué: la regla del dueño es que lo pagado no se revende. Un plazo, por largo que sea, vuelve a abrir la excepción cuando se cumple.

Alternativas descartadas:
- Un plazo muy largo (30 días) o `frozen_until = 'infinity'`. El primero sigue siendo una venta posible a otra clienta, más tarde. El segundo obliga a que el barrido, `expiry-generation.ts` y la lectura del pedido traten un valor especial, para el mismo efecto que un nulo.
- Un estado nuevo de la reserva (`HELD`). Obliga a cambiar el índice de línea ocupada, las reglas de `RELEASE` y `SELL`, la lectura del pedido y los CHECK.
- Conservar `freeze(now, until: Date | null)` para un futuro congelamiento manual. `admin-orders-crm` decidirá su forma; la columna `frozen_until` sigue en la tabla.

### D2. Un pedido `CONFIRMING` no vence

`confirmingRules` (`order-reconcile.ts`) queda así, en orden:

1. Todas las líneas `SOLD`: `PAID` (sin cambios).
2. Alguna línea no vendida `EXPIRED`, `RELEASED` o `REJECTED`, o cuya reserva vigente tiene `saleFailed`, o `reservingOverdue(props, ctx.readAt, ctx.reservingTimeoutSeconds)`: el pedido sigue `CONFIRMING`, sin `release`, y llama a `flagOnce(change, 'SALE_NOT_APPLIED', now)`.
3. Si no, no cambia.

`flagOnce` es una función nueva del mismo archivo: llama a `flagAttention` solo si `attentionReason` es otro. No mueve `statusSince`.

Por qué el plazo de la cola: es el tiempo que el pedido ya le da a la cola para apartar. Con la cola sana, un pedido sale de `CONFIRMING` en cerca de 1 s. Si en 120 s no llegó la venta, el evento se perdió o la venta está reintentando, y una persona tiene que saberlo. Abrir el caso no deja cancelar: eso lo decide D4.

Alternativas descartadas:
- Una variable propia (`ORDER_SALE_TIMEOUT_SECONDS`). Mide lo mismo que el plazo de `RESERVING`.
- Llevar el pedido a `EXPIRED` sin liberar sus pares. `EXPIRED` acepta el pago tardío, que libera y vuelve a apartar, y la tienda le diría a la clienta «Venció el apartado».

### D3. Un pedido `RESERVED` con el pago anotado congela sus reservas

Pasa en dos casos: el pago tardío (el pedido vuelve a `RESERVED` con `PAYMENT_TO_CONFIRM` y una reserva `ACTIVE` nueva) y la caída entre el paso 2 y el paso 3 de «Confirmar pago».

- **Dominio.** `services/api/src/orders/domain/entities/order-hold.ts` (nuevo) tiene `reservationsToHold(props, snapshots): string[]`. Devuelve `unsoldIds(props)` si el pedido está `RESERVED`, tiene el pago anotado y alguna de esas reservas figura `ACTIVE` en la lectura; si no, `[]`. `unsoldIds` pasa a exportarse desde `order-confirm.ts`. `Order.reservationsToHold(snapshots)` delega en ella.
- **Aplicación.** `ReconcileOrderUseCase.reconcile`, después del `modify` y si la lectura no falló, pide `order.reservationsToHold(snapshots)` y, con ids, llama a `OrderReservationsPort.freezeAll(id, ids, this.clock.now())`. El resultado se ignora: si no se pudo (la reserva venció un instante antes), la conciliación siguiente lee la reserva `EXPIRED` y aplica la regla de siempre. Un error del puerto sale del caso de uso, como un error de `modify`.
- **El caso.** `reservedRules` suma una regla después de las dos de hoy: con `attentionReason` nulo y `paymentClaimedAt <= readAt - reservingTimeoutSeconds`, `flagOnce(change, 'PAYMENT_TO_CONFIRM', now)`. A 119 s no hace nada; a 120 s abre el caso. Cubre la caída: el pedido queda con el pago anotado y nadie lo ve en «Atención» si no se marca.
- **Confirmar después.** «Confirmar pago» sobre ese pedido congela con `freezeAll`, que acepta las `FROZEN` (D1), y pasa a `CONFIRMING`. No cambia.

Por qué en la conciliación y no en «Confirmar pago»: el pago tardío deja el pedido `RESERVED` por la cola, no por la petición de la persona. El único que ve el momento en que la reserva queda `ACTIVE` es la conciliación, por el evento o por la pasada periódica.

Alternativas descartadas:
- Que la conciliación siga sola hasta `CONFIRMING` llamando a `ConfirmPaymentUseCase`. Cambia la línea de venta que conoce el equipo: en el pago tardío, la persona confirma otra vez (`web-order-flow` D13).
- Que el `RESERVE` de un pago tardío cree la reserva ya congelada. Obliga a que el comando lleve una marca nueva y a cambiar la política de la reserva y el suscriptor de inventario.

### D4. Cancelar un pedido cuya venta ya no puede aplicarse

Cancelar un `CONFIRMING` solo se permite cuando ninguna venta suya puede aplicarse después: la venta falló definitivamente (`saleFailed`), o no hay un `SELL` pendiente para sus reservas (el evento se perdió). Con un `SELL` en la cola, la API responde 409 y el panel dice que espere.

**El dato.** La lectura por titular suma `salePending`: existe un `SELL` `PENDING` para esa reserva. Es el dato más pequeño que distingue «la venta sigue en camino» de «ya no llega». Sigue el camino de los otros campos de la lectura: `HolderReservationRow`, `HolderReservationView`, `ReservationSnapshot` y `OrderLineResult` (que también suma `saleFailed`, para que el panel elija el aviso). En SQL, `BY_HOLDER` suma `EXISTS (SELECT 1 FROM stock_commands c WHERE c.reservation_id = r.id AND c.type = 'SELL' AND c.status = 'PENDING') AS sale_pending`.

**La carrera.** Leer `salePending` y cancelar no basta. Si el evento `order.payment_confirmed` llega después (el Gerente reintenta su entrega, o el despachador estaba detenido y reparte en orden), su `SELL` entra en la cola antes que el `RELEASE` de `order.cancelled`, se aplica primero y el par queda descontado en un pedido cancelado. El diálogo habría mentido. Para cerrarla, la cancelación ocupa antes las claves de venta:

- `OrderReservationsPort.blockSales(holderRef, refs, now): Promise<boolean>`, con `refs` = `{ reservationId, variantId, units }` de las reservas vigentes de las líneas no vendidas (la forma que ya usa el `release` de los eventos). Lo implementa `BlockHolderSalesUseCase` (inventario, nuevo).
- `BlockHolderSalesUseCase` toma, de esas, las que figuran `FROZEN` para el titular, arma para cada una `ReservationCommand.sell(...)` y lo deja `REJECTED` con `NOT_APPLICABLE` (`reject`), y llama a `ReservationCommandsRepository.blockSales(sells)`.
- `blockSales(sells)`, en una transacción y con el mismo candado por variante que `enqueueAll`: si alguna de sus claves `SELL:<reserva>` existe `PENDING`, devuelve `false` sin escribir nada; si no, inserta cada una con su estado, `ON CONFLICT DO NOTHING`, y devuelve `true`. Una clave que ya existía (`APPLIED` o `REJECTED`) no cambia.
- Desde ahí, un `SELL` de esas reservas no puede encolarse: su clave existe. El `RELEASE` de `order.cancelled` gana siempre.

**El caso de uso.** `CancelOrderUseCase`, antes del `modify`: lee el pedido (`findById`). Si está `CONFIRMING` con `SALE_NOT_APPLIED`, pide `blockSales` con `order.salesToBlock()` (función pura `salesToBlock(props)` en `order-hold.ts`). Con `false` lanza `OrderSaleInProgressError` (409, código `SALE_IN_PROGRESS`, «La venta de este pedido se sigue intentando; espera a que termine»). Con `true`, vuelve a leer las reservas (una venta pudo aplicarse justo antes) y sigue con el `modify` de siempre, pasando `salesBlocked = true` a `order.cancel`.

**El dominio.** `cancelChange(props, snapshots, now, salesBlocked = false)` acepta `CONFIRMING` solo con `attentionReason === 'SALE_NOT_APPLIED'` y `salesBlocked`. Usa `toCancelled` sin cambios: el `release` sale de la lectura (las reservas `FROZEN` no vendidas) y, con el pago anotado, guarda `CANCELLED_WITH_PAYMENT`. Un `CONFIRMING` sin ese motivo, o sin las ventas bloqueadas, sigue respondiendo 409 `ORDER_TRANSITION_CONFLICT`. Si al conciliar todas las líneas quedan `SOLD`, el pedido pasa a `PAID` y responde 409, como hoy.

Alternativas descartadas:
- Cancelar con solo leer `salePending`. Deja la carrera descrita.
- Encolar el `RELEASE` antes de cancelar. Si el `modify` falla después, el par queda libre con el pedido abierto: rompe la regla del dueño. Bloquear una venta que ya no puede aplicarse no cambia ningún par.
- Que el diálogo advierta «si la venta llega después, el par queda descontado». Traslada a una persona una carrera que el sistema puede cerrar.

### D5. «Pedidos» avisa

En `apps/admin/src/lib/orders.ts`:

- `OrderLine` suma `reservationStatus?`, `saleFailed?` y `salePending?` (los trae solo el detalle).
- `isHeldSale(order)`: `CONFIRMING` con `SALE_NOT_APPLIED`.
- `canCancel(order)`: `ACTIONABLE` incluye el estado, o `isHeldSale(order)` y ninguna línea tiene `salePending`. `ACTIONABLE` queda para «Confirmar pago».
- `orderNotice(order)`: el aviso de la fila. Para `isHeldSale` devuelve el texto corto del spec `admin-orders`; si no, `expiredWithPaymentNotice(order)`.
- `detailNotice(order)`: el aviso del detalle. Para `isHeldSale` elige uno de los tres textos del spec según las líneas: alguna con `salePending`, alguna con `saleFailed`, o ninguna (evento perdido). Si no, `expiredWithPaymentNotice(order)`.

Hacen falta dos avisos porque la lista no trae el estado de las reservas: la fila no puede saber cuál de los tres casos es.

En `apps/admin/src/components/OrderDetail.tsx`:

- `inTransit(order)` = `IN_TRANSIT.includes(order.status) && !isHeldSale(order)`. Lo usan `send` y el sondeo: tras confirmar con 202, el sondeo se asienta también cuando el pedido pasa a `SALE_NOT_APPLIED`.
- `Actions` se oculta solo en las fases `sending` y `confirming`: en `slow` muestra lo que corresponda. Muestra «Confirmar pago» con `ACTIONABLE` y «Cancelar pedido» con `canCancel`. Sin «Confirmar pago», «Cancelar pedido» conserva su variante `secondary`: es una acción destructiva y no se la empuja.
- `Notice` usa `detailNotice`.
- `recover` (el 409): vuelve a leer el pedido; si alguna línea tiene `salePending`, muestra «La venta se sigue intentando. Espera y vuelve a abrir el pedido»; si no, «Este pedido ya no admite esa acción», como hoy.
- El diálogo de cancelar recibe el texto del spec (`message`) cuando el pedido tiene el pago anotado.

Al abrir un `CONFIRMING` sin caso, el detalle sigue como hoy: la insignia «Pago recibido, lo estamos confirmando», sin aviso y sin acciones.

`apps/admin/src/components/ConfirmDialog.tsx` suma la prop opcional `message`, que pinta un párrafo bajo el total. `OrdersBoard.tsx`: `RowNotice` usa `orderNotice`. Los avisos usan el componente de aviso que ya usa `expiredWithPaymentNotice`: texto e icono, no solo color. El pedido aparece en la pestaña «Atención» porque tiene motivo; la API de la lista no cambia. Los textos están solo en el spec `admin-orders`.

### D6. Migración

`1795200000001-HoldPaidReservations` (`services/api/src/shared/infrastructure/database/migrations/`), clase `HoldPaidReservations1795200000001`:

- `up`, en este orden:
  1. `ALTER TABLE "stock_reservations" DROP CONSTRAINT "CK_stock_reservations_frozen"`.
  2. `DROP INDEX "IDX_stock_reservations_due_frozen"`.
  3. `UPDATE "stock_reservations" SET "frozen_until" = NULL, "expire_attempts" = 0, "expire_retry_at" = NULL WHERE "status" = 'FROZEN'`.
  4. Las `FROZEN` cuyo titular es un pedido que ya no está `RESERVING`, `RESERVED` ni `CONFIRMING` (`JOIN orders o ON o.id::text = r.holder_ref`) reciben su `RELEASE:<reserva>`, con `ON CONFLICT (idempotency_key) DO NOTHING`. La migración lee esas filas y escribe cada comando con los mismos campos que `ReservationCommand.release` (motivo «Liberación de reserva», operador `system:orders`, `request_hash` calculado con `node:crypto` igual que `hashOf`). No importa código del dominio.
- `down`: `UPDATE "stock_reservations" SET "frozen_until" = now() + interval '900 seconds' WHERE "status" = 'FROZEN' AND "frozen_until" IS NULL`; vuelve a crear el índice y la regla con su definición de `1794900000001`. Los `RELEASE` del paso 4 quedan.

Una `FROZEN` de un pedido abierto queda retenida sin plazo, también si su plazo viejo ya había pasado sin que el barrido la procesara. Una `FROZEN` de un pedido cerrado vuelve a la venta por la cola al arrancar. Los pedidos `EXPIRED` con `SALE_NOT_APPLIED` de antes del despliegue no cambian: siguen cerrados y aceptan el pago tardío («Reason cleared by a new attempt»). No hay instalación en producción, así que no se espera ninguno.

### D7. La venta y la liberación reintentan más tiempo

`command-values.ts` suma `PATIENT_RETRY_POLICY = { maxAttempts: 12, backoffMs: n => Math.min(500 * 2 ** (n - 1), 300_000) }` y `retryPolicyOf(type)`, que la devuelve para `SELL` y `RELEASE` y `RETRY_POLICY` para los demás. Las dos funciones `failed()` (SQL y fake) usan `retryPolicyOf(command.type)`. Entre el primer intento y el último pasan 811,5 s, unos 13,5 minutos.

- **Con el plazo de 120 s.** A los 120 s el pedido abre `SALE_NOT_APPLIED` aunque la venta siga reintentando. El aviso dice que espere y no ofrece cancelar (D4, `salePending`). Si la venta se aplica, el pedido queda `PAID` y el motivo se limpia. Si se agota, el aviso cambia a «devuelve el dinero y cancela».
- **Con los otros comandos de la variante.** Mientras la venta espera su reintento, la cola no procesa nada más de esa variante (Risks).
- **Por qué también `RELEASE`.** Una `FROZEN` ya no vence: un `RELEASE` que se rinde en 7,5 s deja el par ocupado. Con el presupuesto largo, rendirse pide una falla de 13 minutos; y aun así la conciliación lo reabre (D8).

Alternativas descartadas:
- Un botón «Reintentar la venta» para el Gerente. Pide una ruta, una pantalla y su permiso para un caso que el presupuesto largo vuelve raro.
- Reintentar sin límite. Una venta imposible detendría la variante para siempre.

### D8. La conciliación libera lo que un pedido cerrado sigue reteniendo

Antes, un `RELEASE` perdido se arreglaba solo: la `FROZEN` vencía a los 900 s. Ahora no vence nunca, así que hace falta otra salida.

- **Qué se recorre.** `FOR_RECONCILIATION` toma además los pedidos `CANCELLED`, `EXPIRED` y `REJECTED` que tienen alguna línea con `reservation_status = 'ACTIVE'` (la línea de una reserva `ACTIVE` o `FROZEN`). Un pedido cerrado sin líneas apartadas sigue sin recorrerse. El fake (`in-memory-orders.repository.ts`) hace lo mismo.
- **Dominio.** `reservationsToRelease(props, snapshots, readAt, timeoutSeconds)` en `order-hold.ts`: si el pedido está `CANCELLED`, `EXPIRED` o `REJECTED` y `statusSince <= readAt - timeoutSeconds`, devuelve las referencias de las reservas vigentes de sus líneas no vendidas que figuran `ACTIVE` o `FROZEN`; si no, `[]`. Los 120 s le dan tiempo al `RELEASE` normal.
- **Aplicación.** `ReconcileOrderUseCase`, después del `modify` y si la lectura no falló, llama a `OrderReservationsPort.releaseAll(id, refs, now)` con esa lista no vacía.
- **Inventario.** `ReleaseHolderReservationsUseCase` (nuevo) toma las que figuran vivas para el titular, encola `ReservationCommand.release` con `enqueueAll` (una clave que ya existe no crea nada) y llama a `ReservationCommandsRepository.reopenExhausted(keys, now)`: un `RELEASE` de esas claves que quedó `REJECTED` con `PROCESSING_FAILED` vuelve a `PENDING` con 0 intentos, sin motivo ni `resolved_at`. Devolver un par apartado a la venta es seguro en cualquier momento.
- **La señal.** Mientras el `RELEASE` no se aplica, la reserva cuenta en `overdueReservations` si su `RELEASE` está agotado, y la entrega perdida cuenta en `events.needsReview`. Las dos salen en `GET /inventory/queue`.

Alternativas descartadas:
- Que `overdueReservations` cuente las `FROZEN` de pedidos cerrados. Inventario no conoce los pedidos: haría falta un `JOIN` entre contextos, y solo señala, no resuelve.
- Volver a publicar `order.cancelled`. Lo reciben todos sus suscriptores, no solo inventario.

## Risks / Trade-offs

- **[Los tres casos fuera de la puerta]** Los de la tabla de `proposal.md` («Cómo se lee la tercera») siguen terminando en `EXPIRED` con un caso abierto; en el tercero el par vuelve a la venta. Mitigación: los tres piden a una persona en «Atención», y el tercero pide la cola y la conciliación detenidas durante `RESERVATION_TTL_SECONDS`. Lo aprueba el dueño (Open Questions).
- **[Pago confirmado sobre una reserva vencida sin barrer]** Si la reserva alcanzó su vencimiento y el barrido todavía no la procesó, «Confirmar pago» no la congela y toma el camino del pago tardío (roadmap, «Pedido y reservas»). Si otra clienta tomó el par antes, cae en el primer caso de la tabla.
- **[Un par retenido sin salida automática]** Un pedido con la venta no aplicada retiene su par hasta que alguien lo resuelve. Mitigación: abre el caso a los 120 s, aparece en la pestaña «Atención» y el aviso dice qué hacer. Es lo que pide la regla del dueño.
- **[El evento perdido se reenvía por la API]** La venta cuyo evento se perdió solo se aplica si el Gerente reintenta la entrega con `POST /inventory/event-deliveries/:id/retry`; no hay pantalla. Si no puede, se cancela y se devuelve el dinero.
- **[Una venta que reintenta detiene su variante]** Durante los 13,5 minutos de D7, en esa variante: el `RESERVE` de otro pedido espera y, a los 120 s, ese pedido vence con `RESERVING_TIMEOUT` (sin pago, así que no hay nada que devolver); los `EXPIRE` y `RELEASE` de otras reservas esperan, y `overdueReservations` sube; y los `RECEIVE`, `WITHDRAW` y `ADJUST` del Gerente o de Despacho esperan, también el ingreso de un par devuelto. Ningún par se revende. Se acepta: pide una falla de la base o un error de programación, que necesita al desarrollador de todos modos.
- **[Cancelar que falla después de bloquear]** Si el `modify` falla después de `blockSales`, el pedido sigue `CONFIRMING` con su caso y sus ventas bloqueadas: reenviar el evento ya no vende. Cancelar otra vez funciona.
- **[El tope por teléfono cuenta el pedido retenido]** `HELD_UNITS` cuenta `CONFIRMING`, así que la clienta de un pedido retenido no puede apartar más pares hasta que se resuelva. Se acepta: es raro y la persona ya está en el chat con ella.
- **[La clienta ve «Pago recibido, lo estamos confirmando» mucho tiempo]** Es cierto: el pago está recibido y la venta sigue pendiente. La persona le escribe.
- **[El pago tardío retenido sigue mostrando «Pagar por WhatsApp»]** La vista pública de un `RESERVED` no sabe del pago anotado (riesgo ya aceptado en `web-order-flow`). La página tampoco muestra «Apartado hasta las…», porque la reserva congelada no tiene vencimiento.
- **[La pasada recorre más pedidos]** Un pedido cerrado con una línea apartada se recorre en cada pasada hasta que su reserva se libera o vence. Son pocos y la pasada lee como máximo 100.

## Migration Plan

1. Desplegar la API: la migración `1795200000001` corre sola al arrancar. No hay variables nuevas; `RESERVATION_CONFIRM_HOLD_SECONDS`, si está fijada, se puede quitar.
2. Desplegar el panel. No se despliega antes que la API: ofrecería cancelar un `CONFIRMING`, que la API vieja rechaza con 409.

No hay instalación en producción, así que no hace falta revisar datos a mano después de migrar. Las tareas 1.1 a 2.3 cambian el comportamiento por partes y no se despliegan por separado: entre 1.1 y 2.2 un `CONFIRMING` ya no vence, pero su reserva sí.

Vuelta atrás: la API anterior necesita un plazo en cada `FROZEN`; el `down` les pone 900 s desde ese momento y vuelve a crear la regla y el índice. El panel anterior muestra la insignia del estado sin aviso.

## Open Questions

| Pregunta | Opciones | Valor inicial | Quién decide |
|---|---|---|---|
| ¿Acepta la lectura de la tercera cláusula de la puerta, con los tres casos de la tabla de `proposal.md` fuera? | (a) sí; (b) no: un estado «pagado sin par» que no sea `EXPIRED`, en un change aparte | (a). Este plan se escribe con (a) | El dueño |

## Para los changes siguientes

- **`order-delivery`:** un pedido sale de `CONFIRMING` a `PAID` igual que antes, así que la pestaña «Pagados» no cambia. Su migración va después de esta por el número.
- **`admin-orders-crm`:** su congelamiento manual con tope de 24 horas tendrá que volver a usar `frozen_until` para las reservas sin pago, y el tablero leerá `SALE_NOT_APPLIED` de un `CONFIRMING` como un caso abierto.
- **`sales-agent`:** el agente no confirma pagos; si busca un pedido `CONFIRMING`, dice que el pago está recibido.

## Anexo A. Ubicación de cada pieza

| Pieza | Capa | Archivo | Crea o modifica |
|---|---|---|---|
| `StockReservation.freeze`, `dueAt`, `canFreeze` | domain | `services/api/src/inventory/domain/entities/stock-reservation.entity.ts` | modifica |
| `ReservationSettings` sin `confirmHoldSeconds` | domain | `services/api/src/inventory/domain/reservation-policy.ts` | modifica |
| `PATIENT_RETRY_POLICY`, `retryPolicyOf` | domain | `services/api/src/inventory/domain/value-objects/command-values.ts` | modifica |
| `freezeAll` sin plazo, `HolderReservationRow.salePending` | domain | `services/api/src/inventory/domain/stock-reservations.repository.port.ts` | modifica |
| `ReservationCommandsRepository.blockSales`, `reopenExhausted` | domain | `services/api/src/inventory/domain/reservation-commands.repository.port.ts` | modifica |
| `FreezeHolderReservationsUseCase` sin `settings` | application | `services/api/src/inventory/application/use-cases/freeze-holder-reservations.use-case.ts` | modifica |
| `HolderReservationView.salePending` | application | `services/api/src/inventory/application/dtos/reservation.dtos.ts`, `services/api/src/inventory/application/use-cases/list-holder-reservations.use-case.ts` | modifica |
| `BlockHolderSalesUseCase` | application | `services/api/src/inventory/application/use-cases/block-holder-sales.use-case.ts` | crea |
| `ReleaseHolderReservationsUseCase` | application | `services/api/src/inventory/application/use-cases/release-holder-reservations.use-case.ts` | crea |
| `FREEZE_ACTIVE`, `freezable`, `DUE`, `OVERDUE`, `BY_HOLDER` | infrastructure | `services/api/src/inventory/infrastructure/persistence/typeorm-stock-reservations.repository.ts` | modifica |
| `blockSales`, `reopenExhausted` en SQL | infrastructure | `services/api/src/inventory/infrastructure/persistence/typeorm-reservation-commands.repository.ts` | modifica |
| `failed()` con `retryPolicyOf` | infrastructure | `services/api/src/inventory/infrastructure/persistence/typeorm-stock-processing.adapter.ts` | modifica |
| Proveedores y exportaciones | infrastructure | `services/api/src/inventory/inventory.module.ts` | modifica |
| Fakes de inventario | testing | `services/api/src/inventory/testing/in-memory-stock-reservations.ts`, `in-memory-stock-processing.ts`, `in-memory-reservation-commands.repository.ts`, `throwing-reservation-commands.ts` | modifica |
| Variable quitada | shared | `services/api/src/shared/infrastructure/config/env.schema.ts`, `services/api/.env.example`, `services/api/ARCHITECTURE.md` | modifica |
| Migración | shared | `services/api/src/shared/infrastructure/database/migrations/1795200000001-HoldPaidReservations.ts` | crea |
| `confirmingRules`, `reservedRules`, `flagOnce` | domain | `services/api/src/orders/domain/entities/order-reconcile.ts` | modifica |
| `reservationsToHold`, `salesToBlock`, `reservationsToRelease` | domain | `services/api/src/orders/domain/entities/order-hold.ts` | crea |
| `unsoldIds` exportada | domain | `services/api/src/orders/domain/entities/order-confirm.ts` | modifica |
| Métodos de `Order` que delegan | domain | `services/api/src/orders/domain/entities/order.entity.ts` | modifica |
| `cancelChange` con `salesBlocked` | domain | `services/api/src/orders/domain/entities/order-cancel.ts` | modifica |
| `ReservationSnapshot.salePending` | domain | `services/api/src/orders/domain/reservation-snapshot.ts` | modifica |
| `OrderSaleInProgressError` | domain | `services/api/src/orders/domain/errors/order.errors.ts` | modifica |
| `OrderReservationsPort.blockSales`, `releaseAll` | application | `services/api/src/orders/application/ports/order-reservations.port.ts` | modifica |
| `OrderLineResult.saleFailed`, `salePending` | application | `services/api/src/orders/application/dtos/order.dtos.ts` | modifica |
| `ReconcileOrderUseCase` congela y libera | application | `services/api/src/orders/application/use-cases/reconcile-order.use-case.ts` | modifica |
| `CancelOrderUseCase` bloquea las ventas | application | `services/api/src/orders/application/use-cases/cancel-order.use-case.ts` | modifica |
| Adaptador a inventario | infrastructure | `services/api/src/orders/infrastructure/inventory/inventory-order-reservations.adapter.ts` | modifica |
| `FOR_RECONCILIATION` | infrastructure | `services/api/src/orders/infrastructure/persistence/typeorm-orders.repository.ts` | modifica |
| Fakes de pedidos | testing | `services/api/src/orders/testing/fake-order-reservations.ts`, `in-memory-orders.repository.ts`, `order-builders.ts` | modifica |
| Ayudas y avisos del panel | admin | `apps/admin/src/lib/orders.ts` | modifica |
| Detalle, diálogo y fila | admin | `apps/admin/src/components/OrderDetail.tsx`, `ConfirmDialog.tsx`, `OrdersBoard.tsx` | modifica |

## Anexo B. Pruebas de contrato por puerto

No hay puertos nuevos. Cambian cuatro contratos existentes, que corren contra el fake en su `*.spec.ts` y contra Postgres en su e2e:

| Puerto | Implementación | Fake | Contrato |
|---|---|---|---|
| `StockReservationsRepository` | `TypeOrmStockReservationsRepository` | `InMemoryStockReservations` | `services/api/src/inventory/testing/stock-reservations-repository.contract.ts`: congelar sin plazo, `findDue`, `overdueCount` y `salePending` |
| `ReservationCommandsRepository` | `TypeOrmReservationCommandsRepository` | `InMemoryReservationCommands` | `services/api/src/inventory/testing/reservation-commands-repository.contract.ts`: `blockSales` y `reopenExhausted` |
| `OrderReservationsPort` | `InventoryOrderReservationsAdapter` | `FakeOrderReservations` | `services/api/src/orders/testing/order-reservations.contract.ts`: congelar sin plazo, `salePending`, `blockSales` y `releaseAll` |
| `OrdersRepository` | `TypeOrmOrdersRepository` | `InMemoryOrdersRepository` | `services/api/src/orders/testing/orders-repository.contract.ts`: `findForReconciliation` con los cerrados que retienen un par |
