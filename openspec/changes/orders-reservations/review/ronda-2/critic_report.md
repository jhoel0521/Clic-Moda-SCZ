# Goldfish Review Report

**Target:** `J:\www\Clic Moda SCZ\openspec\changes\orders-reservations\design.md` (`líneas 1-673`, archivo completo, ronda 2)

## Reviewer Status

El revisor `egm-style` devolvió una revisión de contenido (máquinas de estado, carreras, fronteras de transacción) y no una revisión de redacción. Se incluye tal cual. No se pidió ni se hizo un pase aparte de estilo.

| Reviewer | Status | Archivos leídos |
| --- | --- | --- |
| `egm-design` | completed | design.md (completo), proposal.md, los 6 specs del contexto, ROADMAP.md, config.yaml, ARCHITECTURE.md, feature-spec-standard.md. Código: `typeorm-stock-processing.adapter.ts`, `delivery-policy.ts`, `command-values.ts`, `stock-command-processor.ts`, migración `1794400000003-CreateStockCommands.ts`. No dejó ningún archivo sin leer. |
| `egm-structural` | completed | design.md (completo), proposal.md, los 6 specs del contexto, ROADMAP.md, config.yaml, ARCHITECTURE.md, feature-spec-standard.md. Consultó por búsqueda `tasks.md`, `typeorm-stock-processing.adapter.ts`, `delivery-policy.ts`, `env.schema.ts`. No leyó los specs `product-catalog`, `warehouse-stock` y `movement-types`, ni los informes de `review/`, porque no venían en el contexto. |
| `egm-style` | completed | design.md (completo), proposal.md, los 6 specs del contexto, config.yaml. **ROADMAP.md solo en parte** (l. 104-119 y 362-398, más búsquedas) y **ARCHITECTURE.md solo en parte** (l. 100-212, más búsqueda de encabezados). Código: `typeorm-stock-processing.adapter.ts` (parcial), `stock-command-processor.ts`, `command-values.ts`, `delivery-policy.ts`, `event-dispatcher.ts`, `typeorm-event-deliveries.ts`, `env.schema.ts`, la misma migración. Su consulta al asesor agotó el tiempo y no la usó. |

Confianza: ningún hallazgo depende en exclusiva de una parte no leída de ROADMAP o ARCHITECTURE. Los que solo aportó `egm-style` y tocan esos dos archivos llevan la marca "confianza menor". Son N5 y las afirmaciones de límites de la puerta de salida.

Los hallazgos de abajo están deduplicados. Cuando varios revisores coinciden, la línea "Reviewer Lens" los nombra a todos. Las líneas son de `design.md`, salvo que se diga otra cosa. Los hallazgos "Minor" de los revisores se pasaron a Nit, porque el formato solo tiene tres niveles.

**Resumen de severidades:** 1 Blocker, 6 Major, 12 Nit.

**Lo que aguanta.** Los tres revisores coinciden en que el mecanismo central de D6 es sólido. El aviso solo dispara la conciliación, el pedido lee todas las reservas del titular y aplica la tabla. Probaron avisos repetidos, tardíos, de un intento anterior y lecturas viejas aplicadas tarde. No lograron construir ninguno de estos casos:
- una doble venta;
- un disponible negativo;
- un par retenido para siempre por el mecanismo mismo;
- un pago recibido sin rastro, con la salvedad del Major 6.

Lo que lo impide: el índice único parcial (l. 99), las condiciones de cada `UPDATE` (l. 73-76), el orden del carril, `SOLD` como estado final y el hecho de que el estado de reserva y de línea solo avanzan (l. 231).

**Recorrido de las máquinas.** Los tres coinciden en lo siguiente:
- La tabla de efectos de D2 (l. 79-93) cubre todos los pares (comando, estado), sin contradicciones.
- Todas las flechas de D5 (l. 150-173) tienen fila en la tabla (l. 177-195), y las filas sin flecha son "sin cambio" (l. 175).
- En D6 las flechas (a)-(m) tienen fila. Los defectos son menores (Nit 3 y 4).
- Ningún estado queda sin salida. `CONFIRMING` es el más frágil, porque solo sale por la conciliación y el reloj (Nit 5 y 9).

## Prioritized Findings (Blockers -> Major -> Nits)

