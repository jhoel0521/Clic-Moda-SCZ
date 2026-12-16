# Goldfish Review Report

**Target:** `J:\www\Clic Moda SCZ\openspec\changes\orders-reservations\tasks.md` (DetailedRange, líneas 1-1643; 16 grupos, 103 tareas y dos tablas de cobertura)

Etapa 9 (prueba de prontitud de implementación), ronda 2. Todas las referencias "l.N" son líneas de `tasks.md`, salvo que se nombre otro archivo.

## Veredicto

No está listo para ejecutarse con agentes de bajo costo. Hay 1 bloqueo de diseño que ninguna tarea puede resolver, varias verificaciones que no pueden fallar o fallarían al correrlas, y riesgo real de que el hook rechace commits por la regla de 25 líneas. La cobertura de escenarios por nombre está completa (unos 301 escenarios, ninguno sin tarea, salvo el desfase de OL "Cancel releases the attempt").

## Reviewer Status

| Reviewer | Status | Archivos leídos |
| --- | --- | --- |
| `egm-implementation-readiness` | completed | Completos: tasks.md, design.md, `.oxlintrc.json`, `.husky/pre-commit`, `openspec/config.yaml`, `package.json` (raíz y API), `services/api/AGENTS.md`. Parciales: `ARCHITECTURE.md` (l.103-173 y títulos); de los 9 specs solo los títulos de escenarios y el texto de 7 escenarios de order-lifecycle. No leídos: `proposal.md` y el cuerpo de los 9 specs. Más el código citado en su sección 7. |
| `egm-codebase-details` | completed | Completos: tasks.md, design.md, proposal.md, los 9 specs, `services/api/AGENTS.md`, `.oxlintrc.json`, `.husky/pre-commit`, `openspec/config.yaml`, `package.json` (raíz y API). Parcial: `ARCHITECTURE.md` (§1-3, §6-8, §11-13, §17 y títulos). Más unos 60 archivos de código, soporte de pruebas, migraciones y `docs/database.dbml`. Ninguno ilegible. |
| `egm-style` | completed | Todos los archivos de GoldfishContext completos (incluidos los 9 specs, proposal, ARCHITECTURE y AGENTS) más unos 40 archivos de código. Ninguno ilegible. |

Nota de confianza: los hallazgos de `egm-implementation-readiness` que dependen del cuerpo de los specs o de `proposal.md` (que no leyó) son de confianza baja si solo los plantea ese revisor. En este informe eso afecta solo a la parte de cobertura "por nombre" de ese revisor; los hallazgos de cobertura que se mantienen aquí fueron confirmados por `egm-codebase-details` o `egm-style`, que sí leyeron los specs. Hallazgo marcado como "(confianza baja)" abajo cuando aplica.

## Prioritized Findings (Blockers -> Major -> Nits)

