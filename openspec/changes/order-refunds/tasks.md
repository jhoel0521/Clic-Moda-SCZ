# Tasks

## Cómo se ejecutan

- **Antes de empezar.** El código de `dispatch-board` está completo; este cambio se escribe encima.
- **Dónde.** En los grupos 1 a 4 las rutas van desde `services/api/`; en el 5 y el 6, desde `apps/admin/`; en el 7, desde `apps/shop/`; en el resto, desde la raíz. D1 a D9 son secciones de `design.md`.
- **Escenarios.** Se citan por el nombre de su requisito y su spec: OR (`order-refunds`), OD (`order-delivery`), OL (`order-lifecycle`), DK (`order-desk`), DB (`dispatch-board`), AO (`admin-orders`), WC (`web-checkout`), SC (`shop-checkout`), SAP (`shop-account-pages`) y DR (`data-retention`). Citar un requisito es probar todos sus escenarios, salvo los que la tarea manda a otra; cada prueba lleva el nombre del suyo.
- **Una sola prueba al final.** Quien hace una tarea escribe el código y sus pruebas, pero no las corre ni hace commits. «Comprueba» dice qué prueba demuestra la tarea; todas se corren juntas en 9.1.
- **Orden.** La API va en orden: 1, 2 y 3. El 4 puede ir a la vez que el 3. El panel (5 y 6, en orden), la tienda (7) y los documentos (8) no comparten archivos con la API ni entre sí, y pueden ir a la vez. El 9 va al final y lo hace quien coordina.
- **La API compila entera al cerrar 3.7.** Hasta entonces quedan rotos, y no es un choque: lo que guarda y lee pedidos, de 1.1 a 2.4; `cancel-order.use-case.ts`, de 1.5 a 3.5; `step-back-delivery.use-case.ts`, de 1.5 a 3.1; `orders.controller.ts`, de 3.5 a 3.7; y `describe-staff-order.use-case.ts`, de 2.7 a 3.3.
- **El contrato entre la API y las pantallas** es la tabla de D4. El panel y la tienda se escriben con ella, sin esperar a la API.
- **Lint.** Máximo 25 líneas por función, también en pruebas. `domain` no importa frameworks y `application` solo `@nestjs/common`.
- **Pantallas.** Antes de tocar HTML, CSS o JavaScript de cliente: skill `modern-web-guidance` y `.ux/standard/`, en especial «Armonía primero» y «Página o ventana» de `components.md`. Los textos van tal cual están en las specs y en D7 y D8.
- **Si una tarea choca con el código o con `design.md`,** quien la hace se detiene e informa.

## 1. API: las reglas

- [x] 1.1 [orders: domain] Valores, datos y cuentas (D2).
  - Crea en `src/orders/domain/`: `value-objects/refund-values.ts` y `entities/order-refund.ts`, con su `.spec.ts`. Modifica `entities/order.entity.ts` (`refunds` en `OrderProps`, vacía al crear y copiada en `copyProps`), `value-objects/order-values.ts` (los cuatro `kind` del historial), `errors/order.errors.ts` y `src/orders/testing/order-builders.ts`.
  - `OrderRefund` lleva las claves de «Pedido del personal» de D4 más `lastKey`; `RefundLine` es `{ lineNo, units, restock }`.
  - Comprueba: `order-refund.spec.ts` con `unitsOut`, `unitsLeft` y `pairsCents` sin devoluciones, con una línea de 2 pares y 1 apartado, y con una `VOID`, que no cuenta; `refundDetail` con una nota de 300 caracteres cabe en 340.

- [x] 1.2 [orders: domain] Abrir (D2).
  - Crea `entities/order-refund-open.ts` con su `.spec.ts`, y `openRefund(input, by, now)` en `Order`. Modifica `events/order-events.ts` (`order.pairs_returned`) y `events/order-events.spec.ts`.
  - Comprueba: OR «A pair can be given back without closing the order», «An undelivered order keeps at least one pair», «Opening a refund twice leaves one» y «Money can be given back for another reason», menos «Rest of a refund sent in two parts», que va en 1.3. El evento sale solo con líneas de `restock` y no lleva datos personales.

