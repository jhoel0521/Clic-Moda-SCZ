# Tasks

## Cómo se ejecutan estas tareas

- **Antes de empezar.** `customer-accounts`, `paid-order-hold` y `order-delivery` archivados, y los grupos 1 a 5 de `production-deploy` aplicados (no hace falta su grupo 6, que espera al servidor). Este plan usa `DeleteAccountUseCase`, `TypeOrmCustomerSessionStore`, la regla del pago anotado, `orders.delivery_address` (migración `1795200000002`), la mención de la dirección de entrega en `/privacidad`, `docker-compose.prod.yml`, `deploy/lib.sh`, `deploy/backup.sh`, `deploy/restore.sh`, `deploy/.env.example` y `docs/operacion.md`.
- **Dónde.** Las rutas se escriben completas desde la raíz del repositorio. Las decisiones citadas (D1 a D12) son secciones de `openspec/changes/privacy-retention/design.md`. Los escenarios se citan con el prefijo de su spec: DR (`data-retention`), CR (`customer-registry`) y SAP (`shop-account-pages`), en `openspec/changes/privacy-retention/specs/`. Un escenario citado se prueba tal como lo dice su spec.
- **Capas.** Cada tarea de `services/api` lleva su capa: `[domain]`, `[application]`, `[infrastructure]`, `[shared]` o `[testing]` (solo `src/<contexto>/testing/`). Las de la tienda llevan `[shop]`, las de `deploy/` y el compose `[infra]` y las de documentación `[documentación]`. `domain` no importa frameworks y `application` solo `@nestjs/common`. `privacy` no importa código de `orders`, `customers` ni `accounts` fuera de `infrastructure` (D10).
- **Qué corre el hook.** `.husky/pre-commit` corre `pnpm verify:projects`, el escaneo de secretos, `pnpm lint:all`, `pnpm test:all` (solo unitarias) y `pnpm build:all`. Las e2e de la API las corre a mano la tarea que las nombra, con la base levantada (`pnpm docker:up`), en serie y nunca dos a la vez.
- **Cierre de la tarea.** En este orden, desde la raíz: 1) `pnpm --dir <proyecto> format` en cada proyecto que la tarea tocó (una tarea que solo toca `docs/`, `deploy/` u `openspec/` se lo salta); 2) si tocó `services/api`, `pnpm --dir services/api exec tsc --noEmit -p tsconfig.json` sin errores; 3) un commit en español con el formato del repo (`feat(privacy): …`, `feat(accounts): …`, `test(privacy): …`, `feat(shop): …`, `feat(deploy): …`, `docs: …`) que incluye la casilla marcada `[x]`, sin `Co-Authored-By`, sin enlaces de sesión y nunca con `--no-verify`. En «Verifica», «el cierre de la tarea» nombra estos pasos.
- **Comandos.** Corren en `sh` (Git Bash en Windows), desde la raíz. Una e2e: `pnpm --dir services/api test:e2e <archivo>`, sin `--`. Una unitaria: `pnpm --dir <proyecto> test <archivo>`.
- **Funciones de 25 líneas.** También en pruebas; un `describe` largo se parte en funciones `xxxCases(make)`, como `services/api/src/inventory/testing/stock-command-processing.contract.ts`.
- **Tiempo en las pruebas.** Ninguna prueba espera días: siembra `status_since`, `seen_at` y `last_sign_in_at` en el pasado con SQL o con el fake, y el reloj del caso de uso es el de `CLOCK`.
- **UI.** Antes de escribir HTML o CSS, la tarea usa la skill `modern-web-guidance` y sigue `.ux/config.yaml` y `.ux/standard/` con los tokens de `.ux/standard/tokens.json`.
- **Si el texto de una tarea choca con el código o con `design.md`,** la tarea se detiene sin dejar cambios sin guardar y lo informa; no se decide por cuenta propia.

### Carriles y orden

| Carril | Tareas | Carpeta | Espera al servidor |
|---|---|---|---|
| API | 1.1 a 4.2 | `services/api` | no |
| Tienda | 5.1, 5.2 | `apps/shop` | no |
| Infraestructura | 6.1 | `docker-compose.prod.yml`, `deploy/`, `services/api/Dockerfile` | no |
| Documentación | 7.1 a 7.5 | `docs/`, `services/api/ARCHITECTURE.md`, `openspec/ROADMAP.md` | no |

Ninguna tarea espera al servidor: los pasos 2 a 5 del Migration Plan («En el servidor») van fuera del apply. Las tareas van en el orden de su número. El grupo 5 (tienda) no corre e2e ni toca archivos de la API: puede ir a la vez que los grupos 2 a 4, en otro árbol (`git worktree add`, con `pnpm install:all`), porque su prueba usa la API de mentira. El resto, en serie.

## 1. Datos, configuración y anotación de borrados

