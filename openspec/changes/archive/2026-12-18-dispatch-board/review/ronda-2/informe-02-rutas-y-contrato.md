LEÍDO: instrucciones.md; proposal.md, design.md y tasks.md completos; specs dispatch-board (completa), order-delivery, order-desk, order-lifecycle y admin-orders; ronda-1 (resolucion, comprobacion y los DB de mi lista en el informe consolidado). Código: orders.controller.ts, orders.dto.ts, sql-order-desk.reader.ts, list-orders.use-case.ts, advance-delivery y set-delivery (use-cases), order-delivery.ts, order.dtos.ts, desk.dtos.ts, delivery.dtos.ts, public-order.ts, chat-order.ts, order-lookup.adapter.ts, order-lookup.contract.ts, order-results-whitelist.spec.ts, sql-line-descriptions.ts, migraciones de orders y stock, apps/admin/src/lib/orders.ts.

CONFIRMADOS: DB-10, DB-14, DB-15, DB-39.
A MEDIAS: DB-09 (queda el contrato del contacto y un campo mal ubicado, hallazgos 2 y 3), DB-11 (falta la parte que depende de lo guardado, hallazgo 1).
VEREDICTO: lo de mi foco se puede construir; falta cerrar cómo `PUT delivery` junta en un solo 422 lo que depende de lo ya guardado, y tres detalles del contrato que alguien tendría que adivinar. Las consultas de D3 y D4 se pueden escribir con las tablas reales: `stock_levels(variant_id PK, location)`, `stock_commands(idempotency_key, status)`, `users.name` y `orders` más las columnas de D7. `LIMIT 301` con `json_agg` y `GROUP BY` es válido. El mapa `DELIVERY_STEPS` de `list-orders.use-case.ts:101-106` es explícito, así que `delivery=sent` sigue dando 422 aunque `DELIVERY_STATUSES` suba a cinco valores. Los CHECK existentes se llaman como dice D7 y `delivery_status` es `varchar(10)`. No encontré clave, código de error ni valor de enum que la API, el panel y las specs nombren distinto, salvo lo de abajo.

### [MAYOR] `PUT delivery`: lo que depende de lo guardado no puede entrar en el «solo un 422»
- Viene de: DB-11 (a medias)
- Dónde: design.md:162 y 186; tasks.md:31 (1.4) y 83 (3.3); order-delivery/spec.md:93-95, 179-181
- Qué falla: D5 dice que el caso de uso junta todos los campos inválidos en un solo 422, y solo manda dentro de `modify` la cita pasada (`PICKUP_PAST`). Pero «Con `DELIVERY` y sin `address`, vale la guardada; si no hay, 422» y lo mismo con `city` y `recipientName` también dependen del pedido guardado. En el escenario «Missing data», con un pedido sin ciudad ni nombre guardados y el teléfono «123», se exigen 422 en `city`, `recipientName` y `recipientPhone` a la vez. «Address too short or missing» pide 422 en `address` cuando falta y no hay guardada. Si el caso de uso valida antes de `modify`, como hace hoy (`set-delivery.use-case.ts:46-47`), devuelve solo el error del teléfono. `SetDeliveryResult` solo suma `PICKUP_PAST` (tasks.md:31), así que nadie dice cómo salen los demás.
- Prueba: `set-delivery.use-case.ts:46-47` valida antes de `modify`; `order-delivery.ts:15` define `SetDeliveryResult` con `'DONE' | 'CONFLICT'`.
- Arreglo: en D5, después de «La cita ya pasó…», añadir: «`setDeliveryChange` devuelve `INVALID` con la lista de campos (`address`, `city`, `recipientName`, `pickupAt`) que faltan o no valen frente a lo guardado. El caso de uso une esa lista con los errores de forma (teléfono, largo, formato) y lanza un solo `FieldValidationError`.» Y en 1.4: «`SetDeliveryResult` suma `INVALID` (con sus campos) y `PICKUP_PAST`».

