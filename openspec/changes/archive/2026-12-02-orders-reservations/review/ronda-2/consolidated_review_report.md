# Informe consolidado, ronda 2: orders-reservations

Abreviaturas. D:n = línea de `design.md`; T:n = línea de `tasks.md`; SR, OL, CC, CR, SQ, SE, WS, MT y PC = specs delta `stock-reservations`, `order-lifecycle`, `cart-codes`, `customer-registry`, `stock-command-queue`, `stock-events`, `warehouse-stock`, `movement-types` y `product-catalog`. Las rutas de código son relativas a `services/api/`.

Prefijos de los informes de esta ronda: ZO = `zoom_out_report.md` (etapa 5); CO = `comprehension_report.md` (etapa 6); CR = `critic_report.md` (etapa 7); IZ = `intermediate_zoom_out_report.md` (etapa 8); IR = `implementation_readiness_report.md` (etapa 9); CC = `code_claims_report.md`; SC = `specs_consistency_report.md`.

## 1. Resumen para quien decide

- **design.md:** listo tras correcciones. El mecanismo central (el pedido lee sus reservas y concilia) aguanta: ningún revisor construyó una doble venta ni un disponible negativo. Faltan reglas para que `failed()` no frene la cola y para el contador de generaciones, y hay varias frases de garantía que el diseño no cumple.
- **specs:** listos tras correcciones. Hay 5 escenarios que no se pueden construir tal como están escritos, 2 requisitos que contradicen a sus escenarios y una regla de idempotencia que choca con el spec vigente.
- **tasks.md:** listo tras correcciones, pero son muchas: unas 32 de las 103 tareas fallan algún chequeo. Hay 3 verificaciones que fallan al correrlas: el TTL de 1 s (A1), la 11.2 y la 11.10. También hay funciones que superan las 25 líneas que permite el lint, y dependencias y archivos sin declarar.
- **Ítems consolidados: 55.** 3 Blocker, 30 Major y 22 Nit.
  - Grupo 4(a): 25 ítems (3 Blocker, 18 Major, 4 Nit).
  - Grupo 4(b): 19 ítems (8 Major, 11 Nit).
  - Grupo 4(c): 11 ítems (4 Major, 7 Nit).
- **Frente a la ronda 1** (7 Blocker, 37 Major, 17 Nit):
  - Bajan los Blocker y ninguno es de diseño: los tres son de pruebas y configuración.
  - De los 44 Blocker y Major de la ronda 1 quedan 33 resueltos, 11 parciales y 0 sin resolver (sección 6).
  - Los Major nuevos se concentran en `tasks.md` y en escenarios de specs.
- **¿Se puede empezar a implementar después de las correcciones de 4(a)?** Sí: tras 4(a) no queda ninguna contradicción que haga fallar una tarea ni un pago perdido sin rastro, siempre que el dueño acepte por escrito C1 y C2, que necesitan un solo fallo.

## 2. Estado de los revisores

Las siete pasadas corrieron a la vez: ninguna vio los hallazgos de otra y nada se editó entre ellas. La etapa 8 recibió el informe consolidado de la ronda 1. Fueron trece ejecuciones de revisor en Claude Sonnet; todas terminaron y ninguna se reintentó.

| Pasada | Revisor | Estado | Límites de contexto |
|---|---|---|---|
| Etapa 5 (design.md) | `egm-zoom-out` | completed | De `tasks.md` solo leyó T:1-220, más búsquedas. |
| Etapa 5 (design.md) | `egm-inventive-catalyst` | completed | De `tasks.md` solo leyó T:1-228. No miró `node_modules` ni `test/support`. |
| Etapa 6 (design.md y tasks.md) | `egm-comprehension` | completed | Sin archivos de contexto. No leyó los specs: tomó los nombres de escenario como opacos. |
| Etapa 7 (design.md) | `egm-design` | completed | Ninguno. |
| Etapa 7 (design.md) | `egm-structural` | completed | No leyó los specs PC, WS y MT. Leyó `tasks.md` solo por búsqueda. |
| Etapa 7 (design.md) | `egm-style` | completed | Hizo una revisión de contenido, no de redacción. Leyó en parte `ROADMAP.md` y `ARCHITECTURE.md`. Su consulta al asesor agotó el tiempo. |
| Etapa 8 (ronda 1 y roadmap) | `egm-zoom-out` | completed | Leyó en parte `tasks.md`, `ROADMAP.md` y SR. CC, SQ, SE, WS, MT y PC solo por títulos. No leyó `ARCHITECTURE.md` ni el spec CR. |
| Etapa 9 (tasks.md) | `egm-implementation-readiness` | completed | No leyó `proposal.md` ni el cuerpo de los specs. Leyó en parte `ARCHITECTURE.md`. |
| Etapa 9 (tasks.md) | `egm-codebase-details` | completed | Leyó en parte `ARCHITECTURE.md`. |
| Etapa 9 (tasks.md) | `egm-style` | completed | Ninguno. |
| Extra: afirmaciones sobre código | `egm-codebase-details` | completed | Leyó `tasks.md` y `proposal.md` solo con búsquedas. |
| Extra: specs | `egm-design` | completed | Leyó en parte `ROADMAP.md`. |
| Extra: specs | `egm-structural` | completed | No leyó `tasks.md`. Leyó en parte `ROADMAP.md`. |

## 3. Verificación de los Blocker y de los Major que señalan un hueco de diseño

Cada caso se comprobó contra los documentos y el código. Los estados posibles son verificado, verificado en parte o no verificado.

**(a) `RESERVATION_TTL_SECONDS=1` frente a la regla de arranque. Verificado.**
- La regla: D:481 fija el mínimo de `ORDER_RESERVING_TIMEOUT_SECONDS` en 5, y D:489 exige que sea menor que el TTL o la API no arranca.
- La implementación: T:93 la implementa con `.superRefine` y T:100 repite el mínimo 5. Según los informes IR y SC, T:53 hace que `startApp({ env })` pase por `envSchema.parse`; esa línea no se leyó.
- El rango declarado del TTL es de 1 a 86400 (D:475 y SR:182).
- Usan TTL 1 sin tocar el plazo: T:338 (tarea 4.6), T:598 (6.6), T:993 (12.7), T:1075 (14.2), SR:131 y SR:139, y D:142 lo da como configuración de la puerta. Con el plazo por defecto de 120, o con cualquier valor válido, la API no arranca.
- Además, T:1076 exige `201 RESERVED` con un TTL de 1 s y una latencia de cerca de 1 s (D:374). Es una carrera aunque se relajara la regla.

**(b) El throttler. Verificado.**
- `@nestjs/throttler` 6.7.1 está instalado (`node_modules/.pnpm/@nestjs+throttler@6.7.1_.../dist/throttler.guard.js`). Su `canActivate` (líneas 76-106) recorre todos los throttlers registrados y solo salta uno con `@SkipThrottle` por nombre (línea 77) o con `skipIf` (línea 81).
- D:407 dice que «cada guard evalúa solo el throttler con su nombre». No es el comportamiento por defecto.
- T:1002 (tarea 13.1) lo resuelve: cada guard sobrescribe `handleRequest` y devuelve `true` si el throttler no es el suyo. Al diseño solo le falta escribir ese mecanismo.

**(c) Un `failed()` que lanza frena la cola de todas las variantes. Verificado.**
- El mecanismo ya existe:
  - `processNext` recorre los candidatos sin `catch` (`typeorm-stock-processing.adapter.ts:52-58`).
  - `tryProcess` relanza (`:68`) o devuelve `failed()` desde su `catch` (`:69`).
  - `StockCommandProcessor.tick` registra el error y duerme 1 s (`stock-command-processor.ts:47-54`).
  - `CANDIDATES` ordena por `seq` (`:31-36`) y en la rama agotada `failed()` no mueve `available_at` (`:229-234`).
- Por qué hoy casi no ocurre: en la rama agotada, el `UPDATE ... REJECTED` corre en autocommit (`:230-234`) antes de releer la fila, así que si algo lanza después, el comando ya quedó `REJECTED`. La detención que existe hoy es la de `toCommand` (`:88`), antes de contar el intento, y D:636 la describe.
- Qué cambia el diseño: D:101 mete `failed()` en una transacción con escrituras nuevas (fila `REJECTED`, `sale_failed`, publicación). Si una de ellas falla, se deshace también el `REJECTED`. El comando queda `PENDING` con `attempts >= 5`, a la cabeza de `CANDIDATES`, y cada vuelta lo vuelve a tomar primero.
- Con un fallo determinista (por ejemplo un CHECK), la detención es permanente para todas las variantes.

**(d) Un `EXPIRE` viejo que da `NOT_DUE` o que falla, y el contador de generaciones tras congelar. Verificado.**
- Al congelar, el contador vuelve a 0 (D:114 y D:502).
- Pero D:131 hace que `NOT_DUE` escriba `expire_attempts = n + 1` sin comparar el vencimiento de la clave con el actual de la fila. `failed()` hace lo mismo (D:138).
- En la carrera de D:72 el `NOT_DUE` llega después de congelar, así que el vencimiento nuevo empieza en la generación 1. SQ:117-119 exige la generación 0, así que la prueba falla.
- Si el `EXPIRE` viejo era de generación 3 o más, fija una espera de +600 s sobre el vencimiento nuevo.
- Además, T:259 y T:394 reinician el contador también en reservas que ya estaban `FROZEN`, y D:502 lo limita a «las que congela».
- Riesgo más serio: si `findDue` devuelve una generación cuya clave ya existe y no hay ningún `EXPIRE` `PENDING`, `enqueueAll` crea 0 comandos en cada pasada y la reserva no vence nunca. Puede pasar si se reinicia el contador de una `FROZEN` cuyo `EXPIRE` de generación 0 ya se intentó. Hace falta la hora tomada al empezar la petición (D:72), una confirmación repetida justo al vencer y un `EXPIRE` agotado. Es poco probable, pero la retención sería permanente.

**(e) Avisos del pedido a inventario que se pierden. Verificado.**
- Una entrega pasa a «necesita revisión» tras 5 intentos con esperas de 0,5, 1, 2 y 4 s, unos 7,5 s en total (`shared/application/events/delivery-policy.ts:3-5, 15-16`).
- `CANCELLED`, `REJECTED` y `EXPIRED` solo tienen reglas de venta (D:245-247). El `release` se publica solo en la transición (D:261), así que nadie vuelve a pedir la liberación de un pedido cerrado.
- `overdueReservations` solo cuenta las vencidas hace 60 s o más (D:144). Un par retenido bajo un pedido cerrado no aparece hasta su TTL más 60 s.
- Si se pierde `order.payment_confirmed`:
  - `CONFIRMING` no cumple ninguna regla (D:256-257 y D:261).
  - Confirmar otra vez solo devuelve el pedido (D:297) y cancelar da conflicto (D:307).
  - Al terminar el congelamiento, el pedido pasa a `EXPIRED` con `SALE_NOT_APPLIED` (D:257).
- La única palanca es que el Gerente reintente la entrega (D:609) antes de unos 15 min.
- La secuencia de `order.placed` reintentada a mano después del cierre (ZO-B2, secuencia 2) necesita dos entregas en revisión y un orden de reintento concreto.

