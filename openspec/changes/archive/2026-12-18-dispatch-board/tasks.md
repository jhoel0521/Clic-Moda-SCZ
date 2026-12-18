# Tasks

## Cómo se ejecutan

- **Dónde.** En los grupos 1 a 4 las rutas van desde `services/api/`; en el 5 a 8, desde `apps/admin/`; en el 9, desde `apps/shop/`; en el resto, desde la raíz. Las que empiezan con `/` van siempre desde la raíz del repositorio. D1 a D14 son secciones de `design.md`.
- **Escenarios.** Se citan por el nombre de su requisito y su spec: DB (`dispatch-board`), OD (`order-delivery`), DK (`order-desk`), OL (`order-lifecycle`), AO (`admin-orders`), CB (`case-board`), SC (`shop-checkout`) y SAP (`shop-account-pages`). Citar un requisito es probar todos sus escenarios; cada prueba lleva el nombre del suyo. Los requisitos partidos entre dos tareas dicen qué parte va en cada una.
- **Una sola prueba al final.** Quien hace una tarea escribe el código y sus pruebas, pero no las corre ni hace commits. «Comprueba» dice qué prueba demuestra la tarea; todas se corren juntas en 11.1.
- **Orden.** La API va en orden: 1, 2 y 3. El 4 puede ir a la vez que el 3. El panel (5 a 8, en orden), la tienda (9) y los documentos (10) no comparten archivos con la API ni entre sí, y pueden ir a la vez. El 11 va al final y lo hace quien coordina.
- **Los grupos 1 y 2 compilan juntos al cerrar 2.3,** porque 1.1 agrega campos a `OrderProps` y pasos a `DeliveryStatus`. En el grupo 3, `orders.controller.ts`, `orders.dto.ts` y `orders.dto.spec.ts` quedan rotos desde 3.1 hasta 3.6, y `set-delivery.use-case.ts`, desde 1.4 hasta 3.3. Nada de eso es un choque.
- **El contrato entre la API y el panel** son las tablas de D5. El panel se escribe con ellas, sin esperar a la API.
- **Lint.** Máximo 25 líneas por función, también en pruebas. `domain` no importa frameworks y `application` solo `@nestjs/common`.
- **Pantallas.** Antes de tocar HTML, CSS o JavaScript de cliente: skill `modern-web-guidance` y `/.ux/standard/`, en especial «Armonía primero» y «Página o ventana» de `components.md`. Los textos van tal cual están en las specs y en la tabla de nombres de D8.
- **Si una tarea choca con el código o con `design.md`,** quien la hace se detiene e informa.

## 1. API: las reglas

- [x] 1.1 [orders: domain] Valores y campos (D1).
  - Modifica en `src/orders/domain/`: `value-objects/order-values.ts` y `entities/order.entity.ts` (campos nuevos de D7 en `OrderProps`, sus lectores y sus nulos al crear). Crea en `value-objects/`: `destination-city.vo.ts`, `recipient-phone.vo.ts`, `pickup-time.vo.ts` (horario, y hasta el día que cae 14 días después, en hora de La Paz) y `dispatch-text.vo.ts` (sin espacios de más ni caracteres de control), con sus `.spec.ts`.
  - Modifica `src/orders/testing/order-builders.ts` y `src/orders/application/support/order-request.ts` con su `.spec.ts`: valida con `REQUEST_MODES`.
  - Comprueba: las cinco `.spec.ts`; `pickup-time.vo.spec.ts` con 7:59, 8:00, 22:00 y 22:01, y, un 17/12 a las 16:10, las 22:00 del 31/12 valen y las 8:00 del 1/1 no.

- [x] 1.2 [orders: domain] Avanzar, salir y anotar (D1, D2).
  - Modifica `entities/order-delivery.ts` (preparado, salió, entregado, en el orden de comprobaciones de D1), `entities/order-reconcile.ts` (`log` opcional en `Change`) y `order.entity.ts` (`markSent`, `pullLog`).
  - Comprueba: `entities/order-delivery.spec.ts` con una tabla de 3 modalidades × 5 pasos × 3 acciones, con y sin problema abierto; repetir no agrega historial. OD «A paid order has a delivery step»: «New order», «Prepared then delivered» y «Home delivery goes through the road», con reloj inyectado.

