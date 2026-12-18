LEÍDO: instrucciones.md, implementation-readiness-standard.md, tasks.md, design.md, las 11 specs de `specs/`, `openspec/config.yaml`, `services/api/AGENTS.md`. Del código leí `return-restock.port.ts`, `sql-return-restock.ts`, `describe-staff-order.use-case.ts`, `order-return.ts`, `order-cancel.ts`, `order-confirm.ts`, `return-order.use-case.ts`, `order-event.reader.ts`, `order-events.subscriber.ts`, `sql-order-history.reader.ts` y `get-order-history.use-case.ts`. Del resto solo comprobé con glob y grep que existe. No comprobado: el cuerpo de `typeorm-orders.repository.ts`, de `useOrderActions.ts` y de los demás archivos del panel y la tienda. Por eso la lista de archivos que faltan puede estar incompleta. No comprobé tamaños de tarea contra el código real, solo por el número de archivos.

VEREDICTO: Las 30 tareas casi se pueden ejecutar en orden. Los archivos que nombran existen o se crean antes y cada requisito de las specs tiene su tarea. No pasa la norma por tres motivos. Hay una afirmación de compilación falsa. Hay un hueco en el panel, donde nadie escribe las llamadas a la API ni dice cómo se saca `no`. Y varias tareas piden decisiones o pasan de las dos horas.

### [MAYOR] «Compilan juntos al cerrar 2.4» es falso, y no hay punto de control hasta 9.1
- Dónde: `tasks.md:8`, `tasks.md:10`, `tasks.md:48-50`, `tasks.md:62-63`, `tasks.md:142`
- Qué falla: 2.4 cambia `statusOf(orderId, lineNos)` por `statusOf(orderId, refs)`, que devuelve un arreglo en vez de un `Map` (D3, `design.md:133`). `describe-staff-order.use-case.ts:52-56` sigue usando el `Map` por número de línea. Queda roto desde 2.4 hasta 3.3, y 3.3 no dice nada de ese cambio. La nota de `tasks.md:10` solo cuenta `cancel-order.use-case.ts` y `orders.controller.ts` como rotos. Además, nadie corre nada hasta 9.1. Con la norma (Phasing: cada fase deja el código compilable y probable), 30 tareas sin tipos ni pruebas son un riesgo grande. 9.1 dice solo «Arreglar lo que falle».
- Prueba: `describe-staff-order.use-case.ts:52` y `:56` (`statuses.get(lineNo)`); `return-restock.port.ts:9-12`; `tasks.md:8` dice que nadie corre las pruebas hasta 9.1.
- Arreglo:
  - En 3.3 agrega `describe-staff-order.use-case.ts` y `staff-order-view.ts`, y di cómo se arman `refunds[].lines[].state` y el `restock` viejo con el nuevo `statusOf`. Corrige la nota de `tasks.md:10`: roto desde 2.4 hasta 3.3.
  - Agrega un control sin pruebas al cerrar 2.4, 3.5, 4.1, el grupo 6 y el 7: «`tsc --noEmit` y lint del proyecto en 0». «Una sola prueba al final» puede seguir.

### [MAYOR] En el panel nadie escribe las llamadas de abrir, registrar y quitar, ni el número `no`
- Dónde: `tasks.md:90-111`, `tasks.md:104-106`; `design.md:143-146`, `design.md:256`, `design.md:270`
- Qué falla:
  - Las llamadas a `POST …/refunds`, `/done` y `/void` viven en `useOrderActions.ts`, donde ya están `orders/${id}/return` y `step-back`, con su `Scope` en `:57`. 6.1 solo lo toca para «corregir, conflictos y el historial». 6.2 y 6.3 crean diálogos «con sus pruebas» y no tocan el hook.
  - 6.1 hace `RefundSection` con el botón «Registrar devolución», pero el diálogo nace en 6.2. 6.2 no dice quién lo monta ni dónde. 6.1 queda con un import que no existe, o el implementador adivina.
  - `POST /refunds` exige `no` «el que toca». Ninguna tarea dice que el panel lo calcula (máximo `no` + 1), ni que un reintento reusa el mismo `no`. Sin eso, «Se pierde la respuesta → repetir no duplica» (D9) falla desde el panel: otro `no` abre otra devolución.
- Prueba: `useOrderActions.ts:57` (`Scope`), `:424` y `:511` (patrón `post(...)`); `design.md:143` (`no` en el cuerpo).
- Arreglo:
  - En 6.2 y 6.3, agrega `useOrderActions.ts` y `RefundSection.tsx`/`OrderPage.tsx` a lo que modifican. Escribe los tres scopes nuevos y su texto de conflicto.
  - En 6.3 agrega: «`no` = el mayor `no` de `order.refunds` + 1, calculado al abrir la ventana y guardado hasta que responda; reintentar reusa el mismo».
  - En 6.1, que `RefundSection` reciba `onRegister` y `onVoid` como propiedades, y que 6.2 los conecte.

### [MAYOR] Tareas que pasan de dos horas
- Dónde: `tasks.md:41-42` (2.2), `:49-50` (2.4), `:75-76` (3.6), `:101-103` (6.1), `:127-129` (7.1); también 2.1 y 3.3
- Qué falla: `config.yaml:67` pide «tareas de máximo 2 horas».
  - 2.2 son 5 archivos de persistencia más 2 de testing, un contrato nuevo y su conexión en dos lados.
  - 2.4 junta 2 puertos, 2 lectores SQL, sus dobles y contratos, y 4 archivos de retención en `privacy`.
  - 3.6 modifica 6 archivos e2e y crea uno.
  - 6.1 son 5 componentes más el hook, más las pruebas de todos.
  - 7.1 son 9 archivos más 2 e2e y el grep.
  - 2.1 junta migración con retrorrelleno, bajada, DBML y e2e. 3.3 toca 6 archivos más sus pruebas.