**(f) Un `SELL` que agota sus reintentos. Verificado.**
- Los reintentos son 5, con espera creciente (`domain/value-objects/command-values.ts:27-30`).
- `failed()` marca `sale_failed` (D:101), y la clave `SELL:<reserva>` es fija (D:72), así que no se reintenta.
- La regla 2 de `CONFIRMING` deja el pedido `EXPIRED` con `SALE_NOT_APPLIED` (D:257). Su `release` incluye la reserva `FROZEN` (D:263), que se libera.
- El pago queda anotado y el caso abierto (D:257), y una persona puede hacer el pago tardío (D:300). Si otro se llevó el par entretanto, la venta se pierde. Basta un fallo transitorio de unos 8 s.

**(g) «Confirmar pago» y «Cancelar» cuando falla la primera lectura de reservas. Verificado.**
- `reconcileWithoutRead` solo existe para la conciliación (D:217).
- D:310 y D:317 leen con `listByHolder` sin decir qué pasa si la lectura lanza.
- Tal como está escrito, la petición responde 5xx sin anotar nada. El error es visible para la persona, así que el pago no se pierde en silencio, pero tampoco queda anotado.

**(h) La idempotencia del spec vigente frente a la regla de conflicto. Verificado en parte.**
- Lo que dice cada spec:
  - El vigente `openspec/specs/stock-command-queue/spec.md:50` dice que una clave repetida devuelve el comando original, y que con otro contenido es conflicto.
  - El delta dice que una clave usada por un comando de reserva responde conflicto (SQ:122 y SQ:128-130).
- Por qué es solo en parte: una salida del panel con la clave de una reserva ya tiene otro contenido (otro tipo), así que la regla vigente de conflicto ya la cubre. En ese caso no hay contradicción real.
- Hueco 1: lo que sí falta es el caso interno. D:71 y D:508 dicen que una clave de reserva existente «no cuenta» sin mirar la huella, y ni SQ ni SR dicen qué pasa con la misma clave y otra huella.
- Hueco 2: el requisito vigente no se modifica, así que su frase «devuelve el comando original» queda junto a la del delta.

**(i) Las tres verificaciones de tareas.**
- **4.6. Verificado en parte.**
  - `tsconfig.build.json:6-7` incluye solo `src` y excluye `**/*spec.ts` y `test`.
  - `package.json:20` corre `oxlint --type-aware src/ test/` sin pedir comprobación de tipos.
  - Vitest no comprueba tipos.
  - Ningún paso del hook (`.husky/pre-commit`) compila `*.spec.ts` ni `test/**`.
  - No se ejecutó `oxlint` para confirmar que no informa errores de tipos. La conclusión es la del revisor más la lectura de la configuración.
  - Consecuencia general: un error de tipos en una prueba no lo detecta ningún paso del cierre de tarea (T:12).
  - Además, la e2e de 4.6 (T:338) arranca con TTL 1 y falla por (a).
- **11.2. Verificado.**
  - T:880 corre `ordersCreateContract` salvo `findByIdempotencyKey`.
  - Ese contrato incluye «misma clave, mismo contenido, `replayed: true`» y «otro contenido da conflicto» (T:753).
  - T:879 hace que el paso de la clave lance `Error('tarea 11.3')`. La verificación falla al correrla.
- **11.10. Verificado.**
  - Primer caso (T:943): espera 1500 ms con el plazo en 5 s y sin reserva sembrada. Pasa aunque el interruptor esté roto: no puede fallar.
  - Segundo caso: «un pedido `RESERVING` con `status_since` 10 s atrás queda `EXPIRED` con `RESERVING_TIMEOUT` en menos de 3 s» no fija `ORDER_RESERVING_TIMEOUT_SECONDS`. Con el valor por defecto de 120 falla al correrlo.
  - SR:147 pide otra cosa: una reserva sembrada, 7 s de espera y un plazo de 15 s.

**(j) Funciones de más de 25 líneas. Verificado.**
- `.oxlintrc.json:6` fija `max-lines-per-function` en 25, sin contar líneas en blanco ni comentarios, para `src` y `test`.
- `failed()` mide hoy exactamente 25 líneas (`typeorm-stock-processing.adapter.ts:227-251`, sin líneas en blanco) y D:68 y D:101 le suman conversión por tipo, transacción y efectos.
- `inTransaction` mide 21 (`:74-94`) y el diseño le suma el despacho por tipo.
- Solo `ReservationCommandHandler` tiene declarado cómo partirse (D:64).

**Otros Major que señalan un hueco, comprobados:**
- **Reloj del congelamiento (A6). Verificado.** D:72 dice que el `ahora` se toma al empezar la petición; D:309 dice que cada paso toma la hora cuando corre. D:313 no fija el orden de sus tres condiciones.
- **Escenarios imposibles (A7).**
  - Verificados: OL:454-456 (la primera conciliación ya lee la línea 1 `SOLD`, así que nunca hay `SALE_AFTER_CLOSE`), OL:569-571 (el `SELL` va antes que el `EXPIRE` en el carril), OL:477-479 (cancelar en `CONFIRMING` da 409) y SR:43-44 (no dice que los titulares sean distintos).
  - SR:138-140 (A7.5) no se leyó: se toma del informe SC.
- **Requisito contra escenario (A8). Verificado:** OL:121 frente a OL:402 y OL:408-410, y OL:311 frente a OL:317-319.
- **Ids nuevos de `startAttempt` (A10). Verificado.** T:697 usa `restartWith(reservationId)` y T:729 define `startAttempt(snapshots, now)` sin ids; D:228 tampoco dice de dónde salen.
- **`OrdersModule` sin exportaciones (B1). Verificado:** D:54 y D:563 no le dan ninguna.
- **Cierre que espera el sueño del barrido (A21). Verificado en parte.**
  - `vitest.config.e2e.ts` no fija `hookTimeout`, así que vale el de Vitest (10 s).
  - `StockCommandProcessor.onApplicationShutdown` espera el bucle (`stock-command-processor.ts:34-37`).
  - Que el barrido herede ese patrón con una espera de 30 s se toma de T:564 según IR; esa línea no se leyó.
- **Filas no verificadas por el sintetizador.** Las citas puntuales de IR-N1 (números de línea de pruebas existentes) y los usuarios no nombrados de CC-U1 a CC-U11 se toman de los informes y no se verificaron.

## 4. Ítems de acción consolidados

### 4(a) Corregir en los documentos antes de implementar

**A1. TTL de 1 s imposible con la regla de arranque, y carrera con la respuesta. Blocker.**
- **Archivos:** design D:142, D:343, D:475, D:481 y D:489; SR:131, SR:139, SR:181-186 y OL:723-727; tasks 1.1 (T:93-105), 4.6 (T:338), 6.6 (T:591 y T:598), 12.7 (T:993) y 14.2 (T:1075-1078).
- **Qué está mal:** ver 3(a). Además, 14.2 y 12.7 esperan `RESERVED` con un TTL más corto que la latencia (CO-M1 e IR-M7, Major, absorbidos aquí porque se corrigen con el mismo cambio).
- **Cambio:**
  - Opción 1 (recomendada): subir el mínimo de `RESERVATION_TTL_SECONDS` a 6 en D12, SR:182 y T:94. Las pruebas de la puerta usan TTL 6 con `ORDER_RESERVING_TIMEOUT_SECONDS=5`. La medida de 14.2 corre desde `expiresAt`, así que sigue midiendo el peor caso, y 6 s ya no compiten con cerca de 1 s de latencia.
  - Opción 2: bajar el mínimo del plazo a 1 y usar TTL 2. Deja un plazo de `RESERVING` demasiado corto para producción.
- **Regla para todas las pruebas, a escribir una sola vez en D4 y en T:12:** todo `startApp({ env })` que fije `RESERVATION_TTL_SECONDS` por debajo de 121 fija también `ORDER_RESERVING_TIMEOUT_SECONDS=5`. Si no, el plazo por defecto de 120 vuelve a impedir el arranque. Aplica en:
  - 4.6 (T:338), que pasa a TTL 6;
  - 6.6 (T:598);
  - 12.7 (T:993), si conserva un TTL corto (lo recomendado es que use el `FakeClock`, como dice D:142);
  - 14.2 (T:1075);
  - SR:131 y SR:139.
- **Además:**
  - SR:181-186 gana la regla cruzada y un escenario de arranque con TTL entre 1 y el plazo.
  - Se corrigen la frase de D:142 y la de D:343 («una prueba que baja el TTL»).
- **Pasadas:** CO-B1, CO-M1, CR-B1, IZ-A1, IR-B1, IR-M7 y SC-B1.

**A2. La verificación de 11.2 falla al correrla. Blocker.**
- **Archivo:** tasks 11.2 (T:877-882) y 9.2 (T:753).
- **Qué está mal:** ver 3(i).
- **Cambio:**
  - Opción 1 (recomendada): excluir en 11.2 también los casos «replayed» y «conflicto» y activarlos en 11.3 (T:891).
  - Opción 2: adelantar el paso 1 de D8 a 11.2.
- **Pasadas:** IR-B3.

**A3. Las dos verificaciones de 11.10 no prueban nada o fallan. Blocker.**
- **Archivos:** tasks 11.10 (T:943) y SR:147.
- **Qué está mal:** ver 3(i).
- **Cambio:**
  - Primer caso: reescribirlo con los valores de SR:147, es decir, sembrar una reserva `ACTIVE` vencida con `insertReservation`, esperar 7 s y poner un plazo de 15 s.
  - Segundo caso: fijar `ORDER_RESERVING_TIMEOUT_SECONDS=5` y nombrar cómo se siembra `status_since` (SQL directo).
- **Severidad:** IR la marcó Blocker e IZ Nit. Se toma Blocker: el segundo caso falla al correrlo tal como está escrito, igual que 11.2.
- **Pasadas:** IR-B4 e IZ-N3.

**A4. Un `failed()` que lanza detiene la cola de todas las variantes. Major.**
- **Archivos:** design D2 «Reintentos agotados» (D:101), Risks (D:612 y D:636); tasks 5.11; contrato `stock-command-processing.contract.ts`.
- **Qué está mal:** ver 3(c). Frena ingresos, salidas y vencimientos de toda la tienda.
- **Cambio:**
  - Opción 1 (recomendada): si la transacción de `failed()` lanza, se registra el error y se escribe en una sentencia aparte, en autocommit, solo `status = 'REJECTED', reject_reason = 'PROCESSING_FAILED'`, sin efectos. Un `RESERVE` así deja el pedido `RESERVING` y lo resuelve el plazo de 120 s. Un `SELL` así lo resuelve el fin del congelamiento.
  - Opción 2: `processNext` captura el error por candidato y sigue con el siguiente. Evita frenar a los demás, pero deja el comando atascado para siempre.
  - Agregar un escenario de contrato.
- **Pasadas:** ZO-B3, CR-M2.