- [x] 1.3 [orders: domain] Volver un paso y problemas (D1).
  - Crea `entities/order-delivery-back.ts` y `entities/order-problem.ts`, con sus `.spec.ts`, y sus métodos en `Order`.
  - Comprueba: las dos `.spec.ts`; el pedido a domicilio `DELIVERED` sin `sentAt` vuelve a `PREPARED` y pierde su seguimiento; con otra hora en `at`, `CONFLICT`; el mismo problema dos veces, una sola anotación.

- [x] 1.4 [orders: domain] Cambiar la entrega, nota y seguimiento (D1).
  - Modifica `setDeliveryChange` con la firma y las reglas de D1: lo ausente no se toca, null borra, en `SENT` solo se corrigen datos, y `INVALID` con sus campos, que se suma a `SetDeliveryResult`: lo que el modo exige y falta o llega null, y la cita nueva que ya pasó. Anota los nombres de lo que cambió (D2). Crea `entities/order-texts.ts` con su `.spec.ts`, y los métodos de `Order`: `setDelivery(input, by, now)`, `setNote` y `setTracking`.
  - Comprueba: `order-delivery.spec.ts` (guardar lo mismo no anota historial; cambiar solo la ciudad anota `city`; corregir la dirección en camino conserva la guía; `INVALID` con `address` null en un `PREPARED` a domicilio, y con ciudad y nombre faltantes a la vez en `TERMINAL`) y `order-texts.spec.ts`.

- [x] 1.5 [orders: domain] Cerrar con devolución (D1, D6).
  - Crea `entities/order-return.ts` con su `.spec.ts`, y su método en `Order`. Modifica `events/order-events.ts` (`order.returned`) y `errors/order.errors.ts` (`DELIVERY_PROBLEM_OPEN`, 409).
  - Comprueba: `order-return.spec.ts` (cierra el problema y lo anota; conserva la guía; con `SENT` y pares, error de campo; repetido igual, también con las líneas en otro orden y otra nota, no publica otro evento; repetido distinto, `CONFLICT`) y OD «The event carries no personal data».

- [x] 1.6 [orders: domain] Avisos y orden (D4).
  - Crea `dispatch-alert.ts`, `dispatch-sort.ts` y `restock-state.ts` (D3), con sus `.spec.ts`.
  - Comprueba: DB «Late or troubled orders are flagged» y «The most urgent order goes first», con cada plazo un minuto antes y justo al cumplirse.

## 2. API: la base

- [x] 2.1 [shared: infrastructure] Migración (D7).
  - Crea `src/shared/infrastructure/database/migrations/1795700000001-ExtendOrderDispatch.ts` y `test/orders/dispatch-migration.e2e-spec.ts`. Modifica `/docs/database.dbml` y suma `order_delivery_log` a `test/docs/dbml.e2e-spec.ts`. Los `CHECK`, índices, tipos, el historial de los pedidos de antes y el orden de la reversa, tal cual en D7.
  - Modifica `test/orders/delivery-migration.e2e-spec.ts` (el paso inválido pasa de `SENT` a `LOST`; los nombres de los `CHECK` no cambian) y `test/orders/order-migrations.e2e-spec.ts` (columnas e índices).
  - Comprueba: OD «A paid order has a delivery step» («The database keeps the rule» y «Orders from before»); subir, crear un `SENT`, uno `TERMINAL` y uno `RETURNED` desde `PENDING`, bajar sin perder pedidos y volver a subir. Al bajar, los `CHECK` quedan con su texto original. Y OD «Each order keeps its delivery history» («Orders from before»): un `PREPARED` y un `DELIVERED` sembrados antes de subir tienen después sus entradas en `order_delivery_log`, con la hora y la persona de cada paso.