- [x] 1.3 [orders: domain] Registrar, corregir y quitar (D2).
  - Crea `entities/order-refund-settle.ts` con su `.spec.ts`, y `settleRefund(no, input, by, now)`, `reopenRefund(no, at, by, now)` y `voidRefund(no, input, by, now)` en `Order`.
  - Comprueba: OR «A refund is registered once the money was sent», «Two people never register the same refund unnoticed», «A wrong registration goes back to due», «A refund has its own state» («Paid order with a refund»), «A refund without money to give back is voided», «Voiding a pair refund gives the pair back to the order» y «Money can be given back for another reason» («Rest of a refund sent in two parts»); OL «Attention and expire reasons are cleared» («Case closed by its refund», «Another case stays open» y «Another refund leaves the case open»), sin otro evento al corregir. Corregir conserva `lastKey`.

- [x] 1.4 [orders: domain] Cerrar y confirmar abren una devolución sola (D2).
  - Modifica `entities/order-return.ts` y `entities/order-confirm.ts`, con sus `.spec.ts`, y `src/orders/application/use-cases/confirm-payment.use-case.spec.ts`.
  - Comprueba: OR «Closing with a return leaves the money due» y «A payment on a closed order is due back» («Payment of a rejected order», «Payment confirmed again after the refund» y «Payment confirmed after the refund was removed»); OL «Confirming the payment in other states»; OD «A paid order that cannot be delivered is closed with a return» («One of the two pairs was already taken out» y «Line already taken out») y «Returned pairs go back to stock once» («One of the two pairs was already taken out»: el evento lleva los pares que quedaban).

- [x] 1.5 [orders: domain] Cancelar y volver un paso (D2).
  - Modifica `entities/order-cancel.ts`, `entities/order-delivery-back.ts` y `entities/order.entity.ts` (`cancel`), con sus `.spec.ts`. `cancel` pasa a `cancel(snapshots, by, now, salesBlocked)`: ajusta sus llamadas en `src/orders/testing/` y en `src/orders/application/use-cases/place-order.use-case.spec.ts`. `StepBackResult` suma `REFUND_CONFLICT`: `step-back-delivery.use-case.ts` queda roto hasta 3.1.
  - Comprueba: OR «A payment on a closed order is due back» («Cancelled after a late payment», «Cancelled without a payment» y «Expired order that can still be revived»); OD «A step goes back one at a time» («Delivered with a returned pair» y «Pair taken out before the delivery»).

## 2. API: los datos

- [x] 2.1 [shared: infrastructure] Migración y su documento (D6).
  - Crea `src/shared/infrastructure/database/migrations/1795800000001-AddOrderRefunds.ts`. Modifica `docs/database.dbml` (en la raíz) y `test/docs/dbml.e2e-spec.ts` (suma `order_refunds` y `order_refund_lines` a `TABLES`).
  - Comprueba: `dbml.e2e-spec.ts` compara las columnas de las dos tablas nuevas con el documento.

- [x] 2.2 [shared: infrastructure] La prueba de la migración (D6).
  - Crea `test/orders/refunds-migration.e2e-spec.ts`.
  - Comprueba: OR «Orders closed before this change owe their money» y «A refund has its own state» («The database keeps the rule»), con un caso por cada regla de D6; borrar las líneas y después el pedido, como el borrado por plazo, no deja filas en las dos tablas nuevas; deshacer la migración borra las anotaciones `REFUND_*` y deja las demás.

- [x] 2.3 [orders: infrastructure] Guardar y leer en la base (D3).
  - Modifica en `src/orders/infrastructure/persistence/`: `typeorm-orders.repository.ts` (los dos caminos que arman un pedido, y el guardado), `order.rows.ts` y `visible-state.ts` con su `.spec.ts`.
  - Comprueba: `visible-state.spec.ts`, que cambia al abrir, registrar y quitar.

- [x] 2.4 [orders: infrastructure] Los dobles y el contrato de guardar (D3).
  - Modifica en `src/orders/testing/`: `in-memory-orders.repository.ts` e `in-memory-orders-store.ts`. Crea `testing/orders-refunds-repository.contract.ts` y súmalo a `src/orders/testing/in-memory-orders.spec.ts` y a `test/orders/typeorm-orders.e2e-spec.ts`. `test/orders/orders-sql.ts` suma `insertRefund`.
  - Comprueba: el contrato en los dos lados: abrir, registrar, corregir, quitar y volver a leer, con su `lastKey`; dos devoluciones de una línea; repetir la creación de un pedido con devoluciones las trae.

