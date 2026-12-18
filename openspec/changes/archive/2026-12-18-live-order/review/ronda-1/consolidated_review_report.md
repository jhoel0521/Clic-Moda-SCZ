# Revisión EGM consolidada: `live-order`, ronda 1

**Plan revisado:** `openspec/changes/live-order/` (`proposal.md`, `design.md`, `tasks.md` y 13 deltas en `specs/*/spec.md`).
**Fecha:** 2026-12-16. Una sola ronda, 9 revisores en Sonnet lanzados a la vez y consolidados por Opus.
**Regla de esta consolidación:** cada bloqueante y cada mayor se comprobó en el código o en el texto del plan antes de aceptarlo. Lo que solo se puede saber corriendo algo dice «no comprobado».

## Estado de los revisores

| # | Revisor | Foco | Estado |
|---|---|---|---|
| 1 | `egm-codebase-details` | Plan contra el código (Nest, Astro, `modify`, nombres) | completado |
| 2 | `egm-codebase-details` | Coherencia entre specs, design, tasks y proposal | completado |
| 3 | `egm-design` | Arquitectura, seguridad, privacidad y concurrencia | completado |
| 4 | `egm-implementation-readiness` | Orden, tamaño, carriles y decisiones abiertas | completado (leyó 5 de los 13 specs) |
| 5 | `egm-comprehension` | Paráfrasis y puntos oscuros | completado |
| 6 | `egm-structural` | Estructura de los documentos | completado |
| 7 | `egm-style` | Redacción | completado |
| 8 | `egm-zoom-out` | Alcance frente al roadmap | completado (leyó el spec `live-updates`; de los otros 12 solo contó escenarios) |
| 9 | `egm-inventive-catalyst` | Contradicciones y alternativas | completado (leyó 3 specs; los otros 10 los buscó con grep) |

Ningún revisor falló. Los 9 terminaron.

**Conteo final (después de quitar duplicados y descartar falsos):**

| Severidad | Cantidad |
|---|---|
| Bloqueante | 1 |
| Mayor | 17 |
| Menor | 18 |
| Descartados | 8 |

## Respuestas a las preguntas de la etapa 3

1. **¿Puede perderse un aviso entre abrir la conexión y empezar a escuchar?** No, siempre que se cumplan dos condiciones. La primera: `ready` sale solo cuando `LISTEN` ya respondió (`live-updates/spec.md:44`), y la página relee el pedido al recibirlo (`design.md:106`). Así, lo que cambió antes de `ready` lo trae esa lectura, y lo que cambió después llega como `changed`. La segunda: `ready` tiene que ser el primer elemento del flujo y no puede perderse si Nest se suscribe tarde. Hoy el plan no la escribe (LO-02).
2. **¿`pg_notify` dentro de `modify` puede bloquear o frenar los pedidos?** A esta escala no los frena. El candado de la cola de avisos se toma al confirmar y dura milisegundos. El riesgo real es otro: una conexión de escucha medio abierta no se detecta. Entonces los avisos dejan de llegar y nadie se entera, porque los `ping` salen de la API y no de la base (LO-04). Que la cola se llene y haga fallar el `COMMIT` de un `modify` es posible en teoría (la cola mide 8 GB), pero con el volumen de esta tienda no es realista. No comprobado.
3. **¿Una conexión puede quedar ocupando lugar para siempre?** Sí, por dos caminos:
   - Si la clienta corta mientras `watch` espera (hasta 3 s), Nest no se suscribe al flujo que devuelve el handler. El lugar ya tomado en `LiveWatchers` no se suelta nunca (`router-response-controller.js:259-265`; LO-02).
   - No hay vida máxima de conexión ni tope por IP. Una conexión abierta a propósito no termina nunca, y una fantasma tarda minutos en morir (LO-09).
4. **¿El tope de 10 por pedido y 500 en total deja fuera a una clienta real o sirve para atacar?** A una clienta real casi nunca la deja fuera: usa de 1 a 3 pestañas y solo llega a 10 con conexiones fantasma. Para atacar sí sirve, y cuesta menos de lo que dice `design.md:183`. Un pedido `REJECTED` o `EXPIRED` no retiene pares y se puede seguir mirando. Crear 50 pedidos desde una IP lleva unos 25 minutos con el límite de creación de hoy, y con eso se llenan las 500 conexiones. El efecto es que todas las páginas vuelven a leer cada 10 s. No se pierden datos, pero se pierde lo que este change construye (LO-09).
5. **¿El límite de 120 lecturas por minuto por IP alcanza, con varias clientas detrás de la misma IP móvil?**
   - Con la conexión en vivo funcionando, sí. Cada página gasta unas 3 lecturas al abrir y 1 por minuto después, así que caben unas 100 páginas por IP.
   - Cuando se corta la conexión en vivo, no siempre alcanza. Cada página pasa a 6 lecturas por minuto más los reintentos de conexión, cuyo intervalo el plan no fija (LO-06). Con 5 a 10 páginas detrás de la misma IP se llega al tope.
   - **Dato que el plan da por cierto y es falso:** `/live` no comparte contador con la lectura. `@nestjs/throttler` arma la clave con la clase y el método (`node_modules/@nestjs/throttler/dist/throttler.guard.js:165-167`), así que `read` y `live` tienen 120 cada uno (LO-03).
6. **¿El código de enlace se puede adivinar o filtra algo?** Con 50 bits no se puede adivinar en la práctica. El 404 es igual en los tres casos y la búsqueda va por un índice único. Pero el argumento de «más de mil años desde una IP» está inflado por dos motivos:
   - Hay dos rutas que aceptan el código y cada una tiene su propio contador.
   - `PublicOrderReadThrottlerGuard.getTracker` usa la IP cruda, sin agrupar IPv6 por subred (`public-order-read-throttler.guard.ts:12`), y con IPv6 se cambia de dirección sin costo.

   Además, la migración no dice de dónde sale el azar de los códigos de los pedidos que ya existen (LO-05). El código también queda escrito en los registros de acceso (LO-30).