**A5. El contador de generaciones de `EXPIRE` se contamina tras congelar y contradice SQ. Major.**
- **Archivos:** design D:114, D:131, D:138, D:140 y D:502; SQ:117-119; SR:121; tasks 4.2 (T:259-260) y 5.3 (T:394).
- **Qué está mal:** ver 3(d).
- **Cambio:**
  - Opción 1 (recomendada): un `NOT_DUE` no escribe nada en la fila. Así lo pide ya SR:121, y la reserva no vencida no vuelve a salir en `findDue`. Solo el `failed()` de un `EXPIRE` actualiza el contador, y solo si el vencimiento de la clave es el actual de la fila. Congelar reinicia el contador solo en la transición de `ACTIVE` a `FROZEN`, dentro del mismo `UPDATE ... WHERE status = 'ACTIVE'`. La regla general a escribir: `findDue` nunca devuelve una generación cuya clave ya existe.
  - Opción 2: comparar la época también en `NOT_DUE`. Deja más código para el mismo efecto.
  - Corregir D:140, cuyo «solo si el reloj va atrás» no es cierto.
- **Contradicción listada:** IZ-N5 propone quitar `NOT_DUE` del mecanismo; CR-M1 y SC-M2 proponen compararlo por época. La opción 1 toma lo de IZ-N5 para `NOT_DUE` y la comparación por época para `failed()`.
- **Pasadas:** CR-M1, SC-M2 (parte de generación), CO-N2, IR-M2 e IZ-N5.

**A6. El reloj del congelamiento y el orden del paso 4 de «Confirmar pago». Major.**
- **Archivos:** design D:72, D:118, D:303-304, D:309 y D:313; SQ:118; OL:394-399; tasks 8.7 (`completeConfirmation`, T:728).
- **Qué está mal:** dos reglas de reloj distintas, y el orden de las condiciones del paso 4 sin fijar. Si el congelamiento falla porque otra confirmación ya terminó, puede aplicarse la fila de pago tardío en vez de la de `CONFIRMING`.
- **Cambio:**
  - Una sola regla de reloj: cada paso toma la hora cuando corre (D:309). Corregir D:72.
  - En SQ:118, el escenario se construye con dos relojes inyectados, el del barrido 1 s por delante.
  - Orden del paso 4: (1) si el estado ya no es `RESERVED`, se aplica la fila de ese estado; (2) si no se congeló, se empieza el pago tardío solo si los ids no congelados siguen siendo los vigentes, y si no, se devuelve el pedido; (3) si se congeló y las vigentes son las congeladas, pasa a `CONFIRMING`.
- **Pasadas:** CR-M6, SC-M2 (parte del reloj) y CR-N1 (la guarda de «mismas reservas» en la rama fallida, Nit, absorbida aquí).

**A7. Escenarios de spec que no se pueden construir tal como están escritos. Major.**
- **Archivos:** OL:454-456, OL:569-571, OL:477-479, SR:43-44 y SR:138-140.
- **Cambios:**
  1. OL:454-456 «Sale that arrives after the sale failure»: fijar el orden. Primero se procesa la línea 2 hasta agotarla, después se entrega `sale_rejected`, después se procesa el `SELL` de la línea 1 y al final se entrega `sold` (SC-M1). Si se acepta el corte de la conciliación de cerrados (sección 5), el resultado sigue valiendo, porque lo dispara la entrega del aviso y no la pasada periódica.
  2. OL:569-571 «Sale not applied»: decir que el `SELL` nunca se encoló, porque el despachador está apagado o su entrega quedó en revisión. Si no, quitarlo por duplicado de OL:473-475 (SC-M5).
  3. OL:477-479: escribir la secuencia `CONFIRMING`, luego `EXPIRED` con una línea terminada y después cancelar con el `SELL` de la otra línea aún en el carril (SC-M6). Omitir este punto si se acepta el corte de la conciliación de cerrados (sección 5), que borra este escenario.
  4. SR:43-44: decir que son 50 titulares distintos y que corre contra Postgres (SC-M8).
  5. SR:138-140: partir en dos escenarios. Uno con reloj y `SLEEP` de prueba para contar pasadas y pausas, y otro de latencia real con una cantidad de reservas que quepa en el TTL de A1 (SC-M3).
- **Pasadas:** SC-M1, SC-M3, SC-M5, SC-M6 y SC-M8.

**A8. Requisitos cuyo texto contradice a sus escenarios. Major.**
- **Archivos:** OL:121, OL:220 y OL:311.
- **Cambios:**
  - OL:121: «no cambia el estado» en lugar de «MUST NOT aplicarse», porque OL:402 exige anotar el pago (SC-M11).
  - OL:311: quitar «igual que una sola lectura actual» y subir a OL:220 y OL:311 la regla de que el plazo se mide con la hora de la lectura (SC-M7).
- **Pasadas:** SC-M7, SC-M11.

**A9. La idempotencia de reservas frente al spec vigente. Major.**
- **Archivos:** SQ (agregar un MODIFIED de «Commands are idempotent»), SQ:106-122 y design D:71 y D:508.
- **Qué está mal:** ver 3(h).
- **Cambio:** modificar «Commands are idempotent» para acotar «devuelve el comando original» a los comandos de movimiento. Escribir en SQ:106 que un comando de reserva con una clave existente no crea nada y no compara la huella. Es seguro porque la clave deriva del id de la reserva, y la huella, de sus unidades y su variante. Agregar un escenario.
- **Pasadas:** SC-M4.

**A10. De dónde salen los ids de reserva de un intento nuevo. Major.**
- **Archivos:** design D:226-228 y D:513; tasks 8.4 (T:697-699) y 8.7 (T:727-729).
- **Qué está mal:** `startAttempt` y `completeConfirmation` son puras y no reciben ids, así que el agente tiene que adivinar y las pruebas de dominio no son deterministas.
- **Cambio:** que `confirmPayment`, `completeConfirmation` y `startAttempt` reciban `newReservationIds: (lineNo: number) => string` o un mapa. El caso de uso los genera con `randomUUID`, como ya hace `Order.place` (T:699).
- **Pasadas:** CO-M3.

**A11. Frases de garantía que el diseño no cumple. Major.**
- **Archivos y cambios en design:**
  - D:37: la meta «ninguna entrega … tardía deja un par retenido» no cubre la entrega perdida del pedido a inventario. Escribir el tope: hasta el TTL o hasta el fin del congelamiento.
  - D:113: «el plazo es el límite del estado `CONFIRMING`» vale solo si la cola y el barrido avanzan.
  - D:321: «tiempo de sobra» supone que el `SELL` ya se encoló. Dar la cifra (900 s frente a segundos) y la condición.
  - D:319: «Su `SELL` se encoló antes» pasa a «normalmente»; la reentrega reprogramada puede invertir el orden (CR-N5).
  - D:609: agregar que una entrega de `order.payment_confirmed` o `order.cancelled` en revisión se debe reintentar antes de que venza el congelamiento (15 min) o el TTL. Si no, el pedido queda `EXPIRED` con `SALE_NOT_APPLIED` y el caso abierto, o el par retenido hasta el TTL.
  - D:142: acotar «menos de 60 s con cientos de vencidas» al escenario medido.
- **Severidad:** se toma Major porque D:37 es una meta del change y D:609 es la única instrucción de operación para el caso de C1.
- **Pasadas:** CR-M3 (parte de texto), CR-N2 (parte de L113), CR-N5, CR-N10 (L321, L140 y L142) y ZO-B1 (sobre L321).

**A12. Ningún paso del cierre de tarea comprueba los tipos de pruebas y de `test/`. Major.**
- **Archivos:** tasks, «Cierre de cada tarea» (T:12) y 4.6 (T:337).
- **Qué está mal:** ver 3(i). La prueba de firma de 4.6 no puede fallar, y en general un error de tipos en `*.spec.ts` o en `test/**` pasa el hook.
- **Cambio:**
  - Opción 1 (recomendada, con condición): `tsconfig.json` no tiene `include`, así que `pnpm --dir services/api exec tsc --noEmit -p tsconfig.json` compila todo. El sintetizador no pudo ejecutarlo. Antes de agregarlo a T:12, el pase de corrección comprueba una vez que el árbol actual pasa ese comando. Si pasa, se agrega a T:12. Si no pasa, se agrega antes una tarea 0.x que corrija los errores existentes, o se usa la opción 2. Si se agrega sin comprobarlo, el commit de la primera tarea podría fallar.
  - Opción 2: mover la comprobación de firma de 4.6 a un archivo de `src/` que compile el build. Solo arregla 4.6.
- **Severidad:** IR la marcó Blocker. Se toma Major: no impide cerrar la tarea, solo deja una verificación sin efecto.
- **Pasadas:** IR-B2.

**A13. Funciones que pasarán de 25 líneas y harán que el hook rechace el commit. Major.**
- **Archivos:** tasks 5.1, 5.2, 5.3, 5.6, 5.7, 5.10, 5.11, 8.5, 8.6, 10.x (`PlaceOrderUseCase.execute`), 11.3 y 11.4; design D2 y D6 («Ubicación»).
- **Qué está mal:** ver 3(j). Tampoco tienen plan `Order.reconcile`, `TypeOrmOrdersRepository.create` ni `PlaceOrderUseCase.execute`. Los `describe` de 8.5 y 8.6, con 18 y 25 escenarios, necesitan el patrón `xxxCases(make)` de `stock-command-processing.contract.ts`.
- **Cambio:**
  - En cada tarea: «una función nueva por tipo o fase; extraer un auxiliar de `failed()` y de `inTransaction`».
  - En 8.5 y 8.6: «un `xxxCases` por regla».
- **Pasadas:** IR-M1, CC-L.

**A14. 14.3 espera `ACTIVE` donde `ReadCartUseCase` devuelve `VALID`. Major.**
- **Archivo:** tasks 14.3 (T:1089).
- **Qué está mal:** D:409 define `VALID`, así que la aserción falla.
- **Cambio:** cambiar a `VALID`.
- **Pasadas:** IR-M3.

**A15. «Depende de» incompletos. Major.**
- **Archivo:** tasks.
- **Qué falta:**
  - 1.3 depende de 0.3 y 0.4; además debe actualizar `test/support/events.ts`, que importa el `CLOCK` que se borra.
  - 6.1 depende de 5.6; 9.1 de 8.4; 11.3 de 9.3; 12.1 de 0.3; 12.4 de 0.4.
  - 10.8 necesita un fake que registre cada lectura por titular (OL:490), que 9.5 no construye.
- **Cambio:** completar las dependencias y agregar ese fake a 9.5.
- **Pasadas:** IR-M4.

**A16. Archivos que se modifican y la lista «Archivos» no nombra. Major.**
- **Archivo:** tasks.
- **Qué falta:**
  - 1.1 omite `test/config.e2e-spec.ts`.
  - 1.2 omite `env.schema.ts`, su spec y `test/config.e2e-spec.ts`.
  - 2.1 omite `stock-migrations.e2e-spec.ts`.
  - 5.10 omite el adaptador de procesamiento.
  - 5.7 omite `in-memory-stock.spec.ts:45`.
  - 10.5 y 10.6 nombran DTOs sin archivo.
  - 14.9 deja la escritura abierta.
  - Las tareas 5.3 a 5.11, 6.1 a 6.3, 11.2 a 11.10, 13.3, 13.6 y 13.7 usan nombres sueltos aunque T:5 promete rutas completas.
- **Cambio:** dar una lista cerrada con rutas completas.
- **Pasadas:** IR-M5.