- [x] 2.5 [orders: domain, infrastructure] La lista (D3).
  - Modifica `domain/order-desk.reader.port.ts`, `persistence/sql-order-desk.reader.ts`, su doble en memoria y su contrato en `testing/`, `src/orders/testing/order-desk.reader.spec.ts` y `test/orders/sql-order-desk.reader.e2e-spec.ts`.
  - Comprueba: el contrato en los dos lados con DK «Staff list orders by group» («Refund group») y «Each listed order says what it owes» («Row with money due» y «Row without money due»), y el número de `refundsDue` con dos devoluciones en un pedido. Un pedido con dos líneas y dos devoluciones trae cada línea una sola vez.

- [x] 2.6 [orders: infrastructure] El tablero (D3).
  - Modifica `persistence/sql-dispatch-board.reader.ts`, su doble en memoria y su contrato en `testing/`, `src/orders/testing/dispatch-board.reader.spec.ts`, `test/orders/sql-dispatch-board.reader.e2e-spec.ts` y `test/orders/dispatch-sql.ts` (`seedBoardOrder` con pares apartados).
  - Comprueba: el contrato en los dos lados con DB «The board shows only the pairs that leave». El tablero sigue en dos consultas fijas.

- [x] 2.7 [orders: application, infrastructure] El estado de cada ingreso (D3, D5).
  - Modifica `application/ports/return-restock.port.ts`, `persistence/sql-return-restock.ts`, su doble y su contrato en `testing/`, `src/orders/testing/return-restock.spec.ts`, `test/orders/sql-return-restock.e2e-spec.ts` y `test/orders/dispatch-sql.ts` (`insertReturnCommand` con la clave `order-refund:`).
  - Comprueba: el contrato en los dos lados; un cierre y dos devoluciones de la misma línea traen cada uno su estado, en el orden en que se pidieron.

- [x] 2.8 [privacy: infrastructure] Retención (D6).
  - Modifica `src/privacy/infrastructure/persistence/retention-conditions.ts`, y `src/privacy/testing/in-memory-retention.harness.ts`, `in-memory-retention.repository.ts`, `retention-people.cases.ts`, `retention-contract-types.ts` (sembrar una devolución `DUE`) y `test/privacy/retention-sql.ts`.
  - Comprueba: DR «An idle account is deleted when its term ends» («Account with money to give back»), en los dos lados.

## 3. API: acciones y rutas

- [x] 3.1 [orders: application] Abrir y registrar (D4).
  - Crea `application/dtos/refund.dtos.ts`, `use-cases/open-refund.use-case.ts` y `use-cases/settle-refund.use-case.ts`, con sus `.spec.ts`. Modifica `support/delivery-refusals.ts` (`DeliveryRefusal` suma `REFUND_NOT_FOUND` y `REFUND_CONFLICT`, que lanzan `ORDER_REFUND_NOT_FOUND` y `ORDER_REFUND_CONFLICT`) y `use-cases/step-back-delivery.use-case.ts` con su `.spec.ts`.
  - Textos de los 422: `lines`, «Elige pares que sigan en el pedido.»; `amountCents`, al registrar, «Escribe un monto entre Bs 0,01 y lo que se debe.», y al abrir, «Escribe un monto entre Bs 0,01 y Bs 20.000,00.»; `note`, «Escribe por qué, en 300 letras o menos.»; `method`, «Elige cómo lo devolviste.»; `kind`, «Elige un motivo.»; `at`, `key` y `no`, «Recarga la página y prueba otra vez.»
  - Comprueba: todos los campos inválidos salen en un solo 422 (OR «Missing data», «Invalid pairs», «More than due» y «Less without a reason»); `kind` `RETURN` o `UNUSED`, una `key` que no es uuid y un monto con decimales son 422 en su campo; un 404 por cada código, y un id sin forma de uuid no llega al repositorio; OD «A step goes back one at a time» («Delivered with a returned pair») responde `ORDER_REFUND_CONFLICT`.