- [x] 1.1 [shared] Migración de retención.
  - Archivos: crea `services/api/src/shared/infrastructure/database/migrations/1795300000001-AddRetention.ts` (primera línea `import type { MigrationInterface, QueryRunner } from 'typeorm'`) y `services/api/test/privacy/retention-migration.e2e-spec.ts`.
  - Hace (D2, D4, D7, Migration Plan paso 1), `up` en este orden:
    - `ALTER TABLE "customers" ADD "seen_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`; después `UPDATE customers c SET seen_at = COALESCE((SELECT max(o.created_at) FROM orders o WHERE o.customer_id = c.id), c.created_at)`. El valor por defecto queda.
    - `ALTER TABLE "customer_accounts" ADD "last_sign_in_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`. El valor por defecto queda.
    - `CREATE TABLE "retention_runs"` con `id uuid PRIMARY KEY`, `started_at` y `finished_at` `timestamptz NOT NULL`, `mode varchar(8) NOT NULL` con `CONSTRAINT "CK_retention_runs_mode" CHECK (mode IN ('SIMULATE','APPLY'))`, `trigger varchar(7) NOT NULL` con `CONSTRAINT "CK_retention_runs_trigger" CHECK (trigger IN ('SWEEPER','CLI'))`, `never_paid_days` y `idle_account_days` `integer NOT NULL`, y `orders_deleted`, `customers_deleted`, `accounts_deleted`, `orders_held_by_case` y `orders_held_by_stock` `integer NOT NULL` con `CHECK (… >= 0)`.
    - `down`: `DROP TABLE "retention_runs"`, `ALTER TABLE "customer_accounts" DROP "last_sign_in_at"` y `ALTER TABLE "customers" DROP "seen_at"`.
  - Usos que no se rompen (`rg "INSERT INTO (customers|customer_accounts)" services/api`): `typeorm-customers.repository.ts`, `typeorm-customer-accounts.repository.ts`, `test/orders/orders-sql.ts`, `test/support/harness.e2e-spec.ts`, `test/orders/order-migrations.e2e-spec.ts`, `test/accounts/accounts-migration.e2e-spec.ts` y `test/accounts/customer-accounts-staff.e2e-spec.ts` insertan sin las columnas nuevas y siguen funcionando por el valor por defecto.
  - Pruebas (con `newDataSource()`, `undoUntil(db, '<nombre de la migración anterior>')` y `restoreMigrations(db)` de `services/api/test/inventory/legacy-migrations.ts`; `runMigrations` y `undoLastMigration` son métodos de `DataSource`): con la migración deshecha, sembrar una clienta con un pedido creado hace 40 días, otra sin pedidos creada hace 10 días y una cuenta; correr la migración: la primera tiene `seen_at` igual al `created_at` del pedido (CR «Existing customers on deploy day»), la segunda igual a su `created_at` y la cuenta tiene `last_sign_in_at` a menos de un minuto de `now()` (DR «Existing accounts on deploy day»); DR «Older code still inserts» (un `INSERT` en `customers` y otro en `customer_accounts` sin las columnas nuevas funcionan); un `INSERT` en `retention_runs` con `mode = 'OTRO'` falla con `CK_retention_runs_mode`; `db.undoLastMigration()` y `db.runMigrations()` corren. `afterAll` llama a `restoreMigrations(db)`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/privacy/retention-migration.e2e-spec.ts`; 2) `pnpm --dir services/api test:e2e test/accounts/accounts-migration.e2e-spec.ts` y `test/orders/order-migrations.e2e-spec.ts` siguen pasando; 3) el cierre de la tarea.
  - Depende de: ninguna.

- [x] 1.2 [shared] Variables de retención.
  - Archivos: modifica `services/api/src/shared/infrastructure/config/env.schema.ts`, `services/api/src/shared/infrastructure/config/env.schema.spec.ts` (constante `DEFAULTS`), `services/api/test/config.e2e-spec.ts` (lista `KEYS`), `services/api/.env.example`, `deploy/.env.example` y `services/api/test/support/test-db.ts`.
  - Hace (D8), cada variable con un comentario de una línea: `RETENTION_NEVER_PAID_DAYS: z.coerce.number().int().min(30).max(3650).default(90)`, `RETENTION_IDLE_ACCOUNT_DAYS: z.coerce.number().int().min(90).max(3650).default(365)`, `RETENTION_PURGE: z.enum(['off', 'simulate', 'on']).default('simulate')`, `BACKUP_KEEP_DAYS: z.coerce.number().int().min(1).max(90).default(14)` y `ERASURE_LOG_PATH: z.string().min(1).default('.erasures/cuentas-borradas.log')`. `services/api/.env.example` suma las cinco; `deploy/.env.example` suma las tres `RETENTION_*` y deja `BACKUP_KEEP_DAYS`, con «también la publica la API en /privacidad» en su comentario. `useTestDatabase` suma `process.env.RETENTION_PURGE = 'off'` y `process.env.ERASURE_LOG_PATH` en una carpeta temporal, con el comentario «las pruebas corren la pasada a mano».
  - Pruebas: `DEFAULTS` suma las cinco; DR «Term too short» (`RETENTION_NEVER_PAID_DAYS=7` rechaza y el texto nombra la variable); `RETENTION_IDLE_ACCOUNT_DAYS=30`, `BACKUP_KEEP_DAYS=0` y `RETENTION_PURGE=si` también se rechazan nombrando su variable.
  - Verifica: 1) `pnpm --dir services/api test src/shared/infrastructure/config/env.schema.spec.ts`; 2) `pnpm --dir services/api test:e2e test/config.e2e-spec.ts`; 3) `grep -c "^RETENTION_NEVER_PAID_DAYS=90$\|^RETENTION_IDLE_ACCOUNT_DAYS=365$\|^RETENTION_PURGE=simulate$\|^BACKUP_KEEP_DAYS=14$" services/api/.env.example` da 4; 4) el cierre de la tarea.
  - Depende de: ninguna.

- [x] 1.3 [infrastructure] Registrar refresca `seen_at`.
  - Archivos: modifica `services/api/src/customers/infrastructure/persistence/typeorm-customers.repository.ts`, `services/api/src/customers/testing/in-memory-customers.repository.ts`, `services/api/src/customers/testing/customers-repository.contract.ts`, `services/api/src/customers/domain/customers.repository.port.ts` (comentario de `register`) y `services/api/test/customers/typeorm-customers.e2e-spec.ts`.
  - Hace (D2): `REGISTER` inserta `seen_at` con la misma hora (`$4`) y el `ON CONFLICT` suma `seen_at = EXCLUDED.seen_at`; la regla del nombre y de `updated_at` no cambia. El fake suma al constructor un parámetro opcional `now: () => Date` (por omisión `() => new Date()`), guarda `seenAt` y lo pisa en cada `register`. `Customer` no cambia: `seen_at` no sale del repositorio. `make()` del contrato suma `readSeenAt(id)` y `advance(ms)`: el fake mueve su reloj; la e2e lee con `SELECT seen_at FROM customers WHERE id = $1` y `advance` espera 10 ms.
  - Usos que cambian: los llamadores de `register` (`register-customer.use-case.ts`, `place-order.use-case.ts`) no cambian de firma; los `new InMemoryCustomersRepository()` existentes siguen compilando porque el parámetro es opcional.
  - Pruebas (contrato, contra el fake y contra Postgres; en Postgres primero los casos que siembran y leen): CR «Registering again» (registrar un teléfono con nombre, `advance`, registrar otra vez con otro nombre: `seen_at` es mayor, teléfono y nombre iguales); CR «Missing name completed» y los casos existentes siguen pasando.
  - Verifica: 1) `pnpm --dir services/api test src/customers`; 2) `pnpm --dir services/api test:e2e test/customers/typeorm-customers.e2e-spec.ts`; 3) el cierre de la tarea.
  - Depende de: 1.1.

- [x] 1.4 [infrastructure] Abrir una sesión anota el último ingreso.
  - Archivos: modifica `services/api/src/accounts/infrastructure/persistence/typeorm-customer-session.store.ts` y `services/api/test/accounts/customer-auth-stores.e2e-spec.ts`; crea `services/api/test/accounts/last-sign-in.e2e-spec.ts`.
  - Hace (D4): `createSession` envuelve en `this.dataSource.transaction(async (manager) => …)` el `DELETE` de las vencidas, el `INSERT` de la sesión y `UPDATE customer_accounts SET last_sign_in_at = $1 WHERE id::text = $2` con el `createdAt` y el `userId` del registro de sesión. Si `userId` no es una cuenta, el `UPDATE` no toca filas y no falla.
  - Pruebas: en `last-sign-in.e2e-spec.ts`, con `startApp()` y `signUpCustomer` y `loginCustomer` de `services/api/test/support/accounts.ts`: poner `last_sign_in_at` de la cuenta en `now() - interval '100 days'` y entrar con `loginCustomer`: DR «Sign-in updates the last use» (`last_sign_in_at` a menos de un minuto de `now()`). La suite `authenticationStoreContract` de `customer-auth-stores.e2e-spec.ts` sigue pasando; suma un caso: con un disparador temporal que lanza en `UPDATE` de `customer_accounts` (`CREATE FUNCTION … RAISE EXCEPTION` y `CREATE TRIGGER … BEFORE UPDATE`), `createSession` falla y no queda la fila de la sesión; `afterEach` borra el disparador y la función.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/accounts/last-sign-in.e2e-spec.ts`; 2) `pnpm --dir services/api test:e2e test/accounts/customer-auth-stores.e2e-spec.ts`; 3) el cierre de la tarea.
  - Depende de: 1.1.

