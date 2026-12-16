# Goldfish Review Report

**Target:** `J:\www\Clic Moda SCZ\openspec\changes\orders-reservations\design.md` (líneas 1-368)

Pregunta central: ¿es este el diseño más pequeño que pasa la puerta de salida del Bloque 1 (ROADMAP.md líneas 380-389)? Respuesta de los dos revisores: no. Además hay tres huecos reales de producción: venta aplicada dos veces, pedido atascado en `CONFIRMING` o `RESERVING`, y par retenido para siempre.

## Reviewer Status

| Reviewer | Status | Archivos leídos |
| --- | --- | --- |
| `egm-zoom-out` | completed | design.md (completo), proposal.md, tasks.md, ROADMAP.md, config.yaml, ARCHITECTURE.md, zoom-out-standard.md, persona `zoom_out.md`. Código: `event-dispatcher.ts`, `typeorm-stock-processing.adapter.ts` y fragmentos de `command-values.ts` y `delivery-policy.ts`. No leyó `specs/` del change (no estaban en el contexto). No leyó `database.config.ts` completo (solo grep). |
| `egm-inventive-catalyst` | completed | design.md (completo), proposal.md, tasks.md, ROADMAP.md, config.yaml, ARCHITECTURE.md, persona `inventive_catalyst.md`. Código: lectura parcial de `event-dispatcher.ts`, `typeorm-event-deliveries.ts` y `typeorm-stock-processing.adapter.ts`. Solo búsqueda en `event-outbox.ts`, `delivery-policy.ts`, `command-values.ts`, `identity.module.ts`, `login-throttler.guard.ts` y tres migraciones. No leyó `specs/` ni el estándar zoom-out. |

Confianza baja: toda afirmación sobre el tamaño del pool de conexiones (ninguno lo verificó). Los hallazgos sobre `specs/` (si algún escenario exige congelar o prorrogar) no se pudieron comprobar. Las secuencias 2 y 3 del catalizador y la secuencia 1 del zoom-out se derivan de las tablas del diseño y de las políticas de reintento existentes, no de código nuevo (aún no existe).

## Prioritized Findings (Blockers -> Major -> Nits)

### Venta aplicada dos veces por hechos que llegan desordenados - Severity: Blocker
* **Reviewer Lens:** `egm-zoom-out`, `egm-inventive-catalyst` (coinciden)
* **Affected Scope:** líneas 172-173, 176-178, 185 (tabla de transiciones) y 159, 265
* **Discrepancy Description**: La tabla solo trata `reservation.sold` y `reservation.sale_rejected` con el pedido en `CONFIRMING`. No dice qué pasa con un `sold` vigente que llega con el pedido ya en `EXPIRED`, `CANCELLED` o `REJECTED`. Secuencia: (1) pedido de 2 líneas A y B en `CONFIRMING`; (2) `SELL` de A se aplica (`on_hand` baja); (3) `SELL` de B se rechaza con `NOT_APPLICABLE`; (4) el hecho `sold(A)` va tarde por un reintento (el despachador ordena por `available_at, e.seq`, `typeorm-event-deliveries.ts:37`) o porque el carril de A va retrasado; (5) `sale_rejected(B)` llega primero y el pedido pasa a `EXPIRED` con A todavía `ACTIVE` en el espejo del pedido, y publica `release` que incluye A; (6) pago tardío o `Reintentar` crean reservas nuevas "para las líneas no vendidas", y A cuenta como no vendida; (7) se reserva y se vende un segundo par de A. Además `stock_reservations` solo tiene unicidad por `id`, así que la base no lo frena. Resultado: stock descontado dos veces por un solo pago.
* **Rationale & Recommendation**: Tres capas, de menor a mayor costo: (i) `reservation.sold` se aplica en cualquier estado del pedido (marca la línea `SOLD` y, si hace falta, registra atención); (ii) el camino `sale_rejected` a `EXPIRED` no publica `release` de reservas de un pedido que tenía `SELL` en cola, porque ese `SELL` las consume o las encuentra finales; (iii) índice único parcial `stock_reservations (holder_ref, line_no) WHERE status IN ('ACTIVE','FROZEN','SOLD')`, con un caso de contrato para la violación (hoy se convertiría en 5 reintentos y unos 8 s de carril bloqueado antes de `PROCESSING_FAILED`). Alternativa: el nuevo intento decide "vendida" con una lectura SQL del estado real de inventario, no con el espejo del pedido. Definir también `activated` y `rejected` vigentes con el pedido en estados finales (tasks 7.4 lo menciona, la tabla no).

