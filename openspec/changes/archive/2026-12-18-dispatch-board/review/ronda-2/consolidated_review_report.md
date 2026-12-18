# Revisión consolidada, ronda 2: dispatch-board

## Resumen

- Los nueve informes traen 35 hallazgos en bruto: 8 mayores y 27 menores. Unidos los repetidos, quedan **29: 0 bloqueantes, 6 mayores y 23 menores**. No se descarta ninguno entero; sí partes de cinco, abajo.
- Los mayores: el 422 único de `PUT delivery`, el `?pedido=` que no es uuid, el ciclo de `inert`, la regla del foco que esconde el menú, el aviso «No volvió a Inventario» y el historial de los pedidos de antes sin prueba.
- De los 43 de la ronda 1, 24 quedan bien. Otros 19 quedaron a medias o su arreglo abrió algo nuevo, y cada uno tiene aquí su R2-NN.
- Cada arreglo dice el archivo, el texto de hoy y el texto nuevo. Las descripciones de requisito que cambian se contaron y quedan en 500 caracteres o menos. Tres arreglos pasaban de 500 y se movieron a un escenario o a `design.md`.

## Estado de los 43 hallazgos de la ronda 1

**Confirmados (24):** DB-01, 02, 03, 04, 05, 08, 10, 12, 13, 14, 15, 16, 17, 18, 20, 23, 25, 28, 29, 31, 34, 35, 36 y 38.

**A medias, o con un arreglo que abrió algo nuevo (19):**

| DB | Qué falta | R2 |
|---|---|---|
| DB-06 | El aviso «No volvió» no sabe del registro a mano | R2-05 |
| DB-07 | La página no dice que manda `at` | R2-17 |
| DB-09 | Claves de `contact` y lugar de `restock` en el contrato | R2-09, R2-10 |
| DB-11 | El 422 que depende de lo guardado, y el `null` | R2-01 |
| DB-19 | La regla `:focus` y el título del teléfono | R2-04, R2-28 |
| DB-21 | `size: 'card'` sin las clases de los 44 px | R2-20 |
| DB-22 | «Pagado», «Camino» del boceto y la línea de un cerrado | R2-24 |
| DB-24 | La regla de 500 ms y el lugar de «Deshacer» | R2-16, R2-19 |
| DB-26 | Cuándo se pone y se quita `inert` | R2-03 |
| DB-27 | Destino por defecto y `document.referrer` en el servidor | R2-23, R2-25 |
| DB-30 | Si el lote de terminal se fija al tocar | R2-18 |
| DB-32 | Métodos de `Order` y la lista de tasks.md:9 | R2-26 |
| DB-33 | `order-status.test.ts` y la prueba del historial de antes | R2-07, R2-06 |
| DB-37 | Orden de las líneas, la nota y `returnedBy` en el evento | R2-14, R2-13 |
| DB-39 | Los cuerpos nuevos darían 400 en lugar de 422 | R2-11 |
| DB-40 | `?pedido=` que no es uuid; el 401 no borra las alturas | R2-02, R2-08 |
| DB-41 | 7.3 cita escenarios que construyen 7.1 y 7.2 | R2-27 |
| DB-42 | Reglas de `DeliveryBlock` sin dueño | R2-21, R2-22 |
| DB-43 | «14 días» y «cancelado ni rechazado» | R2-29, R2-21 |

## Hallazgos

### Mayores

#### R2-01 `PUT delivery`: lo que depende de lo guardado no entra en el 422 único, y `null` en un dato obligatorio no tiene respuesta
- **Dónde:** design.md:97, :162, :186; tasks.md:31 (1.4) y :83 (3.3); order-delivery/spec.md:71 y :89-91.
- **Qué falla:** D5 pide un solo 422, pero la falta de `address`, `city` o `recipientName` frente a lo guardado solo se sabe dentro de `modify`, y el plan solo lleva ahí `PICKUP_PAST`. «Missing data» exige 422 en `city`, `recipientName` y `recipientPhone` a la vez. Si se valida antes de `modify`, como hoy, sale solo el teléfono. Además D1 dice «null borra»: un `address: null` en un `DELIVERY` `PREPARED` rompe `CK_orders_delivery_ready_address` y sale como 500.
- **Prueba:** `set-delivery.use-case.ts:48` valida antes de `modify`. `order-delivery.ts:11` tiene `'DONE' | 'CONFLICT'`. `order-delivery.ts:50-51` lanza un `Error` plano. El e2e `orders-delivery-api.e2e-spec.ts:183-196` espera hoy el 422 antes de tocar el pedido.
- **Severidad:** informe 01 lo dio como menor e informe 02 como mayor. Queda **mayor**: tienen la misma causa y una de las dos salidas es un 500.
- **Arreglo:**
  - design.md:97, hoy: «Si la cita nueva ya pasó, `PICKUP_PAST` (422 en `pickupAt`).»
    Nuevo: «Antes de mirar el paso, y sin cambiar nada, devuelve `INVALID` con los campos que no valen frente a lo guardado: `address` con `DELIVERY`, o `city` y `recipientName` con `TERMINAL`, si faltan o llegan null; y `pickupAt` si la cita nueva ya pasó.»
  - design.md:162, hoy: «- `SetDeliveryUseCase` junta todos los campos inválidos en un solo 422. «La cita ya pasó» se decide dentro de `modify`, porque depende de la cita guardada.»
    Nuevo: «- `SetDeliveryUseCase` junta todos los campos inválidos en un solo 422. Un `deliveryMode` que no existe es 422 enseguida. Si no, revisa la forma de cada dato (largo, teléfono, hora con desfase) y guarda los errores sin lanzar. Dentro de `modify`, en este orden: Despacho con un pedido sin pagar, 404; los errores de forma junto con el `INVALID` de `setDeliveryChange`, en un solo `FieldValidationError`; y después `CONFLICT`, 409. Como hoy, un 422 va antes que un 409.»
  - design.md:186, hoy: «- `deliveryMode` es obligatorio. Con `DELIVERY` y sin `address`, vale la guardada; si no hay, 422. Igual `city` y `recipientName` con `TERMINAL`.»
    Nuevo: «- `deliveryMode` es obligatorio. Con `DELIVERY` y sin `address`, vale la guardada; si no hay, 422. Igual `city` y `recipientName` con `TERMINAL`. Un null en uno de esos datos que el modo exige es 422 en su campo, no un borrado.»
  - tasks.md:31, hoy: «y `PICKUP_PAST`, que se suma a `SetDeliveryResult`, si la cita nueva ya pasó.»
    Nuevo: «y `INVALID` con sus campos, que se suma a `SetDeliveryResult` (D1): lo que el modo exige y falta o llega null, y la cita nueva que ya pasó.» En su «Comprueba», sumar: «`INVALID` con `address` null en un `PREPARED` a domicilio, y con ciudad y nombre faltantes en `TERMINAL`».
  - tasks.md:83, hoy: «y todos los inválidos van en un solo 422.»
    Nuevo: «y todos los inválidos van en un solo 422, con el orden de D5.»
  - order-delivery/spec.md:71, hoy: «Un dato sin enviar MUST quedar como estaba y null lo borra; lo ajeno al modo MUST quedar nulo.»
    Nuevo: «Lo no enviado MUST quedar como estaba; null lo borra, o da 422 si el modo lo exige. Lo ajeno al modo MUST quedar nulo.» (La descripción queda en 494 caracteres.)
  - order-delivery/spec.md, después de «Address too short or missing», escenario nuevo:
    ```
    #### Scenario: Required data sent as null
    - **WHEN** Atención guarda `DELIVERY` con `address` null en un pedido a domicilio `PREPARED` con dirección
    - **THEN** recibe 422 en `address` y la dirección sigue igual
    ```
