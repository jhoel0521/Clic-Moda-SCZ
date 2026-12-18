INFORME: 08-tareas-y-pruebas
LEÍDO: review/ronda-2/instrucciones.md, persona implementation_readiness.md, tasks.md, design.md (entero), specs order-refunds, order-delivery, order-lifecycle, order-desk, dispatch-board, web-checkout y data-retention (enteras); admin-orders, shop-checkout y shop-account-pages (solo los títulos de requisitos y escenarios); consolidated_review_report.md (OR-15, 25, 26, 27, 37) y resolucion.md y comprobacion.md (las líneas de esos cinco). Código leído: order.entity.ts, order-cancel.ts, order-delivery-back.ts, order-reconcile.ts (tipos), cancel-order.use-case.ts, step-back-delivery.use-case.ts, delivery-refusals.ts, describe-staff-order.use-case.ts, return-restock.port.ts, list-orders.use-case.ts, get-order-history.use-case.ts, sql-order-history.reader.ts, public-order.ts, get-public-order.use-case.ts, order.dtos.ts, order-desk.reader.port.ts, order-event.reader.ts, order-events.subscriber.ts, order-lookup.contract.ts, seed-agent-catalog.ts, ActionBar.tsx y delivery-steps.ts (admin). No leí enteras las specs admin-orders, shop-checkout ni shop-account-pages.
CONFIRMADOS: OR-15 (parte de tareas: la 5.2 ya no existe y `Option`/`OptionGroup` están en `apps/admin/src/components/ui/option.tsx`), OR-27 (los cuatro métodos de `Order` y los campos de `OrderRefund` y `RefundLine` están escritos; los textos de los 422 están en 3.1)
A MEDIAS: OR-25 — las rutas «Modifica» existen todas y los «Crea» no existen, pero faltan archivos que cambian y ninguna tarea los nombra (hallazgos 1 y 3). OR-26 — las siete tareas que se pidió partir se partieron, pero 2.5, 1.4 y 3.5 son tan grandes como ellas (hallazgo 4). OR-37 — la capa `[orders: testing]` sigue en 2.4 (hallazgo 5).
VEREDICTO: Rutas y orden se pueden seguir, y «La API compila entera al cerrar 3.6» es verdad. Quedan 3 tareas con archivos sin nombrar o sin prueba en la capa correcta (hallazgos 1 a 3), 3 tareas que pasan de dos horas y 2 detalles menores.

Comprobado sin hallazgo:
- Todo «Modifica» de 1 a 8.1 existe hoy con esa ruta. Todo «Crea» (incluida la migración `1795800000001-AddOrderRefunds.ts`) todavía no existe.
- Ningún archivo está en dos tareas que puedan ir a la vez. 3 y 4.1 no comparten archivos, y 5, 6, 7 y 8 tampoco entre sí ni con la API. Dentro de 1, 2, 3 y 6 el orden es corrido, así que los repetidos no chocan.
- Ninguna tarea necesita algo que crea otra posterior. Las cuatro tramas rotas son ciertas y todo cierra en 3.6. Solo falta una, que va en el hallazgo 6.
- Las firmas de D2 calzan con el código. Hoy `cancel(snapshots, now, salesBlocked = false)` (`order.entity.ts:331-336`) y `cancelChange(props, snapshots, now, salesBlocked = false)` (`order-cancel.ts:34-39`). Meter `by` después de `snapshots` es claro. `openRefund`, `settleRefund`, `reopenRefund` y `voidRefund` siguen el estilo de `stepBack(from, at, by, now)` (`order.entity.ts:355`).
- El ancho de la anotación cabe: `order_delivery_log.detail` es `varchar(340)` (`1795700000001-ExtendOrderDispatch.ts:91`) y `kind` es `varchar(20)` sin `CHECK`.
- Los escenarios nuevos tienen tarea y capa correcta:
  - Los de `key` están en 1.3 y 3.9.
  - «Up again after going back» está en 2.2.
  - «Server time» está en 3.4 y 3.8.
  - «Row read by Dispatch» está en 3.4.
  - «New order» está en 3.5.
  - Los cuatro requisitos copiados de `dispatch-board` (los de `order-delivery`) están en 1.4, 3.1 y 3.4.
  - Los de `admin-orders` quedan en 6.1, 6.4 y 6.5.
- Las 36 tareas llevan «Comprueba». Las 9.x no pasan de dos horas.