### B1. `RESERVATION_TTL_SECONDS='1'` impide arrancar la API - Severity: Blocker
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`
* **Affected Scope:** 1.1 (l.93, l.100), 0.2 (l.53); afectadas 4.6 (l.338), 6.6 (l.598), 12.7 (l.993), 14.2 (l.1075); design l.142, l.481, l.489; spec stock-reservations l.131 y l.139
* **Discrepancy Description:** 1.1 exige `ORDER_RESERVING_TIMEOUT_SECONDS < RESERVATION_TTL_SECONDS` con mínimo 5 para el timeout. Con un TTL de 1 a 5 no existe valor válido. 0.2 hace que `startApp({ env })` pase por `envSchema.parse`, de modo que esas cuatro tareas fallan al arrancar. Quedan sin poder correr las dos pruebas de la puerta de 60 s (6.6 y 14.2). La contradicción está en design y spec, no en las tareas.
* **Rationale & Recommendation:** Ninguna tarea puede arreglarlo (la regla de l.13 manda parar). Decidir en design: bajar el mínimo del timeout, subir el TTL de las pruebas a 6 o más, o no aplicar la regla `<` cuando el timeout se pasa explícito. Luego alinear 1.1, 4.6, 6.6, 12.7, 14.2 y design D4/D12.

### B2. 4.6: la verificación no puede fallar - Severity: Blocker
* **Reviewer Lens:** `egm-codebase-details`, `egm-readiness` (parcial, como M6 de `egm-style`)
* **Affected Scope:** 4.6 (l.337)
* **Discrepancy Description:** La tarea dice que si la firma de `ReservationDecider` no coincide "fallan el lint con tipos y el build". `services/api/tsconfig.build.json:6-7` incluye solo `src` y excluye `**/*spec.ts` y `test`; `services/api/package.json:20` corre `oxlint --type-aware src/ test/` sin `--type-check`; Vitest no verifica tipos. La aserción `typeof decider === 'function'` pasa con cualquier firma. Consecuencia general: un error de tipos en `*.spec.ts` o `test/**` no falla el hook ni el build.
* **Rationale & Recommendation:** Mover la comprobación de firma a un archivo compilado de `src/` (por ejemplo un `*.contract.ts`) o aceptar que el tipado solo lo cubre 5.6, y decirlo en la tarea.

### B3. 11.2: su "Verifica" falla al correrla - Severity: Blocker
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`
* **Affected Scope:** 11.2 (l.877-882); 9.2 (l.753); 11.3 (l.884)
* **Discrepancy Description:** 11.2 corre `ordersCreateContract` salvo el caso `findByIdempotencyKey`. Ese contrato incluye también "misma clave y mismo contenido devuelve el original con `replayed: true`" y "otro contenido da `OrderIdempotencyConflictError`", que necesitan el paso 1 de D8, que 11.2 deja lanzando `Error('tarea 11.3')`.
* **Rationale & Recommendation:** Excluir también esos dos casos en 11.2 o adelantar el paso 1 a 11.2. Agregar 11.3 como dependencia si se adelanta.

### B4. 11.10: la verificación de "Sweep turned off" no puede fallar - Severity: Blocker
* **Reviewer Lens:** `egm-implementation-readiness`... no: `egm-codebase-details`, `egm-style`
* **Affected Scope:** 11.10 (l.940-943); spec stock-reservations l.147
* **Discrepancy Description:** La tarea espera 1500 ms con `ORDER_RESERVING_TIMEOUT_SECONDS=5`; 1,5 s es menor que el plazo, así que el pedido seguiría `RESERVING` aunque el interruptor estuviera roto. El spec pide una reserva `ACTIVE` sembrada y ya vencida, 7 s de espera y plazo de prueba de 15 s. La tarea no siembra la reserva, no fija el plazo del segundo caso y no dice cómo crear un pedido `RESERVING` con `status_since` de 10 s atrás.
* **Rationale & Recommendation:** Reescribir con los valores del spec y nombrar el mecanismo de siembra (SQL directo o `FakeClock`).

### M1. Funciones que superan 25 líneas dejan el hook en rojo (5.1, 5.2, 5.3, 5.6, 5.7, 5.10, 5.11, 8.5, 8.6) - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`
* **Affected Scope:** 5.1 (l.344-358, l.368), 5.2/5.3 (l.389-394), 5.6 (l.441-445), 5.7 (l.455-472), 5.10 (l.495-502), 5.11 (l.507-522), 8.5 (l.705-714), 8.6 (l.716-721)
* **Discrepancy Description:** `max-lines-per-function` es 25 (`services/api/.oxlintrc.json:6`) y aplica a `src/` y `test/`. Evidencia: `typeorm-stock-processing.adapter.ts:227-251` (`failed()`) ya mide exactamente 25 líneas y 5.6 le pide convertir la fila por tipo; `inTransaction` (:74-94) tiene unas 21 y 5.6/5.7 le suman despacho. En `test/inventory/typeorm-inventory.e2e-spec.ts` `queueContracts` mide 13 líneas (:40-52) y `processingContracts` 20 (:54-73); 5.1 a 5.3, 5.7, 5.10 y 5.11 les agregan contratos y mundo. `enqueueAll` (5.1) y `freezeAll` (5.3) describen tres o más fases sin partir. Los `describe` de 8.5 y 8.6 (18 y 25 escenarios) exigen el patrón `xxxCases(make)` de `stock-command-processing.contract.ts`, que ninguna tarea menciona.
* **Rationale & Recommendation:** En cada tarea decir "agregar funciones nuevas, una por tipo o fase" y extraer un auxiliar de `failed()`/`inTransaction`.

### M2. 5.3 y 4.2: reinicio de `expire_attempts` de reservas ya `FROZEN` y UPDATE imposible en una sentencia - Severity: Major
* **Reviewer Lens:** `egm-style`, `egm-implementation-readiness`
* **Affected Scope:** 4.2 (l.259), 5.3 (l.394); design l.114 y l.502
* **Discrepancy Description:** El design reinicia el conteo solo "de las que congela". 4.2 y 5.3 lo reinician también en las ya `FROZEN`, con riesgo de repetir una clave `EXPIRE:<id>:<epoch>` y retener el par. Además el `UPDATE ... WHERE status='ACTIVE'` de 5.3 no puede poner `expire_attempts = 0` y `expire_retry_at = NULL` en las `FROZEN` vigentes; hace falta otra sentencia o un `CASE` y no se dice cuál. 4.2 es ambigua ("desde FROZEN no cambia nada" y a la vez "en los dos casos pone 0").
* **Rationale & Recommendation:** Fijar en 4.2 y 5.3 el comportamiento exacto y la sentencia.

### M3. 14.3: afirma `ACTIVE` donde el diseño define `VALID` - Severity: Major
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** 14.3 (l.1089); 10.10 (l.862); design l.409; 8.3 (l.688)
* **Discrepancy Description:** `ReadCartUseCase` devuelve `VALID`; `ACTIVE` es el resultado de `Cart.statusAt`. La aserción fallaría.
* **Rationale & Recommendation:** Cambiar a `VALID`.

### M4. "Depende de" incompletos - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`
* **Affected Scope:** 1.3 (l.132, l.138), 6.1 (l.534, l.543), 9.1 (l.748), 11.2/11.3 (l.877, l.893), 12.1 (l.954), 12.4 (l.973-975), 10.8 (l.849)
* **Discrepancy Description:**
  * 1.3 dice "ninguna" pero edita `test/support/work.ts` (crea 0.3); también deja `test/support/events.ts` (0.4, usa `CLOCK` de `inventory.ports`) importando un símbolo borrado, que el hook no ve pero rompe las e2e.
  * 6.1 amplía `reservation.dtos.ts`, que crea 5.6.
  * 9.1 guarda `Order` (8.4) y solo depende de 8.3.
  * 11.3 corre `ordersGuardContract` (9.3).
  * 12.1 usa `drainAll` (0.3).
  * 12.4 usa `delayDeliveries` y `releaseDeliveries` (0.4); solo 12.5 lista 0.4.
  * 10.8 exige un fake que registre cada lectura por titular (spec OL l.490) que 9.5 (l.776) no construye.
* **Rationale & Recommendation:** Completar las dependencias y la lista de archivos. En orden numérico no hay tarea que necesite algo posterior. La tabla de paralelismo (l.19-36) no muestra choques de archivos entre tareas paralelas (4.x, 7.1-7.2, 8.x, 15.1/15.3/15.4/15.5).

### M5. Archivos modificados que la lista "Archivos" no nombra - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`
* **Affected Scope:** 1.1 (l.92, l.105), 1.2 (l.110-117), 2.1 (l.157, l.179), 5.7 (l.456), 5.10 (l.495-498), 10.5/10.6 (l.826, l.833), 14.9 (l.1145)
* **Discrepancy Description:** 1.1 omite `test/config.e2e-spec.ts`; 1.2 omite `env.schema.ts`, su spec y `test/config.e2e-spec.ts`; 2.1 omite `stock-migrations.e2e-spec.ts`; 5.10 omite `typeorm-stock-processing.adapter.ts`; 5.7 omite `in-memory-stock.spec.ts:45` (mapea `store.published`, cambia de tipo); 10.5/10.6 nombran DTOs sin archivo; 14.9 dice "en el archivo que nombra su tarea" (escritura abierta). La l.5 promete rutas completas, pero 5.3 a 5.11, 6.1 a 6.3, 11.2 a 11.10, 13.3, 13.6 y 13.7 usan nombres sueltos.
* **Rationale & Recommendation:** Dar la lista cerrada con ruta completa.

### M6. 1.2: no cubre CC "How TRUST_PROXY is read" y diverge de design - Severity: Major
* **Reviewer Lens:** `egm-style`, `egm-codebase-details`
* **Affected Scope:** 1.2 (l.113, l.119-121); spec cart-codes l.67, l.77-79, l.83; design l.408
* **Discrepancy Description:** Faltan pruebas de punta a punta para `true`, `127.0.0.1,10.0.0.5` y `loopback`. El aviso se emite "una vez por app" (l.113) mientras spec y design dicen "una vez por proceso", sin declarar la divergencia. No se dice qué hace `parseTrustProxy` con un prefijo inválido (`10.0.0.0/99`).
* **Rationale & Recommendation:** Agregar los casos y alinear el texto.

### M7. Pruebas con TTL de 1 s en carrera - Severity: Major
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** 12.7 (l.993), 14.2 (l.1076); design l.142
* **Discrepancy Description:** El design dice que las pruebas que vencen un pedido ya apartado usan el reloj inyectado, no un TTL corto. 14.2 exige 201 `RESERVED` con `expiresAt` y 12.7 usa TTL 1; con latencia cercana a 1 s el pedido queda `EXPIRED`.
* **Rationale & Recommendation:** Usar `FakeClock`, además de resolver B1.

### M8. Cierre del servidor espera el sueño del barrido - Severity: Major
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** 6.3 (l.564), 6.6 (l.598), 14.2 (l.1075), 11.10
* **Discrepancy Description:** `onApplicationShutdown` "espera el ciclo" (como `stock-command-processor.ts:34-37`) y con `RESERVATION_SWEEP_MS=30000` el cierre espera hasta 30 s. El plazo de ganchos es 10 s (l.7) y `vitest.config.e2e.ts` no fija `hookTimeout`. Las tareas fijan plazos de `beforeAll`, no de `afterAll`.
* **Rationale & Recommendation:** Pedir un sueño interrumpible o un `afterAll` con plazo.

### M9. El hook corre `prettier --check` y las tareas no mandan formatear - Severity: Major
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** "Cierre de cada tarea" (l.12); `services/api/package.json:20`
* **Discrepancy Description:** `lint` incluye `prettier --check "src/**/*.ts" "test/**/*.ts"`; la regla de cierre no menciona `pnpm --dir services/api format`.
* **Rationale & Recommendation:** Agregarlo a l.12 para no repetir commits rechazados.