- **Revisores:** 01, 02.

#### R2-02 `?pedido=` con un valor que no es uuid: nadie muestra «No encontramos este pedido»
- **Dónde:** admin-orders/spec.md:117 y :127-133; design.md:382; tasks.md:155 (7.1), :175 (7.6) y :179-180 (7.7).
- **Qué falla:** AO pide el mensaje con un id que no existe, con uno que el rol no ve y con un `pedido=` que no es uuid. 7.7 redirige solo un uuid y no dice qué pasa con lo demás: la persona queda en la lista sin mensaje y «Old link» de 8.2 falla. 7.1 tampoco construye el mensaje para un 404, y nadie cita «Dispatch opens an unpaid order». Además `OrdersBoard.tsx` sigue leyendo y escribiendo `pedido`, y el grep de 7.7 no lo encuentra.
- **Prueba:** `OrdersBoard.tsx:55` lee `params.get('pedido')`, `:64` hace `params.set('pedido', …)` y `:507-512` abre `OrderDetail`. `OrderDetail.tsx` no tiene texto de «no encontrado». `proxy-paths.ts:4` deja pasar cualquier `orders/...`.
- **Decisión entre los dos caminos:** el valor que no es uuid no va en la redirección ni a la API. `/pedidos/<valor>` con `../` o `%2F` resolvería a otra ruta del panel. Por eso todo valor que no es uuid va a una ruta fija, `/pedidos/no-encontrado`. Esa ruta usa el mismo estado de «no encontrado» que el 404 y que Despacho con un `RESERVED`: un solo estado y no dos. Se descarta el aviso dentro de la lista que propone el informe 06, porque sería un segundo estado en `OrdersBoard`.
- **Arreglo:**
  - design.md:382, hoy: «- `pages/pedidos.astro` redirige `?pedido=<id>` en el servidor, solo si es un uuid. El enlace del caso pasa a la dirección nueva.»
    Nuevo: «- `pages/pedidos.astro` redirige `?pedido=` en el servidor: con un uuid, a `/pedidos/<id>`; con cualquier otro valor, a `/pedidos/no-encontrado`. El valor recibido nunca va en la redirección. `pages/pedidos/[id].astro`, con un id que no es uuid, muestra «No encontramos este pedido» con un enlace a «Pedidos» sin llamar a la API; con un 404 de la API, lo mismo. Ese estado deja ver el menú. El enlace del caso pasa a la dirección nueva.»
  - tasks.md:155 (7.1), hoy: «`OrderPage.tsx` (monta `ToastProvider`, pinta el enlace de arriba de D12 y ordena las piezas como D11)»
    Nuevo: «`OrderPage.tsx` (monta `ToastProvider`, pinta el enlace de arriba de D12, ordena las piezas como D11 y muestra «No encontramos este pedido» con un enlace a «Pedidos» si el id no es uuid o la API responde 404)». En su «Comprueba», sumar: «AO «Each order has its own page» («Dispatch opens an unpaid order»)».
  - tasks.md:175 (7.6), hoy: «Modifica `OrdersBoard.tsx` (filas como enlaces, dos filtros, altura al volver)»
    Nuevo: «Modifica `OrdersBoard.tsx` (filas como enlaces, dos filtros, altura al volver; deja de leer y escribir `pedido` en la dirección y de abrir `OrderDetail`)».
  - tasks.md:179 (7.7), hoy: «`src/pages/pedidos.astro` (redirección solo con un uuid)»
    Nuevo: «`src/pages/pedidos.astro` (redirección de D11: un uuid a `/pedidos/<id>` y lo demás a `/pedidos/no-encontrado`)».
  - tasks.md:180, hoy: «`grep -rn "OrderDetail\|DeliveryBlock\|?pedido=" src` solo encuentra la redirección.»
    Nuevo: «`grep -rn "OrderDetail\|DeliveryBlock\|pedido=\|'pedido'" src` solo encuentra la redirección de `pedidos.astro`.»
- **Revisores:** 06, 08, 09. El 09 lo dio como menor; queda mayor, como en 06 y 08, porque la prueba «Old link» no se puede cumplir.

#### R2-03 `inert` sin ciclo de vida: tocar una pestaña no mueve el foco y desde 1024 px puede quedar puesto
- **Dónde:** design.md:347-348 y :350; dispatch-board/spec.md:195-197; tasks.md:141 (6.3).
- **Qué falla:** al tocar una pestaña, D9 hace `scrollTo` y enfoca el título de una columna que todavía lleva `inert`. El navegador no enfoca un elemento `inert`, así que falla «Only the visible column is reachable». «Desplazamiento detenido» no tiene medida. Y nadie quita `inert` al pasar a 1024 px o más, por ejemplo al girar una tableta.
- **Prueba:** design.md:347 («lleva el foco al título de la columna») y :348 («se les quita al empezar a deslizar»).
- **Arreglo:**
  - design.md:347, hoy: «- Tocar una pestaña usa `scrollTo`, sin animación con «reducir movimiento», y lleva el foco al título de la columna.»
    Nuevo: «- Tocar una pestaña quita `inert` a la columna destino, usa `scrollTo`, sin animación con «reducir movimiento», y lleva el foco a su título con `focus({ preventScroll: true })`.» El resto de la línea queda igual.
  - design.md:348, hoy: «- Con el desplazamiento detenido, las columnas que no se ven llevan `inert`; se les quita al empezar a deslizar. La columna que se ve nunca lo lleva.»
    Nuevo: «- `inert` se calcula, no se guarda. Lo llevan las columnas que no se ven, solo por debajo de 1024 px (`matchMedia`) y con el desplazamiento detenido: 200 ms sin `scroll`, como en D10, o `scrollend` si el navegador lo tiene. Se quita al tocar la lista (`pointerdown`), con cada `scroll` y al pasar a 1024 px o más. La columna que se ve nunca lo lleva.»
  - tasks.md:141 (6.3), hoy: «`inert` en las columnas que no se ven»
    Nuevo: «`inert` en las columnas que no se ven, con el ciclo de D9». En su «Comprueba», sumar: «tocar una pestaña deja el foco en el título de la columna destino, y al pasar a 1024 px ninguna columna queda `inert`».
- **Revisores:** 05.