### Pedido atascado en `CONFIRMING` o `RESERVING` sin salida automática - Severity: Blocker
* **Reviewer Lens:** `egm-zoom-out`, `egm-inventive-catalyst` (coinciden)
* **Affected Scope:** líneas 174, 180, 184, 186, 188, 223, 353
* **Discrepancy Description**: Caso `CONFIRMING`: (1) `ConfirmPayment` congela, pasa a `CONFIRMING` y publica `order.payment_confirmed`; (2) la entrega al suscriptor de inventario agota 5 intentos (espera 0,5-1-2-4 s, `delivery-policy.ts:3-6`) y queda en `needs_review`, así que nunca se encola `SELL`; (3) a las 24 h vence el tope y `reservation.expired` llega con el pedido en `CONFIRMING`; (4) la línea 180 dice "sin cambio: la venta será rechazada", pero esa venta nunca existió; (5) `cancel`, `retry`, `freeze` y `confirm` dan conflicto o no cambian nada en `CONFIRMING`. El pedido queda con pago recibido para siempre. Caso `RESERVING`: si falla el encolado de `order.placed`, no existe ninguna reserva, ningún hecho mueve el pedido, y además cuenta para el tope de pares (línea 223), así que la clienta recibe `PAIR_LIMIT_EXCEEDED`. La salida es un procedimiento manual (línea 353) que no sirve si el fallo es determinista (por ejemplo, desajuste del lector Zod).
* **Rationale & Recommendation**: (i) `reservation.expired` sobre `CONFIRMING` debe llevar a `EXPIRED` con `attention_required`, igual que `sale_rejected` (elimina la fila 180); (ii) un vigilante de pedidos en tránsito, reutilizando el ciclo del barrido, que pase a `EXPIRED` con motivo los `RESERVING` o `CONFIRMING` más viejos que `RESERVATION_TTL_SECONDS`, publicando `order.expired` con su `release`. Las filas de hechos tardíos deben ser seguras ante entregas rescatadas.

### Par retenido para siempre cuando un `EXPIRE` agota sus intentos - Severity: Blocker
* **Reviewer Lens:** `egm-zoom-out`, `egm-inventive-catalyst` (coinciden)
* **Affected Scope:** líneas 7, 51, 71, 91, 354
* **Discrepancy Description**: (1) una reserva `ACTIVE` vence y el barrido encola `EXPIRE:<id>:<epoch ms>`; (2) una caída de base de unos 8 s agota los 5 intentos (`command-values.ts:27-30`); (3) `failed()` marca el comando `REJECTED PROCESSING_FAILED` (`typeorm-stock-processing.adapter.ts:227-251`), sin publicar nada (línea 71); (4) `idempotency_key` es única en toda la tabla (línea 7), así que si la clave no cambia el barrido recibe el comando ya rechazado y no reencola; (5) `reserved` sigue contando el par; (6) el diseño solo suma `overdueReservations` y registra un error (línea 354), sin acción para el Gerente. Durante los reintentos, el comando bloquea a los posteriores de su variante, incluidos los `RESERVE` (ARCHITECTURE.md:162; `CANDIDATES` con `DISTINCT ON (variant_id)`). Un `RELEASE` agotado (línea 71) tiene el mismo efecto hasta que la reserva venza (30 min si `ACTIVE`, hasta 24 h si `FROZEN`).
* **Rationale & Recommendation**: El barrido debe reencolar un `EXPIRE` si no hay uno `PENDING` para ese `reservation_id` (índice en tasks 1.1) y el anterior terminó `REJECTED PROCESSING_FAILED`, con clave que incluya un sufijo de generación. Poner un tope de reencolados antes de alertar, para que una reserva "veneno" no bloquee su carril cada 15 s. Nota: la clave con epoch ms solo sirve de reintento si el epoch cambia; si se recorta la prórroga y se deja la clave fija, esa propiedad se pierde.

