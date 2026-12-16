# Informe consolidado de la revisión EGM, ronda 1

**Planes revisados:** `openspec/changes/paid-order-hold/` (POH) y `openspec/changes/order-delivery/` (OD): `proposal.md`, `design.md`, `tasks.md` y `specs/` de cada uno.
**Fecha:** 2026-12-15, rama `feat/customer-accounts`.
**Una sola ronda.** Nadie modificó los planes ni el código, ni corrió pruebas o git.

## Regla de severidad

- **Bloqueante:** una tarea seguida al pie de la letra no puede pasar su «Verifica» ni el hook de pre-commit (`pnpm test:all`, `tsc`); o el plan deja abierto un camino que rompe la regla del dueño tal como el propio plan la acota.
- **Mayor:** la tarea se puede terminar, pero deja un comportamiento incorrecto, rompe una tarea posterior o deja dos contratos que se contradicen.
- **Menor:** redacción, estructura, documentación o una simplificación posible, sin comportamiento incorrecto.

Comprobé en el código cada hallazgo bloqueante y mayor que se acepta. La evidencia lleva `ruta:línea`. Los que se descartaron o se rebajaron están al final, cada uno con su motivo.

## Estado de los revisores

| # | Revisor (modelo sonnet) | Etapa | Estado |
|---|---|---|---|
| 1 | `egm-codebase-details` | «Estado verificado del código» y tareas contra el código | completado |
| 2 | `egm-codebase-details` | Coherencia entre specs (MODIFIED, specs, design y tasks) | completado |
| 3 | `egm-design` | Arquitectura, reglas de negocio y carreras | completado |
| 4 | `egm-implementation-readiness` | Tareas ejecutables en orden | completado |
| 5 | `egm-comprehension` | Lector nuevo | completado. No leyó todos los specs de OD |
| 6 | `egm-structural` | Estructura | completado |
| 7 | `egm-style` | Redacción | completado |
| 8 | `egm-zoom-out` | Alcance frente al roadmap | completado. Leyó solo proposal, design y tasks, sin specs ni código |
| 9 | `egm-inventive-catalyst` | Contradicciones y transformaciones | completado. Leyó solo proposal y design |

## Conteo

| Plan | Bloqueantes | Mayores | Menores |
|---|---|---|---|
| `paid-order-hold` | 3 | 9 | 19 |
| `order-delivery` | 1 | 7 | 20 |
| **Total** | **4** | **16** | **39** |

## Respuesta directa: ¿queda algún camino en que un par con el pago anotado se revenda, o en que el pedido quede sin una persona?

Las carreras centrales están bien. El reviewer de diseño las comprobó en el código y yo confirmé los puntos clave:

- **Congelar contra `EXPIRE`.** `freezeAll` toma las filas `FOR UPDATE` (`typeorm-stock-reservations.repository.ts:33-35`), y un `EXPIRE` sobre una `FROZEN` termina `NOT_DUE`.
- **`RELEASE` y `SELL` de una misma variante.** La cola los procesa en orden de llegada (FIFO).
- **Los 20 pedidos que compiten por el par.** `holdUnits` es condicional bajo el bloqueo del nivel.
- **Congelar después del `modify` (D3).** Es inofensivo: una cancelación concurrente termina en un `RELEASE` sobre una `FROZEN`, y `RELEASE` la acepta.

Quedan estos caminos:

1. **Los tres casos que el propio plan declara fuera de la puerta** (POH `proposal.md`, «Cómo se lee la tercera»): `LATE_PAYMENT_NO_STOCK`, el intento nuevo de un pago tardío que la cola no contesta (`RESERVING_TIMEOUT` o `STOCK_PROCESSING_FAILED`) y `EXPIRED_WITH_PAYMENT`. En el último, el par vuelve a la venta. Lo decide el dueño (P-1).
2. **Una reserva `ACTIVE` vencida y todavía sin barrer cuando se confirma el pago.** `freezable` exige un vencimiento por delante (`typeorm-stock-reservations.repository.ts:77-81`), pero `decideSell` no mira `isDue` (`reservation-policy.ts:142-148`). La confirmación toma el camino del pago tardío: `RELEASE` y `RESERVE` nuevos detrás de un posible `EXPIRE` y del `RESERVE` de otra clienta. El roadmap (líneas 227 y 231) acepta que el pago sobre una reserva vencida siga ese camino, así que no es un defecto del plan. Lo decide el dueño (P-3).
3. **Cancelar a los 120 s con el `SELL` todavía en la cola.** La venta se aplica después y el pedido queda `CANCELLED` con un par descontado. El par no se revende, pero el sistema y el estante dejan de coincidir. Ver POH-M3.
4. **La reserva `FROZEN` de un pedido ya cerrado cuyo aviso de liberación se perdió.** Queda retenida para siempre y nada la señala. No se revende, pero el inventario se pierde en silencio. Ver POH-M4.
5. **Un caso abierto no avisa a nadie fuera de la pestaña.** Ningún suscriptor consume `order.attention_required`. El menú del panel no muestra un conteo (`AdminLayout.astro` solo lista las secciones). La puerta del roadmap («Pedidos» avisa) se cumple con la pestaña «Atención». Ver POH-m15.
6. **Un pedido `PAID` que no se puede entregar no tiene salida en el sistema.** Es anterior a los dos planes. Ver OD-m18 y P-7.

---

# `paid-order-hold`

## Bloqueantes

### POH-B1. La tarea 2.2 no lista pruebas que fallan en esa misma tarea
- **Archivo y sección:** `tasks.md`, 2.2 («Archivos», «Pruebas», «Verifica») y 2.3.
- **Qué está mal:** 2.2 hace que una `FROZEN` no venza nunca y que congelar no fije plazo. Hay pruebas que hoy afirman lo contrario y no están en la tarea (o están en 2.3, que va después). El hook (`pnpm test:all`) y el punto 1 de «Verifica» (`test src/inventory src/orders`) fallan.
- **Evidencia:**
  - `services/api/src/inventory/testing/stock-command-processing.contract.ts:885-897`: `it.each(['ACTIVE','FROZEN'])('una %s vencida queda EXPIRED…')`. Con D1 la `FROZEN` da `NOT_DUE`.
  - El mismo archivo, `:1154-1177`: el par `['FROZEN','EXPIRE']` de `sellOverdueCases` espera que gane `EXPIRED`.
  - El mismo archivo, `:401`: siembra `FROZEN` con `frozenUntil: later(900_000)`. Este contrato corre contra el fake y contra Postgres (`typeorm-inventory.e2e-spec.ts`).
  - `services/api/src/inventory/application/use-cases/holder-reservations.use-cases.spec.ts:37-52`: «congela con el plazo de RESERVATION_SETTINGS» espera `now + 15 min`. Solo aparece en 2.3.
  - `services/api/src/inventory/domain/reservation-policy.spec.ts:237`: «EXPIRE de una FROZEN vence por frozen_until». 2.2 lo menciona solo por las «llamadas a `freeze`».
  - `services/api/src/inventory/testing/stock-reservations-repository.contract.ts`: los casos «congelar otra vez conserva el plazo», «una FROZEN con el plazo pasado: false», «una FROZEN vence por frozen_until» y «una FROZEN con frozen_until hace 60 s cuenta» (en `overdueCount`) contradicen D1. Lo informa el reviewer 4.