### Las pruebas e2e de la puerta de salida no pueden arrancar la API - Severity: Blocker
* **Reviewer Lens:** `egm-design`, `egm-structural`, `egm-style`
* **Affected Scope:** `L142`, `L475`, `L481`, `L489`. También `specs/stock-reservations/spec.md` L131 y L139, y `tasks.md` L53, L93, L338, L598, L993 y L1075.
* **Discrepancy Description**: L489 exige que `ORDER_RESERVING_TIMEOUT_SECONDS` sea estrictamente menor que `RESERVATION_TTL_SECONDS`. De lo contrario la API no arranca. El plazo tiene mínimo 5 (L481) y valor por defecto 120. Por eso el TTL efectivo mínimo es 6. L142 y los dos escenarios del spec que miden "el par vuelve en 60 s o menos" arrancan con `RESERVATION_TTL_SECONDS=1` y no tocan el plazo, que queda en 120. Con esos valores `startApp({env})` falla. `egm-structural` verificó que `envSchema.parse` y el `superRefine` están en `tasks.md` (L53, L93). Es la prueba de la puerta del bloque 1 del ROADMAP. L475 además declara válido el rango 1-86400, pero los valores de 1 a 5 nunca arrancan. No hace falta ninguna falla: es una contradicción del texto.
* **Rationale & Recommendation**: Elegir una de estas salidas:
  - subir el mínimo del TTL a 6 o más y usar TTL=6 con `ORDER_RESERVING_TIMEOUT_SECONDS=5` en esas pruebas;
  - bajar el mínimo del plazo;
  - relajar la regla cruzada.
  Corregir el rango de L475, el escenario "Out-of-range" del spec y las pruebas citadas de `tasks.md`.

### Un `NOT_DUE` o un fallo tardío contamina el vencimiento nuevo y contradice el spec - Severity: Major
* **Reviewer Lens:** `egm-design`, `egm-structural`, `egm-style`
* **Affected Scope:** `L72`, `L114`, `L131`, `L133-134`, `L138`; `specs/stock-command-queue/spec.md` L117-119.
* **Discrepancy Description**: Necesita una sola falla, la carrera que L72 ya describe. Interleaving:
  1. El barrido encola `EXPIRE:R:e1` de generación 0 (L133).
  2. "Confirmar pago" congela R. L114 pone `expire_attempts=0` y `expire_retry_at=NULL`.
  3. La cola procesa el `EXPIRE` viejo y da `NOT_DUE`.
  4. Por L131 el manejador escribe `expire_attempts=n+1=1` sobre la fila, que ya está `FROZEN` con otro vencimiento. No compara la época de la clave con el vencimiento actual de la fila. `failed()` (L138) tiene el mismo hueco.
  5. Al llegar `frozen_until`, `findDue` devuelve la generación 1 y la clave queda `EXPIRE:R:f:1`. El escenario "Expiry after freezing" del spec exige generación 0.

  Si el `EXPIRE` viejo era de generación 3 o más, queda `expire_retry_at` a +600 s. Eso retrasa el vencimiento de un congelamiento corto (el mínimo es 60 s, L476) hasta unos 9-10 minutos. En `CONFIRMING` retrasa la salida a `EXPIRED`.
* **Rationale & Recommendation**: `NOT_DUE` y `failed()` solo deben anotar intento y reintento cuando el vencimiento de la clave del comando coincide con el actual de la fila. Añadir un escenario de contrato.

### Si `failed()` lanza, la cola de todas las variantes se detiene - Severity: Major
* **Reviewer Lens:** `egm-design`, `egm-style`
* **Affected Scope:** `L101`, `L227-241`. Código: `typeorm-stock-processing.adapter.ts` L54-57, L67-70 y L229-234; `stock-command-processor.ts` L47-54.
* **Discrepancy Description**: L101 amplía `failed()` a una transacción que inserta la fila de reserva, marca `sale_failed` y publica en el outbox. Antes eran dos `UPDATE` simples. El diseño no dice qué pasa si eso lanza. Según el código existente:
  - `processNext` recorre candidatos sin `catch`.
  - `tryProcess` devuelve `failed()` desde su `catch`, así que una excepción sube.
  - El procesador solo la registra y espera 1 s.
  - En la rama agotada no se reprograma `available_at`.

  El mismo comando, ya con `attempts>=5`, vuelve a ser el primer candidato en cada ciclo. Mientras la causa persista, ninguna otra variante avanza: ni `EXPIRE` ni `RELEASE`. Un pedido `CONFIRMING` quedaría sin salida. Si el fallo es determinista (un CHECK de `stock_reservations`, una carga mal formada), el bloqueo es permanente. Necesita una falla.