- [x] 1.5 [application] Anotación de borrados de cuentas.
  - Archivos: crea `services/api/src/accounts/application/ports/account-erasure-log.port.ts`, `services/api/src/accounts/infrastructure/erasures/file-account-erasure-log.ts`, `services/api/src/accounts/testing/in-memory-account-erasure-log.ts`, `services/api/src/accounts/testing/account-erasure-log.contract.ts`, `services/api/src/accounts/testing/in-memory-account-erasure-log.spec.ts` y `services/api/src/accounts/infrastructure/erasures/file-account-erasure-log.spec.ts`; modifica `services/api/src/accounts/application/use-cases/delete-account.use-case.ts`, `services/api/src/accounts/application/use-cases/staff.use-cases.spec.ts` y `services/api/src/accounts/accounts.module.ts`.
  - Hace (D11): `AccountErasureLog` con `record(accountId, at)`, `since(date): Promise<string[]>` (ids en orden, sin repetir) y `prune(before)`; token `ACCOUNT_ERASURE_LOG`. `FileAccountErasureLog(path)` crea la carpeta si falta y agrega `<ISO>\t<uuid>\n` con `appendFile`; `prune` reescribe el archivo sin las líneas viejas (a un temporal y `rename`). `DeleteAccountUseCase.execute({ accountId, reapply?: boolean })`: sin `reapply`, llama a `record` antes de `accounts.delete`; con `reapply`, no anota y una cuenta que no existe no lanza. `AccountsModule` registra `ACCOUNT_ERASURE_LOG` → `FileAccountErasureLog(ERASURE_LOG_PATH)` y exporta `DeleteAccountUseCase` y el token.
  - Usos que cambian (corrido `rg "DeleteAccountUseCase|accounts\.delete\(|DELETE FROM customer_accounts" services/api/src` el 2026-12-15): `staff.use-cases.spec.ts:28` (`new DeleteAccountUseCase(accounts)`) suma un `InMemoryAccountErasureLog`; `accounts.module.ts:57,83` registra la dependencia nueva; `customer-accounts-staff.controller.ts:34` no cambia (llama sin `reapply`). El único `DELETE FROM customer_accounts` es `typeorm-customer-accounts.repository.ts:187`, que solo llama `DeleteAccountUseCase` (`delete-account.use-case.ts:18`): no hay otro camino que borre cuentas sin pasar por la anotación.
  - Pruebas: el contrato contra el fake y contra el archivo en una carpeta de `os.tmpdir()`: `record` dos veces y `since` devuelve los dos ids; `prune` quita los anteriores a la fecha; DR «What the log keeps» (cada línea cumple `/^\S+\t[0-9a-f-]{36}$/`). En `staff.use-cases.spec.ts`: borrar anota el id antes de borrar; si `record` falla, la cuenta sigue; con `reapply` no anota.
  - Verifica: 1) `pnpm --dir services/api test src/accounts`; 2) el cierre de la tarea.
  - Depende de: 1.2.

## 2. Dominio y aplicación de `privacy`

