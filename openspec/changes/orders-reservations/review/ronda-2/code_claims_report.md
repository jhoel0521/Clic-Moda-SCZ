# Goldfish Review Report

**Target:** `J:\www\Clic Moda SCZ\openspec\changes\orders-reservations\design.md` (líneas 1-673)

Pasada extra de verificación de afirmaciones sobre el código, ronda 2.

## Reviewer Status

| Reviewer | Status |
| --- | --- |
| `egm-codebase-details` | completed |

## Conteo de afirmaciones

- Confirmadas: unas 85 (aproximado). Las citas con archivo y línea que se revisaron coinciden dentro de la tolerancia de 2 líneas.
- Erróneas: 3.
- No se pudieron comprobar: 3.

## Afirmaciones erróneas o sin comprobar

| Línea del target | Afirmación | Veredicto | Evidencia |
| --- | --- | --- | --- |
| 407 (D9) | "Cada guard evalúa solo el throttler con su nombre" (dos throttlers, `login` y `cart-issue`, en un módulo) | Errónea | `@nestjs/throttler` 6.7.1, `dist/throttler.guard.js:76-106`: `canActivate` recorre todos los throttlers registrados. Solo omite uno con `@SkipThrottle({nombre:true})` o con `skipIf`. |
| 12 (Context) | El adaptador elige con CANDIDATES, reclama con CLAIM y "después" toma el candado NS_PROCESS | Errónea (orden invertido) | `typeorm-stock-processing.adapter.ts:81-85` toma el candado primero y `:86` hace el CLAIM. Si no obtiene el candado, devuelve null sin reclamar. |
| 54 (D1) | `InventoryModule` "exporta solo" `FreezeHolderReservationsUseCase` y `ListHolderReservationsUseCase` | Errónea o confusa | `inventory.module.ts:78-87` hoy exporta todos los casos de uso, 6 puertos y `CLOCK`. El design no dice que recorta los exports. Nada fuera de `AppModule` importa `InventoryModule`. |
| 366 | "Hay una sola forma de esperar en este change: SLEEP" | Imprecisión (Nit) | `stock-command-processor.ts:11,43,52` y `event-dispatcher.ts:18,73,82` conservan su `sleep` local. Solo vale para las piezas nuevas. |
| 20 | `pnpm --dir services/api test:e2e <archivo>` sin `--` | No comprobado | `package.json:25`: el script es `pnpm build && vitest run --config ./vitest.config.e2e.ts`. No se ejecutó nada. |
| 27 | TypeORM no fija `connectTimeoutMS` por defecto | No comprobado | `PostgresDriver.js:1381` lo pasa tal cual y `database.config.ts` no lo fija. No se leyó el valor por defecto interno de TypeORM. |
| 29 | "Un delta no puede cambiar el propósito de un spec" | No comprobado | Es una regla de OpenSpec, no del código. Los Purpose de `stock-events` y `stock-command-queue` sí hablan solo de stock. |

## Prioritized Findings (Blockers -> Major -> Nits)

### Un guard no evalúa solo su throttler en D9 - Severity: Major
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** línea 407 (D9)
* **Discrepancy Description**: Con dos throttlers nombrados en un solo módulo, cada guard evalúa los dos. `LoginThrottlerGuard` (`login-throttler.guard.ts:16-22`) tiene un `getTracker` que aplica a todos los throttlers de ese guard. Sin `skipIf` o `@SkipThrottle` por nombre, el login quedaría limitado también por `cart-issue` (20 por 600 s) con el tracker `login:<email>`. Lo mismo ocurre al revés en `POST /public/carts`. El design no dice qué módulos importan `throttling.module.ts`. Hoy `identity.module.ts:43` registra el throttler dentro de `IdentityModule`. Tampoco nombra a `auth.controller.ts:7,21` ni a `identity.module.ts:20,43` como usuarios.
* **Rationale & Recommendation**: Decir el mecanismo de exclusión (`skipIf` por throttler o `@SkipThrottle` por nombre) y qué módulo registra cada throttler. Añadir una prueba de que un login no consume el cupo de `cart-issue`.

### Orden de candado y CLAIM invertido en Context - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** línea 12
* **Discrepancy Description**: El candado va antes del CLAIM, no después.
* **Rationale & Recommendation**: Corregir el orden. El manejador de reservas debe correr después de tomar el candado.