**A17. Decisiones que quedan al implementador. Major.**
- **Archivos:** tasks y design.
- **Qué falta fijar:**
  - Dónde se arma y se lee la generación de la clave `EXPIRE`, en 5.8, 5.9 y 5.11: un solo auxiliar.
  - Cómo `order-reconcile.ts` cambia el estado privado de `Order` (8.5).
  - Dónde viven el decisor `NOT_DUE` y el repositorio que lanza (6.2).
  - La siembra de `FakeCatalogPricing`, el plazo de `freezeAll`, la separación de `customer.phone` y `customer.name`, y los tokens `CATALOG_PRICING` y `SETTLE_WAITER` (9.5 y 9.6).
  - Que `validatePlaceOrder` reciba los ajustes. Que «los ocho casos» de 10.1 y 13.4 sean los que de verdad lista (hoy son seis). Si `settled`, `replayed` y `totalCents` van o no en `OrderResult` (CO-N11 y CO-N16).
  - Quitar «(ver informe)» de 10.8 y alinear `{ reconciled, failed, readErrors, ignored, lastId }` con D:343 (CO-N12).
  - Definir «(N17)» en 14.7 (CO-N16).
  - El nombre de la clase `ThrottlingModule` en 13.1.
  - La clave `contact` y cómo se elige entre 201, 200 y 202 (13.4 y 13.7).
  - Tipos, valores por defecto y nombres de FK de `orders` (2.2).
  - Las columnas del `INSERT` de reservas y el caso de `UPDATE stock_levels` sin fila (5.7).
  - El error interno de 11.3, quién crea el pedido de 11.9 y el auxiliar de los bucles de 14.1.
  - Un solo nombre del parámetro, `closedSince` (T:700; CO-N13).
  - `STOCK_QUEUE_POLL_MS` y `EVENT_DISPATCH_POLL_MS` (T:1139; CO-N16).
- **Cambio:** fijar cada punto en su tarea.
- **Pasadas:** IR-M10, CO-N11, CO-N12, CO-N13 y CO-N16.

**A18. Verificaciones más débiles que el spec o contrarias a él. Major.**
- **Archivo:** tasks.
- **Cambios:**
  - 6.4 consulta las tres sesiones con reloj inyectado (SQ:103-104).
  - 14.6 exige disponible igual a 0 (OL:433).
  - 15.1 cuadra las 12 viñetas con su lista de 10.
  - 5.11 usa `APPLIED` cuando otro proceso ya resolvió el comando (SR:275).
- **Pasadas:** IR-M11.

**A19. Tablas de cobertura mal apuntadas. Major.**
- **Archivo:** tasks, tabla de cobertura (T:1285, T:1380, T:1464, T:1465, T:1511) y T:1640-1643.
- **Cambios:**
  - OL «Cancel releases the attempt» pasa a 8.8, porque `cancel` no existe en 8.5.
  - MT «Existing data stays valid» debe correr `stock-migrations.e2e-spec.ts`.
  - OL «Other reservations after freezing» va en una tarea que lo verifique.
  - OL «Crash after claiming…» va en una e2e con cola y barrido.
  - La fila `OrdersModule` suma las tareas 11.2 a 11.5 y 11.7.
  - Las ediciones de propósito de SE y SQ reciben su casilla.
- **Pasadas:** IR-M12.

**A20. Tareas de más de 2 horas para un agente sin memoria. Major.**
- **Archivo:** tasks 5.6, 5.7, 8.5, 8.6, 10.3, 10.5, 12.4, 12.6, 13.2, 2.2, 5.10 y 5.11.
- **Cambio mínimo:**
  - Partir 5.6 en firma y tipos por un lado, adaptador y fake por otro.
  - Partir 5.7 en `RESERVE` por un lado, fake y contrato por otro.
  - Partir 8.5 y 8.6 por reglas.
  - El resto, que el autor lo revise con el mismo criterio. Es una estimación de los revisores, no una medida.
- **Pasadas:** IR-M14.

**A21. El cierre de la app espera el sueño del barrido. Major.**
- **Archivo:** tasks 6.3 (T:564), 6.6, 11.10 y 14.2; design D7 «`SLEEP`».
- **Qué está mal:** ver la sección 3. Con un periodo de 30 s, el `afterAll` supera el plazo de 10 s de los ganchos de Vitest.
- **Cambio:**
  - Opción 1 (recomendada): que el barrido y la conciliación duerman con `SLEEP` interrumpible (un `AbortSignal` que el cierre aborta). Así tampoco tarda 30 s el cierre en producción.
  - Opción 2: un `afterAll` con plazo propio.
- **Pasadas:** IR-M8.

**A22. D9 dice que cada guard evalúa solo su throttler. Nit.**
- **Archivo:** design D:407.
- **Qué está mal:** ver 3(b).
- **Cambio:** escribir el mecanismo de T:1002, es decir, `handleRequest` sobrescrito que devuelve `true` con otro nombre. Nombrar `auth.controller.ts` e `identity.module.ts` como usuarios. Agregar la prueba de que un login no consume el cupo de `cart-issue`.
- **Severidad:** CC la marcó Major. Se toma Nit porque la tarea 13.1 ya trae el mecanismo correcto; el error está solo en el texto.
- **Contradicción listada:** CC-1 («errónea») frente a ZO-C1 («no es hallazgo», porque 13.1 lo resuelve). Las dos son ciertas: la librería evalúa todos los throttlers y la tarea lo corrige. Se resuelve escribiendo el mecanismo en D9.
- **Pasadas:** CC-T1, CC-F1 y ZO-C1.

**A23. Afirmaciones falsas en la tabla y los diagramas de D6. Nit.**
- **Archivos:** design D:246, D:254, D:259 y D:265-290; el escenario OL «Reserving, all lines sold».
- **Cambios:**
  - D:246: «solo desde `CONFIRMING` puede quedar vendida una línea» en lugar de «un pedido solo vence desde `CONFIRMING`».
  - Marcar (h) y (l) como no alcanzables por las rutas.
  - La fila `REJECTED` con «vendida ahora» no se alcanza: listarla en D:259.
  - La regla 1 de `RESERVING` sí ocurre por las rutas (D:319): corregir D:259 y la justificación del escenario OL.
  - Dibujar `CANCELLED`.
- **Severidad:** CO la marcó Major y CR Nit. Se toma Nit: es la justificación de una regla que se prueba igual en el dominio, y no cambia ninguna tarea.
- **Pasadas:** CO-M2 y CR-N3.

**A24. Afirmaciones sobre código que no coinciden con el código. Nit.**
- **Archivos y cambios en design:**
  - D:12: el candado `NS_PROCESS` va antes del `CLAIM` (`adapter:81-86`), no después.
  - D:54: `InventoryModule` exporta hoy todos sus casos de uso, 6 puertos y `CLOCK` (`inventory.module.ts:78-87`). Decir si se recorta o si solo se agregan los dos casos de uso. T:1246 tiene la misma frase.
  - D:366: «una sola forma de esperar» vale solo para las piezas nuevas (`stock-command-processor.ts:11` y `event-dispatcher.ts:18`).
- **Pasadas:** CC-T2, CC-T3, CC-T4, CC-F2, CC-F3, CC-F4, ZO-N6 e IR-N1 (la viñeta de T:1246).

**A25. Dos numeraciones de las reglas de `RESERVING`. Nit.**
- **Archivos:** design D:248-253, D:299 y D:339; OL:158, OL:193 y OL:217.
- **Qué está mal:** un agente que lee «regla 5» en el diseño no la encuentra en OL, que llama «Cuarta» a esa regla.
- **Cambio:** usar la numeración 1 a 6 del diseño en OL.
- **Pasadas:** IZ-N2, SC-N1.

### 4(b) Corregir en el mismo pase porque es barato

**B1. `OrdersModule` no exporta nada. Major.**
- **Archivos:** design D:54 y D:563; tasks 11.9 (T:932).
- **Cambio:** declarar las exportaciones que usará el agente del bloque 2 (`PlaceOrderUseCase`, `ConfirmPaymentUseCase`, `GetOrderUseCase`, `ReadCartUseCase` y las que queden tras la sección 5). Comprobarlas con `Reflect.getMetadata('exports', OrdersModule)`, como en T:617.
- **Pasadas:** IZ-A2 (y la fila de la sección 2 de IZ sobre el bloque 2).

**B2. Sin requisito sobre la forma de la respuesta del pedido ni sobre el formato de errores. Major.**
- **Archivos:** OL (requisito nuevo) y CC:64.
- **Cambio:** un requisito «The order response carries…», con los campos de D:449 y un escenario. Una frase que remita al formato de errores existente: qué propiedad lleva el campo en 422 y qué código va en 404 y 409.
- **Pasadas:** SC-M9 y las filas D:449 y «D11 errores» de SC-§2.

**B3. La actualización de stock sin efecto no tiene escenario. Major.**
- **Archivo:** SR.
- **Cambio:** un escenario con `reserved` incoherente sembrado a mano. El `RELEASE`, `EXPIRE` o `SELL` se reintenta y termina en `PROCESSING_FAILED` sin tocar `reserved`.
- **Pasadas:** SC-M10 y la fila D:96 de SC-§2.

**B4. «Confirmar pago» y «Cancelar» con la primera lectura fallida. Major.**
- **Archivos:** design D:310 y D:317; OL.
- **Qué está mal:** ver 3(g).
- **Cambio:**
  - Opción 1 (recomendada): escribir que si la lectura falla la acción responde error sin cambiar nada y la persona repite. El error es visible.
  - Opción 2: anotar el pago con `claimPayment` sin conciliar y responder 5xx con el pago anotado.
  - Un escenario.
- **Pasadas:** CR-M5.

**B5. El cierre de tarea no manda formatear. Major.**
- **Archivo:** tasks, T:12.
- **Qué está mal:** el hook corre `prettier --check` (`package.json:20`), así que un archivo sin formatear hace rechazar el commit.
- **Cambio:** agregar `pnpm --dir services/api format` antes del commit.
- **Pasadas:** IR-M9.

**B6. La tarea 1.2 no cubre todo CC «How TRUST_PROXY is read». Major.**
- **Archivos:** tasks 1.2 (T:110-121); CC:67-83; design D:408.
- **Cambios:**
  - Agregar las e2e para `true`, una lista con dos direcciones y `loopback`.
  - Decir qué pasa con un prefijo inválido como `10.0.0.0/99`.
  - Alinear «una vez por app» de T:113 con «una vez por proceso» del diseño y del spec.
- **Pasadas:** IR-M6.

**B7. La vuelta atrás y el CHECK de `SELL` no tienen tarea. Major.**
- **Archivos:** design D:627 y D:630-636; tasks 2.1 (T:174) y 15.1.
- **Cambios:**
  - Ampliar 15.1 con el script que cierra las reservas `ACTIVE` y `FROZEN` y con la consulta de pendientes.
  - Agregar a 2.1 el caso de un `SELL` sin `reservation_id`.
- **Pasadas:** IR-M13 y la fila «Plan de migración» de SC-§2.

**B8. Árboles de trabajo paralelos y comandos POSIX. Major.**
- **Archivo:** tasks, T:11, 1.3, 14.9, 15.1, 15.3 y 15.5.
- **Cambio:** decir que cada árbol corre `pnpm install:all` y quién integra. Fijar que las verificaciones corren en `sh` (el de Git, el mismo del hook) y no en PowerShell.
- **Pasadas:** IR-M15.