#### R2-04 La regla del campo con foco esconde el menú al tocar una casilla, y con el teclado cerrado en Android
- **Dónde:** design.md:379; tasks.md:127 (5.3); admin-orders/spec.md:157-159.
- **Qué falla:** `:has(main :is(input, textarea):focus)` también se cumple con casillas y opciones. En Android, Chrome enfoca la casilla al tocarla, así que tocar un filtro del tablero, una casilla de «Llevar los N» o una opción de modalidad esconde el menú, y en la página también la barra. Además, en Android, cerrar el teclado con «atrás» deja el campo con foco: la barra y el menú no vuelven hasta tocar otra cosa.
- **Prueba:** `components/ui/checkbox.tsx:22` y `option.tsx:28` son `input` nativos. `AdminLayout.astro:42` no fija `interactive-widget`, así que `visualViewport` cambia de alto con el teclado en los dos sistemas.
- **Decisión:** no se usa `:focus-visible`, como propone el informe 05. Un campo de texto la cumple siempre, así que no cambia nada. Se filtra por tipo de campo y se suma `visualViewport` para el teclado cerrado.
- **Arreglo:**
  - design.md:379, hoy: «- Con el foco en un campo de la página, la barra no se pinta y el menú tampoco (`:has(main :is(input, textarea):focus)`): el formulario tiene su propio «Guardar». Ningún estilo mueve bien una barra fija sobre el teclado del iPhone.»
    Nuevo: «- Con el foco en un campo de texto, la barra no se pinta y el menú tampoco: `:has(main :is(textarea, input:not([type=checkbox], [type=radio], [type=button], [type=submit])):focus)`. Las casillas y las opciones no cuentan. El formulario tiene su propio «Guardar». Ningún estilo mueve bien una barra fija sobre el teclado del iPhone. En Android, cerrar el teclado con «atrás» deja el campo con foco: `AdminLayout` escucha `visualViewport` y, cuando vuelve a su alto completo con un campo de texto enfocado, le quita el foco, y así vuelven la barra y el menú.»
  - tasks.md:127 (5.3), hoy: «`src/styles/global.css` (`data-action-bar`, campo con foco y `--toast-bottom`)»
    Nuevo: «`src/styles/global.css` (`data-action-bar`, campo de texto con foco según D11 y `--toast-bottom`)». En `AdminLayout.astro`, sumar: «y el oyente de `visualViewport` de D11». En su «Comprueba», sumar: «tocar una casilla no esconde el menú».
- **Revisores:** 05.

#### R2-05 «No volvió a Inventario» no se entera del registro a mano y empuja a sumar el par dos veces
- **Dónde:** admin-orders/spec.md:269; design.md:135 y :203; tasks.md:207 (10.1).
- **Qué falla:** `SqlReturnRestock` mira solo la clave `order-return:…`. Después de registrar el par a mano, la página sigue diciendo «Regístralo», y otra persona puede registrarlo otra vez. Además, una entrega que no llegó a intentarse, por ejemplo con la API caída, sigue pendiente y llega sola cuando vuelve, aunque hayan pasado los 10 minutos. La frase de D6 «a los 10 minutos ya no llega solo» es falsa en ese caso.
- **Prueba:** `typeorm-event-deliveries.ts:34-42` toma toda entrega `pending` con `available_at <= now`, también después de reiniciar. `delivery-policy.ts:4-5` hace 5 intentos. El Gerente revisa y reintenta por `GET` y `POST /inventory/event-deliveries` (`event-deliveries.controller.ts:10-24`).
- **Decisión:** se arregla con texto y operación, sin código nuevo. No se suma el escenario «Registered by hand» del informe 03: fijaría como regla una limitación y no evita nada. La limitación va a Risks.
- **Arreglo:**
  - admin-orders/spec.md:269, hoy: «o «No volvió a Inventario. Regístralo como Devolución de cliente.»»
    Nuevo: «o «No volvió a Inventario. Mira en Inventario si ya lo registraron; si no, regístralo como Devolución de cliente.»» (La descripción queda en 346 caracteres.)
  - design.md:203, hoy: «Los reintentos automáticos terminan en unos 8 segundos, así que a los 10 minutos ya no llega solo. Pero la entrega todavía se puede reintentar por la API: `docs/operacion.md` dice «Antes de reintentar…»»
    Nuevo: «Los reintentos automáticos terminan en unos 8 segundos. Pero una entrega que todavía no se intentó, por ejemplo con la API caída, sigue pendiente y llega sola cuando la API vuelve, aunque hayan pasado los 10 minutos. Y el aviso «No volvió» no se entera de un registro a mano. Por eso `docs/operacion.md` dice «Antes de registrar a mano un par que dice “No volvió a Inventario”, mira en Inventario si ya está, y que el Gerente mire si hay una entrega `order.returned` pendiente o en revisión», «Antes de reintentar…»» (sigue igual hasta el final).
  - design.md, en Risks, línea nueva: «- [Un par registrado a mano sigue diciendo «No volvió a Inventario»] → El texto pide mirar Inventario antes de registrar, y `docs/operacion.md` lo explica. Unirlo de verdad pediría que `orders` leyera los movimientos de Inventario.»
  - tasks.md:207 (10.1), hoy: «las dos frases de D6 sobre los pares que vuelven»
    Nuevo: «las tres frases de D6 sobre los pares que vuelven».
- **Revisores:** 03.

#### R2-06 El historial de los pedidos de antes no tiene tarea ni prueba
- **Dónde:** tasks.md:45-47 (2.1); design.md:237; order-delivery/spec.md:323-325.
- **Qué falla:** 2.1 enumera lo que se copia de D7 («`CHECK`, índices, tipos y el orden de la reversa») y deja fuera el relleno del historial. El escenario del historial de antes solo lo cita 3.5, con datos falsos y sin correr la migración. Si se olvida, un pedido entregado antes muestra solo el pago y ninguna prueba lo ve.
- **Prueba:** design.md:237; tasks.md:45 y :47.
- **Severidad:** queda **mayor**, como la dio el informe 08: la lista de 2.1 invita a olvidarlo y nada lo detecta.
- **Arreglo:**
  - tasks.md:45, hoy: «Los `CHECK`, índices, tipos y el orden de la reversa, tal cual en D7.»
    Nuevo: «Los `CHECK`, índices, tipos, el historial de los pedidos de antes y el orden de la reversa, tal cual en D7.»
  - tasks.md:47, sumar al final de «Comprueba»: «Y OD «Each order keeps its delivery history» («Orders from before»): sembrar un `PREPARED` y un `DELIVERED` antes de subir y leer después sus entradas en `order_delivery_log`, con la hora y la persona de cada paso.»
- **Revisores:** 08.

### Menores