- **Cambio propuesto:**
  - Agregar a «Archivos» de 2.2 `stock-command-processing.contract.ts` y `holder-reservations.use-cases.spec.ts`. Quitar este último de 2.3, que se queda solo con el `confirmHoldSeconds` de `settings`.
  - Nombrar en «Pruebas» cada caso que se reescribe:
    - `EXPIRE` sobre una `FROZEN` (sin plazo, o heredada con `frozenUntil` pasado) da `NOT_DUE` y no escribe la generación. Esto cubre SQ «Expiry after freezing».
    - `ORDERS` deja `['FROZEN','EXPIRE']` con resultado `SOLD` o `NOT_DUE`.
    - En el contrato del repositorio: `findDue` no trae la `FROZEN`, `overdueCount` no la cuenta y `freezeAll` sobre una `FROZEN` da `true`.
    - En `reservation-policy.spec.ts:237`: `NOT_DUE` a cualquier hora.

### POH-B2. D5 y la tarea 5.1 describen una «fase inicial» del detalle que no existe, y «Cancelar pedido» desaparece en el caso que importa
- **Archivo y sección:** `design.md`, «Estado verificado del código → Panel» y D5; `tasks.md` 5.1; `specs/admin-orders/spec.md`, escenarios «Confirming order without a case» y «Paid order with the sale not applied».
- **Qué está mal:**
  - El plan dice que `OrderDetail.tsx` «decide la fase con `IN_TRANSIT` (un `CONFIRMING` muestra «Confirmando…» y sondea)» y que con `isHeldSale` la fase inicial pasa a `idle`. Pero la fase siempre empieza en `idle`, y «Confirmando…» solo aparece después de pulsar «Confirmar pago» y recibir un 202.
  - El escenario «Confirming order without a case» («el detalle muestra «Confirmando…»») pide un comportamiento nuevo que ninguna tarea construye.
  - El caso real queda sin cubrir. Tras «Confirmar pago» con 202, la fase pasa a `confirming`. El sondeo nunca termina, porque `CONFIRMING` está en `IN_TRANSIT`, y al agotarse queda en `slow`. `Actions` devuelve `null` en `confirming` y en `slow`, así que «Cancelar pedido» no aparece cuando el pedido pasa a `SALE_NOT_APPLIED`, hasta que se cierra y se reabre el detalle.
- **Evidencia:**
  - `apps/admin/src/components/OrderDetail.tsx:92`: `useState<Phase>('idle')`.
  - `:81`: `send` devuelve `'confirming'` si el estado está en `IN_TRANSIT`.
  - `:68-70`: `settled = !IN_TRANSIT.includes(order.status)`, y si no, `'slow'`.
  - `:218-221`: «Confirmando…» solo con `phase === 'confirming'`.
  - `:239`: `Actions` devuelve `null` con `phase === 'confirming' || phase === 'slow'`.
  - `OrderDetail.test.tsx:55-63`: «Confirmando…» aparece solo después del POST.
- **Cambio propuesto:** reescribir D5, 5.1 y la frase del «Estado verificado»:
  - (a) `send()` y el sondeo consideran «en tránsito» solo `IN_TRANSIT.includes(status) && !isHeldSale(order)`. El sondeo se asienta también cuando el pedido pasa a `isHeldSale`.
  - (b) `Actions` muestra «Cancelar pedido» con `canCancel`, también en la fase `slow`.
  - (c) Decidir qué muestra el detalle al abrir un `CONFIRMING` sin caso: un texto derivado del estado o nada. Ajustar el escenario AO «Confirming order without a case» a esa decisión y agregar su prueba.
  - (d) Agregar la prueba «tras confirmar con 202, el sondeo ve `SALE_NOT_APPLIED` y aparece «Cancelar pedido» sin recargar».

### POH-B3. El punto 4 de «Verifica» de la tarea 2.3 no se puede cumplir
- **Archivo y sección:** `tasks.md` 2.3, «Verifica» 4 y «Archivos».
- **Qué está mal:** `rg -n "CONFIRM_HOLD|confirmHoldSeconds" services/api` tiene que no encontrar nada. Pero `services/api/ARCHITECTURE.md:219` nombra la variable y no está en la tarea. Además, la prueba nueva SR «The old hold setting is ignored» de `config.e2e-spec.ts` tiene que escribir el nombre de la variable para probar que se ignora.
- **Evidencia:** `services/api/ARCHITECTURE.md:219` («`FreezeHolderReservationsUseCase` aplica `RESERVATION_CONFIRM_HOLD_SECONDS`…»).
- **Cambio propuesto:**
  - Agregar `services/api/ARCHITECTURE.md` (párrafos 218-220: congelar sin plazo y `CONFIRMING` retenido) a «Archivos» de 2.3.
  - Acotar el comando a `services/api/src services/api/.env.example services/api/ARCHITECTURE.md`, o declarar `test/config.e2e-spec.ts` como única coincidencia permitida.
  - Agregar también la nota del índice borrado en `docs/database.dbml` (cerca de la línea 293) a 2.1.

## Mayores

### POH-M1. El MODIFIED «An order can be cancelled» pierde tres cláusulas del requisito vigente
- **Archivo y sección:** `specs/order-lifecycle/spec.md`, «An order can be cancelled».
- **Qué está mal:** al reescribir el párrafo se perdieron «responde 200», «y publicar `order.attention_required`» y «El motivo de vencimiento se conserva». Al archivar, el spec principal las pierde, aunque los escenarios «Cancel an order with a claimed payment» y «Cancel without a claimed payment clears the reason» siguen afirmándolas.
- **Evidencia:** `openspec/specs/order-lifecycle/spec.md:513`.
- **Cambio propuesto:** «Atención o Gerente SHALL poder cancelar un pedido que, tras conciliar, está `RESERVING`, `RESERVED`, `EXPIRED`, o `CONFIRMING` con `SALE_NOT_APPLIED`, también con líneas vendidas: responde 200, queda `CANCELLED` y libera sus reservas no vendidas, aun en cola. Cancelar uno `CANCELLED` MUST NOT cambiar nada. Cancelar uno `PAID`, `REJECTED` o `CONFIRMING` sin ese motivo MUST responder 409 `ORDER_TRANSITION_CONFLICT`. Con el pago anotado MUST guardar `CANCELLED_WITH_PAYMENT` y publicar `order.attention_required`. El motivo de vencimiento se conserva.»