* **Rationale & Recommendation**: Especificar en D2 qué ocurre cuando `failed()` lanza. Opciones: capturar el error por candidato y seguir con el siguiente, o escribir un `REJECTED` mínimo en transacción aparte y publicar el aviso después. Aclarar si la conversión de la fila ocurre antes de `countAttempt`, como en `toCommand` (`:88`). Si es así, un error de conversión nunca se cuenta ni agota. Añadir un escenario de contrato.

### Los avisos del pedido hacia inventario no tienen reparación, y la entrega perdida deja pares retenidos - Severity: Major
* **Reviewer Lens:** `egm-design`, `egm-style`
* **Affected Scope:** `L37`, `L100`, `L263`, `L297`, `L321`, `L343`, `L609`, `L613`. Código: `delivery-policy.ts` L4-5 y L16; `command-values.ts` L27-30; `event-dispatcher.ts` L48-54.
* **Discrepancy Description**: La conciliación periódica solo repara avisos de inventario hacia pedido. Los de pedido hacia inventario no se reparan. Esos son `order.placed`, `order.payment_confirmed`, `order.cancelled`, `order.rejected` y `order.expired`. Una entrega pasa a "necesita revisión" tras 5 intentos, unos 7,5 s en total. Una interrupción de la base de datos de unos 8 s basta, y necesita una falla. Para `CANCELLED`, `EXPIRED` y `REJECTED`, las filas de L245-247 solo tratan ventas y nunca vuelven a emitir `release`. Dos interleavings:
  - **Cancelar.**
    1. El pedido está `RESERVED` con R `ACTIVE`.
    2. Atención cancela y `modify` guarda `CANCELLED` con `order.cancelled` y `release=[R]` (L305, L323).
    3. La entrega falla 5 veces y no existe ningún `RELEASE`.
    4. R queda `ACTIVE` hasta su TTL de 30 min. El par está retenido sin pedido.
    5. `overdueReservations` (L144) no lo ve durante 60 s o más.
  - **Pago.**
    1. Se pierde `order.payment_confirmed`.
    2. El pedido queda `CONFIRMING` con sus reservas `FROZEN`.
    3. Confirmar de nuevo solo devuelve el pedido (L297), sin reemitir el evento.
    4. Nadie puede empujar la venta. A los 900 s el pedido pasa a `EXPIRED` con `SALE_NOT_APPLIED`.

  Variante de `egm-design`: un `order.placed` en "necesita revisión", reintentado a mano por el Gerente después de que el pedido venció por `RESERVING_TIMEOUT`. Si el `RELEASE` de `order.expired` aún no se procesó, el `RESERVE` tardío aparta un par que el pedido ya dejó.

  Además, `RELEASE:<reserva>` y `SELL:<reserva>` tienen clave fija, a diferencia de `EXPIRE`, que tiene generaciones (L101). Un `RELEASE` agotado deja el par retenido hasta el vencimiento. L37 promete "ninguna entrega repetida, fuera de orden o tardía deja un par retenido", pero no cubre la entrega perdida. L609 solo trata la dirección inventario a pedido.
* **Rationale & Recommendation**: Elegir una de estas salidas:
  - que la pasada periódica, sobre los pedidos terminales dentro de la ventana, emita `release` por cada reserva leída `ACTIVE` o `FROZEN` (las claves `RELEASE:<reserva>` evitan duplicados);
  - o dar a `RELEASE` una clave con generación.

  Que confirmar sobre `CONFIRMING` con reservas `FROZEN` y sin `SELL` reemita `order.payment_confirmed`. Si se acepta el límite, decir en L37 y L609 que el tope es el TTL (30 min `ACTIVE`, 15 min `FROZEN`).