**B9. Rama inalcanzable en `OrdersRepository.create`. Nit.**
- **Archivos:** design D:394; tasks 11.3 (T:890).
- **Qué está mal:** con el candado `NS_ORDER_IDEMPOTENCY` tomado antes de buscar, ningún `INSERT ... ON CONFLICT` con la misma clave llega sin fila.
- **Cambio:**
  - Opción A (recomendada): conservar el candado y dejar el índice único como red sin rama propia. Si alguna vez dispara, es un 500. Se quita de 11.3 el paso «releer y deshacer».
  - Opción B: insertar primero con `ON CONFLICT` y consumir el código después. Permite una FK en `carts.order_id`, pero obliga a cambiar el conteo del tope.
- **Pasadas:** ZO-N7.

**B10. Estructura de D4. Nit.**
- **Archivo:** design D:130-138.
- **Cambio:** poner la etiqueta «`SweepDueReservationsUseCase`:» junto a su lista numerada y quitar el punto 3, que repite el párrafo.
- **Pasadas:** CO-N4, CR-N11, IZ-N1 y SC-N11 (la viñeta de D:130-138).

**B11. D5 no tiene filas para lo que se escribe sin cambiar de estado. Nit.**
- **Archivo:** design D:175-195.
- **Cambio:** agregar filas para el `SELL` agotado que marca `sale_failed`, para el `EXPIRE` agotado y para el `NOT_DUE` (que con A5 no escribe nada). Limitar `sale_failed` a filas `ACTIVE` y `FROZEN`, o acotar D:175.
- **Pasadas:** CR-N4.

**B12. `smallint` frente a «sin límite de generaciones». Nit.**
- **Archivos:** design D:461, D:136 y D:613.
- **Cambio:** declarar `expire_attempts int` o escribir el límite.
- **Pasadas:** CR-N6.

**B13. Cifras que no cuadran. Nit.**
- **Archivos:** design D:622, D:133 y D:501.
- **Cambios:**
  - D:622: «10 pasadas de 15 s» no vale, porque una pasada llena corre sin esperar. Corregir la cuenta.
  - D:133 excluye las reservas con cualquier `EXPIRE` pendiente y D:501 solo las que tienen el último pendiente. Dejar una sola regla: cualquier pendiente.
- **Pasadas:** CO-N5 y CR-N9 (viñetas 1 y 2).

**B14. Qué motivo de atención manda cuando dos coinciden. Nit.**
- **Archivo:** design D:298, D:305 y D:348-350.
- **Cambio:** una frase sobre el caso «cancelar con pago y después confirmar sobre `CANCELLED`»: manda el último motivo guardado.
- **Pasadas:** CR-N8 (viñeta 2).

**B15. «Diferencias con el roadmap» incompleta. Nit.**
- **Archivo:** design D:645-658.
- **Cambio:** agregar estas filas:
  - La respuesta 202 tras 5 s.
  - Cancelar desde `EXPIRED` y desde `RESERVING`.
  - `EXPIRED` → `PAID`.
  - La purga al emitir, sin temporizador.
- **Pasadas:** IZ-N7 y las filas R:101, R:114 y R:116 de IZ-§2.

**B16. Coherencia de texto en design. Nit.**
- **Archivo:** design.
- **Cambios:**
  - D:263 y D:325: decir que `variantId` y `units` de `release` salen de la línea por `lineNo` (CO-N1, y la fila D:325 de SC-§2).
  - Términos que se usan antes de definirse: pago tardío, abrir un caso, conciliar, «la puerta de 60 s», `stock.applied` y `FieldValidationError` (CO-N3).
  - D:354 dice que `LINE_ALREADY_HELD` no ocurre por las rutas, pero D:238 y D:319 lo describen. Acotar a «sin pago» (CO-N6).
  - D:300: la fila de pago tardío limpia también `attentionReason` (CO-N7).
  - D:421: agregar el 422 por variante entre los casos en que la clienta queda registrada (CO-N8).
  - «menos de 60 s» pasa a «60 s o menos» (CO-N9).
  - D:5 y D:673: «ronda 1» frente a «quinta vuelta» (CO-N10).
  - D:337: la razón de `reservation.released` no se sostiene, porque ninguna rama usa ese aviso (ver C8). Si se mantiene, cambiar la razón.
  - Los seis pasos adivinados del recorrido de CO: escribir que el despachador y la cola corren en el proceso de la API; que el controlador espera en la petición y luego suma `contact`; que con varias variantes el pedido espera todos los `SELL`; que la conciliación de entrada no detecta el vencimiento por hora; que el cierre previo cubre también un `order.placed` nunca entregado; y que el 202 es la respuesta cuando el aviso se pierde.
- **Pasadas:** CO-N1, CO-N3, CO-N6, CO-N7, CO-N8, CO-N9, CO-N10, CO-G1 a CO-G6 y ZO-A5 (la parte de la razón de D:337).

**B17. Texto de tasks. Nit.**
- **Archivo:** tasks.
- **Cambios:**
  - T:501 (5.10) repite una oración (CO-N14).
  - T:936 (11.9) cita la tarea 12.2 donde corresponde la 12.1 (CO-N15).
  - 15.2, 15.4 y 15.5 no figuran en el diseño. Basta una frase en D12 o en el plan de migración (CO-N17).
  - Citas desviadas: T:952 debe ser `:288-289`; T:574 y T:580 deben ser `:61`; T:687 importa solo `createHash`; en 5.1 no existe el caso de SKU bloqueado (IR-N1).
  - T:12: «cerca de 1 minuto» sin medida.
  - T:53: «se comprobó» pasa a «lo verifica el caso de 0.2».
  - 1.1 debe usar los valores del spec (`maybe`, «treinta», «dos», «diez» y el par 120/120).
  - 13.7: «seis rutas» frente a las cinco de OL.
  - 9.5 importa casos de uso de `customers` desde `testing/`: aclarar la excepción.
  - La etiqueta de 4.6 es incorrecta; 6.6 no llama a `resetCatalog`; falta el tipo de retorno de `startApp`.
  - Dejar constancia de que se revisaron los paquetes oficiales de Nest (IR-N2).
- **Pasadas:** CO-N14, CO-N15, CO-N17, IR-N1 e IR-N2.

**B18. Detalles de los specs. Nit.**
- **Archivos:** SR, OL, CC, CR, SQ, SE, MT y PC.
- **Cambios en SR:**
  - SR:47: nombrar `NOT_DUE`, el cierre previo `APPLIED` y la transición de `ACTIVE` a `FROZEN` (SC-N2).
  - SR:214-216: agregar `EXPIRED` y `REJECTED` (SC-N9).
  - Agregar el valor por defecto de `RESERVATION_SWEEPER` y `settlePollMs` (fila D12 de SC-§2).
- **Cambios en OL:**
  - OL:136: definir «evento de estado» (SC-N3).
  - OL:103: «MAY» pasa a «SHALL» (SC-N4).
  - Escenarios que prueban un instrumento de prueba en lugar de una obligación: la convención de clave nueva, encender el despachador y OL:99 (SC-N6).
  - Aclarar qué pruebas son de tiempo real o de control de CI: p95, 7 s y SR:151-152 (SC-N9).
  - OL:729-735: «puerto nuevo» incluye puertos ampliados o movidos (SC-N11 y la fila 10 de SC-§1).
  - OL:116-118: probar también la ausencia de teléfono y nombre.
  - OL:147: definir el orden entre estados terminales de línea.
  - OL:600-601: enumerar `order.cancelled`, `order.rejected`, `order.expired` y `order.attention_required`.
  - Errores que faltan en OL:20-30 (fila de SC-§2).
- **Cambios en CC:** CC:73-79 se parte y fija la IP observada; CC:47 aclara si el máximo de unidades es por línea o total; CC:21 valida `units < 1` y la variante repetida; decir que la IP no se persiste (SC-N5).
- **Cambios en SQ, SE, MT y PC:**
  - Dejar constancia de las debilitaciones: SQ:19, SQ:38 («si la fila existe»), SR:256 y SE:27 (SC-N8).
  - SQ:1, SE:1, WS:1, MT:1 y PC:1 sin `# Spec Delta`.
  - Escribir que MT:4 fija `SALE` como excepción a la regla de generar el código desde el nombre (fila MT de SC-§3).
  - Los propósitos de SE y SQ: tarea explícita al archivar (fila de propósito de SC-§3; ya cubierto en A19).
- **Cambios en el resto:**
  - Duplicados entre specs: dejar una fuente y remitir desde la otra (SC-N7).
  - Obligaciones que solo viven en escenarios: subirlas al texto del requisito (SC-N10).
  - Un `EXPIRE` con 2 unidades solo se inserta a mano: decirlo (SR:16-19).
  - D:616 sobreestima el efecto de `trust proxy` en el inicio de sesión (fila staff-auth de SC-§3).
  - Filas de SC-§2 sin escenario: D:97, D:62, D:103, D:70, D:72, D:142, D:343, D:341, D:297, D:249/354, D:309/618, D:436 y D:419.
- **Pasadas:** SC-N2 a SC-N11, y las filas de SC-§1, SC-§2 y SC-§3 que se nombran.

**B19. Usuarios de piezas cambiadas que el diseño no nombra. Nit.**
- **Archivos:** design «Ubicación» y tasks 1.3, 1.4, 5.6, 0.2 y 15.1.
- **Qué falta nombrar:**
  - Los que importan `CLOCK` y `FakeClock` (CC-U1).
  - Los que importan `NS_ENQUEUE` y `NS_PROCESS` (CC-U2).
  - Los constructores y llamadas a `processNext` y la lectura `processed?.command.status` (CC-U3).
  - `queueStats` y `store.commands` del fake (CC-U4).
  - `enqueue()` y `existing()` como puntos de conversión (CC-U5).
  - Los usuarios del throttler, ya en A22 (CC-U6).
  - El despachador (CC-U7).
  - Las clases de error, que no se rompen (CC-U8).
  - `CATALOG_TABLES` (ya en T:204) y cómo se mezcla `env` con `DB_*` en `startApp` (CC-U9).
  - Los `DEFAULTS` de `env.schema.spec.ts` (CC-U10).
  - `ARCHITECTURE.md` §12 y §17 y `docs/database.dbml` (CC-U11; ya en 15.1 y 15.2).
- **Cambio:** que la tarea que cambia cada pieza nombre a sus usuarios. Sobre todo 1.3 (reloj) y 0.2 (mezcla de `env`).
- **Pasadas:** CC-U1 a CC-U11.

### 4(c) Puede quedar escrito como límite conocido

**C1. Avisos del pedido a inventario que se pierden. Major.**
- **Archivos:** design «Risks / Trade-offs» y D6.
- **Qué está mal:** ver 3(e). Tiene tres caras:
  - (1) Se pierde `order.payment_confirmed`: un pedido pagado termina `EXPIRED` con `SALE_NOT_APPLIED` a los 15 min, el pago anotado, el caso abierto y el par liberado.
  - (2) Se pierde el `release` de un `order.cancelled`, `order.expired` o `order.rejected`: el par queda retenido hasta su TTL, hasta 30 min `ACTIVE` o 15 min `FROZEN`, sin verse en `overdueReservations` hasta pasado el vencimiento.
  - (3) Un `order.placed` que el Gerente reintenta después del cierre aparta un par bajo un pedido cerrado hasta el TTL.