- [x] 2.2 [orders: infrastructure, testing] Guardar y anotar (D2).
  - Modifica `persistence/order.rows.ts`, `persistence/typeorm-orders.repository.ts` (columnas nuevas, `recipient_name` e inserción del historial dentro de `modify`), `testing/in-memory-orders.repository.ts`, `testing/in-memory-orders-store.ts` y `testing/orders-repository.contract.ts` (sus llamadas a `setDelivery` pasan a la firma de 1.4).
  - Modifica `test/orders/orders-sql.ts`: `deliveryValues` siembra `SENT`, `RETURNED`, ciudad, cita y cierre.
  - Modifica `persistence/visible-state.spec.ts` con `SENT`, `RETURNED` y `TERMINAL`.
  - Comprueba: el contrato contra el falso y Postgres: cada campo vuelve igual, y si `fn` lanza no queda ni el paso ni el historial.

- [x] 2.3 [orders: domain, infrastructure, testing] La lista (D3).
  - Modifica `domain/order-desk.reader.port.ts`, `persistence/sql-order-desk.reader.ts`, `testing/in-memory-order-desk.reader.ts` y `testing/order-desk.reader.contract.ts`: el filtro `delivery` pasa a `DeliveryStatus | 'OPEN' | 'CLOSED' | null`, y la fila suma las horas de cada paso, la cita y la ciudad.
  - Comprueba: el contrato en los dos lados con DK «Paid orders are listed by delivery step».

- [x] 2.4 [orders: domain, application, infrastructure, testing] Tablero y estantes (D3, D4).
  - Crea `domain/dispatch-board.reader.port.ts`, `application/ports/shelf-locations.port.ts`, `persistence/sql-dispatch-board.reader.ts`, `persistence/sql-shelf-locations.ts`, sus dos falsos y sus dos contratos en `testing/`, y sus e2e en `test/orders/`.
  - Comprueba: los dos contratos en los dos lados; con 301 quedan los más recientes, una variante sin fila de stock y la medianoche de La Paz.

- [x] 2.5 [orders: domain, infrastructure, testing] Historial (D2, D3).
  - Crea `domain/order-history.reader.port.ts`, `persistence/sql-order-history.reader.ts`, su falso, su contrato y `test/orders/sql-order-history.reader.e2e-spec.ts`.
  - Comprueba: el contrato en los dos lados; una persona que ya no existe sale como «Personal»; OD «Deleted with its order», con `logOf(orderId)` en `src/privacy/testing/in-memory-retention.harness.ts`, `in-memory-retention.repository.ts`, `retention-orders.cases.ts` y `test/privacy/retention-sql.ts`.

- [x] 2.6 [orders: application, infrastructure, testing] Si el par volvió (D3).
  - Crea `application/ports/return-restock.port.ts`, `persistence/sql-return-restock.ts`, su falso, su contrato en `testing/` y `test/orders/sql-return-restock.e2e-spec.ts`.
  - Comprueba: el contrato en los dos lados, con un comando aplicado, uno pendiente, uno rechazado y uno que no existe.

## 3. API: acciones y rutas

- [x] 3.1 [orders: application] Lo que responde una acción (D5).
  - Crea `application/support/dispatch-data.ts` y `use-cases/describe-staff-order.use-case.ts` (firma en D3: contacto, líneas, estante y, en un `RETURNED`, `restock`). Modifica `dtos/order.dtos.ts`, `dtos/delivery.dtos.ts`, `dtos/desk.dtos.ts`, `support/delivery-result.ts`, `use-cases/get-order-contact.use-case.ts` y `use-cases/list-orders.use-case.ts`, con sus `.spec.ts`.
  - Suma a `PERSONAL_KEYS` de `use-cases/order-results-whitelist.spec.ts` y a `FORBIDDEN_KEYS` de `src/agent/testing/order-lookup.contract.ts` las nueve claves de D5. Modifica `test/orders/orders-read-api.e2e-spec.ts`: claves del pedido, de la línea y del contacto.
  - Comprueba: OD «Staff see whether each returned pair is back in stock»; la respuesta no lleva `linkCode`; DK «Each listed order shows what a person needs»; en `public-order.spec.ts`, OD «The new data never leaves staff routes».

- [x] 3.2 [orders: application] Avanzar y volver (D5).
  - Modifica `use-cases/advance-delivery.use-case.ts`: `step` suma `SENT` y la forma de `execute` no cambia. Crea `use-cases/step-back-delivery.use-case.ts` (`{ orderId, from, at, by, onlyPaid }`). Con sus `.spec.ts`.
  - Comprueba: OD «A paid order is marked prepared», «A prepared order is marked delivered», «A prepared order leaves for delivery» y «A step goes back one at a time».