- [x] 3.2 [orders: application] Corregir y quitar (D4).
  - Crea `use-cases/reopen-refund.use-case.ts` y `use-cases/void-refund.use-case.ts`, con sus `.spec.ts`. Usan los textos de 3.1.
  - Comprueba: `at` sin desfase es 422; un número que no existe, 404 `ORDER_REFUND_NOT_FOUND`; OR «Late correction», «Already due», «Without a reason» y «Removal retried after a correction».

- [x] 3.3 [orders: application] El pedido que ve el personal (D4).
  - Modifica `dtos/order.dtos.ts` (`refunds` en `OrderDispatchData`), `support/dispatch-data.ts`, `use-cases/get-order-contact.use-case.ts`, `support/staff-order-view.ts` (`outUnits` en cada línea) y `use-cases/describe-staff-order.use-case.ts`, con sus `.spec.ts`.
  - `restockOf` arma `refs` con las líneas del cierre (`refundNo` null) y las de cada `PAIRS` con `restock` de `dispatch.refunds`, y pone cada `state` en su línea.
  - Comprueba: OR «Staff responses carry the refunds»; `lastKey` no sale en la respuesta.

- [x] 3.4 [orders: application] La lista y el historial (D4).
  - Modifica `dtos/desk.dtos.ts` y `use-cases/list-orders.use-case.ts` (`GROUPS` suma `refund`; `refundsDue`, `refundDue` y `serverNow`), con sus `.spec.ts`. `get-order-history.use-case.ts` no cambia: su `.spec.ts` prueba el historial de un pedido `CANCELLED` con devolución.
  - Comprueba: DK «Staff list orders by group» («Refund group» y «Unknown group») en el caso de uso; DK «The list says how many orders owe money» y «Each listed order says what it owes» («Row read by Dispatch»); OD «Each order keeps its delivery history» («Refund registered and corrected» y «History of a cancelled order»).

- [x] 3.5 [orders: application] Cancelar con nombre (D4).
  - Modifica `use-cases/cancel-order.use-case.ts`, `dtos/order.dtos.ts` (`CancelOrderCommand.by`, obligatorio), `use-cases/cancel-get-order.use-case.spec.ts`, `test/support/orders.ts`, `test/orders/order-flow.e2e-spec.ts`, `test/orders/order-preclose.e2e-spec.ts`, `test/orders/order-cancel-held.e2e-spec.ts` y `test/orders/order-reconcile-first.e2e-spec.ts` (pasan `by`). `test/orders/orders-wiring.e2e-spec.ts` no cambia: solo nombra la clase.
  - Comprueba: OR «A payment on a closed order is due back» («Cancelled after a late payment») en `cancel-get-order.use-case.spec.ts`: la `UNUSED` queda a nombre de `by`.

- [x] 3.6 [orders: application] Lo que ve la clienta (D4).
  - Modifica `dtos/public-order.dtos.ts` (`PublicOrderView`), `dtos/web-order.dtos.ts`, `support/public-order.ts`, `use-cases/get-public-order.use-case.ts` y `use-cases/place-web-order.use-case.ts`, con sus `.spec.ts`; `use-cases/order-results-whitelist.spec.ts`; `src/agent/testing/order-lookup.contract.ts` (las claves prohibidas de D4; `privacyCases` lee también `find('A-0002', OTHER.phone)` y `list(OTHER.phone)`) y `test/agent/lookups.e2e-spec.ts` (después de `seedAgentCatalog`, siembra en `A-0002` una devolución `EXTRA` `DUE` y otra `EXTRA` `DONE` con `insertRefund` de `test/orders/orders-sql.ts`).
  - Comprueba: WC «The public order view carries no personal data» («Refund in the public view» y «New order») y OR «Refund notes never leave the staff routes». La lista de la cuenta sigue sin `refunds`.

- [x] 3.7 [orders: infrastructure] Controlador y cuerpos (D4).
  - Crea `http/order-refunds.controller.ts`. Modifica `http/orders.dto.ts` con su `.spec.ts`, `http/orders.controller.ts` (quién cancela), `http/public-orders.controller.ts` (devuelve `PublicOrderView`) y `orders.module.ts`.
  - Comprueba: `orders.dto.spec.ts`: un cuerpo vacío y una línea sin `units` pasan la forma, y los rechaza el caso de uso con 422; un monto en texto es 400.