### Congelar y prorrogar no los mide la puerta del Bloque 1 - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`, `egm-inventive-catalyst` (coinciden)
* **Affected Scope:** líneas 51, 64, 72, 77-87, 166, 171-172, 187, 189, 191, 205, 254, 263, 274-275, 321, 338, 344
* **Discrepancy Description**: El "Se construye" del Bloque 1 (ROADMAP 372-378) dice "reservar, liberar y vencer". La puerta (380-389) no menciona congelar ni prorrogar; esas pruebas están en la puerta del Bloque 4 (ROADMAP 465). Piezas que sobran en este bloque: estado `FROZEN`, columnas `frozen_until` y `extended`, dos índices parciales y un CHECK, variables `RESERVATION_FREEZE_CAP_SECONDS` y `RESERVATION_EXTENSION_SECONDS`, ruta `POST /orders/:id/freeze` y `FreezeOrderUseCase`, `ExtendOrderReservationsUseCase`, `OrderReservationsPort` (`freezeAll`, `extendAll`, `statusOf`) con adaptador, fake y contrato, motivo `PAYMENT_NOT_HELD`, rechazo `NOT_DUE` y el epoch ms en la clave de `EXPIRE`, y el rodeo "RELEASE antes que RESERVE" (línea 205). Efectos adicionales: esta pieza obliga a escribir directo sobre `stock_reservations` (excepción al carril único) y, según la línea 191, usa dos conexiones del pool por petición (riesgo de inanición con 50 confirmaciones simultáneas; pool no verificado, confianza baja).
* **Rationale & Recommendation**: Qué se rompe al quitarlo: nada de la puerta del Bloque 1. Si `EXPIRE` gana a `SELL` en la ventana de 1-2 s entre confirmar y vender, ya existe el camino `SALE_NOT_APPLIED` con `order.expired` y `attention_required` (línea 178), que es lo que la puerta pide ("abre un caso"). Se pierde poder "tomar un caso" y detener el reloj, que es del Bloque 4, donde `FROZEN` se agrega con una migración que amplía un CHECK. Si se corta, `NOT_DUE` también sobra, pero `statusOf` debe conservarse como lectura SQL (o hacer que `reservation.activated` lleve `expiresAt`, línea 73) para resolver el Blocker de venta doble. Matiz: el roadmap lista congelar y prorrogar en "Reservas" (ROADMAP 110-111); recortarlo es una decisión de alcance del caller. Si se recorta, revisar `specs/` (ninguno lo leyó).

### `Retry` es innecesario para la puerta - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`, `egm-inventive-catalyst` (coinciden)
* **Affected Scope:** líneas 172-173, 185-186, 255, 321
* **Discrepancy Description**: `POST /orders/:id/retry` y `RetryOrderUseCase` no los usa ninguna fila de la puerta. El pago tardío ya crea el intento `attempt + 1` desde `ConfirmPayment` (líneas 172-173), que cubre ROADMAP 387.
* **Rationale & Recommendation**: Quitar ruta, caso de uso y filas de la tabla; conservar solo el método de dominio que sirve al pago tardío. Además cierra el hueco de límite de pares (siguiente hallazgo).

### El límite de pares se puede eludir por `Reintentar` y pago tardío - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 172, 173, 185, 223
* **Discrepancy Description**: Estas rutas llevan el pedido de `EXPIRED` a `RESERVING` sin pasar por `create`, así que no revisan el límite de 2 pares por teléfono. Una clienta con 2 pares vencidos puede crear 2 pedidos nuevos y reintentar los vencidos: 4 pares apartados. La puerta mide el límite (ROADMAP 382-389).
* **Rationale & Recommendation**: Validar el tope también en la transición `EXPIRED` a `RESERVING`, o quitar `Retry` y definir qué hace el pago tardío si excede el tope.

### Eventos sin consumidor y piezas con costo de entrega - Severity: Major
* **Reviewer Lens:** `egm-inventive-catalyst` (con mención menor de `egm-zoom-out`)
* **Affected Scope:** líneas 12, 165, 167, 177, 181, 197-203
* **Discrepancy Description**: `order.reserved`, `order.paid` y `reservation.released` (que solo marca la línea `RELEASED`) no tienen suscriptor hasta los Bloques 2 y 4. `order.release_requested` (167, 202) es redundante: toda reserva que deja de ser vigente ya viaja en un `release` por ids dentro de `order.placed`, `cancelled`, `expired` y `rejected`, y el `RELEASE` de una activación tardía ya está encolado detrás del `RESERVE` en el mismo carril por `seq`. Cada evento genera una entrega por suscriptor y el despachador entrega una por pasada (línea 12; `event-outbox.ts:27`). `order.attention_required` está probado en tasks 13.5; el zoom-out lo considera defendible como interfaz con el tablero, el catalizador sugiere cubrirlo con la columna `attention_reason`.
* **Rationale & Recommendation**: Quitar `order.release_requested` y los eventos sin consumidor. Si se quita `attention_required`, ajustar tasks 13.5. `SettleWaiter` sondea la fila y no necesita eventos.

### La medición de p95 de `POST /orders` no es puerta - Severity: Major
* **Reviewer Lens:** `egm-inventive-catalyst`
* **Affected Scope:** tasks 13.6 y la sección del diseño que define la medición
* **Discrepancy Description**: Se mide el p95 pero no se fija umbral. Si supera 2 s se abre una tarea nueva que cambia el despachador, y eso no se puede saber antes de implementar.
* **Rationale & Recommendation**: Fijar ya una cota (por ejemplo, p95 menor o igual a 2 s) como criterio de aceptación, o declarar explícitamente que es solo observación. Confianza media: el revisor no citó líneas exactas del diseño.

