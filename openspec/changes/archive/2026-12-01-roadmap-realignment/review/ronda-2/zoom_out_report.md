# Goldfish Review Report

**Target:** `J:\www\Clic Moda SCZ\openspec\changes\roadmap-realignment\roadmap-draft.md` (líneas 1-483)

Nota de proceso: a los dos revisores se les indicó por error una ruta de persona inventada (`agents\zoom-out.md` y `agents\inventive-catalyst.md`, ambas con guion). No existen. Los revisores leyeron las personas reales `zoom_out.md` e `inventive_catalyst.md`, así que no afectó a las revisiones.

## Reviewer Status

| Reviewer | Status | Archivos leídos |
| --- | --- | --- |
| `egm-zoom-out` | completed | Estándar `zoom-out-standard.md`, persona `zoom_out.md`, el objetivo completo y los 8 archivos de GoldfishContext (proposal, design, tasks, config.yaml, ARCHITECTURE.md, auditoria.md, README.md, ROADMAP.md). No dejó nada sin leer. Comprobó el código con búsquedas. |
| `egm-inventive-catalyst` | completed | Persona `inventive_catalyst.md`, el objetivo completo y los 8 archivos de GoldfishContext. No dejó nada sin leer. Código consultado solo por búsqueda (no leído completo): `sql-public-catalog.reader.ts`, `stock-policy.ts`, `env.schema.ts`, `media-lifecycle.ts` y búsquedas en `apps`. |

Ningún revisor dejó de leer un archivo, así que ningún hallazgo queda marcado como de menor confianza por contexto faltante. Ningún revisor leyó los informes de `review/ronda-1`. No estaban en la lista de contexto.

Verificado por quien consolida: `services/api/src/media/infrastructure/lifecycle/media-lifecycle.ts:37` es un `setInterval` diario, y es el único `setInterval` de `services/api/src`. Las líneas citadas del objetivo coinciden con el texto descrito. Donde un hallazgo cita líneas de `design.md` o del `ROADMAP.md` anterior, se indica.

Resumen: 0 Blockers, 11 Major, 4 Nit. Los dos revisores dicen que la severidad es consultiva. Ninguno muestra que el plan sea imposible de cumplir.

## Prioritized Findings (Blockers -> Major -> Nits)

No hay Blockers.

### El alcance no cabe en el tiempo declarado y ningún recorte toca el núcleo del bloque 2 - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 3, 20-24, 35-55 y 323-445
* **Discrepancy Description**: Hoy es 2026-12-01 y la reunión es el 2026-12-06. Antes de la reunión hay 6 changes: `roadmap-realignment`, `orders-reservations`, `whatsapp-channel`, `sales-agent`, `shop-storefront-v2` y `admin-orders-crm`. La demo mínima (líneas 35-44) ya incluye el canal simulado, el agente con datos reales y el tablero, es decir, casi todo el bloque 2 y buena parte del 4. Hay 6 recortes. El recorte 5 solo quita la prueba opcional con Meta (línea 387). Ningún recorte toca el núcleo del bloque 2: validador, límites, tope de gasto, pausa por chat y arnés de evaluación.
* **Rationale & Recommendation**: Añadir recortes explícitos para lo que la demo no necesita, por ejemplo el arnés completo de 20 casos, el tope de gasto, el límite diario de mensajes y la pausa por chat. Pasarlos al piloto. Para el domingo bastarían interruptor global, tope de pasos y validador.

### Se construye el adaptador real de Cloud API de Meta antes de decidir A o B - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 186, 255, 368, 380 y 387
* **Discrepancy Description**: El bloque 2 incluye el adaptador real de Meta (línea 368), pero la conexión A o B sigue abierta (línea 255). La puerta de salida (línea 380) solo prueba el contrato contra el simulador, y la prueba con el número de Meta es opcional (línea 387). El adaptador real queda sin verificar.
* **Rationale & Recommendation**: La demo solo necesita el puerto y el simulador. El adaptador real solo hace falta en el piloto. Recomendación: sacar el adaptador de Meta del bloque 2 y hacerlo la primera tarea del piloto, cuando se decida entre A y B. Esto libera tiempo en el bloque más cargado. El argumento se apoya en la puerta sin verificar y en el orden de decisiones, no en una violación de la regla de la línea 176.

