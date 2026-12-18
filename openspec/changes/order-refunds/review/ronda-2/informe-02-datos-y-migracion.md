INFORME: 02-datos-y-migracion
LEÍDO: `review/ronda-2/instrucciones.md`; `proposal.md`, `design.md` y `tasks.md` enteros; las specs `order-refunds`, `order-desk`, `dispatch-board` y `data-retention`; en `ronda-1`, el texto de OR-03, OR-13, OR-14 y OR-29 y su fila en `comprobacion.md`. Código: `1794900000003-CreateOrders.ts`, `1795700000001-ExtendOrderDispatch.ts`, `1795100000001-CreateCustomerAccounts.ts` (solo `FK_orders_account`), `order-reconcile.ts`, `order-cancel.ts`, `order-confirm.ts`, `sql-order-desk.reader.ts`, `sql-dispatch-board.reader.ts`, `retention-conditions.ts`, `sql-retention.repository.ts`, `run-retention.use-case.ts`, `typeorm-orders.repository.ts` (nombres y SQL de líneas), `list-orders.use-case.ts` y `order-desk.reader.port.ts` (solo el grupo `DeskGroup`). Con glob comprobé que existen todos los archivos de las tareas 2.1 a 2.7. El segundo glob de `test/` falló por una sintaxis que `rg` no acepta; lo repetí con otro patrón y quedó cubierto.
CONFIRMADOS: OR-03, OR-13, OR-14, OR-29 (ver la salvedad en el hallazgo de abajo)
A MEDIAS: OR-29 — D6 pide `length(btrim(…)) > 0` para las notas obligatorias, pero un `NULL` sigue pasando el `CHECK` (hallazgo de abajo).
VEREDICTO: Los datos, la migración con su reversa, las consultas y el borrado por plazo se pueden construir como están escritos. Solo queda una ambigüedad menor en la redacción de los `CHECK` de las notas.

Lo que comprobé, por hallazgo.

- **OR-03 (relleno).**
  - El relleno parte del estado `CANCELLED` o `REJECTED` y del motivo. Incluye `SALE_AFTER_CLOSE` con el pago anotado, que es lo que pisa a `CANCELLED_WITH_PAYMENT` en `closedRules` (`order-reconcile.ts:271-273`).
  - No rellena `RETURNED`.
  - El total con `JOIN order_lines` no puede dar nulo. `SUM(units*price_cents)` es `bigint` y entra a `integer` por conversión de asignación en `INSERT … SELECT`. `price_cents > 0` (`CreateOrders.ts:67`) asegura que el monto sea mayor que 0.
  - `payment_claimed_by` existe (`CreateOrders.ts:19`).
  - Un `opened_by` nulo lo permite `kind = 'UNUSED'`.
  - `order_delivery_log.done_by` es `NOT NULL` (`ExtendOrderDispatch.ts:92`). Por eso «si hay persona» es necesario y suficiente.
  - La columna `kind` del historial no tiene `CHECK` (`ExtendOrderDispatch.ts:87-97`), así que los cuatro `REFUND_*` caben.
  - Deshacer y volver a aplicar: `CANCELLED_WITH_PAYMENT` y `PAYMENT_ON_CLOSED_ORDER` se limpian al registrar o quitar (D2:133), y el relleno ya no los encuentra. Coincide con el escenario «Up again after going back».
  - Una `UNUSED` que ya se había registrado, sobre un pedido que quedó en `SALE_AFTER_CLOSE`, sí vuelve a abrirse. El plan lo dice en «Migration Plan» (design.md:409) y no es hallazgo.
- **OR-13 (consultas).**
  - `ROWS` agrupa por `o.id, c.id` (`sql-order-desk.reader.ts:73-78`). Dos subconsultas correlacionadas sobre `o.id` en la lista de columnas son legales y no repiten líneas. Es lo que pide D3:147.
  - `PAGE_IDS` ya acepta un `ORDER BY` arbitrario (`:54-60`). Ordenar por `(SELECT min(opened_at) … 'DUE')` y luego `o.number ASC` es posible y coincide con el escenario «Refund group».
  - Para sumar el grupo `refund`, `scopeOf` tendrá que devolver un orden propio, hoy fijo en `DEFAULT_ORDER` (`:133`). Es trabajo de la tarea 2.5, no un defecto del plan.
  - `refundsDue` como `count(DISTINCT order_id)` sobre `order_refunds WHERE status = 'DUE'` es independiente del grupo, del filtro y de la búsqueda, como pide la spec.
  - Tablero: un `LEFT JOIN` a una subconsulta agrupada por `(order_id, line_no)` da una fila por línea. Restar a `units` y filtrar `> 0` en el `WHERE` es posible dentro de `OPEN` (`sql-dispatch-board.reader.ts:38-56`), sin duplicar líneas.
  - El `LIMIT $1` de adentro cuenta pedidos, no líneas.
  - Un pedido sin entregar nunca queda sin líneas, porque el dominio lo impide (D2 abrir, regla 4).
  - El tablero sigue en dos consultas, `OPEN` y `DELIVERED_SINCE`.