- [x] 3.8 [orders: infrastructure] Las rutas nuevas de punta a punta.
  - Crea `test/orders/orders-refunds-api.e2e-spec.ts`. Suma las cuatro rutas a las tablas por rol, id inexistente e id sin forma de uuid de `orders-dispatch-routes-api.e2e-spec.ts`.
  - Comprueba: OL «Order routes are restricted by role»; el recorrido entero de un cierre (abrir, registrar, corregir, registrar) con su historial; OR «Retry after it was voided» y «Second payment on a cancelled order»; la `UNUSED` de un pedido cancelado por la ruta queda a nombre de quien llamó.

- [x] 3.9 [orders: infrastructure] Las rutas que ya existían.
  - Modifica `test/orders/orders-list-api.e2e-spec.ts`, `orders-read-api.e2e-spec.ts`, `public-orders-api.e2e-spec.ts` y `order-live-notices.e2e-spec.ts`.
  - Comprueba: la lista trae `refundsDue`, `refundDue` y `serverNow`, y `?group=refund` responde 200 con el pedido más viejo primero; la vista pública, `refunds` sin las `VOID`; registrar una devolución avisa a la página abierta.

- [x] 3.10 [orders: infrastructure] Concurrencia.
  - Crea `test/orders/orders-refunds-concurrency.e2e-spec.ts`: 20 rondas de cada par a la vez sobre el mismo pedido: registrar con registrar (dos personas), registrar desde dos teléfonos de la misma cuenta, abrir con abrir, abrir `PAIRS` con cerrar, abrir `PAIRS` con «listo», registrar con corregir, y corregir con quitar.
  - Comprueba: OR «Both gave the money back», «Same account on two phones» y «Two people at once»; nunca quedan dos devoluciones con los mismos pares ni un pedido sin entregar y sin pares; una sola anotación y un solo evento por cambio real.

## 4. API: los pares que vuelven

- [x] 4.1 [inventory: application, infrastructure] El ingreso y el evento (D5).
  - Modifica `src/inventory/application/use-cases/enqueue-order-return.use-case.ts`, `src/inventory/infrastructure/events/order-event.reader.ts` (`refundNo`, que puede faltar) y `order-events.subscriber.ts`, con sus `.spec.ts`, y `test/inventory/order-events-subscriber.e2e-spec.ts`.
  - Comprueba: OR «Given-back pairs return to stock once», publicando `OrderPairsReturned` con `EventOutbox.publish`; la clave más larga posible cabe en 64 caracteres; un `order.returned` guardado antes de este cambio, sin `refundNo`, se lee y conserva su clave de hoy.

## 5. Panel: la base

- [x] 5.1 Tipos y textos (D4, D7).
  - Crea `src/lib/refunds.ts` con su `.test.ts`. Modifica `src/lib/orders.ts` (grupo `devolver`, tipos, `serverNow`, `refunds: []` en `normalizeOrder`) y `src/lib/delivery-steps.ts` (los cuatro `kind` y `afterDelivery` en `StepSubject`, D7), con sus `.test.ts`, y `src/components/pedidos/order-fixtures.ts`.
  - Comprueba: `refunds.test.ts` con `parseMoney`: «250,50» y «250.50» dan 25050; «1.250,00», «1250,00» y «1.250» dan 125000; letras, «250,505» y «1,250» no valen. `unitsLeft` con 1 de 2 pares apartado. AO «Opened late at night» y «Phone clock is wrong». El historial de cada `kind`, con nota y sin ella. `backAction` es null en un entregado con una `PAIRS` viva de después de la entrega, y no lo es con una de antes.

## 6. Panel: las pantallas