- [x] 3.3 [orders: application] Entrega, nota y seguimiento (D5).
  - Modifica `use-cases/set-delivery.use-case.ts`: `SetDeliveryCommand` suma `by` y los campos opcionales de D5, y todos los inválidos van en un solo 422, con el orden de D5. Ajusta su llamada en `test/orders/order-live-notices.e2e-spec.ts` y `public-orders-live-api.e2e-spec.ts`. Crea `use-cases/set-order-text.use-case.ts`. Con sus `.spec.ts`.
  - Comprueba: OD «The delivery mode and address are set by staff», «A terminal shipment names its destination», «A pickup can have an appointment» y «Staff leave a tracking and a warehouse note».

- [x] 3.4 [orders: application] Problema y cierre (D5, D6).
  - Crea `use-cases/order-problem.use-case.ts` y `use-cases/return-order.use-case.ts`, con sus `.spec.ts`.
  - Comprueba: OD «A problem stops the order until it is solved» y «A paid order that cannot be delivered is closed with a return».

- [x] 3.5 [orders: application] Tablero e historial (D4).
  - Crea `use-cases/get-dispatch-board.use-case.ts`, `use-cases/get-order-history.use-case.ts` y `dtos/dispatch.dtos.ts`, con sus `.spec.ts`.
  - Comprueba: DB «Each board item carries what the warehouse needs» y OD «Each order keeps its delivery history».

- [x] 3.6 [orders: infrastructure] Controladores y cuerpos (D5).
  - Crea `http/order-dispatch.controller.ts` con las rutas nuevas, registrado antes que `orders.controller.ts` para que `dispatch` no se lea como `:id`. Los dos controladores responden con `DescribeStaffOrderUseCase`. Modifica `http/orders.controller.ts`, `http/orders.dto.ts` (cuerpos nuevos con solo la forma, como `setDeliverySchema`: cada campo `z.string().nullish()` y `restockLines` `z.array(z.number()).nullish()`, porque la falta la responde el caso de uso con 422; `note` y `tracking` de su `PUT`, `z.string().nullable()`), `orders.dto.spec.ts` y `orders.module.ts`. Los `POST` nuevos llevan `@HttpCode(200)`, y cada caso de uso nuevo empieza con `isOrderId`.
  - Comprueba: `orders.dto.spec.ts` (`linkCode` no sale; un campo ausente llega como `undefined`, no como null; `{}` pasa en `step-back`, `problem` y `return`, y no pasa en `note` ni en `tracking`).

- [x] 3.7 [orders: pruebas] Las rutas de punta a punta.
  - Crea `test/orders/orders-dispatch-api.e2e-spec.ts`. Modifica `orders-delivery-api.e2e-spec.ts`, `orders-list-api.e2e-spec.ts`, `orders-create-validation-api.e2e-spec.ts`, `orders-payment-api.e2e-spec.ts` (sus tablas de rutas por rol, id inexistente e id sin forma de uuid suman las nuevas) y `public-orders-api.e2e-spec.ts`, todas en `test/orders/`, y `test/gate/order-delivery.e2e-spec.ts`: su pedido a domicilio ahora pasa por «salió».
  - Comprueba: DB «The board reads every open paid order at once», OL «Order routes are restricted by role», DK «Paid orders are listed by delivery step» («Unknown step» y «Group is ignored»), OD «Staff responses carry the delivery» (también el estante por línea) y «New orders ask only for home delivery or pickup». Además, `{}` en `step-back`, `problem` y `return` da 422, y en `note` y `tracking`, 400 sin borrar el texto.

- [x] 3.8 [orders: pruebas] Concurrencia.
  - Crea `test/orders/orders-dispatch-concurrency.e2e-spec.ts`: 20 rondas de cada par a la vez sobre el mismo pedido: «salió» con «salió», «entregado» con «entregado», «entregado» con «volver un paso», «cerrar» con «entregado» y «cerrar» con «cerrar».
  - Comprueba: un solo paso final, una sola entrada de historial por cambio real y un solo `order.returned` por pedido.

## 4. API: los pares que vuelven

