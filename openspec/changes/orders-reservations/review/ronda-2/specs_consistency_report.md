# Goldfish Review Report

**Target:** los nueve specs delta de `J:\www\Clic Moda SCZ\openspec\changes\orders-reservations\specs\` (stock-reservations, order-lifecycle, cart-codes, customer-registry, stock-command-queue, stock-events, warehouse-stock, movement-types, product-catalog), leídos como un solo conjunto, contra `design.md`, `proposal.md`, los specs vigentes de `openspec/specs` y la puerta de salida del Bloque 1.

Abreviaturas: SR = stock-reservations, OL = order-lifecycle, CC = cart-codes, CR = customer-registry, SQ = stock-command-queue (delta), SE = stock-events (delta), WS = warehouse-stock (delta), MT = movement-types (delta), PC = product-catalog (delta), D = design.md, "vigente X" = `openspec/specs/X/spec.md`. Los números son líneas del archivo citado.

**Veredicto en lenguaje llano:** el conjunto NO está listo para implementar. Hay 1 bloqueante: la prueba que mide "el par vuelve en 60 s" no puede ni arrancar la API. Hay 11 puntos mayores, sobre todo escenarios que no se pueden construir tal como están escritos o que chocan con el diseño. La cobertura de la puerta de salida es casi completa (9 de 10 puntos, y el décimo existe pero no se puede ejecutar).

## Reviewer Status

| Reviewer | Status | Archivos leídos |
| --- | --- | --- |
| `egm-design` | completed | Los 9 deltas completos; design.md (674 líneas); proposal.md; config.yaml; vigentes stock-command-queue, stock-events, warehouse-stock, movement-types, product-catalog, warehouse-admin, public-catalog, staff-auth; el estándar y la persona. ROADMAP.md solo en parte (encabezados, "Código del carrito", "Reservas" líneas 94-119 y "Bloque 1" líneas 346-394). Grep en el resto de specs vigentes; shop-catalog-pages y shop-product-inquiry solo en las líneas que cita D:642. Sin archivos ilegibles. |
| `egm-structural` | completed | Los 9 deltas completos; design.md (674 líneas); proposal.md; config.yaml; los ocho vigentes pedidos (los mismos que el otro revisor); el estándar y la persona. ROADMAP.md solo en parte (líneas 83-118 y 346-391 más índice de encabezados). Grep en los 12 specs vigentes restantes. Grep en `services/api/src` (fuera del contexto indicado, solo para comprobar que el límite de inicio de sesión es por correo; no se usa como evidencia de hallazgos). No leyó tasks.md ni la carpeta review/. Sin archivos ilegibles. |

## 1. Puerta de salida del Bloque 1 (ROADMAP.md:380-389)

Resumen: 10 puntos de la puerta. 9 cubiertos y medidos como la puerta los enuncia. 1 cubierto en el papel pero NO ejecutable (punto 2, por el bloqueante B1). 0 sin escenario.

| # | Punto de la puerta | Escenario que lo cubre | Resultado |
| --- | --- | --- | --- |
| 1 | 50 reservas simultáneas del último par: 1 aceptada, 49 rechazadas, el disponible nunca baja de 0 | SR:42-44 "Last pair under contention" | Cubierto. Mide 1 ACTIVE, 49 REJECTED y disponible >= 0 por muestreo de eventos. Salvedad M8: no dice que son 50 titulares distintos ni que corre contra Postgres. |
| 2 | Una reserva vencida devuelve el par en 60 s o menos, con el barrido activo | SR:130-132 "Expired reservation returns the pair" (y SR:138-140) | Mide lo correcto pero NO ejecutable: usa `RESERVATION_TTL_SECONDS=1` y la API no arranca (B1). |
| 3 | El tercer par simultáneo de un mismo teléfono se rechaza; un carrito de varias variantes se aparta entero o no se aparta | OL:351-353 (tope) y OL:336-338, 344-346 (entero o nada) | Cubierto, más acotado: el tope se mide solo para origen `AGENT` (OL:348-349; desvío documentado en D:397 y D:653) y el carrito se arma con `lines`. |
| 4 | Un código ya consumido se rechaza | CC:131-133 | Cubierto. El consumo ocurre al crear el pedido, no "al apartar" (D:657, documentado). |
| 5 | Leerlo 2 veces antes de apartar funciona | CC:92-94 | Cubierto. |
| 6 | Un precio alterado en el carrito se ignora | CC:16-18 y OL:14 | Cubierto. |
| 7 | Confirmar 2 veces el mismo pedido: 1 solo pago confirmado y la existencia se descuenta 1 vez | OL:378-380 y OL:382-384 | Cubierto. |
| 8 | Un pago sobre una reserva vencida vuelve a apartar si el par está libre y, si no, abre un caso | OL:427-429, 431-433, 435-437 | Cubierto. |
| 9 | 100 % de los pedidos creados desde un carrito con `ref` lo conservan | OL:706-708 | Cubierto, con muestra de 10 pedidos. |
| 10 | Una prueba de contrato por cada puerto nuevo y `pnpm check:full` pasa | OL:729-735 | Cubierto en la enumeración (11 puertos, coincide con D:589-601). Es un control de CI, no un comportamiento; además dice "puerto nuevo" aunque incluye puertos ampliados o movidos (Nit N11). |

## 2. Comportamiento que design.md define y ningún spec dice

| Origen en el diseño | Qué falta | Severidad |
| --- | --- | --- |
| D2 D:96 (actualización de stock sin efecto) | Si el UPDATE de `stock_levels` de `RELEASE`, `EXPIRE` o `SELL` no cambia ninguna fila, el manejador lanza, se reintenta y termina en `PROCESSING_FAILED`. Sin escenario (protege `reserved`). | Major (M10) |
| D2 D:97 (qué conservan las filas cerradas) | `REJECTED` conserva unidades pedidas y fechas nulas; `RELEASED`, `EXPIRED` y `SOLD` conservan fechas; el cierre previo queda con 0 unidades. Sin escenario. | Nit |
| D2 D:62 (CHECK de la tabla de comandos) | SR:20-22 solo prueba titular y línea faltantes en `RESERVE` y `SELL`. Faltan `holder_ref` y `line_no` en `RELEASE` y `EXPIRE`, `reservation_id` no nulo exactamente en 4 tipos y `type_code` nulo exactamente en `RESERVE`, `RELEASE` y `EXPIRE`. | Nit |
| D2 D:103 | El disponible resultante en `reservation.sale_rejected` de un `SELL` sin fila (SR:268 no lo menciona). | Nit |
| D2 D:70 | `POST /inventory/commands` con un tipo de reserva debe rechazarse; SQ:121-126 lo dice pero sin escenario de envío. | Nit |
| D2 D:72 | Longitud de la clave `EXPIRE` y generaciones de hasta 6 dígitos. | Nit |
| D3 D:114 | Congelar pone `expire_attempts` en 0 y `expire_retry_at` en nulo. Sin spec, y choca con SQ:117-119 (ver M2). | Major (en M2) |
| D3 D:111 | Congelar puede acortar una reserva: `frozen_until = ahora + 900 s` aunque `expires_at` fuera más tardío. SR:196 y SR:200 no lo dicen. | Nit |
| D4 D:142 | Si la pasada entera falla, `ReservationSweeper` registra el error y espera su periodo. Sin escenario. | Nit |
| D6 D:343 | Igual para `OrdersReconciler`. Sin escenario. | Nit |
| D6 D:341 | Un `holderRef` que no es uuid se trata como pedido inexistente; los lectores Zod se prueban con el payload real del otro contexto. Sin escenario. | Nit |
| D6 D:313 (paso 4 de confirmar pago) | Si el estado cambió entre el congelamiento y el segundo `modify`, se aplica la fila de la tabla para ese estado. Solo está el caso de otras reservas vigentes (OL:394-399); faltan `CANCELLED`, `EXPIRED`, `CONFIRMING` y `PAID`. | Nit |
| D6 D:297 y D7 D:362 | Confirmar sobre un pedido en `PAID` responde de inmediato; solo está en el texto (OL:402), sin escenario propio. | Nit |
| D6 D:249 / D6 D:354 | Pedido `REJECTED` con `LINE_ALREADY_HELD` sin pago. Sin escenario. | Nit |
| D6 D:325 y D6 D:263 | Forma de cada elemento de `release`: `{ reservationId, variantId, units }`. OL:603-623 no la declara. | Nit |
| D6 D:309 y D:618 | Confirmar pago nunca retiene dos conexiones a la vez (análisis de pool). Sin escenario. | Nit |
| D11 D:449 | Forma de la respuesta del pedido (`id`, `number`, `createdBy`, `attempt`, `paymentClaimedAt`, `paymentClaimedBy`, `paidAt`, `rejectReason`, `expireReason`, `attentionReason`, líneas con estado de línea y de reserva, `total`, fechas). Solo se prueba de pasada (OL:14, OL:111, OL:668-670). | Major (M9) |
| D11 (errores 422/404/409) | No se fija el nombre de la propiedad JSON del error por campo (por ejemplo el error en `lines[1].variantId`), ni qué campo lleva el código en 404 y 409. Solo CC:64 fija un cuerpo completo (500). | Major (M9) |
| D11 D:436 | Varios roles a la vez (Despacho más Atención) en `GET /orders/:id`. | Nit |
| OL:20-30 | Sin escenario de error para unidades sobre `CART_MAX_UNITS` en `lines`, variante inexistente en `lines`, `customer.name` de solo espacios. | Nit |
| D12 | Valor por defecto de `RESERVATION_SWEEPER` (`on`, D:477) y de `settlePollMs = 100` (D:493). Falta la regla cruzada TTL/timeout en SR:181-186 (solo vive en OL:723 y D:489). | Nit (la regla cruzada va en B1) |
| D10 D:419 | `FindCustomerUseCase` y `CustomerDirectoryPort.find` sin escenario en CR. | Nit |
| Plan de migración D:459-469, D:627, D:630-636 | `down` que se niega a correr si hay comandos de reserva; los comandos anteriores quedan iguales; vuelta atrás con reservas vivas. | Nit |

Cubiertas completas: todas las filas de la tabla de efectos de D2 (SR:49-118), todas las reglas de conciliación de D6 (OL:157-301, con las situaciones inalcanzables por rutas marcadas "prueba de dominio"), todas las acciones de crear, confirmar y cancelar (OL:375-553 y SR:195-224), todas las rutas y códigos HTTP de D11 (OL:679-701, CC:9-126) y las variables de D12 (SR:181-186, OL:722-727, CC:162-174).

## 3. Afirmaciones de los specs vigentes que este change vuelve falsas o desalineadas

Los requisitos MODIFIED conservan el nombre idéntico al vigente (5 en SQ, 2 en SE, 3 en WS, 2 en MT, 1 en PC) y no se pierde ningún escenario vigente. Hay recortes de alcance deliberados, justificados en el proposal, que conviene tener presentes: SQ:4 y SQ:57 (solo comandos de movimiento), SQ:19 (de "no cambió nada" a "el stock no cambió"), SQ:64 y MT:19 (tipo de movimiento solo en rutas), SE:4 y SE:11-12, WS:15 ("unidades físicas"), y SE:27, que quita de vigente stock-events:55 la frase "para que un suscriptor pueda ignorar uno viejo" (se pierde esa protección en los eventos de reserva porque el pedido concilia con el estado real).

| Spec vigente | Afirmación | Qué pasa con este change |
| --- | --- | --- |
| vigente stock-command-queue:49-58 ("Commands are idempotent", no modificado) | La misma clave con otro contenido es conflicto; y vigente stock-command-queue:50 dice que el sistema devuelve el comando original. | SQ:122 y SQ:128-130 dicen que una clave usada por un comando de reserva responde conflicto. Dos reglas para el mismo caso en el spec fusionado. Además no se define el caso de una clave de reserva repetida con otra huella (M4). Falso/ambiguo. |
| vigente stock-command-queue:3-4 y vigente stock-events:3-5 (Purpose) | Hablan solo de cambios de stock. | Quedan incompletos; D:29 dice que se amplían a mano al archivar. Ningún requisito lo fuerza. Dejar como tarea explícita. Desalineado. |
| vigente movement-types:10 | El código del tipo se genera a partir del nombre. | MT:4 fija "Venta" = `SALE`, que no se deriva del nombre. Es una excepción de semilla que el delta no acota. Desalineado (Nit). |
| vigente shop-catalog-pages:76 y vigente shop-product-inquiry:51 | No se guardan datos personales; `ref` solo en cookie. | D:642 lo admite y lo difiere al bloque 3; no se vuelve falso hasta que la tienda envíe carritos. Documentado. |
| vigente staff-auth:19-28 | Límite de 5 intentos por correo en 15 min. | Sigue cierto. El revisor estructural comprobó que el límite es por correo. D:616 sobreestima el riesgo de `trust proxy`: solo afectaría a un cuerpo sin correo. CC:85-87 lo comprueba. |
| vigente stock-command-queue:78-83, :111-116; stock-events:24-37, :61-66; warehouse-stock:9, :19-24, :63-68; warehouse-admin:9-18, :45-58, :86-88; public-catalog:23-39, :77-86; product-catalog:83 | Cola, eventos, existencias, roles y "disponible = físico − reservado". | Revisados: siguen ciertos y varios cobran efecto real (disponible ahora baja con reservas). Sin contradicción. |

## 4. Prioritized Findings (Blockers -> Major -> Nits)

Desglose: 1 Blocker, 11 Major, 11 Nit.

### B1. TTL de 1 segundo imposibilita arrancar la API y bloquea la prueba de 60 s - Severity: Blocker
* **Reviewer Lens:** `egm-design`, `egm-structural` (ambos lo detectaron)
* **Affected Scope:** SR:131 y SR:139; D:142; D:475 y D:481 y D:489; SR:182; OL:723 y OL:726-727.
* **Discrepancy Description**: los escenarios de la puerta fijan `RESERVATION_TTL_SECONDS=1`. D12 exige `ORDER_RESERVING_TIMEOUT_SECONDS` menor que el TTL, y ese timeout tiene mínimo 5. Con TTL=1 la API no arranca; con cualquier timeout válido hace falta TTL >= 6. El rango declarado de TTL (1 a 86400) es engañoso: los valores 1 a 5 nunca arrancan. La regla cruzada solo vive en OL:723 y D:489, no en SR:181-186.
* **Rationale & Recommendation**: es el criterio de aceptación del bloque. Subir el mínimo de TTL a 6 y usar TTL=6 con timeout=5 en las pruebas, o bajar el mínimo del timeout, o no validar la relación cuando ambos son explícitos. Agregar en SR la regla cruzada y un escenario de arranque con TTL entre 1 y el timeout.

### M1. Escenario "Sale that arrives after the sale failure" no se puede cumplir - Severity: Major
* **Reviewer Lens:** `egm-design`, `egm-structural`
* **Affected Scope:** OL:454-456; D:214, D:234, D:240, D:246-247, D:257.
* **Discrepancy Description**: el escenario espera dos `order.attention_required` (`SALE_NOT_APPLIED` y `SALE_AFTER_CLOSE`). Pero la primera conciliación lee el estado real: ya ve la línea 1 en `SOLD` y la línea 2 con venta fallida, y deja el pedido `EXPIRED` con `SALE_NOT_APPLIED`. La entrega de `reservation.sold` ya no encuentra una línea "vendida ahora" (D:240), así que no hay `SALE_AFTER_CLOSE`.
* **Rationale & Recommendation**: el resultado solo ocurre si el `SELL` de la línea 1 se aplica después de la primera conciliación. Reescribir con el orden explícito: procesar la línea 2, ejecutar la entrega de `sale_rejected`, procesar la línea 1 y ejecutar la de `sold`.

### M2. "Expiry after freezing" espera generación 0, pero D4 deja la fila en generación 1 - Severity: Major
* **Reviewer Lens:** `egm-design`, `egm-structural`
* **Affected Scope:** SQ:117-119 y SQ:107; D:114, D:131, D:502; D:72 y D:309 (momento en que se toma `ahora`).
* **Discrepancy Description**: SQ dice que el segundo `EXPIRE` es "de generación 0 con clave distinta". D:114 pone `expire_attempts` en 0 al congelar, pero D:131 dice que un `EXPIRE` de generación n que queda `NOT_DUE` pone `expire_attempts = n + 1`. El `NOT_DUE` ocurre después de congelar, así que la fila queda en 1 y la clave siguiente sería `...:<epoch2>:1`. Además D:72 dice que `ahora` se toma al empezar la petición y D:309/314 dice que cada paso toma la hora cuando corre; con un solo token `CLOCK` el escenario solo es construible a nivel de caso de uso.
* **Rationale & Recommendation**: decidir una opción y escribirla: el manejador de `NOT_DUE` no toca los contadores si el vencimiento de la fila ya no es el de la clave (y decir qué epoch compara), o el escenario espera generación 1. Unificar cuándo se toma `ahora`.

### M3. "Many overdue reservations at once" mezcla tiempo real con espera simulada - Severity: Major
* **Reviewer Lens:** `egm-design`, `egm-structural`
* **Affected Scope:** SR:138-140; D:366 (`SLEEP` de prueba); SR:134-136, SR:142-144, SR:150-152.
* **Discrepancy Description**: exige a la vez "todos los pares vuelven en 60 s o menos" (reloj real, `RESERVATION_SWEEP_MS=30000`, plazo de 90 s) y "con la espera de prueba, no se pide ninguna pausa". La `SLEEP` de prueba avanza el `FakeClock` y resuelve enseguida, así que no se mide tiempo real con ella. Crear 250 reservas dentro de un TTL real depende de la carga. Depende también de B1.
* **Rationale & Recommendation**: partir en dos escenarios: uno con reloj y `SLEEP` de prueba para contar pasadas y pausas, y otro de latencia real con un número de reservas que quepa.

### M4. Idempotencia vigente contradicha y caso de clave repetida con otra huella sin definir - Severity: Major
* **Reviewer Lens:** `egm-design`, `egm-structural`
* **Affected Scope:** SQ:122 y SQ:128-130 (ADDED "Reservation commands stay internal"); vigente stock-command-queue:49-58; D:63, D:71, D:508.
* **Discrepancy Description**: "Commands are idempotent" no está entre los MODIFIED y sigue diciendo que se devuelve el comando original. El delta dice que una clave de reserva usada por otro grupo responde conflicto. Además, ni SQ:106-119 ni SR:233-246 dicen qué pasa si una clave de reserva ya existe con otra huella (`request_hash`): ¿se ignora o es conflicto? D:71 y D:508 dicen solo que la clave existente no cuenta.
* **Rationale & Recommendation**: modificar "Commands are idempotent" acotando "el comando original" a los comandos de movimiento, o mover la regla de conflicto allí, y definir el caso de la huella distinta con un escenario.

### M5. "Sale not applied" pide un orden de cola imposible - Severity: Major
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** OL:569-571; D:319, D:98; OL:473-475.
* **Discrepancy Description**: exige que la cola procese el `EXPIRE` antes que el `SELL` en un pedido `CONFIRMING`. Pero el `SELL` se encoló antes en el mismo carril y se procesa primero; sobre una `FROZEN` vencida sin barrer, vende. Solo es alcanzable si el `SELL` nunca se encoló, que es el caso de OL:473-475. Así el resultado (`EXPIRED` con `SALE_NOT_APPLIED`) duplica ese escenario.
* **Rationale & Recommendation**: reescribir indicando que el `SELL` no se encoló, o eliminarlo por duplicado.

### M6. "Sale after a cancellation with its notice lost": precondición inalcanzable como está escrita - Severity: Major
* **Reviewer Lens:** `egm-structural`, `egm-design` (como nota N8)
* **Affected Scope:** OL:477-479; OL:535-537; D:307.
* **Discrepancy Description**: dice que el pedido se cancela con el `SELL` de una línea aún en el carril. Pero cancelar un pedido `CONFIRMING` da 409; el único camino es `CONFIRMING`, luego `EXPIRED` (una línea terminada) y luego cancelar con el `SELL` de la otra aún pendiente. El escenario no lo describe.
* **Rationale & Recommendation**: escribir esa secuencia en el escenario.

### M7. OL:311 contradice su propio escenario y la regla del plazo no está en el texto principal - Severity: Major
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** OL:220, OL:311, OL:317-319; D:231, D:240 (regla 6).
* **Discrepancy Description**: el texto dice que una lectura vieja "MUST dejar el pedido igual que una sola lectura actual". El escenario exige lo contrario: a los 121 s una lectura hecha a los 119 s no vence el pedido y una lectura actual sí. La regla "el plazo se mide con la hora de la lectura" solo vive en el escenario.
* **Rationale & Recommendation**: subir esa regla al texto de OL:220 y OL:311 y corregir la frase de "igual que una lectura actual".

### M8. "Last pair under contention" depende de datos no declarados - Severity: Major
* **Reviewer Lens:** `egm-structural`, `egm-design` (como salvedad en la puerta)
* **Affected Scope:** SR:43-44; D:83 (`LINE_ALREADY_HELD`); D:396.
* **Discrepancy Description**: espera 49 rechazos con `INSUFFICIENT_STOCK`. Si los 50 `RESERVE` comparten titular y línea, el motivo sería `LINE_ALREADY_HELD`. Falta decir que son 50 titulares distintos y que corre contra Postgres (la puerta exige concurrencia real).
* **Rationale & Recommendation**: declarar 50 titulares distintos y la base real.

### M9. Falta un requisito sobre la forma de la respuesta del pedido y el formato de errores - Severity: Major
* **Reviewer Lens:** `egm-design`, `egm-structural`
* **Affected Scope:** OL (sin requisito); D:449 y D:438-447; CC:64.
* **Discrepancy Description**: D enumera los campos del pedido que devuelve la API y los errores 422 por campo, 404 y 409 con su código. Los specs solo los tocan de pasada (OL:14, OL:111, OL:668-670) y solo CC:64 fija un cuerpo de error completo. Es la interfaz que consumirán los bloques 2 y 4.
* **Rationale & Recommendation**: agregar un requisito "The order response carries..." con su escenario y una frase que remita al formato de errores existente.

### M10. Error de stock sin efecto definido en D2 y sin escenario - Severity: Major
* **Reviewer Lens:** `egm-design`, `egm-structural`
* **Affected Scope:** D:96; SR sin escenario.
* **Discrepancy Description**: si el UPDATE de `RELEASE`, `EXPIRE` o `SELL` no cambia ninguna fila, el manejador lanza, se reintenta y acaba en `PROCESSING_FAILED`. Es la garantía que evita corromper `reserved` y nadie la prueba.
* **Rationale & Recommendation**: escenario con `reserved` incoherente sembrado a mano.

### M11. OL:121 contradice a OL:402 y OL:408-410 - Severity: Major
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** OL:121; OL:402; OL:408-410.
* **Discrepancy Description**: OL:121 dice que una acción sobre un estado que no la acepta "MUST NOT aplicarse", pero OL:402 y OL:408-410 exigen anotar el pago y guardar `PAYMENT_ON_CLOSED_ORDER` en `CANCELLED` y `REJECTED`, que es aplicar un efecto.
* **Rationale & Recommendation**: acotar OL:121 a "no cambia el estado".

### N1. Numeración de reglas de RESERVING distinta entre spec y diseño - Severity: Nit
* **Reviewer Lens:** `egm-design`, `egm-structural`
* **Affected Scope:** OL:158, OL:193, OL:217; D:249-250, D:252, D:299, D:339.
* **Discrepancy Description**: OL junta las reglas 2 y 3 de D en una "Segunda" y llama "Cuarta" a la regla 5; D:299 y D:339 citan "regla 5".
* **Rationale & Recommendation**: unificar la numeración para conservar la trazabilidad.

### N2. SR:47 enumera mal las excepciones de la regla "NOT_APPLICABLE" - Severity: Nit
* **Reviewer Lens:** `egm-design`, `egm-structural`
* **Affected Scope:** SR:47, SR:59, SR:68, SR:121; D:86, D:89, D:131.
* **Discrepancy Description**: no menciona `NOT_DUE` (otro `REJECTED` sin publicar), el cierre previo queda `APPLIED` y no `REJECTED`, y falta la transición `ACTIVE` a `FROZEN`. SR:121 dice que un vencimiento no vencido "MUST NOT cambiar nada", pero D anota `expire_attempts` y `expire_retry_at`.
* **Rationale & Recommendation**: reescribir la frase y matizar SR:121.

### N3. "Eventos de estado" sin definir - Severity: Nit
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** OL:136; OL:285; D:245-247.
* **Discrepancy Description**: OL:136 prohíbe eventos de estado sin cambio de estado, pero `order.attention_required` puede emitirse sin cambio de estado.
* **Rationale & Recommendation**: definir "evento de estado".

### N4. "MAY" no verificable en OL:103 - Severity: Nit
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** OL:103; OL:109-111, OL:693.
* **Discrepancy Description**: "MAY agregar ese contacto" no se puede probar y OL:109-111 y OL:693 lo vuelven obligatorio para `GET /orders/:id`.
* **Rationale & Recommendation**: cambiar a SHALL.

### N5. Escenarios de CC con varias salidas y sin observable - Severity: Nit
* **Reviewer Lens:** `egm-design`, `egm-structural`
* **Affected Scope:** CC:73-75 y CC:77-79; CC:47; CC:21; CC:66-67.
* **Discrepancy Description**: "dos peticiones" y luego "una segunda emisión de la primera" son tres; "How TRUST_PROXY is read" junta 7 casos sin observable (qué IP se usa, sin fijar `X-Forwarded-For`). CC:47 dice "11 unidades en total" sin que D:405 o D:443 digan si el máximo es por línea o total. CC:21 no valida `units < 1` ni variante repetida. No declara que la IP no se persiste (vigente shop-product-inquiry:51).
* **Rationale & Recommendation**: partir el escenario, fijar la IP observada, y aclarar el máximo y las validaciones.

### N6. Escenarios que prueban un instrumento de prueba, no una obligación - Severity: Nit
* **Reviewer Lens:** `egm-design`, `egm-structural`
* **Affected Scope:** OL:54, CC:129; OL:79-81, OL:633; SE:46-48; OL:99.
* **Discrepancy Description**: la convención de "clave nueva" es una instrucción de prueba. "Se enciende la cola" no dice que también hay que encender el despachador para llegar a `RESERVED`, y SE:46-48 no dice cómo se enciende (el interruptor se lee al arrancar). OL:99 repite "pedido-0001" sin el contenido del original.
* **Rationale & Recommendation**: sacar la convención del requisito y declarar los interruptores.

### N7. Duplicación de requisitos entre specs - Severity: Nit
* **Reviewer Lens:** `egm-design`, `egm-structural`
* **Affected Scope:** CR:54-59 y OL:596-601; SR:188-193 y SQ:99-104; SE:33-35 y OL:321-323; OL:158 y OL:334.
* **Discrepancy Description**: las mismas obligaciones en dos lugares, con riesgo de deriva.
* **Rationale & Recommendation**: dejar una fuente y remitir desde la otra.

### N8. Debilitaciones de redacción sin nota - Severity: Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** SQ:19; SQ:38; SE:27; SR:256.
* **Discrepancy Description**: SQ:19 es más débil que vigente stock-command-queue:24. SQ:38 exige que un `SELL` agotado quede "registrado en su reserva" sin matizar "si la fila existe" (D:101). La guarda "solo si el comando pasó a `REJECTED` en esa operación" (SR:256) no está en el texto de SQ:38. SE:27 pierde la cláusula de ignorar un evento viejo.
* **Rationale & Recommendation**: matizar el texto y dejar constancia de la debilitación.

### N9. Pruebas con tiempo real o de control de CI - Severity: Nit
* **Reviewer Lens:** `egm-design`, `egm-structural`
* **Affected Scope:** OL:675-677 (p95 en tiempo real, D:375, D:607); OL:146-148 (7 s); OL:733-734; SR:151-152; SR:214-216.
* **Discrepancy Description**: el p95 es una prueba de sistema, no de CI normal. El escenario de 7 s prueba una ausencia en tiempo real, aceptable con valores reducidos. SR:151-152 dice "la siguiente pide una pausa" cuando la pausa la pide la misma pasada que creó menos de 100. SR:214-216 prueba `SOLD` y `RELEASED` pero no `EXPIRED` ni `REJECTED` para la lista "finales" de D:194.
* **Rationale & Recommendation**: aclarar la naturaleza de cada prueba y corregir la redacción.

### N10. Requisitos cuyo texto principal omite una obligación que solo está en sus escenarios - Severity: Nit
* **Reviewer Lens:** `egm-design`, `egm-structural`
* **Affected Scope:** SR:24-25 (crear la fila de nivel y publicar el rechazo, SR:35-37); SR:97-98 (segunda venta `REJECTED` sin publicar, SR:108-110); SR:127-128 (lote de 100, pausa, reservas apartadas fuera del lote, SR:134-152); SR:181-182 (regla cruzada con el timeout); SR:195-196 (lista vacía, SR:218-220); SR:233-234 (ignorar tipos desconocidos, SR:244-246); SR:255-256 (`EXPIRE` agotado, SR:270-272); OL:75-76 (OL:86-88, OL:94-96); OL:219-220 y OL:310-311 (hora de la lectura, ver M7); OL:375-376 (`EXPIRED_WITH_PAYMENT`, OL:390-392); OL:458-459 (OL:485-487); OL:508-509 (`RESERVE` en cola, OL:551-553); OL:625-626 (OL:668-670); OL:32 (la clienta sí queda registrada si otro pedido consumió el código, sin escenario); CC:55-56 (cuerpo del 500, CC:64); CC:66-67 y CC:169-170 (semántica de `TRUST_PROXY`, CC:77-79); CC:89-90 (estado `VALID`, CC:96-98); SQ:84-85 (solo `SELL` crea movimiento, SQ:95-97).
* **Discrepancy Description**: la obligación aparece solo en los escenarios.
* **Rationale & Recommendation**: subirla al texto del requisito.

### N11. Detalles de redacción y de cobertura menores - Severity: Nit
* **Reviewer Lens:** `egm-design`, `egm-structural`
* **Affected Scope:** OL:729-735 ("puerto nuevo" incluye `StockCommandProcessingPort` ampliado y `ClockPort` movido); OL:116-118 (no prueba la ausencia de teléfono y nombre exigida en OL:113-114); OL:147 y D:208 (orden entre estados terminales de línea sin definir); OL:600-601 (no enumera `order.cancelled`, `order.rejected`, `order.expired`, `order.attention_required`); SQ:1, SE:1, WS:1, MT:1 y PC:1 sin `# Spec Delta` mientras SR, OL, CC y CR sí lo llevan; D:130-138 interrumpe la lista numerada; SR:16-19 (un `EXPIRE` con 2 unidades solo se inserta a mano); D:616 sobreestima el efecto de `trust proxy` sobre el límite de inicio de sesión.
* **Discrepancy Description**: inconsistencias menores de forma y de cobertura.
* **Rationale & Recommendation**: corregir en la próxima edición.

## Archivos efectivamente leídos (consolidado)

Entre los dos revisores se leyeron completos los nueve targets, design.md, proposal.md, config.yaml, los ocho specs vigentes pedidos (stock-command-queue, stock-events, warehouse-stock, movement-types, product-catalog, warehouse-admin, public-catalog, staff-auth) y el estándar. ROADMAP.md se leyó solo en las secciones pedidas. Ningún archivo pedido fue ilegible. Los demás specs vigentes se recorrieron solo con búsquedas. No se leyeron tasks.md ni la carpeta review/ (no estaban en el contexto). Los números de línea de los hallazgos son los que citaron los revisores; no los verifiqué contra los archivos.