### POH-M2. Falta un MODIFIED para el «fin de congelamiento» en la respuesta del pedido
- **Archivo y sección:** `specs/order-lifecycle/spec.md`, donde falta; `tasks.md` 2.2.
- **Qué está mal:** el escenario vigente «Frozen reservation on an active line» dice «su reserva figura `FROZEN` con su fin de congelamiento». Con D1 eso deja de ser cierto, y la tarea 2.2 ya cambia `orders-read-api.e2e-spec.ts` para esperar `frozenUntil` nulo. «The order response carries its full state» también nombra ese campo.
- **Evidencia:** `openspec/specs/order-lifecycle/spec.md:674` y `:677`.
- **Cambio propuesto:** agregar un MODIFIED de «The caller learns the outcome in the same request», copiado entero, con el escenario cambiado a «…figura `FROZEN` sin fin de congelamiento (`frozenUntil` nulo)». Aclarar en «The order response carries its full state» que el fin de congelamiento puede ser nulo. Citar el escenario en la tarea 2.2.

### POH-M3. Cancelar por el plazo de 120 s deja cancelar con el `SELL` todavía en la cola
- **Archivo y sección:** `design.md` D2 (regla del plazo de la cola) y D4; diálogo de D5; `specs/order-lifecycle`, «An order can be cancelled».
- **Qué está mal:** D2 abre `SALE_NOT_APPLIED` solo por tiempo (120 s sin venta), y D4 permite cancelar con ese motivo. Con la cola atrasada, el `SELL` sigue `PENDING`, y el `RELEASE` de la cancelación queda detrás de él (FIFO por variante). La venta se aplica, el `RELEASE` termina `NOT_APPLICABLE` y el pedido queda `CANCELLED` con `SALE_AFTER_CLOSE` y la existencia descontada. Para entonces se devolvió el dinero y el par sigue en el estante. Esto contradice el propio motivo de D4 («un doble toque… dejaría un pedido cancelado con un par vendido»), y el diálogo («El par vuelve a la venta») sería falso.
- **Evidencia:**
  - `services/api/src/orders/domain/entities/order-cancel.ts:20-26`: el `release` sale de la lectura.
  - `typeorm-stock-processing.adapter.ts` (claim FIFO por variante, según el reviewer 3).
  - `reservation-policy.ts:142-148`: `SELL` sobre una `FROZEN` viva se aplica.
- **Cambio propuesto (elegir uno):**
  - (a) Habilitar «Cancelar pedido» solo cuando alguna reserva tiene `saleFailed` o terminó. Con el motivo solo por tiempo, el aviso dice «avisa al Gerente» y no ofrece cancelar.
  - (b) Mantener la regla, pero que el diálogo diga «Si la venta llega después, el par queda descontado: corrígelo con un ingreso», y agregar el escenario «Sale arrives after cancelling a held order» con `SALE_AFTER_CLOSE`.
  - En cualquiera de los dos, con líneas ya vendidas el diálogo debe decir qué pares vuelven y cuáles no.

### POH-M4. Una reserva `FROZEN` de un pedido ya cerrado queda retenida para siempre, sin señal
- **Archivo y sección:** `design.md` D1, D6, «Risks» (última viñeta) y «Migration Plan» paso 3; `specs/stock-command-queue` (falta un MODIFIED).
- **Qué está mal:**
  - Antes, el plazo de 900 s sanaba solo un `RELEASE` perdido. Ahora, si la entrega de `order.cancelled`, `order.expired` o `order.rejected` queda en «necesita revisión», la `FROZEN` no vence nunca.
  - La conciliación no recorre pedidos cerrados, y `overdueReservations` deja de contar las `FROZEN`. El par queda ocupado sin que nada lo muestre.
  - D6 afirma sin comprobar que toda `FROZEN` que exista al desplegar es de un pedido `CONFIRMING`. Una de un pedido ya cerrado con el `RELEASE` pendiente queda retenida para siempre tras la migración.
  - El requisito vigente de `overdueReservations` sigue nombrando «`FROZEN` vencidas», que ya no pueden existir.
- **Evidencia:**
  - `services/api/src/orders/infrastructure/persistence/typeorm-orders.repository.ts:63-65`: `FOR_RECONCILIATION` solo toma `RESERVING`, `RESERVED` y `CONFIRMING`.
  - `typeorm-stock-reservations.repository.ts:64-70`: `OVERDUE` cuenta por `frozen_until <= $1`, que es nulo.
  - `openspec/specs/stock-command-queue/spec.md:150`.
- **Cambio propuesto:**
  - (a) `overdueReservations` cuenta también las `FROZEN` cuyo titular es un pedido cerrado. Es el arreglo mínimo, dentro de `inventory`, si el puerto lo permite. Si no, la pasada de `OrdersReconciler` vuelve a pedir el `RELEASE` de las reservas vivas de los pedidos cerrados en los últimos N días (la clave `RELEASE:<reserva>` es idempotente).
  - (b) Agregar un MODIFIED de «The queue status reports retained reservations» con ese criterio.
  - (c) En el «Migration Plan», antes de migrar, una consulta de `FROZEN` unidas a `orders` con `status NOT IN ('RESERVED','CONFIRMING')` que debe dar 0, o liberarlas a mano.
  - (d) Una tarea con su prueba: cancelar con la entrega perdida y comprobar la señal.

### POH-M5. Una venta que agota sus reintentos solo puede terminar en devolución, y el aviso promete un reintento que no existe para ese caso
- **Archivo y sección:** `design.md`, «Risks» («Reintentar la venta pide la API»), «Open Questions» y D4; `specs/admin-orders`, texto del aviso; `proposal.md`, «Out of scope».
- **Qué está mal:**
  - Un `SELL` se rinde tras 5 intentos con esperas de 0,5 s, 1 s, 2 s y 4 s (unos 7,5 s). Una falla transitoria de la base o de la cola de más de unos 7,5 s marca `sale_failed`, y la clave `SELL:<reserva>` ya no se puede repetir. El pedido nunca llega a `PAID`, así que tampoco entra en `order-delivery`. Su única salida es cancelar y devolver.
  - El aviso dice «avisa al Gerente para reintentarla», pero en ese caso no hay reintento posible. El design además confunde Gerente con desarrollador.
