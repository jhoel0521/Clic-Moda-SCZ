# Goldfish Review Report

**Target:** `J:\www\Clic Moda SCZ\openspec\changes\orders-reservations\design.md` (`líneas 1-368`)

Notación: D:n = línea de design.md. R:n = línea de ROADMAP.md.

## Reviewer Status

| Reviewer | Status |
| --- | --- |
| `egm-zoom-out` | completed |

## Resumen en lenguaje llano

El design construye casi todo lo que pide el roadmap para el código del carrito, las reservas y la puerta del bloque 1. Las diferencias con el roadmap están, en su mayoría, dichas en el design. Hay 7 problemas Mayores y ningún Blocker. Dos de los Mayores impiden medir parte de la puerta de salida: A (los e2e pierden los eventos) y B (la tarea 10.4 no puede pasar). El agente del bloque 2 y el panel del bloque 4 también necesitan cosas que este change no expone.

Conteo de los puntos del roadmap: 17 construidos como está escrito, 6 construidos de forma distinta, 1 casi construido (contrato de `ClockPort`, puerta R:389) y 1 no construido (R:104, que es del bloque 3).

## Roadmap, sección "Código del carrito" (R:96-104)

| Viñeta (R) | Estado | Dónde (D) |
| --- | --- | --- |
| R:98 Guardar el carrito y devolver un código corto, no adivinable, de 24 h | Construido como está escrito | D:231-232 (8 caracteres Crockford, 40 bits), D:282 (TTL 86400) |
| R:99 El agente lo lee con «leer pedido por código»; leer no lo gasta; se consume al apartar | Construido como está escrito. «Apartar» se entiende como crear el pedido (R:88), pero el design no lo explicita | D:234 (leer no consume), D:235 (consumo en `OrdersRepository.create`) |
| R:100 Precio y disponibilidad recalculados en el servidor | Construido como está escrito | D:234, D:238 (`CatalogPricingPort`) |
| R:101 Límite por IP, tamaño máximo, purga de vencidos | Construido como está escrito | D:233, D:236, D:280-281 |
| R:102 `ref` guardado con el carrito y que pasa al pedido | Construido como está escrito | D:237 |
| R:103 Código inexistente, vencido o usado: el agente lo dice y ofrece armar el pedido en el chat | Construido como está escrito, con un hueco: con el código ya consumido no hay forma de llegar al pedido (hallazgo F) | `NOT_FOUND`, `EXPIRED`, `CONSUMED` en D:234. Ruta del chat: `lines` en `POST /orders` (D:257) |
| R:104 En la demo el botón abre el simulador | No construido. Es del bloque 3 y no queda nada pendiente aquí | (sin referencia) |

## Roadmap, sección "Reservas" (R:106-116)

| Viñeta (R) | Estado | Dónde (D) |
| --- | --- | --- |
| R:108 Una fila por reserva, vencimiento con el reloj del servidor | Construido como está escrito | D:72, D:263 |
| R:109 30 min, configurable | Construido como está escrito | D:273 |
| R:110 Solo una persona congela, tope de 24 h; al cumplirse vence la reserva y el caso sigue abierto | Construido de forma distinta, sin decirlo. Congelar y el tope sí están. «El caso sigue abierto» no tiene señal: `order.expired` solo lleva `release` y no distingue un vencimiento por el tope (hallazgo G) | D:82-84, D:187, D:201 |
| R:111 Un adjunto da una sola prórroga de 30 min y avisa al equipo | Construido de forma distinta, sin decirlo. La prórroga sí está. «Avisa al equipo» no: el caso de uso devuelve un conteo y no publica evento | D:81, D:189 |
| R:112 2 pares por teléfono; carrito entero o nada; más pares pasa a una persona | Construido de forma distinta, dicho solo a medias. El límite vale solo para origen `AGENT` y cuenta `RESERVING`, `RESERVED` y `CONFIRMING`. El proposal lo dice (proposal.md:12) y el design no lo marca como desvío frente al roadmap | D:223-225 |
| R:113 Pago sobre reserva vencida: si el par sigue libre vuelve a apartado; si no, abre un caso | Construido de forma distinta, sin marcarlo. Con el par libre el pedido sigue solo hasta `PAID`, no vuelve a apartado. Sin stock queda en `EXPIRED` con `attention_required` | D:166, D:169, D:172-173. Spec order-lifecycle spec.md:69 y 73 |
| R:114 Primera decisión: comando de la cola o escritura directa; quien llama sabe en la misma petición | Construido de forma distinta, y dicho. Comando nuevo; responde en la misma petición solo si la cola contesta en 5 s, si no 202 con el pedido en tránsito | D:43-75, D:215 |
| R:115 Barrido con periodo menor que 60 s, con el patrón del procesador | Construido como está escrito | D:91 (15 s por defecto, tope 30 s) |
| R:116 Cuatro estados y sus transiciones; confirmar y cancelar repetibles | Construido de forma distinta, y dicho. Siete estados, tres de ellos de tránsito. La tarea 14.3 reescribe el roadmap. Confirmar y cancelar son idempotentes | D:136, D:174, D:183 |
| R:116 Confirmar descuenta la existencia y libera la reserva una sola vez | Construido como está escrito (`SELL`) | D:66 |