### `request_hash`, `ref` directo, `ClockPort` duplicado y otros prescindibles - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 48, 170, 237; tasks 8.1
* **Discrepancy Description**: (a) `request_hash` con lista de campos: las claves salen del mismo evento, bastaría `sha256` de la clave. (b) `ref` directo en `POST /orders` con "manda el del carrito" (237): la puerta mide `ref` desde carritos. (c) "Confirmar pago" en `RESERVING` que anota el pago (170) podría ser 409. (d) `ClockPort` nuevo en `orders`: ya existe `CLOCK` en `services/api/src/inventory/application/ports/inventory.ports.ts:23`; los límites de contexto impiden importarlo, conviene subirlo a `shared/application`.
* **Rationale & Recommendation**: Simplificar o reutilizar.

### Estado `REJECTED` del pedido - Severity: Nit
* **Reviewer Lens:** `egm-inventive-catalyst`
* **Affected Scope:** líneas 136, 168, 175, 184
* **Discrepancy Description**: ROADMAP 116 fija cuatro estados estables; `REJECTED` equivale a `CANCELLED` con `reject_reason`. El zoom-out, en cambio, lo mantiene porque lo exige la puerta 13.1.
* **Rationale & Recommendation**: Desacuerdo entre revisores. Verificar contra la puerta 13.1 antes de decidir; si la puerta solo pide "rechazado" como resultado, basta `CANCELLED` con motivo. Quitarlo ahorra tres filas de conflicto.

### Nivel de detalle de implementación en el diseño - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 48, 232, 236, 242
* **Discrepancy Description**: D9 baja a `DELETE ... WHERE ctid IN (SELECT ... LIMIT 100)` y "reintenta hasta 3 veces"; D10 baja al SQL `INSERT ... ON CONFLICT ... COALESCE`; D2 baja a los textos de `reason`. Es nivel de código.
* **Rationale & Recommendation**: Mover a tareas o dejarlo en el código.

### Puertos con contrato propio que podrían ser funciones - Severity: Nit
* **Reviewer Lens:** `egm-inventive-catalyst`
* **Affected Scope:** líneas 213, 242, 345, 347
* **Discrepancy Description**: `PollingSettleWaiter` y `CustomerDirectoryPort` no los mide la puerta, pero ROADMAP 114 exige "saber en la misma petición" y la regla de contratos por puerto es explícita.
* **Rationale & Recommendation**: Se pueden dejar. No recortar sin cambiar esa regla.

### `RELEASE` sin reserva devuelve `REJECTED` pero crea fila `RELEASED` - Severity: Nit
* **Reviewer Lens:** `egm-inventive-catalyst`
* **Affected Scope:** fila 61 de la tabla D2
* **Discrepancy Description**: El mismo resultado (`REJECTED NOT_APPLICABLE`) corresponde a dos efectos distintos.
* **Rationale & Recommendation**: Considerar `APPLIED` con 0 unidades para que el estado del comando coincida con lo ocurrido.

### `TRUST_PROXY` por defecto `loopback` falla en silencio - Severity: Nit
* **Reviewer Lens:** `egm-inventive-catalyst`
* **Affected Scope:** línea 285 (y 14)
* **Discrepancy Description**: Si la tienda corre en otro host, el servidor ignora `X-Forwarded-For` y todas las clientas comparten un cubo de límite, sin aviso. No hay `trust proxy` en `src/` y `ThrottlerModule.forRoot` solo aparece en `identity.module.ts:43` (verificado).
* **Rationale & Recommendation**: Registrar un aviso al arrancar si el valor es `loopback` y llegan cabeceras reenviadas, o documentarlo en el despliegue.

### Condición de `failed()` que hay que conservar - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** rama nueva de `failed()` que publica `reservation.sale_rejected` (líneas 178, 71)
* **Discrepancy Description**: `failed()` está condicionado a `status = 'PENDING'` (`typeorm-stock-processing.adapter.ts:232`), lo que impide que un reintento pise una fila `APPLIED`.
* **Rationale & Recommendation**: Mantener esa condición en la rama nueva.

## Lo que ambos revisores NO recortarían

* Reutilizar la cola para reservas (D2): lo exige ARCHITECTURE.md §12.
* `CONFIRMING`: hace veraz "pago confirmado".
* El cierre previo (línea 70): es el remedio para cancelar un `RESERVING` atascado.
* El contexto `customers` (ROADMAP 374) y `SettleWaiterPort` (ROADMAP 114).
* El diagnóstico de D7 sobre `EVENT_DISPATCHER=off`, la ausencia de `trust proxy` y que `CANDIDATES` y `CLAIM` no miran `type` quedaron verificados en código.

## Desacuerdos entre revisores

* `REJECTED`: el zoom-out lo mantiene (puerta 13.1), el catalizador lo propone como candidato a quitar.
* `order.attention_required`: el zoom-out lo mantiene como interfaz con el tablero, el catalizador lo sugiere como sobrante.
