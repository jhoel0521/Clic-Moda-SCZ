LEÍDO: `instrucciones.md`, la norma de preparación, `proposal.md`, `design.md`, `tasks.md`, las specs `order-refunds`, `order-desk`, `dispatch-board` y `data-retention`. Del código leí `typeorm-orders.repository.ts`, `order.rows.ts`, `visible-state.ts`, los lectores SQL (`sql-order-desk`, `sql-dispatch-board`, `sql-account-orders`, `sql-return-restock`, `sql-order-history`), `retention-conditions.ts` y `sql-retention.repository.ts`. También leí las migraciones `1794900000003` y `1795700000001`, `order-cancel.ts`, `order-confirm.ts`, `enqueue-order-return.use-case.ts`, los dobles en memoria de `orders` y `privacy`, `retention-contract-types.ts`, y los ayudantes `test/orders/orders-sql.ts`, `dispatch-sql.ts`, `test/privacy/retention-sql.ts`, `test/support/db.ts` y `test/support/http.ts`. No pude comprobar nada ejecutando código: solo lectura.

VEREDICTO: D3 y D6 son construibles. Las consultas, los CHECK, la clave de reingreso (61 de 64 caracteres) y el orden de lectura tras el bloqueo funcionan. Pero la reversa puede duplicar devoluciones ya hechas, hay archivos que tocar y no están en las tareas, y dos pruebas existentes se rompen.

### [MAYOR] Revertir y volver a subir vuelve a dejar «Por devolver» lo que ya se devolvió
- Dónde: `design.md:210` (relleno), `design.md:212` (reversa), `design.md:343` (vuelta atrás), `tasks.md:145-147`.
- Qué falla: la reversa borra las dos tablas, incluidas las devoluciones `DONE`. Al subir otra vez, el relleno crea una `RETURN` `DUE` por cada pedido `RETURNED`, sin mirar cuáles ya se pagaron. Una cancelada con pago solo se recrea si su caso de atención sigue abierto. Pero el caso se limpia al registrar (`design.md:123`), así que esas no vuelven.
  - Ejemplo: Atención devolvió Bs 280 por QR al pedido A-0012. Se revierte por un fallo y se vuelve a subir. A-0012 aparece otra vez «Por devolver Bs 280,00» y alguien puede pagar dos veces.
  - `design.md:343` manda anotar solo los códigos de «Por devolver», no los `DONE`.
- Prueba: `design.md:210` rellena «por cada `RETURNED`». `design.md:212` dice «Borra las anotaciones `REFUND_*`, las dos tablas y nada más».
- Arreglo: en `design.md:343` y `docs/operacion.md`, añadir «Antes de revertir se anotan también los números de pedido con devolución `DONE`; al subir de nuevo se quitan con la nota "ya devuelto"». Mejor aún, que el relleno omita pedidos con `REFUND_DONE` en `order_delivery_log` y que la reversa solo borre `REFUND_DUE`, `REFUND_BACK` y `REFUND_VOID`. Hay que comprobar que `delivery-steps.ts` del panel viejo tolera un `kind` desconocido.

### [MAYOR] Dos pruebas existentes se rompen y ninguna tarea las toca
- Dónde: `tasks.md:49` (tarea 2.4) y `tasks.md:31` (tarea 1.4).
- Qué falla:
  1. `test/orders/sql-account-orders.reader.e2e-spec.ts:69` exige `expect(queries[0]).toBe(2)`. La tarea 2.4 agrega «una tercera consulta fija» a `sql-account-orders.reader.ts`, así que esa prueba falla. El archivo no está en 2.4.
  2. `src/orders/application/use-cases/place-order.use-case.spec.ts:191` llama `o.cancel([], now)`. La tarea 1.4 hace que `cancel` reciba `by`, pero solo ajusta las llamadas «en `src/orders/testing/`». Esa prueba no compila.
- Arreglo: añadir ambos archivos. En 2.4: «Modifica `test/orders/sql-account-orders.reader.e2e-spec.ts` (3 consultas fijas)». En 1.4: «Modifica `src/orders/application/use-cases/place-order.use-case.spec.ts` (`cancel` con `by`)».