- [x] 4.1 [inventory: application] Ingreso por devolución (D6).
  - Crea `src/inventory/application/use-cases/enqueue-order-return.use-case.ts` con su `.spec.ts` y lo registra en `inventory.module.ts`. Puertos, motivo y clave en D6; solo captura `IdempotencyConflictError`.
  - Comprueba: OD «Type or variant switched off» y «Line of two pairs», repetir la entrega, repetirla con el tipo desactivado entre medio, y una línea que se encola mientras la otra falla: al reintentar, cada una una vez.

- [x] 4.2 [inventory: infrastructure] El evento (D6).
  - Modifica `src/inventory/infrastructure/events/order-event.reader.ts` (`RETURNED`, sin `reservationId`), `order-events.subscriber.ts` (se bifurca, D6), su `.spec.ts` y `test/inventory/order-events-subscriber.e2e-spec.ts`.
  - Comprueba: OD «Returned pairs go back to stock once» de punta a punta: el e2e publica `OrderReturned` (1.5) con `EventOutbox.publish`, como hace hoy con `OrderPlaced`, y mira el stock con su movimiento. No usa rutas ni casos de uso de `orders`.

## 5. Panel: la base

- [x] 5.1 Tipos y textos (D8).
  - Modifica `src/lib/orders.ts` (modalidades, pasos, fila, filtros `por-entregar` y `entregados`, `normalizeOrder`). Crea `src/lib/delivery-steps.ts` (acción siguiente, «Volver a…» y textos por paso y modalidad, y los del historial y los motivos, de las tablas de D8) y `src/lib/dispatch.ts` (tipos del tablero, columnas, filtro, búsqueda, cantidades, textos de aviso y de cita, horas desde `serverNow`). Con sus `.test.ts`.
  - Comprueba: las tres `.test.ts`, con el texto de cada `kind` y de cada motivo; la búsqueda ignora mayúsculas y tildes.

- [x] 5.2 Menú, mensaje, botón y entrada (D9, D10, D12).
  - Modifica `src/lib/nav.ts` (Casos 1, Pedidos 2, Despacho 3, Inventario 4, Clientas 5, Categorías 6, Cuentas 7; para Despacho, `/despacho` va antes que `/pedidos`), `src/lib/icons.ts`, `src/components/ui/toast.tsx` (`single`, `tone` y `--toast-bottom`), `src/components/ui/button.tsx` (`size` `default` y `card`; las tres clases de tamaño salen de la base) y `src/lib/client-api.ts` (el 401 pone en `next` la ruta con su consulta; corte con `AbortSignal` opcional), con sus pruebas.
  - Comprueba: CB «The board works on a phone» («Menu by role»), DB «Session ended», y el mensaje único: el nuevo reemplaza al anterior, espera con el dedo o el foco encima, y su «Deshacer» no acepta toques los primeros 500 ms.

- [x] 5.3 Alto de pantalla y volver al mismo lugar (D9, D11, D12).
  - Crea `src/lib/return-place.ts` (alturas con `clearPlaces()`, y destino del enlace de arriba desde `referrer`) con su `.test.ts`. Modifica `src/layouts/AdminLayout.astro` (`mode` `page` o `board`, y el teclado cerrado con «atrás» de D11), `src/styles/global.css` (`data-action-bar`, campo de texto con foco según D11 y `--toast-bottom`), `src/components/comunes/SignOutDialog.tsx` (borra las alturas al salir) y `src/lib/client-api.ts` (el 401 también las borra), con sus pruebas.
  - Comprueba: `return-place.test.ts` con dos direcciones distintas, sin `sessionStorage`, con una altura mayor que la lista, sin la búsqueda en la llave, con `referrer` de fuera y con una pestaña nueva (`history.length` 1); un 401 borra las alturas.

## 6. Panel: el tablero

- [x] 6.1 Leer y marcar (D10).
  - Crea en `src/components/despacho/`: `useDispatch.ts` (lecturas, orden y toque en curso) y `useStep.ts` (paso, corte a los 10 s, `undo` y `undoMany` con `at`), con sus `.test.ts`.
  - Comprueba: DB «The board stays fresh without moving under the finger», «Cards keep their place while the board refreshes», «Without a connection nothing is lost» y «A step marked by mistake is undone» («The message changes just before the tap» va en 5.2).

