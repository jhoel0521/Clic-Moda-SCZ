INFORME: 03-rutas-y-contrato
LEÍDO: `review/ronda-2/instrucciones.md`, `proposal.md`, `design.md`, `tasks.md`, `specs/order-refunds`, `web-checkout`, `order-desk`, `order-lifecycle` (rutas y roles) y `admin-orders` (lo que ve Despacho). También `review/ronda-1/resolucion.md` y los textos de OR-06/07/09/10/30/31/33 en el informe y en `comprobacion.md`. Código: `orders/application/{dtos,support,use-cases}`, `orders/infrastructure/http/*`, `orders.module.ts`, `orders/domain/events/order-events.ts`, `restock-state.ts`, `return-restock.port.ts`, `sql-return-restock.ts`, `inventory/.../order-event.reader.ts`, `order-events.subscriber.ts`, `enqueue-order-return.use-case.ts`, `stock-values.vo.ts`, `agent/testing/order-lookup.contract.ts`, `test/agent/*`, `test/support/orders.ts`.
CONFIRMADOS: OR-06, OR-07, OR-09, OR-10, OR-30, OR-33
A MEDIAS: OR-31 — las claves prohibidas están bien, pero la siembra que hace que la prueba muerda no está en ninguna tarea (repetido abajo como hallazgo)
VEREDICTO: el contrato de D4/D5 se puede construir y coincide con las specs. Quedan huecos en la lista de archivos de 3.5 y dos ambigüedades menores.

Lo que comprobé y quedó bien:
- **OR-06:** `PublicOrderView` se arma como `{...publicOrderFrom(...), refunds}`. Los usos de `publicOrderFrom` y `publicOrderBody` (`list-account-orders.use-case.ts:43`, `chat-order.ts:25`, `ChatOrderResult` de `chat-order.ts:11`) no cambian. Los archivos que tocan el tipo nuevo están en 3.5 y 3.6: `web-order.dtos.ts:17`, `public-orders.controller.ts:55,69`, `get-public-order.use-case.ts:34`, `place-web-order.use-case.ts:97`.
- **OR-07:** `refunds` en `OrderDispatchData` llega a todas las respuestas del personal. `get-order-contact.use-case.ts:33` y `delivery-result.ts:15` llaman a `dispatchDataOf`. Los controladores `orders.controller.ts` y `order-dispatch.controller.ts` pasan por `DescribeStaffOrderUseCase`, y `findById` carga las devoluciones (`typeorm-orders.repository.ts:201-203`). `toStaffOrderView` copia las claves de una en una (`staff-order-view.ts:41`), así que 3.3 tiene que sumar `refunds` ahí. 3.3 nombra el archivo y D4 lo da a entender.
- **OR-09:** la tabla de D4 coincide con `order-desk` (`refundsDue` y `refundDue` null para Despacho, `serverNow` para los tres roles) y con `web-checkout` (`status`, `cents` y `at`, nulos en una `DUE`, sin las `VOID`). Las claves de `refunds[]` coinciden con "Staff responses carry the refunds". AO «Dispatch reads a refund» concuerda con que Despacho vea el detalle y no la lista.
- **OR-10:** el texto de la spec calza con el código: los eventos llevan `customerId`, `confirmedBy` y `returnedBy` (`order-events.ts:25-31,46-49,60-63`).
- **OR-30:** la clave más larga mide unos 59 caracteres (13+36+1+5+1+2, con `refundNo` smallint) y cabe en el tope de 64 (`stock-values.vo.ts:48`). El plan dice "unos 55", pero eso no cambia nada. Un `order.returned` viejo se lee con `refundNo` null y conserva `order-return:…`, como pide 4.1.
- **OR-33:** `serverNow` está en D4, en la spec `order-desk` y en 3.4.
- **Errores:** cada 404/409/422 de D4 tiene un solo código y un camino. `raiseIfRefused(result: string)` en `delivery-refusals.ts:12` acepta los dos resultados nuevos.