- Prueba: las listas de archivos de cada tarea, citadas arriba.
- Arreglo: divide así.
  - 2.2 en 2.2a (`order.rows.ts`, repositorio TypeORM y `visible-state`) y 2.2b (dobles y contrato).
  - 2.4 en 2.4a (cuentas y reingreso) y 2.4b (retención).
  - 3.6 en rutas nuevas y tablas por rol, y el resto de e2e.
  - 6.1 en bloque (`RefundSection` y `OrderPage`) y resto (`OrderSummary`, `RestockNote`, `OrderHistory`).
  - 7.1 en lib y componente, y páginas y e2e.

### [MAYOR] Decisiones de diseño que quedan al implementador en el dominio
- Dónde: `tasks.md:19-33`, `tasks.md:67`; `design.md:93-96`, `design.md:119`
- Qué falla:
  - Los nombres y firmas de los métodos nuevos de `Order` no están escritos: «su método en `Order`» (1.2) y «sus métodos en `Order`» (1.3). 3.1 y 3.2 los llaman, y las hace otra persona.
  - D2 nombra `OrderRefund` y `RefundLine` pero no sus campos. Tampoco dice el tipo del `result` ni cómo se pasa el `by`.
  - `cancel` hoy es `cancel(snapshots, now, salesBlocked)` (`order-cancel.ts:34-39`). «Recibe `by`» no dice en qué posición, y las llamadas `o.cancel([], NOW)` del contrato (`orders-repository.contract.ts:251`, `:728`, `:745`) dependen de eso.
  - `CancelOrderCommand` está en `order.dtos.ts:52`. 3.4 dice «`by` en su comando» pero no lista `order.dtos.ts`; solo 3.3 lo toca, para otra cosa.
  - Los mensajes de error 422 en español de los casos de uso nuevos (como `MESSAGES` en `return-order.use-case.ts:21-25`) no están en ninguna parte.
- Prueba: `order-cancel.ts:34`, `order.dtos.ts:52`, `return-order.use-case.ts:21`.
- Arreglo:
  - Agrega a D2 una tabla con los campos de `OrderRefund` y `RefundLine`, y las firmas: `openRefund(input, by, now)`, `settleRefund(no, input, by, now)`, `reopenRefund(no, at, by, now)`, `voidRefund(no, note, by, now)`.
  - Fija `cancel(snapshots, by, now, salesBlocked)`.
  - Agrega `order.dtos.ts` a 3.4.
  - Escribe los textos de los 422 en 3.1 y 3.2.

### [MAYOR] Archivos que las tareas tocan sin nombrarlos
- Dónde: `tasks.md:41` («donde corre `orders-dispatch-repository.contract.ts`»), `:45`, `:49`, `:37` («si hace falta» `dbml.e2e-spec.ts`)
- Qué falla: el borde de archivos está incompleto. El contrato nuevo y los modificados se conectan en archivos que ninguna tarea lista:
  - `src/orders/testing/in-memory-orders.spec.ts` y `test/orders/typeorm-orders.e2e-spec.ts` (los únicos que mencionan el contrato de despacho).
  - `test/orders/sql-return-restock.e2e-spec.ts` y `test/orders/sql-account-orders.reader.e2e-spec.ts`.
  - `src/orders/testing/return-restock.spec.ts`, `account-orders.reader.spec.ts`, `order-desk.reader.spec.ts` y `dispatch-board.reader.spec.ts`.
  - `src/orders/domain/events/order-events.spec.ts`, para el evento nuevo de 1.2.
  - «Si hace falta» en 2.1 es una decisión que se deja a quien lo hace.
- Prueba: el glob y el grep de `ReturnRestock`, `AccountOrdersReader` y de los contratos en `test/orders/`.
- Arreglo: lista esos archivos en 1.2, 2.2, 2.3 y 2.4. En 2.1 di si `dbml.e2e-spec.ts` cambia, sí o no.

### [MENOR] Escenarios cuyo dueño o prueba no queda claro
- Dónde: `tasks.md:55-56`, `tasks.md:32`, `tasks.md:112-114`, `tasks.md:101-103`
- Qué falla:
  - OD «Delivered with a returned pair» (409 `ORDER_REFUND_CONFLICT`) se cita solo en 1.4 (dominio). El caso de uso `step-back-delivery` está en 3.1 sin ese escenario en «Comprueba».
  - AO «Delivered meanwhile» y «Closed meanwhile by someone else» están en 6.4, que solo modifica `ReturnDialog`. El mensaje «Ya lo cerró otra persona…» y el cierre de la ventana viven en el hook de 6.1, pero 6.1 no lista esos escenarios.
  - 3.6 y 3.7 llevan la etiqueta `[orders: pruebas]`, que no es una capa de `config.yaml:69`.
- Prueba: las citas de arriba.
- Arreglo:
  - Agrega el escenario OD a «Comprueba» de 3.1.
  - Mueve los dos escenarios de AO a 6.1, o agrega `useOrderActions.ts` a 6.4.
  - Pon `[orders: infrastructure]` en las etiquetas de 3.6 y 3.7.
