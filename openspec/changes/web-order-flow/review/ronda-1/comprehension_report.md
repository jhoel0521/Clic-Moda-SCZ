# Goldfish Review Report

**Target:** `openspec/changes/web-order-flow/design.md` (archivo entero) y `openspec/changes/web-order-flow/tasks.md` (archivo entero)

Etapa 6, comprensión. El revisor leyó solo los dos documentos, sin contexto.

## Reviewer Status

| Reviewer | Status | Archivos leídos |
| --- | --- | --- |
| `egm-comprehension` | completed | Enteros: `design.md`, `tasks.md` (en dos lecturas), su persona. No leídos, por indicación: `proposal.md`, specs, código y cualquier otro archivo. |

## Paráfrasis del revisor (tal cual)

## Qué se va a construir (en mis palabras)

**Qué propone.**
- Hoy un pedido solo lo crea el agente (bot) o el personal.
- Este change deja que la clienta arme un carrito en la tienda y lo confirme sin cuenta, con nombre y WhatsApp.
- El pedido nace con origen `WEB` y sus pares quedan apartados, con un tope de pares por teléfono y un límite de pedidos por IP.
- La clienta ve su pedido en un enlace secreto `/pedido/<uuid>`. Ahí aparece el código legible (`A-0012`) y un botón para pagar por WhatsApp con un mensaje ya armado.
- Atención usa una pantalla nueva «Pedidos» en el panel. Ahí busca por código, posición, teléfono, nombre o producto, confirma el pago y cancela.
- Despacho solo ve los pedidos pagados.
- Para eso la API suma tres cosas: una lista y búsqueda del personal, una vista pública del pedido por lista blanca y las reglas de compra. Además agrega líneas «descritas» (nombre, talla, color y foto) y el código derivado del número del pedido.
- El pago sigue siendo fuera del sistema, por chat.

**Cómo funciona el sistema hoy, según los documentos.**
- `PlaceOrderUseCase` valida y repite por clave de idempotencia. Después registra a la clienta, lee precios por id de variante y crea el pedido con reserva. Espera hasta 5 s a que se asiente la reserva.
- Los orígenes son `AGENT` y `STAFF`, y el tope de pares solo vale para `AGENT`. La base los restringe con un `CHECK`.
- Los resultados de los casos de uso no llevan datos personales. El controlador del personal les suma el contacto.
- La tienda (Astro) habla con la API solo desde su servidor y no tiene carrito.
- El panel (Astro más islas React) pasa por un proxy con lista de rutas permitidas.
- Con la configuración por defecto de Astro, detrás del proxy de producción todas las clientas parecen tener la misma IP y los formularios pueden dar 403.

**Cómo se construye.**
- La API sigue capas (dominio, aplicación, infraestructura) con puertos, fakes y contratos de prueba.
- La tienda guarda el carrito en una cookie y confirma con un `POST` de formulario, así que funciona sin JavaScript.
- `PlaceWebOrderUseCase` traduce SKU a variante y delega en el caso de uso de siempre.
- La tienda pasa la IP de la clienta con `X-Forwarded-For`, y para eso fija `allowedDomains` desde `SITE_URL`.
- Hay 10 grupos de tareas, cada una con sus dependencias y su «Verifica».

## Lo que no pude entender sin adivinar

- Las claves exactas de la vista pública y el contenido de cada escenario citado (hallazgo 1).
- Cómo distingue D3 un SKU «repetido» de uno «no disponible» (2).
- Qué pasa con el carrito y la redirección cuando el pedido nace `REJECTED` (3).
- Los nueve motivos de atención (4).
- Si `localhost` va también en `allowedDomains` de producción (5).
- Quién sirve `/m/…` en la tienda (6).
- El mapeo de códigos HTTP de `createStatusCode` (7).

## Prioritized Findings (Blockers -> Major -> Nits)

### Los documentos dependen de specs que no se pueden leer solos - Severity: Major
* **Reviewer Lens:** `egm-comprehension`
* **Affected Scope:** `design.md` líneas 5, 7 y 101; `tasks.md` líneas 5, 24, 52, 214 y siguientes
* **Discrepancy Description**: Las claves exactas de `PublicOrderResult` («exactamente las claves del spec»), lo que pide cada escenario citado («Seventh order in the window», «Allowed keys only») y el texto de cada estado de la página del pedido solo están en los specs.
* **Rationale & Recommendation**: Copiar en `design.md` la lista de claves permitidas de la vista pública con un ejemplo JSON. En `tasks.md`, una frase corta por escenario crítico o un enlace al archivo de spec y su encabezado.

### No se dice cómo se distingue «no disponible» de «repetido» - Severity: Major
* **Reviewer Lens:** `egm-comprehension`
* **Affected Scope:** `design.md` línea 82 (D3 paso 4), con línea 11
* **Discrepancy Description**: El delegado lanza el mismo campo `lines[i].variantId` para una variante ausente o no publicada y para una repetida. No se dice en qué se apoya la traducción: mensaje, código u orden.
* **Rationale & Recommendation**: Decir qué dato lleva el error y cuál usa la traducción. Si es el mensaje, avisar que la pieza es frágil.

### Falta la tabla de resultados de `confirmar` - Severity: Major
* **Reviewer Lens:** `egm-comprehension`
* **Affected Scope:** `design.md` línea 209 (D10) y línea 300
* **Discrepancy Description**: Con 201, 200 o 202 se guarda `ultimo_pedido` y el carrito se vacía solo con `RESERVED` o `RESERVING`. No se describe un 201 con estado `REJECTED` (sin stock), ni qué código HTTP da «sin stock», ni si en ese caso se redirige a `/pedido/<id>`.
* **Rationale & Recommendation**: Una tabla de código HTTP y estado → cookie, carrito y destino.