- [x] 6.2 Tarjeta y columnas (D8, D9).
  - Crea `DispatchCard.tsx`, `DispatchColumn.tsx`, `DispatchBoard.tsx` (monta `ToastProvider`; guarda y recupera la altura de cada columna con `return-place.ts`) y `src/pages/despacho.astro` (`mode` `board`). Con pruebas.
  - Comprueba: DB «The board has three columns and one tap per step», «Column finished» y «Empty columns»; los 500 ms sin aceptar otro paso, con el foco ya en la tarjeta siguiente.

- [x] 6.3 Pestañas y deslizar (D9).
  - Crea `DispatchTabs.tsx` con su `.test.tsx`. Modifica `DispatchBoard.tsx` y `DispatchColumn.tsx`: monta las pestañas, el deslizado, `inert` con el ciclo de D9 y la columna en la dirección con `replaceState`.
  - Comprueba: `DispatchTabs.test.tsx` (número, marca, y `inert` fuera de la columna destino antes de llevar el foco a su título; a 1024 px ninguna lo lleva); DB «On a phone one column fills the screen», en 8.1.

- [x] 6.4 Filtro, búsqueda y avisos (D8).
  - Crea `DispatchFilters.tsx` y `AlertStrip.tsx`, con sus `.test.tsx`. Modifica `DispatchBoard.tsx`: los monta arriba, en una sola fila en el teléfono, con el título solo para lectores de pantalla (D9), y guarda filtro y búsqueda en la dirección.
  - Comprueba: DB «The board filters and searches on the spot» y «What needs attention is one tap away».

- [x] 6.5 Grupo de terminal (D10).
  - Crea `TerminalGroup.tsx` con su `.test.tsx`. Modifica `DispatchColumn.tsx`: lo monta al final de «Listos», y esos pedidos no salen como tarjetas.
  - Comprueba: DB «Terminal orders leave together».

## 7. Panel: la página del pedido

- [x] 7.1 La página y su resumen (D11).
  - Crea `src/pages/pedidos/[id].astro` y en `src/components/pedidos/`: `OrderPage.tsx` (monta `ToastProvider`, pinta el enlace de arriba de D12, ordena las piezas como D11 y muestra «No encontramos este pedido» si el id no es un uuid o la API responde 404), `OrderSummary.tsx` (pares con estante, avisos, clienta y «Abrir chat») y `useOrderActions.ts` con el sondeo de «Confirmando…» de `OrderDetail.tsx`, el corte a los 10 s y el descarte de lecturas viejas. «Deshacer» y «Volver a…» mandan `from` y `at` con la hora del paso que trae el pedido leído (D10). Con pruebas.
  - Comprueba: AO «The order detail shows what is needed to charge» y «Slow reading after an action»; «Each order has its own page» («Dispatch opens an unpaid order»); «The delivery is edited from the detail» («Network error while marking»), y los escenarios de pago, cancelación y avisos que hoy prueba `OrderDetail.test.tsx`, pasados a la página con sus mismos textos.

- [x] 7.2 Pasos y acción principal (D11).
  - Crea `OrderSteps.tsx` (con `tabindex="-1"`: recibe el foco cuando ya no hay acción principal), `OrderHistory.tsx` y `ActionBar.tsx`, con sus pruebas. `ActionBar` lleva también «Confirmar pago» antes del pago, y «Cancelar pedido» va al final de la página; las dos conservan su ventana, sobre `components/ui/dialog.tsx`.
  - Comprueba: AO «The page shows where the order is» y «A delivery step is marked from the order page»; de «The delivery is edited from the detail», «Delivery block before payment» y, en «Add the address», que la acción principal vuelve a «Listo».

- [x] 7.3 La entrega (D8, D11).
  - Crea `DeliverySection.tsx`, `DeliveryForm.tsx` y `AppointmentField.tsx` (día y hora con `components/ui/select`), con sus pruebas. `DeliverySection` no se muestra, como hoy `DeliveryBlock.tsx`, en un pedido `CANCELLED` ni `REJECTED`.
  - Comprueba: AO «The delivery is edited from the detail», menos lo que va en 7.1 y 7.2.