7. **¿«Agregar a mi cuenta» y el reclamo de hasta 20 pedidos pueden llevar un pedido a la cuenta equivocada?**
   - Entre dos cuentas a la vez, no: `LINK_ONE` es un solo `UPDATE` condicional (`sql-order-account-links.ts:8-10`).
   - Desde otro sitio, tampoco: la tienda revisa el origen de cada envío y las cookies son `SameSite=Lax`.
   - En un teléfono compartido, sí. El reclamo corre en cada inicio de sesión (`finish-sign-in.ts:58-61`), y la cookie pasa de 7 días y 1 pedido (`checkout-post.ts:102`) a 20 pedidos y 30 días que se renuevan con cada pedido nuevo. Quien entra a su cuenta en el teléfono de otra persona se lleva sus pedidos, y no hay forma de devolverlos (LO-07, y pregunta al dueño).
8. **¿Las dos migraciones son seguras con datos existentes y al volver atrás?**
   - `AddPhotoColor` es segura: la columna admite nulos, tiene un CHECK de no vacío y su `down` es limpio.
   - `AddOrderLinkCode` sigue un orden correcto (columna, relleno, NOT NULL, único y CHECK) y bloquea la tabla solo milisegundos. Le falta fijar la fuente de azar: la base no tiene `pgcrypto` y `random()` no es criptográfico. También le falta el CHECK exacto (LO-05).
   - Al desplegar puede haber un momento en que la API vieja intente crear un pedido sin `link_code` (LO-19).
   - El `down` pierde los enlaces cortos ya mandados. El plan lo dice.

**¿SSE o WebSocket?** SSE es la elección correcta, y los 9 revisores coinciden en eso:
- El aviso va en un solo sentido.
- El adaptador Node de Astro no atiende WebSocket.
- Nest 12.4.2 acepta un `@Sse` con handler `async` y deja responder 404 y 503 de verdad si el error ocurre antes de devolver el flujo.

Hay que corregir una frase de D1: «el navegador se reconecta solo» es cierto solo con `EventSource`, y el plan no dice que se use (LO-06).

**¿La pieza en vivo es más grande de lo que pide este paso? (etapa 8)** Sí, en parte. La API corre como un solo proceso, y todas las llamadas a `modify` ocurren dentro de ese proceso. El escuchador de Postgres, con conexión propia, reconexión y latido, se justifica solo por «varias copias de la API o un comando aparte» (`design.md:63`), y eso hoy no existe. Un aviso en memoria emitido después de confirmar la transacción, detrás del mismo `LiveChangesPort`, cumple lo mismo y elimina LO-01 y LO-04. La recomendación está en LO-20. Si el plan conserva `pg_notify`, LO-01 y LO-04 quedan obligatorios.

## Hallazgos

### Bloqueantes

#### LO-01. La tarea 1.2 no compila: `pg` no trae tipos y el plan dice «Dependencias: ninguna nueva»
- **Revisores:** 1.
- **Dónde:** `tasks.md` 1.2; `design.md` D4; `proposal.md` Impact («Dependencias: ninguna nueva»).
- **Qué está mal:** `PgLiveChanges` abre «una conexión propia de `pg`». `pg` 8.23.1 no declara tipos, y no hay `@types/pg` instalado. El proyecto compila con `strict: true`, así que un `import { Client } from 'pg'` falla con TS7016. Hoy ningún archivo del proyecto importa `pg` directamente. La tarea, tal como está, se detiene por la regla de `tasks.md:11`.
- **Evidencia:** `services/api/package.json:53` (`"pg": "8.23.1"`, sin `@types/pg`); `services/api/node_modules/pg/package.json` (sin campo `types`); `services/api/tsconfig.json:19` (`"strict": true`); ninguna carpeta `node_modules/@types/pg`. Comprobado.
- **Cambio:** elegir una de dos y escribirlo en D4 y 1.2:
  - (a) Recomendado, junto con LO-20: no usar `pg` directo. El aviso se emite en memoria después de confirmar la transacción.
  - (b) Conservar `pg_notify`: añadir `@types/pg` como devDependency, listar `services/api/package.json` y `pnpm-lock.yaml` en 1.2, corregir «Dependencias» en `proposal.md`, y decir que la configuración sale de `shared/infrastructure/database/database.config.ts` (las mismas variables `DB_*` y el mismo SSL que el `DataSource`).

### Mayores

#### LO-02. La ruta `@Sse` puede responder 200 con `event: error` en vez de 404 o 503, y pierde lugares si la clienta corta mientras conecta
- **Revisores:** 1, 3.
- **Dónde:** `design.md` D4 (`:71`) y D5 (`liveStream`, `:83`); `tasks.md` 1.3 y 2.5; `live-updates` «Only an existing web order can be watched», «Changes missed during a cut are recovered» y «Open connections are limited».
- **Qué está mal:**
  - **Cabeceras.** Nest confirma las cabeceras SSE en el macrotask siguiente a la suscripción, sin esperar el primer evento. Si `watch` corre dentro del `Observable`, un fallo de `watch` llega cuando ya salió un 200 y se manda como `event: error`. Solo un handler `async` que espera `watch` y la búsqueda del pedido antes de devolver el flujo deja que `DomainErrorFilter` responda 404 o 503. D5 define `liveStream(port, topic)` como función que devuelve un `Observable`, así que admite las dos lecturas.
  - **Corte durante la conexión.** Si la clienta corta mientras se espera `watch`, Nest marca la respuesta como terminada y no se suscribe nunca al flujo devuelto. El lugar tomado en `LiveWatchers` no se suelta. La tarea 1.3 pide cubrir ese caso, pero no dice con qué.
  - **`ready`.** Si `ready` se emite antes de que Nest se suscriba, se pierde.