### [MAYOR] Archivos que hay que tocar y no están en las tareas
- Dónde: tareas 2.2, 2.3 y 2.4.
- Qué falla: los contratos corren «en los dos lados», pero sembrar devoluciones en Postgres exige helpers SQL que no se nombran. El implementador tendría que adivinar dónde van.
  - `test/orders/orders-sql.ts`: aquí está `seedDeskOrder` (`:239`). Falta un `insertRefund` y, para cuentas, `seedAccountOrder` (`:314`).
  - `test/orders/dispatch-sql.ts`: `seedBoardOrder` (`:23`) debe sembrar apartados. `insertReturnCommand` (`:35`) fija la clave `order-return:` y necesita la variante `order-refund:<orderId>:<refundNo>:<lineNo>` para el contrato de `statusOf`.
  - `src/privacy/testing/retention-contract-types.ts`: `SeedOrder` (`:10`) y `SeedAccount` (`:36`) no tienen dónde decir «con devolución `DUE`». Sin eso no se escribe el escenario «Account with money to give back». La tarea 2.4 nombra el arnés, el repositorio y los casos, pero no este archivo.
  - `test/orders/sql-return-restock.e2e-spec.ts`, `src/orders/testing/return-restock.spec.ts` y `account-orders.reader.spec.ts`: los ejecutores de los contratos cuyo mundo cambia.
  - `test/orders/typeorm-orders.e2e-spec.ts` y `src/orders/testing/in-memory-orders.spec.ts`: «súmalo donde corre» (`tasks.md:41`) no los nombra.
  - `test/docs/dbml.e2e-spec.ts`: `tasks.md:37` dice «si hace falta». Es obligatorio: sin añadir `order_refunds` y `order_refund_lines` a `TABLES` (`:8-34`), la prueba no cubre nada del `.dbml` nuevo.
- Arreglo: listar cada uno como `Modifica` en la tarea que corresponde. Cambiar «si hace falta» por «suma `order_refunds` y `order_refund_lines` a `TABLES`».

### [MAYOR] El SQL de la lista y del tablero no está decidido, y hay una trampa de multiplicación de filas
- Dónde: `design.md:132`, `design.md:135`, `tasks.md:45-46`; `order-desk/spec.md:6` y `:42`.
- Qué falla:
  1. `ROWS` (`sql-order-desk.reader.ts:64-78`) ya hace `JOIN order_lines` y `LEFT JOIN stock_reservations` con `json_agg ... GROUP BY`. Si se une `order_refunds` a esa consulta, cada línea se repite por devolución y el `json_agg` duplica líneas y unidades. Con dos devoluciones `DUE`, `totalCents` queda mal.
  2. El grupo `refund` ordena «al revés», pero no dice por qué hora. La spec lo muestra con «una de ayer» frente a «una de hace 3 días». Lo natural es la más antigua `DUE` (`opened_at`), pero también podría leerse `created_at`. El doble en memoria (`orderFor`, `in-memory-order-desk.reader.ts:87`) y SQL pueden divergir y el contrato lo detectaría tarde.
  3. En el tablero, `OPEN` (`sql-dispatch-board.reader.ts:38-56`) usa `JOIN order_lines`. Hay que restar lo apartado por línea y descartar las de 0 pares sin añadir consultas, y el plan no dice cómo.
- Arreglo, en D3:
  - `refundDue` y `refundsDue` salen de subconsultas escalares sobre `order_refunds WHERE status='DUE'`, nunca de un JOIN dentro de `ROWS`. El conteo es `count(DISTINCT order_id)`.
  - El grupo `refund` filtra con `EXISTS (... DUE)` y ordena por `(SELECT min(opened_at) ... DUE) ASC, o.number ASC`.
  - En el tablero, un `LEFT JOIN` a una subconsulta que sume `units` de `order_refund_lines` de devoluciones `kind='PAIRS' AND status<>'VOID'` por `(order_id, line_no)`, con `WHERE ol.units - COALESCE(out.units,0) > 0` y `'units', ol.units - COALESCE(out.units,0)` en el `json_agg`.