### [MENOR] El contrato nombra `contact.phone` y `contact.name`, pero hoy el detalle responde `customerPhone` y `customerName`
- Viene de: DB-09 (a medias)
- Dónde: design.md:172 (fila `contact`); tasks.md:74-75 (3.1)
- Qué falla: la fila `contact` de D5 dice `phone`, `name`. Eso vale para la lista (`ListedContact`, `desk.dtos.ts`) y el tablero. El detalle, `GET /orders/:id` con `OrderContact`, hoy emite `customerPhone` y `customerName`. D5 no dice si 3.1 los renombra. El panel hoy acepta ambos (`apps/admin/src/lib/orders.ts:164,185-186`), así que no se rompe, pero el e2e de «claves del contacto» (3.1) se escribe contra uno u otro a ciegas. `PERSONAL_KEYS` y `FORBIDDEN_KEYS` solo cubren un nombre cada uno.
- Prueba: `order.dtos.ts:60-66` y `get-order-contact.use-case.ts:30-32` (`customerPhone`, `customerName`); `list-orders.use-case.ts:126` (`phone`).
- Arreglo: en D5, bajo la tabla, añadir: «En `GET :id`, `contact` conserva `customerPhone` y `customerName`; `phone` y `name` son los de la lista y los del tablero. La lista sigue sin `recipientPhone` (DK).» Si prefieren renombrar, que 3.1 lo diga y borre del panel el respaldo `?? contact.customerPhone`.

### [MENOR] D5 pone `restock` bajo `OrderDispatchData`, pero ese dato no sale del pedido
- Viene de: DB-09 (a medias)
- Dónde: design.md:171 contra 137, 188 y tasks.md:74
- Qué falla: la fila «desde `OrderDispatchData`» incluye `restock`. Pero `dispatchDataOf(order)` (D5:188) se arma solo del pedido, y `restock` requiere `ReturnRestockPort`, que lee `stock_commands`, y la hora actual. D3:137 y 3.1 dicen que lo calcula `DescribeStaffOrderUseCase` en un `RETURNED`. Quien construya `dispatchDataOf` puede buscar dónde meter `restock`.
- Prueba: la propia D3:135 (`restockState(status, returnedAt, now)`) y tasks.md:74.
- Arreglo: en design.md:171 quitar `restock` de esa fila y añadir una fila: «Lo suma `DescribeStaffOrderUseCase`: `restock` (`{ lineNo, state }[]`, vacía si no es `RETURNED`)».

### [MENOR] Los cuerpos nuevos «solo forma» darían 400, no el 422 que piden las specs
- Viene de: arreglo nuevo (DB-39 / D5)
- Dónde: design.md:177-183 y tasks.md:95; order-delivery/spec.md:146 (`at` ausente → 422) y 235-236, 262-264
- Qué falla: el esquema Zod falla con 400 (`orders-create-validation-api.e2e-spec.ts:83` y `:118`, «Body with the wrong shape»: 400). Si `from` y `at` se escriben como `z.string()`, que es como D5 muestra `{ from, at }`, un cuerpo sin `at` da 400 y no el 422 en `at` que exige la spec. Lo mismo con `kind`, `reason` o `restockLines` ausentes.
- Prueba: `orders.dto.ts:37-40` usa `.nullish()` justo para eso en `setDeliverySchema`.
- Arreglo: en 3.6 añadir: «Los campos de los cuerpos nuevos son `z.string().nullish()` (`restockLines`: `z.array(z.number()).nullish()`); la presencia y el valor los valida el caso de uso con 422 en su campo. Solo un tipo equivocado da 400».

### [MENOR] El panel debe inventar el texto de cada entrada del historial y de cada motivo de cierre
- Viene de: arreglo nuevo (D2 con D8)
- Dónde: design.md:107-115 y 308-322; admin-orders/spec.md:136 y 246-250; tasks.md:12 y 159
- Qué falla: las tareas dicen que los textos van «tal cual» en las specs y en D8. Pero la API devuelve `kind` (`STEP_BACK`, `DELIVERY_CHANGED`, `PROBLEM_SOLVED`, `RETURNED`…) con un `detail` crudo (`DELIVERED`, `city,pickupAt`, `PAIR_DAMAGED: nota`). D8 no da la frase de cada `kind`, ni cómo se muestran los nombres de campo («ciudad», «cita»), ni el rótulo de los motivos `PAIR_MISSING`, `PAIR_DAMAGED`, `NOT_DELIVERED`, `CUSTOMER_DECLINED` y `OTHER`. Solo hay un ejemplo, «No se pudo entregar». El historial y la ventana de cierre se escribirían con palabras elegidas por quien programa.
- Prueba: la tabla de nombres de D8 (308-322) no los trae.
- Arreglo: en D8 añadir una tabla «Historial y motivos» con la frase de cada `kind` (por ejemplo «Volvió a Listo», «Cambió la entrega: ciudad, cita», «Problema: El par no aparece», «Problema resuelto», «Cerrado con devolución: <motivo>») y el rótulo de cada motivo de cierre.