### Reservas: el vencimiento depende de un barrido y las reservas pasan por una cola asíncrona - Severity: Major
* **Reviewer Lens:** `egm-inventive-catalyst`, `egm-zoom-out`
* **Affected Scope:** líneas 88-95, 227, 229, 347 y 355-356
* **Discrepancy Description**: El plan quiere un disponible exacto y una liberación en 60 s o menos. Con el contador `reserved` actual, un par vencido sigue restado hasta que corra el barrido, y el plan no fija el intervalo. `reserved` es un entero por variante y no guarda vencimiento por reserva (`services/api/src/catalog/infrastructure/persistence/sql-public-catalog.reader.ts:20,152`). Reservar y vencer entran como comandos de la cola de stock (línea 94), que es asíncrona con sondeo y respuesta 202 (`services/api/ARCHITECTURE.md` §12; sondeo de 200 ms por defecto en `services/api/src/shared/infrastructure/config/env.schema.ts:29`). La herramienta «apartar par» tendría que esperar el estado final dentro del p95 de 10 s del agente (línea 229). La prueba de 50 reservas simultáneas (línea 227) y esa latencia pueden chocar.
* **Rationale & Recommendation**: Guardar cada reserva como fila con `expires_at` del reloj del servidor y calcular el disponible como existencias menos las reservas vigentes. Así el par queda libre en el instante exacto y el barrido pasa a ser solo limpieza y emisión de eventos. Para «apartar par», usar una transacción síncrona con actualización condicional, que devuelve aceptada o rechazada en la misma petición. Costo: hay que cambiar el lector SQL del catálogo y cubrir dos caminos de escritura de stock en las pruebas de contrato. Si se conserva la cola, anotar el riesgo de latencia.

### El orden de recorte rompe el piloto en modo copiloto - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`, `egm-inventive-catalyst`
* **Affected Scope:** líneas 46-55 (recorte 4, línea 53), 249, 416 y 453-462
* **Discrepancy Description**: El recorte 4 elimina la cola de aprobación del modo copiloto. Pero el piloto corre en copiloto (línea 249) y su puerta mide borradores aprobados sin editar (línea 462). Sin la cola no hay dónde aprobar ni con qué medir. El plan sí reubica la evaluación con chats reales como tarea del piloto (recorte 6), pero no hace lo mismo con la cola. Inventive-catalyst lo marcó como Nit. Se consolida en Major, la más alta de las dos, porque el piloto queda sin instrumento.
* **Rationale & Recommendation**: Declarar que, si se recorta, la cola de aprobación es la primera tarea del piloto y bloquea su inicio. Alternativa: una versión mínima (lista de borradores con aprobar o rechazar) fuera del recorte. Esa versión sin edición no permite medir el 90 % de «aprobados sin editar».

### El código de carrito en el servidor no demuestra que hace falta - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 78-86, 221 y 349
* **Discrepancy Description**: El código añade una tabla, un endpoint público de escritura, vencimiento de 24 h, un solo uso, recálculo y el caso «código vencido o usado» (línea 85). Si la API falla, el botón de la tienda no funciona. El endpoint no tiene sesión y crea filas, y el documento no menciona límite de frecuencia ni purga. La justificación de la línea 221 solo dice que la clienta no escribe modelo, talla y color. El mensaje prellenado de WhatsApp ya lo cumple (`apps/shop/src/lib/whatsapp.ts`; README línea 78). Inventive-catalyst, que no lo trató como hallazgo, también anotó la falta de límite de tasa y de purga.
* **Rationale & Recommendation**: Valorar serializar el carrito en el mensaje como lista de SKU y cantidades, y que la herramienta del agente los resuelva y recalcule precio y stock en el servidor. Eso ya cubre «nada del navegador se da por bueno» (línea 82). Si se conserva el código, justificar qué problema resuelve que el mensaje prellenado no resuelve, y añadir límite de frecuencia y purga de carritos vencidos.

### Dos fuentes de verdad para las puertas y mecanismos de implementación dentro del roadmap - Severity: Major
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 3-4, 104-105, 117, 225-235, 353-385 y 368. Compara con `design.md` D4 (líneas 39-43).
* **Discrepancy Description**: Las puertas de salida aparecen en la tabla «Frentes» (líneas 225-235) y otra vez en cada bloque, y ya divergen. La tienda suma LCP, CLS y «sin JavaScript» solo en el bloque 3 (líneas 403-405). El panel suma adjuntos al 100 % y Playwright solo en el bloque 4 (líneas 427-428). Además, `design.md` D4 (línea 43) dice que el roadmap no contiene «Cómo se implementa». Sin embargo, el roadmap incluye mecanismos como la firma del webhook, la clave única por mensaje, la respuesta fija al derivar y la regla de adjuntos (líneas 104-105, 117, 368).
* **Rationale & Recommendation**: Dejar las puertas solo en los bloques y poner en «Frentes» únicamente el enlace al bloque. Llevar los mecanismos de seguridad a los designs de `whatsapp-channel` y `sales-agent`.