- **Evidencia:** `services/api/node_modules/.pnpm/@nestjs+core@12.4.2_…/node_modules/@nestjs/core/router/router-response-controller.js:259-266` (handler asíncrono), `:221-228` y `:392-397` (`fail` antes de las cabeceras), `:321-343` (`event: error` después), `:376-390` (cabeceras en `setTimeout 0`), `:261-264` («Leave its producer unsubscribed»); `@SseSignal` existe en `@nestjs/common` 12.4.2 (`decorators/http/sse-signal.decorator.d.ts`). Comprobado.
- **Cambio:**
  - En D5, fijar la firma `liveStream(port, topic, signal: AbortSignal): Promise<Observable<MessageEvent>>`.
  - El controlador queda así: `async live(@Param('id') id, @SseSignal() signal)`. Primero resuelve el id con `FindPublicOrderIdUseCase` (404). Después espera `liveStream`, que a su vez espera `watch` (503).
  - Si `signal` se aborta antes o durante `watch`, se llama a la baja que devuelve `watch`.
  - El flujo devuelto es frío: emite `ready` como primer elemento al suscribirse.
  - `LiveWatchers` comprueba el tope y registra en un solo paso síncrono antes de cualquier `await`, para que dos aperturas a la vez no pasen el tope.
  - Pruebas: en 1.3, «abortar durante `watch` libera el lugar». En 2.5, «un `watch` que falla da 503 sin cuerpo SSE».

#### LO-03. El límite de 120 por minuto no se comparte entre la lectura y `/live`, y no agrupa IPv6
- **Revisores:** 3, 2.
- **Dónde:** `live-updates/spec.md:66` («Abrir una conexión MUST contar en el límite de lecturas por IP»); `design.md` D8 (`:122`); `tasks.md` 2.5 (`:57`, «la apertura 121 desde una IP… recibe 429»).
- **Qué está mal:** la clave del throttler incluye la clase y el método, así que `read` y `live` llevan contadores separados. El spec dice «cuenta en el límite de lecturas» y la prueba de 2.5 mide uno propio: las dos frases describen cosas distintas. Además, `getTracker` usa la IP cruda, y con IPv6 basta cambiar de dirección dentro de la misma subred para saltarse el límite. Eso debilita el cálculo de D8.
- **Evidencia:** `node_modules/@nestjs/throttler/dist/throttler.guard.js:165-167` (`${clase}-${método}-${nombre}`) y `:150-151` (`normalizeIp` del guard base); `services/api/src/orders/infrastructure/http/public-order-read-throttler.guard.ts:10-13` (lo reemplaza con la IP cruda). Comprobado.
- **Cambio:**
  - Contadores separados: la clienta tiene más margen y cada ruta queda acotada por igual. Escribirlo así en `live-updates/spec.md:66`: «abrir una conexión cuenta en su propio límite de 120 por minuto por IP».
  - En `getTracker`, aplicar `normalizeIp` con el prefijo IPv6 por defecto antes de añadir el prefijo `web-order-read:`.
  - Reescribir D8:122 con la tasa real de dos rutas. Sigue dando cientos de años.
  - Sumar a 2.5 la tarea de modificar `public-order-read-throttler.guard.ts`, con una prueba que use dos direcciones IPv6 de la misma subred.

#### LO-04. No se detecta una conexión de escucha muerta, y falta el manejador de errores de `pg`
- **Revisores:** 3.
- **Dónde:** `design.md` D4 (`:66-72`); `tasks.md` 1.2.
- **Qué está mal:** D4 reconecta solo cuando la conexión «se corta», es decir, cuando llega un error o un cierre. Una conexión TCP medio abierta no avisa nada. Mientras tanto, los `ping` salen de la API, así que las páginas creen que todo funciona y los cambios llegan solo con la lectura de cada 60 s. Eso rompe el requisito de 2 s. Además, un `Client` de `pg` sin manejador de `'error'` hace caer el proceso cuando falla estando inactivo.
- **Evidencia:** `design.md:70` (solo reconecta al cortarse) y `:83` (el `ping` lo genera `liveStream`, no la base). Que la conexión medio abierta no dispare eventos es comportamiento conocido de TCP. No comprobado en este entorno.
- **Cambio:** queda resuelto si se adopta LO-20. Si se conserva `pg_notify`, D4 y 1.2 deben incluir:
  - `keepAlive: true` y un `application_name`.
  - Manejadores de `error` y `end`.
  - Un latido cada 30 s: `SELECT 1` en la misma conexión con un plazo de 5 s. Si falla, se reconecta y se avisa a todos.
  - Una prueba e2e que suspenda la conexión, además de la que la termina con `pg_terminate_backend`.

#### LO-05. El código de enlace no fija de dónde sale el azar ni cómo se codifican 50 bits
- **Revisores:** 1, 3, 4.
- **Dónde:** `design.md` D8 (`:120-123`) y Migration Plan (`:191`); `tasks.md` 2.1 y 2.2.
- **Qué está mal:**
  - **Migración.** «Da un código al azar a cada pedido (generado en la migración)» no dice cómo. La base solo tiene `citext` y `gen_random_uuid()`, sin `pgcrypto`. Con `random()` el código no es criptográfico, y estos códigos no vencen nunca.
  - **Codificación.** El `encode` de hoy parte bytes enteros en grupos de 5 bits. Con 5 bytes salen 8 caracteres. Para 10 caracteres hacen falta 50 bits, y 50 no es múltiplo de 8: 7 bytes dan 56 bits y la expresión regular entrega 11 grupos. `crockford.ts` tiene que decir cómo se toman exactamente 50 bits.
  - **Detalles abiertos.** No están escritos el CHECK exacto, los nombres de las restricciones ni el tipo de columna. Con `char(10)`, Postgres rellena con espacios al comparar.