- **Evidencia:**
  - `services/api/src/inventory/domain/value-objects/command-values.ts:38-41` (`maxAttempts: 5`, `backoffMs = 500 * 2^(n-1)`).
  - `typeorm-stock-processing.adapter.ts:260` y `:336-351` (`exhaustSell` marca `sale_failed`).
  - `design.md:133`: «Una venta que agotó sus reintentos no se puede repetir».
- **Cambio propuesto:**
  - Separar el aviso en dos textos:
    - Aviso perdido: «avisa al Gerente; puede reenviar el aviso».
    - Venta agotada: «No entregues el par. Devuelve el dinero a la clienta y cancela el pedido».
  - Elegir con el dueño (P-2):
    - (a) aceptar la devolución como única salida y escribirlo en «Risks»;
    - (b) un reintento de venta para el Gerente que limpie `sale_failed` y encole `SELL:<reserva>:<n>`, porque la reserva sigue `FROZEN` y es seguro;
    - (c) alargar la espera de los reintentos solo para `SELL` (por ejemplo, unos 2 minutos en total).

### POH-M6. Las pruebas de migración deshacen «la última», y la de este plan se rompe al aplicar `order-delivery`
- **Archivo y sección:** POH `tasks.md` 2.1; mismo patrón en OD `tasks.md` 1.1.
- **Qué está mal:** la tarea dice «`undoLastMigration()` de `legacy-migrations.ts`». Ese archivo no lo exporta: exporta `undoUntil`, que existe justo para no depender de cuántas migraciones vengan después. Cuando OD agregue `1795200000002`, `hold-migration.e2e-spec.ts` deshará `AddOrderDelivery` en lugar de la suya, y la pasada completa de OD (7.1) falla.
- **Evidencia:**
  - `services/api/test/inventory/legacy-migrations.ts:14-22`.
  - El patrón vigente está en `test/inventory/reservation-migrations.e2e-spec.ts:93` y `test/accounts/accounts-migration.e2e-spec.ts:54`.
- **Cambio propuesto:** `undoUntil(db, 'HoldPaidReservations1795200000001')` en POH 2.1 y `undoUntil(db, 'AddOrderDelivery1795200000002')` en OD 1.1. Fijar en las dos tareas el nombre de la clase. Aparte, `test/orders/web-source-migration.e2e-spec.ts:47-50` ya tiene el mismo defecto; lo puede estar tocando el agente de cuentas.

### POH-M7. `ConfirmDialog` no admite el texto que pide D5, y no está en la tarea
- **Archivo y sección:** `design.md` D5; `tasks.md` 5.1; `specs/admin-orders`, «Cancel an order whose sale was not applied».
- **Qué está mal:** el diálogo tiene que decir «El par vuelve a la venta. Devuelve el dinero a la clienta», pero el componente solo pinta el título, «Pedido {code}» y «Total {money}». Tampoco se dice cómo «Cancelar pedido» pasa de `variant="secondary"` a la acción principal.
- **Evidencia:** `apps/admin/src/components/ConfirmDialog.tsx:5-6, 20-23, 37-39`; `OrderDetail.tsx:245`.
- **Cambio propuesto:** agregar `ConfirmDialog.tsx` (prop `message?: string`) a 5.1, fijar el texto en `DIALOGS` para el pedido con el pago anotado, y escribir que con un solo botón «Cancelar pedido» usa la variante primaria. El diálogo debe decir otra cosa si una línea ya está vendida (ver POH-M3).

### POH-M8. Escenarios de los specs sin una tarea que los pruebe
- **Archivo y sección:** `tasks.md`, frente a `specs/order-lifecycle` y `specs/stock-reservations`.
- **Qué está mal:** varios escenarios nuevos o modificados no los cita ninguna tarea, y la regla de `tasks.md` es que cada escenario citado se prueba. Las tareas 3.1 y 4.1 citan el escenario vigente «Late payment with the pair free», no el ADDED.
  - **ADDED:** OL «Late payment with the pair free is held» y OL «A reservation that expired before being held». Este último protege el límite de D3.
  - **Stock-reservations:** SR «EXPIRE in every state» (`FROZEN` da `NOT_DUE`), SR «Sale of an overdue reservation not yet swept» y SR «Sale of a reservation frozen long ago».
  - **Order-lifecycle:** OL «Confirming with live reservations waits» (ahora con 100 s).
- **Evidencia:** búsqueda de cada título en `tasks.md`, sin coincidencias.
- **Cambio propuesto:** citar los dos ADDED en 3.1 (e2e `order-expiry` y `late-payment`), los tres SR en 2.2 y «Confirming with live reservations waits» en 1.1.

### POH-M9. La puerta tiene dos contratos: «tal como está escrita» y la lectura acotada
- **Archivo y sección:** `design.md`, «Goals» («Cumplir la puerta … tal como está escrita»); `proposal.md`, «Cómo se lee la tercera» y «Out of scope».
- **Qué está mal:**
  - Goals promete la puerta literal, y el proposal la cumple con tres excepciones.
  - Las dos listas de excepciones no coinciden. «Out of scope» solo nombra el pedido `EXPIRED` o `RESERVING`, y no la reserva `ACTIVE` que vence antes de congelarse (`EXPIRED_WITH_PAYMENT`).
  - El «30 minutos» no nombra `RESERVATION_TTL_SECONDS`.
- **Evidencia:** `design.md:50`; `proposal.md:26` y `:53`.
- **Cambio propuesto:**
  - Una sola lista de exclusiones en el proposal, como tabla (caso, motivo de atención, qué pasa con el par, qué hace la persona), con las tres.
  - Goals: «Cumplir la puerta con la lectura de `proposal.md`, «Cómo se lee la tercera»».
  - Marcarla como pendiente de aprobación del dueño (P-1).

## Menores

- **POH-m1. Tarea 1.2 y regla nueva de `reservedRules`** (`design.md` D3).
  - Qué está mal: no se dice desde cuándo se miden los 120 s.
  - Cambio: escribir la condición, `paymentClaimedAt <= readAt - reservingTimeoutSeconds` y `attentionReason === null`, con los bordes de 119 s y 120 s.
- **POH-m2. Tarea 1.1** («por ejemplo `reconcile-open-orders.use-case.spec.ts`»).
  - Qué está mal: deja la búsqueda de archivos al implementador.
  - Cambio: reemplazarlo por la lista cerrada de specs que cambian.
- **POH-m3. Tarea 1.4 y las pruebas de 1.1 y 1.2.**
  - Qué está mal: la prueba combinatoria se solapa en parte con las de 1.1 y 1.2.
  - Cambio: aclarar qué agrega 1.4 (la matriz completa) o fusionarla.