### El congelamiento por adjunto anula el límite de 2 reservas - Severity: Major
* **Reviewer Lens:** `egm-inventive-catalyst`
* **Affected Scope:** líneas 91, 104 y 276
* **Discrepancy Description**: El plan quiere proteger a quien ya pagó (línea 91, el vencimiento se congela hasta 24 h «cuando llega un comprobante») y evitar el acaparamiento (límite de 2 reservas, línea 276). Pero todo adjunto pasa a una persona sin que el modelo lo interprete (línea 104), así que el sistema no distingue un comprobante de otra imagen. Si el adjunto congela, cualquiera que envíe una imagen retiene hasta 2 pares por 24 h.
* **Rationale & Recommendation**: Congelar solo cuando una persona toma el caso o marca «comprobante recibido». Para el adjunto automático, dar una única prórroga corta (por ejemplo 15 a 30 minutos) que avise a la persona. Hay que decidir y probar el tope de prórrogas. La alerta de 5 minutos (línea 125) mitiga que una clienta que pagó venza antes de ser atendida.

### El aviso sonoro del tablero no llega a un celular bloqueado ni a una pestaña en segundo plano - Severity: Major
* **Reviewer Lens:** `egm-inventive-catalyst`
* **Affected Scope:** líneas 125-126, 190 y 231
* **Discrepancy Description**: El plan descarta un proveedor de avisos porque «el tablero basta» (línea 190) y promete un aviso sonoro y visual a los 5 minutos (línea 125). Pero el panel se usa en celular a 360 px. El autoplay exige un gesto previo, y una pestaña en segundo plano o un celular bloqueado no suenan. La promesa depende de que alguien mire el tablero, que es justo el problema. Una búsqueda en `apps/` no encontró service worker, Web Push ni audio.
* **Rationale & Recommendation**: Valorar Web Push con VAPID, que es gratuito, con el panel como PWA. Opcionalmente, un mensaje del agente al número del equipo dentro de la ventana de 24 h. Mantener el sonido en la pestaña abierta como segundo nivel. Costo: iOS solo entrega Push a una PWA instalada, hay que guardar y caducar suscripciones, y es un puerto más (el plan quiere solo dos, línea 190). Esto convive con el Nit sobre el aviso fuera de la demo mínima (ver abajo).

### La opción B no tiene el componente que la hace usable: falta el chat del panel - Severity: Major
* **Reviewer Lens:** `egm-inventive-catalyst`
* **Affected Scope:** líneas 106, 198-204, 384, 412-418 y 480
* **Discrepancy Description**: La tabla dice que con el número nuevo «se pierde: nada» y que los chats se leen en el panel (línea 203). En B no hay app de WhatsApp Business, así que para que una persona escriba hace falta una caja de respuesta en el panel. El bloque 4 (líneas 413-417) no la lista. Tampoco queda claro cómo se detecta «una persona escribió» (líneas 106 y 384) en cada opción: en A llegan los ecos de la app y en B sería el panel. Aun así, la línea 480 presenta B como «la única segura».
* **Rationale & Recommendation**: Declarar el compositor del chat como parte de la demo mínima o como requisito explícito de la opción B. Definir un único evento «mensaje humano saliente» con dos fuentes, para que la pausa del agente dependa de un solo mecanismo. Esto aumenta el alcance del bloque 4. Los ecos de la coexistencia dependen del proveedor y su soporte no está confirmado.

### El validador de respuestas depende de detectar cifras en texto libre - Severity: Major
* **Reviewer Lens:** `egm-inventive-catalyst`
* **Affected Scope:** líneas 102, 229 y 381
* **Discrepancy Description**: El validador (línea 102) debe detectar en texto libre un precio, una disponibilidad o una talla que no vino de una herramienta («ciento veinte», «Bs 120», «la 38»), y el mecanismo se difiere a un design futuro. Es un problema abierto. La puerta de 20 de 20 casos sembrados (línea 381) mide solo lo que el autor imaginó. La medición real de «0 inventados» llega en el bloque 4 y bloquea el modo autónomo, no la demo.
* **Rationale & Recommendation**: Valorar que el modelo no escriba datos duros: que emita marcadores estructurados (por ejemplo `{{precio:variant_id}}`) que el servidor resuelve con el resultado de la herramienta, y que el validador rechace cualquier número, moneda o talla literal fuera de un marcador. Costo: respuestas menos naturales, DeepSeek Flash debe respetar la sintaxis (la puerta de herramientas lo mediría) y los números del texto del negocio necesitan una lista blanca. Fijar el design del validador antes del bloque 2.