- **Evidencia:** `services/api/src/orders/domain/value-objects/cart-code.vo.ts:6-18` (`BYTES = 5`, `/.{5}/g`); `design.md:120` (`char(10)`). Comprobado.
- **Cambio:**
  - En D8: `crockford.ts` exporta `ALPHABET`, `encodeBits(bytes, chars)` (toma los primeros `chars × 5` bits) y `normalize(raw)`. `OrderLinkCode.generate()` usa `randomBytes(7)` y `encodeBits(…, 10)`.
  - La migración genera los códigos en TypeScript con `node:crypto` (no importa código del proyecto) y los escribe por lotes.
  - Columna `varchar(10)`, `UQ_orders_link_code` y `CK_orders_link_code CHECK (link_code ~ '^[0-9A-HJKMNP-TV-Z]{10}$')`. El `down` borra la restricción, el índice y la columna.

#### LO-06. El guion de la página no dice si usa `EventSource` ni cada cuánto reintenta
- **Revisores:** 3, 5, 2, 9.
- **Dónde:** `design.md` D1 (`:51`) y D7 (`:104-116`); `tasks.md` 4.4.
- **Qué está mal:**
  - D1 dice que el navegador se reconecta solo, cosa que hace `EventSource`. Pero `EventSource` no deja ver el código HTTP: un 404, 429 o 503 llega como error genérico. Ante un corte de red, reintenta solo cada 3 s.
  - La fila «Error o 60 s sin señales» de D7 dice «vuelve a intentar», sin intervalo y sin decir si antes se cierra la conexión anterior. Así puede haber dos conexiones por pestaña, que gastan el tope de 10 y el de 120.
  - El 429 no tiene fila, y la prueba «un caso por fila» con reloj falso no puede fijar el reintento.
- **Evidencia:** `design.md:108` y `:116`. El comportamiento de `EventSource` sale del estándar HTML. No comprobado en este entorno.
- **Cambio:** fijar en D7:
  - Se usa `EventSource`, y siempre se llama a `close()` antes de abrir otro.
  - Ante cualquier error, se cierra, se lee cada 10 s y se reintenta a los 30 s más 0 a 5 s al azar, sin distinguir códigos.
  - El `ping` cuenta como señal.
  - La API manda `retry: 30000` al abrir.
  - Añadir esas filas a la prueba de 4.4.

#### LO-07. «30 días» no es cierto: la cookie se renueva con cada pedido, y hoy dura 7 días
- **Revisores:** 2, 3, 5, 9.
- **Dónde:** `design.md` D10 (`:136-140`); `shop-checkout/spec.md:6`; `shop-account-pages/spec.md:42` y `:46` (texto de privacidad); `proposal.md:15`.
- **Qué está mal:**
  - Es una sola cookie con `maxAge` de 30 días que se reescribe en cada pedido. Un pedido viejo sigue recordado mientras haya otro pedido cada menos de 30 días, así que la política de privacidad diría algo falso.
  - Hoy la cookie dura 7 días. El plan la lleva a 30 sin decir que cambia.
  - El reclamo corre en cada inicio de sesión, no solo al crear la cuenta.
- **Evidencia:** `apps/shop/src/lib/checkout-post.ts:96` y `:102` (`maxAge: 604800`, 7 días); `apps/shop/src/lib/finish-sign-in.ts:58-61`. Comprobado.
- **Cambio:**
  - Guardar cada pedido con su fecha (`<uuid>~<segundos>`; 20 entradas siguen bajo los 800 bytes) y descartar al leer los de más de 30 días. Así el texto de privacidad dice la verdad.
  - Al reclamar, quitar de la cookie los que entraron bien.
  - En D10, decir que el plazo pasa de 7 a 30 días.
  - El alcance en un teléfono compartido va como pregunta al dueño.

#### LO-08. El cierre ordenado que exige el spec no ocurre en producción
- **Revisores:** 1, 3, 8, 9.
- **Dónde:** `live-updates/spec.md:76-81` («Open pages do not delay an orderly close»); `design.md` D4 (`:72`) y Non-Goals (`:43`).
- **Qué está mal:** el spec promete que las conexiones se cierran antes que el servidor y que el cierre dura 2 s o menos. Pero `main.ts` no llama a `enableShutdownHooks()`, así que `beforeApplicationShutdown` solo corre cuando una prueba llama a `app.close()`. Docker corta la API a los 10 s. La garantía se prueba en un camino que producción no usa, y el propio Non-Goal lo deja fuera.
- **Evidencia:** `design.md:43`; `services/api/src/main.ts` (no llama a `enableShutdownHooks`, confirmado por el revisor 1).
- **Cambio:** quitar el requisito y su escenario «Close with open pages», y dejar solo «API back after a restart», que es lo que vive la clienta. En D4, decir que en producción la conexión se corta de golpe y la página se reconecta según D7. Con un aviso en memoria (LO-20), el cierre no espera a nadie, porque Nest no espera respuestas abiertas para terminar el proceso.

#### LO-09. No hay tope de conexiones por IP ni vida máxima, y el costo del ataque está subestimado
- **Revisores:** 3, 9.
- **Dónde:** `design.md` D5 (`:80`) y Risks (`:181`, `:183`); `live-updates/spec.md:66`.
- **Qué está mal:** con el límite de creación de hoy, una IP junta 50 pedidos propios en unos 25 minutos. Basta con que estén `REJECTED` o `EXPIRED`, que no retienen pares y se pueden seguir mirando. Con eso llena las 500 conexiones, y una conexión abierta no vence nunca. La frase «crear pedidos ya tiene límite» no cierra el riesgo.
- **Evidencia:** `services/api/src/shared/infrastructure/config/env.schema.ts:74-76` (20 creaciones por IP cada 600 s, según el revisor 3); `design.md:183`.
- **Cambio:**
  - Tope de 20 conexiones abiertas por IP, en `LiveWatchers`, que recibe la IP.
  - Vida máxima de 30 minutos: la API llama a `onEnd` y la página se reconecta.
  - Escenario nuevo: «Too many pages from one network».
  - Corregir la frase de `design.md:183`.