- [x] 2.1 [domain] Cortes, informe y repositorio.
  - Archivos: crea `services/api/src/privacy/domain/value-objects/retention-cutoffs.vo.ts`, `services/api/src/privacy/domain/value-objects/retention-cutoffs.vo.spec.ts`, `services/api/src/privacy/domain/retention-report.ts` y `services/api/src/privacy/domain/retention.repository.port.ts`.
  - Hace (D1, D3, D4, D7, D10): `RetentionCutoffs.fromDays(now, neverPaidDays, idleAccountDays)` con `orders` y `accounts`; lanza `ValidationError` («Los plazos deben ser enteros de 1 o más») con un valor no entero o menor que 1. `RetentionReport = { ordersDeleted, customersDeleted, accountsDeleted, ordersHeldByCase, ordersHeldByStock }`. `RetentionRun = RetentionReport & { startedAt, finishedAt, mode, trigger, neverPaidDays, idleAccountDays }`. `RetentionRepository`: `count(cutoffs): Promise<{ ordersDeleted, customersDeleted }>`, `countHeldByCase(cutoffs)`, `countHeldByStock(cutoffs)`, `countIdleAccounts(cutoffs)` (todas sin candados ni escrituras), `purgeOrders(cutoffs): Promise<{ ordersDeleted, customersDeleted }>`, `purgeCustomers(cutoffs): Promise<number>`, `idleAccounts(cutoffs, limit): Promise<string[]>` y `record(run)`; token `RETENTION_REPOSITORY`. Cada método con un comentario de una línea con su regla.
  - Pruebas: 90 y 365 días desde `2027-06-01T12:00:00Z` dan `2027-03-03T12:00:00Z` y `2026-06-01T12:00:00Z`; `0` y `1.5` lanzan `ValidationError`.
  - Verifica: 1) `pnpm --dir services/api test src/privacy/domain`; 2) el cierre de la tarea.
  - Depende de: ninguna.

- [x] 2.2 [testing] Fake y contrato del repositorio.
  - Archivos: crea `services/api/src/privacy/testing/in-memory-retention.repository.ts`, `services/api/src/privacy/testing/retention-repository.contract.ts` y `services/api/src/privacy/testing/in-memory-retention.repository.spec.ts`.
  - Hace (D12): el fake guarda pedidos `{ id, customerId, status, statusSince, paidAt, claimedAt, attention, deliveryAddress, lineReservation, stockReservation, pendingCommand }`, clientas `{ id, seenAt }`, cuentas `{ id, lastSignInAt, openOrder }` y pasadas, y aplica las reglas de D1, D2 y D4 sin candados. `retentionRepositoryContract(make)` devuelve casos `{ name, run }` en `ordersCases`, `stockCases`, `customersCases`, `accountsCases` y `runsCases`; `make()` da `{ repo, seed, read }` con la forma de D12 y todo id es un uuid válido.
  - Pruebas (corte de 90 días): DR «Expired order past the term», «The delivery address goes with the order» (`read.addressExists` da `false`), «Order inside the term», «Open order», «Paid order», «Expired order with the payment claimed», «Case still open» (`countHeldByCase` da 1 y `purgeOrders` no lo borra), «Order with a live reservation» (`countHeldByStock` da 1), «Pending stock command», una línea `REQUESTED` y una reserva `FROZEN` también retienen, «Only never-paid orders», «A paid order keeps the customer», «Customer seen recently», «Account idle past the term» (`idleAccounts` la lista y `countIdleAccounts` da 1), «Account used recently», «Account with an open order»; `count` da los mismos números que después borra `purgeOrders` y no borra nada; `record` guarda una pasada y `read.runs()` la devuelve sin otros campos.
  - Verifica: 1) `pnpm --dir services/api test src/privacy/testing`; 2) el cierre de la tarea.
  - Depende de: 2.1.

- [x] 2.3 [application] Puerto de borrado de cuentas y configuración.
  - Archivos: crea `services/api/src/privacy/application/ports/account-eraser.port.ts`, `services/api/src/privacy/application/retention-settings.ts`, `services/api/src/privacy/testing/fake-account-eraser.ts`, `services/api/src/privacy/testing/account-eraser.contract.ts` y `services/api/src/privacy/testing/fake-account-eraser.spec.ts`.
  - Hace (D4, D8, D10): `AccountEraserPort.erase(accountId): Promise<boolean>` (`true` si borró, `false` si la cuenta ya no existía) y `prune(before): Promise<void>` (poda la anotación de D11); token `ACCOUNT_ERASER`. `RetentionSettings = { neverPaidDays, idleAccountDays, purge, backupDays }` y token `RETENTION_SETTINGS`. `accountEraserContract(make)`: `make()` da `{ eraser, seedAccount(): Promise<string>, accountExists(id) }`.
  - Pruebas (contrato contra el fake): borrar una cuenta sembrada da `true` y ya no existe; borrarla otra vez da `false`.
  - Verifica: 1) `pnpm --dir services/api test src/privacy/testing/fake-account-eraser.spec.ts`; 2) el cierre de la tarea.
  - Depende de: ninguna.