- **POH-m4. Tarea 2.2** (`FreezeHolderReservationsUseCase` «deja de leer `confirmHoldSeconds`»).
  - Qué está mal: no se dice si el constructor pierde `settings`.
  - Cambio: decidirlo y escribirlo.
- **POH-m5. Tarea 3.1.**
  - Qué está mal: falta la coma entre los dos `*.spec.ts` de «Archivos».
  - Cambio: agregarla.
- **POH-m6. «Verifica» de 3.1 y 2.2.**
  - Qué está mal: no vuelven a correr `order-failures`, `order-reconcile-first` (`latePaymentCases`), `order-lost-notices`, `order-preclose` ni `orders-settle`, que pasan por un pago tardío o por `expireNow`.
  - Cambio: agregarlos en serie y decir si su resultado cambia. No se identificó una afirmación concreta que cambie, por eso es menor.
- **POH-m7. Caso 3 de la tarea 4.1** (20 pedidos con IP distinta).
  - Qué está mal: no fija el `env` que hace falta. `WEB_ORDER_LIMIT` vale 20 por defecto, y `X-Forwarded-For` solo cuenta con `TRUST_PROXY`.
  - Cambio: escribir `startApp({ env: { WEB_ORDER_LIMIT: '1000', TRUST_PROXY: 'loopback' } })`, como en `public-orders-concurrency.e2e-spec.ts:15`.
- **POH-m8. Tarea 5.1, «Depende de: ninguna».**
  - Qué está mal: el panel ofrece cancelar un `CONFIRMING`, que responde 409 antes de 1.3.
  - Cambio: anotar «no se despliega antes que la API (1.3)».
- **POH-m9. Tramo entre 1.1 y 2.2.**
  - Qué está mal: un `CONFIRMING` ya no vence, pero su reserva sí, durante ese tramo.
  - Cambio: anotar que ese tramo no se despliega por separado.
- **POH-m10. Escenario «Partial sale then late payment».**
  - Qué está mal: conserva el título pero ya no prueba el pago tardío, así que borra esa cobertura sin decirlo.
  - Cambio: renombrarlo («Partial sale keeps the order confirming») y moverlo a «A confirming order is decided by its lines».
- **POH-m11. ADDED «An order with the payment noted keeps its pairs».**
  - Qué está mal: «solo sale por la venta o por una cancelación» olvida el paso de `RESERVED` a `CONFIRMING` al confirmar otra vez.
  - Cambio: agregar «salvo para pasar a `CONFIRMING` cuando una persona confirma el pago».
- **POH-m12. Escenarios que dependen de otros** («No pair of a paid order…» se apoya en «Sale retries exhausted»; «Frozen reservation past its hold» está bajo un requisito que no trata de la migración).
  - Cambio: describir el setup completo y mover el escenario al requisito «A reservation expires on the server clock».
- **POH-m13. Términos sin definir o con dos sentidos.**
  - Qué está mal:
    - No se definen conciliar, barrido, cola, caso, pago tardío, «necesita revisión», ni existencia, reservadas y disponible.
    - «Aviso» se usa para el evento y para la alerta del panel.
    - «Entrega» se usa para la entrega de un evento y para el par.
    - «Pedido pagado» se usa para un `CONFIRMING`.
    - «Atención» es a la vez un rol y una pestaña.
    - «Plazo» y «caso» tienen dos sentidos.
  - Cambio:
    - Un glosario corto en el proposal.
    - Usar «evento» para el sistema y «aviso» para el panel, y «entrega del evento».
    - Renombrar el requisito AO a «An order with the payment noted and no sale applied stands out».
    - Escribir «el rol Atención» y «la pestaña «Atención»».
- **POH-m14. Texto del aviso del panel.**
  - Qué está mal: una sola oración con cuatro órdenes. Usa «stock», y `.ux/standard/users.md` pide «Inventario». Dice «No entregues el par», que choca con el «paso de entrega» de OD.
  - Cambio: «El pago está anotado y el par sigue apartado, pero no se descontó del inventario. No se lo des a la clienta todavía. …», junto con los dos textos de POH-M5. Si se cambia `ATTENTION_TEXT.SALE_NOT_APPLIED`, decirlo.
- **POH-m15. El caso abierto no avisa a nadie fuera de la pestaña «Atención».**
  - Qué está mal: el menú no muestra un conteo, y ningún suscriptor consume `order.attention_required`.
  - Cambio: un conteo de «Atención» en el menú del panel, que sería un change pequeño aparte o se suma aquí. La puerta se cumple, por eso es menor.
- **POH-m16. `design.md` D3 y D5.**
  - Qué está mal: `reservationsToHold` se define dos veces; `isHeldSale` no se define; el «Por qué «No entregues el par todavía»» está lejos del texto que explica.
  - Cambio: «`Order.reservationsToHold(snapshots)` delega en la función pura `reservationsToHold(props, snapshots)`…», definir `isHeldSale` y mover el «Por qué».
- **POH-m17. Duplicación entre artefactos.**
  - Qué está mal: la lista de «Pruebas que hoy fijan el comportamiento viejo» repite las de 1.1 y 2.2, y el texto del diálogo está en el design, en el spec y en la tarea.
  - Cambio: dejar cada cosa en un solo lugar (las pruebas en tasks y el texto en el spec).
- **POH-m18. Tamaño de las tareas 1.1 y 2.2.**
  - Qué está mal: `config.yaml` fija un máximo de 2 h, y 2.2 toca unos 20 archivos en 4 capas.
  - Cambio: partir cada una en dominio y puerto por un lado, y SQL y e2e por otro, si se puede compilar por partes.
- **POH-m19. Detalles de redacción y alcance.**
  - Qué está mal:
    - «**BREAKING**» exagera, porque una variable ignorada no rompe nada.
    - Faltan alternativas en D1: `frozen_until = 'infinity'` y conservar `freeze(now, until: Date | null)` para `admin-orders-crm`.
    - D5 crea cinco ayudas en el panel cuando bastan `orderNotice` y `canCancel`.
    - D6 no dice qué pasa con los `EXPIRED` con `SALE_NOT_APPLIED` previos al despliegue, aunque probablemente no hay ninguno con la tienda cerrada.
  - Cambio: ajustar cada uno con una frase.

---

# `order-delivery`

## Bloqueantes