### [MAYOR] 3.5 manda sembrar devoluciones en un contrato que no siembra nada
- Viene de: OR-25 (archivos sin nombrar) y OR-31
- Dónde: tasks.md:86 (3.5)
- Qué falla: 3.5 dice que `order-lookup.contract.ts` «siembra un pedido con una devolución `DUE` y otra `DONE`». Pero el contrato solo recibe un `OrderHarness { lookup, hold }` ya armado (`src/agent/testing/order-lookup.contract.ts:10-14`). Los pedidos salen de `test/agent/fixtures/seed-agent-catalog.ts:86-105`, que usa los casos de uso, y de `FixtureOrderLookup` con `CATALOG_ORDERS` (`fixture-tools.ts:134-135`). Ninguno de esos archivos está en una tarea. Quien lo construye solo cambia `FORBIDDEN_KEYS`. El escenario «Public answers and events» dice que «la consulta del agente no trae `refunds`»; sin el pedido sembrado, ese escenario no se prueba contra Postgres.
- Prueba: `test/agent/lookups.e2e-spec.ts:44-66` arma el mundo con `seedAgentCatalog`; la 3.5 solo nombra el contrato.
- Arreglo: en 3.5, sumar `test/agent/fixtures/seed-agent-catalog.ts` y `test/agent/lookups.e2e-spec.ts`, con «el pedido `A-0002` queda con una `DUE` y una `DONE` sembradas con `insertRefund`». Si no se quiere, quitar la frase «siembra…» y dejar solo las claves prohibidas.

### [MAYOR] El grupo `refund` se prueba solo en el lector; la lista no lo deja pasar
- Viene de: OR-37 (escenario sin tarea en la capa correcta)
- Dónde: tasks.md:81-83 (3.4) y :55 (2.5)
- Qué falla: `list-orders.use-case.ts:29` fija `GROUPS = ['awaiting','attention','paid','all']` y `:77` responde 422 «El grupo no existe» a cualquier otro. 3.4 pide `refundsDue`, `refundDue` y `serverNow`, pero no dice sumar `'refund'`. DK «Refund group» está solo en 2.5, a nivel del lector. Quien haga 3.4 deja `GET /orders?group=refund` en 422 y la pestaña «Por devolver» de 6.6 no abre. Ninguna prueba de 3.4 ni 3.8 lo pide.
- Prueba: `list-orders.use-case.ts:29,77`; DK «Staff list orders by group» (spec order-desk).
- Arreglo: en 3.4, sumar «`GROUPS` suma `refund`». En «Comprueba», sumar DK «Staff list orders by group» («Refund group» y «Unknown group») en el caso de uso. En 3.8, sumar `?group=refund` en `orders-list-api.e2e-spec.ts` (orden más viejo primero, `total` 2).

### [MAYOR] Cancelar con nombre: no hay prueba de quién cancela y quedan seis llamadores sin `by`
- Viene de: OR-25 y OR-27
- Dónde: tasks.md:85-87 (3.5), :31-33 (1.4)
- Qué falla: el escenario «Cancelled after a late payment» dice «a nombre de quien lo canceló». Solo lo prueba el dominio en 1.4. 3.5 («Cancelar con nombre») no tiene una prueba de que el caso de uso pase `command.by` y de que el controlador pase el id del usuario. Si se omite, `opened_by` queda nulo y el `CHECK` lo deja pasar para `UNUSED` (D6). 3.5 manda «`CancelOrderCommand.by`», pero no nombra a los demás que llaman a `CancelOrderUseCase.execute({ orderId })`:
  - `cancel-get-order.use-case.spec.ts:38`. Es el spec real de `cancel-order.use-case.ts`, y no se llama como «sus `.spec.ts`».
  - `test/orders/order-cancel-held.e2e-spec.ts:224`, `order-flow.e2e-spec.ts:98` y `:118`, `order-preclose.e2e-spec.ts:67`, `order-reconcile-first.e2e-spec.ts:31` y `test/support/orders.ts:55`.
  Si `by` es obligatorio, esos archivos no compilan. No comprobado: si `oxlint --type-aware` o vitest tipan estos archivos (`package.json:20`). Si no tipan, corren sin `by` y crean devoluciones `UNUSED` sin persona sin que nada falle.