## Roadmap, puerta de salida del Bloque 1 (R:374-389)

| Punto de la puerta | Estado | Tarea | ¿Se puede medir? |
| --- | --- | --- | --- |
| R:382 50 reservas simultáneas: 1 aceptada, 49 rechazadas, disponible nunca menor que 0 | Construido como está escrito | 4.7, 13.1 | 4.7 sí. 13.1 depende del hallazgo A |
| R:383 Reserva vencida devuelve el par en 60 s o menos con el barrido activo | Construido como está escrito (D:91) | 13.2 | Sí, con TTL de 1 s y barrido de 15 s |
| R:384 Tercer par simultáneo del mismo teléfono rechazado; carrito entero o nada | Construido como está escrito, restringido a `AGENT` | 13.3 | Sí, llamando al caso de uso (D:224). Por HTTP no: `POST /orders` crea `STAFF` |
| R:385 Código consumido rechazado, leer 2 veces, precio alterado ignorado | Construido como está escrito | 13.4 | Sí |
| R:386 Confirmar 2 veces: 1 pago, existencia descontada 1 vez | Construido como está escrito | 13.5 | Depende del hallazgo A |
| R:387 Pago sobre reserva vencida: vuelve a apartar o abre un caso | Construido como está escrito | 13.5 | Depende del hallazgo A. La tarea no dice cómo se lleva el pedido a `EXPIRED` en el escenario con par libre |
| R:388 100 % de los pedidos desde un carrito con `ref` lo conservan | Construido como está escrito | 13.4 | Sí |
| R:389 Contrato por cada puerto nuevo y `pnpm check:full` | Casi construido: falta el contrato de `ClockPort` (hallazgo D) | D:336-347, 14.4 | Parcial |
| R:374 Registrar a la clienta por su teléfono | Construido como está escrito | D:242, tarea 6.3 | Sí |

## Lo que necesitan los bloques 2, 3 y 4

| Bloque y necesidad | ¿Lo expone este change? |
| --- | --- |
| B2: «leer pedido por código» | Sí, `ReadCartUseCase` (D:234). Devuelve solo el estado cuando el código está consumido, no el pedido (hallazgo F1) |
| B2: «apartar par» | Sí, `PlaceOrderUseCase` y `PairLimitExceededError` (D:223, D:321). Sin clave de idempotencia por llamada: un reintento tras perder la respuesta da `CONSUMED` o crea un pedido doble (F1) |
| B2: «resumen del pedido» | Parcial. Solo `GetOrderUseCase` por id (D:321). No hay consulta de pedidos abiertos por clienta (F2). El resultado trae teléfono y nombre (F3) |
| B2: aviso al equipo por prórroga | No (F4) |
| B2: manejar el 202 | Parcial. El design no dice cuánto esperar (F5) |
| B3: crear carrito, 429 por IP, `X-Forwarded-For`, `expiresAt` | Sí (D:231, D:233, D:285). Con el problema de B en los e2e |
| B3: «Pedir por WhatsApp» | Sí, usa `POST /public/carts` y el `ref` (D:237) |
| B4: confirmar pago, cancelar, congelar | Sí (D:250-255) |
| B4: tomar un caso | Parcial. `freeze` solo acepta `RESERVED`, no `RESERVING` (G5) |
| B4: tablero de casos (reabrir, cerrar, ligar con el pedido) | Parcial. Faltan señales para «tope cumplido» y «pago tardío exitoso», y la ligazón por clienta es ambigua (G1, G2, G4) |
| B4: lista de pedidos | No, está fuera de alcance (proposal.md:44) y exigirá tocar `orders/domain` después (G3) |
| B4: vista de Despacho | Diferente: Despacho ve pedidos en cualquier estado, con teléfono y nombre (G6) |

Piezas que este change construye y ningún bloque posterior usa: `POST /orders` con origen `STAFF`, `POST /orders/:id/retry`, `GET /carts/:code` con roles y `overdueReservations` (hallazgo E).

## Prioritized Findings (Blockers -> Major -> Nits)

No hay Blockers. Hay 7 Majors y 1 Nit. En el hallazgo D el revisor dudó entre Major y Nit. Se deja como Major porque afecta al requisito de contrato de la puerta (R:389).