- **Advertencia:** las caras 1 y 2 necesitan un solo fallo, una caída de la base de unos 8 s, no varios. No cumplen el criterio de este grupo. Quedan aquí solo si el dueño acepta por escrito que la palanca es manual: el Gerente reintenta la entrega en revisión antes de 15 min (cara 1) o antes del TTL (cara 2). La frase de operación va en A11.
- **Opción automática para la cara 1**, si el dueño no la acepta: la conciliación periódica vuelve a pedir la venta de un pedido `CONFIRMING` cuyas líneas no vendidas siguen todas `FROZEN` desde hace más de 60 s. La clave `SELL:<reserva>` la hace idempotente. Choca con D:315 y con OL:376, OL:380 y OL:384 («un solo `order.payment_confirmed`»), y con OL:136 (ningún evento de estado sin cambio de estado). Haría falta un evento nuevo de reenvío o relajar esas frases.
- **Opción automática para la cara 2:** que la conciliación de pedidos cerrados publique `release` de las reservas leídas `ACTIVE` o `FROZEN`. Choca con el recorte de la conciliación de cerrados (sección 5).
- **Frase para «Risks / Trade-offs»:** «[Aviso del pedido a inventario perdido] Si una entrega de `order.payment_confirmed`, `order.cancelled`, `order.expired` u `order.rejected` queda en «necesita revisión», nada la repite sola: con un solo fallo de unos 8 s, un pedido pagado queda `EXPIRED` con `SALE_NOT_APPLIED` al terminar el congelamiento (15 min) con el pago anotado y el caso abierto, y un pedido cerrado retiene su par hasta el vencimiento de la reserva (hasta 30 min). → El Gerente reintenta la entrega desde el estado de la cola antes de esos plazos. El dueño acepta este límite para el bloque 1.»
- **Contradicción listada:** ZO-A7 propone quitar la conciliación de cerrados; ZO-B2 y CR-M3 proponen usarla para reenviar `release`. Este informe recomienda la primera y deja C1 como límite (sección 5).
- **Pasadas:** ZO-B1, ZO-B2 (secuencias 1 y 2) y CR-M3.

**C2. Un `SELL` agotado cierra el pedido pagado y libera su par. Major.**
- **Archivos:** design «Risks / Trade-offs» y D:101.
- **Qué está mal:** ver 3(f). Basta un fallo transitorio, así que tampoco cumple el criterio de varios fallos. No hay arreglo barato: reintentar el `SELL` exigiría una clave con generación y una regla más en `CONFIRMING`.
- **Frase para «Risks / Trade-offs»:** «[Venta agotada] Un solo fallo transitorio de unos 8 s en el carril agota los reintentos de un `SELL`. El pedido pasa a `EXPIRED` con `SALE_NOT_APPLIED`, el par congelado se libera aunque falten minutos de congelamiento, y el pago queda anotado con el caso abierto. Si `RELEASE` también se agota, el pago tardío choca con `LINE_ALREADY_HELD` y el pedido queda `EXPIRED` con `STOCK_PROCESSING_FAILED` hasta el fin del congelamiento. → La persona confirma el pago tardío; si otra clienta se llevó el par entretanto, se devuelve el pago. El dueño acepta este límite para el bloque 1.»
- **Pasadas:** CR-M4 y ZO-B2 (secuencia 3).

**C3. `CONFIRMING` solo sale por la conciliación y el reloj. Nit.**
- **Archivo:** design D:610.
- **Frase a agregar en D:610:** «Con la cola detenida, o con un `EXPIRE` que falla de forma persistente, un pedido `CONFIRMING` sigue en ese estado más de 15 min y cuenta para el tope; no tiene acción humana, porque cancelar da 409.»
- **Pasadas:** CR-N2 (resto).

**C4. El congelamiento puede acortar la reserva o empezar casi agotado. Nit.**
- **Archivo:** design «Risks / Trade-offs», D3.
- **Frase:** «Congelar fija `frozen_until = ahora + 900 s` aunque al TTL le queden más minutos, y una confirmación repetida tras una caída no mueve el plazo: puede entrar en `CONFIRMING` con segundos de congelamiento y terminar en `SALE_NOT_APPLIED`. Se acepta: la venta suele tardar segundos.»
- **Pasadas:** CR-N7, CR-N10 (viñeta de L111) y la fila D:111 de SC-§2.

**C5. Sin aviso tras una caída en «Confirmar pago». Nit.**
- **Archivo:** design «Risks / Trade-offs».
- **Frase:** «Si el proceso cae después de anotar el pago, el pedido queda `RESERVED` con el pago anotado y sin `order.attention_required` hasta que vence (hasta 30 min). Hay rastro en la fila, pero el tablero no lo ve en ese lapso.»
- **Pasadas:** CR-N8 (viñeta 1).

**C6. Escala de la conciliación periódica. Nit.**
- **Archivo:** design «Risks / Trade-offs», D:622.
- **Frase:** «Con más de unos 3000 pedidos abiertos, una vuelta completa no cabe en la ventana de 900 s de los cerrados. El índice parcial `WHERE status <> 'PAID'` recorre también la historia de cerrados. Se revisa al pasar de ese volumen.»
- Si se acepta el corte de la conciliación de cerrados (sección 5), se omite la frase sobre la ventana de 900 s y sobre el índice parcial; basta escribir que una vuelta completa sobre los abiertos toma N/100 pasadas.
- **Pasadas:** CR-N9 (viñetas 3 y 4) e IZ-N4.

**C7. Piezas que la puerta no mide y que se agregaron para cerrar huecos. Major.**
- **Archivos:** design y tasks, según la sección 5.
- **Qué es:** una pregunta de alcance; la recomendación está en la sección 5.
- **Frase para «Para los changes siguientes»:** «`sales-agent`: `ListOpenOrdersByCustomerUseCase` y `findOpenByCustomer`, si el agente los necesita», más las demás piezas que se recorten.
- **Pasadas:** ZO-A1, ZO-A2, ZO-A3, ZO-A6, ZO-A7, ZO-A8 y ZO-C5.

**C8. Contacto, rama de Despacho y `reservation.released`. Major.**
- **Archivos:** design D:376, D:432, D:436, D:522, D:640 y D:337.
- **Recomendación:**
  - Mantener `GetOrderContactUseCase` y `FindCustomerUseCase`: la respuesta HTTP del personal lleva el contacto (D:449), y el negocio cierra ventas por llamada.
  - Mantener la rama de Despacho de solo `PAID`: es la decisión P5, ya escrita y barata.
  - `reservation.released` se puede dejar como aviso: no cuesta reglas nuevas, porque conciliar con cualquier aviso es lo mismo. Hay que corregir su razón (B16).
- **Frase para «Para los changes siguientes»:** «`admin-orders-crm`: qué ve Despacho además de `PAID` reabre `GetOrderUseCase` (`onlyPaid`)».
- **Pasadas:** ZO-A4 y ZO-A5.

**C9. Piezas pequeñas para bloques siguientes. Nit.**
- **Archivos:** design D:337, D:362, D:406, D:408 y D:217.
- **Recomendación:** mantenerlas; cada una es barata y ya tiene tarea.
  - `order.reserved` y `order.paid`: los usarán los bloques 2 y 4.
  - `maxWaitMs`.
  - `CartCodeUnavailableError` con su reintento.
  - `parseTrustProxy`.
  - `reconcileWithoutRead`: sin ella, un fallo persistente de lectura deja un `RESERVING` para siempre.
- **Frase para «Para los changes siguientes»:** «`sales-agent`: `maxWaitMs` y `order.reserved` se fijaron aquí sin consumidor; si el agente no los usa, se pueden quitar.»
- **Pasadas:** ZO-N1, ZO-N2, ZO-N3, ZO-N4 y ZO-N5.

**C10. Detalle de implementación en el diseño. Nit.**
- **Archivo:** design D:20, D:142, D:221-229, D:364, D:375 y D:394.
- **Cambio:** moverlo a tareas cuando se toque esa sección. No bloquea. Es el N9 de la ronda 1, sin resolver.
- **Pasadas:** IZ-N6, ZO-N8.

**C11. Notas para los bloques siguientes. Nit.**
- **Archivo:** design «Para los changes siguientes».
- **Frases a agregar:**
  - «`whatsapp-channel`: guardar de qué conversación salió un pedido.»
  - «`shop-storefront-v2` y `production-deploy`: reenviar `X-Forwarded-For` y fijar `TRUST_PROXY`.»
  - «`admin-orders-crm`: el congelamiento manual de 24 h cambia dos reglas de D3: `freezeAll` toma su plazo solo de `RESERVATION_SETTINGS`, y una `FROZEN` vigente no mueve su plazo. También agrega la consulta de listado.»
- **Pasadas:** IZ-X2, IZ-X3 e IZ-X4.

## 5. La tensión entre el zoom-out y las demás pasadas

Ninguna de las seis piezas protege la primera promesa de la demo, «una reserva que nunca vende dos veces el mismo par». Esa promesa descansa en cuatro cosas:
- el índice único `stock_reservations (holder_ref, line_no) WHERE status IN ('ACTIVE','FROZEN','SOLD')` (D:99 y D:463);
- la clave `SELL:<reserva>` (D:72);
- `SOLD` como estado final (D:175);
- el bloqueo de fila de `OrdersRepository.modify` (D:323).

A eso se suma la condición de cada `UPDATE` de stock (D:74-76). Por eso recortar las piezas que no son decisiones firmes no reabre la doble venta. Lo que sí pueden reabrir es la pérdida de un pago o un par retenido.