### M10. Decisiones que quedan al implementador - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`
* **Affected Scope:** varias
* **Discrepancy Description:**
  * Generación de la clave `EXPIRE` (5.9 l.488, 5.11 l.515): nadie define dónde vive el parseo; dos agentes lo implementarían dos veces.
  * 8.5/8.6: cómo `order-reconcile.ts` muta el estado privado de `Order` (8.5 l.706).
  * 6.2 (l.551-553): dónde se definen el decisor `NOT_DUE` y el repositorio que lanza.
  * 9.5/9.6 (l.776-787): siembra de `FakeCatalogPricing`, plazo de `freezeAll`, discriminar `customer.phone` de `customer.name`; 9.6 no nombra los tokens `CATALOG_PRICING` y `SETTLE_WAITER` que usan 11.5 (l.903) y 11.8 (l.925).
  * 10.1 (l.797-800): `validatePlaceOrder` necesita `cartMaxLines`/`cartMaxUnits` pero no recibe ajustes; dice "los ocho casos" y lista seis; agrega `settled` y `replayed` que D11 no tiene.
  * 10.8 (l.848): "(ver informe)" colgante; `lastId`, `readErrors` e `ignored` van más allá de D6 (`{ reconciled, failed }`, design l.343). 14.7 (l.1132) referencia "(N17)" sin definir.
  * 13.1 (l.1000-1003): no fija el nombre de la clase `ThrottlingModule` (15.1 l.1169 la busca con grep). `ThrottlerModule` es global, un solo `forRootAsync` basta.
  * 13.4/13.7 (l.1023, l.1042): clave `contact` de la respuesta y cómo elegir 201/200/202.
  * 2.2 (l.183): tipos y defaults de fechas de `orders`/`order_lines`, nombres de FK.
  * 5.7 (l.466): columnas del `INSERT` de `stock_reservations`, caso `UPDATE stock_levels` sin filas en `RESERVE`, y si lo concurrente es encolar o procesar.
  * 11.3: nombre del error interno atrapado fuera de la transacción. 11.9 (l.936): quién crea el pedido `RESERVING` y su `status_since`. 14.1: helper de los 5 bucles.
  * 5.8-5.9: dónde se extrae la generación de la clave.