#### R2-07 9.1 no nombra `order-status.test.ts`, que fija los textos viejos
- **Dónde:** tasks.md:197 (9.1).
- **Qué falla:** la prueba fija «Ya puedes recogerlo…», «Te escribimos por WhatsApp cuando salga.» y «Ya tienes tu pedido…». Tampoco tiene `RETURNED` en `isFinalOrder`. Falla con los textos nuevos de SC.
- **Prueba:** `apps/shop/src/lib/order-status.test.ts:44-51` y `:76-96`.
- **Severidad:** el informe 07 lo dio como menor y el 08 como mayor. Queda **menor**: 11.1 la corre y se arregla ahí; ningún texto equivocado llega a la clienta.
- **Arreglo:** tasks.md:197, hoy: «sus pruebas (`src/pages/order-page.test.ts` y `src/pages/account-lists.test.ts`)»
  Nuevo: «sus pruebas (`src/lib/order-status.test.ts`, `src/pages/order-page.test.ts` y `src/pages/account-lists.test.ts`)». En «Comprueba», sumar: «en `order-status.test.ts`, los textos nuevos de SC, `isFinalOrder` con `RETURNED`, y un paso o una modalidad desconocidos que se leen «Pagado»».
- **Revisores:** 07, 08.

#### R2-08 El 401 de `client-api.ts`: no dice qué guarda en `next` ni quién borra las alturas
- **Dónde:** design.md:388 y :393; tasks.md:123 (5.2) y :127 (5.3).
- **Qué falla:** D12 dice que las alturas se borran «con un 401», pero ninguna tarea lo hace, y 5.2 va antes de que nazca `return-place.ts`. «Guarda la ruta con su filtro» no dice dónde: hoy `next` lleva solo `pathname`.
- **Prueba:** `apps/admin/src/lib/client-api.ts:56-57`.
- **Arreglo:**
  - design.md:393, hoy: «- Con 401, `client-api.ts` guarda la ruta con su filtro.»
    Nuevo: «- Con 401, `client-api.ts` pone en `next` la ruta con su consulta (`pathname` y `search`; hoy solo `pathname`) y borra las alturas con `clearPlaces()` de `return-place.ts`.»
  - tasks.md:123 (5.2), hoy: «(el 401 guarda ruta y filtro; corte con `AbortSignal` opcional)»
    Nuevo: «(el 401 pone en `next` la ruta con su consulta; corte con `AbortSignal` opcional)».
  - tasks.md:127 (5.3), hoy: «Crea `src/lib/return-place.ts` (alturas, y destino del enlace de arriba desde `referrer`)»
    Nuevo: «Crea `src/lib/return-place.ts` (alturas con `clearPlaces()`, y destino del enlace de arriba desde `referrer`)». Y en la misma tarea, tras «`SignOutDialog.tsx` (borra las alturas al salir)», sumar: «y `src/lib/client-api.ts` (el 401 llama a `clearPlaces()`)». En «Comprueba», sumar: «un 401 borra las alturas».
- **Revisores:** 06 (la parte de `next`), 07, 08.

#### R2-09 El contrato de `contact` no dice si el pedido usa `phone` o `customerPhone`
- **Dónde:** design.md:172.
- **Qué falla:** la fila dice `phone` y `name`, pero `GET /orders/:id` responde hoy `customerPhone` y `customerName`. El e2e de 3.1 se escribiría a ciegas. Se conservan los nombres de hoy, porque el panel ya lee los dos.
- **Prueba:** `order.dtos.ts:61-66`; `get-order-contact.use-case.ts:30-32`; `apps/admin/src/lib/orders.ts:160-186`. Parte falsa del informe: `PERSONAL_KEYS` y `FORBIDDEN_KEYS` ya tienen los dos nombres (`order-results-whitelist.spec.ts:23`, `order-lookup.contract.ts:17`).
- **Arreglo:** design.md:172, hoy: «| `contact` | `phone`, `name`, `recipientName`, `recipientPhone`, `deliveryAddress`, `city` |»
  Nuevo, dos filas:
  «| `contact` del pedido (`GET :id` y las acciones) | `customerPhone` y `customerName`, como hoy, más `recipientName`, `recipientPhone`, `deliveryAddress` y `city` |»
  «| `contact` de la lista y del tablero | `phone` y `name`, como hoy, más lo que piden DK y DB «Each board item…» |»
- **Revisores:** 02.

#### R2-10 `restock` está en la fila de `OrderDispatchData`, pero no sale del pedido
- **Dónde:** design.md:171, frente a :137 y :188.
- **Qué falla:** `dispatchDataOf(order)` se arma solo con el pedido. `restock` necesita `ReturnRestockPort` y la hora, y lo suma `DescribeStaffOrderUseCase`.
- **Prueba:** design.md:135 y :137; tasks.md:74.
- **Arreglo:** design.md:171, hoy: «| Nivel del pedido, desde `OrderDispatchData` | `note`, `tracking`, `returnNote` (texto o null), `problem` (`{ kind, note, at }` o null) y `restock` (`{ lineNo, state }[]`) |»
  Nuevo, dos filas:
  «| Nivel del pedido, desde `OrderDispatchData` | `note`, `tracking`, `returnNote` (texto o null) y `problem` (`{ kind, note, at }` o null) |»
  «| Nivel del pedido, lo suma `DescribeStaffOrderUseCase` | `restock` (`{ lineNo, state }[]`, vacía si no es `RETURNED`), con `ReturnRestockPort` y `restockState` (D3) |»
- **Revisores:** 02.

#### R2-11 Los cuerpos nuevos «solo forma» darían 400 donde la spec pide 422
- **Dónde:** tasks.md:95 (3.6); order-delivery/spec.md:146, :237 y :264.
- **Qué falla:** si `from`, `at`, `kind`, `reason` o `restockLines` se escriben como obligatorios en Zod, un cuerpo sin ellos da 400 y no el 422 en su campo que piden las specs.
- **Prueba:** `orders.dto.ts:11-12` y `:38-41`: lo de hoy usa `.nullish()` justamente para eso.
- **Arreglo:** tasks.md:95, hoy: «`http/orders.dto.ts` (cuerpos nuevos, que validan solo la forma, y `open`, `closed` en la lista)»
  Nuevo: «`http/orders.dto.ts` (cuerpos nuevos con solo la forma, como `setDeliverySchema`: cada campo `z.string().nullish()` y `restockLines` `z.array(z.number()).nullish()`; la falta y el valor los valida el caso de uso con 422 en su campo, y solo un tipo equivocado da 400; y `open`, `closed` en la lista)». En «Comprueba», sumar: «`{}` en `step-back` y en `return` da 422, no 400».
- **Revisores:** 02.