#### LO-10. La tarea 2.2 no lista todas las pruebas que se rompen con `link_code NOT NULL`
- **Revisores:** 4, 1.
- **Dónde:** `tasks.md` 2.2 (`:40`) y 2.3.
- **Qué está mal:** «y los de las pruebas de migraciones que siembran después de migrar» no nombra `test/orders/order-migrations.e2e-spec.ts`. Ese archivo se rompe de dos formas:
  - Su `insertOrder` no lleva `link_code`.
  - Su prueba «columnas» compara contra una lista fija `ORDER_COLUMNS`.

  Hay otros tres archivos que insertan pedidos y no hay que tocar, porque siembran después de deshacer migraciones: `hold-migration`, `web-source-migration` y `retention-migration`. La tarea tampoco lo dice.
- **Evidencia:** `services/api/test/orders/order-migrations.e2e-spec.ts:50-57` (`ORDER_COLUMNS`), `:74-91` (`insertOrder`) y `:103` (la prueba); `grep "INSERT INTO orders"` devuelve 8 lugares (`typeorm-orders.repository.ts:32`, `orders-sql.ts:145` y `:248`, `retention-sql.ts:17`, `harness.e2e-spec.ts:31` y los tres de migración). Comprobado.
- **Cambio:** cambiar la frase de 2.2 por una lista cerrada:
  - Archivos a tocar: `orders-sql.ts` (las dos sentencias), `retention-sql.ts`, `harness.e2e-spec.ts` y `order-migrations.e2e-spec.ts` (`insertOrder` y `'link_code'` en `ORDER_COLUMNS`).
  - Archivos que no se tocan, con su motivo: `hold-migration`, `web-source-migration` y `retention-migration`.
  - El valor sale de una función `testLinkCode()` en `orders-sql.ts`.

  En 2.3, escribir que `INSERT_ORDER` y `orderParams` de `typeorm-orders.repository.ts` suman `link_code` como `$23`.

#### LO-11. Las tareas 4.1, 4.2 y 5.1 no cambian `api-stub.ts`, y sus pruebas lo necesitan
- **Revisores:** 4.
- **Dónde:** `tasks.md` 4.1, 4.2 y 5.1 (solo 4.5 nombra `apps/shop/src/test/api-stub.ts`).
- **Qué está mal:** las pruebas de la tienda corren contra ese stub (`tasks.md:8`). Sin `linkCode` en el stub, la tienda vuelve al id (`tasks.md:90`), y las pruebas «Reserved order» y «Message for one pair» no demuestran lo que piden. Sin `color` en las fotos del stub, `color-photo` no tiene datos.
- **Evidencia:** `tasks.md:8`, `:89-91`, `:106` y `:116`. Que el stub no tenga `linkCode` ni `color` en las fotos lo afirma el revisor 4. No lo comprobé línea a línea.
- **Cambio:**
  - 4.1 suma `linkCode` fijo (`7K3M9QX2AB`) al pedido del stub.
  - 4.5 suma la consulta `account-link`.
  - 5.1 suma `color` a las fotos.

#### LO-12. Las pruebas de la cookie usan ids que no son uuid, y «Older order page» ya tiene una prueba que contradice el plan
- **Revisores:** 1.
- **Dónde:** `tasks.md` 4.1 y 4.5; `design.md` D10 («lo que no es un uuid se descarta»).
- **Qué está mal:**
  - Las pruebas de hoy usan valores como `'ped-1'`, `'pedido-1'`, `'abc-123'` y `'x'`. Con el filtro de uuid de D10 se descartan, y esas pruebas fallan.
  - El escenario SK «Older order page» ya está probado en `account-sign-in.test.ts:148` con el comportamiento viejo («solo se reclama el pedido de ultimo_pedido»). La tarea 4.5 lo asigna a `account-invite.test.ts`, y queda abierto qué hacer con la prueba vieja.
- **Evidencia:** `apps/shop/src/lib/finish-sign-in.test.ts:64`, `:98` y `:105`; `apps/shop/src/pages/account-sign-in.test.ts:141`, `:148-150` y `:160`; `apps/shop/src/pages/cart-page.test.ts:97`; `apps/shop/src/pages/account-home.test.ts:47`. Comprobado.
- **Cambio:**
  - En 4.1, cambiar esos valores por uuid y listar los cuatro archivos.
  - En 4.5, reescribir la prueba de `account-sign-in.test.ts:148` (no crear otra en `account-invite.test.ts`) con el comportamiento nuevo: reclama todos los pedidos de la cookie y la página ofrece «Agregar a mi cuenta».

#### LO-13. Cinco tareas pasan de 2 horas
- **Revisores:** 4, 6.
- **Dónde:** `tasks.md` 2.3 (unos 18 archivos), 3.2 (9 archivos en dos capas), 4.4, 4.5 y 7.1; la regla está en `openspec/config.yaml:67`.
- **Cambio:**
  - 2.3 se parte en tres: (a) puerto, filas, repositorio TypeORM y en memoria, y contrato; (b) DTO público, lector de la cuenta y `toOrderResponse`; (c) `FindPublicOrderIdUseCase`, `get-public-order` y las listas de claves.
  - 3.2 se parte en: (a) aplicación, DTO y controlador; (b) ORM, mapper, falso y contrato.
  - 4.4 se parte en: (a) `order-status.ts` y `OrderStatusBlock.astro` con `data-final`; (b) guion y página.
  - 4.5 se parte en: (a) `order-account.ts`, `account-api.ts`, `account-notices.ts` y stub; (b) componente y página.
  - 7.1 se parte en tres archivos de flujo: estado y entrega; cuenta y pedidos; color.