### Un `SELL` agotado no se puede reintentar y libera el par de un pago ya recibido - Severity: Major
* **Reviewer Lens:** `egm-design`, `egm-style`
* **Affected Scope:** `L72`, `L101`, `L257`, `L263`, `L319`. Código: `command-values.ts` L28-29.
* **Discrepancy Description**: Con una falla transitoria de unos 8 s en la base:
  1. El pedido está `CONFIRMING` con R `FROZEN` y existe `SELL:R` `PENDING`.
  2. La cola agota los 5 intentos. `failed()` deja el comando `REJECTED` con `PROCESSING_FAILED` y marca `sale_failed=true` (L101). La clave `SELL:<reserva>` impide encolar otro `SELL`.
  3. La conciliación lleva el pedido a `EXPIRED` con `SALE_NOT_APPLIED`. Su `release` incluye R, que sigue `FROZEN` (L263).
  4. Se libera el par. La clienta ya pagó, y a R le quedaban hasta 14 minutos de congelamiento.

  No hay doble venta y queda rastro (caso abierto). Pero un fallo transitorio de unos 8 s destruye una venta confirmada, y el diseño no deja escrita esa decisión.
* **Rationale & Recommendation**: Decidir de forma explícita. O se reintenta el `SELL` mientras R siga `FROZEN`, con una clave con generación, o se escribe por qué no se hace. Si se mantiene, el texto debe decir que un `SELL` agotado cierra el pedido como `SALE_NOT_APPLIED` aunque el congelamiento no haya terminado.

### "Confirmar pago" y "Cancelar" no dicen qué hacen si falla la lectura del paso 1 - Severity: Major
* **Reviewer Lens:** `egm-design`
* **Affected Scope:** `L217`, `L310`, `L317`.
* **Discrepancy Description**: L217 define el respaldo `reconcileWithoutRead` solo para `ReconcileOrderUseCase`. Las rutas "Confirmar pago" y "Cancelar" leen con `listByHolder` (L310, L317) y no dicen qué pasa si la lectura lanza. Tal como está escrito, "Confirmar pago" responde 5xx sin anotar el pago, y "Cancelar" sin cancelar. No hay corrupción. Pero un pago recibido por teléfono puede no dejar huella en el sistema si la persona no reintenta. Es el único camino que `egm-design` encontró donde un pago recibido no deja rastro. Necesita una falla (error de lectura) más que nadie reintente.
* **Rationale & Recommendation**: Especificar el comportamiento. Por ejemplo, anotar el pago con `claimPayment` sin conciliar y devolver 5xx con el pago ya anotado. O que la lectura fallida no impida el paso 2.

### Contradicción sobre la hora del congelamiento y orden de evaluación sin fijar - Severity: Major
* **Reviewer Lens:** `egm-design`, `egm-structural`, `egm-style`
* **Affected Scope:** `L72`, `L118`, `L309`, `L313`.
* **Discrepancy Description**: L72 dice que el `ahora` de congelar "se toma al empezar la petición". L309 dice que "cada paso toma la hora del reloj en el momento en que corre". `freezeAll` recibe `now` (L118). El argumento de la carrera de L72 depende de cuál sea cierta. Con la hora del inicio se puede congelar una reserva que ya venció en tiempo real durante la petición. El escenario "Expiry after freezing" del spec ("una hora un segundo anterior") apoya la primera lectura, y cambia el resultado de las pruebas con reloj inyectado. Además L313 enumera "si no se pudo congelar" y solo después "si el estado cambió entretanto", sin fijar el orden. Si el congelamiento falla porque otra confirmación ya terminó, la fila aplicable es la de `CONFIRMING` o `PAID`, no la de pago tardío (L303).
* **Rationale & Recommendation**: Fijar una sola regla de reloj y escribir el orden de evaluación de las condiciones de L313.

### Paso 4 de "Confirmar pago" con congelamiento fallido sin guarda de "mismas reservas" - Severity: Nit
* **Reviewer Lens:** `egm-design`, `egm-structural`
* **Affected Scope:** `L303`, `L304`, `L313`; spec `order-lifecycle` L394-399.
* **Discrepancy Description**: La rama lograda tiene guarda (L304: las vigentes son iguales a las congeladas). La rama fallida (L303) no la tiene. Interleaving:
  1. Dos confirmaciones C1 y C2 anotan el pago con R1 vigente y pasan el paso 2.
  2. R1 vence sin barrer. El paso 3 de C1 da `false`.
  3. El paso 4 de C1 inicia el intento 2. R2 pasa a `ACTIVE` y el pedido vuelve a `RESERVED`.
  4. C2, retrasada, también falla al congelar R1. Encuentra el pedido `RESERVED` y aplica la fila (f): intento 3, libera R2 y reserva R3.

  Efecto: intentos de más, eventos duplicados (`order.placed`, `order.reserved`, `attention_required`) y TTL reiniciado. No hay venta doble ni pérdida, porque `RELEASE` y `RESERVE` de un mismo evento quedan contiguos en el carril (L71). Necesita dos confirmaciones simultáneas, una reserva vencida sin barrer y un retraso de más de 1 s.