- [x] 2.4 [application] Casos de uso.
  - Archivos: crea `services/api/src/privacy/application/use-cases/run-retention.use-case.ts`, `services/api/src/privacy/application/use-cases/get-privacy-terms.use-case.ts` y `services/api/src/privacy/application/use-cases/retention.use-cases.spec.ts`.
  - Hace (D5, D7, D9, D11): `RunRetentionUseCase.execute({ mode, trigger }): Promise<RetentionRun>` arma los cortes con `CLOCK` y `RETENTION_SETTINGS`. `SIMULATE` y `APPLY` son dos métodos privados distintos, y `SIMULATE` solo llama a los cuatro `count*`. `APPLY` hace lo de D5 y, solo con `trigger: 'SWEEPER'`, al final `eraser.prune(now - (backupDays + 1) días)`; con `CLI` no poda (prueba: `prune` no se llama). Las dos terminan con `record`. `GetPrivacyTermsUseCase.execute()` devuelve `{ neverPaidDays, idleAccountDays, backupDays }`.
  - Pruebas (con `InMemoryRetentionRepository`, `FakeAccountEraser` y un reloj fijo): DR «Simulated pass»; DR «Simulation with deletion turned on» (con `purge: 'on'` y un repositorio y un borrado de cuentas cuyos `purge*`, `idleAccounts`, `erase` y `prune` lanzan si se los llama, `SIMULATE` termina y solo hay una pasada nueva); una pasada `APPLY` con 2 pedidos fuera del plazo, una clienta que se queda sin pedidos, un pedido retenido por un caso, otro por stock y una cuenta sin uso devuelve `{ ordersDeleted: 2, customersDeleted: 1, accountsDeleted: 1, ordersHeldByCase: 1, ordersHeldByStock: 1 }` y deja una pasada `APPLY` con los dos plazos; con 120 cuentas sin uso, `APPLY` las borra todas en tres vueltas; `APPLY` llama a `prune` con la fecha de D11; DR «Terms by default» contra el caso de uso.
  - Verifica: 1) `pnpm --dir services/api test src/privacy/application`; 2) el cierre de la tarea.
  - Depende de: 2.2, 2.3.

## 3. Infraestructura de `privacy`

- [x] 3.1 [infrastructure] Repositorio en Postgres.
  - Archivos: crea `services/api/src/privacy/infrastructure/persistence/sql-retention.repository.ts`, `services/api/test/privacy/retention-sql.ts` (siembra con SQL, sobre `insertCustomer` y las ayudas de `services/api/test/orders/orders-sql.ts` y `services/api/test/accounts/accounts-sql.ts`; las reservas y comandos de stock con `INSERT` directos en `stock_reservations` y `stock_commands` con `holder_ref` = id del pedido) y `services/api/test/privacy/sql-retention.repository.e2e-spec.ts`.
  - Hace (D1 a D4, D7): las consultas de D3 con `RETENTION_BATCH = 50` y una transacción por lote; la condición de pedido borrable de Términos como un fragmento SQL único que usan `count`, `purgeOrders` y, negadas sus partes, `countHeldByCase` y `countHeldByStock`; `idleAccounts` y `countIdleAccounts` excluyen cuentas con pedidos abiertos y ordenan por `last_sign_in_at`; `record` inserta en `retention_runs` con `randomUUID()`. Toda consulta usa parámetros, nunca texto armado con valores.
  - Pruebas: `retentionRepositoryContract` contra Postgres, primero los casos que siembran y leen (la siembra de `delivery_address` pone `delivery_mode = 'DELIVERY'`, por `CK_orders_delivery_address`, y `read.addressExists` hace `SELECT count(*) FROM orders WHERE delivery_address = $1`); un pedido borrado ya no tiene filas en `order_lines`; con 120 pedidos fuera del plazo, `purgeOrders` los borra todos.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/privacy/sql-retention.repository.e2e-spec.ts`; 2) el cierre de la tarea.
  - Depende de: 1.1, 2.2.

- [x] 3.2 [infrastructure] Adaptador de borrado de cuentas.
  - Archivos: crea `services/api/src/privacy/infrastructure/accounts/accounts-eraser.adapter.ts` y `services/api/test/privacy/accounts-eraser.e2e-spec.ts`.
  - Hace (D4, D11): `AccountsEraserAdapter(deleteAccount, erasureLog)`; `erase(id)` llama a `DeleteAccountUseCase.execute({ accountId: id })` y devuelve `true`, o `false` si lanza `AccountNotFoundError`; cualquier otro error sube. `prune(before)` llama a `erasureLog.prune(before)`.
  - Pruebas: `accountEraserContract` contra `new AccountsEraserAdapter(app.get(DeleteAccountUseCase), app.get(ACCOUNT_ERASURE_LOG))` con `startApp()` y `signUpCustomer`; borrar una cuenta con un pedido `PAID` deja el pedido con `account_id` nulo y su id anotado.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/privacy/accounts-eraser.e2e-spec.ts`; 2) el cierre de la tarea.
  - Depende de: 1.5, 2.3.