| Pieza | Qué protege | Qué reabre quitarla | Recomendación |
|---|---|---|---|
| Congelamiento interno de 900 s (`FROZEN`) | Que una venta de varias líneas no pierda una línea contra un `EXPIRE` en el segundo entre confirmar y vender. Detecta al confirmar una reserva vencida que el barrido aún no procesó. Pone un límite de 15 min a `CONFIRMING`. | Es una decisión firme y no se evalúa quitarla. Sin ella, `CONFIRMING` duraría hasta el TTL restante (30 min) y la carrera «`EXPIRE` antes que `SELL`» terminaría en `SALE_NOT_APPLIED` más a menudo. | **Mantener y simplificar.** Que `NOT_DUE` no escriba (A5). Una sola regla de reloj (A6). Escribir que puede acortar la reserva (C4). Cambiar la razón de D:109, que mide una ventana de cerca de 1 s, por la que se sostiene: el límite de `CONFIRMING` y la detección de la vencida sin barrer. |
| Clave de idempotencia obligatoria | Que un reintento tras un 202 o un corte, del personal o del agente, no cree un pedido doble. | Es una decisión firme. Sin ella vuelve el pedido doble de una línea, que el tope no frena. | **Mantener y simplificar.** Quitar la rama inalcanzable de `ON CONFLICT` con relectura (B9, opción A). El candado es el mecanismo y el índice único es la red. |
| Lista de pedidos abiertos (`ListOpenOrdersByCustomerUseCase` y `findOpenByCustomer`) | Nada del bloque 1. El tope cuenta con SQL dentro de `create` (D:395). | Nada: la usaría el agente del bloque 2. | **Cortar.** Se quitan D:377 y la mitad de D:378, D:512, D:562, la tarea 10.7, su caso de contrato y el escenario OL «Open orders only» (OL:116-118). Queda anotada en «Para los changes siguientes» (C7). |
| Conciliación periódica de pedidos cerrados (`closedWatchSeconds` e `IDX_orders_reconcile`) | Que una venta aplicada después del cierre, con su aviso perdido, deje `SALE_AFTER_CLOSE`. | Poco. El único camino a una venta después del cierre pasa por `CONFIRMING` → `EXPIRED`, y esa transición ya abre el caso `SALE_NOT_APPLIED` con el pago anotado (D:257). Un `CANCELLED` posterior guarda `CANCELLED_WITH_PAYMENT`. El caso de pago siempre queda abierto; solo se pierde la precisión del motivo hasta que el Gerente reintente la entrega. | **Cortar.** Se conserva el recorrido de abiertos y el plazo de `RESERVING`. Se quitan D:343 (los cerrados), `closedWatchSeconds` (D:493), el filtro por `status_since` (D:516), el índice parcial (D:467) y los escenarios OL:477-483 (y con ellos A7.3). D:321 y D:621 pasan a decir que la venta posterior al cierre se detecta al reintentar la entrega. Esto deja C1, cara 2, como límite y no como regla. |
| Generaciones de `EXPIRE` | Que un `EXPIRE` agotado no deje el par retenido para siempre. Con una clave fija, no se podría encolar otro (ronda 1, M2). | Retención permanente tras un solo fallo de unos 7,5 s en el carril. | **Mantener y simplificar.** Una espera uniforme (por ejemplo 60 s entre generaciones) en lugar de 3 inmediatas y 600 s desde la 4. Así se quitan los casos de contrato de 599 y 600 s y la columna se vuelve más simple (`int`, B12). `NOT_DUE` no escribe y `failed()` compara la época (A5). |
| `SELL` sin fila (`holder_ref` y `line_no` obligatorios en `SELL`; `sale_rejected` con `status: null`) | Que un `SELL` sobre una reserva inexistente avise al pedido. | Nada por las rutas: en `CONFIRMING` la fila siempre existe, porque se congeló (D:101). Solo una fila borrada a mano dejaría el pedido `CONFIRMING`. | **Cortar.** Un `SELL` sin fila responde `NOT_APPLICABLE` sin publicar. `holder_ref` y `line_no` se exigen solo en `RESERVE`. Se simplifica el CHECK (D:62, D:460 y la tarea 2.1). Se quitan la fila de D:191, el «sin fila» de D:93, la frase de D:103 y su caso de contrato (D:593). Riesgo a escribir: «un `SELL` sobre una reserva borrada a mano solo deja el comando `REJECTED`». |

El conjunto más pequeño que cumple la promesa de la demo y no pierde un pago en silencio tiene dos partes:
- **Se mantienen:** el congelamiento y la clave obligatoria (simplificados), las generaciones (simplificadas) y la conciliación de abiertos con el plazo de `RESERVING`.
- **Se cortan:** la lista de abiertos, la conciliación de cerrados y la rama del `SELL` sin fila.

Los cortes se hacen en el mismo pase de corrección. Si el dueño prefiere no tocar más texto, mantener las tres piezas no rompe nada: solo cuesta tareas.

## 6. Estado de los puntos de la ronda 1

La etapa 8 informó 41 resueltos, 3 parciales (M17, M21 y M24) y 0 sin resolver. Las demás pasadas de esta ronda corrigen ese recuento:

| Punto | Etapa 8 | Corregido | Por qué |
|---|---|---|---|
| B5 (soporte de e2e) | resuelto | parcial | `startApp({ env })` existe, pero el camino con TTL 1 no arranca (A1). |
| B7 (e2e de `trust proxy`) | resuelto | parcial | Faltan casos de CC «How TRUST_PROXY is read» y hay una divergencia «por app / por proceso» (B6). |
| M2 (`EXPIRE` agotado y barrido) | resuelto | parcial | Generaciones contaminadas tras congelar, y una clave existente que puede repetirse (A5). |
| M11 (candado, `TRUST_PROXY`, throttler) | resuelto | parcial | D9 describe mal el throttler (A22). |
| M17 (lo que necesita el agente) | parcial | parcial | `OrdersModule` no exporta nada (B1). |
| M21 (comportamiento sin spec) | parcial | parcial | SC encontró la respuesta del pedido y la actualización sin efecto sin escenario (B2 y B3). |
| M22 (MODIFIED de specs vigentes) | resuelto en estructura | resuelto | SC comprobó los nombres idénticos y que no se pierde ningún escenario vigente. |
| M24 (debilitación en SQ) | parcial | parcial | Debilitaciones sin nota (SC-N8) y conflicto de idempotencia (A9). |
| M26 (redacción no comprobable) | resuelto en OL | parcial | Un «MAY» no verificable (SC-N4) y escenarios de CC sin observable (SC-N5). |
| M28 (tareas grandes) | resuelto con un Nit | parcial | 12 tareas estimadas en más de 2 h (A20). |
| M34 (piezas sin tarea) | resuelto | parcial | La vuelta atrás y el caso de `SELL` del CHECK sin tarea (B7). |
| M35 (verificaciones que no fallan) | resuelto | parcial | 4.6 y 11.10 no pueden fallar, o fallan (A3 y A12). |

**Resultado: de los 7 Blocker y 37 Major de la ronda 1, 33 resueltos, 11 parciales y 0 sin resolver.**
- Parciales: B5, B7, M2, M11, M17, M21, M24, M26, M28, M34 y M35.
- Los demás quedan resueltos como dice la etapa 8: B1 a B4, B6, M1, M3 a M10, M12 a M16, M18 a M20, M22, M23, M25, M27 y M29 a M33, M36 y M37. B6, M3, M4, M14 y M18 se descartaron con la razón escrita en el diseño.
- M29 (dependencias hacia adelante) sigue resuelto: no hay ninguna hacia adelante. Las dependencias que faltan son un hallazgo nuevo (A15).
- Los 17 Nit de la ronda 1 no los evaluó ninguna pasada, salvo N9 (detalle de implementación en el diseño), que sigue sin resolver (C10).

## 7. Matriz de trazabilidad

Cada hallazgo crudo de esta ronda está asignado a un ítem. «Sin acción» marca filas informativas sin defecto.

### ZO (zoom_out_report.md)

| Id | Hallazgo | Ítem |
|---|---|---|
| ZO-A1 | `FROZEN` completo, fuera de la puerta | C7 y sección 5; la propuesta de corte, sección 8 |
| ZO-A2 | `Idempotency-Key` obligatoria | C7, sección 5 y B9; la propuesta de corte, sección 8 |
| ZO-A3 | `ListOpenOrdersByCustomerUseCase` | C7 y sección 5 |
| ZO-A4 | Contacto y rama de Despacho | C8 |
| ZO-A5 | `reservation.released` | C8 y B16 |
| ZO-A6 | Generaciones de `EXPIRE` | C7, sección 5 y A5 |
| ZO-A7 | Conciliación de cerrados | C7, sección 5 y C1 (contradicción) |
| ZO-A8 | `SELL` sin fila | C7 y sección 5 |
| ZO-N1 | `order.reserved` y `order.paid` | C9 |
| ZO-N2 | `maxWaitMs` | C9 |
| ZO-N3 | `CartCodeUnavailableError` y reintento | C9 |
| ZO-N4 | `parseTrustProxy` y el aviso | C9 |
| ZO-N5 | `reconcileWithoutRead` | C9 |
| ZO-N6 | Token `SLEEP` y `sleep` locales | A24 |
| ZO-N7 | Código muerto en `create` | B9 |
| ZO-N8 | Altitud del diseño | C10 |
| ZO-B1 | `CONFIRMING` atascado sin venta | C1 y A11 |
| ZO-B2 sec. 1 | Cancelación con entrega fallida | C1 |
| ZO-B2 sec. 2 | `order.placed` tardío tras el cierre | C1 |
| ZO-B2 sec. 3 | `SELL` y `RELEASE` agotados | C2 |
| ZO-B3 | `failed()` que lanza | A4 |
| ZO-B4 | No hay doble venta | Sin acción (confirma la sección 5) |
| ZO-C1 | Throttler resuelto en 13.1 | A22 (contradicción con CC-1) |
| ZO-C2 | Pool coherente | Sin acción |
| ZO-C3 | Sin otra contradicción con el roadmap | Sin acción |
| ZO-C4 | Razones que se sostienen | Sin acción |
| ZO-C5 | Decidir en bloque `FROZEN`, cerrados y B.2 | Sección 5 y C1 |

### CO (comprehension_report.md)

| Id | Hallazgo | Ítem |
|---|---|---|
| CO-B1 | TTL 1 imposible | A1 |
| CO-M1 | Puerta de 60 s con TTL 1 en carrera | A1 |
| CO-M2 | «Solo vence desde `CONFIRMING`» | A23 |
| CO-M3 | Ids nuevos de `startAttempt` | A10 |
| CO-N1 | Datos de `release` sin origen | B16 |
| CO-N2 | `expire_attempts` tras congelar | A5 |
| CO-N3 | Términos antes de definirse | B16 |
| CO-N4 | Estructura de D4 | B10 |
| CO-N5 | «10 pasadas de 15 s» | B13 |
| CO-N6 | `LINE_ALREADY_HELD` alcanzable | B16 |
| CO-N7 | Pago tardío y `attentionReason` | B16 |
| CO-N8 | Clienta registrada tras un 422 | B16 |
| CO-N9 | «Menos de 60 s» frente a «60 s o menos» | B16 |
| CO-N10 | «ronda 1» frente a «quinta vuelta» | B16 |
| CO-N11 | «Ocho casos» y se listan seis | A17 |
| CO-N12 | «(ver informe)» y campos de 10.8 | A17 |
| CO-N13 | `expiredSince` frente a `closedSince` | A17 |
| CO-N14 | Oración duplicada en 5.10 | B17 |
| CO-N15 | Tarea citada equivocada en 11.9 | B17 |
| CO-N16 | Nombres que el diseño no define | A17 |
| CO-N17 | Tareas de documentación sin mención en el diseño | B17 |
| CO-G1 a CO-G6 | Seis pasos adivinados del recorrido | B16 |
| CO, recorridos | Descripción del sistema y de los 5 recorridos | Sin acción |

### CR (critic_report.md)