### [MAYOR] La «cascada» de D6 no es cierta y su prueba fallaría
- Dónde: `design.md:184` y `:206`, `tasks.md:38`.
- Qué falla: `order_lines` referencia a `orders` con `ON DELETE RESTRICT` (`1794900000003-CreateOrders.ts:61-62`). El borrado por plazo borra primero las líneas y luego el pedido (`sql-retention.repository.ts:46-47`). Con `order_refund_lines` referenciando a `order_lines` sin `ON DELETE`, borrar las líneas de un pedido con apartados falla por FK.
  - Hoy no ocurre, porque un pedido con devolución siempre tiene pago y `DELETABLE` no lo alcanza (`retention-conditions.ts:6-8`, `:24`).
  - Pero la prueba «cascada» de 2.1, copiada de `dispatch-migration.e2e-spec.ts:328-337`, no puede pasar. Un `DELETE FROM orders` con líneas ya choca con ese RESTRICT. Esa prueba existente parece fallar hoy por lo mismo (no comprobado, no corrí nada).
  - El borrado de datos a pedido que viene después también chocaría.
- Arreglo: en D6, `order_refund_lines`: «clave foránea a `order_lines (order_id, line_no)` con `ON DELETE CASCADE`». En 2.1, la prueba de cascada borra primero `order_lines` y luego `orders`, como el repositorio de retención, y comprueba que no queda ninguna fila de las dos tablas nuevas.

### [MENOR] Los CHECK dejan pasar datos que la spec da por rechazados o que el dominio prohíbe
- Dónde: `design.md:196-204`, `design.md:210`.
- Qué falla:
  - No hay `CHECK` de valores sobre `method`. Una `DONE` con `method = 'BTC'` entra.
  - `opened_by` acepta nulo en todas las filas y no solo en las rellenadas (`design.md:210`: «acepta nulo solo por esto»). Nada lo impone.
  - `extra` y `void` piden `IS NOT NULL`, pero `''` pasa. La spec exige nota de 1 a 300 caracteres (`order-refunds/spec.md:104`).
  - D6 dice «monto» en `done` sin aclarar si es `amount_cents` o `returned_cents`.
- Arreglo: en `done`, `"method" IN ('QR','TRANSFER','CASH')`. Añadir `CK_order_refunds_opened_by`: `"opened_by" IS NOT NULL OR "kind" IN ('RETURN','UNUSED')`. Cambiar los `IS NOT NULL` de nota por `length(btrim("note")) > 0` (lo mismo para `void_note`). Aclarar que «monto» es `returned_cents`.

### [MENOR] El relleno de D6 deja decisiones al implementador
- Dónde: `design.md:210`.
- Qué falla:
  - «Por el total» no dice cómo se calcula. Con `LEFT JOIN` o una subconsulta, un pedido sin líneas da total NULL y rompe `amount_cents > 0` y toda la migración. `seedAccountOrder` permite pedidos sin líneas (`orders-sql.ts:328`), así que una prueba de migración los puede crear.
  - La hora de la `UNUSED` es `status_since`, que es el momento de cancelar o rechazar. En una rechazada con pago confirmado después (`order-confirm.ts:66-69`), «hace N días» cuenta desde antes del pago.
  - El historial `REFUND_DUE` queda a nombre de quien confirmó el pago (`payment_claimed_by`), no de quien canceló.
- Arreglo: escribir el SQL del relleno: `INSERT ... SELECT o.id, 1, 'RETURN', 'DUE', SUM(l.units*l.price_cents)::int, ... FROM orders o JOIN order_lines l ON l.order_id=o.id WHERE o.delivery_status='RETURNED' GROUP BY o.id` (el `JOIN` interno omite los pedidos sin líneas). Decir que la hora de la `UNUSED` es `status_since` y que el nombre es el de `payment_claimed_by`.