- Prueba: `cancel-order.use-case.ts:42`; los llamadores de arriba.
- Arreglo: en 3.5, nombrar `cancel-get-order.use-case.spec.ts`, los cinco e2e y `test/support/orders.ts` («pasan `by`»), y en «Comprueba» sumar OR «A payment on a closed order is due back» («Cancelled after a late payment»): la `UNUSED` queda a nombre de quien canceló, en el caso de uso, y en 3.7 por la ruta.

### [MAYOR] Tres tareas pasan claramente de dos horas
- Viene de: OR-26
- Dónde: tasks.md:53-55 (2.5), :31-33 (1.4), :85-87 (3.5); `openspec/config.yaml:67`
- Qué falla: la regla es «tareas de máximo 2 horas», y ronda 1 pidió partir tareas de 5 a 11 archivos.
  - 2.5 toca unos 13 archivos: el puerto, dos lectores SQL (subconsultas, grupo nuevo y resta de unidades del tablero), dos dobles, dos contratos, dos specs, dos e2e y `dispatch-sql.ts`.
  - 1.4 toca unos 12: 5 archivos de dominio, 5 specs, 2 specs de casos de uso y las llamadas de `testing/`, con ocho grupos de escenarios.
  - 3.5 toca unos 14 archivos de casos de uso, DTOs, specs y el contrato del agente.
  Cualquiera de las tres es tan grande como las siete que se partieron.
- Prueba: las listas de archivos de cada tarea.
- Arreglo: partir 2.5 en 2.5a (lista: puerto, lector SQL, doble, contrato y e2e de DK) y 2.5b (tablero: lector, doble, contrato, e2e y `seedBoardOrder`); 1.4 en 1.4a (`order-return` y `order-confirm`) y 1.4b (`order-cancel`, `order-delivery-back` y `cancel` con `by`); 3.5 en 3.5a (cancelar con nombre) y 3.5b (vista pública y claves prohibidas). Cada mitad con su «Comprueba».

### [MENOR] `[orders: testing]` no es una capa
- Viene de: OR-37
- Dónde: tasks.md:49 (2.4), y `testing` agregado a las etiquetas de 2.5, 2.6 y 2.7
- Qué falla: `openspec/config.yaml:69` pide domain, application, infrastructure o shared. OR-37 corrigió 3.6 y 3.7, pero la 2.4 tiene la misma etiqueta que se descartó.
- Prueba: `openspec/config.yaml:69`.
- Arreglo: 2.4 `[orders: infrastructure]` (los dobles y el contrato prueban el repositorio); en 2.5, 2.6 y 2.7 quitar `testing` de la lista.

### [MENOR] Tres detalles de 1.4, 3.4 y 6.4: la lista de rotos, un archivo sin cambio y un archivo sin nombrar
- Viene de: arreglo nuevo
- Dónde: tasks.md:10, :81-83, :131-133
- Qué falla:
  - La lista de rotos de la línea 10 no incluye `step-back-delivery.use-case.ts:62-71`. Su `apply` devuelve `'DONE' | 'SAME' | DeliveryRefusal`, y 1.4 le suma `REFUND_CONFLICT` a `StepBackResult`. Queda roto de 1.4 a 3.1. Quien lo ve y no lo encuentra en la lista, por la regla de la línea 14, se detiene.
  - 3.4 manda «Modifica `get-order-history.use-case.ts`», pero no hay cambio que hacer: Atención ya lee un pedido no `PAID` (`get-order-history.use-case.ts:21-26`) y `OrderHistoryItem.kind` ya sale de `DeliveryLogKind`. Solo cambia su spec.
  - En 6.4, «Volver a… no se ofrece» queda sin archivo. El botón sale de `backAction` en `lib/delivery-steps.ts:169`, que usan `OrderPage.tsx:198-202`, `useOrderActions.ts:439` y `despacho/step-actions.ts:114`. `EndActions` solo tiene «Cerrar con devolución» y «Cancelar pedido» (`ActionBar.tsx:91-109`). Ni `delivery-steps.ts` ni su test están en 6.4.
- Prueba: los archivos de arriba.
- Arreglo: línea 10, sumar «`step-back-delivery.use-case.ts`, de 1.4 a 3.1». 3.4, cambiar «Modifica … `get-order-history.use-case.ts`» por «su `.spec.ts` prueba la devolución de un pedido `CANCELLED`; el caso de uso no cambia». 6.4, sumar `src/lib/delivery-steps.ts` y su test: «`backAction` devuelve null con una devolución `PAIRS` viva y `afterDelivery`».