* **Rationale & Recommendation:** Fijarlos en la tarea o en design antes de delegar.

### M11. Verificaciones más débiles que el spec - Severity: Major
* **Reviewer Lens:** `egm-style`, `egm-codebase-details`, `egm-implementation-readiness`
* **Affected Scope:** 6.4 (l.582), 14.6 (l.1126), 15.1 (l.1159-1169), 5.11 (l.522)
* **Discrepancy Description:** 6.4 consulta una sola sesión; spec SCQ l.103-104 pide Gerente, Despacho y Atención y reloj inyectado. 14.6 afirma `on_hand - reserved` "0 o más" mientras spec OL l.433 dice que el disponible es 0. 15.1 exige al menos 12 viñetas y lista 10. 5.11 pone `REJECTED` donde el spec (l.275) dice que otro proceso ya dejó el comando `APPLIED`, para `RESERVE` y `SELL`.
* **Rationale & Recommendation:** Alinear cada verificación con su spec.

### M12. Cobertura y tablas finales mal apuntadas - Severity: Major
* **Reviewer Lens:** `egm-style`, `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** tabla de cobertura l.1285, l.1380, l.1464, l.1465, l.1511; l.1640-1643
* **Discrepancy Description:**
  * MT "Existing data stays valid" (l.1380) cita 5.10, cuyo "Verifica" (l.504) no corre `stock-migrations.e2e-spec.ts`.
  * OL "Other reservations after freezing" (l.1465) cita 9.5, que solo construye `onFreeze` sin verificarlo.
  * OL "Crash after claiming and nobody confirms again" (spec l.391, tabla l.1464) lo asigna a 10.5, que trabaja con fakes sin cola ni barrido.
  * OL "Cancel releases the attempt" (l.1511) lo asigna a 8.5, pero `cancel` no existe hasta 8.8, y 8.8 (l.736-737) no lo nombra.
  * SCQ/WS "At most 100 per pass, evenly" necesita un fake de lecturas por titular (ver M4).
  * Fila `OrdersModule` (l.1285) omite 11.2 a 11.5 / 11.7, que modifican `orders.module.ts`.
  * Las ediciones de propósito de `stock-events` y `stock-command-queue` (l.1640-1643) son "Workflow follow-up" sin casilla ni tarea.
* **Rationale & Recommendation:** Corregir las filas o mover la verificación a la tarea que la construye.

### M13. Pieza de design sin tarea: procedimiento de vuelta atrás y CHECK de `SELL` - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`
* **Affected Scope:** design l.627, l.630-636; 2.1 (l.174); 15.1
* **Discrepancy Description:** Nadie crea ni documenta el script que cierra las reservas `ACTIVE` y `FROZEN` ni la espera de comandos pendientes; sin él el `down` de 2.1 se niega a correr. Design l.627 pide rechazar `RESERVE` o `SELL` sin `reservation_id`, y 2.1 prueba solo `RESERVE`.
* **Rationale & Recommendation:** Agregar la tarea (o ampliar 15.1) y el caso de `SELL`.