### OD-B1. Las tareas 2.1 y 2.4 rompen la compilación y e2e de forma exacta que no listan
- **Archivo y sección:** `tasks.md` 2.1 (cierre con `tsc --noEmit`) y 2.4 («Verifica» 3).
- **Qué está mal:**
  - `OrderResult` gana campos obligatorios, pero `public-order.spec.ts` arma un `OrderResult` literal, y ese archivo aparece recién en 3.2. Por eso el `tsc` de 2.1 falla.
  - `OrderContact` suma `deliveryAddress`, y tres e2e comparan el `contact` o las claves de la respuesta con `toEqual` exacto.
  - 2.4 corre `orders-read-api` en «Verifica», pero no lo lista para modificarlo.
- **Evidencia:**
  - `services/api/src/orders/application/support/public-order.spec.ts:28-29` (`orderOf(): OrderResult`).
  - `services/api/test/orders/orders-read-api.e2e-spec.ts:47`, `:77` (`toEqual(contactOf)`), `:99` y `:125` (`TOP_LEVEL` exacto).
  - `services/api/test/orders/orders-create-validation-api.e2e-spec.ts:200` (`expect(res.body.contact).toEqual({…})`).
- **Cambio propuesto:**
  - Agregar `public-order.spec.ts` a 2.1.
  - Agregar `orders-read-api.e2e-spec.ts` y `orders-create-validation-api.e2e-spec.ts` a 2.4:
    - las cinco claves nuevas en `TOP_LEVEL`;
    - `deliveryAddress: null` en los `contact` esperados;
    - afirmar `PENDING` y nulos.

## Mayores

### OD-M1. `UPDATE_ORDER` no escribe `delivery_mode`, así que cambiar la modalidad no se guarda
- **Archivo y sección:** `design.md` D1-D3; `tasks.md` 1.3 («los seis campos», `orderParams`).
- **Qué está mal:**
  - `setDelivery` cambia `deliveryMode`, pero el `UPDATE` del repositorio no incluye esa columna. Si solo se agregan las seis columnas nuevas, «A domicilio» con dirección se guarda con la modalidad vieja. Además, `CK_orders_delivery_address` rechaza una dirección en un pedido que sigue `PICKUP`.
  - El contrato de 1.3 no lo detecta, y las e2e de 2.4 («Address of a home delivery», «Switch to pickup») fallan.
  - `orderParams` es del `INSERT`, que no necesita las columnas nuevas.
- **Evidencia:** `services/api/src/orders/infrastructure/persistence/typeorm-orders.repository.ts:50-54` y `:90-96`.
- **Cambio propuesto:**
  - Agregar `delivery_mode` y las seis columnas a `UPDATE_ORDER` y a `updateParams`, y quitar `orderParams` de 1.3.
  - Agregar al contrato un caso «modify pasa de `PICKUP` a `DELIVERY` con dirección y se lee igual», contra el fake y contra Postgres.
  - El pedido `PAID` del caso de los seis campos tiene que ser `DELIVERY`.

### OD-M2. `SetDeliveryUseCase` responde sin reservas también para un pedido no pagado
- **Archivo y sección:** `design.md` D3 («Devuelve `toOrderResult(order, [])`»); `tasks.md` 2.3 («Atención puede guardar la dirección de un pedido `RESERVED`»).
- **Qué está mal:** la justificación («un `PAID` no necesita leer reservas») no vale para un `RESERVED`. Sin las lecturas, las líneas vuelven sin `reservationStatus` ni `expiresAt`, y el panel deja de mostrar «Apartado hasta» al guardar la entrega.
- **Evidencia:**
  - `apps/admin/src/lib/orders.ts:160-170` (`earliestActive` lee `reservationStatus === 'ACTIVE'`).
  - `get-order.use-case.ts:26` lee `listByHolder`.
- **Cambio propuesto:** que `SetDeliveryUseCase` lea `listByHolder` cuando el pedido no está `PAID`, o que el panel vuelva a leer `GET /orders/:id` después del `PUT`. Escribirlo en D3 y en 2.3.

### OD-M3. D6 ubica la lista blanca pública en el archivo equivocado
- **Archivo y sección:** `design.md` D6; `tasks.md` 2.1 y 3.2.
- **Qué está mal:**
  - `order-results-whitelist.spec.ts` solo tiene `PERSONAL_KEYS`; no tiene lista de claves públicas.
  - Las listas de claves permitidas y prohibidas están en `public-order.spec.ts`, que exige las claves exactas. Si `deliveryStatus` no se suma a `ALLOWED_ORDER`, la prueba de 3.2 falla.
- **Evidencia:** `services/api/src/orders/application/support/public-order.spec.ts:7, 13-14, 67-69`; `order-results-whitelist.spec.ts:22`.
- **Cambio propuesto:**
  - `deliveryStatus` va en `ALLOWED_ORDER`.
  - `deliveryAddress`, `preparedBy`, `deliveredBy`, `preparedAt` y `deliveredAt` van en `FORBIDDEN_MORE`.
  - `deliveryAddress` va también en `PERSONAL_KEYS` de `order-results-whitelist.spec.ts`, en 2.1.

### OD-M4. El filtro por paso choca con el parámetro fijo de la búsqueda y con el orden fijo
- **Archivo y sección:** `design.md` D5 (`o.delivery_status = $n`, dos órdenes); `tasks.md` 3.1.
- **Qué está mal:**
  - La página usa `$1` y `$2`, y la búsqueda está fija en `$3`. Un `$n` nuevo choca con la búsqueda o la corre de lugar.
  - El `ORDER BY` está escrito dentro de `PAGE_IDS`. La tarea no dice que `PAGE_IDS` lo recibe como argumento, ni que `ROWS` y `DeskDbRow` suman `paid_at`, `delivery_status` y `delivery_address`.
- **Evidencia:** `services/api/src/orders/infrastructure/persistence/sql-order-desk.reader.ts:39-44, 84-94, 135`.
- **Cambio propuesto:**
  - Escribir la condición con un literal que sale de la enumeración validada (`o.delivery_status = 'PENDING'`), o fijar el número del parámetro.
  - `PAGE_IDS(where, orderBy, limit, offset)`.
  - Nombrar en «Hace» los cambios de `ROWS` y `DeskDbRow`.

### OD-M5. La búsqueda de Despacho queda limitada al filtro de paso
- **Archivo y sección:** `specs/admin-orders`, «The Paid tab is the dispatch list»; `design.md` D8 (`listQuery` manda `delivery` «siempre para Despacho»); `tasks.md` 6.2.
- **Qué está mal:** el requisito vigente dice que el buscador manda `q` sin `group` y busca en todo lo que el rol ve. Con `delivery` siempre presente, y la API ignorando `group` cuando lo hay, Despacho busca «A-0012» y solo ve los pedidos por preparar, no uno ya listo o entregado.
- **Evidencia:** `openspec/changes/web-order-flow/specs/admin-orders/spec.md:39`; `order-delivery/specs/order-desk/spec.md:6`.
- **Cambio propuesto:** con `q`, el panel no manda `delivery` y no marca ningún filtro. Agregar el escenario AO «Dispatch searches a delivered order» y su prueba en 6.2.