| Id | Hallazgo | Ítem |
|---|---|---|
| CR-B1 | La e2e de la puerta no arranca | A1 |
| CR-M1 | `NOT_DUE` o fallo tardío contaminan la generación | A5 |
| CR-M2 | `failed()` que lanza frena la cola | A4 |
| CR-M3 | Avisos del pedido a inventario sin reparación | C1; parte de texto en A11 |
| CR-M4 | `SELL` agotado | C2 |
| CR-M5 | Lectura fallida en confirmar y cancelar | B4 |
| CR-M6 | Reloj del congelamiento y orden del paso 4 | A6 |
| CR-N1 | Paso 4 sin guarda de «mismas reservas» | A6 |
| CR-N2 | `CONFIRMING` sale solo por la conciliación y el reloj | A11 (L113) y C3 |
| CR-N3 | Imprecisiones de la tabla y los diagramas de D6 | A23 |
| CR-N4 | D5 sin filas de escritura sin cambio de estado | B11 |
| CR-N5 | «Su `SELL` se encoló antes» | A11 |
| CR-N6 | `smallint` | B12 |
| CR-N7 | Reconfirmar con el congelamiento casi agotado | C4 |
| CR-N8 viñeta 1 | Silencio tras una caída | C5 |
| CR-N8 viñeta 2 | Motivos superpuestos | B14 |
| CR-N9 viñetas 1 y 2 | Cifras, L133 frente a L501 | B13 |
| CR-N9 viñetas 3 y 4 | Ventana de cerrados e índice | C6 |
| CR-N10 | Calibración de L321, L140 y L142 | A11 |
| CR-N10 (L111) | El congelamiento acorta la reserva | C4 |
| CR-N11 | Lista huérfana de D:130-133 | B10 |
| CR, «Lo que aguanta» y recorrido de máquinas | Sin doble venta, tablas completas | Sin acción |
| CR, fronteras de transacción | Lista de fronteras | Sin acción (las que fallan ya están en A4, C1 y C5) |
| CR, hecho de `reject_reason` | `varchar(40)` sin CHECK | Sin acción |

### IZ (intermediate_zoom_out_report.md)

| Id | Hallazgo | Ítem |
|---|---|---|
| IZ, tabla B1-B7 y M1-M37 | Estado de la ronda 1 | Sección 6 |
| IZ-§2 R:98, R:100, R:102, R:103, R:108, R:109 y R:115 | Construidos como dice el roadmap | Sin acción |
| IZ-§2 R:99, R:104, R:110, R:111, R:112 y R:113 | Construidos distinto, con la razón dicha | Sin acción |
| IZ-§2 R:101 | La purga no figura en «Diferencias» | B15 |
| IZ-§2 R:114 | Omite el 202 | B15 |
| IZ-§2 R:116 | Transiciones agregadas sin decirlo | B15 |
| IZ-§2, puerta, punto de 60 s | No se puede medir | A1 |
| IZ-§2, demás puntos de la puerta | Medibles | Sin acción |
| IZ-X1 | Bloque 2, agente: exportaciones | B1 |
| IZ-X2 | Bloque 2, canal: conversación de origen | C11 |
| IZ-X3 | Bloque 3: `TRUST_PROXY` | C11 |
| IZ-X4 | Bloque 4: `freezeAll`, plazo y listado | C11 |
| IZ-A1 | TTL 1 | A1 |
| IZ-A2 | `OrdersModule` no exporta | B1 |
| IZ-N1 | Encabezado cortado | B10 |
| IZ-N2 | Dos numeraciones | A25 |
| IZ-N3 | 11.10 no fija el plazo | A3 |
| IZ-N4 | El índice no sirve a `findForReconciliation` | C6 |
| IZ-N5 | `NOT_DUE` sin justificación | A5 (contradicción) |
| IZ-N6 | Detalle de implementación en el diseño | C10 |
| IZ-N7 | «Diferencias» incompleta | B15 |
| IZ-§4 | Comprobaciones de código | Sin acción |

### IR (implementation_readiness_report.md)

| Id | Hallazgo | Ítem |
|---|---|---|
| IR-B1 | TTL 1 | A1 |
| IR-B2 | 4.6 no puede fallar | A12 |
| IR-B3 | 11.2 falla | A2 |
| IR-B4 | 11.10 no puede fallar | A3 |
| IR-M1 | Funciones de más de 25 líneas | A13 |
| IR-M2 | Reinicio de `expire_attempts` y sentencia de 5.3 | A5 |
| IR-M3 | `ACTIVE` frente a `VALID` | A14 |
| IR-M4, las 7 viñetas | Dependencias | A15 |
| IR-M5 | Archivos sin listar | A16 |
| IR-M6 | `TRUST_PROXY` en 1.2 | B6 |
| IR-M7 | TTL 1 en carrera | A1 |
| IR-M8 | El cierre espera el sueño | A21 |
| IR-M9 | `prettier` | B5 |
| IR-M10, las 12 viñetas | Decisiones al implementador | A17 |
| IR-M11, las 4 viñetas | Verificaciones más débiles que el spec | A18 |
| IR-M12, las 7 viñetas | Cobertura mal apuntada | A19 |
| IR-M13 | Vuelta atrás y CHECK de `SELL` | B7 |
| IR-M14 | Tareas de más de 2 h | A20 |
| IR-M15 | Árboles paralelos y shell | B8 |
| IR-N1, viñeta de D1/T:1246 | Exportaciones de `inventory` | A24 |
| IR-N1, demás viñetas | Citas desviadas | B17 |
| IR-N2, viñeta de atribución | `Co-Authored-By` | Sección 8 |
| IR-N2, demás viñetas | Texto y estilo | B17 |
| IR, tabla de tareas | Resumen de fallos por tarea | Sin acción (deriva de los anteriores) |

### CC (code_claims_report.md)

| Id | Hallazgo | Ítem |
|---|---|---|
| CC-T1 / CC-F1 | D9, throttler | A22 |
| CC-T2 / CC-F2 | Orden del candado y el `CLAIM` | A24 |
| CC-T3 / CC-F3 | Exportaciones de `InventoryModule` | A24 |
| CC-T4 / CC-F4 | Una sola forma de esperar | A24 |
| CC-T5 | `test:e2e` sin `--`, no comprobado | Sección 8 |
| CC-T6 | `connectTimeoutMS`, no comprobado | Sección 8 |
| CC-T7 | Regla del propósito de un delta, no comprobada | Sección 8 |
| CC-L | Regla de 25 líneas | A13 |
| CC, capas | Ninguna pieza viola las capas | Sin acción |
| CC-U1 a CC-U5 y CC-U7 a CC-U11 | Usuarios no nombrados | B19 |
| CC-U6 | Usuarios del throttler | A22 y B19 |
| CC, recuento de afirmaciones | Unas 85 confirmadas | Sin acción |

### SC (specs_consistency_report.md)

| Id | Hallazgo | Ítem |
|---|---|---|
| SC-§1, fila 1 | Salvedad de titulares | A7 |
| SC-§1, fila 2 | No ejecutable | A1 |
| SC-§1, filas 3 a 9 | Cubiertos | Sin acción |
| SC-§1, fila 10 | «Puerto nuevo» | B18 |
| SC-§2 D:96 | Actualización de stock sin efecto | B3 |
| SC-§2 D:114 | Congelar reinicia el contador | A5 |
| SC-§2 D:111 | Congelar acorta la reserva | C4 |
| SC-§2 D:313 | Estado cambiado en el paso 4 | A6 |
| SC-§2 D:449 y «D11 errores» | Respuesta y errores | B2 |
| SC-§2 D:325/263 | Forma de `release` | B16 |
| SC-§2, plan de migración | Vuelta atrás y `down` | B7 |
| SC-§2 D12 | Valores por defecto y regla cruzada | B18 y A1 |
| SC-§2 D:97, D:62, D:103, D:70, D:72, D:142, D:343, D:341, D:297, D:249/354, D:309/618, D:436, OL:20-30 y D:419 | Comportamiento sin escenario | B18 |
| SC-§2, «Cubiertas completas» | Cobertura | Sin acción |
| SC-§3, recortes deliberados | Lista de recortes; SE:27 | B18 (SC-N8) |
| SC-§3 SQ idempotencia | Dos reglas | A9 |
| SC-§3, propósitos | Purpose de SE y SQ | B18 y A19 |
| SC-§3 MT:10 | `SALE` no derivado | B18 |
| SC-§3 shop-catalog y shop-inquiry | Documentado | Sin acción |
| SC-§3 staff-auth | D:616 sobreestima | B18 |
| SC-§3, demás vigentes | Siguen ciertos | Sin acción |
| SC-B1 | TTL 1 | A1 |
| SC-M1 | Venta tras la venta fallida | A7 |
| SC-M2 | Generación 0 frente a 1, y reloj | A5 y A6 |
| SC-M3 | Tiempo real y espera simulada | A7 |
| SC-M4 | Idempotencia | A9 |
| SC-M5 | «Sale not applied» | A7 |
| SC-M6 | Venta tras cancelar | A7 |
| SC-M7 | OL:311 | A8 |
| SC-M8 | Titulares no declarados | A7 |
| SC-M9 | Forma de la respuesta | B2 |
| SC-M10 | Stock sin efecto | B3 |
| SC-M11 | OL:121 | A8 |
| SC-N1 | Numeración | A25 |
| SC-N2 a SC-N10 | Detalles de specs | B18 |
| SC-N11, viñeta de D:130-138 | Lista interrumpida | B10 |
| SC-N11, demás viñetas | Detalles | B18 |

## 8. Hallazgos equivocados o que no aplican

- **ZO-A1, leído como «quitar el congelamiento», y ZO-A2, leído como «quitar la clave obligatoria».** No aplican: las dos son decisiones firmes del dueño. Se conservan sus observaciones sobre cómo están diseñadas: la razón débil de D:109, que congelar acorta la reserva (C4) y la rama inalcanzable (B9).
- **IZ, recuento de la ronda 1 (41 resueltos, 3 parciales).** Optimista. La sección 6 lo corrige con lo que hallaron las demás pasadas: 33 resueltos y 11 parciales.
- **IR-B2 como Blocker, y CO-M2 y CC-1 como Major.** Las severidades se cambiaron con la razón escrita en cada ítem:
  - IR-B2 pasa a Major (A12): no impide cerrar la tarea.
  - CO-M2 y CC-1 pasan a Nit (A23 y A22): el error es solo de justificación o de texto, y la tarea correspondiente ya está bien.
  - IR-B4 se mantiene Blocker (A3).
- **IR-N2, la viñeta de atribución** («Sin Co-Authored-By… lo opuesto de la atribución que pide el entorno»). No aplica. La regla registrada del dueño es no poner `Co-Authored-By` ni enlaces de sesión en commits ni PR, y T:12 la sigue. No hay nada que decidir.
- **IR-M2, la parte de «riesgo de repetir una clave y retener el par».** Es correcta, pero solo con la hora tomada al empezar la petición y un `EXPIRE` agotado (sección 3(d)). Se mantiene dentro de A5. Desaparece con A5 y A6.
- **ZO-N4** («Express ya acepta número, booleano, cadena o lista»). Solo verificado en parte. Express acepta esos valores, pero el diseño pide además que una entrada inválida impida arrancar (D:487), y eso necesita una validación propia o una prueba de que `proxy-addr` lanza al compilar. No se comprobó. Queda como pregunta de alcance en C9.
- **CC-T5, CC-T6 y CC-T7.** Son afirmaciones no comprobadas, no hallazgos: `test:e2e` sin `--`, el `connectTimeoutMS` por defecto y la regla de OpenSpec sobre el propósito de un delta. No generan acción. Si alguna resulta falsa al implementar, la tarea correspondiente lo mostrará.
- **CR, `egm-style`.** Entregó una revisión de contenido en lugar de una de redacción. No es un hallazgo equivocado, pero significa que esta ronda no tuvo una pasada de estilo sobre `design.md`. Los Nit de redacción de B16 vienen de CO y de CR.