#### R2-12 Falta la tabla de textos del historial y de los motivos de cierre
- **Dónde:** design.md:107-113 (D2) y :306-322 (D8); tasks.md:119 (5.1).
- **Qué falla:** la API devuelve `kind` y un `detail` crudo (`DELIVERED`, `city,pickupAt`, `PAIR_DAMAGED…`). Nadie dice qué frase ve el equipo, ni cómo se separa el tipo de la nota. Quien programe tendría que inventarlo.
- **Prueba:** la tabla de D8 no los trae; tasks.md:12 pide los textos «tal cual».
- **Arreglo:**
  - design.md:112, hoy: «| `PROBLEM`, `PROBLEM_SOLVED` | el tipo y, si hay, la nota |»
    Nuevo: «| `PROBLEM`, `PROBLEM_SOLVED` | el tipo, o `<tipo>: <nota>` si hay nota |»
  - design.md:113, hoy: «| `RETURNED` | el motivo y, si hay, la nota |»
    Nuevo: «| `RETURNED` | el motivo, o `<motivo>: <nota>` si hay nota |»
  - design.md, después de la tabla de nombres de D8 (tras la línea 322), bloque nuevo. Va después de R2-24, porque usa la fila «Línea de pasos» que suma ese arreglo:
    ```
    **Historial y motivos.** Cada línea del historial sale solo de `kind` y `detail`, con la hora («10:20» si es de hoy, «15/12 10:20» si no) y la persona (`by`). Los pasos usan los nombres de la tabla de arriba.

    | `kind` | Texto |
    |---|---|
    | `PAID`, `PREPARED`, `SENT`, `DELIVERED` | El nombre del paso en la fila «Línea de pasos» |
    | `STEP_BACK` | «Se deshizo: » y el paso que se dejó; por ejemplo, «Se deshizo: Entregado» |
    | `DELIVERY_CHANGED` | «Cambió la entrega: » y los datos, separados por coma |
    | `PROBLEM` | «Problema: » y el tipo; con nota, «. » y la nota |
    | `PROBLEM_SOLVED` | «Problema resuelto: » y el tipo |
    | `RETURNED` | El paso «Cerrado con devolución», «: » y el motivo; con nota, «. » y la nota |

    | Qué | Texto |
    |---|---|
    | Datos de la entrega | `mode` «modalidad», `address` «dirección de entrega», `city` «ciudad», `recipientName` «quién recibe», `recipientPhone` «teléfono de quien recibe», `pickupAt` «cita» |
    | Tipo de problema | Los de AO «A problem is reported from the page», en el orden `PAIR_MISSING`, `PAIR_DAMAGED`, `NOT_RECEIVED`, `OTHER` |
    | Motivo de cierre (ventana e historial) | `PAIR_MISSING` y `PAIR_DAMAGED` como el problema del mismo nombre; `NOT_DELIVERED` «No se pudo entregar»; `CUSTOMER_DECLINED` «Ya no lo quiere»; `OTHER` «Otro» |
    ```
  - tasks.md:119 (5.1), hoy: «textos por paso y modalidad, de la tabla de D8»
    Nuevo: «textos por paso y modalidad, y los del historial y los motivos, de las tablas de D8». En «Comprueba», sumar: «cada `kind` y cada motivo tienen su texto».
- **Revisores:** 02.

#### R2-13 «Nada de eso… en un evento» choca con `returnedBy` de `order.returned`
- **Dónde:** order-delivery/spec.md:114, frente a :275.
- **Qué falla:** la persona de cada paso no puede salir en un evento, pero `order.returned` lleva «quién lo cerró». Quien escriba la prueba del evento no sabe cuál de las dos manda. `returnedBy` en el evento es correcto: `OrderConfirmed` ya lleva `confirmedBy`.
- **Prueba:** spec.md:114 y :275; design.md:194.
- **Arreglo:** order-delivery/spec.md:114, hoy: «ni en un evento.»
  Nuevo: «ni en un evento, salvo `returnedBy` en `order.returned`.» (Unos 433 caracteres.)
- **Revisores:** 01.

#### R2-14 El cierre repetido no dice si cuenta el orden de las líneas ni la nota
- **Dónde:** design.md:99; order-delivery/spec.md:244; tasks.md:36 (1.5).
- **Qué falla:** `[1,2]` contra `[2,1]` puede dar 409 aunque sea lo mismo. Con `OTHER` y otra nota, no se sabe qué nota queda.
- **Prueba:** design.md:99 y spec.md:244 no definen la comparación.
- **Decisión:** no va en la descripción de spec.md:244, que pasaría a 512 caracteres. Va en D1 y en un escenario.
- **Arreglo:**
  - design.md:99, hoy: «Repetido con el mismo motivo y las mismas líneas, `SAME`; con otros, `CONFLICT`.»
    Nuevo: «Repetido con el mismo motivo y el mismo conjunto de líneas, en cualquier orden, `SAME`: la nota no se compara y queda la primera. Con otro motivo u otras líneas, `CONFLICT`.»
  - order-delivery/spec.md, después de «Closed twice with other data», escenario nuevo:
    ```
    #### Scenario: Closed twice the same way
    - **WHEN** Atención cierra un pedido con `OTHER`, una nota y `[1, 2]`, y después llega `OTHER` con otra nota y `[2, 1]`
    - **THEN** la segunda recibe 200 sin otro evento, y quedan la nota y las líneas de la primera
    ```
  - tasks.md:36, hoy: «repetido igual no publica otro evento»
    Nuevo: «repetido igual, también con las líneas en otro orden y otra nota, no publica otro evento».
- **Revisores:** 03.

#### R2-15 El «Deshacer» del mensaje puede cambiar de pedido bajo el dedo
- **Dónde:** design.md:372; tasks.md:124 (5.2).
- **Qué falla:** si llega un mensaje nuevo justo mientras se toca «Deshacer», el toque deshace el otro pedido.
- **Prueba:** design.md:372 («uno nuevo reemplaza al anterior»).
- **Arreglo:**
  - design.md:372, hoy: «Dura lo mismo que hoy, 6 s, y se queda mientras el dedo o el foco están encima.»
    Nuevo: «Dura lo mismo que hoy, 6 s, y se queda mientras el dedo o el foco están encima; mientras tanto, uno nuevo espera a que lo suelten para reemplazarlo. Así «Deshacer» nunca cambia de pedido bajo el dedo.»
  - tasks.md:124, hoy: «y que el mensaje nuevo reemplaza al anterior»
    Nuevo: «y que el mensaje nuevo reemplaza al anterior, salvo con el dedo o el foco encima, que espera».
- **Revisores:** 04.

#### R2-16 La regla de 500 ms no cubre una tarjeta que cambia de botón sin moverse
- **Dónde:** dispatch-board/spec.md:242; design.md:364.
- **Qué falla:** si Atención cambia la modalidad de un pedido listo, la tarjeta queda en su lugar y su botón pasa de «Salió» a «Entregado». Quien miró «Salió» entrega un pedido que no salió.
- **Prueba:** design.md:416; spec.md:242.
- **Arreglo:**
  - dispatch-board/spec.md:242, hoy: «Si la columna que se ve cambia de tarjetas o de orden por una lectura»
    Nuevo: «Si la columna que se ve cambia de tarjetas, de orden o del paso que ofrece una tarjeta por una lectura». (La descripción queda en 461 caracteres.)
  - design.md:364, hoy: «Cuando una tarjeta sale, o una lectura cambia la columna que se ve,»
    Nuevo: «Cuando una tarjeta sale, o una lectura cambia las tarjetas, el orden o el paso que ofrece alguna tarjeta de la columna que se ve,».
- **Revisores:** 04.