* **Rationale & Recommendation**: En la rama fallida, devolver el pedido sin cambio si los ids que no se pudieron congelar ya no son los vigentes.

### El pedido `CONFIRMING` solo sale por la conciliación y el reloj; L113 sobreafirma - Severity: Nit
* **Reviewer Lens:** `egm-design`, `egm-style`
* **Affected Scope:** `L113`, `L117`, `L257`, `L395`, `L610`.
* **Discrepancy Description**: L113 dice que el congelamiento "es el límite del estado `CONFIRMING`". La tabla (L257) decide solo por el estado de las reservas, nunca por `frozenUntil` ni `expiresAt`, aunque el snapshot los trae (L117). Con `RESERVATION_SWEEPER=off`, un `EXPIRE` que falla de forma persistente (reintento cada 10 min) o la cola detenida, el pedido sigue `CONFIRMING` más de 15 min y sigue contando para el tope de pares (L395). `CONFIRMING` no tiene acción humana: cancelar da 409 y confirmar solo devuelve el pedido. L610 lo admite para el interruptor, pero no para la cola detenida.
* **Rationale & Recommendation**: Matizar la afirmación de L113, o añadir una regla de `CONFIRMING` con `frozenUntil <= readAt`. Nombrar la cola detenida en L610.

### Imprecisiones en la tabla y los diagramas de D6 - Severity: Nit
* **Reviewer Lens:** `egm-structural`, `egm-style`, `egm-design`
* **Affected Scope:** `L245`, `L246`, `L254`, `L259`, `L265-290`, `L287`; spec `order-lifecycle` escenario "Reserving, all lines sold".
* **Discrepancy Description**:
  - L246 dice "un pedido solo vence desde `CONFIRMING`", pero la propia tabla lo hace vencer también desde `RESERVING` (flecha (c)) y `RESERVED` (flecha (g)).
  - Las flechas (h) y (l) no pueden ocurrir por las rutas (L246, L254), pero el diagrama y su leyenda (L290) las dibujan sin marcarlas.
  - La fila `REJECTED` con "vendida ahora" (L245) no se alcanza por las rutas y L259 no la lista. El spec la prueba como ruta normal.
  - La regla 1 de `RESERVING` (flecha (d)) sí ocurre por las rutas, y el spec dice que no. Ejemplo: un pedido de una sola línea en intento 2, con la reserva del intento anterior vendida después de empezar el intento (L319), pasa por (a) a todas las líneas `SOLD` y de `RESERVING` a `PAID`.
  - El diagrama no dibuja `CANCELLED`, solo (m) en texto (L287).
* **Rationale & Recommendation**: Corregir las frases de L246 y L259, marcar (h) y (l) como no alcanzables por las rutas, y corregir la justificación del escenario "Reserving, all lines sold". Dibujar `CANCELLED` en el diagrama.

### D5 no tiene las filas de lo que `failed()` y el vencimiento escriben sin cambiar de estado - Severity: Nit
* **Reviewer Lens:** `egm-style`, `egm-design`
* **Affected Scope:** `L101`, `L131`, `L175`, `L177-195`, `L150-173`.
* **Discrepancy Description**: La tabla y el diagrama de D5 omiten tres cosas que modifican la fila sin cambiar su estado:
  - el `SELL` agotado que marca `sale_failed` sobre `ACTIVE` o `FROZEN`;
  - el `EXPIRE` agotado;
  - la anotación de `NOT_DUE`.

  Además, `failed()` marca `sale_failed=true` en cualquier fila existente, también `RELEASED`, `EXPIRED` o `REJECTED` (L101), y L175 dice que las filas finales no cambian. Es inofensivo, porque la regla de la línea ya ve el estado terminal.