#### LO-14. Quedan decisiones abiertas para quien implementa
- **Revisores:** 4, 1, 6.
- **Dónde y qué falta:**
  - 1.1: el `code` de `LiveUnavailableError` y de `LiveLimitReachedError` en la respuesta 503, y la firma de `LiveWatchers` (métodos para tomar y soltar un lugar, y qué devuelve cada uno). También si `notify` del contrato es síncrono.
  - 1.2: cómo se acortan los plazos en las pruebas (nombre de las opciones y valores por defecto), el nombre del canal (`live_changes`) y la forma del tema (`order:<uuid>`).
  - 2.4: la firma de `visible-state.ts`, que `LiveNotifier` se inyecta en el constructor del repositorio, y cómo se provocan «dos cambios a la vez» (`Promise.all` de dos `modify`).
  - 2.6: el nombre del esquema de respuesta y la ruta exacta (`@Get(':id/account-link')`, `{ link: 'MINE' | 'AVAILABLE' | 'NONE' }`, 401 sin sesión).
  - 3.1: «`catalog.errors.ts` si hace falta». Hay que fijar la clase de error y su mensaje («Ese color no es de este producto», `product-photos/spec.md:14`).
  - 4.3:
    - La firma `proxyLive({ id, clientIp, signal })`.
    - La IP sale de `Astro.locals.clientIp` y va en `X-Forwarded-For`, como en `orders.ts`.
    - El plazo de 8 s es un temporizador que se limpia al llegar las cabeceras. Un `AbortSignal.timeout(8000)` cortaría el flujo a los 8 s.
    - Se devuelve `upstream.body` tal cual, o un envoltorio con `cancel()` que aborte el `fetch`, sin depender de `request.signal`.
    - El revisor 1 comprobó que el adaptador llama a `reader.cancel()` al cerrarse la conexión (`astro/dist/core/app/node.js:196-205`).
  - 4.5: los textos de los dos avisos y cómo viajan después del 303 (parámetro o cookie de aviso, como hoy).
  - 7.1: cómo vence un pedido y quién marca el pago, «preparado» y «entregado» con la API real (ayudantes de e2e).
  - Decisiones que hoy están solo en tasks y deben subir a design: la clase base `UnavailableError` (1.1), la ruta del error `photos.<n>.color` (3.2) y que `toOrderResponse` quita `linkCode` (2.3).
- **Cambio:** escribir cada punto en la tarea o en la sección D correspondiente.

#### LO-15. La promesa de 5 s no se cumple para todo lo que se ve
- **Revisores:** 2, 1, 5.
- **Dónde:** `shop-checkout/spec.md:83` («cada cambio del pedido en 5 segundos o menos»); `design.md` D7 (`:113`); `tasks.md` 2.4 (`visible-state`).
- **Qué está mal:**
  - El propio D7 dice que alargar el apartado cambia «Apartado hasta las…» sin pasar por `modify`, y eso se ve hasta 60 s después.
  - La vista pública también muestra el estado de cada línea y `expiresAt`, que `visible-state` no compara.
  - Un pedido que borra la retención no avisa.
  - Además, «2 s» (API) y «5 s» (página) no dicen cuál mide cada prueba.
- **Evidencia:** `design.md:113`; `services/api/src/privacy/…/sql-retention.repository.ts:46-47` (borrado directo, según el revisor 1).
- **Cambio:** reescribir `shop-checkout/spec.md:83` así: «con la conexión en vivo, cada cambio de estado, paso de entrega o modalidad en 5 segundos o menos; la hora del apartado y el estado de cada línea, en 60 segundos o menos». En D2, decir que 2 s va de la API al navegador y 5 s es de punta a punta.

#### LO-16. El caso `MINE` no tiene escenario
- **Revisores:** 2.
- **Dónde:** `shop-checkout/spec.md:146`; `tasks.md` 4.5 (`:107`).
- **Qué está mal:** la tarea pide que con `MINE` salga «Este pedido está en tu cuenta». El spec solo define ese texto después de tocar el botón, y dice «si el pedido no se puede agregar, MUST NOT mostrar nada». Con `MINE`, ¿el pedido «no se puede agregar»? Quien implementa tiene que decidirlo.
- **Cambio:** añadir el escenario «Order already in my account» (con `MINE` se ve «Este pedido está en tu cuenta» y el enlace a «Mis pedidos»). Reescribir la frase final así: «Si la consulta da `NONE` o falla, MUST NOT mostrar nada sobre la cuenta».

#### LO-17. No hay una regla para comparar el color de la foto con el de la línea
- **Revisores:** 2, 5.
- **Dónde:** `design.md` D12 (`:158-159`); `order-desk/spec.md:6` y `:21`; `shop-cart/spec.md`; `public-catalog/spec.md:13`.
- **Qué está mal:** el escenario «Photo of the ordered color» compara una foto «Beige» con una variante «beige», o sea, sin mayúsculas. Los requisitos solo dicen «de ese color». No se sabe qué pasa con las tildes. La regla se escribe tres veces: en SQL, en `color-photo.ts` y en el listado por familia. La «familia de color» no se define.
- **Cambio:** en D12: «el color de la foto se guarda con la escritura exacta de la variante (`setPhotos` lo normaliza al recibirlo), así que línea, carrito y galería comparan por igualdad exacta. El listado filtrado compara `colorFamily(foto.color)` con las familias pedidas». Citar dónde vive `colorFamily` y añadir un caso con mayúsculas al contrato de `line-descriptions`.