### «Los nueve motivos de atención» no se listan - Severity: Major
* **Reviewer Lens:** `egm-comprehension`
* **Affected Scope:** `tasks.md` línea 353 (9.2); `design.md` línea 231 (D11)
* **Discrepancy Description**: El design da tres ejemplos con su texto; no hay lista completa de `AttentionReason` ni de textos de estado.
* **Rationale & Recommendation**: Listar los nueve valores con su texto o apuntar al archivo de código y al spec que los tienen.

### `allowedDomains` incluye siempre `localhost` - Severity: Major
* **Reviewer Lens:** `egm-comprehension`
* **Affected Scope:** `design.md` línea 221; `tasks.md` línea 274 (8.1)
* **Discrepancy Description**: Astro confía en `X-Forwarded-For` si el `Host` coincide con `allowedDomains`. Si `localhost` va en producción, quien mande `Host: localhost` podría saltarse esa protección. No se analiza ni se aclara si es solo para desarrollo.
* **Rationale & Recommendation**: Añadir `localhost` solo fuera de producción, o justificarlo en Risks.

### No se dice quién sirve las fotos `/m/…` en la tienda - Severity: Major
* **Reviewer Lens:** `egm-comprehension`
* **Affected Scope:** `design.md` líneas 101 y 209; `tasks.md` línea 302
* **Discrepancy Description**: La vista pública entrega `photo.thumb` como `/m/…` y 8.5 dice «por el proxy `/m/`», pero el design nunca dice que la tienda tenga esa ruta ni quién la sirve.
* **Rationale & Recommendation**: Decir si la tienda ya la proxea y en qué archivo, o crear una tarea.

### Faltan los códigos de estado de `POST /public/orders` - Severity: Major
* **Reviewer Lens:** `egm-comprehension`
* **Affected Scope:** `design.md` líneas 99-105 (D4)
* **Discrepancy Description**: Solo dice «el código de `createStatusCode`»; la tienda decide por 200, 201 o 202 y el mapeo no está escrito.
* **Rationale & Recommendation**: Una línea con el mapeo (201 reservado, 202 en tránsito, 200 repetido, o el que sea).

### `…` en el código citado - Severity: Nit
* **Reviewer Lens:** `egm-comprehension`
* **Affected Scope:** `design.md` línea 11
* **Discrepancy Description**: `pairLimit: command.source === 'AGENT' ? … : null` sin decir qué va en `…`; D2 y la tarea 1.4 lo completan.
* **Rationale & Recommendation**: Escribir `this.settings.maxPairsPerCustomer`.

### Nombres usados sin definir ni ubicar - Severity: Nit
* **Reviewer Lens:** `egm-comprehension`
* **Affected Scope:** `design.md` líneas 101 y 103; `tasks.md` línea 351
* **Discrepancy Description**: `isOrderId`, `OrderReservationsPort.listByHolder`, `seesAllOrders(user)` y `DeskSearch` sin firma ni archivo.
* **Rationale & Recommendation**: Dar el archivo donde viven o declarar `DeskSearch` con sus cuatro variantes.

### El tope por teléfono no tiene valor en el design - Severity: Nit
* **Reviewer Lens:** `egm-comprehension`
* **Affected Scope:** `design.md` líneas 112 y 291; `tasks.md` líneas 237 y 373
* **Discrepancy Description**: El valor por defecto de `ORDER_MAX_PAIRS_PER_CUSTOMER` solo se infiere de las tareas (2); D5 usa 3 como ejemplo.
* **Rationale & Recommendation**: Decir el valor por defecto en el design.

### La regla de parada del sondeo es ambigua - Severity: Nit
* **Reviewer Lens:** `egm-comprehension`
* **Affected Scope:** `tasks.md` línea 309 (8.6); `design.md` línea 211
* **Discrepancy Description**: «Alto en un estado estable distinto de `RESERVED`» frente a la lista del design; para `CONFIRMING` no hay regla.
* **Rationale & Recommendation**: Usar la lista del design y nombrar `CONFIRMING`.

### «De 72 px a 360 px» no se entiende - Severity: Nit
* **Reviewer Lens:** `egm-comprehension`
* **Affected Scope:** `design.md` línea 215
* **Discrepancy Description**: Puede ser el ancho de cada pestaña o el ancho de pantalla en que caben las 5.
* **Rationale & Recommendation**: Aclararlo.

### Variables de entorno sin explicar - Severity: Nit
* **Reviewer Lens:** `egm-comprehension`
* **Affected Scope:** `tasks.md` línea 214 (5.4)
* **Discrepancy Description**: `STOCK_QUEUE_WORKER` y `EVENT_DISPATCHER` aparecen sin explicación.
* **Rationale & Recommendation**: Una nota que diga qué encienden.

### La regla de commits choca con otras pautas - Severity: Nit
* **Reviewer Lens:** `egm-comprehension`
* **Affected Scope:** `tasks.md` línea 8
* **Discrepancy Description**: Exige commits sin `Co-Authored-By` ni enlaces de sesión; el revisor dice que choca con las instrucciones de atribución de su entorno.
* **Rationale & Recommendation**: Decidir qué manda y escribirlo.