### Exports de InventoryModule sin aclarar - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** línea 54 (D1)
* **Discrepancy Description**: "Exporta solo" dos casos de uso contradice los exports actuales y no dice que se recortan.
* **Rationale & Recommendation**: Decir si se recorta o se añaden esos dos. Recortar no rompe a nadie fuera de `AppModule`.

### "Una sola forma de esperar" solo vale para lo nuevo - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** línea 366
* **Discrepancy Description**: Ver la tabla arriba.
* **Rationale & Recommendation**: Acotar la frase a las piezas nuevas.

## Colocación en capas que el lint rechazaría

Ninguna pieza propuesta viola `no-restricted-imports`.

- Los lectores Zod están en `infrastructure/events`. Zod solo se prohíbe en domain y application.
- Los casos de uso reciben `RESERVATION_SETTINGS` y `ORDER_SETTINGS` por token, sin leer `ConfigService`.
- La publicación de eventos la hacen `modify` y `ReservationCommandHandler`, ambos en infrastructure. Ningún caso de uso publica.
- Los tipos de dominio usados por application están permitidos.
- Los adaptadores entre contextos están en infrastructure, que puede importar todo.
- `node:crypto` en `CartCode` dentro de domain tiene precedente en `stock-command.entity.ts:1`.

Observación de patrón, no de lint: ARCHITECTURE §15-16 adapta sobre el repositorio del otro contexto. D3 adapta sobre casos de uso exportados por `InventoryModule`.

**Problema real de lint que el design no menciona:** `max-lines-per-function` = 25 (`.oxlintrc.json:6`, sin contar blancos ni comentarios, en src y test).

- `failed()` mide hoy exactamente 25 líneas (`adapter:227-251`).
- `inTransaction` mide 21 (`:74-94`).
- El design les añade despacho por tipo, transacción, fila REJECTED de RESERVE, marca `sale_failed`, `expire_attempts` y publicación.
- Solo se declara la división para `ReservationCommandHandler`. Quedan sin plan `failed()`, `inTransaction`, `Order.reconcile`, `TypeOrmOrdersRepository.create` y `PlaceOrderUseCase.execute`.

## Usuarios de piezas cambiadas que el design no menciona

1. **Reloj (`ClockPort`, `CLOCK`, `SystemClock`, `FakeClock`).** El design solo nombra `inventory.module.ts:74`.
   - Importan `CLOCK` y `ClockPort` desde `inventory.ports.js`: `create-movement-type.use-case.ts:17,39`, `enqueue-stock-command.use-case.ts:33-34,47`, `get-queue-status.use-case.ts:12,23`, `process-next-stock-command.use-case.ts:6-7,24` y `review-event-deliveries.use-cases.ts:9,28`.
   - Importan `FakeClock` desde `testing/fakes.js`: `enqueue-with-type.spec.ts:4,19`, `inventory.use-cases.spec.ts:10,51` y `movement-types.use-cases.spec.ts:7,22`.
   - `testing/fakes.ts:1,5` define `FakeClock` e importa `ClockPort`. `infrastructure/clock/system-clock.ts:2` importa `ClockPort`. `inventory.module.ts:3,86` exporta `CLOCK`.
2. **Constantes de candado (`NS_ENQUEUE`, `NS_PROCESS`)**, hoy en `inventory.rows.ts:108-109`. Las importan `typeorm-stock-commands.repository.ts:11,30` y `typeorm-stock-processing.adapter.ts:19,82`. Ninguno está nombrado.
3. **`processNext`, `ProcessedCommand`, `ProcessNextStockCommandUseCase`.**
   - Los specs construyen los casos de uso a mano: `enqueue-with-type.spec.ts:31`, `inventory.use-cases.spec.ts:59` y `:61` (`GetQueueStatusUseCase`). Si ganan decisor, settings o puerto, cambian los constructores.
   - `stock-command-processing.contract.ts:50-51` (`decide` y `boom` como `StockDecider`) y las llamadas `processNext(...)` en `:59,69,76,90,180,197,209,223` cambian de firma. El design solo dice que el contrato se "amplía".
   - `src/seed/seed-catalog.ts:22,117`, `test/catalog/public-catalog.e2e-spec.ts:31-32` y `test/inventory/inventory-api.e2e-spec.ts:26-27` usan `execute()` como valor verdadero o falso. No se rompen.
   - `inventory.use-cases.spec.ts:155` lee `processed?.command.status`. Compila solo si `ReservationCommandResult` incluye `status`.