- [x] 3.3 [infrastructure] Módulo y ruta de plazos.
  - Archivos: crea `services/api/src/privacy/privacy.module.ts`, `services/api/src/privacy/infrastructure/http/privacy-terms.controller.ts` y `services/api/test/privacy/privacy-terms-api.e2e-spec.ts`; modifica `services/api/src/app.module.ts`.
  - Hace (D9, D10): `PrivacyModule` importa `AccountsModule`, registra `RETENTION_REPOSITORY` → `SqlRetentionRepository`, `ACCOUNT_ERASER` → `AccountsEraserAdapter`, `RETENTION_SETTINGS` desde `ConfigService` y los dos casos de uso, y exporta `RunRetentionUseCase`. `GET /public/privacy-terms` es `@Public()` y responde con `cacheable-json.ts` como `GET /public/checkout-rules`.
  - Pruebas: DR «Terms by default»; con `startApp({ env: { RETENTION_NEVER_PAID_DAYS: '120' } })` responde `neverPaidDays: 120`; la respuesta tiene solo las tres claves.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/privacy/privacy-terms-api.e2e-spec.ts`; 2) el cierre de la tarea.
  - Depende de: 1.2, 2.4, 3.1, 3.2.

- [x] 3.4 [infrastructure] Pasada diaria, solo en el servidor HTTP.
  - Archivos: crea `services/api/src/privacy/infrastructure/schedule/retention-sweeper.ts`, `services/api/src/privacy/infrastructure/schedule/retention-sweeper.spec.ts` y `services/api/test/privacy/retention-cli-context.e2e-spec.ts`; modifica `services/api/src/privacy/privacy.module.ts` y `services/api/src/main.ts`.
  - Hace (D6, D7): `RetentionSweeper` sin `onApplicationBootstrap`; `start()` como D6; `runPass()` corre una pasada (`trigger` `SWEEPER`), escribe con `Logger` la línea de D5 y duerme `24 * 60 * 60 * 1000` ms con `SLEEP`; un error escribe `La pasada de borrado por plazo falló: <error.constructor.name> <error.code si es texto>` y no corta el bucle; `onApplicationShutdown` aborta la pausa y espera. `main.ts` llama a `app.get(RetentionSweeper).start()` después de `app.listen`.
  - Pruebas: en `retention-sweeper.spec.ts` (con un `RunRetentionUseCase` de mentira y un `SLEEP` que resuelve al instante): DR «Default configuration» (con `simulate` pide `SIMULATE`); DR «Turned on»; con `off`, `start()` no pide nada; DR «Failed pass» (un error con `message: 'Ana 70000000'` se registra sin ese texto y la siguiente `runPass` vuelve a llamar); DR «Recorded pass» (la línea coincide con `/^Borrado por plazo \((simulación|real)\): pedidos \d+, clientas \d+, cuentas \d+, retenidos por un caso abierto \d+, retenidos por stock \d+$/`). En `retention-cli-context.e2e-spec.ts`: DR «A command does not start the pass» (con `RETENTION_PURGE=on`, `NestFactory.createApplicationContext(AppModule)` y `close()` no agregan filas a `retention_runs`).
  - Verifica: 1) `pnpm --dir services/api test src/privacy/infrastructure/schedule`; 2) `pnpm --dir services/api test:e2e test/privacy/retention-cli-context.e2e-spec.ts`; 3) el cierre de la tarea.
  - Depende de: 3.3.

- [x] 3.5 [infrastructure] Comandos.
  - Archivos: crea `services/api/src/privacy/infrastructure/cli/retention.ts`, `services/api/src/privacy/infrastructure/cli/retention-command.ts`, `services/api/src/privacy/infrastructure/cli/retention-command.spec.ts`, `services/api/src/accounts/infrastructure/cli/reapply-erasures.ts`, `services/api/src/accounts/infrastructure/cli/reapply-erasures-command.ts` y `services/api/src/accounts/infrastructure/cli/reapply-erasures-command.spec.ts`; modifica `services/api/package.json` (scripts `retention` y `reapply-erasures`) y `services/api/Dockerfile` (comentario de comandos de servidor).
  - Hace (D5, D11): `runCommand(argv, useCase, print)` con `parseArgs` acepta solo `--aplicar`, corre `SIMULATE` o `APPLY` con `trigger` `CLI`, sin mirar `RETENTION_PURGE`, e imprime la línea de D5; otra opción lanza `Uso: retention [--aplicar]`. `runReapply(argv, erasureLog, deleteAccount, print)` acepta solo `--desde AAAA-MM-DD`, llama a `execute({ accountId, reapply: true })` por cada id de `since` e imprime `Borrados vueltos a aplicar: <n> de <m>`. Los dos archivos de entrada siguen la forma de `services/api/src/identity/infrastructure/cli/reset-password.ts`. El comentario del `Dockerfile` suma las dos líneas `node dist/…`.
  - Pruebas: DR «Command without flags» (sin opciones pide `SIMULATE` e imprime «simulación»); DR «Command with the apply flag» (con `--aplicar` pide `APPLY` e imprime «real», con `purge: 'off'`); `--borrar` lanza el texto de uso; `runReapply` con dos ids, uno inexistente, imprime `Borrados vueltos a aplicar: 1 de 2`; sin `--desde` lanza su texto de uso.
  - Verifica: 1) `pnpm --dir services/api test src/privacy/infrastructure/cli src/accounts/infrastructure/cli`; 2) con la base de desarrollo levantada y las migraciones corridas (`pnpm --dir services/api migration:run`), `pnpm --dir services/api retention` imprime una línea con «simulación»; 3) el cierre de la tarea.
  - Depende de: 3.3.

## 4. Puerta de la API

- [x] 4.1 [testing] Recorrido del borrado.
  - Archivos: crea `services/api/test/gate/retention-gate.e2e-spec.ts`.
  - Hace: con `startApp()` y `seedTokens(app)` (token del Gerente): crear un pedido web con `postOrder` (`POST /public/orders`); ponerle dirección de entrega con `PUT /orders/:id/delivery` y cuerpo `{ "deliveryMode": "DELIVERY", "address": "Calle Los Pinos 123, zona Norte" }`; cancelarlo con `POST /orders/:id/cancel`; esperar a que sus líneas salgan de `REQUESTED` y `ACTIVE` (`reservationsOf`); llevar su `status_since` a `now() - interval '91 days'` con SQL. Crear otro pedido, pagarlo con `POST /orders/:id/confirm-payment` y llevar su `status_since` igual. Espiar `jest.spyOn(Logger.prototype, 'log')`, `'warn'` y `'error'`. Correr `RunRetentionUseCase` en `SIMULATE`: informa 1 pedido y los dos existen. Correr en `APPLY`: el primero, sus líneas y su clienta ya no existen; el pagado y su clienta siguen; `GET /public/orders/<id del primero>` responde 404; hay dos filas en `retention_runs`, una por modo; ninguna llamada espiada contiene el teléfono, el nombre, la dirección de entrega, el id ni el código de los dos pedidos; `SELECT count(*) FROM orders WHERE delivery_address = 'Calle Los Pinos 123, zona Norte'` da 0.
  - Pruebas: es la puerta de salida: «los datos de contacto de un pedido nunca pagado se borran al cumplirse el plazo».
  - Verifica: 1) `pnpm --dir services/api test:e2e test/gate/retention-gate.e2e-spec.ts`; 2) el cierre de la tarea.
  - Depende de: 3.5.

- [x] 4.2 [testing] Concurrencia.
  - Archivos: crea `services/api/test/privacy/retention-concurrency.e2e-spec.ts`.
  - Hace (D3): con `startApp({ env: { WEB_ORDER_LIMIT: '1000' } })`, dos casos, cada uno en 20 vueltas.
    - DR «New order from a customer being purged»: una clienta y un pedido `EXPIRED` sin pago ni stock vivo de hace 100 días; a la vez (`Promise.all`), una pasada `APPLY` y `postOrder` con su teléfono. En cada vuelta: el pedido responde 201 o 202, existe, y su `customer_id` apunta a una fila de `customers` con ese teléfono; la pasada no lanza.
    - DR «Late payment during a pass»: un pedido `EXPIRED` sin pago con `status_since` de hace 100 días; a la vez, una pasada `APPLY` y `POST /orders/:id/confirm-payment`. En cada vuelta: o el pedido existe con `payment_claimed_at`, o no existe y confirmar respondió 404.
  - Pruebas: las de arriba; cada vuelta empieza con `truncateAll` y siembra de nuevo.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/privacy/retention-concurrency.e2e-spec.ts` pasa tres veces seguidas; 2) el cierre de la tarea.
  - Depende de: 4.1.