#### LO-18. La ruta de la tienda y varias filas de D7 no tienen escenario, y `production-deployment` no tiene tarea
- **Revisores:** 6.
- **Dónde:** `design.md` D6 y D7; `tasks.md` 4.3 y 7.3; `production-deployment/spec.md`.
- **Qué está mal:**
  - `/pedido/[id]/vivo` (cabeceras, paso de 404, 429 y 503 sin cuerpo, corte al cerrar la pestaña) solo existe en design.
  - Las filas de D7 de 60 s, pestaña oculta y reintento tampoco tienen escenario.
  - El spec de producción exige «sin demora» pero ninguna tarea toca `deploy/`. Solo 7.3 dice «si demora, se corrige».
  - Caddy comprime `text/*` (`deploy/Caddyfile:7`). Si Caddy respeta `no-transform` está no comprobado.
- **Cambio:**
  - Añadir a `shop-checkout` el requisito «The shop relays live notices», con sus escenarios, y que 4.3 los cite.
  - En D6, decidir si `deploy/Caddyfile` cambia. Recomendado: excluir `text/event-stream` del `encode`, y entonces 7.3 lo comprueba en vez de dejarlo condicional. Listar `deploy/` en Impact.

### Menores

- **LO-19. Migration Plan, punto 3 (revisores 1 y 3).**
  - «Corren solas al arrancar la API» es cierto en la demo (`docker-compose.coolify.yml:83-86`, antes de `main.js`), pero no en producción, donde es un paso aparte (`deploy/lib.sh:138-141`).
  - Mientras la API vieja siga atendiendo después de migrar, sus `INSERT` fallan por `NOT NULL`.
  - Cambio: decir los dos caminos y que la API vieja se para antes de migrar, o aceptar esa ventana corta de errores.
- **LO-20. Aviso en memoria en lugar de `pg_notify` (revisores 8 y 9; recomendado).**
  - La API corre como un solo proceso. `LiveChangesPort` se queda igual, con una sola implementación `LocalLiveChanges` (un `Subject` filtrado por tema, que reutiliza `LiveWatchers`).
  - `modify` avisa después de que la transacción se confirma. Un cambio deshecho no avisa, igual que con `pg_notify`.
  - Quita LO-01, LO-04, la reconexión con la base, el 503 «fuente no disponible», la tarea 1.2 y su e2e con `pg_terminate_backend`.
  - Si algún día hay varias copias de la API, se cambia una implementación detrás del mismo puerto.
  - Costo: reescribir D3, D4 y D5 y el requisito «Changes missed during a cut are recovered». La reconexión de la API queda cubierta por «API back after a restart».
- **LO-21. Partir el change (revisor 8).** Las fotos por color (D12-D14, grupos 3, 5 y 6) no comparten nada con el pedido en vivo. Llevan su propia migración y un cambio que rompe el contrato de fotos. Separarlas en `photo-by-color` evita que un problema del proxy en 7.3 retenga el color. Opcional: las cuatro fallas son de la parte 1 del roadmap.
- **LO-22. Glosario (revisores 5 y 7).** Falta, al principio de `design.md`, una definición de:
  - los estados del pedido, con sus pasos y cuáles son finales (`DELIVERED`, `CANCELLED` y `REJECTED`);
  - el paso de entrega y la modalidad;
  - los tres identificadores (`id`, número `A-0012` y `linkCode`);
  - «revisión periódica», «apartado», «tema», «reclamar», «pago tardío» y «foto principal o publicada»;
  - los roles.
- **LO-23. Terminología (revisor 7).** «Código» se usa a secas para `A-0012` y para el código de enlace. `live-updates/spec.md:10` y `:18` deben decir «sin número de pedido, código de enlace, id…». Además, «aviso», «enlace corto» y «leer o actualizar» tienen varios sentidos. Fijar un nombre para cada cosa.
- **LO-24. Escenarios mal ubicados (revisores 2 y 6).**
  - «Late payment revives the order» (`shop-checkout/spec.md:59`) va en «The order page refreshes itself».
  - «Older order page» (`:128`) va en «An order without an account is added from its page».
  - El requisito de la invitación sigue usando `/pedido/<id>` (`:118-122`).
- **LO-25. Escenarios sin tarea (revisores 2 y 6).** Ninguna tarea cita:
  - OL «Read a described order» y «Confirming returns the described order» (además, la sigla OL falta en `tasks.md:5`);
  - SK «Order without stock»;
  - SAP «Order made before creating the account»;
  - SCP «Card content» y «Sold out sizes and colors».

  Citarlos en 3.4, 4.1 y 5.1. Las tareas 2.6, 3.3 y 4.5 citan requisitos donde deberían citar escenarios: listar los nombres de los escenarios.
- **LO-26. Requisitos vigentes sin tocar (revisor 2).**
  - El límite de lecturas de `web-checkout` (vigente, `openspec/specs/web-checkout/spec.md:127`) no nombra `/live`.
  - La lista de formularios protegidos de `shop-checkout` (vigente, `:190`) no incluye «Agregar a mi cuenta».

  Modificar los dos requisitos o añadir su escenario. El 403 lo pide 4.5 sin un spec que lo respalde.
- **LO-27. Respaldo sin spec (revisor 2).** «Sin `linkCode` la tienda usa el id» (`tasks.md:90`) contradice el MUST de `shop-checkout/spec.md:6`. Hay que quitarlo (la API siempre lo trae) o escribirlo en el spec. D9 «siempre el código» tiene una excepción que no nombra: el enlace del carrito vacío.
- **LO-28. Contrato de fotos (revisor 2).**
  - La forma vieja del `PUT` se rechaza sin un escenario que lo diga (añadir uno con 400).
  - «Foto 2 de 5, beige» va en minúsculas, pero el color guardado es «Beige». Fijarlo.