#### R2-17 La tarea de la página no dice que «Deshacer» y «Volver a…» mandan `at`
- **Dónde:** tasks.md:155 (7.1).
- **Qué falla:** D10:363 ya lo dice, pero 7.1 cita solo D11. Sin `at`, `step-back` da 422.
- **Prueba:** design.md:363; order-delivery/spec.md:146.
- **Arreglo:** tasks.md:155, hoy: «y el descarte de lecturas viejas.»
  Nuevo: «y el descarte de lecturas viejas. «Deshacer» y «Volver a…» mandan `from` y `at` con la hora del paso que trae el pedido leído (D10).»
- **Revisores:** 04.

#### R2-18 El grupo de terminal no dice si el lote se fija al tocar «Llevar los N»
- **Dónde:** design.md:370; tasks.md:150 (6.5).
- **Qué falla:** con mala señal el envío tarda. Si la persona desmarca una fila que aún no salió, el resultado depende de cómo se construya.
- **Prueba:** design.md:370-371.
- **Arreglo:**
  - design.md:370, al final de la línea, sumar: «El lote se fija al tocar «Llevar los N»: mientras se envía, las casillas y el botón llevan `aria-disabled` y cada fila que espera dice «Guardando…».»
  - tasks.md:150, en «Comprueba», sumar: «tocar una casilla durante el envío no cambia el lote».
- **Revisores:** 04.

#### R2-19 «Deshacer» devuelve la tarjeta «a su lugar» sin decir cuál
- **Dónde:** design.md:368.
- **Qué falla:** entre el paso y el «Deshacer», una lectura pudo quitar o sumar tarjetas.
- **Prueba:** design.md:368; dispatch-board/spec.md:242 («las nuevas al final»).
- **Arreglo:** design.md:368, hoy: «y «Deshacer» la devuelve a su lugar.»
  Nuevo: «y «Deshacer» la devuelve a su lugar: debajo de la tarjeta que tenía encima al salir, o primera si no tenía ninguna; si esa tarjeta ya no está, al final.»
- **Revisores:** 04.

#### R2-20 `size: 'card'` sin las clases que dan la zona de 44 px
- **Dónde:** design.md:355; tasks.md:186 (8.1).
- **Qué falla:** `after:-inset-y-1` solo no mide nada sin `relative`, `after:absolute` y `after:inset-x-0`. El botón tampoco queda encima del `after:inset-0` del enlace. Se tocaría en 36 px.
- **Prueba:** `components/ui/button.tsx:9`: la base no trae `relative`.
- **Arreglo:**
  - design.md:355, hoy: «`card`, con `min-h-9 px-4 text-sm` y una zona de toque de 44 px (`after:-inset-y-1`).»
    Nuevo: «`card`, con `relative z-10 min-h-9 px-4 text-sm after:absolute after:inset-x-0 after:-inset-y-1`: se ve de 36 px, se toca en 44 y queda encima de la zona del enlace.»
  - tasks.md:186, hoy: «y mide dos tarjetas completas a 360 × 740.»
    Nuevo: «y mide dos tarjetas completas a 360 × 740, y la zona de toque del botón con `document.elementFromPoint` 3 px por encima y por debajo de su borde, no con `boundingBox()`.»
- **Revisores:** 05.

#### R2-21 La página no dice que un pedido cancelado o rechazado no muestra «Entrega»
- **Dónde:** admin-orders/spec.md:80 y :94-96; tasks.md:163 (7.3).
- **Qué falla:** el texto nuevo («hasta que se entrega o se cierra») perdió «cancelado ni rechazado» de la spec vigente, y 7.3 no hereda la regla `isVisible` de `DeliveryBlock`. La página ofrecería «Cambiar» y recibiría siempre 409.
- **Prueba:** `DeliveryBlock.tsx:298-300`; order-delivery/spec.md:71 (409 en esos dos).
- **Decisión:** no va en la descripción de AO:80, que pasaría a 517 caracteres. Va en un escenario.
- **Arreglo:**
  - admin-orders/spec.md, después de «Delivery block before payment», escenario nuevo:
    ```
    #### Scenario: Cancelled or rejected order
    - **WHEN** Atención abre un pedido `CANCELLED` y otro `REJECTED`
    - **THEN** ninguno muestra el bloque «Entrega» ni «Cambiar»
    ```
  - tasks.md:163 (7.3), al final de «Crea…», sumar: «`DeliverySection` no se muestra en un pedido `CANCELLED` ni `REJECTED`, como hoy `isVisible` de `DeliveryBlock.tsx`.»
- **Revisores:** 06, 09.

#### R2-22 Tras la última acción, el foco no tiene adónde ir
- **Dónde:** admin-orders/spec.md:201 y :207-209; tasks.md:159 (7.2).
- **Qué falla:** tras «Entregado» no queda acción principal y la barra se desmonta: el foco cae en `body`. Hoy `DeliveryBlock` lo lleva al texto del paso.
- **Prueba:** `DeliveryBlock.tsx:262-271`.
- **Decisión:** no va en la descripción de AO:201, que pasaría a 530 caracteres. Va en el escenario.
- **Arreglo:**
  - admin-orders/spec.md:209, hoy: «se anuncia «Pedido A-0012 entregado» y el mensaje ofrece «Deshacer»»
    Nuevo: «se anuncia «Pedido A-0012 entregado», el mensaje ofrece «Deshacer» y el foco pasa a la línea de pasos».
  - tasks.md:159 (7.2), tras «Crea `OrderSteps.tsx`», sumar: «(con `tabindex="-1"`: recibe el foco cuando ya no hay acción principal)».
- **Revisores:** 06.

#### R2-23 El destino por defecto manda a «Despacho» pedidos que el tablero no muestra
- **Dónde:** design.md:390; admin-orders/spec.md:174 y :184-186.
- **Qué falla:** un `PAID` entregado o cerrado, abierto por un enlace directo, lleva a un tablero donde ese pedido no está.
- **Prueba:** dispatch-board/spec.md:10 (el tablero solo trae `PENDING`, `PREPARED` y `SENT`).
- **Arreglo:**
  - design.md:390, hoy: «Si no, `/despacho` con un `PAID` y `/pedidos` con los demás.»
    Nuevo: «Si no, `/despacho` con un `PAID` por entregar (`PENDING`, `PREPARED` o `SENT`) y `/pedidos` con los demás.»
  - admin-orders/spec.md:174, hoy: «a «Despacho» con un pedido pagado y a «Pedidos» con los demás.»
    Nuevo: «a «Despacho» con un pedido pagado sin entregar ni cerrar, y a «Pedidos» con los demás.» (La descripción queda en 376 caracteres.)
  - admin-orders/spec.md:185, hoy: «abre la página de un pedido `PAID` desde un enlace de fuera del panel»
    Nuevo: «abre la página de un pedido `PAID` por entregar desde un enlace de fuera del panel».
- **Revisores:** 06.