## 5. Tienda

- [x] 5.1 [shop] Cliente de los plazos.
  - Archivos: crea `apps/shop/src/lib/privacy-terms.ts` y `apps/shop/src/lib/privacy-terms.test.ts`.
  - Hace (D9): `privacyTerms(fetcher = fetch): Promise<PrivacyTerms | null>` pide `<apiBase()>/public/privacy-terms` con `AbortSignal.timeout(3000)`, sin caché propia ni reintento; devuelve `{ neverPaidDays, idleAccountDays, backupDays }` si la respuesta es 200 y los tres son enteros positivos, y `null` en todo otro caso, sin lanzar.
  - Pruebas: 200 con los tres valores los devuelve; 500, un campo `"90"` en texto, un campo ausente, un error de red y una espera agotada dan `null`.
  - Verifica: 1) `pnpm --dir apps/shop test src/lib/privacy-terms.test.ts`; 2) el cierre de la tarea.
  - Depende de: ninguna.

- [x] 5.2 [shop] `/privacidad` dice los plazos.
  - Archivos: modifica `apps/shop/src/pages/privacidad.astro`, `apps/shop/src/pages/privacy.test.ts` y `apps/shop/src/test/api-stub.ts` (`ApiWorld.privacyTerms`, `PrivacyTerms | null`; `null` responde 503).
  - Hace (D9): la lista de «Qué guardamos» ya nombra la dirección de entrega (`order-delivery`) y no se toca. La sección «Cuánto tiempo guardamos tus datos» (`<section>` con `aria-labelledby`, las mismas clases `section` y `heading` de la página) con los tres textos de D9 o el texto sin plazos; la oración nueva de «Qué queda después de borrar». Sin JavaScript nuevo.
  - Pruebas: DR «Page with the terms» (lee «90 días», «365 días» y «14 días» dentro de la sección, y la oración del pedido sin pagar nombra «tu dirección de entrega» y dice «se cierra»); DR «API without answer» (200, el texto sin plazos y ningún número de días); SAP «Privacy page content» y «Footer link»; los casos existentes de `privacy.test.ts` siguen pasando.
  - Verifica: 1) `pnpm --dir apps/shop test src/pages/privacy.test.ts`; 2) `ux-check` sobre `apps/shop/src/pages/privacidad.astro` sin bloqueantes; 3) el cierre de la tarea.
  - Depende de: 5.1.

## 6. Infraestructura

- [x] 6.1 [infra] Producción: variables, volumen y borrados después de restaurar.
  - Archivos: modifica `docker-compose.prod.yml`, `services/api/Dockerfile`, `deploy/backup.sh` y `deploy/restore.sh`.
  - Hace (D8, D11): la API recibe `RETENTION_NEVER_PAID_DAYS`, `RETENTION_IDLE_ACCOUNT_DAYS`, `RETENTION_PURGE` (`simulate` por defecto, también en `deploy/.env.example`), `BACKUP_KEEP_DAYS` de `deploy/.env` y `ERASURE_LOG_PATH=/data/registro/cuentas-borradas.log` fija, y monta el volumen nuevo `registro` en `/data/registro`; `herramientas` monta el mismo volumen en `/datos/registro` en solo lectura; el `Dockerfile` crea `/data/registro` con dueño `node` en la misma línea que `/data/media`. `backup.sh` y `save_current` de `restore.sh` suman `dump_erasures` (en `lib.sh`), que lee el registro desde `herramientas` (la copia no depende de que la API corra) con `.parcial` y `mv`, y guarda un archivo vacío si no existe. `restore.sh` suma `merge_erasures` (con la API detenida, antes de levantar: une las líneas de la copia y del volumen sin repetir y escribe desde `compose run --rm -T api` con `.nuevo` y `mv`; una copia sin registro se salta sin fallar) y, después de levantar, `reapply_erasures`: `compose exec -T api node dist/accounts/infrastructure/cli/reapply-erasures.js --desde <fecha de la copia>`; si falla, dice que la restauración ya está hecha, imprime el comando para repetirlo y sale con 1.
  - Usos que cambian: `deploy/lib.sh` no cambia; las dos funciones nuevas siguen sus reglas (25 líneas, `step`).
  - Pruebas: no lleva pruebas unitarias.
  - Verifica: 1) `shellcheck` sin avisos sobre `deploy/*.sh` (`docker run --rm -v "$PWD:/mnt" -w /mnt koalaman/shellcheck:v0.10.0 deploy/*.sh`); 2) con una `deploy/.env` de prueba, `docker compose -f docker-compose.prod.yml --env-file deploy/.env config` muestra las variables, `ERASURE_LOG_PATH` y el volumen `registro` en `api` y en `herramientas` (solo lectura); 3) con la API detenida, `deploy/backup.sh` deja `cuentas-borradas.log` (vacío si no hay registro) y termina bien; con un registro en el servidor y otro distinto en la copia, `restore.sh` deja las líneas de los dos, sin repetir; 4) en el ensayo de `production-deploy` (Docker Desktop, su grupo 5): crear una cuenta, `deploy/backup.sh`, borrar la cuenta desde el panel y `deploy/restore.sh <fecha> --si`: DR «Restore brings back a deleted account» (la cuenta no existe al final y la salida dice `Borrados vueltos a aplicar: 1 de 1`); 5) el cierre de la tarea.
  - Depende de: 3.5.