### M14. Tareas probablemente de más de 2 horas - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`
* **Affected Scope:** 5.6 (l.429-453, ~9 archivos con cambio de firma), 5.7 (l.455-472), 5.10, 5.11, 8.5, 8.6, 10.3 (14-15 escenarios), 10.5, 12.4, 12.6, 13.2 (13-14 escenarios), 2.2 (l.183)
* **Discrepancy Description:** Estimación por archivos tocados y escenarios por tarea, no medición. Con una sola fuente además se dudó de 1.3, 2.1, 4.5, 5.1, 5.3, 6.2, 8.7, 10.2, 11.3, 12.1, 12.5, 12.7, 13.4, 13.5, 13.7 y 15.6 (13 pruebas de más), lo que se trata como confianza baja.
* **Rationale & Recommendation:** Partir 5.6 (firma y tipos frente a adaptador y fake), 5.7 (`RESERVE` frente a fake y contrato) y 8.5/8.6 (por regla).

### M15. Árboles paralelos y shell - Severity: Major
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** l.11, 1.3, 14.9, 15.1, 15.3, 15.5
* **Discrepancy Description:** Cada árbol de trabajo necesita `pnpm install:all` (`package.json:34`) y la tarea no dice quién integra ni cómo. Varias verificaciones son comandos POSIX (`for`, `awk`, `grep`) mientras el entorno principal es PowerShell (el hook es `sh`).
* **Rationale & Recommendation:** Decirlo en l.11 y fijar el shell de las verificaciones.