### «Un mensaje repetido no produce una segunda respuesta» no cubre la falla entre enviar y marcar - Severity: Major
* **Reviewer Lens:** `egm-inventive-catalyst`
* **Affected Scope:** líneas 117, 368 y 379
* **Discrepancy Description**: La clave única por mensaje resuelve la entrada duplicada, pero no la falla entre «enviar la respuesta» y «marcar el mensaje como procesado». Si el proceso cae ahí, el reintento reenvía una segunda respuesta. La API de Meta no ofrece clave de idempotencia al enviar, así que la puerta (línea 379) puede pasar con el simulador y fallar con Meta real. El plan tampoco ata el «procesar después» al outbox transaccional con reintentos y `needs_review` que ya existe en `shared/infrastructure/events` (`services/api/ARCHITECTURE.md` §17).
* **Rationale & Recommendation**: Guardar el mensaje saliente como fila `PENDING` con clave derivada del entrante antes de llamar al canal, marcar `SENT` con el id devuelto, y ante un fallo ambiguo pasar a `needs_review` y a una persona en lugar de reenviar a ciegas. Añadir a la puerta un caso de falla inyectada entre el envío y la marca. Costo: en raras ocasiones no se envía una respuesta, y generalizar el despachador actual exige diseño.

### El cliente como entidad en el bloque 1 anticipa un recorte - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** línea 346 (con el recorte 2, línea 51)
* **Discrepancy Description**: «Cliente identificado por teléfono» como entidad adelanta la pantalla de clientes, que es el recorte 2. Para el límite de 2 reservas por teléfono y para el pedido basta guardar el teléfono en el pedido y en la conversación.
* **Rationale & Recommendation**: Dejar la tabla de clientes para cuando exista la pantalla con historial.

### El aviso sonoro y visual es un extra, no parte de la demo mínima - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 125 y 426
* **Discrepancy Description**: Marcar la tarjeta ya cumple la función básica. El aviso sonoro está en la puerta del bloque 4 (línea 426).
* **Rationale & Recommendation**: Dejar el aviso, pero fuera de la puerta del bloque 4. Esto tira en sentido contrario al hallazgo Major sobre el aviso sonoro: ese pide un aviso que llegue de verdad. Decidir una de las dos direcciones.

### Datos de proveedor que caducan dentro del roadmap - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 203, 206 y 268
* **Discrepancy Description**: El documento mezcla precios y políticas de terceros (US$59 al mes, 1.000 mensajes gratis, política de Meta desde 2026-10-01) con el plan de producto.
* **Rationale & Recommendation**: Moverlos a la hoja de costos del bloque 5 (línea 439), donde se pueden actualizar sin tocar el roadmap.

### Falta la regla sobre qué changes viejos se mantienen o se reemplazan - Severity: Nit
* **Reviewer Lens:** `egm-zoom-out`
* **Affected Scope:** líneas 138-143 y 284-292. Compara con el `ROADMAP.md` anterior (líneas 88-96).
* **Discrepancy Description**: La tabla «Qué pasó con el plan anterior» cubre las rebanadas, pero no dice qué pasa con los changes `reservations-whatsapp-checkout` y `shop-catalog`. Tampoco dice que el compromiso «Compartir el carrito por un enlace» del plan anterior se resuelve ahora con el código de carrito.
* **Rationale & Recommendation**: Añadir esa regla en una línea. La mención al `ROADMAP.md` anterior corresponde a ese archivo, no al objetivo.

## Lo que está bien (no son hallazgos)

* Los puertos con adaptador local siguen el precedente de imágenes (disco y S3), líneas 176-190.
* La demo mínima y el orden de recorte son explícitos.
* El servidor como único árbitro de las reservas (línea 177) coincide con `openspec/config.yaml`.
* Las alternativas descartadas tienen razones claras (líneas 214-220) y las puertas están en cifras.
* Los hechos sobre lo existente se verificaron con búsqueda en código: la columna `reserved`, el catálogo que la resta y que ningún comando la mueve (`sql-public-catalog.reader.ts:20,152`, `StockPolicy`), la cola de stock con sondeo (`stock-command-processor.ts`) y `ref` en cookie en la tienda (`apps/shop/src/lib/ref.ts`, `middleware.ts`).
* Una observación menor del zoom-out: «El módulo de imágenes ya tiene un barrido de ese tipo» (línea 94) es engañoso. Es un `setInterval` diario (`media-lifecycle.ts:37`) que no sirve para vencer reservas en 60 s. Lo reutilizable es el patrón de sondeo de `stock-command-processor.ts`, que `ARCHITECTURE.md` §12 ya recomienda para reservas. Se incorporó al hallazgo sobre reservas.