### OD-M6. El paso 3 del «Migration Plan» no se puede hacer con un pedido a domicilio viejo
- **Archivo y sección:** `design.md`, «Migration Plan» paso 3, «Risks» («El pedido ya `PAID` antes del change») y D9.
- **Qué está mal:** el equipo debe marcar «preparado» y «entregado» los `PAID` viejos. Pero uno a domicilio sin dirección responde 409 `DELIVERY_ADDRESS_MISSING`, así que el equipo tendría que inventar una dirección. Además, las horas quedan con la fecha del despliegue y no la real.
- **Evidencia:** `design.md` D2 (`markPreparedChange` → `ADDRESS_MISSING`); escenario DL «Home delivery without address».
- **Cambio propuesto:** que el `up` de la migración marque `DELIVERED` los `PAID` existentes, con `delivered_at = paid_at` (y `prepared_at` igual), sin pasar por la regla de la dirección. Si existe algún `PAID` real sin entregar, se trata a mano. Lo confirma el dueño (P-6).

### OD-M7. La tarea 6.4 necesita un pedido a domicilio, pero la ayuda de Playwright fija recojo y no está en la tarea
- **Archivo y sección:** `tasks.md` 6.4.
- **Qué está mal:** `createWebOrder` fija `deliveryMode: 'PICKUP'`, y la tarea solo modifica `despacho.spec.ts` y `playwright.config.ts`.
- **Evidencia:** `apps/admin/e2e/support/session.ts:57`.
- **Cambio propuesto:** agregar `apps/admin/e2e/support/session.ts` a 6.4, con `createWebOrder(sku, phone, deliveryMode: 'PICKUP' | 'DELIVERY' = 'PICKUP')`, para que `pedidos.spec.ts` siga igual. Hoy `session.ts` y `playwright.config.ts` tienen cambios sin guardar de otro carril: hay que leerlos antes de editarlos.

## Menores

- **OD-m1. `proposal.md`, «What Changes».**
  - Qué está mal: dice «los más antiguos primero» para los tres pasos; el spec y D5 ordenan «Entregados» del más nuevo al más viejo.
  - Cambio: «por preparar y listos, del pago más antiguo; entregados, del más reciente».
- **OD-m2. Diálogo «¿Entregaste el pedido A-0012 a Ana?».**
  - Qué está mal: no dice si «Ana» es `recipientName` o `customerName`.
  - Cambio: «`recipientName` si existe; si no, `customerName`».
- **OD-m3. `design.md` D5: «El ítem lo arma `desk.dtos.ts`».**
  - Qué está mal: `desk.dtos.ts` solo tiene tipos. `toListed` está en `list-orders.use-case.ts:104-121`.
  - Cambio: corregir la ubicación.
- **OD-m4. Tienda: «`PENDING` si falta».**
  - Qué está mal: no hay dónde normalizarlo (`apps/shop/src/lib/orders.ts:64`, `body as PublicOrder`).
  - Cambio: `deliveryStatus?` opcional y `deliveryStatus ?? 'PENDING'` dentro de `orderStatusText`, probado en `order-status.test.ts`.
- **OD-m5. Tarea 1.3.**
  - Qué está mal: lista `in-memory-orders-store.ts` «si copia campo por campo», y no copia; la copia sale de `Order.restore(order.snapshot())`.
  - Cambio: quitarlo.
- **OD-m6. Tarea 2.4: «`respond` que ya existe o se extrae».**
  - Qué está mal: ya existe (`orders.controller.ts:46-49`).
  - Cambio: «reutilizar `respond`», con los decoradores de cada ruta escritos, como `cancel`.
- **OD-m7. Tareas 1.1 (OD) y 2.1 (POH).**
  - Qué está mal: tocan `docs/database.dbml`, pero no corren `test/docs/dbml.e2e-spec.ts`.
  - Cambio: agregarla a «Verifica».
- **OD-m8. Tarea 6.3.**
  - Qué está mal: `ui.tsx` no tiene `textarea` ni radios, y `ConfirmDialog` dice «Enviando…», no «Guardando…».
  - Cambio: decir si se agrega `TextAreaField` a `ui.tsx` (y entonces va en la tarea) y qué textos reutiliza el diálogo.
- **OD-m9. `services/api/ARCHITECTURE.md`.**
  - Qué está mal: no se actualiza con las rutas y el paso de entrega.
  - Cambio: agregarlo al Anexo A.
- **OD-m10. `design.md` D8.**
  - Qué está mal: trae comportamiento verificable sin escenario: foco tras marcar, `aria-live`, 409 en palabras con nueva lectura, el bloque fuera de `PAID`, 44 px. La tarea 6.3 lo prueba sin poder citarlo.
  - Cambio: subirlo a `admin-orders` como escenarios y dejar en D8 solo el cómo.
- **OD-m11. Requisito «The delivery mode and address are set by staff».**
  - Qué está mal: no dice que un modo desconocido da 422 en `deliveryMode` (lo pide el escenario «Unknown mode»), ni que se puede guardar con el pedido sin pagar (lo prueba 2.3), ni qué pasa con `PICKUP` y una dirección.
  - Cambio: completar el requisito y agregar «Delivery set before payment» y «Pickup ignores the address».
- **OD-m12. Requisito «A paid order is marked prepared».**
  - Qué está mal: promete 200 sobre un `DELIVERED`, sin escenario.
  - Cambio: agregar «Prepared after delivered».
- **OD-m13. MODIFIED de `admin-orders` «What each role sees».**
  - Qué está mal: deja de afirmar que Despacho ve solo «Pagados», y el nombre «Dispatch opens Orders» se reutiliza con otro contenido. Además, la frase de POH «única acción que cambia el pedido» queda falsa porque OD agrega «Editar entrega».
  - Cambio: «ve solo la pestaña «Pagados»…» en el ADDED, y «única acción que cambia el estado del pedido» en POH.
- **OD-m14. Escenario faltante.**
  - Qué está mal: falta «Despacho sobre un pedido no `PAID` recibe 404» (el design dice `NOT_FOUND`, mientras Atención recibe 409).
  - Cambio: agregarlo.
- **OD-m15. CHECK de la base.**
  - Qué está mal: no exige hora y persona en `PREPARED` y `DELIVERED`, ni la dirección de un domicilio ya preparado.
  - Cambio: tres CHECK más y un caso en «The database keeps the rule».