4. **`queueStats` y los fakes.** `InMemoryStockCommandsRepository.queueStats` y `stock-commands-repository.contract.ts` deben contar también los comandos de reserva. El design pone `InMemoryReservationCommands` sobre `InMemoryStockStore`, pero `store.commands` es un `Map<string, StockCommand>` (`in-memory-stock-store.ts:9`).
5. **`CommandRow` y `toCommand`.** `CommandRow.type_code` pasa a nulo y hay columnas nuevas (`inventory.rows.ts:26`). `toCommand` se usa en `typeorm-stock-commands.repository.ts:34,44,60` y en el adaptador `:88,247`. El design no nombra `enqueue()` y `existing()` como puntos donde falla la conversión con una fila de reserva.
6. **Throttler.** `auth.controller.ts:7,21` y `identity.module.ts:20,43` (ver el hallazgo de D9).
7. **Despachador de eventos.** `event-dispatcher.spec.ts:99-113` depende de que el registro sea por pasada. Como `dispatchOnce` sigue registrando, no se rompe. `events.module.ts` y `test/events/typeorm-events.e2e-spec.ts` son usuarios no nombrados.
8. **Clases base de error.** El cambio a `readonly code: string = '…'` es seguro. Ningún error existente fija su propio código. `domain-error.filter.spec.ts:33` extiende `DomainError` directo y no se rompe.
9. **Ayudas de prueba.**
   - `CATALOG_TABLES` (`test/support/http.ts:59-68`) no incluye `customers`, `orders` ni `carts`, y `TRUNCATE … CASCADE` no los arrastra porque no referencian a las listadas. El design lo omite. `tasks.md:204` sí lo cubre.
   - `truncateAll(dataSource)` lo llaman 9 contratos y `db.e2e-spec.ts` sin `app`. Que las ayudas vuelvan a registrar `registry.names()` solo aplica a `resetDatabase` y `resetCatalog`. El design no lo distingue y las tareas 2.x sí.
   - `startApp` tiene unos 28 archivos de prueba como usuarios. Acepta un argumento opcional, así que es compatible.
   - El design no dice cómo se mezcla `env` con la configuración real, credenciales de base incluidas. `database.module.ts:11-18` usa `ConfigService` para `DB_*`.
10. **`env.schema.ts`.** `envSchema.parse` se usa en `media.module.ts:41`, `data-source.ts:6`, `global-setup.ts:29` y `legacy-migrations.ts:9`. `env.schema.spec.ts:29` compara con un `DEFAULTS` literal que hay que ampliar con 13 variables. La regla `ORDER_RESERVING_TIMEOUT_SECONDS < RESERVATION_TTL_SECONDS` es la primera del esquema que cruza campos.
11. **Documentación.** ARCHITECTURE.md §12 (línea 161) y §17 (línea 211, "no hay suscriptores") y `docs/database.dbml` (`type_code [not null]`, línea 114; "reserved … rebanadas 4 y 5", línea 102) quedan desactualizados. El design no los lista. `proposal.md:38` y `tasks.md` (15.1, 15.2) sí.

## Archivos leídos por el revisor

- `design.md` completo (1-673).
- Contexto Goldfish: `services\api\ARCHITECTURE.md`, `AGENTS.md`, `.oxlintrc.json`, `package.json` y `docs\database.dbml`.
- Persona `codebase_details.md` y el estándar `implementation-readiness-standard.md`.
- `services\api\src`: inventory (adaptador, puertos, rows, repositorio de comandos, módulo, controlador, cola, casos de uso, testing, dominio, DTOs, lookup SQL, reloj), shared (despachador, outbox, deliveries, registry, events module, delivery-policy, domain-error, filtro, env.schema, config y módulo de base, migraciones), identity (módulo, login-throttler.guard), catalog (reader, has-movements), `main.ts` y `app.module.ts`.
- `services\api\test`: support (http, identity, db, test-db) y `vitest.config.e2e.ts`.
- `node_modules`: `throttler.guard.js` (6.7.1), `PostgresDriver.js` y `pg-pool index.js`.
- `apps\shop`: `picker.ts`, `api-server.ts`, `ref.ts`.
- `openspec`: `specs/shop-catalog-pages`, `shop-product-inquiry`, `stock-events`, `stock-command-queue`, `config.yaml`, `ROADMAP.md`. Además `tasks.md` y `proposal.md` solo con Grep.