### A. Los e2e pierden todos los eventos tras `resetCatalog` - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `D:217`; tareas 1.3, 2.1, 11.3 y 13.1 a 13.5
* **Discrepancy Description**: `services/api/test/support/http.ts:59-68` hace `TRUNCATE` de `event_subscribers` en `resetCatalog`. Hoy cada e2e vuelve a registrar los suscriptores a mano (`test/inventory/inventory-api.e2e-spec.ts:221` y `:274`). D7 mueve el registro al arranque. Si un test llama a `resetCatalog` después, la tabla queda vacía y `PlaceOrder` publica `order.placed` sin suscriptores. No se crea ninguna entrega y el pedido queda en `RESERVING` para siempre.
* **Rationale & Recommendation**: Ninguna tarea toca esto (la 1.3 solo agrega tablas a `CATALOG_TABLES`). Añadir una tarea que saque `event_subscribers` de la limpieza o los vuelva a registrar después de limpiar. Sin eso los puntos R:382, R:386 y R:387 de la puerta no se pueden medir.

### B. La tarea 10.4 no se puede cumplir como está escrita - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `D:233`; tareas 1.4 y 10.4
* **Discrepancy Description**: `app.set('trust proxy', ...)` se fija en `main.ts` (tarea 1.4). Los e2e arrancan con `Test.createTestingModule(...).createNestApplication()` (`test/support/http.ts:17-22`), que no pasa por `main.ts` (`src/main.ts:7-12`). Sin `trust proxy`, `X-Forwarded-For` se ignora y `request.ip` es siempre el de supertest. La verificación «sigue emitiendo con otra IP en `X-Forwarded-For`» no puede pasar. Búsquedas en `services/api/src` confirman que nadie fija `trust proxy`.
* **Rationale & Recommendation**: Mover la configuración de la app a una función compartida entre `main.ts` y `startApp`, o aplicarla en `startApp`.

### C. Tareas que dependen de tareas posteriores - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** tareas 4.1, 4.2, 8.1, 8.2, 9.1, 10.1, 10.3
* **Discrepancy Description**: La 8.2 verifica `PlaceOrder` «con código», que necesita `CartCode`, `Cart` y `CartsRepository`, creados en 10.1 y 10.3. La 8.1 no define `CartsRepository`. La 9.1 consume el código en `create`, pero la lectura del carrito para copiar líneas y `ref` no pertenece a una tarea anterior. La 4.1 verifica un caso cruzado fake/Postgres que necesita `ReservationCommandsRepository.enqueue`, que llega en 4.2.
* **Rationale & Recommendation**: Poner 10.1 y la definición del puerto antes de 8.2, y mover la prueba cruzada de 4.1 a 4.2.

### D. `ClockPort` duplicado y sin contrato - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `D:321`, `D:336-347`; tarea 8.1
* **Discrepancy Description**: Ya existen `ClockPort` y `CLOCK` en `services/api/src/inventory/application/ports/inventory.ports.ts:23-26`, con `SystemClock` en `inventory/infrastructure/clock/system-clock.ts` y `FakeClock` en `inventory/testing/fakes.ts`. El design y la tarea 8.1 crean otro en `orders` sin explicar por qué, y sin contrato en la tabla de contratos (D:336-347).
* **Rationale & Recommendation**: Mover el reloj a `shared` y reutilizarlo, con un solo fake y un solo contrato. Si se mantiene el segundo, decir por qué y añadir su contrato para cumplir R:389.

### E. Piezas que ningún bloque posterior usa - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `D:185-186`, `D:224`, `D:234`, `D:249-250`, `D:255`, `D:354`
* **Discrepancy Description**: (1) `POST /orders` y el origen `STAFF` sin tope: el agente llama al caso de uso en proceso y el panel del bloque 4 no crea pedidos (R:453), así que solo servirían para pruebas. (2) `POST /orders/:id/retry` y `RetryOrderUseCase`: el roadmap no lista «reintentar» (R:116, R:453); es una cuarta forma de volver de `EXPIRED` a `RESERVING`. (3) `GET /carts/:code` con roles: el agente usa `ReadCartUseCase` en proceso y el panel no lo lee. (4) `overdueReservations` en el estado de la cola: monitoreo no pedido por el roadmap.
* **Rationale & Recommendation**: Quitar (1) a (3) o moverlos a un change posterior (por ejemplo `admin-orders-crm`). `overdueReservations` se puede conservar porque el riesgo lo justifica, pero hay que decir que es un extra.