- [x] 6.1 El bloque «Devolución» (D7).
  - Crea `src/components/pedidos/RefundSection.tsx` con su `.test.tsx`: recibe `onRegister`, `onReopen`, `onVoid` y `failure` (D7). Modifica `OrderPage.tsx` y `useOrderActions.ts` (corregir; el `Scope` `refund` y `Call.refund`; los textos de 409 de D7, elegidos por la acción, el `code` y el estado de la devolución releída; y el historial también en un pedido con devoluciones), con sus pruebas.
  - Comprueba: AO «The order page has a refund block», «A refund can be corrected or removed» («Correct the method», «Removed the only refund», «Removed refund with the case open» y «Only refund was a pair»), «What each role sees on the Orders screen» y «Each order has its own page». `RefundSection.test.tsx`: un fallo de «Corregir» se ve en el bloque. `useOrderActions.test.ts`, un caso por cada fila de la tabla de 409 de D7, con su acción, su código y el estado releído.

- [x] 6.2 El par apartado y el historial (D7).
  - Modifica `OrderSummary.tsx` (el par apartado y su importe), `RestockNote.tsx` (`pairsBack` y `backText` con `unitsLeft`, también en un pedido que no está `RETURNED`) y `OrderHistory.tsx`, y crea `OrderSummary.test.tsx`, `RestockNote.test.tsx` y `OrderHistory.test.tsx`.
  - Comprueba: un par apartado dice «No sale: va con devolución» y no suma al importe; AO «Returned after delivery» dice «Devuelto» y si volvió a Inventario; el historial muestra cada `kind` de devolución con su monto, su medio y su nota.

- [x] 6.3 Registrar y quitar (D7).
  - Crea `RefundDialog.tsx` y `VoidRefundDialog.tsx`, con sus pruebas. Modifica `RefundSection.tsx` (monta las dos hojas) y `useOrderActions.ts` (las llamadas `done` y `void`, con la `key` que cada hoja fija al abrirse).
  - Comprueba: AO «A refund is registered from the page» y «A refund can be corrected or removed» («Remove without a reason», «Pair already back on sale», «Pair still being added», «Pair not added» y «Already given back»). Un reintento repite la misma `key`; una hoja que se abre de nuevo trae otra. Un 409 cierra la hoja y el texto sale en la página.

- [x] 6.4 Anotar dinero por devolver (D7).
  - Crea `OpenRefundDialog.tsx` con su prueba. Modifica `ActionBar.tsx` (`EndActions`), `OrderPage.tsx` y `useOrderActions.ts` (la llamada de abrir, con el `no` fijado al abrir la hoja). «Volver a…» no se ofrece en un entregado con un par devuelto tras la entrega: sale de `backAction`, hecho en 5.1.
  - Comprueba: AO «Money is given back without closing the order», «The page keeps one main action within reach» y «A delivery step is marked from the order page».

- [x] 6.5 El cierre (D7).
  - Modifica `ReturnDialog.tsx` y su prueba (`moneyText` y `MONEY_HINT`, `WARNING`, `ON_THE_ROAD` y solo los pares que quedan) y `useOrderActions.ts` (`returnedSummary` con `unitsLeft`, y los 409 del cierre).
  - Comprueba: AO «A paid order is closed from the page», con «Money warning» y «Close from the road». `grep -rn "a su favor\|otra compra\|resuelve a mano" src` no encuentra nada.

- [x] 6.6 La lista (D7).
  - Modifica `OrdersBoard.tsx` y su prueba: pestaña, número, orden y lo que debe cada fila, con `serverNow`.
  - Comprueba: AO «The refunds tab shows whose money is pending» y «The Orders screen opens on orders awaiting payment».

- [x] 6.7 En el navegador.
  - Modifica `e2e/pedidos.spec.ts`, `e2e/despacho.spec.ts`, `e2e/permisos.spec.ts` y `e2e/support/order-page.ts`.
  - Comprueba: un cierre que se registra y sale de «Por devolver»; un par apartado que desaparece del tablero; AO «Small phone», «Closed order» y «Two refunds at once» a 360 px, en iPhone 15 (WebKit, 393 px) y en computadora.

## 7. Tienda