#### R2-24 Nombres de la línea de pasos: «Pagado» fuera de la tabla, «Camino» en el boceto y nada para un cerrado
- **Dónde:** design.md:261 y :312; admin-orders/spec.md:136.
- **Qué falla:** la línea de la página usa «Pagado», que no está en la tabla única de D8. El boceto dice «Camino» y «Entreg.». El requisito no dice qué muestra un pedido `RETURNED`.
- **Prueba:** design.md:306 («Una sola tabla para todas las pantallas»).
- **Arreglo:**
  - design.md, en la tabla de D8, después de la fila «Paso», fila nueva: «| Línea de pasos de la página | «Pagado» primero, y después los pasos desde «Listo». Un pedido cerrado termina en «Cerrado con devolución» en lugar de «Entregado» |»
  - design.md:261, hoy: «| Pagado  Listo   Camino  Entreg.    |»
    Nuevo: «| Pagado Listo En camino Entregado   |»
  - admin-orders/spec.md:136, hoy: «(solo si no es de recojo) y «Entregado».»
    Nuevo: «(solo si no es de recojo) y «Entregado», o «Cerrado con devolución» en su lugar si se cerró.» (La descripción queda en 405 caracteres.)
- **Revisores:** 06, 09.

#### R2-25 El enlace de arriba usa `document.referrer`, que no existe en el servidor
- **Dónde:** tasks.md:155 (7.1); design.md:390.
- **Qué falla:** `OrderPage` también se pinta en el servidor. Ahí `document` y `history` no existen, y React no corrige un `href` distinto al hidratar. El destino depende además del paso del pedido, que todavía no se leyó.
- **Prueba:** design.md:390-391; tasks.md:155 («pinta el enlace de arriba de D12»).
- **Arreglo:** tasks.md:155, hoy: «pinta el enlace de arriba de D12»
  Nuevo: «pinta el enlace de arriba de D12, calculado en un efecto después de montar y de leer el pedido; hasta entonces dice «‹ Pedidos» y lleva a `/pedidos`».
- **Revisores:** 06.

#### R2-26 Los métodos de `Order` no tienen tarea, y tasks.md:9 no anuncia todo lo que queda roto
- **Dónde:** tasks.md:9, :31 (1.4), :35 (1.5), :50 (2.2) y :56 (2.3).
- **Qué falla:** 1.3 suma «sus métodos en `Order`», pero 1.4 y 1.5 no. La firma de `Order.setDelivery` cambia y la llaman el contrato del repositorio (2.2) y `set-delivery.use-case.ts` (3.3). Ese caso de uso queda roto desde 1.4 hasta 3.3, y `list-orders.use-case.ts` desde 2.3 hasta 3.1. tasks.md:9 no lo dice.
- **Prueba:** `order.entity.ts:276-281`. `.setDelivery(` aparece 6 veces en `orders-repository.contract.ts`, 8 en `order-delivery.spec.ts` y 1 en `set-delivery.use-case.ts`; el informe decía 11 en el contrato. Además, `list-orders.use-case.ts:101-107`.
- **Arreglo:**
  - tasks.md:9, hoy: «En el grupo 3, `orders.controller.ts`, `orders.dto.ts` y `orders.dto.spec.ts` quedan rotos desde 3.1 hasta 3.6. Nada de eso es un choque.»
    Nuevo: «En el grupo 3, `orders.controller.ts`, `orders.dto.ts` y `orders.dto.spec.ts` quedan rotos desde 3.1 hasta 3.6. También `set-delivery.use-case.ts`, desde 1.4 hasta 3.3, y `list-orders.use-case.ts`, desde 2.3 hasta 3.1. Nada de eso es un choque.»
  - tasks.md:31 (1.4), tras «Crea `entities/order-texts.ts` con su `.spec.ts`.», sumar: «Y los métodos de `Order`: `setDelivery(input, by, now)`, `setNote` y `setTracking`.»
  - tasks.md:35 (1.5), tras «Crea `entities/order-return.ts` con su `.spec.ts`», sumar: «y su método en `Order`».
  - tasks.md:50 (2.2), sumar: «En `testing/orders-repository.contract.ts`, las llamadas a `setDelivery` pasan a la firma nueva.»
  - tasks.md:56 (2.3), hoy: «`open`, `closed`, las horas de cada paso, la cita y la ciudad.»
    Nuevo: «el filtro `delivery` pasa a `'pending' | 'prepared' | 'delivered' | 'open' | 'closed'` (DK), las horas de cada paso, la cita y la ciudad.»
- **Revisores:** 08.

#### R2-27 7.3 cita un requisito entero, y parte de él lo construyen 7.1 y 7.2
- **Dónde:** tasks.md:156, :160 y :164.
- **Qué falla:** «Network error while marking», «Delivery block before payment» y el final de «Add the address» dependen de `useOrderActions` y de `ActionBar`. Una prueba de `DeliverySection` no los puede mostrar. tasks.md:6 pide decir qué parte va en cada tarea.
- **Prueba:** admin-orders/spec.md:82-112.
- **Arreglo:**
  - tasks.md:164 (7.3), hoy: «Comprueba: AO «The delivery is edited from the detail».»
    Nuevo: «Comprueba: AO «The delivery is edited from the detail»: «Add the address» hasta mostrar la dirección, «Address rejected», «Cancelled or rejected order», «Edit after someone delivered», «Order on the road», «Terminal form» y «Appointment choices». Los otros escenarios de ese requisito van en 7.1 y 7.2.»
  - tasks.md:156 (7.1), en «Comprueba», sumar: «AO «The delivery is edited from the detail» («Network error while marking»)».
  - tasks.md:160 (7.2), en «Comprueba», sumar: «AO «The delivery is edited from the detail» («Delivery block before payment», y en «Add the address» que la acción principal vuelve a «Listo»)».
- **Revisores:** 08.

#### R2-28 El título de «Despacho» en el teléfono: oculto en D9, visible en el boceto y en 6.4
- **Dónde:** design.md:339, :257; tasks.md:145 (6.4).
- **Qué falla:** D9:339 lo oculta y, en la misma frase, dice que comparte la fila. El boceto y 6.4 lo dan por visible. De eso depende si caben dos tarjetas.
- **Prueba:** las tres citas.
- **Arreglo:**
  - design.md:339, hoy: «- El título va `sr-only`: «Despacho», buscar y filtro comparten una fila.»
    Nuevo: «- El título «Despacho» va `sr-only`; buscar y filtro comparten una sola fila.»
  - design.md:257, hoy: «| Despacho         [buscar] [filtro] |»
    Nuevo: «| [buscar]                  [filtro] |»
  - tasks.md:145, hoy: «en la misma fila que el título en el teléfono»
    Nuevo: «en una sola fila en el teléfono, con el título solo para lectores de pantalla (D9)».
- **Revisores:** 09.