- **OD-m16. Cambiar la modalidad de un pedido ya `PREPARED`.**
  - Qué está mal: cambia el texto de la clienta («Listo para enviar» pasa a «Listo para recoger») sin aviso.
  - Cambio: una línea en «Risks», o rechazar el cambio en `PREPARED`.
- **OD-m17. Vocabulario.**
  - Qué está mal:
    - «Recojo en el showroom» choca con el glosario de `.ux/standard/users.md` («Recojo = retirar en el almacén») y con `config.yaml` («almacén que también hace de showroom»).
    - El filtro «Listos» nombra al paso «Preparado».
    - El campo se llama «Dirección» y también «Dirección de entrega».
  - Cambio: un solo término por concepto, y ajustar el glosario en el mismo change si se elige «showroom».
- **OD-m18. Un pedido `PAID` que no se puede entregar no tiene salida.**
  - Qué está mal: un par dañado o faltante solo deja dos opciones: marcarlo entregado sin serlo o dejarlo en «Por preparar» para siempre. El defecto es anterior a los dos planes.
  - Cambio: escribir la decisión en «Non-Goals» y «Risks», y llevarla al dueño (P-7).
- **OD-m19. Alcance.**
  - Qué está mal:
    - `prepared_by` y `delivered_by` no los pide la puerta.
    - El índice `IDX_orders_paid_delivery` sobra para decenas de pedidos.
    - `DeliveryAddress` como objeto de valor puede ser una validación en el caso de uso.
    - D5 y D8 no documentan alternativas: un valor nuevo de `group` (`paid_pending`, …) en lugar de `delivery`, y un solo orden.
    - Faltan ideas baratas: «Avisar por WhatsApp» con `chatLink` y texto por paso; resaltar un pagado con muchas horas.
  - Cambio: decidir cada uno con una frase; quitar algo es opcional.
- **OD-m20. Orden y texto desfasado.**
  - Qué está mal: el plan exige `paid-order-hold` antes, pero solo por la numeración de migraciones; el roadmap pide solo `web-order-flow`. Además, `ROADMAP.md:121` y `:230` hablan de «estados» «preparado» y «entregado», y el plan los guarda como un dato aparte. `ROADMAP.md:11` y `:99` ponen POH «justo después de `web-order-flow`», y su proposal también pide `customer-accounts`. Las tareas 3.1 y 6.3 probablemente pasan de 2 h.
  - Cambio:
    - Escribir que la dependencia de POH es por el orden de las migraciones.
    - Agregar a «Workflow follow-up» de los dos planes la actualización del roadmap.
    - Partir 3.1 y 6.3 si se puede.

---

## Descartados o rebajados

| Hallazgo (revisor) | Decisión | Motivo |
|---|---|---|
| Recortar D3, el `RESERVED` con el pago anotado (zoom-out P3) | Descartado | Sin D3, una caída entre anotar el pago y congelar deja un `RESERVED` con pago y la reserva `ACTIVE`. La reserva vence y el par se revende: es justo el camino que la puerta cierra. Solo queda el solapamiento de 1.4 (POH-m3). |
| `freezeAll` rechaza una `ACTIVE` vencida y sin barrer (diseño #2) | Rebajado a pregunta del dueño (P-3) | El roadmap (líneas 227 y 231) mide el vencimiento con el reloj del servidor y acepta el camino del pago tardío. Los escenarios MODIFIED «Reserved order whose reservation cannot be frozen» y «Own reservation does not block the late payment» lo mantienen. |
| Pasar a `PAID` al congelar (inventive #2) | Rebajado a opción de P-2 | Rediseña la máquina del pedido de `web-order-flow`. |
| Pedir la dirección en el checkout (inventive #3) | Pregunta del dueño (P-4) | Es la «Open Question» del design. |
| Conteo de «Atención» en el menú (diseño #4) | Menor (POH-m15) | La puerta («Pedidos» avisa) se cumple con la pestaña. |
| `PAID` sin salida (diseño #8) | Menor (OD-m18) más P-7 | Es anterior a los dos planes. |
| Tareas de más de 2 h (structural #3 y #17) | Menor | No produce un comportamiento incorrecto. |
| Columnas de auditoría, índice y refactor de `cleanText` (zoom-out D-1, D-2) | Menor (OD-m19) | Es simplificación opcional; nada se rompe. |
| Exigir la dirección para preparar (zoom-out D-3) | Pregunta del dueño (P-4) | Es una regla de negocio nueva que decide el dueño. |

## Preguntas que solo el dueño puede contestar

- **P-1. Lectura de la tercera cláusula de la puerta de `paid-order-hold`.** ¿Acepta que tres casos de pago anotado sin el par apartado puedan seguir terminando en `EXPIRED` con un caso para una persona: `LATE_PAYMENT_NO_STOCK`, el intento nuevo de un pago tardío que la cola no contesta y la reserva `ACTIVE` que vence antes de congelarse (`EXPIRED_WITH_PAYMENT`, en el que el par vuelve a la venta)? ¿O prefiere un estado «pagado sin par» en un change aparte?
- **P-2. Venta que agota sus reintentos.** Hoy se rinde tras 5 intentos en unos 7,5 s, y el pedido solo puede cancelarse con devolución. Las opciones son tres:
  - (a) aceptarlo;
  - (b) un «Reintentar la venta» para el Gerente, que es seguro porque el par sigue congelado;
  - (c) reintentos más largos solo para la venta.
  
  Otra opción más grande es que el pedido pase a «Pagado» al congelar y la venta se aplique después.
- **P-3. Pago confirmado justo después del vencimiento, antes del barrido.** ¿Se retiene el par si la reserva sigue `ACTIVE` y sin barrer (congelar aunque haya pasado `expires_at`), o sigue el camino del pago tardío, como dice hoy el roadmap?
- **P-4. La dirección de entrega.**
  - ¿Quién la escribe: el equipo en el panel (valor inicial) o la clienta en la tienda al elegir «A domicilio»?
  - ¿Se impide marcar «Preparado» sin dirección?
  - ¿Atención la escribe antes de confirmar el pago?
- **P-5. «Entregado» en un pedido a domicilio.** ¿Significa que salió del almacén o que la clienta lo recibió? ¿Hace falta un paso «Enviado»?
- **P-6. Pedidos pagados antes de desplegar `order-delivery`.** ¿Hay pedidos `PAID` reales? Si no los hay, la migración puede marcarlos entregados.
- **P-7. Pedido pagado que no se puede entregar** (par dañado o faltante). ¿El Gerente lo cancela con devolución en el sistema, o se maneja fuera del sistema?
- **P-8. Quién guarda la autoría de cada paso.** ¿Quiere saber quién marcó «preparado» y «entregado», o basta con la hora?