### N1. Citas de código desviadas e imprecisiones - Severity: Nit
* **Reviewer Lens:** los tres
* **Affected Scope:** 12.1 (l.952), 6.4 (l.574, l.580), 8.3 (l.687), 8.4 (l.700), l.1246 y design D1, 5.1 (l.368)
* **Discrepancy Description:**
  * 12.1: las aserciones están en `test/inventory/inventory-api.e2e-spec.ts:288-289`, no 287-288.
  * 6.4: `GetQueueStatusUseCase` se construye en `inventory.use-cases.spec.ts:61`, no 60.
  * 8.3: `stock-command.entity.ts` importa solo `createHash` (l.1), no `randomBytes`.
  * 8.4 llama `expiredSince` al parámetro que design l.516, 10.8 y 11.4 (l.897) llaman `closedSince`.
  * l.1246 y design D1 dicen "solo los dos casos de uso" pero `inventory.module.ts:78-87` ya exporta `...USE_CASES` más 7 tokens (6.3 y 6.7 lo respetan).
  * 5.1: no existe un caso de SKU bloqueado en `catalog-api.e2e-spec.ts` (el comportamiento sí: `update-variant.use-case.ts:49`).
  * Las demás citas se contrastaron y coinciden.
* **Rationale & Recommendation:** Corregir los números y nombres.

### N2. Texto y estilo - Severity: Nit
* **Reviewer Lens:** `egm-style`, `egm-codebase-details`, `egm-implementation-readiness`
* **Affected Scope:** l.12, l.53, 1.1 (l.105), 5.10 (l.501), 10.1 (l.800), 13.7 (l.1045), 9.5 (l.777), 4.6, 6.6, 1.2
* **Discrepancy Description:**
  * l.12 "El hook tarda cerca de 1 minuto" sin medición; l.12 dice "Sin Co-Authored-By, sin enlaces de sesión", lo opuesto de la atribución que pide el entorno que lanza los agentes (decidir cuál rige).
  * l.53 "Se comprobó que..." sin citar la prueba (cambiar a "lo verifica el caso de 0.2").
  * 1.1: valores distintos a los del spec (`x` frente a `maybe`; faltan "treinta", "dos", "diez" y el par 120/120).
  * 5.10: oración duplicada ("El fake igual; El fake cambia...").
  * 13.7: "las seis rutas" y el spec OL "Roles per route" lista cinco.
  * 9.5: `FakeCustomerDirectory` importa casos de uso de `customers` desde `orders/testing` frente a D1 (design l.53); aclarar que `testing/` queda exento (ARCHITECTURE §8).
  * 4.6 etiquetada `[application]` pero crea dominio y e2e; 6.6 no llama `resetCatalog` ni `seedTokens`; `startApp` cambia a `NestExpressApplication` sin explicitar el tipo de retorno.
  * AGENTS.md pide revisar paquetes oficiales de Nest antes de escribir uno propio y el design no deja constancia de descartarlos.