- **OR-14 (cascada).**
  - `order_lines` cuelga de `orders` con `RESTRICT` (`CreateOrders.ts:62`) y el borrado por plazo borra primero las líneas (`sql-retention.repository.ts:46`, `:202-203`).
  - Con la clave foránea `order_refund_lines → order_lines (order_id, line_no) ON DELETE CASCADE`, y la que va a `order_refunds` también en cascada, esa secuencia no falla.
  - `PK_order_lines (order_id, line_no)` existe, así que la clave compuesta es válida.
  - En la práctica un pedido con devolución siempre tiene pago anotado, así que `DELETABLE` (`retention-conditions.ts:6-8`) nunca lo toma.
  - El repositorio solo hace `UPDATE` de `order_lines` (`typeorm-orders.repository.ts:73`), nunca `DELETE`. La cascada no puede borrar líneas de devolución por accidente.
- **Retención.**
  - `IDLE_ACCOUNT` (`retention-conditions.ts:32`) admite otro `OR EXISTS (… order_refunds … 'DUE')`. `COUNT_IDLE` e `IDLE_IDS` usan esa misma constante.
  - `FK_orders_account` es `SET NULL`, así que el escenario «con la devolución `DONE`, se borra» pasa.
  - `sql-retention.repository.ts` no necesita cambios. El archivo no está en la tarea 2.7 y no hace falta.
- **Tareas 2.1 a 2.7.** Todos los archivos nombrados existen en el árbol de trabajo. `test/docs/dbml.e2e-spec.ts` tiene `TABLES`. Lo nuevo va marcado como «Crea».
- **Escenario «The database keeps the rule».** Pide solo cosas que las reglas de D6 rechazan, y cada una cae en una regla distinta. D6 rechaza más de lo que el escenario enumera (`EXTRA` sin nota, `opened_by` nulo en un `RETURN`); la tarea 2.2 ya pide «un caso por cada regla de D6».
- **Contradicciones en D6.** No encontré ninguna. `last_key` no nulo en `DONE` y `VOID`, y libre en `DUE`, concuerda con «Corregir» (D2:118) y con «Registrar» y «Quitar». Las dos claves foráneas en cascada no chocan.

### [MENOR] El `CHECK` de las notas obligatorias deja pasar el nulo si se escribe solo con `length(btrim(…)) > 0`
- Viene de: OR-29
- Dónde: design.md:224-225, :227
- Qué falla: D6 pide las notas obligatorias con `length(btrim(…)) > 0` y los datos obligatorios con `IS NOT NULL`, sin decir que una nota obligatoria lleva las dos cosas.
  - `length(btrim(NULL)) > 0` da `NULL`, y un `CHECK` deja pasar un `NULL`.
  - Escrito así, una `VOID` con `void_note` nulo pasa, porque la rama `void` da `NULL` y las otras dos dan falso.
  - Una `DONE` con `returned_cents < amount_cents` y `done_note` nulo también pasa.
  - Una `EXTRA` con `note` nulo pasa por `kind <> 'EXTRA' OR length(btrim(note)) > 0`.
  - La spec dice «nota obligatoria». El escenario «The database keeps the rule» solo prueba la nota en blanco y no la nula, así que la prueba 2.2 puede salir verde con el hueco abierto.
- Prueba: design.md:227 («Cada dato obligatorio se pide con `IS NOT NULL` … y cada nota obligatoria, con `length(btrim(…)) > 0`»). El propio proyecto ya tuvo que escribirlo con `IS NOT NULL` en `ExtendOrderDispatch.ts:40-53`.
- Arreglo: en design.md:227 cambiar el final por «… y cada nota obligatoria, con `IS NOT NULL AND length(btrim(…)) > 0`; en `extra`, `kind <> 'EXTRA' OR (note IS NOT NULL AND length(btrim(note)) > 0)`». En el escenario, añadir «o nula» a «una `VOID` con la nota en blanco» y a la `DONE` con menos.

No comprobado: ninguna consulta ni migración se ejecutó contra Postgres. El análisis de lo que acepta cada `CHECK` y cada `JOIN` es por lectura del SQL.