* **Rationale & Recommendation**: Añadir las filas, o restringir la marca a `ACTIVE` y `FROZEN`. Acotar el texto de L175.

### "Su `SELL` se encoló antes" no se sostiene - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `L19`, `L100`, `L319`. Código: `typeorm-event-deliveries.ts` L37.
* **Discrepancy Description**: El despachador ordena por `available_at, e.seq`, y L100 y L19 reconocen que una entrega que falla pasa detrás de las posteriores. Si `order.payment_confirmed` falla una vez, `order.expired` puede entregarse antes y su `RELEASE` queda antes del `SELL`. El resultado sigue siendo coherente: el `SELL` da `NOT_APPLICABLE` y queda `sale_rejected` con caso abierto. Pero la frase afirma un orden que el propio diseño no garantiza.
* **Rationale & Recommendation**: Cambiar a "normalmente".

### `smallint` contra "sin límite de generaciones" - Severity: Nit
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `L72`, `L136`, `L461`, `L613`.
* **Discrepancy Description**: `expire_attempts smallint` llega a 32767. A una generación cada 10 minutos desde la 4, son unos 227 días. L72 dice que 4 dígitos alcanzan para unos 69 días y que la clave admite hasta 6. "Sin límite" (L136, L613) no cuadra con la columna.
* **Rationale & Recommendation**: Usar `int`, o declarar el límite.

### Reconfirmar tras una caída puede entrar en `CONFIRMING` con un congelamiento casi agotado - Severity: Nit (confianza menor: depende en parte de ROADMAP y ARCHITECTURE, que `egm-style` no leyó completos)
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** `L111`, `L315`.
* **Discrepancy Description**: Tras una caída en el paso 3 o 4, repetir la confirmación toma el camino "congelar idempotente" y no mueve el plazo. Si ya pasaron casi 900 s, el pedido entra en `CONFIRMING` con segundos de plazo. La cola puede procesar `EXPIRE` antes que `SELL`, y el pedido termina `EXPIRED` con `SALE_NOT_APPLIED` justo después de confirmar.
* **Rationale & Recommendation**: Decidir si se exige un margen mínimo de congelamiento para entrar en `CONFIRMING`.

### Silencio tras una caída en "Confirmar pago", y motivos de atención superpuestos - Severity: Nit
* **Reviewer Lens:** `egm-design`, `egm-style`
* **Affected Scope:** `L298`, `L305`, `L315`, `L348`, `L350`.
* **Discrepancy Description**:
  - Si el proceso cae después de anotar el pago, el pedido queda `RESERVED` con el pago anotado y sin `order.attention_required` hasta que vence (hasta 15 min de congelamiento, más lo que tarden el barrido y la cola, y hasta 30 min si no llegó a congelar). El tablero del bloque 4 no lo ve en ese lapso. Hay rastro en la fila, pero nadie lo ve.
  - L298 (confirmar sobre `CANCELLED` en el paso 4) guarda `PAYMENT_ON_CLOSED_ORDER`. L305 había guardado `CANCELLED_WITH_PAYMENT` si el pago ya estaba anotado desde el paso 2. Hay dos `order.attention_required` y el segundo reemplaza al primero. L348 y L350 lo toleran, pero no dicen cuál manda.
* **Rationale & Recommendation**: Escribir que el silencio es una decisión aceptada, o publicar un aviso al anotar el pago. Decir qué motivo manda.

### Escala y cifras que no cuadran - Severity: Nit
* **Reviewer Lens:** `egm-design`, `egm-structural`
* **Affected Scope:** `L133`, `L343`, `L467`, `L501`, `L516`, `L622`.
* **Discrepancy Description**:
  - L622 dice "10 pasadas de 15 s", pero L343 dice que una pasada de 100 corre la siguiente sin esperar, así que la vuelta sería mucho más corta.
  - L133 excluye reservas con cualquier `EXPIRE` pendiente, y L501 las que tienen el último `EXPIRE` pendiente. En la carrera de L72, un `EXPIRE` pendiente de la época vieja bloquea encolar el de la nueva hasta que se procese.
  - El barrido de pedidos cerrados cubre 900 s. Con periodo 30 s, una vuelta de más de unas 30 pasadas (unos 3000 pedidos abiertos) ya no cabe en la ventana.
  - El índice parcial `(id) WHERE status <> 'PAID'` recorre también todos los `EXPIRED`, `CANCELLED` y `REJECTED` históricos, y se filtra después por `status_since`. El costo por pasada crece con la historia.

  Con el volumen declarado no importa, pero es un límite no declarado.