- [x] 7.4 Nota, seguimiento y problema (D11).
  - Crea `OrderTexts.tsx` y `OrderProblem.tsx`, con sus pruebas.
  - Comprueba: AO «Note and tracking are written on the page» y «A problem is reported from the page».

- [x] 7.5 Cerrar con devolución (D11).
  - Crea `ReturnDialog.tsx` sobre `components/ui/dialog.tsx` y `RestockNote.tsx` (si cada par volvió), con sus pruebas.
  - Comprueba: AO «A paid order is closed from the page» y «A closed order says whether each pair is back in stock».

- [x] 7.6 La lista (D12).
  - Modifica `OrdersBoard.tsx` (filas como enlaces, dos filtros, altura al volver; deja de leer y escribir `pedido` en la dirección y de abrir la ventana) y `DeliveryStep.tsx`, con sus pruebas.
  - Comprueba: AO «Each row shows the order at a glance», «The Paid tab is the dispatch list», «Each paid row shows how it is delivered» y «Coming back to the list keeps the place» («Back to a search»).

- [x] 7.7 Los demás enlaces, y borrar la ventana (D11, D12).
  - Modifica `src/pages/pedidos.astro` (redirección de D11, también con un valor que no es un uuid), `src/components/casos/CaseCard.tsx`, `src/components/casos/CaseBoard.test.tsx` (espera `/pedidos/<id>`), `src/pages/clientas.astro` (pasa la consulta) y `src/components/clientas/CustomersBoard.tsx` (pedidos como enlaces; búsqueda, página y ficha en la dirección), con sus pruebas. Borra `OrderDetail.tsx`, `DeliveryBlock.tsx` y sus pruebas.
  - Comprueba: AO «Each order has its own page» («Open from the customer») y «Coming back to the list keeps the place» («Back to the customer» y «Customer no longer on that page»). `grep -rnE "OrderDetail|DeliveryBlock|[?&]pedido=|[sg]et\('pedido'" src` solo encuentra la redirección y su prueba.

## 8. Panel: en el navegador

- [x] 8.1 Despacho (D9, D10).
  - Reescribe `e2e/despacho.spec.ts` y súmalo al proyecto de computadora en `playwright.config.ts`. Recorre recojo, Yango y terminal de «Por preparar» a «Entregado», un «Deshacer», un grupo de terminal que se deshace, una cita y un cierre con devolución con el par de vuelta en el inventario.
  - Además: desliza a «Listos» y mira pestaña y dirección; prepara el último y lee «Todo preparado» con «Ver listos»; recorre con Tab y mira el foco tras marcar; abre una tarjeta en otra pestaña y vuelve; toca «atrás» tras deslizar; mide dos tarjetas completas a 360 × 740; y mira la zona de toque del botón con `document.elementFromPoint` 3 px por encima y por debajo de su borde, porque `boundingBox()` mide 36 px.
  - El emulador no tiene barra inferior ni teclado: comprueba por estilo calculado que el final de la columna y la barra de la acción suman `env(safe-area-inset-bottom)`.
  - Comprueba: DB «On a phone one column fills the screen», «The board looks balanced on the team's phones» y «Coming back to the board keeps the place», en iPhone 15 (WebKit, 393 px), 360 px y computadora.

- [x] 8.2 Pedidos, clientas y permisos.
  - Modifica `e2e/pedidos.spec.ts`, `e2e/customers.spec.ts`, `e2e/permisos.spec.ts`, `e2e/layout.spec.ts` y `e2e/cases.spec.ts` (menú por rol a 360 px).
  - Comprueba: en `pedidos.spec.ts`, AO «Open from the list», «Old link», «Direct link», «From a case» y «Opened in a new tab»; AO «The page keeps one main action within reach», «What each role sees on the Orders screen», «The Orders screen keeps the panel's touch and accessibility rules», y volver a la ficha de la clienta.

## 9. Tienda