### [Mayor] 3.5 no nombra a quienes llaman a `CancelOrderUseCase` ni la siembra del contrato del agente
- Viene de: OR-31 (a medias) y OR-25
- Dónde: `tasks.md:86` (3.5), `design.md:167` y `design.md:189`
- Qué falla: 3.5 pone `by` en `CancelOrderCommand`, pero no lista los archivos que llaman `execute({ orderId })`. Son `test/support/orders.ts:55`, `test/orders/order-flow.e2e-spec.ts:98,118`, `order-preclose.e2e-spec.ts:67`, `order-cancel-held.e2e-spec.ts:224` y `order-reconcile-first.e2e-spec.ts:31`. `tsconfig.json` no tiene `include`, así que `tsc` revisa `test/` y, si `by` es obligatorio, `check:full` (9.1) falla.
- Pasa lo mismo con el contrato del agente. 3.5 dice que "siembra un pedido con una devolución `DUE` y otra `DONE`", pero el contrato recibe un mundo ya sembrado. La siembra está en `test/agent/fixtures/seed-agent-catalog.ts:62-84`, con `CATALOG_ORDERS` de `src/agent/testing/agent-catalog-data.ts`, y el contrato Postgres se monta en `test/agent/lookups.e2e-spec.ts:44`. Ninguno de los tres está en 3.5.
- `A-0001` está `RESERVED` y no puede tener devoluciones. Además `order-lookup.contract.ts:65-67` exige que `list(OWNER.phone)` sea solo `['A-0001']`. El pedido con devoluciones tiene que ser el `A-0002` (PAID, de `OTHER`), y `privacyCases` (`:157-170`) hoy solo mira a `OWNER`. Sin esto la prueba de `refunds` prohibido no puede fallar.
- Prueba: `tasks.md:86`; `order-lookup.contract.ts:16-20,65-67,161-168`; `seed-agent-catalog.ts:62-84`; `test/support/orders.ts:55`
- Arreglo: en 3.5 sumar "Modifica `test/support/orders.ts` y los cinco e2e que llaman `CancelOrderUseCase.execute` (pasan `by`)". Sumar también "`test/agent/fixtures/seed-agent-catalog.ts` y `src/agent/testing/agent-catalog-data.ts` abren y registran devoluciones en el `A-0002`, sin tocar `A-0001`", y que `privacyCases` consulte también a `OTHER`. Si `by` es opcional, decirlo en D4.

### [Menor] 3.4 no dice que `GROUPS` de `list-orders.use-case.ts` suma `refund`
- Viene de: arreglo nuevo (OR-13)
- Dónde: `tasks.md:82-83` (3.4) y `design.md:148`
- Qué falla: `list-orders.use-case.ts:29` valida `group` contra `['awaiting','attention','paid','all']` y responde 422 si no está. Si se sigue 3.4 al pie de la letra (solo `refundsDue`, `refundDue` y `serverNow`), la pestaña «Por devolver» recibe 422 en `group`. DK «Refund group» solo se prueba en 2.5, contra el lector, y no contra el caso de uso. `DeskGroup` (`order-desk.reader.port.ts:12`) sí está en 2.5.
- Prueba: `list-orders.use-case.ts:29,77`
- Arreglo: en 3.4 sumar "`GROUPS` suma `refund`" y a "Comprueba": DK «Refund group», con `group=refund` sin 422 en `list-orders.use-case.spec.ts`.

### [Menor] Un pedido que no existe con un `:no` mal formado puede dar dos códigos 404
- Viene de: arreglo nuevo (OR-08/OR-09)
- Dónde: `design.md:165`, `tasks.md:70` y `specs/order-lifecycle/spec.md:6`
- Qué falla: D4 dice que un `:no` que no es entero de 1 o más es 404 `ORDER_REFUND_NOT_FOUND`, y que un id inexistente es 404 `ORDER_NOT_FOUND`. No dice cuál gana si pasan las dos cosas. `POST /orders/<uuid inexistente>/refunds/0/done` da `ORDER_REFUND_NOT_FOUND` si el caso de uso valida `no` antes de leer el pedido, y `ORDER_NOT_FOUND` si lo valida dentro del `modify`. OL exige `ORDER_NOT_FOUND` para un id inexistente.
- Prueba: `design.md:165`; patrón de `step-back-delivery.use-case.ts:53-57`, donde la forma del id se mira antes del `modify`
- Arreglo: en D4, después de la línea 165: "El pedido se busca primero: con un id que no existe, siempre `ORDER_NOT_FOUND`, sea cual sea `:no`."