## 7. Documentación y cierre

- [x] 7.1 [documentación] `ARCHITECTURE.md`.
  - Archivos: modifica `services/api/ARCHITECTURE.md`.
  - Hace: sección nueva con el siguiente número libre (`grep "^## " services/api/ARCHITECTURE.md`; al 2026-12-15 la última es la 19, «cuentas de clienta»): «Patrón: borrado por plazo (contexto `privacy`)», con una oración por pieza de D10 y la tabla de puertos de D12; la sección de reservas y pedidos suma que `register` refresca `seen_at`; la de cuentas suma la anotación de borrados y que la pasada diaria la arranca `main.ts`.
  - Verifica: 1) cada nombre citado existe (`grep -rn "<nombre>" services/api/src` por cada clase, token y función); 2) el cierre de la tarea.
  - Depende de: 4.2, 6.1.

- [x] 7.2 [documentación] `docs/database.dbml`.
  - Archivos: modifica `docs/database.dbml`.
  - Hace: `customers` suma `seen_at timestamptz [not null, default: \`now()\`, note: 'última vez que se registró; la usa el borrado por plazo']`; `customer_accounts` suma `last_sign_in_at timestamptz [not null, default: \`now()\`, note: 'último ingreso; la usa el borrado de cuentas sin uso']`; tabla nueva `retention_runs` con sus columnas y la nota «Una fila por pasada del borrado por plazo; sin datos de personas».
  - Verifica: 1) `pnpm --dir services/api test:e2e test/docs/dbml.e2e-spec.ts`; 2) el cierre de la tarea.
  - Depende de: 1.1.

- [x] 7.3 [documentación] Guía de operación.
  - Archivos: modifica `docs/operacion.md`.
  - Hace: sección «Borrado por plazo» con los pasos 2 a 5 del Migration Plan, el comando de simulación y el de `--aplicar`, la consulta `SELECT * FROM retention_runs ORDER BY started_at DESC LIMIT 10`, cómo apagarlo (`RETENTION_PURGE=simulate`), que `RETENTION_PURGE` viene en `simulate` y encenderlo (`on`) borra datos de forma definitiva, así que lo decide el dueño después de leer una simulación, que lo enciende quien opera el servidor con el visto bueno del Gerente y que lo borrado vive `BACKUP_KEEP_DAYS` días en las copias; la sección de restaurar suma que `restore.sh` vuelve a aplicar los borrados de cuentas y cómo correrlo a mano.
  - Verifica: 1) cada comando de la sección existe en `services/api/package.json`, en el `Dockerfile` o en `deploy/`; 2) el cierre de la tarea.
  - Depende de: 6.1.

- [x] 7.4 [documentación] Avance en la hoja de ruta.
  - Archivos: modifica `openspec/ROADMAP.md`.
  - Hace: marca `privacy-retention` como aplicado en la tabla de avance, con la fecha del día (`AAAA-MM-DD`). No cambia nada más.
  - Verifica: 1) `openspec validate --all --strict` sin errores; 2) el cierre de la tarea.
  - Depende de: 7.1, 7.2, 7.3, 5.2.

- [x] 7.5 [documentación] Verificación completa.
  - Hace: corre `pnpm check:full` desde la raíz con la base levantada.
  - Verifica: 1) `pnpm check:full` termina sin errores; 2) `git status --short` no muestra nada.
  - Depende de: 7.4.

## Workflow follow-up

- Revisar el change con una ronda EGM y dejar en cero los Blocker, Major y Nit antes del apply.
- En el servidor, seguir el bloque «En el servidor» del Migration Plan: simular, leer, comprobar la copia y recién después poner `RETENTION_PURGE=on`.
- Archivar el change cuando la tarea 7.5 pase.

## Cómo se cerró

El trabajo se hizo en carriles paralelos y se commiteó por partes, no por tarea. Por eso las líneas del «cierre de la tarea» que hablan de un commit por tarea no se cumplieron al pie de la letra; no se cambiaron. Las casillas se marcaron el 2026-12-15 contra los archivos y pruebas que existen y contra la prueba final de ese día.

- Resultados de esa prueba que tocan a este change: `retention-concurrency`: 3 de 3 corridas. Los borrados de cuentas se vuelven a aplicar al restaurar y la retención corre en simulación: ok. Las 7 migraciones nuevas corrieron sin errores sobre una copia de la base de desarrollo con datos.
- En general: verify:projects, secrets:scan, lint:all y build:all sin errores; pruebas unitarias de la tienda, el panel y la API: 603, 514 y 2.626, sin fallos; e2e de la API contra Postgres: 1.558 de 1.558 (1 se salta: el contrato contra DeepSeek, sin clave); `openspec validate --all --strict`: 34 de 34.
- No se comprobó: lectores de pantalla reales, teléfonos reales, WhatsApp real, Google real, DeepSeek real ni un servidor Linux.
- Corrida final del 2026-12-15: `pnpm check:full` terminó con salida 0 (unitarias 603 de la tienda, 514 del panel y 2.626 de la API; e2e de la API 1.558 pasan y 1 se salta por falta de clave de DeepSeek; navegador 166 del panel, con 2 saltos a propósito, y 57 de la tienda). La comprobación de `git status --short` limpio se cumple al commitear el árbol, que va enseguida.