* **Rationale & Recommendation:** Limpiar.

## Tabla de tareas que fallan algún chequeo

Columnas: 2 h = cabe en dos horas con solo texto, design, specs y código; Build = deja lint, tests unitarios y build en verde por sí sola; Verif. = la verificación es un comando o prueba que puede fallar (y pasa al correrla); Dep. = falta una dependencia o necesita algo de una tarea posterior. "No" marca el fallo. Se cuentan como fallo los casos señalados por al menos dos revisores o de forma explícita; los señalados por uno solo van en M14 como confianza baja.

| Tarea | 2 h | Build | Verif. | Dep. | Motivo |
| --- | --- | --- | --- | --- | --- |
| 1.2 | Si | Si | No | Si | M6, M5 |
| 1.3 | Si | Si | Si | No | M4 (omite 0.3 y 0.4; `events.ts`) |
| 2.2 | No | Si | Si | Si | M14, M10 |
| 4.6 | Si | Si | No | Si | B1, B2 |
| 5.1 | Si | No | Si | Si | M1 |
| 5.2 | Si | No | Si | Si | M1 |
| 5.3 | Si | No | Si | Si | M1, M2 |
| 5.6 | No | No | Si | Si | M1, M14 |
| 5.7 | No | No | Si | Si | M1, M14 |
| 5.10 | No | No | Si | Si | M1, M14 |
| 5.11 | No | No | Si | Si | M1, M11, M14 |
| 6.1 | Si | Si | Si | No | M4 (omite 5.6) |
| 6.4 | Si | Si | No | Si | M11 (una sola sesión) |
| 6.6 | Si | Si | No | Si | B1, M8 |
| 8.5 | No | No | Si | Si | M1, M14 |
| 8.6 | No | No | Si | Si | M1, M14 |
| 9.1 | Si | Si | Si | No | M4 (omite 8.4) |
| 10.3 | No | Si | Si | Si | M14 |
| 10.5 | No | Si | Si | Si | M14, M12 |
| 10.8 | Si | Si | Si | No | M4 (fake sin construir en 9.5) |
| 11.2 | Si | Si | No | No | B3 |
| 11.3 | Si | Si | Si | No | M4 (omite 9.3) |
| 11.10 | Si | Si | No | Si | B4 |
| 12.1 | Si | Si | Si | No | M4 (omite 0.3); confianza baja, un revisor |
| 12.4 | No | Si | Si | No | M14, M4 (omite 0.4) |
| 12.6 | No | Si | Si | Si | M14 |
| 12.7 | Si | Si | No | Si | B1, M7 |
| 13.2 | No | Si | Si | Si | M14 |
| 14.2 | Si | Si | No | Si | B1, M7, M8 |
| 14.3 | Si | Si | No | Si | M3 (`ACTIVE` frente a `VALID`); un revisor |
| 14.6 | Si | Si | No | Si | M11; un revisor |
| 15.1 | Si | Si | No | Si | M11; un revisor |

Conteo: 32 tareas fallan al menos un chequeo; 71 tareas de las 103 pasan todos (las 103 se tomaron de los revisores, que coinciden en el total; no se recontó con un comando).

Fallos por chequeo: 2 h = 12 tareas; Build = 9 tareas; Verif. = 11 tareas; Dep. = 8 tareas.

Nota sobre B1: afecta la puesta en marcha de la app en 4.6, 6.6, 12.7 y 14.2; no afecta al hook (que no corre e2e), por eso se cuenta como fallo de Verif., no de Build.

## Resumen de severidad

Blocker: 4 (B1 a B4). Major: 15 (M1 a M15). Nit: 2 (N1, N2).

## Archivos leídos (consolidado)

Los tres revisores leyeron tasks.md completo y design.md completo. `proposal.md` y el cuerpo de los 9 specs fueron leídos por `egm-codebase-details` y `egm-style`, y no por `egm-implementation-readiness`. `ARCHITECTURE.md` fue leído completo solo por `egm-style`; los otros dos lo leyeron en parte. Ningún revisor reportó archivos ilegibles.