### F. El agente del bloque 2 no puede recuperar ni resumir pedidos sin exponer datos personales - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `D:163`, `D:215`, `D:223`, `D:234`, `D:250`, `D:257`, `D:265`, `D:321`
* **Discrepancy Description**: (F1) `apartar par` crea el pedido sin clave de idempotencia. Si la respuesta se pierde o sale 202, el reintento con el mismo código recibe `CONSUMED`. `carts.order_id` existe (D:265) pero `ReadCart` devuelve solo el estado, y no hay consulta «pedido por código». Con `lines` el reintento crearía un segundo pedido. (F2) No hay consulta de pedidos por clienta ni por conversación: «resumen del pedido» (R:404) solo puede usar `GetOrderUseCase` por id, y si el agente pierde el id no lo recupera. (F3) El resultado del pedido lleva teléfono y nombre (D:257). R:122 y R:133 prohíben mandarlos al modelo, y el design no define una vista sin datos personales (`recipientName` también es un nombre). (F4) Falta un evento o valor de retorno que avise al equipo de una prórroga (R:111). (F5) El design no dice cuánto debe esperar el agente tras un 202; una espera de 5 s dentro de un presupuesto de 10 s (R:419) es arriesgada.
* **Rationale & Recommendation**: Añadir «pedido de este código» o una clave de idempotencia por llamada, una consulta de pedidos abiertos por clienta (los límites ya se calculan por clienta, D:223), un resultado de aplicación sin teléfono ni nombre, y definir el comportamiento del 202.

### G. El panel del bloque 4 no recibe las señales que necesita - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `D:166`, `D:169`, `D:178-179`, `D:187`, `D:193`, `D:201`, `D:251`
* **Discrepancy Description**: (G1) R:110 dice que al cumplirse el tope el caso sigue abierto y R:148 que se cierra cuando el pedido vence. `order.expired` no trae motivo, así que el tablero no puede reabrir en vez de cerrar. (G2) R:148 pide que un pago tardío reabra el caso. `order.attention_required` solo se publica cuando falla; si el pago tardío sale bien no hay evento que lo reabra. (G3) La lista de pedidos queda fuera (proposal.md:44) y obligará a tocar `orders/domain` y su repositorio en el bloque 4. El design no dice qué índice está previsto. (G4) Los eventos llevan `customerId` (D:193); con dos pedidos abiertos de una clienta la ligazón caso-pedido es ambigua. (G5) `freeze` solo acepta `RESERVED` (D:187); si la persona toma el caso con el pedido en `RESERVING`, recibe conflicto. (G6) R:152 propone que Despacho vea pedidos con pago confirmado; el design da `GET /orders/:id` en cualquier estado, con teléfono y nombre, sin marcarlo como diferencia.
* **Rationale & Recommendation**: Añadir un motivo a `order.expired`, un evento de pago tardío exitoso, aclarar la ligazón por pedido y el caso de `freeze` en `RESERVING`, y restringir o declarar la vista de Despacho.

### I. Reglas del design sin tarea que las construya - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** `D:50`, `D:223`, `D:235`, `D:250`; tareas 5.2 y 12.2
* **Discrepancy Description**: La cuenta de pendientes de `queueStats` sobre todos los comandos (D:50) no está en ninguna tarea; la 5.2 solo agrega `overdueReservations`. La conversión a 409 de `PairLimitExceededError` y de los motivos del carrito está en 12.2, pero no se nombra su registro en el único filtro de errores. El contrato de `ClockPort` no existe (ver D). La longitud de `CustomerName` (1 a 80) la cubre la 6.1 solo de forma implícita.
* **Rationale & Recommendation**: Nombrar estas piezas en las tareas correspondientes.

## Trabajo de un bloque posterior metido en este change

No se encontró trabajo adelantado de los bloques 2, 3 o 4. El «caso abierto» mínimo (D:209: guardar el motivo y publicar el evento) es lo justo para la puerta R:387. El lado API de `X-Forwarded-For` y `trust proxy` (D:233) es de este change y el lado tienda queda al bloque 3 (D:356).

## Archivos leídos por el revisor

Leídos completos: `design.md`, `proposal.md`, `tasks.md`, los tres specs (`order-lifecycle`, `stock-reservations`, `cart-codes`), `openspec/ROADMAP.md`, `openspec/config.yaml`, `services/api/ARCHITECTURE.md`, `zoom-out-standard.md` y `agents/zoom_out.md` (la persona canónica de `egm-zoom-out`).

No pudo leer: `agents/egm-zoom-out.md`, que no existe en esa ruta.

Código consultado: `services/api/src/main.ts`, `services/api/test/support/http.ts`, `services/api/src/inventory/application/ports/inventory.ports.ts`, y búsquedas de `ClockPort`, `registerSubscribers`, `event_subscribers`, `ThrottlerModule` y `trust proxy` en `services/api`.

No verificó en el código las afirmaciones del Context sobre `CANDIDATES`, `CLAIM`, `parseCommandType` ni `SqlVariantLookup`; las tomó como las describe el design.