* **Rationale & Recommendation**: Declarar estos límites en "Riesgos". Reconciliar L133 con L501.

### Calibración de afirmaciones y un límite de L111 - Severity: Nit
* **Reviewer Lens:** `egm-style`, `egm-structural`
* **Affected Scope:** `L111`, `L140`, `L142`, `L321`.
* **Discrepancy Description**:
  - L321, "tiempo de sobra": dar el dato (ventana de 900 s frente a los segundos que tarda el carril).
  - L140, "solo ocurre si el reloj del procesador va atrás": no es exacto, porque el escenario de L72 también deja un `NOT_DUE` con la reserva todavía no vencida.
  - L142, "el par vuelve en menos de 60 s también con cientos de vencidas": depende de que el carril no tenga trabajo adelante. Calibrar al escenario medido.
  - L111: congelar fija `frozen_until = ahora + 900` aunque a la reserva le queden más de 15 minutos de TTL. El congelamiento puede acortar la reserva, y conviene decirlo.
* **Rationale & Recommendation**: Reescribir las frases con el dato o el alcance exacto.

### Estructura: lista numerada huérfana en L130-133 - Severity: Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `L130-133`.
* **Discrepancy Description**: La etiqueta "`SweepDueReservationsUseCase`:" queda seguida del párrafo "Estado del vencimiento en la fila", no de la lista numerada. La lista de L133 queda huérfana. El resto de los H2 y H3 y los bloques de código están bien formados.
* **Rationale & Recommendation**: Mover la etiqueta junto a la lista, o repetirla antes de ella.

## Fronteras de transacción (consolidado)

- **`PlaceOrder`** (L394, L421). Registrar a la clienta y crear el pedido van en transacciones distintas. Si el proceso muere entre ambas, queda una clienta sin pedido. Es idempotente y aceptado.
- **"Confirmar pago"** (L309-315). Son tres transacciones: anotar el pago, `freezeAll` en inventario y el paso 4.
  - Si muere entre el 2 y el 3, queda `RESERVED` con el pago anotado y las reservas sin congelar. Se recupera repitiendo la confirmación o por vencimiento con `EXPIRED_WITH_PAYMENT`.
  - Si muere entre el 3 y el 4, quedan las reservas `FROZEN` y el pedido `RESERVED`. Repetir la confirmación lo recupera, porque congelar es idempotente. Si nadie repite, hay que esperar `frozen_until`. Ver Nits de silencio y de margen.
- **Orders contra inventory.** Todo va por outbox transaccional con entrega al menos una vez. Recupera, salvo las entregas agotadas (Major 3).
- **Motor de cola.** `countAttempt` confirma en otra conexión y antes de la transacción principal. Si muere entre el conteo y `failed()`, el comando sigue `PENDING` con los intentos contados, y la siguiente pasada vuelve a llamar a `failed()`. Se recupera. Si `failed()` lanza, ver Major 2.
- **Despachador.** Marca la entrega `executed` después del efecto. Si muere entre ambos, la entrega se repite. Es inofensivo, porque todo suscriptor es idempotente por clave o por lectura y conciliación.
- **Barrido.** Encolar y `deferExpiry` van en transacciones separadas. Si muere entre ambas, la pasada siguiente reintenta y la clave evita el duplicado.
- **Cierre de una reserva.** Cambio de reserva, stock y evento van en una sola transacción (L101, L103). No hay estado intermedio.
- **Interbloqueo del pool.** Ningún revisor encontró ciclo. `freezeAll` bloquea solo filas de reserva en orden de id, y el manejador bloquea primero `stock_levels` y después la reserva.

## Hecho verificado en el código

El `CHECK` de `reject_reason` no hace falta tocarlo. `stock_commands.reject_reason` es `varchar(40)` sin `CHECK` (`1794400000003-CreateStockCommands.ts:15`), así que los motivos nuevos caben. Los tres revisores confirmaron las afirmaciones del Context sobre `CANDIDATES`, `CLAIM`, `toCommand`, `changeStock`, `failed()` y `countAttempt` en otra conexión.