- **LO-29. Una sola regla de foto por color (revisor 9).** Añadir un caso de empate en un contrato que corran el SQL y `color-photo.ts`.
- **LO-30. El código de enlace queda en los registros (revisor 3).** Los registros de acceso de Caddy y de la tienda guardan la ruta con el código. Anotarlo en Risks, o recortar esa ruta en el registro de Caddy.
- **LO-31. Pedido agregado por otra persona (revisores 3 y 9).** Anotar en Risks que, mientras no exista la función para corregirlo, el equipo lo arregla a mano. Ver la pregunta al dueño.
- **LO-32. Faltan casos de concurrencia en las pruebas (revisor 3).** Dos `watch` a la vez abren una sola conexión, y 10 aperturas a la vez respetan el tope. Sumarlos a `live-watchers.spec.ts` y al contrato.
- **LO-33. Verificación de punta a punta (revisor 3).** En 7.3: cerrar la pestaña y comprobar que el lugar se libera pasando por Caddy y Astro. Anotar que la demo, con Coolify y Traefik, se comprueba cuando se publique.
- **LO-34. Pago tardío sin pares (revisor 5).** Falta un escenario que diga qué ve la clienta si el pago tardío llega sin pares disponibles.
- **LO-35. Estructura de tasks y design (revisor 6).**
  - Falta «Depende de:» en 6.2, 7.1, 7.3 y 7.4.
  - 4.2, 4.4 y 4.5 comparten `pages/pedido/[id].astro` y van en orden.
  - Falta una línea de «Alternativas» en D2, D10 y D13.
  - Falta una sección «Open Questions» (el cierre de la API en Docker).
- **LO-36. Estilo (revisor 7).**
  - Se mezclan «s» y «segundos» en los specs.
  - Las cifras grandes se escriben de formas distintas («10.000» y «mil»).
  - `shop-catalog-pages` copia texto vigente sin tildes y con comillas rectas.
  - Hay frases con cuatro ideas (`design.md:43`).
  - Hay voz pasiva que esconde quién actúa (`tasks.md:11`).

## Descartados

- **«Tarea 2.3 no dice que `INSERT_ORDER` lleve `link_code`», como bloqueante (revisor 4):** la tarea se titula «Guardar…» y lista `typeorm-orders.repository.ts` y `order.rows.ts`. Queda como precisión dentro de LO-10.
- **«`order-migrations` rompe la tarea 2.2», como bloqueante (revisor 4):** es un hueco de la lista, no una tarea imposible. La prueba falla y se arregla en 7.2. Se tomó como Mayor (LO-10).
- **Solo sondeo cada 5 s en lugar de avisos (revisor 8, 3A):** el dueño pidió ver el estado sin recargar y nombró «tiempo real». Con LO-20, la pieza en vivo ya queda chica sin renunciar a ser inmediata.
- **Quitar los topes de 10 y 500 (revisor 8):** sin topes, una IP puede abrir conexiones sin límite (pregunta 4 de la etapa 3). Se conservan y se suma el tope por IP (LO-09).
- **Reutilizar el código de carrito como enlace (revisor 8):** tiene 40 bits y vive 24 h. El pedido vive para siempre, y D8 lo justifica bien.
- **Botón «Este pedido no es mío» (revisor 9):** es una función nueva que choca con «Pasar a otra cuenta un pedido que ya tiene cuenta» (fuera de alcance, `proposal.md:60`). Pasa a pregunta al dueño.
- **Regenerar el código de enlace desde el panel (revisor 9):** el mismo revisor lo marcó como «no ahora».
- **La cola de avisos llena hace fallar el commit de `modify`, como riesgo aparte (revisor 3):** la cola mide 8 GB y aquí hay pocos avisos al día. Queda como nota en la pregunta 2 de la etapa 3, y desaparece con LO-20.

## Paráfrasis de la etapa 5 (resumen)

El dueño hizo una compra de prueba y encontró cuatro fallas:
- La página del pedido deja de actualizarse después de «Pagado».
- El enlace es largo y no va en el WhatsApp.
- De dos pedidos hechos en el mismo navegador, solo el último entró a la cuenta.
- La foto no cambia al elegir otro color.

El plan las arregla así:
- **Avisos.** La API avisa por SSE que el pedido cambió, sin mandar datos. La página vuelve a pedir su propio HTML, y si no hay conexión en vivo, lee cada 10 s.
- **Enlace.** Cada pedido tiene un código de 10 caracteres al azar, `/pedido/<código>` es la dirección, y ese enlace va en el mensaje.
- **Cuenta.** La cookie recuerda hasta 20 pedidos por 30 días y los agrega todos al entrar. Además hay un botón «Agregar a mi cuenta» para pedidos hechos en otro teléfono.
- **Fotos.** Cada foto puede tener un color, y la galería, el carrito, el pedido y el catálogo filtrado muestran la del color pedido.

El revisor no pudo reconstruir el modelo de estados: «Entregado» es un paso de entrega, no un estado del pedido. Tampoco quedaron claros «revisión periódica», «apartado», los tres identificadores, «familia de color» ni el intervalo de reintento. Todo eso queda en LO-06, LO-17 y LO-22.

---

## Preguntas para el dueño

Solo datos o decisiones del negocio. Lo técnico ya queda resuelto arriba.

- **Teléfono compartido.** Usted decidió que los pedidos del navegador entren a la cuenta. ¿Eso debe pasar también cuando alguien inicia sesión en una cuenta que ya existía, o solo cuando crea la cuenta nueva? Con «también», si una hija entra a su cuenta en el teléfono de su mamá, se lleva los pedidos de la mamá y no hay forma de devolverlos.
- **Cuánto recuerda el navegador.** Hoy la tienda recuerda el último pedido 7 días. El plan propone recordar hasta 20 pedidos durante 30 días, contados desde cada pedido. ¿Le parece bien 30 días, o prefiere otro plazo?
- **Pedido agregado por otra persona.** Si alguien que recibió el enlace agrega el pedido a su cuenta antes que la clienta, ¿quiere que el equipo pueda devolverlo, o basta con que la clienta lo siga viendo por su enlace?