- [x] 7.1 Los textos y el estado (D8).
  - Modifica `src/lib/order-status.ts`, `src/lib/orders.ts` y `src/components/OrderStatusBlock.astro`, sus pruebas (`src/lib/order-status.test.ts` y `src/lib/orders.test.ts`) y `src/test/api-stub.ts` (sirve `refunds`). `src/pages/cuenta/pedidos.astro` no cambia: usa solo `title`.
  - Comprueba: SC «The order page explains each state», «The order page says where her money is» y «A partial refund is told next to the delivery step»; `isFinalOrder` es falso con una `DUE`. `grep -rn "a tu favor" src` no encuentra nada.

- [x] 7.2 La página y el navegador (D8).
  - Modifica `src/pages/pedido/[id].astro`, `src/pages/order-page.test.ts`, `e2e/live-order-status.spec.ts` y `e2e/support/orders.ts`.
  - Comprueba: SC «The order page refreshes itself» («Refresh stops on a final state» y «Money given back with the page open») y SC «The order page says whether it is up to date» («Delivered order»).

- [x] 7.3 Privacidad.
  - Modifica `src/pages/privacidad.astro` y `src/pages/privacy.test.ts`. En «Qué guardamos», una viñeta nueva: «Si te devolvemos dinero: cuánto, cuándo, por qué medio y una nota del equipo. Queda con el pedido.» En el plazo de la cuenta sin uso: «…y no tienes un pedido en curso ni dinero por devolver, la borramos.» En el enlace del pedido: «…puede ver qué se pidió, en qué estado está y, si se te devolvió dinero, cuánto y cuándo, sin nombre…»
  - Comprueba: SAP «The privacy page names the refund data».

## 8. Documentos

- [x] 8.1 Arquitectura, operación y hoja de ruta.
  - Modifica `services/api/ARCHITECTURE.md` (las devoluciones y `order.pairs_returned`), `docs/operacion.md` y `openspec/ROADMAP.md` (la parte 2 ya no ofrece nota a favor).
  - En `docs/operacion.md`: una migración más en la vuelta atrás, qué anotar antes y qué hacer al volver a subir, como en «Migration Plan» de `design.md`; revisar «Por devolver» justo después de publicar, como en el paso 3 de «Migration Plan»: los rechazados ya devueltos se registran, con el monto, el medio y la nota «Devuelto antes del cambio, el <fecha>», y los cancelados se quitan con «Ya devuelto antes del cambio»; y, en «Despacho», cómo devolver dinero y apartar un par, en media página.
  - Comprueba: OR «Money is always given back as money», con 6.5 y 7.1; cada comando de `docs/operacion.md` que cambió corre en 9.2.

## 9. Cierre (quien coordina)

- [x] 9.1 Correr todo una vez, todo en 0. Arreglar lo que falle.
  - `pnpm check:full`, con la tienda construida con `SITE_URL=https://tienda.example.bo`. Se puede hacer junto con 11.1 de `dispatch-board`.

- [ ] 9.2 Probar en el stack local, sin borrar datos.
  - Antes: copia de la base. Comprueba, con la página de la clienta abierta al lado: un cierre que se registra; un pedido de dos pares que sale con uno; un par devuelto después de la entrega que sube el stock en 1; un pedido vencido con pago que se cancela; registrar desde dos pestañas la misma devolución, que avisa en la segunda; y los cancelados y rechazados con pago de antes en «Por devolver».
  - Ensaya la vuelta atrás: un `migration:revert`, abrir «Pedidos» y la tienda con la versión anterior, y volver a la nueva.

- [ ] 9.3 Revisión de pantallas.
  - Capturas de «Por devolver» (con filas y vacía), el bloque en sus estados (por devolver, devuelto, devuelto con menos, quitado, dos a la vez) y las tres ventanas, con una línea de 2 pares en la de anotar, a 360 px en Chromium, en iPhone 15 (WebKit, 393 px) y a 1280 px, con nombres largos y montos de cuatro cifras. Mirarlas una por una.
  - A mano, en un iPhone y un Android del equipo: el teclado numérico del monto sin tapar el botón.
  - `ux-check` sobre lo cambiado, con 0 hallazgos, e informe en `.ux/reports/order-refunds.md`.

## Workflow follow-up

- Guardar en la rama local `dev`. Sin subir ni abrir PR hasta que el dueño lo pida.
- Archivar después de `live-order`, `long-sessions` y `dispatch-board`, en ese orden.
- Publicar junto con `dispatch-board`.