#### R2-29 «Hasta 14 días» se puede leer por hora o por día
- **Dónde:** order-delivery/spec.md:184; tasks.md:18 y :20 (1.1); admin-orders/spec.md:112.
- **Qué falla:** un miércoles a las 16:10, el formulario ofrece las 22:00 del día 14, que está a más de 14 × 24 h. Si la API cuenta por horas, rechaza algo que la pantalla ofrece.
- **Prueba:** admin-orders/spec.md:112 («de hoy a 14 días»), frente a order-delivery/spec.md:184 («hasta 14 días después»).
- **Arreglo:**
  - order-delivery/spec.md:184, hoy: «no pasada y hasta 14 días después»
    Nuevo: «no pasada y como mucho el día 14 contado desde hoy en La Paz». (La descripción queda en 345 caracteres.)
  - tasks.md:18, hoy: «`pickup-time.vo.ts` (horario y 14 días, en hora de La Paz)»
    Nuevo: «`pickup-time.vo.ts` (horario y hasta el día 14 contado desde hoy, en hora de La Paz)».
  - tasks.md:20, hoy: «y a 14 y a 15 días.»
    Nuevo: «y, un miércoles a las 16:10, las 22:00 del día 14 valen y las 8:00 del día 15 dan 422.»
- **Revisores:** 09.

## Descartados

No se descarta ningún hallazgo entero. Se descartan estas partes:

- **02, contacto:** dice que `PERSONAL_KEYS` y `FORBIDDEN_KEYS` cubren un solo nombre cada uno. Es falso: los dos tienen `phone`, `name`, `customerPhone` y `customerName`.
- **03, «No volvió»:** el escenario nuevo «Registered by hand». Fijaría como regla una limitación y no evita nada. Va a Risks (R2-05).
- **05, foco:** usar `:focus-visible`. Un campo de texto lo cumple siempre, así que no cambia nada (R2-04).
- **06, `?pedido=`:** pasar `notFound` a `OrdersBoard`. Sería un segundo estado de «no encontrado» (R2-02).
- **08, métodos de `Order`:** «11 llamadas en el contrato». Son 6 en el contrato, 8 en `order-delivery.spec.ts` y 1 en el caso de uso (R2-26).

## Choques entre arreglos y cómo quedaron

- **R2-01** quita `PICKUP_PAST`, que solo estaba en design.md:97 y tasks.md:31; los dos se cambian. El orden «404 por id, 422 de modalidad, 404 por rol, 422, 409» mantiene lo que espera hoy `orders-delivery-api.e2e-spec.ts:183-196` (422 sin tocar nada). Un `deliveryMode` mal escrito sigue siendo 422 antes de `modify`, igual que con los cuerpos `nullish` de R2-11.
- **R2-02:** los informes proponían dos caminos. Se eligió una ruta fija para no poner el valor en la redirección. La lista no gana un estado nuevo y el grep de 7.7 cambia con ella.
- **R2-03** usa 200 ms y no los 150 ms del informe 05, para que «detenido» mida lo mismo en D9 y en D10:367.
- **R2-12 depende de R2-24:** la tabla del historial nombra la fila «Línea de pasos». Hay que aplicar primero R2-24.
- **R2-24 y R2-28** cambian dos líneas distintas del mismo boceto (:261 y :257). Se aplican los dos.
- **R2-21 y R2-27:** el escenario nuevo «Cancelled or rejected order» queda en la lista de 7.3 de R2-27.
- **R2-23 y R2-25:** el destino depende del paso, así que se calcula después de leer el pedido; R2-25 lo pide así. El escenario «Direct link» cambia junto con AO:174.
- **R2-16:** el cambio de DB:242 se repite en D10:364, para que no se contradigan.
- **R2-08** junta lo que tres informes pedían para el 401. `clearPlaces()` va en 5.3, porque `return-place.ts` nace ahí, y 5.2 solo cambia `next`.
- **Tres descripciones pasaban de 500 caracteres:** OD:244 (512), AO:80 (517) y AO:201 (530). Sus arreglos van en D1 y en escenarios (R2-14, R2-21, R2-22). R2-18 va en D10 y no en DB:112.
- **Descripciones que cambian, contadas con el texto nuevo:** OD:71 494, OD:114 unos 433, OD:184 345, AO:136 405, AO:174 376, AO:269 346 y DB:242 461.

## Trazabilidad

| Informe | Hallazgo en bruto | Severidad dada | Queda en |
|---|---|---|---|
| 01 | `null` en un dato obligatorio del modo | Menor | R2-01 |
| 01 | «Staff responses carry the delivery» frente a `order.returned` | Menor | R2-13 |
| 02 | `PUT delivery`: lo guardado fuera del 422 único | Mayor | R2-01 |
| 02 | `contact.phone` frente a `customerPhone` | Menor | R2-09 (parte descartada) |
| 02 | `restock` bajo `OrderDispatchData` | Menor | R2-10 |
| 02 | Cuerpos «solo forma» darían 400 | Menor | R2-11 |
| 02 | Textos del historial y de los motivos | Menor | R2-12 |
| 03 | «No volvió a Inventario» y el registro a mano | Mayor | R2-05 (parte descartada) |
| 03 | Mismo motivo y mismas líneas: orden y nota | Menor | R2-14 |
| 04 | «Deshacer» cambia de pedido bajo el dedo | Menor | R2-15 |
| 04 | 500 ms con una tarjeta que cambia de botón | Menor | R2-16 |
| 04 | La página no manda `at` | Menor | R2-17 |
| 04 | El lote de terminal al tocar «Llevar los N» | Menor | R2-18 |
| 04 | «Deshacer» devuelve «a su lugar» | Menor | R2-19 |
| 05 | `inert` sin ciclo de vida | Mayor | R2-03 |
| 05 | La regla `:focus` esconde el menú | Mayor | R2-04 (parte descartada) |
| 05 | `size: 'card'` sin las clases de 44 px | Menor | R2-20 |
| 06 | `?pedido=` que no es uuid sin mensaje | Mayor | R2-02 (parte descartada) |
| 06 | Dos reglas de `DeliveryBlock` sin dueño | Menor | R2-21 y R2-22 |
| 06 | Destino por defecto a «Despacho»; `next` del 401 | Menor | R2-23 y R2-08 |
| 06 | Nombre del primer paso y boceto con «Camino» | Menor | R2-24 |
| 06 | `document.referrer` en el servidor | Menor | R2-25 |
| 07 | 9.1 no nombra `order-status.test.ts` | Menor | R2-07 |
| 07 | «Se borra con un 401» sin tarea | Menor | R2-08 |
| 08 | «No encontramos este pedido» sin tarea | Mayor | R2-02 |
| 08 | Historial de los pedidos de antes sin prueba | Mayor | R2-06 |
| 08 | `order-status.test.ts` se rompe | Mayor | R2-07 (queda menor) |
| 08 | Métodos de `Order` y tasks.md:9 | Menor | R2-26 (parte descartada) |
| 08 | Nadie borra las alturas con un 401 | Menor | R2-08 |
| 08 | 7.3 cita un requisito entero | Menor | R2-27 |
| 09 | Título de «Despacho» oculto o visible | Menor | R2-28 |
| 09 | «Camino» y la línea de un pedido cerrado | Menor | R2-24 |
| 09 | «Hasta 14 días» por hora o por día | Menor | R2-29 |
| 09 | Se perdió «cancelado ni rechazado» | Menor | R2-21 |
| 09 | `?pedido=`: dónde se lee el mensaje | Menor | R2-02 (queda mayor) |