- [x] 9.1 Estados y modalidad (D13).
  - Modifica `src/lib/order-status.ts`, `src/lib/orders.ts`, `src/pages/pedido/[id].astro`, sus pruebas (`src/lib/order-status.test.ts`, que fija los textos de hoy, `src/pages/order-page.test.ts` y `src/pages/account-lists.test.ts`), `e2e/live-order-status.spec.ts` y `e2e/support/orders.ts` (`setDeliveryMode` con ciudad y nombre para `TERMINAL`; ayudantes para salir, volver un paso y cerrar). El tipo de modalidad de `src/lib/checkout-post.ts` sigue con dos valores.
  - Comprueba: SC «The order page explains each state», «The order page refreshes itself» y «The order page says how the order is delivered»; en `order-status.test.ts`, `RETURNED` es final y un paso o una modalidad que no conoce se lee «Pagado»; en `account-lists.test.ts`, el nombre del pedido con devolución en «Mis pedidos».

- [x] 9.2 Privacidad.
  - Modifica `src/pages/privacidad.astro` y su prueba: la lista de lo que se guarda, «Quién lo ve» (hoy dice que no se comparte con nadie) y «Qué queda después de borrar» (hoy solo nombra el nombre y el WhatsApp).
  - Comprueba: SAP «The privacy policy is public and linked» y «The privacy page names the shipping data».

## 10. Documentos

- [x] 10.1 Arquitectura, operación y estándar.
  - Modifica `services/api/ARCHITECTURE.md` (el punto «La entrega de un pedido pagado», los lectores nuevos y lo que hace `OrderEventsSubscriber` con `order.returned`), `docs/operacion.md` (despliegue, recargar el panel y vuelta atrás de `design.md`; las tres frases de D6 sobre los pares que vuelven; y cómo usar «Despacho» en media página), `.ux/standard/components.md` (pestañas con columnas deslizables, barra de acción, mensaje único; el pedido sale de la lista de ventanas pendientes) y `.ux/standard/CHANGELOG.md`.
  - Anota en `openspec/ROADMAP.md` el estado de la parte 2, que las devoluciones y el borrado de datos a pedido van en cambios propios y que la ficha de la clienta y el detalle del caso pasan a página con la parte 3.
  - Comprueba: cada comando de `docs/operacion.md` que cambió corre en 11.2.

## 11. Cierre (quien coordina)

- [x] 11.1 Correr todo una vez, todo en 0. Arreglar lo que falle.
  - `pnpm check:full`, con la tienda construida con `SITE_URL=https://tienda.example.bo`.

- [ ] 11.2 Probar en el stack local, sin borrar datos.
  - Antes: copia de la base y las tres imágenes de ahora con la etiqueta `antes-despacho`. Reconstruir la API y después la tienda y el panel, con una pestaña del panel viejo abierta en un pedido a domicilio listo.
  - Comprueba: los pedidos de antes siguen en su paso; los tres recorridos completos con la página de la clienta abierta al lado; un cierre con devolución sube el stock en 1 y la página dice «Volvió a Inventario»; la pestaña vieja recibe un 409 y, al recargarla, ofrece «Salió».
  - Ensaya la vuelta atrás: un `migration:revert`, las imágenes guardadas y abrir «Pedidos» y la tienda. Después vuelve a la versión nueva.

- [ ] 11.3 Revisión de pantallas.
  - Capturas de `/despacho` (las tres columnas, con filtro, con aviso y vacía) y de la página del pedido (por pagar, por preparar, listo, en camino, con problema y cerrado) a 360 px en Chromium, en iPhone 15 (WebKit, 393 px), a 900 px y a 1280 px, con el contenido largo de DB «Long content on a small phone». Mirarlas una por una: nada en dos líneas, nada tapado, nada desproporcionado.
  - A mano, en un iPhone y un Android del equipo, antes de archivar: la barra de la acción, la última tarjeta de una columna, deslizar contra el gesto de atrás, la letra grande del teléfono y el teclado abierto en la dirección de entrega, también al cerrarlo con «atrás» en el Android.
  - `ux-check` sobre lo cambiado, con 0 hallazgos, e informe en `.ux/reports/dispatch-board.md`.

## Workflow follow-up

- Guardar en la rama local `dev`. Sin subir ni abrir PR hasta que el dueño lo pida.
- Archivar después de `live-order` y `long-sessions`, y actualizar el propósito de `order-delivery` con los cinco pasos.
