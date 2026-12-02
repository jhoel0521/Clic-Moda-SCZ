# Tasks

## Cómo se ejecutan estas tareas

- **Dónde.** Todas las tareas son de `services/api`, salvo las del grupo 15, que dicen dónde van. Las rutas se escriben completas desde la raíz del repositorio. Las decisiones citadas (D1 a D12, «Puertos nuevos y firmas», «Pruebas de contrato por puerto») son secciones de `design.md`. Los escenarios se citan con el prefijo de su spec: CC (`cart-codes`), CR (`customer-registry`), MT (`movement-types`), OL (`order-lifecycle`), PC (`product-catalog`), SCQ (`stock-command-queue`), SE (`stock-events`), SR (`stock-reservations`) y WS (`warehouse-stock`).
- **Qué corre el hook.** `.husky/pre-commit` corre `pnpm verify:projects`, `lint-staged` (secretos), `pnpm lint:all`, `pnpm test:all` (solo `*.spec.ts`) y `pnpm build:all` en los tres proyectos. **No** corre las e2e (`*.e2e-spec.ts`) ni los contratos contra Postgres. La tarea que las nombra en «Verifica» las corre a mano antes del commit, con la base levantada (`pnpm docker:up`).
- **Comando de las e2e.** `pnpm --dir services/api test:e2e <archivo>`, sin `--` (pnpm pasa el archivo a Vitest; con `--` se corren todas). El script compila antes. Vitest corta cada prueba a los 5 s y cada gancho a los 10 s: una prueba que espera a trabajadores reales fija su propio plazo (`it(nombre, fn, ms)` y `beforeAll(fn, ms)`).
- **Una sola base de pruebas** (`clic_moda_test`, `fileParallelism: false`): las e2e y las migraciones van en serie, nunca dos a la vez, ni siquiera desde árboles distintos.
- **Trabajadores en las e2e.** `useTestDatabase` apaga la cola, el despachador, el barrido y la conciliación de pedidos, y deja `ORDER_SETTLE_WAIT_MS=0` (tarea 0.1): crear y confirmar responden 202 y la prueba avanza el trabajo con `drainAll` (tarea 0.3). Una e2e que necesita otros valores arranca con `startApp({ env })` (tarea 0.2), que reemplaza `ConfigService`. Cambiar `process.env` dentro de una prueba no sirve, porque `ConfigModule.forRoot` valida el entorno al importar `app.module.ts`.
- **Reglas que el lint hace cumplir.** Funciones de 25 líneas como máximo, también en las pruebas. `domain` no importa frameworks; `application` solo importa `@nestjs/common` y el dominio. Un contexto no importa código de otro fuera de un adaptador de infraestructura o de `testing/`.
- **Paralelismo.** Dos tareas corren a la vez solo en árboles de trabajo separados (`git worktree add`), cada una en su rama, que se integra a `feat/orders-reservations` antes de la tarea que depende de ella. En un mismo árbol el hook de un agente ve los cambios sin confirmar de otro.
- **Cierre de cada tarea.** Un commit en español con el formato del repo (`feat(orders): …`, `test(inventory): …`, `docs(api): …`), que marca su casilla `[x]` en este archivo. Sin `Co-Authored-By`, sin enlaces de sesión y nunca con `--no-verify`. El hook tarda cerca de 1 minuto.
- **Si el texto de una tarea choca con el código o con `design.md`**, se para y se informa; no se decide por cuenta propia.

### Orden de los grupos

| Orden | Grupo | Puede ir en paralelo (en otro árbol) con |
|---|---|---|
| 1 | 0. Soporte de pruebas | — |
| 2 | 1. Configuración y piezas compartidas | 1.3, 1.4 y 1.5 entre sí; los tres con los grupos 4, 7 y 8 |
| 3 | 2. Migraciones | 4, 7 y 8 (que no corren e2e) |
| 4 | 3. Registro de suscriptores | 4, 7 y 8 |
| 5 | 4. Dominio de la reserva | 7 y 8 |
| 6 | 5. Persistencia y procesamiento de inventario | 7 y 8 (el grupo 5 va en serie: comparte `inventory.rows.ts`, el adaptador, el fake y el contrato) |
| 7 | 6. Aplicación, barrido y cableado de inventario | 7 y 8 |
| 8 | 7. Clientas | 4, 5, 6 y 8 |
| 9 | 8. Dominio del pedido | 4, 5, 6 y 7 |
| 10 | 9. Puertos y fakes del pedido | — (comparten `src/orders/testing/`) |
| 11 | 10. Casos de uso del pedido | 10.5 a 10.9 entre sí, después de 10.4 |
| 12 | 11. Infraestructura del pedido | — (comparten `orders.module.ts` y la e2e de contratos) |
| 13 | 12. Suscriptores | 12.1 y 12.2 entre sí (sin correr e2e a la vez) |
| 14 | 13. Rutas | — |
| 15 | 14. Puerta de salida del Bloque 1 | — (todas son e2e) |
| 16 | 15. Documentación y cierre | 15.1 a 15.5 entre sí; 15.6 al final |

## 0. Soporte de pruebas

- [ ] 0.1 [infrastructure] Volver a registrar los suscriptores tras vaciar la base y apagar el barrido en las pruebas.
  - Archivos: crea `services/api/test/support/events.ts` y `services/api/test/support/harness.e2e-spec.ts`. Modifica `services/api/test/support/test-db.ts` (función `useTestDatabase`), `services/api/test/support/identity.ts` (función `resetDatabase`, líneas 19-21) y `services/api/test/support/http.ts` (función `resetCatalog`, al final).
  - Hace:
    - `registerSubscribersAgain(app: INestApplication): Promise<void>` en `events.ts`: `await app.get<EventDeliveriesPort>(EVENT_DELIVERIES).registerSubscribers(app.get(EventSubscriberRegistry).names(), new Date())`. Motivo: `truncateAll` y `resetCatalog` vacían `event_subscribers`, y `EventOutbox.publish` solo crea entregas para las filas que existen (design, Context «Soporte de pruebas»; D7 «Registro de suscriptores al arrancar»).
    - `resetDatabase(app)` llama a `registerSubscribersAgain(app)` después de `truncateAll`. `resetCatalog(app)` lo llama después de `reseedMovementTypes`. `truncateAll(dataSource)` (`test/support/db.ts`) no cambia: recibe solo un `DataSource` y los contratos e2e lo llaman sin app.
    - `useTestDatabase()` agrega `process.env.RESERVATION_SWEEPER = 'off'` (el barrido y la conciliación de pedidos comparten el interruptor, D4 y D6 «Conciliación de pedidos en tránsito») y `process.env.ORDER_SETTLE_WAIT_MS = '0'` (crear y confirmar no esperan, D7), cada una con su comentario. Las dos variables entran a `env.schema.ts` en la tarea 1.1; hasta entonces Zod las ignora sin error.
  - Pruebas: `harness.e2e-spec.ts`, caso «resetCatalog y resetDatabase vuelven a registrar los suscriptores»: `startApp()`, `app.get(EventSubscriberRegistry).register({ name: 'prueba.registro', handle: async () => {} })`, `resetCatalog(app)` y `SELECT count(*) FROM event_subscribers WHERE name = 'prueba.registro'` vale 1; después `resetDatabase(app)` y vuelve a valer 1. Caso «useTestDatabase apaga el barrido y no espera»: `process.env.RESERVATION_SWEEPER` es `'off'` y `process.env.ORDER_SETTLE_WAIT_MS` es `'0'`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/support/harness.e2e-spec.ts` (base levantada); 2) `pnpm --dir services/api test:e2e test/inventory/inventory-api.e2e-spec.ts` (sigue pasando); 3) lo que corre el hook: `pnpm lint:all && pnpm test:all && pnpm build:all`.
  - Depende de: ninguna.

- [ ] 0.2 [infrastructure] `startApp` con variables propias y un gancho antes de iniciar.
  - Archivos: modifica `services/api/test/support/http.ts` (función `startApp`, líneas 17-22) y amplía `services/api/test/support/harness.e2e-spec.ts`.
  - Hace: nueva firma `startApp(options: { env?: Record<string, string>; beforeInit?: (app: INestApplication<App>) => void | Promise<void> } = {}): Promise<INestApplication<App>>`.
    - Con `env`, compila con `.overrideProvider(ConfigService).useValue(new ConfigService(envSchema.parse({ ...process.env, ...options.env })))`. `ConfigService.get` busca primero en su configuración interna, así que todo `useFactory` que inyecta `ConfigService` recibe esos valores: la base de datos, los trabajadores, `RESERVATION_SETTINGS`, `ORDER_SETTINGS` y el throttler. Se comprobó que así `STOCK_QUEUE_WORKER='on'` arranca `StockCommandProcessor`.
    - Después de `createNestApplication` y antes de `app.init()` llama a `await options.beforeInit?.(app)`.
    - Sin opciones se comporta igual que hoy.
  - Pruebas: `harness.e2e-spec.ts`:
    - «startApp con env cambia la configuración que ve la app»: `startApp({ env: { STOCK_QUEUE_WORKER: 'on', STOCK_QUEUE_POLL_MS: '777' } })`, `app.get(ConfigService).get('STOCK_QUEUE_WORKER')` es `'on'` (el entorno de prueba lo fuerza a `off`, así que la prueba falla si la anulación no funciona) y `get('STOCK_QUEUE_POLL_MS')` es `777`. Cierra la app.
    - «beforeInit corre antes de iniciar»: con `vi.spyOn(EventDispatcher.prototype, 'onApplicationBootstrap')` que anota `'bootstrap'` en una lista y un `beforeInit` que anota `'beforeInit'`, la lista queda `['beforeInit', 'bootstrap']`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/support/harness.e2e-spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/inventory-api.e2e-spec.ts`; 3) el hook.
  - Depende de: 0.1.

- [ ] 0.3 [infrastructure] Ayudas para avanzar el trabajo y sembrar stock.
  - Archivos: crea `services/api/test/support/work.ts` y amplía `services/api/test/support/harness.e2e-spec.ts`.
  - Hace:
    - `drainAll(app: INestApplication, maxRounds = 10_000): Promise<number>`: repite `const processed = await app.get(ProcessNextStockCommandUseCase).execute()` y `const delivered = await app.get(EventDispatcher).dispatchOnce(new Date())` hasta una vuelta en la que `processed === null` y `delivered === false`. Si llega a `maxRounds`, lanza `new Error('drainAll no terminó')`. Devuelve la cantidad de vueltas. Una entrega reprogramada a futuro por un fallo no se toma.
    - `stockedVariant(app: INestApplication, onHand: number): Promise<string>`: crea la variante con `insertVariant(app.get(DataSource), { sku: <aleatorio>, productName: <aleatorio> })` (`services/api/test/inventory/inventory-sql.ts`), inserta `INSERT INTO stock_levels (variant_id, on_hand) VALUES ($1, $2)` y devuelve el id como texto.
    - La ayuda para llevar un pedido a `EXPIRED` necesita el barrido y la construye la tarea 6.5 (`expireNow`).
  - Pruebas: `harness.e2e-spec.ts`, caso «drainAll aplica la cola y entrega los eventos»:
    - arranca con `startApp({ beforeInit })` y un `beforeInit` que registra un suscriptor de prueba que guarda los tipos que recibe;
    - corre `resetCatalog(app)` y `stockedVariant(app, 0)`;
    - encola con `app.get(EnqueueStockCommandUseCase).execute(new EnqueueStockCommand(variantId, 'RECEIVE', 3, 'Prueba harness', 'u-1'))` y corre `drainAll(app)`;
    - el comando queda `APPLIED`, `stock_levels.on_hand` vale 3, el suscriptor recibió un `stock.applied` y `SELECT count(*) FROM event_deliveries WHERE status = 'pending'` vale 0.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/support/harness.e2e-spec.ts`; 2) el hook.
  - Depende de: 0.2.

## 1. Configuración y piezas compartidas

- [ ] 1.1 [shared] Variables nuevas del entorno.
  - Archivos: modifica `services/api/src/shared/infrastructure/config/env.schema.ts` (objeto `envSchema`) y `services/api/src/shared/infrastructure/config/env.schema.spec.ts` (constante `DEFAULTS` y casos nuevos).
  - Hace: agrega las 14 variables de D12, cada una con un comentario de una línea:
    - `RESERVATION_TTL_SECONDS: z.coerce.number().int().min(1).max(86400).default(1800)`.
    - `RESERVATION_CONFIRM_HOLD_SECONDS: …min(60).max(3600).default(900)`.
    - `RESERVATION_SWEEPER: z.enum(['on', 'off']).default('on')`.
    - `RESERVATION_SWEEP_MS: …min(100).max(30000).default(15000)`.
    - `ORDER_MAX_PAIRS_PER_CUSTOMER: …min(1).max(20).default(2)`.
    - `ORDER_SETTLE_WAIT_MS: …min(0).max(15000).default(5000)`.
    - `ORDER_RESERVING_TIMEOUT_SECONDS: …min(5).max(3600).default(120)` y `ORDER_CONFIRMING_TIMEOUT_SECONDS: …min(5).max(3600).default(120)`.
    - `CART_MAX_LINES: …min(1).max(50).default(10)` y `CART_MAX_UNITS: …min(1).max(50).default(10)`.
    - `CART_TTL_SECONDS: …min(60).max(604800).default(86400)`.
    - `CART_ISSUE_LIMIT: …min(1).max(1000).default(20)` y `CART_ISSUE_WINDOW_SECONDS: …min(1).max(86400).default(600)`.
    - `TRUST_PROXY: z.string().min(1).default('loopback')`. Su interpretación la hace la tarea 1.2.
  - Pruebas: en `env.schema.spec.ts`, `DEFAULTS` suma las 14 con sus valores por defecto: el caso existente compara el objeto entero con `toEqual` y falla si falta una. Casos nuevos: `RESERVATION_SWEEP_MS` de 30001 y de 99 se rechazan y 30000 y 100 se aceptan; `ORDER_SETTLE_WAIT_MS` de 0 se acepta y de 15001 se rechaza; `RESERVATION_TTL_SECONDS` de 0 se rechaza; `RESERVATION_SWEEPER` de `'x'` se rechaza. En `test/config.e2e-spec.ts`, SR «Out-of-range period stops the start»: con `process.env.RESERVATION_SWEEP_MS = '31000'` (y la variable en la lista `KEYS` que restaura `snapshotEnv`), `compileConfig()` rechaza con un error cuyo texto contiene `RESERVATION_SWEEP_MS`.
  - Verifica: 1) `pnpm --dir services/api test src/shared/infrastructure/config/env.schema.spec.ts`; 2) `pnpm --dir services/api test:e2e test/config.e2e-spec.ts`; 3) el hook.
  - Depende de: ninguna.

- [ ] 1.2 [shared] `configureHttp` compartida entre `main.ts` y las pruebas, con `TRUST_PROXY`.
  - Archivos: crea `services/api/src/shared/infrastructure/http/configure-http.ts`, `services/api/src/shared/infrastructure/http/configure-http.spec.ts` y `services/api/test/shared/configure-http.e2e-spec.ts`. Modifica `services/api/src/main.ts` (función `bootstrap`, líneas 7-12) y `services/api/test/support/http.ts` (función `startApp`).
  - Hace (D9 «IP de la clienta»):
    - `parseTrustProxy(raw: string): boolean | number | string[]`: si es un entero (`/^\d+$/`), el número de saltos; `'true'` y `'false'`, el booleano; cualquier otro valor, la lista separada por comas, recortada y sin vacíos (incluye nombres de Express como `loopback`).
    - `configureHttp(app: NestExpressApplication, config: ConfigService<Env, true>): void` hace `app.set('trust proxy', parseTrustProxy(config.get('TRUST_PROXY', { infer: true })))`. Además registra con `app.use` un middleware: si la petición trae `x-forwarded-for` y `app.getHttpAdapter().getInstance().get('trust proxy fn')(req.socket.remoteAddress, 0)` es falso, escribe un `Logger.warn` una sola vez por proceso (una bandera a nivel de módulo).
    - `main.ts` crea la app con `NestFactory.create<NestExpressApplication>(AppModule)` y llama a `configureHttp(app, config)` antes de `setupDocs` y de `listen`.
    - `startApp` crea la app con `createNestApplication<NestExpressApplication>()` y llama a `configureHttp(app, app.get(ConfigService))` antes de `beforeInit`.
  - Pruebas:
    - `configure-http.spec.ts`: `'2'` da `2`; `'true'` da `true`; `'false'` da `false`; `'loopback'` da `['loopback']`; `'10.0.0.1, 10.0.0.0/8'` da `['10.0.0.1', '10.0.0.0/8']`.
    - `configure-http.e2e-spec.ts`, con `startApp({ env, beforeInit: (app) => app.use('/__ip', (req, res) => res.json({ ip: req.ip })) })`, una app por valor de `TRUST_PROXY`:
      - «con el valor por defecto se confía en la misma máquina»: `GET /__ip` con `X-Forwarded-For: 203.0.113.7` responde `ip: '203.0.113.7'`.
      - CC «How TRUST_PROXY is read»: con `TRUST_PROXY: '1'` y `X-Forwarded-For: 198.51.100.1, 203.0.113.7`, la IP es `'203.0.113.7'` (un salto); con `'false'`, la IP no es ninguna de las dos; con `'10.0.0.0/8'`, la petición llega desde la misma máquina, que está fuera de la subred, y la IP no es `'203.0.113.7'`.
      - CC «Untrusted forwarded header is warned once»: con `'false'` y `vi.spyOn(Logger.prototype, 'warn')`, dos peticiones con la cabecera dejan una sola llamada.
  - Verifica: 1) `pnpm --dir services/api test src/shared/infrastructure/http/configure-http.spec.ts`; 2) `pnpm --dir services/api test:e2e test/shared/configure-http.e2e-spec.ts`; 3) `pnpm --dir services/api test:e2e test/identity/auth-login.e2e-spec.ts` (`trust proxy` cambia `request.ip` también para el inicio de sesión; debe seguir pasando); 4) el hook.
  - Depende de: 1.1, 0.2.

- [ ] 1.3 [shared] Mover el reloj a `shared`, con sus usos en el mismo commit.
  - Archivos:
    - Crea `services/api/src/shared/application/clock.port.ts` (`ClockPort` y `CLOCK`, mismo texto que `src/inventory/application/ports/inventory.ports.ts:22-26`).
    - Crea `services/api/src/shared/infrastructure/clock/system-clock.ts` (`SystemClock`) y `services/api/src/shared/infrastructure/clock/clock.module.ts` (`ClockModule`: `providers: [{ provide: CLOCK, useClass: SystemClock }]`, `exports: [CLOCK]`).
    - Crea `services/api/src/shared/testing/fake-clock.ts` (`FakeClock` con `now()` y `advance(ms)`, copiado de `src/inventory/testing/fakes.ts:4-15`), `services/api/src/shared/testing/clock.contract.ts` y `services/api/src/shared/testing/clock.spec.ts`.
    - Borra `services/api/src/inventory/infrastructure/clock/system-clock.ts`, `FakeClock` de `src/inventory/testing/fakes.ts` y `ClockPort`/`CLOCK` de `inventory.ports.ts`.
    - Cambia los imports en `src/inventory/application/use-cases/`: `create-movement-type.use-case.ts:17`, `enqueue-stock-command.use-case.ts:33-34`, `get-queue-status.use-case.ts:12`, `process-next-stock-command.use-case.ts:6-7`, `review-event-deliveries.use-cases.ts:9`, `enqueue-with-type.spec.ts:4`, `inventory.use-cases.spec.ts:10` y `movement-types.use-cases.spec.ts:7`.
    - En `src/inventory/inventory.module.ts`: quita `{ provide: CLOCK, useClass: SystemClock }` (línea 74) y `CLOCK` de `exports` (línea 86), y agrega `imports: [ClockModule]`. Nadie fuera de `inventory` importa `CLOCK` hoy.
  - Hace: un solo `ClockPort`, un solo `SystemClock` y un solo `FakeClock`, que usan `inventory` y `orders` («Puertos nuevos y firmas», último punto; Ubicación, `shared`). `clockContract(label, make)`, donde `make` devuelve `{ clock: ClockPort; pass(ms: number): Promise<void> }`.
  - Pruebas: `clock.spec.ts` corre `clockContract` contra `FakeClock` (con `pass` igual a `advance`) y contra `SystemClock` (con `pass` igual a una espera real de `ms`). Casos del contrato: «dos lecturas seguidas nunca retroceden» y «tras `pass(20)` la hora avanzó al menos 20 ms». Caso solo del fake: «sin `advance` la hora no cambia» (tabla «Pruebas de contrato por puerto», fila `ClockPort`).
  - Verifica: 1) `pnpm --dir services/api test src/shared/testing/clock.spec.ts`; 2) `pnpm --dir services/api test`; 3) `pnpm --dir services/api test:e2e test/inventory/inventory-api.e2e-spec.ts` (la app arranca con `CLOCK` de `ClockModule`); 4) `grep -rn "inventory/infrastructure/clock" services/api/src` y `grep -n "FakeClock" services/api/src/inventory/testing/fakes.ts` no devuelven nada; 5) el hook.
  - Depende de: ninguna.

- [ ] 1.4 [shared] Espacios de candado consultivo en un solo archivo.
  - Archivos: crea `services/api/src/shared/infrastructure/database/advisory-locks.ts` y `services/api/src/shared/infrastructure/database/advisory-locks.spec.ts`. Quita `NS_ENQUEUE` y `NS_PROCESS` con su comentario de `src/inventory/infrastructure/persistence/inventory.rows.ts:106-109`. Cambia los imports en `src/inventory/infrastructure/persistence/typeorm-stock-commands.repository.ts:11` y `typeorm-stock-processing.adapter.ts:16-23`.
  - Hace: `export const NS_ENQUEUE = 1`, `NS_PROCESS = 2`, `NS_ORDER_CUSTOMER = 3` y `NS_ORDER_IDEMPOTENCY = 4`, con el comentario sobre por qué encolar y procesar no comparten clave (D8, último punto). `NS_ORDER_CUSTOMER` y `NS_ORDER_IDEMPOTENCY` quedan sin usar hasta la tarea 11.3; oxlint no marca exportaciones sin uso.
  - Pruebas: `advisory-locks.spec.ts` comprueba los cuatro valores exactos y que son distintos entre sí.
  - Verifica: 1) `pnpm --dir services/api test src/shared/infrastructure/database/advisory-locks.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts`; 3) el hook.
  - Depende de: ninguna.

- [ ] 1.5 [infrastructure] Fragmento SQL `PUBLISHED` exportado.
  - Archivos: crea `services/api/src/catalog/infrastructure/persistence/published.sql.ts`. Modifica `services/api/src/catalog/infrastructure/persistence/sql-public-catalog.reader.ts`: borra la constante local de las líneas 14-17 e importa la nueva.
  - Hace: `export const PUBLISHED`, con el mismo texto y comentario que hoy (producto activo, categoría activa y al menos una variante activa; usa los alias `p` y `c`). La usará `SqlCatalogPricing` (tarea 11.5, D9).
  - Pruebas: sin prueba nueva. La e2e del catálogo público cubre las cuatro consultas que usan el fragmento.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/catalog/public-catalog.e2e-spec.ts`; 2) el hook.
  - Depende de: ninguna.

## 2. Migraciones

- [ ] 2.1 [infrastructure] Migración `1794900000001-AddStockReservations` y su prueba.
  - Archivos: crea `services/api/src/shared/infrastructure/database/migrations/1794900000001-AddStockReservations.ts` (clase `AddStockReservations1794900000001`) y `services/api/test/inventory/reservation-migrations.e2e-spec.ts`.
  - Hace (D2 «Esquema», D12 punto 1). La primera línea es `import type { MigrationInterface, QueryRunner } from 'typeorm'` (ARCHITECTURE.md §8). Las sentencias van en arreglos `UP` y `DOWN`, como en `1794800000002-AddTypeCodeToStock.ts`.
    - `stock_commands`:
      - `DROP CONSTRAINT "CK_stock_commands_type"` y de nuevo `CHECK ("type" IN ('RECEIVE','WITHDRAW','ADJUST','RESERVE','RELEASE','EXPIRE','SELL'))`.
      - `ADD COLUMN "reservation_id" uuid`, `ADD COLUMN "holder_ref" character varying(64)` y `ADD COLUMN "line_no" smallint`.
      - `ALTER COLUMN "type_code" DROP NOT NULL`.
      - `CK_stock_commands_reservation`: `CHECK (("reservation_id" IS NOT NULL) = ("type" IN ('RESERVE','RELEASE','EXPIRE','SELL')))`.
      - `CK_stock_commands_holder`: `CHECK ("type" <> 'RESERVE' OR ("holder_ref" IS NOT NULL AND "line_no" IS NOT NULL))`.
      - `CK_stock_commands_type_code`: `CHECK (("type_code" IS NULL) = ("type" IN ('RESERVE','RELEASE','EXPIRE')))`.
      - `CREATE INDEX "IDX_stock_commands_reservation" ON "stock_commands" ("reservation_id")`.
    - `stock_reservations`:
      - Columnas: `id uuid` (`PK_stock_reservations`); `variant_id uuid NOT NULL` con `FK_stock_reservations_variant` a `product_variants(id)` `ON DELETE RESTRICT`; `holder_ref character varying(64)`; `line_no smallint`; `units integer NOT NULL` con `CK_stock_reservations_units CHECK ("units" >= 0)`; `status character varying(10) NOT NULL` con `CK_stock_reservations_status CHECK ("status" IN ('ACTIVE','FROZEN','SOLD','RELEASED','EXPIRED','REJECTED'))`; `expires_at`, `frozen_until` y `resolved_at` (`timestamptz`, nulos); `created_at` y `updated_at` (`timestamptz NOT NULL DEFAULT now()`).
      - CHECK de coherencia: `CK_stock_reservations_active CHECK ("status" <> 'ACTIVE' OR "expires_at" IS NOT NULL)`, `CK_stock_reservations_frozen CHECK ("status" <> 'FROZEN' OR "frozen_until" IS NOT NULL)` y `CK_stock_reservations_holder CHECK (("holder_ref" IS NOT NULL AND "line_no" IS NOT NULL) OR ("status" = 'RELEASED' AND "units" = 0))`.
      - Índices: `IDX_stock_reservations_due_active ("expires_at") WHERE "status" = 'ACTIVE'`, `IDX_stock_reservations_due_frozen ("frozen_until") WHERE "status" = 'FROZEN'`, `IDX_stock_reservations_holder ("holder_ref")` y el único `UQ_stock_reservations_line ("holder_ref", "line_no") WHERE "status" IN ('ACTIVE','FROZEN','SOLD')`.
    - `down`: primero `SELECT count(*)::int AS n FROM stock_commands WHERE type IN ('RESERVE','RELEASE','EXPIRE','SELL')`. Si `n > 0`, lanza `new Error(\`No se puede deshacer AddStockReservations: hay ${n} comandos de reserva\`)`. Si no, borra `stock_reservations`, el índice, los tres CHECK nuevos y las tres columnas; vuelve a `type_code SET NOT NULL`; y restaura `CK_stock_commands_type` con `('RECEIVE','WITHDRAW','ADJUST')` (texto de `1794400000003-CreateStockCommands.ts:26`).
  - Pruebas: `reservation-migrations.e2e-spec.ts`, con `newDataSource`, `undoUntil` y `restoreMigrations` de `test/inventory/legacy-migrations.ts`, `insertVariant` de `test/inventory/inventory-sql.ts` y `restoreMigrations` en `afterAll`. Una ayuda local `insertCommand(db, overrides)` inserta en `stock_commands` con todas las columnas obligatorias. Casos:
    - «los comandos anteriores quedan iguales»: `undoUntil(db, 'AddStockReservations1794900000001')`, `legacyPair(db, variant, ['RECEIVE', 4], true)`, foto de `SELECT id, type, type_code, quantity, status FROM stock_commands`, `restoreMigrations` y la misma foto.
    - «un RESERVE sin reservation_id se rechaza»: el error menciona `CK_stock_commands_reservation`.
    - «un RESERVE sin holder_ref se rechaza»: el error menciona `CK_stock_commands_holder`.
    - «type_code nulo solo en RESERVE, RELEASE y EXPIRE»: un `RECEIVE` sin `type_code` y un `RESERVE` con `type_code = 'SALE'` se rechazan con `CK_stock_commands_type_code`; un `SELL` con `'SALE'` se acepta.
    - «coherencia de stock_reservations»: una `ACTIVE` sin `expires_at` se rechaza; una `ACTIVE` sin `holder_ref` se rechaza; una `RELEASED` con 0 unidades y sin titular se acepta; dos `ACTIVE` con el mismo `(holder_ref, line_no)` se rechazan con `UQ_stock_reservations_line`.
    - «el down se niega con un comando de reserva y restaura sin ellos»: con un `RESERVE` válido, `undoUntil(db, 'AddStockReservations1794900000001')` falla con `/1 comandos de reserva/`; tras borrarlo, deshace, y `information_schema.columns` dice `is_nullable = 'NO'` para `stock_commands.type_code`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/inventory/reservation-migrations.e2e-spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/stock-migrations.e2e-spec.ts` (deshace por encima de esta migración); 3) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts`; 4) el hook.
  - Depende de: ninguna.

- [ ] 2.2 [infrastructure] Migraciones de clientas, pedidos y carritos, y tablas que vacían las pruebas.
  - Archivos: crea `services/api/src/shared/infrastructure/database/migrations/1794900000002-CreateCustomers.ts` (`CreateCustomers1794900000002`), `services/api/src/shared/infrastructure/database/migrations/1794900000003-CreateOrders.ts` (`CreateOrders1794900000003`) y `services/api/test/orders/order-migrations.e2e-spec.ts`. Modifica `services/api/test/support/http.ts` (arreglo `CATALOG_TABLES`, línea 59) y amplía `services/api/test/support/harness.e2e-spec.ts`.
  - Hace (D12 puntos 2 y 3), con `import type` en la primera línea:
    - `customers`:
      - Columnas: `id uuid` (PK); `phone character varying(16) NOT NULL` (`UQ_customers_phone`); `name character varying(80)` (nulo); `created_at` y `updated_at` (`timestamptz NOT NULL DEFAULT now()`).
    - `orders`:
      - Identidad, clienta y origen: `id uuid` (PK); `number bigint GENERATED ALWAYS AS IDENTITY` (`UQ_orders_number`); `customer_id uuid NOT NULL` con FK a `customers(id)` `ON DELETE RESTRICT`; `source varchar(5) NOT NULL CHECK (IN ('AGENT','STAFF'))`.
      - Estado y entrega: `status varchar(10) NOT NULL CHECK (IN ('RESERVING','RESERVED','CONFIRMING','PAID','CANCELLED','EXPIRED','REJECTED'))`; `delivery_mode varchar(8) NOT NULL CHECK (IN ('DELIVERY','PICKUP'))`; `ref varchar(32)` con `CHECK ("ref" IS NULL OR "ref" ~ '^[a-z0-9_-]{1,32}$')`; `recipient_name varchar(80)`.
      - Intento y pago: `attempt smallint NOT NULL CHECK (>= 1)`; `status_since timestamptz NOT NULL` (cada cambio de estado lo fija, D6 «Acciones directas»); `payment_claimed_at timestamptz`; `payment_claimed_by text`; `paid_at timestamptz`.
      - Motivos: `reject_reason varchar(30)` con `CHECK (IS NULL OR IN ('INSUFFICIENT_STOCK','PROCESSING_FAILED'))`; `expire_reason varchar(30)` con `CHECK (IS NULL OR IN ('TTL','SALE_NOT_APPLIED','LATE_PAYMENT_NO_STOCK','STOCK_PROCESSING_FAILED','RESERVING_TIMEOUT'))`; `attention_reason varchar(30)` con `CHECK (IS NULL OR IN ('PAYMENT_TO_CONFIRM','LATE_PAYMENT_NO_STOCK','SALE_NOT_APPLIED','STOCK_PROCESSING_FAILED','RESERVING_TIMEOUT','EXPIRED_WITH_PAYMENT','SALE_AFTER_CLOSE','CANCELLED_WITH_PAYMENT'))`.
      - Origen del pedido e idempotencia: `cart_code char(8)`; `created_by text NOT NULL`; `idempotency_key varchar(64)` (`UQ_orders_idempotency`, nula si no llegó clave); `request_hash char(64) NOT NULL`.
      - Fechas: `created_at` y `updated_at`.
      - Índices: `IDX_orders_customer_status ("customer_id", "status")` y `IDX_orders_transit ("status_since") WHERE "status" IN ('RESERVING','CONFIRMING')`, para la conciliación (D6).
    - `order_lines`:
      - Columnas: `order_id uuid NOT NULL` con FK a `orders(id)`; `line_no smallint NOT NULL CHECK (>= 1)`; `variant_id uuid NOT NULL` con FK a `product_variants(id)` `ON DELETE RESTRICT`; `units integer NOT NULL CHECK (> 0)`; `price_cents integer NOT NULL CHECK (> 0)`; `sku citext NOT NULL` (mismo tipo que `product_variants.sku`); `reservation_id uuid NOT NULL` (`UQ_order_lines_reservation`); `reservation_status varchar(10) NOT NULL CHECK (IN ('REQUESTED','ACTIVE','SOLD','RELEASED','EXPIRED','REJECTED'))`.
      - PK `(order_id, line_no)`.
    - `carts`:
      - Columnas: `code char(8)` (PK); `lines jsonb NOT NULL`; `ref varchar(32)` con el mismo CHECK que `orders.ref`; `expires_at timestamptz NOT NULL`; `consumed_at timestamptz`; `order_id uuid` (D12 no le da FK); `created_at timestamptz NOT NULL DEFAULT now()`.
      - Índice `IDX_carts_expires ("expires_at")`.
    - `down`: borra en orden inverso.
    - `CATALOG_TABLES` suma `'customers'`, `'orders'` y `'carts'`, porque `resetCatalog` hace un solo `TRUNCATE … CASCADE` y `CASCADE` solo vacía las tablas que *referencian* a las listadas:
      - `order_lines` cae sola (FK a `orders` y a `product_variants`), y `stock_reservations` también (FK a `product_variants`).
      - `customers` no referencia ninguna tabla listada (es referenciada) y `carts` no tiene FK: sin listarlas, sobreviven al reset.
      - `resetCatalog` no usa `RESTART IDENTITY`, así que `orders.number` no vuelve a 1: ninguna prueba debe suponer el número.
  - Pruebas:
    - `order-migrations.e2e-spec.ts`:
      - «columnas»: `information_schema.columns` de `customers`, `orders`, `order_lines` y `carts` coincide con las listas de arriba.
      - «CHECK»: un pedido con `status = 'X'` y uno con `ref = 'Live Nov!'` se rechazan.
      - «número creciente»: dos pedidos insertados seguidos tienen el segundo `number` mayor que el primero.
      - «se deshace y se rehace»: `undoUntil(db, 'CreateCustomers1794900000002')` deja sin las tablas `customers` ni `orders`, y `restoreMigrations` las recrea.
    - `harness.e2e-spec.ts`, caso «resetCatalog vacía las tablas nuevas»: inserta una fila en `customers`, `orders`, `order_lines`, `carts` y `stock_reservations` (las dos últimas con una variante de `insertVariant`), corre `resetCatalog(app)` y las cinco tablas quedan en 0.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/order-migrations.e2e-spec.ts`; 2) `pnpm --dir services/api test:e2e test/support/harness.e2e-spec.ts`; 3) `pnpm --dir services/api test:e2e test/inventory/reservation-migrations.e2e-spec.ts`; 4) el hook.
  - Depende de: 2.1, 0.3.

## 3. Registro de suscriptores al arrancar

- [ ] 3.1 [shared] `EventDispatcher` registra los suscriptores en `onModuleInit`.
  - Archivos: modifica `services/api/src/shared/infrastructure/events/event-dispatcher.ts` (clase `EventDispatcher`) y `services/api/src/shared/infrastructure/events/event-dispatcher.spec.ts`. Crea `services/api/test/events/subscriber-registration.e2e-spec.ts`.
  - Hace (D7 «Registro de suscriptores al arrancar»):
    - La clase pasa a `implements OnModuleInit, OnApplicationBootstrap, OnApplicationShutdown`, con `async onModuleInit(): Promise<void> { await this.deliveries.registerSubscribers(this.registry.names(), new Date()); }`. Nest lo espera antes de cualquier `onApplicationBootstrap` y antes de `listen`.
    - `onApplicationBootstrap` (línea 36) no cambia y sigue síncrono. `dispatchOnce` (línea 49) sigue registrando.
  - Pruebas:
    - `event-dispatcher.spec.ts`: la línea 125 (`dispatcher.onApplicationBootstrap();`) **no cambia**. Sigue síncrona, así que no deja una promesa suelta ni rompe `typescript/no-floating-promises`, y los casos existentes registran con `dispatchOnce`. Caso nuevo «onModuleInit registra los suscriptores sin ninguna pasada»: `setup(a, b)`, `await dispatcher.onModuleInit()`, `publish()` y `(await store.stats(T0)).pending` vale 2, sin llamar a `dispatchOnce`.
    - `subscriber-registration.e2e-spec.ts`. No usa `resetCatalog`, `seedTokens` ni `resetDatabase`: vuelven a registrar y ocultarían un `onModuleInit` roto. En `beforeAll`, con `newDataSource()` de `test/inventory/legacy-migrations.ts`, corre `TRUNCATE event_subscribers CASCADE` y cierra ese `DataSource`. Después arranca con `startApp({ beforeInit })` y un `beforeInit` que registra el suscriptor `prueba.arranque`, que guarda los ids que recibe.
      - SE «First request after start»: sin llamar a `dispatchOnce`, `event_subscribers` contiene `prueba.arranque`. Un evento publicado con `app.get(DataSource).transaction((m) => app.get(EventOutbox).publish(m, { type: 'prueba.evento', aggregateId: randomUUID(), payload: {}, occurredAt: new Date() }))` tiene una entrega para `prueba.arranque`.
      - SE «Dispatcher off at start»: con `EVENT_DISPATCHER=off`, la entrega queda `pending`; después de llamar a `dispatchOnce()` hasta que devuelva `false`, queda `executed` y el suscriptor recibió el id.
  - Verifica: 1) `pnpm --dir services/api test src/shared/infrastructure/events/event-dispatcher.spec.ts`; 2) `pnpm --dir services/api test:e2e test/events/subscriber-registration.e2e-spec.ts`; 3) `pnpm --dir services/api test:e2e test/events/typeorm-events.e2e-spec.ts`; 4) el hook.
  - Depende de: 0.2.

## 4. Dominio de la reserva

- [ ] 4.1 [domain] Tipos de comando de reserva, estados, motivos e identificadores.
  - Archivos: modifica `services/api/src/inventory/domain/value-objects/command-values.ts`, `services/api/src/inventory/domain/value-objects/ids.vo.ts` y `services/api/src/inventory/domain/errors/inventory.errors.ts`. Crea `services/api/src/inventory/domain/value-objects/reservation-values.ts`. Amplía `services/api/src/inventory/domain/value-objects/value-objects.spec.ts`.
  - Hace (D2 «`CommandType` no se amplía»; Ubicación, `inventory` *domain*):
    - En `command-values.ts`: `RESERVATION_COMMAND_TYPES = ['RESERVE', 'RELEASE', 'EXPIRE', 'SELL'] as const`, `type ReservationCommandType` e `isReservationCommandType(raw: string): raw is ReservationCommandType`. `REJECT_REASONS` suma `'NOT_APPLICABLE'`, `'NOT_DUE'` y `'LINE_ALREADY_HELD'`. `COMMAND_TYPES`, `CommandType` y `parseCommandType` no cambian.
    - En `ids.vo.ts`: `ReservationId` con `of(raw)` y `generate()`, igual que `CommandId`. Un valor que no es uuid lanza `InvalidInventoryIdError('reserva', raw)`.
    - En `reservation-values.ts`: `RESERVATION_STATUSES = ['ACTIVE', 'FROZEN', 'SOLD', 'RELEASED', 'EXPIRED', 'REJECTED'] as const` y `type ReservationStatus`. El objeto de valor `HolderRef` recorta y exige de 1 a 64 caracteres (`varchar(64)`); si no cumple, lanza `InvalidHolderRefError`. `assertLineNo(n: number): number` exige un entero de 1 a 32767 (`smallint`); si no cumple, lanza `InvalidLineNoError`.
    - En `inventory.errors.ts`: `InvalidHolderRefError` e `InvalidLineNoError`, que extienden `ValidationError`.
  - Pruebas: `value-objects.spec.ts`: `ReservationId.of('x')` lanza; `HolderRef.of('')` y uno de 65 caracteres lanzan, y uno de 64 se acepta; `assertLineNo(0)` y `assertLineNo(1.5)` lanzan; `isReservationCommandType('RESERVE')` es `true` y `('RECEIVE')`, `false`; `parseCommandType('RESERVE')` sigue lanzando `InvalidCommandTypeError` (D2).
  - Verifica: 1) `pnpm --dir services/api test src/inventory/domain/value-objects/value-objects.spec.ts`; 2) el hook.
  - Depende de: ninguna.

- [ ] 4.2 [domain] Entidad `StockReservation`.
  - Archivos: crea `services/api/src/inventory/domain/entities/stock-reservation.entity.ts` y `services/api/src/inventory/domain/entities/stock-reservation.entity.spec.ts`. Agrega `IllegalReservationTransitionError` (extiende `ConflictError`, como `IllegalCommandTransitionError`) a `services/api/src/inventory/domain/errors/inventory.errors.ts`.
  - Hace (D2 «La fila de la reserva», D3, D5):
    - Propiedades: `{ id: ReservationId; holderRef: HolderRef | null; lineNo: number | null; variantId: VariantId; units: number; status: ReservationStatus; expiresAt: Date | null; frozenUntil: Date | null; createdAt: Date; updatedAt: Date; resolvedAt: Date | null }`.
    - Fábricas:
      - `static restore(props)`.
      - `static activate(input: { id; holderRef; lineNo; variantId; units }, now, ttlSeconds)`: `ACTIVE`, con `expiresAt = now + ttlSeconds * 1000`.
      - `static rejected(input, now)`: `REJECTED`, con `resolvedAt = now`.
      - `static preClosed(id, variantId, now)`: `RELEASED`, con 0 unidades, `holderRef` y `lineNo` nulos y `resolvedAt = now` (cierre previo, D2).
    - Lecturas: `get isLive` (`ACTIVE` o `FROZEN`); `dueAt(): Date | null` (`expiresAt` si está `ACTIVE`, `frozenUntil` si está `FROZEN`, si no `null`); `isDue(now)` (`dueAt() <= now`); `canFreeze(now)` (`ACTIVE` con `expiresAt > now`, o `FROZEN` con `frozenUntil > now`).
    - Cambios:
      - `freeze(now, holdSeconds)`: desde `ACTIVE` pasa a `FROZEN` con `frozenUntil = now + holdSeconds * 1000`; desde `FROZEN` no cambia nada. Lanza `IllegalReservationTransitionError` si `!canFreeze(now)`.
      - `close(status: 'SOLD' | 'RELEASED' | 'EXPIRED', now)`: solo desde `ACTIVE` o `FROZEN`, y fija `resolvedAt`. Desde un final lanza.
    - `snapshot` y los getters de cada propiedad. Lo usan el fake de la tarea 5.3 y la política de la tarea 4.5.
  - Pruebas: `stock-reservation.entity.spec.ts`: `activate` con TTL de 1800 da `expiresAt` 30 min después; forma de `preClosed`; `freeze` de una `ACTIVE` fija `frozenUntil` a 900 s; congelar de nuevo una `FROZEN` no mueve `frozenUntil`; `canFreeze` es `false` para una `ACTIVE` vencida y para una `FROZEN` con su plazo pasado (parte de dominio de SR «Frozen reservation past its hold» y «One of two reservations already overdue»); `close` desde `SOLD` lanza; `isDue` usa `frozenUntil` en una `FROZEN`.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/domain/entities/stock-reservation.entity.spec.ts`; 2) el hook.
  - Depende de: 4.1.

- [ ] 4.3 [domain] Entidad `ReservationCommand`.
  - Archivos: crea `services/api/src/inventory/domain/entities/reservation-command.entity.ts` y `services/api/src/inventory/domain/entities/reservation-command.entity.spec.ts`.
  - Hace (D2 «Columnas obligatorias compartidas» y «Claves de idempotencia»):
    - Propiedades: `{ id: CommandId; seq: number | null; reservationId: ReservationId; variantId: VariantId; type: ReservationCommandType; holderRef: HolderRef | null; lineNo: number | null; units: Quantity; reason: Reason; operator: Operator; typeCode: TypeCode | null; idempotencyKey: IdempotencyKey; requestHash: string; status: CommandStatus; rejectReason: RejectReason | null; attempts: number; availableAt: Date; acceptedAt: Date; resolvedAt: Date | null; movementId: MovementId | null }`.
    - Fábricas, todas con `now` como último argumento. Dejan el comando `PENDING`, con `attempts = 0`, `availableAt = acceptedAt = now` y `units = Quantity.positive(units)`.
      - `reserve({ reservationId, holderRef, lineNo, variantId, units }, now)`: clave `RESERVE:<reserva>`, motivo `Reserva`, operador `system:orders`, `typeCode` nulo.
      - `release({ reservationId, variantId, units }, now)`: clave `RELEASE:<reserva>`, motivo `Liberación de reserva`, operador `system:orders`, `typeCode` nulo.
      - `expire({ reservationId, variantId, units, dueAt, generation }, now)`: clave `EXPIRE:<reserva>:<dueAt.getTime()>`, más `:<generation>` si `generation > 0`. Motivo `Vencimiento de reserva`, operador `system:sweeper`, `typeCode` nulo.
      - `sell({ reservationId, variantId, units, orderNumber, confirmedBy }, now)`: clave `SELL:<reserva>`, motivo `Venta pedido ${orderNumber}`, operador `confirmedBy`, `typeCode = TypeCode.of('SALE')`.
    - `requestHash`: `sha256` hexadecimal de `JSON.stringify([clave, unidades, idVariante])`.
    - `static restore(props)`, `snapshot`, `reject(reason, now)`, `apply(now, movementId: MovementId | null)` y `scheduleRetry(attempts, retryAt)`, con la misma máquina `PENDING → APPLIED | REJECTED` que `StockCommand` (`stock-command.entity.ts:85-100`).
  - Pruebas: `reservation-command.entity.spec.ts`: las cuatro claves exactas; un `expire` con `generation` 999999 da una clave de 64 caracteres que `IdempotencyKey.of` acepta (D2: 7 + 36 + 13 + 2 + 6); los motivos y operadores exactos; `typeCode` nulo en `reserve`, `release` y `expire` y `SALE` en `sell` (parte de dominio de SCQ «Reservation commands and the type»); la misma entrada da el mismo `requestHash` y otras unidades dan otro; `apply` desde `REJECTED` lanza `IllegalCommandTransitionError`.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/domain/entities/reservation-command.entity.spec.ts`; 2) el hook.
  - Depende de: 4.1.

- [ ] 4.4 [domain] Eventos de reserva.
  - Archivos: crea `services/api/src/inventory/domain/events/reservation-events.ts` y `services/api/src/inventory/domain/events/reservation-events.spec.ts`.
  - Hace (D2 «Eventos de reserva»; Ubicación, `inventory` *domain*):
    - Constantes de tipo: `RESERVATION_ACTIVATED = 'reservation.activated'`, `RESERVATION_REJECTED = 'reservation.rejected'`, `RESERVATION_RELEASED = 'reservation.released'`, `RESERVATION_EXPIRED = 'reservation.expired'`, `RESERVATION_SOLD = 'reservation.sold'` y `RESERVATION_SALE_REJECTED = 'reservation.sale_rejected'`, con la unión `ReservationEventType`.
    - Payload: `ReservationEventPayload { reservationId: string; holderRef: string | null; lineNo: number | null; variantId: string; units: number; status: ReservationStatus; availableAfter: number; reason: RejectReason | null; occurredAt: string }`.
    - Una clase base `ReservationEvent` con `type`, `aggregateId` (el id de la reserva), `occurredAt` y `toPayload()`. Seis subclases (`ReservationActivated`, `ReservationRejected`, `ReservationReleased`, `ReservationExpired`, `ReservationSold` y `ReservationSaleRejected`), cada una con `static of(input: { reservationId; holderRef; lineNo; variantId; units; status }, availableAfter: number, occurredAt: Date, reason: RejectReason | null = null)`.
    - No llevan datos de personas, como `StockApplied`.
  - Pruebas: `reservation-events.spec.ts`: las claves de `toPayload()` de cada uno de los seis son exactamente las de `ReservationEventPayload` (lista blanca, parte de dominio de SR «Activated reservation event»); `type` es la constante y `aggregateId`, el id de la reserva.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/domain/events/reservation-events.spec.ts`; 2) el hook.
  - Depende de: 4.1.

- [ ] 4.5 [domain] `ReservationPolicy.decide`, la tabla de efectos de D2.
  - Archivos: crea `services/api/src/inventory/domain/reservation-policy.ts` y `services/api/src/inventory/domain/reservation-policy.spec.ts`.
  - Hace (D2 «Firmas», «Decisión pura y sentencias» y «Efecto de cada comando»):
    - Tipos:
      - `ReservationSettings { readonly ttlSeconds: number; readonly confirmHoldSeconds: number }`.
      - `ReservationState { reservation: StockReservation | null; lineHeld: boolean; level: StockLevel }`.
      - `ReservationDecision { outcome: 'APPLIED' | 'REJECTED'; rejectReason: RejectReason | null; write: 'INSERT' | 'UPDATE' | 'NONE'; reservation: StockReservation | null; reservedDelta: number; onHandDelta: number; fact: ReservationEventType | null }`. `reservation` es la fila a guardar, nueva o cambiada; nunca muta `state.reservation`, sino que la copia con `StockReservation.restore`.
    - `ReservationPolicy.decide(command: ReservationCommand, state: ReservationState, now: Date, settings: ReservationSettings): ReservationDecision` despacha a `decideReserve`, `decideRelease`, `decideExpire` y `decideSell`, de 25 líneas como máximo cada una. Las filas de la tabla «Efecto de cada comando» de D2:
      - `RESERVE` sin fila, línea libre y `u <= disponible`: `INSERT` `ACTIVE` (`activate` con `settings.ttlSeconds`), `reservedDelta = +u`, `APPLIED`, `reservation.activated`.
      - `RESERVE` sin fila, línea libre y `u > disponible`: `INSERT` `REJECTED`, `REJECTED` `INSUFFICIENT_STOCK`, `reservation.rejected`.
      - `RESERVE` sin fila y `lineHeld`: `INSERT` `REJECTED`, `REJECTED` `LINE_ALREADY_HELD`, `reservation.rejected`. La línea ocupada se mira antes que el stock.
      - `RESERVE` con fila: `NONE`, `REJECTED` `NOT_APPLICABLE`, sin evento.
      - `RELEASE` sobre `ACTIVE` o `FROZEN`: `UPDATE` a `RELEASED`, `reservedDelta = -u`, `APPLIED`, `reservation.released`.
      - `RELEASE` sin fila: `INSERT` `preClosed`, `APPLIED`, sin evento.
      - `RELEASE` sobre un final: `NONE`, `NOT_APPLICABLE`, sin evento.
      - `EXPIRE` sobre una viva que ya vence (`isDue(now)`): `UPDATE` a `EXPIRED`, `-u`, `APPLIED`, `reservation.expired`.
      - `EXPIRE` sobre una viva que no vence: `NONE`, `NOT_DUE`, sin evento.
      - `EXPIRE` sobre un final o sin fila: `NONE`, `NOT_APPLICABLE`, sin evento.
      - `SELL` sobre `ACTIVE` o `FROZEN`, aunque haya vencido: `UPDATE` a `SOLD`, `reservedDelta = -u`, `onHandDelta = -u`, `APPLIED`, `reservation.sold`. El adaptador escribe el movimiento y `stock.applied` porque `onHandDelta ≠ 0`.
      - `SELL` sobre `SOLD`: `NONE`, `NOT_APPLICABLE`, sin evento.
      - `SELL` sobre `RELEASED`, `EXPIRED`, `REJECTED` o sin fila: `NONE`, `NOT_APPLICABLE`, `reservation.sale_rejected`.
  - Pruebas: `reservation-policy.spec.ts`, un `it` por cada una de las 13 filas, cuyo nombre empieza con «D2:», más:
    - «RESERVE fija el vencimiento con el TTL de settings» (con `ttlSeconds: 1`, `expiresAt = now + 1 s`);
    - «SELL vende una ACTIVE vencida» (parte de dominio de SR «Sale of an overdue reservation not yet swept»);
    - «EXPIRE de una FROZEN vence por frozen_until y no por expires_at».
    - Partes de dominio de SR «Reservation accepted», «Reservation rejected», «Release of a sold reservation», «Reserve over an existing row» y «Expiry that is not due».
  - Verifica: 1) `pnpm --dir services/api test src/inventory/domain/reservation-policy.spec.ts`; 2) el hook.
  - Depende de: 4.2, 4.3, 4.4.

- [ ] 4.6 [application] Puertos de reserva, `ReservationDecider` y `RESERVATION_SETTINGS`.
  - Archivos: crea `services/api/src/inventory/domain/stock-reservations.repository.port.ts`, `services/api/src/inventory/domain/reservation-commands.repository.port.ts`, `services/api/src/inventory/application/ports/inventory.ports.spec.ts` y `services/api/test/inventory/inventory-wiring.e2e-spec.ts`. Modifica `services/api/src/inventory/application/ports/inventory.ports.ts` y `services/api/src/inventory/inventory.module.ts` (arreglo `providers`, líneas 67-77).
  - Hace («Puertos nuevos y firmas»; D12 «La aplicación no puede leer `ConfigService`»):
    - `stock-reservations.repository.port.ts`:
      - `DueReservation { reservationId: string; variantId: string; units: number; dueAt: Date; generation: number }`. `generation` es la generación siguiente a encolar: 0 si no hubo fallos (D4, «con la generación siguiente»).
      - `ReservationView { reservationId: string; status: ReservationStatus; expiresAt: Date | null; frozenUntil: Date | null; rejectReason: RejectReason | null }`.
      - `interface StockReservationsRepository { findDue(now: Date, limit: number): Promise<DueReservation[]>; freezeAll(holderRef: string, reservationIds: string[], now: Date, holdSeconds: number): Promise<boolean>; statusOf(reservationIds: string[]): Promise<ReservationView[]>; overdueCount(now: Date): Promise<number> }`.
      - `STOCK_RESERVATIONS_REPOSITORY = Symbol('StockReservationsRepository')`. No se exporta fuera de `inventory` («Puertos nuevos y firmas»).
    - `reservation-commands.repository.port.ts`: `interface ReservationCommandsRepository { enqueueAll(commands: ReservationCommand[]): Promise<void> }` y `RESERVATION_COMMANDS_REPOSITORY`.
    - `inventory.ports.ts`: `export type ReservationDecider = (command: ReservationCommand, state: ReservationState, now: Date, settings: ReservationSettings) => ReservationDecision`; reexporta `ReservationSettings`; `export const RESERVATION_SETTINGS = Symbol('ReservationSettings')`. Los tipos viven en el dominio (tarea 4.5) porque `ReservationPolicy` los usa y el dominio no importa la aplicación.
    - `InventoryModule`: `{ provide: RESERVATION_SETTINGS, inject: [ConfigService], useFactory: (config: ConfigService<Env, true>) => ({ ttlSeconds: config.get('RESERVATION_TTL_SECONDS', { infer: true }), confirmHoldSeconds: config.get('RESERVATION_CONFIRM_HOLD_SECONDS', { infer: true }) }) }`.
    - Los dos puertos de repositorio quedan sin implementación hasta las tareas 5.1 y 5.3: son solo tipos y no rompen el lint.
  - Pruebas:
    - `inventory.ports.spec.ts`: `const decider: ReservationDecider = ReservationPolicy.decide` compila (si la firma no coincide, fallan el lint con tipos y el build) y `typeof decider` es `'function'`.
    - `inventory-wiring.e2e-spec.ts`: con `startApp()`, `app.get(RESERVATION_SETTINGS)` es `{ ttlSeconds: 1800, confirmHoldSeconds: 900 }`; con `startApp({ env: { RESERVATION_TTL_SECONDS: '1' } })`, `ttlSeconds` vale 1.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/application/ports/inventory.ports.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/inventory-wiring.e2e-spec.ts`; 3) el hook.
  - Depende de: 4.5, 1.1, 0.2.

## 5. Persistencia y procesamiento de inventario

- [ ] 5.1 [infrastructure] `TypeOrmReservationCommandsRepository.enqueueAll`, su fake y su contrato.
  - Archivos:
    - Crea `services/api/src/inventory/infrastructure/persistence/typeorm-reservation-commands.repository.ts`, `services/api/src/inventory/testing/in-memory-reservation-commands.repository.ts` (clase `InMemoryReservationCommands`) y `services/api/src/inventory/testing/reservation-commands-repository.contract.ts` (`reservationCommandsRepositoryContract`).
    - Modifica `services/api/src/inventory/infrastructure/persistence/inventory.rows.ts`: `CommandRow` (líneas 21-39) pasa a `type_code: string | null` y suma `reservation_id: string | null`, `holder_ref: string | null` y `line_no: number | null`; `toCommand` (líneas 62-81) usa `TypeCode.of(row.type_code as string)` (todo comando de movimiento tiene código); y se agrega `toReservationCommand(row: CommandRow): ReservationCommand`.
    - Modifica `services/api/src/inventory/testing/in-memory-stock-store.ts`: suma `readonly reservationCommands = new Map<string, ReservationCommand>()` y `readonly reservations = new Map<string, StockReservation>()`. `nextSeq()` lo comparten los dos tipos de comando.
    - Registra el contrato en `services/api/src/inventory/testing/in-memory-stock.spec.ts` (fake) y en `services/api/test/inventory/typeorm-inventory.e2e-spec.ts` (función `queueContracts`, Postgres, con `truncateAll` en la fábrica).
    - En `inventory.module.ts` agrega `{ provide: RESERVATION_COMMANDS_REPOSITORY, useClass: TypeOrmReservationCommandsRepository }`.
    - Amplía `services/api/test/catalog/catalog-api.e2e-spec.ts`.
  - Hace (D2 «Encolado»):
    - `enqueueAll(commands)` corre todo en un `dataSource.transaction`.
    - Toma `SELECT pg_advisory_xact_lock($1, hashtext($2))` con `NS_ENQUEUE` (de `advisory-locks.ts`) para cada variante distinta, en orden de id de variante (comparación de texto).
    - Inserta en el orden recibido: `INSERT INTO stock_commands (id, variant_id, type, quantity, reason, operator, idempotency_key, request_hash, status, attempts, available_at, accepted_at, type_code, reservation_id, holder_ref, line_no) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'PENDING', 0, $9, $9, $10, $11, $12, $13) ON CONFLICT (idempotency_key) DO NOTHING RETURNING id`.
    - Si no inserta, lee `SELECT type, request_hash FROM stock_commands WHERE idempotency_key = $1`. Si el tipo no es de reserva, o si `request_hash.trim()` difiere, lanza `IdempotencyConflictError` y la transacción entera se deshace. Si no, la omite: es una repetición.
    - El fake hace lo mismo sobre el almacén en memoria: revisa todo el lote antes de guardar nada y busca la clave en `store.commands` y en `store.reservationCommands`.
  - Pruebas: `reservationCommandsRepositoryContract(label, make)`. El mundo es `{ commands: ReservationCommandsRepository; movements: StockCommandsRepository; newVariant(): Promise<VariantId>; pendingOf(variantId): Promise<{ type: string; key: string | null }[]> }`; `pendingOf` lista los `PENDING` de los dos grupos por `seq`: en el fake, desde el almacén; en Postgres, con `SELECT type, idempotency_key AS key FROM stock_commands WHERE variant_id = $1 AND status = 'PENDING' ORDER BY seq`. Casos:
    - SCQ «Same reservation requested twice»: dos `enqueueAll` del mismo `RESERVE` dejan uno solo.
    - «un lote conserva el orden recibido»: `RELEASE` y después `RESERVE`.
    - «orden con los comandos de movimiento»: `RECEIVE` (con `movements.enqueue`), un `RESERVE` y un `WITHDRAW` quedan en ese orden.
    - «conflicto entre grupos»: una salida con la clave `RESERVE:<id>` y después `enqueueAll([release nuevo, ese reserve])` lanzan `IdempotencyConflictError`, y el `RELEASE` no queda.
    - «misma clave con otro contenido»: lanza conflicto.
    - SCQ «Reservation commands and the type», solo en `typeorm-inventory.e2e-spec.ts`: tras encolar un `RESERVE` y un `SELL`, `type_code` es nulo y `'SALE'`.
    - PC «Change a SKU», en `catalog-api.e2e-spec.ts` con el patrón de los casos de SKU que ya tiene: una variante sin movimientos y con un `RESERVE` encolado (`app.get(RESERVATION_COMMANDS_REPOSITORY).enqueueAll(...)`) rechaza el cambio de SKU con 409.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts`; 3) `pnpm --dir services/api test:e2e test/catalog/catalog-api.e2e-spec.ts`; 4) el hook.
  - Depende de: 2.1, 4.3, 4.6, 1.4.

- [ ] 5.2 [infrastructure] `StockCommandsRepository` aparta los comandos de reserva.
  - Archivos: modifica `services/api/src/inventory/infrastructure/persistence/typeorm-stock-commands.repository.ts` (`findById`, líneas 39-45; `existing`, líneas 55-63), `services/api/src/inventory/testing/in-memory-stock-commands.repository.ts` (`enqueue`, líneas 19-29; `findById`; `queueStats`, líneas 36-43), `services/api/src/inventory/testing/stock-commands-repository.contract.ts` y sus dos fábricas (`in-memory-stock.spec.ts` y `typeorm-inventory.e2e-spec.ts`), y `services/api/test/inventory/inventory-api.e2e-spec.ts`.
  - Hace (D2 «`CommandType` no se amplía»):
    - `findById` pasa a `WHERE id = $1 AND type IN ('RECEIVE','WITHDRAW','ADJUST')`: un id de comando de reserva responde `null`.
    - `existing()` lanza `IdempotencyConflictError` si `isReservationCommandType(rows[0].type)`, antes de llamar a `toCommand`, que fallaría al convertir.
    - `queueStats` ya cuenta todos los pendientes; solo se le agrega un comentario.
    - El fake hace lo mismo: `enqueue` da conflicto si la clave está en `store.reservationCommands`, `findById` mira solo `store.commands` y `queueStats` cuenta los pendientes de los dos mapas y toma el más antiguo de los dos.
    - El mundo del contrato suma `reservations: ReservationCommandsRepository` y las dos fábricas lo pasan.
  - Pruebas: en el contrato:
    - SCQ «Query a reservation command by id», a nivel de repositorio: `findById` de un `RESERVE` encolado da `null`.
    - SCQ «Staff key collides with a reservation key»: una salida con la clave de un `RESERVE` existente lanza `IdempotencyConflictError` y no se crea.
    - «queueStats cuenta un RESERVE pendiente» (parte de SCQ «Mixed lane»).
    - En `inventory-api.e2e-spec.ts`: `GET /inventory/commands/<id de un RESERVE>` responde 404, y `POST /inventory/commands` con `Idempotency-Key` igual a la de un `RESERVE` responde 409.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts`; 3) `pnpm --dir services/api test:e2e test/inventory/inventory-api.e2e-spec.ts`; 4) el hook.
  - Depende de: 5.1.

- [ ] 5.3 [infrastructure] `StockReservationsRepository`: congelar y leer estados.
  - Archivos: crea `services/api/src/inventory/infrastructure/persistence/typeorm-stock-reservations.repository.ts`, `services/api/src/inventory/testing/in-memory-stock-reservations.ts` (clase `InMemoryStockReservations`, sobre `InMemoryStockStore.reservations`) y `services/api/src/inventory/testing/stock-reservations-repository.contract.ts` (`stockReservationsRepositoryContract`). Modifica `inventory.rows.ts` (suma `ReservationRow` y `toReservation(row)`), `services/api/test/inventory/inventory-sql.ts` (suma `insertReservation(db, reservation: StockReservation)`), `in-memory-stock.spec.ts`, `typeorm-inventory.e2e-spec.ts` e `inventory.module.ts` (provider `{ provide: STOCK_RESERVATIONS_REPOSITORY, useClass: TypeOrmStockReservationsRepository }`, sin agregarlo a `exports`: `orders` usa los casos de uso de la tarea 6.7).
  - Hace (D3 «Congelar» y «Todas o ninguna»):
    - `freezeAll(holderRef, ids, now, holdSeconds)`, en una transacción:
      - `SELECT id, status, expires_at, frozen_until FROM stock_reservations WHERE id = ANY($1::uuid[]) AND holder_ref = $2 ORDER BY id FOR UPDATE`.
      - Devuelve `false` sin cambiar nada si faltan filas o si alguna no cumple «`ACTIVE` con `expires_at > now`» ni «`FROZEN` con `frozen_until > now`».
      - Si todas cumplen, corre `UPDATE stock_reservations SET status = 'FROZEN', frozen_until = $2, updated_at = $3 WHERE id = ANY($1::uuid[]) AND status = 'ACTIVE'`, con `frozen_until = now + holdSeconds`, y devuelve `true`. Una `FROZEN` vigente no se toca.
    - `statusOf(ids)`: `SELECT r.id, r.status, r.expires_at, r.frozen_until, c.reject_reason FROM stock_reservations r LEFT JOIN stock_commands c ON c.reservation_id = r.id AND c.type = 'RESERVE' WHERE r.id = ANY($1::uuid[])`. `rejectReason` vale `c.reject_reason` solo si la reserva está `REJECTED`. Una reserva sin fila no aparece (D3).
    - `findDue` y `overdueCount` lanzan `new Error('no implementado: tarea 5.4')`, en el adaptador y en el fake, hasta la tarea 5.4.
    - El fake usa `StockReservation.canFreeze` y `freeze`.
  - Pruebas: `stockReservationsRepositoryContract(label, make)`. El mundo es `{ reservations: StockReservationsRepository; commands: ReservationCommandsRepository; newVariant(): Promise<VariantId>; seed(reservation: StockReservation): Promise<void> }`; en Postgres, `seed` usa `insertReservation`. Casos:
    - SR «Two reservations held for the sale»: dos `ACTIVE` quedan `FROZEN` con el mismo `frozenUntil`, 900 s después.
    - SR «One of two reservations already overdue»: devuelve `false` y ninguna cambia.
    - SR «Freezing again keeps the hold»: `true` y `frozenUntil` igual.
    - SR «Frozen reservation past its hold»: `false`.
    - «otro titular»: una reserva de otro `holder_ref` da `false`.
    - «un id que no existe»: da `false`.
    - «statusOf devuelve estado y fechas, el motivo de una REJECTED y omite una reserva sin fila».
  - Verifica: 1) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts`; 3) el hook.
  - Depende de: 5.1.

- [ ] 5.4 [infrastructure] `StockReservationsRepository`: vencidas y retenidas.
  - Archivos: modifica `typeorm-stock-reservations.repository.ts`, `in-memory-stock-reservations.ts`, `stock-reservations-repository.contract.ts` y sus dos fábricas.
  - Hace (D4 punto 1 y «Vigilancia»; «Puertos nuevos y firmas»):
    - `findDue(now, limit)`:
      - Toma las reservas `ACTIVE` con `expires_at <= $1` o `FROZEN` con `frozen_until <= $1`, sin un `EXPIRE` `PENDING` con su `reservation_id` (`NOT EXISTS`).
      - Para cada una cuenta los fallos de su vencimiento: `EXPIRE` `REJECTED` con `reject_reason = 'PROCESSING_FAILED'` de esa reserva cuya clave empieza con `'EXPIRE:' || id || ':' || <dueAt en epoch ms>`. Ese número es la `generation` siguiente.
      - Salta las que esperan su turno tras un fallo: `generation >= 4` y el mayor `resolved_at` de esos fallos posterior a `now - 10 min` (D4 punto 1). Así no ocupan el lote.
      - Ordena por la hora de vencimiento (`expires_at` o `frozen_until`, según el estado) y aplica `LIMIT $2` después de saltar las que esperan.
    - `overdueCount(now)`: cantidad de reservas distintas `ACTIVE` o `FROZEN` que cumplen una de dos condiciones: su vencimiento es anterior o igual a `now - 60 s`, o tienen un `RELEASE` `REJECTED` con `PROCESSING_FAILED`.
    - El fake hace lo mismo sobre `store.reservations` y `store.reservationCommands`.
    - El mundo del contrato suma `rejectCommand(key: string, reason: RejectReason, at: Date): Promise<void>`: en el fake cambia el comando; en Postgres, `UPDATE stock_commands SET status = 'REJECTED', reject_reason = $2, resolved_at = $3 WHERE idempotency_key = $1`.
  - Pruebas: en el contrato:
    - «findDue en orden de vencimiento y con límite»: tres vencidas, `limit` 2.
    - «salta las que tienen un EXPIRE pendiente».
    - «una FROZEN vence por frozen_until».
    - «generation cuenta solo los fallidos de ese vencimiento».
    - «una reserva con 4 fallos espera 10 minutos desde el último y después vuelve a aparecer».
    - Parte de repositorio de SR «Reservations waiting after a failure do not block the sweep»: con `limit` 100, 100 reservas que esperan y una vencida nueva, `findDue` devuelve solo la nueva.
    - «overdueCount: vencida hace 61 s cuenta, hace 59 s no».
    - Parte de repositorio de SR «Release that exhausted its retries»: una `ACTIVE` no vencida con su `RELEASE` rechazado por `PROCESSING_FAILED` cuenta.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts`; 3) el hook.
  - Depende de: 5.3.

- [ ] 5.5 [infrastructure] Cambio de firma de `processNext` con todos sus usos en un commit.
  - Archivos:
    - `services/api/src/inventory/application/ports/inventory.ports.ts`: `ProcessedCommand` (líneas 32-37) y `processNext` (línea 44).
    - `services/api/src/inventory/infrastructure/persistence/typeorm-stock-processing.adapter.ts`: `processNext` (línea 52), `tryProcess` (61), `inTransaction` (74, conversión en 88), `countAttempt` (98) y `failed` (227-251).
    - `services/api/src/inventory/testing/in-memory-stock-processing.ts`: `processNext` (22), `candidate` (34-43), `resolve` (46) y `failed` (82).
    - `services/api/src/inventory/application/use-cases/process-next-stock-command.use-case.ts`: `ProcessedResult` y `execute`, línea 28.
    - Crea `services/api/src/inventory/application/dtos/reservation.dtos.ts`.
    - `services/api/src/inventory/testing/stock-command-processing.contract.ts`: constantes `decide` (línea 50) y `boom` (51-53), y llamadas en las líneas 59, 69, 76, 90, 180, 197, 209 y 223.
  - Hace (D2 «Firmas»):
    - `type ProcessingDeciders = { stock: StockDecider; reservation: ReservationDecider }` y `processNext(deciders: ProcessingDeciders, now: Date): Promise<ProcessedCommand | null>`.
    - `ProcessedCommand = { kind: 'MOVEMENT'; command: StockCommand; movement: StockMovement | null; outcome: ProcessOutcome } | { kind: 'RESERVATION'; command: ReservationCommand; reservation: StockReservation | null; movement: StockMovement | null; outcome: ProcessOutcome }`. Las dos ramas llevan `command` y `movement`, porque `SELL` escribe movimiento; así siguen compilando `result?.movement?.delta` del contrato y `processed?.command.status` de `inventory.use-cases.spec.ts:155`.
    - En el adaptador:
      - Después de `CLAIM` decide por `rows[0].type`. Un tipo de movimiento sigue igual que hoy con `deciders.stock`.
      - Un tipo de reserva se convierte con `toReservationCommand`, cuenta su intento y lanza `new Error('Comando de reserva sin manejador (tarea 5.6)')`. Cae en `failed()`, que reintenta: hoy no se encola ningún comando de reserva fuera de los contratos.
      - `countAttempt` recibe el id como texto.
      - `failed()` convierte la fila según su tipo y devuelve la rama que corresponde, todavía sin transacción (la tarea 5.8 la reescribe).
    - En el fake: `candidate` une `store.commands` y `store.reservationCommands` por `seq`, el más antiguo de cada variante; la rama de reserva lanza igual que en el adaptador; `failed` maneja los dos tipos.
    - El caso de uso llama a `processNext({ stock: StockPolicy.decide, reservation: ReservationPolicy.decide }, now)`. `ProcessedResult` pasa a `{ kind: 'MOVEMENT'; command: StockCommandResult; outcome } | { kind: 'RESERVATION'; command: ReservationCommandResult; outcome }`.
    - `reservation.dtos.ts` define `ReservationCommandResult { id; type; reservationId; variantId; status; rejectReason }` y `toReservationCommandResult(command)`.
    - `StockCommandProcessor` y `src/seed/seed-catalog.ts:117` solo comparan con `null` y no cambian.
  - Pruebas: el contrato existente pasa sin cambios de expectativas. Caso nuevo: «un ingreso devuelve kind MOVEMENT».
  - Verifica: 1) `pnpm --dir services/api test`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts`; 3) `pnpm --dir services/api test:e2e test/inventory/inventory-api.e2e-spec.ts`; 4) el hook.
  - Depende de: 5.1, 4.6.

- [ ] 5.6 [infrastructure] `ReservationCommandHandler`: `RESERVE`, `RELEASE` y cierre previo.
  - Archivos: crea `services/api/src/inventory/infrastructure/persistence/reservation-command.handler.ts`. Modifica `typeorm-stock-processing.adapter.ts` (rama de reserva de `inTransaction`; inyecta el manejador), `in-memory-stock-processing.ts` (constructor y rama de reserva), `in-memory-stock-store.ts` (`published` pasa a `(StockApplied | ReservationEvent)[]`), `stock-command-processing.contract.ts` (mundo y casos), sus dos fábricas (`in-memory-stock.spec.ts` y `typeorm-inventory.e2e-spec.ts`) e `inventory.module.ts` (provider `ReservationCommandHandler`).
  - Hace (D2 «Un carril, dos decisiones», «Decisión pura y sentencias», «Cierre previo» y «Línea ocupada»):
    - Clase: `@Injectable() class ReservationCommandHandler`, con `constructor(outbox: EventOutbox, @Inject(RESERVATION_SETTINGS) settings: ReservationSettings)` y `handle(manager: EntityManager, command: ReservationCommand, decide: ReservationDecider, now: Date): Promise<ProcessedCommand>`. Una función por tipo, de 25 líneas como máximo; `EXPIRE` y `SELL` lanzan `new Error('tarea 5.7')` hasta la tarea 5.7. Corre dentro de la transacción del adaptador.
    - Estado, leído en este orden:
      - `INSERT INTO stock_levels (variant_id) VALUES ($1) ON CONFLICT DO NOTHING`.
      - `SELECT * FROM stock_levels WHERE variant_id = $1 FOR UPDATE`.
      - `SELECT * FROM stock_reservations WHERE id = $1 FOR UPDATE`.
      - Solo para `RESERVE`, `lineHeld`: `SELECT 1 FROM stock_reservations WHERE holder_ref = $1 AND line_no = $2 AND status IN ('ACTIVE','FROZEN','SOLD') AND id <> $3 LIMIT 1`. Así el índice único nunca dispara un error.
    - Sentencias de `stock_levels`:
      - `RESERVE`: `UPDATE stock_levels SET reserved = reserved + $2, updated_at = $3 WHERE variant_id = $1 AND on_hand - reserved >= $2 RETURNING on_hand, reserved`.
      - `RELEASE`: `UPDATE stock_levels SET reserved = reserved - $2, updated_at = $3 WHERE variant_id = $1 AND reserved >= $2 RETURNING on_hand, reserved`.
      - Si una actualización no toca ninguna fila, lanza (se trata como fallo transitorio).
    - Fila de la reserva:
      - `RESERVE` hace `INSERT` simple.
      - El cierre previo hace `INSERT INTO stock_reservations (...) VALUES (...) ON CONFLICT (id) DO NOTHING`, y decide por las filas afectadas: si es 0, vuelve a leer la fila `FOR UPDATE` y decide de nuevo como un `RELEASE` sobre ella.
      - `UPDATE` lleva `status`, `updated_at` y `resolved_at`.
    - Comando: `UPDATE stock_commands SET status = …, reject_reason = …, resolved_at = $3 WHERE id = $1 AND status = 'PENDING'`.
    - Hecho: lo publica con `outbox.publish(manager, …)`, con `availableAfter = on_hand - reserved` tomado del `RETURNING` (o de la fila bloqueada si no hubo `UPDATE`).
    - Fake: `InMemoryStockProcessing(store, settings: ReservationSettings = { ttlSeconds: 1800, confirmHoldSeconds: 900 })` arma el mismo estado desde el almacén, aplica la decisión y guarda el hecho en `store.published`.
    - El mundo del contrato suma `reservationCommands: ReservationCommandsRepository`, `reservations: StockReservationsRepository` y `eventsOfAggregate(id: string): Promise<{ type: string; payload: Record<string, unknown> }[]>` (en Postgres, `SELECT type, payload FROM domain_events WHERE aggregate_id = $1 ORDER BY seq`).
  - Pruebas: casos nuevos del contrato, que corren contra el fake y contra Postgres:
    - las siete filas `RESERVE` y `RELEASE` de la tabla de D2, con estado y motivo del comando, estado de la reserva (`statusOf`), nivel y evento;
    - SR «Last pair under contention»: 50 `RESERVE` de 1 par encolados a la vez (`Promise.all` de 50 `enqueueAll`) sobre 1 disponible dejan, tras vaciar, 1 `ACTIVE`, 49 `REJECTED` con `INSUFFICIENT_STOCK` y `reserved = 1`; el `availableAfter` de cada evento de reserva publicado es 0 o más;
    - SR «Reservation behind a pending withdraw»;
    - SCQ «Mixed lane» (`RECEIVE`, `RESERVE` y `WITHDRAW` se procesan en ese orden y `queueStats` cuenta 3 antes);
    - SR «Release that arrives before its reservation» (cierre previo: el `RELEASE` queda `APPLIED` sin publicar ningún evento);
    - «línea ocupada por una ACTIVE» (`LINE_ALREADY_HELD` y `reservation.rejected`);
    - SR «Release of a frozen reservation» (congela con `reservations.freezeAll`) y «Cancelled order releases its pair»;
    - SR «Reservation accepted» y «Reservation rejected»; SR «Release of a sold reservation» llega en la tarea 5.7, porque necesita `SELL`;
    - SR «Reserve over an existing row»;
    - SR «Activated reservation event» y «Rejected reservation event»;
    - SE «Rejected reservation» (ningún `stock.applied`);
    - SCQ «Applied reservation command» (ningún movimiento);
    - WS «Reservation without a movement» (reservar y liberar no crean movimiento);
    - WS «Count adjusted below the reserved units» (`RECEIVE 3`, `RESERVE 2`, `ADJUST 1` queda `BELOW_RESERVED`).
  - Verifica: 1) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts`; 3) el hook.
  - Depende de: 5.3, 5.5.

- [ ] 5.7 [infrastructure] `ReservationCommandHandler`: `EXPIRE` y `SELL`.
  - Archivos:
    - Modifica `reservation-command.handler.ts` y `in-memory-stock-processing.ts`.
    - Crea `services/api/src/inventory/infrastructure/persistence/stock-writes.ts` con `writeMovement(manager, movement)` y `recordStockApplied(manager, outbox, movement, reserved)`, sacadas de `typeorm-stock-processing.adapter.ts:149-181`; el adaptador pasa a usarlas.
    - Modifica `stock-command-processing.contract.ts` (mundo y casos), sus dos fábricas y `services/api/test/inventory/inventory-api.e2e-spec.ts` (describe «Inventario: eventos y transacción»).
  - Hace (D2, filas `EXPIRE` y `SELL`, y «Vender contra vencer»):
    - `EXPIRE`: `UPDATE stock_levels SET reserved = reserved - $2, updated_at = $3 WHERE variant_id = $1 AND reserved >= $2 RETURNING on_hand, reserved`.
    - `SELL` no reutiliza `changeStock`: `UPDATE stock_levels SET on_hand = on_hand - $2, reserved = reserved - $2, updated_at = $3 WHERE variant_id = $1 AND reserved >= $2 RETURNING on_hand, reserved`. Después escribe el movimiento `StockMovement.restore({ id: MovementId.generate(), variantId, commandId: command.id, type: 'WITHDRAW', typeCode: TypeCode.of('SALE'), delta: -u, balanceAfter: <on_hand devuelto>, reason: command.reason, operator: command.operator, occurredAt: now })`, publica `stock.applied` y `reservation.sold`, y fija `movement_id` en el comando.
    - La venta no valida que `SALE` esté activo (Riesgos, «El tipo `SALE` lo edita el Gerente»).
    - El fake hace lo mismo.
    - El mundo del contrato suma `deactivateType(code: string): Promise<void>`: en Postgres, `UPDATE movement_types SET active = false WHERE code = $1`; en el fake no hace nada, porque el procesamiento nunca mira si el tipo está activo.
  - Pruebas: casos nuevos del contrato:
    - las seis filas `EXPIRE` y `SELL` de D2;
    - SR «Sale of a frozen reservation» (3 físicas y 1 reservada quedan en 2 y 0; movimiento `WITHDRAW`/`SALE` con saldo 2);
    - SR «Sale of the last reserved pair» (1 y 1 quedan en 0 y 0);
    - SR «Sale requested twice» (un solo movimiento; la segunda queda `NOT_APPLICABLE` sin evento);
    - SR «Sale with the type deactivated»;
    - SR «Sale of an expired reservation» (`reservation.sale_rejected`);
    - SR «Sale of an overdue reservation not yet swept» (`SELL` y luego `EXPIRE`, que da `NOT_APPLICABLE`) y el orden inverso (`EXPIRE` y luego `SELL`, que da `NOT_APPLICABLE` y `sale_rejected`);
    - SR «Release of a sold reservation» y SR «Release over other final states» (`RELEASE` de una `RELEASED`, una `EXPIRED` y una `REJECTED`: `NOT_APPLICABLE` y ningún evento);
    - SR «Expiry over a final state or a missing row»;
    - SR «Sale over a released, rejected or missing reservation» (un `reservation.sale_rejected` por cada uno);
    - SR «Due reservation»;
    - SR «Expiry that is not due» (procesa con un `now` anterior al vencimiento, una vez con una `ACTIVE` y otra con una `FROZEN`);
    - SR «New reservation for a sold line»;
    - SE «Sale of a reserved pair» (un `stock.applied` con -1 y clase `WITHDRAW`, más un `reservation.sold`);
    - SCQ «Only movements and sales write the history»;
    - parte de contrato de WS «Attention confirms a payment» (el operador del movimiento es el `confirmedBy` del `SELL`).
    - En `inventory-api.e2e-spec.ts`, SE «Failure inside the transaction» para un `SELL`: con el disparador que hace fallar `domain_events` que ya usa el caso existente, un `SELL` de una reserva `ACTIVE` sembrada con `insertReservation` queda `PENDING`, sin movimiento y con `on_hand` y `reserved` sin cambio.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts`; 3) `pnpm --dir services/api test:e2e test/inventory/inventory-api.e2e-spec.ts`; 4) `pnpm --dir services/api test:e2e test/inventory/movement-types-api.e2e-spec.ts` (los tipos de movimiento no cambian con la venta); 5) el hook.
  - Depende de: 5.6.

- [ ] 5.8 [infrastructure] `failed()` en una transacción, con el evento de los agotados.
  - Archivos: modifica `typeorm-stock-processing.adapter.ts` (`failed`, líneas 227-251), `in-memory-stock-processing.ts` (`failed`) y `stock-command-processing.contract.ts`.
  - Hace (D2 «Reintentos agotados»):
    - `failed(id, attempts, now)` pasa a `this.dataSource.transaction(async (manager) => …)`, partida en `markExhausted`, `scheduleRetry` y `publishExhausted`, de 25 líneas como máximo cada una.
    - Agotado: `UPDATE stock_commands SET status = 'REJECTED', reject_reason = 'PROCESSING_FAILED', resolved_at = $2 WHERE id = $1 AND status = 'PENDING' RETURNING *`. Conserva la guarda `status = 'PENDING'`.
    - Solo si ese `UPDATE` tocó una fila de un comando de reserva:
      - `RESERVE`: `INSERT INTO stock_reservations (id, holder_ref, line_no, variant_id, units, status, created_at, updated_at, resolved_at) VALUES ($1, $2, $3, $4, $5, 'REJECTED', $6, $6, $6) ON CONFLICT (id) DO NOTHING` y publica `reservation.rejected` con motivo `PROCESSING_FAILED`.
      - `SELL`: lee la fila de la reserva (`holder_ref`, `line_no`, `status`) y publica `reservation.sale_rejected` con motivo `PROCESSING_FAILED`.
      - `RELEASE` y `EXPIRE` no publican.
      - `availableAfter` sale de `SELECT on_hand - reserved FROM stock_levels WHERE variant_id = $1` (0 si no hay fila).
    - No agotado: `UPDATE stock_commands SET available_at = $2 WHERE id = $1 AND status = 'PENDING'`.
    - El fake hace lo mismo.
  - Pruebas: casos nuevos del contrato, con `boom` en los dos decisores y el reloj avanzando entre intentos, como el caso existente de la línea 223:
    - SCQ «Reservation retries exhausted» (comando `REJECTED`/`PROCESSING_FAILED`, reserva `REJECTED` y `reservation.rejected` con ese motivo);
    - SCQ «Sale retries exhausted» (stock sin cambio y `reservation.sale_rejected` con ese motivo);
    - «un RELEASE agotado no publica y la reserva sigue ACTIVE».
    - SR «Exhausted reserve with a pre-closed row»: con la fila `RELEASED` de 0 unidades de un cierre previo, el `RESERVE` agotado queda `REJECTED`/`PROCESSING_FAILED`, la fila sigue `RELEASED` con 0 unidades y se publica un solo `reservation.rejected`.
    - Los casos existentes de reintentos siguen pasando: SCQ «Retries exhausted» y «Transient failure».
  - Verifica: 1) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts`; 3) el hook.
  - Depende de: 5.7.

## 6. Aplicación, barrido y cableado de inventario

- [ ] 6.1 [application] `EnqueueReservationCommandUseCase`.
  - Archivos: crea `services/api/src/inventory/application/use-cases/enqueue-reservation-command.use-case.ts` y `services/api/src/inventory/application/use-cases/enqueue-reservation-command.use-case.spec.ts`. Amplía `services/api/src/inventory/application/dtos/reservation.dtos.ts`. En `inventory.module.ts`, lo agrega a `providers` fuera de `USE_CASES`, así no entra en `exports` (D2 «Encolado»: no se exporta).
  - Hace:
    - `ReservationCommandRequest` es una de tres formas: `{ type: 'RESERVE'; reservationId; holderRef; lineNo; variantId; units }`, `{ type: 'RELEASE'; reservationId; variantId; units }` o `{ type: 'SELL'; reservationId; variantId; units; orderNumber: number; confirmedBy: string }`. Va dentro de `EnqueueReservationCommands { commands: readonly ReservationCommandRequest[] }`.
    - `execute(input)` arma cada `ReservationCommand` con la fábrica de su tipo y `clock.now()` (`CLOCK` de `shared`), y llama una sola vez a `RESERVATION_COMMANDS_REPOSITORY.enqueueAll(commands)`, en el orden recibido.
  - Pruebas: con `InMemoryReservationCommands` y `FakeClock`:
    - «conserva el orden RELEASE antes que RESERVE»;
    - «repetir la misma entrada no crea nada nuevo» (parte de aplicación de SCQ «Same reservation requested twice»);
    - «SELL lleva confirmedBy como operador y el motivo Venta pedido 12».
  - Verifica: 1) `pnpm --dir services/api test src/inventory/application/use-cases/enqueue-reservation-command.use-case.spec.ts`; 2) el hook.
  - Depende de: 5.1, 1.3.

- [ ] 6.2 [application] `SweepDueReservationsUseCase`.
  - Archivos: crea `services/api/src/inventory/application/use-cases/sweep-due-reservations.use-case.ts` y `services/api/src/inventory/application/use-cases/sweep-due-reservations.use-case.spec.ts`. Amplía `reservation.dtos.ts` con `SweepResult`. Registra el caso de uso en `inventory.module.ts`.
  - Hace (D4 pasos 1 a 3):
    - Constante del archivo: `SWEEP_BATCH = 100`. La espera de 10 minutos desde la generación 4 la aplica `findDue` (tarea 5.4).
    - `execute()`:
      - Lee `findDue(now, SWEEP_BATCH)`.
      - Arma `ReservationCommand.expire({ reservationId, variantId, units, dueAt, generation }, now)` por cada vencida (la generación 0 no lleva sufijo).
      - Llama una vez a `enqueueAll` con todos.
    - Devuelve `SweepResult { enqueued: number; batchFull: boolean; failures: { reservationId: string; generation: number }[] }`. `batchFull` vale `enqueued === SWEEP_BATCH`: el lote lleno se cuenta por comandos encolados, no por filas leídas (D4 «Sin esperar cuando hay trabajo»). `failures` lista la generación fallida (`generation - 1`) de cada reserva que se vuelve a encolar con `generation > 0`. El registro del error lo hace el barrido (tarea 6.3), porque la aplicación no registra.
    - El reloj solo encola y nunca cambia un estado.
  - Pruebas: con `InMemoryStockStore`, `InMemoryStockReservations`, `InMemoryReservationCommands`, `InMemoryStockProcessing` y `FakeClock`:
    - SR «Sweep repeated» (dos pasadas antes de procesar dejan un solo `EXPIRE`).
    - Parte de aplicación de SR «Many overdue reservations at once»: 250 vencidas dan pasadas de 100, 100 y 50, con `batchFull` `true`, `true` y `false`, y 250 claves distintas.
    - SR «Expiry that failed is retried until it applies»: se procesa con `boom`; las generaciones 1, 2 y 3 salen en pasadas seguidas, la 4 no sale antes de 10 min desde el último fallo y sí después, y `failures` trae cada generación. Con el decisor real, la siguiente generación la deja `EXPIRED`.
    - SR «Frozen reservation reaches the end of its hold».
    - SR «Reservations waiting after a failure do not block the sweep»: 100 reservas que esperan su generación siguiente y una vencida nueva: la pasada encola solo la nueva y devuelve `batchFull: false`.
    - SCQ «Expiry after freezing»: una reserva con un `EXPIRE` de su vencimiento original que quedó `NOT_DUE` se congela; al pasar `frozenUntil`, el barrido encola un `EXPIRE` con otra clave y la reserva queda `EXPIRED`.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/application/use-cases/sweep-due-reservations.use-case.spec.ts`; 2) el hook.
  - Depende de: 5.4, 5.8, 1.3.

- [ ] 6.3 [infrastructure] `ReservationSweeper` y cableado del módulo de inventario.
  - Archivos: crea `services/api/src/inventory/infrastructure/queue/reservation-sweeper.ts` y `services/api/src/inventory/infrastructure/queue/reservation-sweeper.spec.ts`. Modifica `inventory.module.ts` (provider `ReservationSweeper`) y amplía `services/api/test/inventory/inventory-wiring.e2e-spec.ts`.
  - Hace (D4 «Sin esperar cuando hay trabajo»), con el patrón de `StockCommandProcessor`:
    - `onApplicationBootstrap()` es síncrono y no arranca si `RESERVATION_SWEEPER` es `off`. `onApplicationShutdown` espera el ciclo.
    - `sweepUntilIdle(): Promise<number>` llama a `SweepDueReservationsUseCase.execute()` mientras `batchFull` sea `true` y devuelve las pasadas. Por cada elemento de `failures` escribe `this.logger.error(\`Vencimiento fallido: reserva ${reservationId}, generación ${generation}\`)`.
    - `run()` alterna `sweepUntilIdle()` y `sleep(RESERVATION_SWEEP_MS)`. Un error se registra, espera 1 s y sigue.
  - Pruebas:
    - `reservation-sweeper.spec.ts`, con un caso de uso falso que devuelve `batchFull` `true`, `true` y `false`: `sweepUntilIdle()` hace 3 llamadas; con `vi.spyOn(Logger.prototype, 'error')`, se registra un error por cada `failure`; con `RESERVATION_SWEEPER` en `off`, `onApplicationBootstrap()` no llama al caso de uso.
    - `inventory-wiring.e2e-spec.ts`:
      - `app.get` resuelve `RESERVATION_COMMANDS_REPOSITORY`, `STOCK_RESERVATIONS_REPOSITORY`, `ReservationCommandHandler`, `EnqueueReservationCommandUseCase`, `SweepDueReservationsUseCase` y `ReservationSweeper`.
      - `Reflect.getMetadata('exports', InventoryModule)` no contiene `STOCK_RESERVATIONS_REPOSITORY` ni `EnqueueReservationCommandUseCase`.
      - Con `startApp({ env: { RESERVATION_SWEEPER: 'on', RESERVATION_SWEEP_MS: '100' } })` y una reserva `ACTIVE` vencida sembrada con `insertReservation`, en menos de 3 s aparece un `EXPIRE` `PENDING` de esa reserva (sondeo cada 100 ms; plazo de la prueba, 10 s).
      - SR «Sweep turned off»: con `startApp()` (barrido apagado por `useTestDatabase`) y la misma siembra, después de esperar 1 s no hay ningún `EXPIRE` y la reserva sigue `ACTIVE`.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/infrastructure/queue/reservation-sweeper.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/inventory-wiring.e2e-spec.ts`; 3) el hook.
  - Depende de: 6.1, 6.2.

- [ ] 6.4 [application] `overdueReservations` en el estado de la cola.
  - Archivos: modifica `services/api/src/inventory/application/dtos/stock.dtos.ts` (`QueueStatusResult`, líneas 143-147), `services/api/src/inventory/application/use-cases/get-queue-status.use-case.ts` (constructor, líneas 20-24, y `execute`), `services/api/src/inventory/application/use-cases/inventory.use-cases.spec.ts` (función `setup`, línea 60, y el caso de `GetQueueStatusUseCase`, líneas 200-204) y `services/api/test/inventory/inventory-api.e2e-spec.ts`.
  - Hace (D4 «Vigilancia»):
    - `QueueStatusResult` suma `readonly overdueReservations: number`.
    - El constructor pasa a `(commands, @Inject(STOCK_RESERVATIONS_REPOSITORY) reservations, deliveries, clock)`, y `execute` agrega `overdueReservations: await this.reservations.overdueCount(now)`.
    - `toQueueResponse` (`inventory.dto.ts:73`) copia el objeto, así que el campo sale por `GET /inventory/queue` sin otro cambio.
  - Pruebas:
    - En `inventory.use-cases.spec.ts`, `setup` construye `new GetQueueStatusUseCase(commands, new InMemoryStockReservations(store), new InMemoryEventDeliveries(), clock)`. El `toEqual` de las líneas 200-204 suma `overdueReservations: 0`: es la prueba que compara el objeto entero y falla sin este cambio.
    - Caso nuevo, SR «Release that exhausted its retries»: una reserva `ACTIVE` y su `RELEASE` procesado con `boom` hasta agotarse dan `overdueReservations` igual a 1.
    - En `inventory-api.e2e-spec.ts`, `GET /inventory/queue` incluye `overdueReservations: 0`. SCQ «Overdue reservation in the status»: con una reserva `ACTIVE` sembrada con `insertReservation` y `expires_at` 61 s en el pasado (el barrido está apagado), la respuesta trae `overdueReservations: 1`.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/application/use-cases/inventory.use-cases.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/inventory-api.e2e-spec.ts`; 3) el hook.
  - Depende de: 5.8.

- [ ] 6.5 [infrastructure] Ayuda de prueba `expireNow` para llevar reservas y pedidos a vencidos.
  - Archivos: amplía `services/api/test/support/work.ts`. Crea `services/api/test/inventory/reservation-expiry.e2e-spec.ts`.
  - Hace: `expireNow(app: INestApplication, reservationIds?: string[]): Promise<void>`:
    - Corre `UPDATE stock_reservations SET expires_at = CASE WHEN status = 'ACTIVE' THEN now() - interval '1 second' ELSE expires_at END, frozen_until = CASE WHEN status = 'FROZEN' THEN now() - interval '1 second' ELSE frozen_until END WHERE status IN ('ACTIVE','FROZEN')`, más `AND id = ANY($1::uuid[])` si llegan ids.
    - Después corre `await app.get(SweepDueReservationsUseCase).execute()` y `await drainAll(app)`.
    - Es el camino de las e2e con los trabajadores apagados. La puerta del vencimiento real (tarea 14.2) usa `RESERVATION_TTL_SECONDS=1` con el barrido encendido.
  - Pruebas: `reservation-expiry.e2e-spec.ts`: `startApp()`, `resetCatalog`, `stockedVariant(app, 1)`, un `RESERVE` con `app.get(EnqueueReservationCommandUseCase)` y `drainAll`. La reserva queda `ACTIVE` y `reserved = 1`. Después `expireNow(app)` y queda `EXPIRED`, con `reserved = 0` y un `reservation.expired` en `domain_events` (e2e de SR «Due reservation»).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/inventory/reservation-expiry.e2e-spec.ts`; 2) el hook.
  - Depende de: 6.3, 0.3.

- [ ] 6.6 [infrastructure] e2e de 250 reservas vencidas a la vez.
  - Archivos: crea `services/api/test/inventory/many-overdue.e2e-spec.ts`.
  - Hace: arranca con `startApp({ env: { STOCK_QUEUE_WORKER: 'on', RESERVATION_SWEEPER: 'on', RESERVATION_SWEEP_MS: '30000', RESERVATION_TTL_SECONDS: '1' } })`, con `beforeAll` de 60 s.
  - Pruebas: SR «Many overdue reservations at once», con un plazo de 120 000 ms en el `it`:
    - siembra `stockedVariant(app, 250)` y encola 250 `RESERVE` de 1 par, con 250 reservas y titulares distintos, en una llamada a `EnqueueReservationCommandUseCase`;
    - sondea cada 500 ms hasta ver 250 `ACTIVE` (como mucho 20 s);
    - sondea cada 500 ms hasta ver 250 `EXPIRED`;
    - afirma que el momento en que se vio la última `EXPIRED` menos el menor `expires_at` es de 60 000 ms o menos;
    - afirma que `SELECT count(*), count(DISTINCT reservation_id) FROM stock_commands WHERE type = 'EXPIRE'` da 250 y 250;
    - afirma que `reserved` vuelve a 0.
    - Las tres pasadas seguidas sin espera las mide la tarea 6.3.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/inventory/many-overdue.e2e-spec.ts`; 2) el hook.
  - Depende de: 6.3.

- [ ] 6.7 [application] Casos de uso que `inventory` exporta para `orders`.
  - Archivos: crea `services/api/src/inventory/application/use-cases/freeze-holder-reservations.use-case.ts`, `services/api/src/inventory/application/use-cases/get-reservation-status.use-case.ts` y `services/api/src/inventory/application/use-cases/holder-reservations.use-cases.spec.ts`. Modifica `inventory.module.ts` (los dos en `USE_CASES`, que también es la lista de `exports`) y amplía `services/api/test/inventory/inventory-wiring.e2e-spec.ts`.
  - Hace (D3 «Puerto en `orders`»; «Puertos nuevos y firmas», servicios; D1):
    - `FreezeHolderReservationsUseCase.execute({ holderRef, reservationIds, now }): Promise<boolean>` llama a `STOCK_RESERVATIONS_REPOSITORY.freezeAll(holderRef, reservationIds, now, settings.confirmHoldSeconds)`, con `RESERVATION_SETTINGS` inyectado: el plazo solo lo conoce inventario.
    - `GetReservationStatusUseCase.execute(reservationIds): Promise<ReservationView[]>` llama a `statusOf`.
  - Pruebas:
    - `holder-reservations.use-cases.spec.ts`, con `InMemoryStockReservations` y `FakeClock`: «congela con el plazo de RESERVATION_SETTINGS» (`confirmHoldSeconds: 900` da `frozenUntil` 15 min después); «devuelve false si una ya venció»; «el estado trae el motivo de una REJECTED y omite una reserva sin fila».
    - `inventory-wiring.e2e-spec.ts`: `Reflect.getMetadata('exports', InventoryModule)` contiene `FreezeHolderReservationsUseCase` y `GetReservationStatusUseCase`.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/application/use-cases/holder-reservations.use-cases.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/inventory-wiring.e2e-spec.ts`; 3) el hook.
  - Depende de: 6.3.

## 7. Clientas

- [ ] 7.1 [domain] Clienta, teléfono y nombre.
  - Archivos: crea `services/api/src/customers/domain/entities/customer.entity.ts`, `services/api/src/customers/domain/value-objects/phone-number.vo.ts`, `services/api/src/customers/domain/value-objects/customer-name.vo.ts`, `services/api/src/customers/domain/errors/customer.errors.ts`, `services/api/src/customers/domain/customers.repository.port.ts` y `services/api/src/customers/domain/value-objects/value-objects.spec.ts`.
  - Hace (D10):
    - `PhoneNumber.of(raw)` quita espacios y guiones (`raw.replace(/[\s-]/g, '')`) y exige `^\+[1-9][0-9]{7,14}$`; si no, lanza `InvalidPhoneNumberError`.
    - `CustomerName.of(raw)` recorta y exige de 1 a 80 caracteres (como `PersonName` de `identity`); si no, lanza `InvalidCustomerNameError`. Los dos errores extienden `ValidationError`.
    - `Customer`, con `{ id: string; phone: PhoneNumber; name: CustomerName | null; createdAt: Date; updatedAt: Date }`, `restore` y getters.
    - Puerto: `interface CustomersRepository { register(phone: PhoneNumber, name: CustomerName | null): Promise<Customer>; findById(id: string): Promise<Customer | null> }` y `CUSTOMERS_REPOSITORY = Symbol('CustomersRepository')`.
  - Pruebas: `value-objects.spec.ts`:
    - CR «Local format» (`'70000001'` lanza);
    - CR «Spaces and hyphens» (`'+591 700-00001'` da `'+59170000001'`);
    - parte de dominio de CR «Name too long» (81 caracteres lanzan y 80 se aceptan);
    - `'  Ana  '` da `'Ana'`.
  - Verifica: 1) `pnpm --dir services/api test src/customers/domain/value-objects/value-objects.spec.ts`; 2) el hook.
  - Depende de: ninguna.

- [ ] 7.2 [application] `RegisterCustomerUseCase`, su fake y su contrato.
  - Archivos: crea `services/api/src/customers/application/dtos/customer.dtos.ts`, `services/api/src/customers/application/use-cases/register-customer.use-case.ts`, `services/api/src/customers/application/use-cases/find-customer.use-case.ts`, `services/api/src/customers/application/use-cases/register-customer.use-case.spec.ts`, `services/api/src/customers/testing/in-memory-customers.repository.ts`, `services/api/src/customers/testing/customers-repository.contract.ts` (`customersRepositoryContract`) y `services/api/src/customers/testing/in-memory-customers.repository.spec.ts`.
  - Hace (D10):
    - `RegisterCustomerCommand { phone: string; name: string | null }` y `RegisterCustomerResult { customerId: string; phone: string; name: string | null }`.
    - `execute` arma `PhoneNumber` y, si llega nombre, `CustomerName`, antes de tocar el repositorio, y llama a `register`.
    - `FindCustomerUseCase.execute(id): Promise<{ id: string; phone: string; name: string | null } | null>` lee con `findById` («Puertos nuevos y firmas», `CustomerDirectoryPort`).
    - El fake: si el teléfono no existe, crea la clienta; si existe, la devuelve, conserva el nombre que tenía y completa el nombre solo si faltaba.
  - Pruebas:
    - Contrato (corre contra el fake en `in-memory-customers.repository.spec.ts`): «el mismo teléfono devuelve la misma clienta»; «dos registros a la vez devuelven el mismo id y dejan una sola» (`Promise.all`); «conserva el nombre»; «completa el nombre que faltaba»; «findById de un id desconocido da null».
    - `register-customer.use-case.spec.ts`: CR «New customer»; CR «Name kept»; CR «Missing name completed»; CR «Name too long» (rechaza y el repositorio queda vacío); CR «Local format» (rechaza y no crea); «FindCustomer devuelve teléfono y nombre, y null para un id desconocido».
  - Verifica: 1) `pnpm --dir services/api test src/customers`; 2) el hook.
  - Depende de: 7.1.

- [ ] 7.3 [infrastructure] `TypeOrmCustomersRepository` y `CustomersModule`.
  - Archivos: crea `services/api/src/customers/infrastructure/persistence/typeorm-customers.repository.ts`, `services/api/src/customers/customers.module.ts` y `services/api/test/customers/typeorm-customers.e2e-spec.ts`. Modifica `services/api/src/app.module.ts` (agrega `CustomersModule` a `imports`).
  - Hace (D10; D1 «Dependencias entre módulos»):
    - `register` en una sola escritura: `INSERT INTO customers (id, phone, name, created_at, updated_at) VALUES ($1, $2, $3, $4, $4) ON CONFLICT (phone) DO UPDATE SET name = COALESCE(customers.name, EXCLUDED.name) RETURNING id, phone, name, created_at, updated_at`.
    - `findById`: `SELECT`.
    - `CustomersModule`: `providers: [{ provide: CUSTOMERS_REPOSITORY, useClass: TypeOrmCustomersRepository }, RegisterCustomerUseCase, FindCustomerUseCase]` y `exports: [RegisterCustomerUseCase, FindCustomerUseCase]`. No tiene ruta HTTP.
  - Pruebas: `typeorm-customers.e2e-spec.ts` corre `customersRepositoryContract('TypeORM + Postgres', …)` con `truncateAll` en la fábrica, incluido CR «Same phone twice at the same time» en Postgres, y comprueba con `app.get` que `RegisterCustomerUseCase` y `FindCustomerUseCase` arrancan cableados.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/customers/typeorm-customers.e2e-spec.ts`; 2) el hook.
  - Depende de: 7.2, 2.2.

## 8. Dominio del pedido

- [ ] 8.1 [domain] Valores, errores del pedido y código fijo por clase.
  - Archivos:
    - Crea `services/api/src/orders/domain/value-objects/order-values.ts`, `services/api/src/orders/domain/value-objects/ref.vo.ts`, `services/api/src/orders/domain/value-objects/units.vo.ts`, `services/api/src/orders/domain/errors/order.errors.ts` y `services/api/src/orders/domain/value-objects/value-objects.spec.ts`.
    - Modifica `services/api/src/shared/domain/errors/domain.error.ts`: en `ValidationError`, `NotFoundError`, `ConflictError`, `ForbiddenError`, `UnauthenticatedError` y `FieldValidationError`, `readonly code = '…'` pasa a `readonly code: string = '…'`. Sin la anotación, TypeScript infiere el literal y una subclase no puede fijar otro código (error TS2416, comprobado).
    - Amplía `services/api/src/shared/infrastructure/http/domain-error.filter.spec.ts`.
  - Hace (D6, D8, D9, D11 «Errores del pedido»):
    - Uniones `as const` en `order-values.ts`:
      - `ORDER_STATUSES` (`RESERVING`, `RESERVED`, `CONFIRMING`, `PAID`, `CANCELLED`, `EXPIRED`, `REJECTED`) y `OPEN_STATUSES = ['RESERVING', 'RESERVED', 'CONFIRMING']`.
      - `ORDER_SOURCES` (`AGENT`, `STAFF`) y `DELIVERY_MODES` (`DELIVERY`, `PICKUP`).
      - `LINE_STATUSES` (`REQUESTED`, `ACTIVE`, `SOLD`, `RELEASED`, `EXPIRED`, `REJECTED`).
      - `ATTENTION_REASONS`, los ocho de D6 «Caso abierto».
      - `EXPIRY_REASONS` (`TTL`, `SALE_NOT_APPLIED`, `LATE_PAYMENT_NO_STOCK`, `STOCK_PROCESSING_FAILED`, `RESERVING_TIMEOUT`), que es también el `expireReason` del pedido, y `ORDER_REJECT_REASONS` (`INSUFFICIENT_STOCK`, `PROCESSING_FAILED`).
    - `Ref.of(raw)` exige `^[a-z0-9_-]{1,32}$`; si no, lanza `InvalidRefError`. `Units.of(n)` exige un entero de 1 o más; si no, lanza `InvalidUnitsError`. Los dos errores son `ValidationError`.
    - Errores con su código fijo:
      - Extienden `ConflictError`: `PairLimitExceededError` (`PAIR_LIMIT_EXCEEDED`), `CartCodeConsumedError` (`CART_CODE_CONSUMED`), `CartCodeExpiredError` (`CART_CODE_EXPIRED`), `CartCodeNotFoundError` (`CART_CODE_NOT_FOUND`), `OrderTransitionConflictError` (`ORDER_TRANSITION_CONFLICT`) y `OrderIdempotencyConflictError` (`ORDER_IDEMPOTENCY_CONFLICT`).
      - Extiende `NotFoundError`: `OrderNotFoundError` (`ORDER_NOT_FOUND`).
  - Pruebas:
    - `value-objects.spec.ts`: `Ref.of('Live Nov!')` lanza y `'live-nov'` se acepta; `Units.of(0)` lanza.
    - `domain-error.filter.spec.ts`: cada uno de los siete errores sale con su estado (409 o 404) y con `error` igual a su código.
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/value-objects/value-objects.spec.ts src/shared/infrastructure/http/domain-error.filter.spec.ts`; 2) `pnpm --dir services/api test` (ningún error existente cambia de código); 3) el hook.
  - Depende de: ninguna.

- [ ] 8.2 [domain] Eventos del pedido.
  - Archivos: crea `services/api/src/orders/domain/events/order-events.ts` y `services/api/src/orders/domain/events/order-events.spec.ts`.
  - Hace (D6 «Eventos del pedido»):
    - Payloads:
      - Base `{ orderId: string; number: number; customerId: string; attempt: number; status: OrderStatus }`.
      - `ReservationRef { reservationId; variantId; units }` y `LineRef { reservationId; lineNo; variantId; units }`.
    - Clases, con `type`, `aggregateId` (el id del pedido), `occurredAt` y `toPayload()`:
      - `OrderPlaced` (`order.placed`, `lines: LineRef[]`, `release: ReservationRef[]`).
      - `OrderReserved` (`order.reserved`).
      - `OrderPaymentConfirmed` (`order.payment_confirmed`, `lines: LineRef[]`, `confirmedBy: string`).
      - `OrderPaid` (`order.paid`), sin `release`: con todas las líneas `SOLD` no queda nada que liberar (D6 «Liberar al salir»).
      - `OrderCancelled` (`order.cancelled`, `release`) y `OrderRejected` (`order.rejected`, `release`).
      - `OrderExpired` (`order.expired`, `release`, `reason: ExpiryReason`).
      - `OrderAttentionRequired` (`order.attention_required`, `reason: AttentionReason`).
    - Unión `OrderEvent`. Nunca llevan teléfono ni nombre.
  - Pruebas: `order-events.spec.ts`: las claves de cada payload son exactamente las de su lista blanca y ninguna es `phone` ni `name`. Es la parte de dominio de CR «Order event», OL «No phone in any order event», OL «Paid carries nothing to release» y OL «Shape of order.placed and order.payment_confirmed».
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/events/order-events.spec.ts`; 2) el hook.
  - Depende de: 8.1.

- [ ] 8.3 [domain] `CartCode`, `Cart` y el puerto `CartsRepository`.
  - Archivos: crea `services/api/src/orders/domain/value-objects/cart-code.vo.ts`, `services/api/src/orders/domain/entities/cart.entity.ts`, `services/api/src/orders/domain/carts.repository.port.ts`, `services/api/src/orders/domain/value-objects/cart-code.vo.spec.ts` y `services/api/src/orders/domain/entities/cart.entity.spec.ts`. Suma `InvalidCartCodeError` (`ValidationError`) a `order.errors.ts`.
  - Hace (D9 «Código», «Purga»; «Puertos nuevos y firmas»):
    - `CartCode`:
      - Alfabeto de Crockford: `0123456789ABCDEFGHJKMNPQRSTVWXYZ`.
      - `CartCode.generate(random: (size: number) => Uint8Array = randomBytes)` toma 5 bytes (40 bits) y los parte en 8 grupos de 5 bits. `randomBytes` es de `node:crypto`, que el dominio ya usa en `stock-command.entity.ts`.
      - `CartCode.parse(raw)` recorta, pasa a mayúsculas y cambia `O` por `0` e `I` y `L` por `1`; si no quedan 8 caracteres del alfabeto, lanza `InvalidCartCodeError`.
    - `Cart`:
      - Propiedades: `{ code: CartCode; lines: { variantId: string; units: number }[]; ref: Ref | null; expiresAt: Date; consumedAt: Date | null; orderId: string | null; createdAt: Date }`.
      - `Cart.issue({ code, lines, ref }, now, limits: { maxLines: number; maxUnits: number; ttlSeconds: number })` valida: sin líneas, más de `maxLines` líneas o más de `maxUnits` unidades en total lanzan `FieldValidationError([{ field: 'lines', message }])`. Fija `expiresAt = now + ttlSeconds`.
      - `statusAt(now)` da `'CONSUMED' | 'EXPIRED' | 'ACTIVE'`. También `restore` y `snapshot`.
    - Puerto: `interface CartsRepository { insert(cart: Cart): Promise<boolean>; purgeExpired(now: Date, limit: number): Promise<number>; findByCode(code: CartCode): Promise<Cart | null> }` y `CARTS_REPOSITORY`. `insert` devuelve `false` si el código choca.
  - Pruebas:
    - CC «Ambiguous letters» (`parse('abcdoefg')` y `parse('ABCD0EFG')` son iguales);
    - un código generado tiene 8 caracteres del alfabeto, y con bytes fijos da un valor fijo;
    - CC «Empty cart» y CC «Cart too large» (11 líneas; 11 unidades), en el dominio;
    - parte de dominio de CC «Cart issued» (vence 24 h después con `ttlSeconds` 86400);
    - `statusAt`.
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain`; 2) el hook.
  - Depende de: 8.1.

- [ ] 8.4 [domain] `Order` al crearse, `OrderLine`, el hecho de reserva y el puerto `OrdersRepository`.
  - Archivos: crea `services/api/src/orders/domain/entities/order-line.ts`, `services/api/src/orders/domain/entities/order.entity.ts`, `services/api/src/orders/domain/reservation-fact.ts`, `services/api/src/orders/domain/orders.repository.port.ts` y `services/api/src/orders/domain/entities/order.entity.spec.ts`.
  - Hace (D6 «Líneas», tabla de acciones, fila «Crear»; «Puertos nuevos y firmas»):
    - `OrderLine`: `{ lineNo; variantId; sku; units; priceCents; reservationId; status: LineStatus }`. `advanceTo(status)` solo avanza: desde `REQUESTED` a cualquiera, y desde `ACTIVE` a `SOLD`, `RELEASED` o `EXPIRED`; si no, no cambia y devuelve `false`. Una línea `SOLD` no cambia nunca más. Getter `isSold`.
    - `Order`:
      - Propiedades: `{ id; number: number | null; customerId; source; status; statusSince: Date; deliveryMode; ref: Ref | null; recipientName: string | null; attempt; paymentClaimedAt; paymentClaimedBy; paidAt; rejectReason; expireReason: ExpiryReason | null; attentionReason; cartCode: string | null; createdBy; lines: OrderLine[]; createdAt; updatedAt }`.
      - Todo cambio de estado pasa por un método privado `moveTo(status, now)` que fija `statusSince = now` (D6 «Acciones directas»).
      - `Order.place(input: { customerId; source; deliveryMode; ref; recipientName; cartCode; createdBy; lines: { variantId; sku; units; priceCents }[] }, now)`: id `randomUUID()`, `lineNo` de 1 a n, un `reservationId` nuevo por línea, todas `REQUESTED`, `status = 'RESERVING'`, `statusSince = now`, `attempt = 1`. Deja pendiente `order.placed` con `lines` y `release = []`.
      - `assignNumber(n)`: lo llama el repositorio al insertar.
      - `pullEvents(): OrderEvent[]` arma los payloads con el `number` actual (lanza si es `null`) y vacía la lista.
      - `unsoldLines()`. `restore` y `snapshot`.
    - `ReservationFact { type: 'activated' | 'rejected' | 'released' | 'expired' | 'sold' | 'sale_rejected'; reservationId: string; holderRef: string; lineNo: number; reason: string | null }`.
    - Puerto:
      - `interface OrdersRepository { create(order: Order, guard: OrderGuard, now: Date): Promise<{ order: Order; replayed: boolean }>; findByIdempotencyKey(key: string): Promise<Order | null>; findOpenByCustomer(customerId: string): Promise<Order[]>; modify(id: string, fn: (order: Order) => void, now: Date): Promise<Order>; findById(id: string): Promise<Order | null>; findInTransitSince(reservingBefore: Date, confirmingBefore: Date, limit: number): Promise<string[]> }`.
      - `OrderGuard = { idempotency: { key: string; requestHash: string } | null; pairLimit: number | null; cartCode: CartCode | null }`.
      - `ORDERS_REPOSITORY`.
  - Pruebas: `order.entity.spec.ts`:
    - parte de dominio de OL «Order from lines» (`RESERVING`, intento 1, líneas numeradas, `reservationId` distintos);
    - `pullEvents()` da un `order.placed` con las líneas nuevas y `release` vacío, y una segunda llamada da `[]`;
    - `pullEvents()` sin número lanza;
    - reglas de `OrderLine.advanceTo` (`SOLD` no cambia; `ACTIVE` no vuelve a `REQUESTED`).
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/entities`; 2) el hook.
  - Depende de: 8.2, 8.3.

- [ ] 8.5 [domain] Acciones del pedido: confirmar el pago, cancelar y cortar un `RESERVING` sin resolver.
  - Archivos: modifica `services/api/src/orders/domain/entities/order.entity.ts`. Crea `services/api/src/orders/domain/entities/order-actions.spec.ts`.
  - Hace (D6, tabla «Acciones de una persona y de la conciliación», «Liberar al salir», «Caso abierto» y «Motivo de vencimiento»):
    - `confirmPayment(input: { by: string; freeze: 'FROZEN' | 'NOT_FROZEN' | 'NOT_ATTEMPTED'; now: Date })`, una función por estado:
      - `RESERVING`: anota el pago (`paymentClaimedAt`, `paymentClaimedBy`) si no estaba y no cambia el estado.
      - `RESERVED` o `EXPIRED` con todas las líneas `SOLD`: `PAID`, `paidAt`, limpia `attentionReason` y `expireReason`, y `order.paid`.
      - `RESERVED` con `freeze === 'FROZEN'`: `CONFIRMING`, anota el pago, limpia `attentionReason` y deja `order.payment_confirmed` con las líneas no vendidas y `confirmedBy`.
      - `RESERVED` con otro valor, y `EXPIRED`: pago tardío (abajo).
      - `CONFIRMING` y `PAID`: no cambian.
      - `CANCELLED` y `REJECTED`: lanzan `OrderTransitionConflictError` sin cambiar nada.
    - Pago tardío (`startNewAttempt`, privado): anota el pago si no estaba; `attempt + 1`; limpia `expireReason`; un `reservationId` nuevo para cada línea no vendida, que vuelve a `REQUESTED` con `OrderLine.restartWith(reservationId)` (la única excepción a «solo avanza», D6 «Líneas»; una línea `SOLD` nunca retrocede); `status = 'RESERVING'`; y deja `order.placed` con esas líneas y `release` = las reservas del intento que deja cuyas líneas estaban `REQUESTED` o `ACTIVE`.
    - `cancel(now)`:
      - Desde `RESERVING`, `RESERVED` y `EXPIRED`: `CANCELLED` y `order.cancelled` con `release`. Si hay pago anotado (siempre lo hay si alguna línea está `SOLD`), cambia el motivo a `CANCELLED_WITH_PAYMENT` y deja `order.attention_required`; si no, limpia `attentionReason`. `expireReason` se conserva como historia.
      - `CANCELLED` no cambia. `CONFIRMING`, `PAID` y `REJECTED` lanzan `OrderTransitionConflictError`.
    - `timeOutReserving(now)`: la usa la conciliación después de aplicar los hechos leídos (tarea 10.7). Solo desde `RESERVING`: pasa a `EXPIRED` con `expireReason` y `attentionReason` en `RESERVING_TIMEOUT`, `order.expired` (con `release` y `reason: 'RESERVING_TIMEOUT'`) y `order.attention_required`. Desde otro estado no cambia.
    - Todo paso a `EXPIRED` guarda `expireReason` con el mismo `reason` de `order.expired`.
    - `paymentClaimedAt` y `paymentClaimedBy` se fijan una vez y nunca se borran. Un motivo nuevo reemplaza al anterior.
  - Pruebas: `order-actions.spec.ts`, un caso por fila de la tabla de acciones, con estos escenarios en su parte de dominio:
    - OL «Confirm a cancelled order» y OL «Confirm a rejected order».
    - OL «Confirm an order whose lines are all sold».
    - OL «Confirm while still reserving».
    - OL «Reason cleared by a confirmation» (conserva el primer `paymentClaimedAt`).
    - OL «Late payment with the pair free»: hasta el intento 2.
    - OL «Cancel twice», OL «Cancel a paid order», OL «Cancel a confirming order» y OL «Cancel a rejected order».
    - OL «Cancel an order with a sold line» y OL «Cancel an order with a claimed payment».
    - OL «Cancel without a claimed payment clears the reason» (`EXPIRED` con `RESERVING_TIMEOUT` y sin pago queda sin motivo) y OL «Cancel with a claimed payment changes the reason» (`EXPIRED` con `LATE_PAYMENT_NO_STOCK` pasa a `CANCELLED_WITH_PAYMENT`).
    - «statusSince cambia en cada cambio de estado y no cambia si el estado sigue igual».
    - OL «Cancel releases the attempt»: `release` lleva la reserva `ACTIVE` y la `REQUESTED`.
    - Parte de dominio de OL «Reservation command never answered» (`timeOutReserving`).
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/entities`; 2) el hook.
  - Depende de: 8.4.

- [ ] 8.6 [domain] Hechos de reserva en el pedido: activada, rechazada y liberada.
  - Archivos: crea `services/api/src/orders/domain/entities/order-facts.ts`, con funciones puras que llama `Order.applyFact`, para no pasar de 25 líneas por función. Modifica `order.entity.ts` (`applyFact(fact: ReservationFact, now: Date)`). Crea `services/api/src/orders/domain/entities/order-facts-a.spec.ts`.
  - Hace (D6 «Hechos de reserva», matriz de 6 × 7 y tabla de motivos):
    - Hecho vigente: su `reservationId` es el vigente de la línea `lineNo` y hace avanzar el estado de la línea. Un hecho no vigente no cambia nada (`reservation.sold` es la excepción y llega en la tarea 8.7).
    - «Evaluar el apartado» (`evaluateReserving`), tras cambiar una línea con el pedido en `RESERVING`:
      - todas `SOLD`: `PAID`, `paidAt`, sin motivo de atención, y `order.paid`;
      - si no, todas las no vendidas `ACTIVE`: `RESERVED` y `order.reserved`; con pago anotado, además `PAYMENT_TO_CONFIRM` y `order.attention_required`.
    - Filas de `reservation.activated`, `reservation.rejected` y `reservation.released` en los siete estados. En `RESERVING`, `reservation.rejected` sigue la tabla de motivos:
      - `INSUFFICIENT_STOCK` sin pago: `REJECTED` con ese motivo y `order.rejected` con `release`.
      - `INSUFFICIENT_STOCK` con pago: `EXPIRED` con `LATE_PAYMENT_NO_STOCK`, `order.expired` y `order.attention_required`.
      - `PROCESSING_FAILED` sin pago: `REJECTED` con `PROCESSING_FAILED`.
      - `PROCESSING_FAILED` con pago: `EXPIRED` con `STOCK_PROCESSING_FAILED` y el caso abierto.
      - `LINE_ALREADY_HELD`: no cambian ni el pedido ni la línea.
    - Todo evento que deja el pedido en un estado final o en `EXPIRED` lleva en `release` las reservas no finales del intento.
  - Pruebas: `order-facts-a.spec.ts`, un `it.each` por cada celda de las tres filas (21 celdas) y las seis de la tabla de motivos, con estos escenarios en su parte de dominio:
    - OL «Pairs reserved».
    - OL «Repeated fact»: el mismo `activated` dos veces deja un solo cambio y un solo evento.
    - OL «Reservation activated after cancelling»: el pedido sigue `CANCELLED`.
    - OL «Multi-variant cart with one sold out»: `REJECTED`, y `release` lleva las otras dos.
    - OL «Reservation processing failed without payment».
    - OL «Stock processing failed with a claimed payment».
    - OL «Line already held does not close the order», en la parte de `LINE_ALREADY_HELD`.
    - OL «Late payment without stock», en la parte de dominio.
    - Parte de OL «Facts that arrive at closed orders»: un `reservation.rejected` vigente a un `EXPIRED` y un `reservation.released` vigente a un `REJECTED` marcan la línea y no cambian el pedido ni publican.
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/entities`; 2) el hook.
  - Depende de: 8.5.

- [ ] 8.7 [domain] Hechos de reserva en el pedido: vencida, vendida y venta rechazada.
  - Archivos: modifica `services/api/src/orders/domain/entities/order-facts.ts`. Crea `services/api/src/orders/domain/entities/order-facts-b.spec.ts`.
  - Hace (D6, matriz, filas `reservation.expired`, `reservation.sold` y `reservation.sale_rejected`; «Por qué una venta parcial no vende dos veces la misma línea»):
    - `reservation.expired` vigente:
      - en `RESERVING` o `RESERVED` sin pago: `EXPIRED`, `order.expired` con `reason: 'TTL'` y `release`;
      - lo mismo con pago anotado, más `EXPIRED_WITH_PAYMENT` y `order.attention_required`;
      - en `CONFIRMING`: `EXPIRED` con `SALE_NOT_APPLIED`, `order.expired` y `order.attention_required`.
    - `reservation.sold` se aplica por `holderRef` y `lineNo`, sea o no la reserva vigente. La línea queda `SOLD` con el `reservationId` vendido, y después:
      - en `RESERVING`, evalúa el apartado;
      - en `RESERVED` y `CONFIRMING`, si todas están `SOLD`, `PAID`, `paidAt`, sin motivo de atención ni de vencimiento, y `order.paid`;
      - en `CANCELLED`, `EXPIRED` y `REJECTED`, `SALE_AFTER_CLOSE` y `order.attention_required`;
      - en `PAID`, no cambia.
    - `reservation.sale_rejected` vigente en `CONFIRMING`: `EXPIRED` con `SALE_NOT_APPLIED`. En los demás estados, nada.
  - Pruebas: `order-facts-b.spec.ts`, un `it.each` por cada una de las 21 celdas, con estos escenarios en su parte de dominio:
    - OL «Sale applied».
    - OL «Reservation expires» y OL «Reservation expires while the order is still reserving».
    - OL «Reservation expires with a claimed payment».
    - OL «Sale not applied» y OL «Sale never requested».
    - OL «Sale that arrives at a closed order» (`CANCELLED` y `REJECTED`).
    - OL «Last line sold while reserving or reserved» y OL «Repeated sale on a paid order».
    - OL «Reservation expires with a claimed payment while reserving».
    - Parte de OL «Facts that arrive at closed orders»: un `reservation.expired` vigente a un `CANCELLED` marca la línea y no publica.
    - OL «Sale that arrives after the sale rejection».
    - OL «Fact from a previous attempt»: un `expired` del intento 1 no cambia nada en el intento 2.
    - OL «Line already held does not close the order», completo: tras el `LINE_ALREADY_HELD` llega el `sold` y se vuelve a evaluar el apartado.
    - OL «Partial sale then late payment»: `confirmPayment` sobre el `EXPIRED` resultante solo da `reservationId` nuevo a la línea 2.
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/entities`; 2) el hook.
  - Depende de: 8.6.

## 9. Puertos y fakes del pedido

- [ ] 9.1 [domain] `InMemoryCartsRepository` y el contrato de carritos.
  - Archivos: crea `services/api/src/orders/testing/in-memory-orders-store.ts` (`InMemoryOrdersStore`, con `orders`, `carts`, `published` y el contador de números, que comparten los fakes de pedidos y carritos), `services/api/src/orders/testing/in-memory-carts.repository.ts`, `services/api/src/orders/testing/carts-repository.contract.ts` (`cartsRepositoryContract`) y `services/api/src/orders/testing/in-memory-orders.spec.ts`.
  - Hace (D9 «Purga»; tabla de contratos, fila `CartsRepository`):
    - `insert` devuelve `false` si el código existe.
    - `purgeExpired(now, limit)` borra hasta `limit` vencidos y no consumidos y devuelve cuántos.
    - `findByCode` no consume.
    - El fake tiene `collideNext(n: number)`, que hace que los próximos `n` `insert` devuelvan `false`. Lo usa la tarea 10.8.
    - El mundo del contrato es `{ carts: CartsRepository; consume(code: CartCode, orderId: string, at: Date): Promise<void> }`; `consume` marca un carrito como consumido (en Postgres, con `UPDATE carts SET consumed_at = $3, order_id = $2 WHERE code = $1`).
  - Pruebas: en el contrato, contra el fake: «emite y lee»; «un código repetido no se inserta»; «leer no consume»; parte de repositorio de CC «Purge on issue» (150 vencidos sin usar y uno consumido vencido: `purgeExpired(now, 100)` da 100, la segunda da 50 y el consumido sigue).
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/in-memory-orders.spec.ts`; 2) el hook.
  - Depende de: 8.3.

- [ ] 9.2 [domain] `InMemoryOrdersRepository` y el contrato de creación.
  - Archivos: crea `services/api/src/orders/testing/in-memory-orders.repository.ts` y `services/api/src/orders/testing/orders-repository.contract.ts`, que exporta `ordersCreateContract` y `ordersGuardContract`. Amplía `in-memory-orders.spec.ts`.
  - Hace (D8 «Orden de los pasos en `OrdersRepository.create`»): el fake implementa los seis métodos del puerto sobre `InMemoryOrdersStore`:
    - `create` sigue los pasos de D8: 1) la clave de idempotencia, con `OrderIdempotencyConflictError` si la huella es otra; 2) si `pairLimit` no es nulo, suma las unidades de los pedidos `RESERVING`, `RESERVED` y `CONFIRMING` de la clienta y lanza `PairLimitExceededError` si se pasa; 3) consume el código, o lanza `CartCodeConsumedError`, `CartCodeExpiredError` o `CartCodeNotFoundError`; 4) asigna el número creciente y guarda los eventos de `pullEvents()` en `published`.
    - Una falla en cualquier paso no deja nada guardado.
    - `modify` aplica `fn` y guarda los eventos, o no guarda nada si `fn` lanza. `failNextModify()` hace que el próximo `modify` lance después de llamar a `fn` sin guardar nada (lo usa la tarea 10.3 para simular una caída).
    - `findByIdempotencyKey(key)` devuelve el pedido con esa clave o `null`.
  - Pruebas: el mundo es `{ orders: OrdersRepository; carts: CartsRepository; newCustomer(): Promise<string>; newVariant(): Promise<string>; eventsOf(orderId: string): Promise<{ type: string; payload: Record<string, unknown> }[]> }`. Corren contra el fake.
    - `ordersCreateContract`:
      - «crea un pedido RESERVING con número»;
      - «dos pedidos seguidos tienen números crecientes» (compara dos, sin suponer que empieza en 1);
      - «guarda order.placed con el cambio».
    - `ordersGuardContract`:
      - «findByIdempotencyKey encuentra el pedido por su clave y da null con otra»;
      - «clave repetida con el mismo contenido devuelve el original con replayed true»;
      - «clave repetida con otro contenido da conflicto y no crea nada»;
      - «la repetición no cuenta para el tope ni toca el código»;
      - «la misma clave a la vez con el mismo código: las dos reciben el mismo pedido» (`Promise.all`);
      - «límite: 2 abiertos más 1 con límite 2 se rechaza sin crear»;
      - parte de repositorio de OL «Cart over the limit by itself» (3 pares solos);
      - «pairLimit null no revisa»;
      - parte de repositorio de OL «Staff orders count for the cap» (un pedido `STAFF` `RESERVED` de 2 pares cuenta para un `create` con `pairLimit` 2);
      - «tres a la vez con límite 2: dos se crean y uno se rechaza» (parte de repositorio de OL «Third simultaneous pair from the same phone»);
      - «consumo del código en la misma transacción»: el carrito queda con `consumed_at` y `order_id`;
      - parte de repositorio de CC «Consumed code rejected», CC «Expired code» y CC «Unknown code on create»;
      - parte de repositorio de CC «Order refused by the pair limit» (el código sigue sin consumir);
      - parte de repositorio de CC «Two orders with the same code at once» (claves distintas: uno se crea y el otro recibe `CartCodeConsumedError`).
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/in-memory-orders.spec.ts`; 2) el hook.
  - Depende de: 9.1, 8.4.

- [ ] 9.3 [domain] Contrato de `modify` y de las lecturas de pedidos.
  - Archivos: amplía `services/api/src/orders/testing/orders-repository.contract.ts` (exporta `ordersModifyContract`), `in-memory-orders.repository.ts` si alguna lectura falla, e `in-memory-orders.spec.ts`.
  - Hace (D6 «Acciones directas» y «Conciliación de pedidos en tránsito»; D7 «Pedidos abiertos de una clienta»).
  - Pruebas: `ordersModifyContract`, contra el fake:
    - «modify aplica fn, guarda y publica los eventos de la entidad»;
    - «si fn lanza no se guarda nada ni se publica»;
    - «modify de un id inexistente lanza OrderNotFoundError»;
    - «findById devuelve el pedido con sus líneas»;
    - parte de repositorio de OL «Open orders only» (`findOpenByCustomer` con uno `RESERVED`, uno `PAID` y uno `EXPIRED` devuelve solo el `RESERVED`);
    - «findInTransitSince devuelve los RESERVING con statusSince anterior o igual a reservingBefore y los CONFIRMING con statusSince anterior o igual a confirmingBefore, ordenados por statusSince y con límite»;
    - «modify fija statusSince al cambiar de estado»;
    - «carrera entre un hecho y Confirmar pago»: dos `modify` a la vez sobre el mismo pedido, uno anota el pago y el otro aplica un `activated`, y se conservan los dos efectos.
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/in-memory-orders.spec.ts`; 2) el hook.
  - Depende de: 9.2.

- [ ] 9.4 [application] Puertos `OrderReservationsPort` y `CustomerDirectoryPort`, con fakes y contratos.
  - Archivos: crea `services/api/src/orders/application/ports/order-reservations.port.ts`, `services/api/src/orders/application/ports/customer-directory.port.ts`, `services/api/src/orders/testing/fake-order-reservations.ts`, `services/api/src/orders/testing/fake-customer-directory.ts`, `services/api/src/orders/testing/order-reservations.contract.ts` (`orderReservationsContract`), `services/api/src/orders/testing/customer-directory.contract.ts` (`customerDirectoryContract`) y `services/api/src/orders/testing/fakes.spec.ts`.
  - Hace (D3 «Puerto en `orders`»; D10; «Puertos nuevos y firmas», servicios):
    - `OrderReservationsPort`: `freezeAll(orderId: string, reservationIds: string[], now: Date): Promise<boolean>` y `statusOf(reservationIds: string[]): Promise<ReservationView[]>`, con `ReservationView = { reservationId: string; status: string; expiresAt: Date | null; frozenUntil: Date | null; rejectReason: string | null }` y el token `ORDER_RESERVATIONS`. Una reserva sin fila no aparece.
    - `CustomerDirectoryPort`: `register(phone: string, name: string | null): Promise<string>` y `find(id: string): Promise<{ id: string; phone: string; name: string | null } | null>`, con el token `CUSTOMER_DIRECTORY`. Un teléfono inválido rechaza con `FieldValidationError([{ field: 'customer.phone', message }])` y un nombre inválido con `field: 'customer.name'`.
    - `FakeOrderReservations` guarda vistas sembradas (`seed(view, holderRef)`), congela todas o ninguna con las reglas de D3 y deja ver qué congeló.
    - `FakeCustomerDirectory` usa por dentro `RegisterCustomerUseCase` con `InMemoryCustomersRepository` (`testing/` puede importar de otro contexto) y traduce sus errores de validación como arriba.
  - Pruebas: `fakes.spec.ts` corre los dos contratos contra los fakes:
    - `orderReservationsContract`: «congela todas o ninguna con el plazo de inventario (900 s)», «congelar de nuevo no mueve el plazo», «statusOf devuelve estado, fechas y el motivo de una REJECTED», «una reserva sin fila no aparece»; el mundo siembra reservas.
    - `customerDirectoryContract`: «el mismo teléfono da el mismo id», «find devuelve teléfono y nombre», «find de un id desconocido da null», «un teléfono inválido rechaza con el campo customer.phone».
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/fakes.spec.ts`; 2) el hook.
  - Depende de: 7.2, 8.1.

- [ ] 9.5 [application] Puertos `CatalogPricingPort` y `SettleWaiterPort`, `ORDER_SETTINGS`, fakes y contratos.
  - Archivos: crea `services/api/src/orders/application/ports/catalog-pricing.port.ts`, `services/api/src/orders/application/ports/settle-waiter.port.ts`, `services/api/src/orders/application/ports/order-settings.ts`, `services/api/src/orders/testing/fake-catalog-pricing.ts`, `services/api/src/orders/testing/immediate-settle-waiter.ts`, `services/api/src/orders/testing/catalog-pricing.contract.ts` (`catalogPricingContract`) y `services/api/src/orders/testing/settle-waiter.contract.ts` (`settleWaiterContract`). Amplía `fakes.spec.ts`.
  - Hace («Puertos nuevos y firmas»; D7; D12):
    - `CatalogPricingPort.price(variantIds: string[]): Promise<Map<string, VariantPricing>>`, con `VariantPricing = { variantId; sku; productName; size; color: string | null; priceCents; available; published: boolean }` y el token `CATALOG_PRICING`. Una variante que no existe no está en el mapa.
    - `SettleWaiterPort.waitUntil(orderId: string, settled: (status: OrderStatus) => boolean, timeoutMs: number): Promise<Order>`, con el token `SETTLE_WAITER`.
    - `OrderSettings { maxPairsPerCustomer; settleWaitMs; settlePollMs; reservingTimeoutSeconds; confirmingTimeoutSeconds; cartMaxLines; cartMaxUnits; cartTtlSeconds }` y `ORDER_SETTINGS`.
    - `FakeCatalogPricing.add(pricing)`.
    - `ImmediateSettleWaiter(orders: OrdersRepository)` devuelve `findById` una sola vez, sin temporizadores, y lanza `OrderNotFoundError` si no existe.
  - Pruebas: en `fakes.spec.ts`:
    - `catalogPricingContract`: «una variante no publicada viene con published false»; «el precio es el del servidor»; «available es on_hand menos reserved»; «un id desconocido no está en el mapa». El mundo crea variantes con precio, publicación y stock.
    - `settleWaiterContract`, con el mundo `{ waiter; orders: OrdersRepository; seedOrder(status): Promise<string> }`: «devuelve enseguida un pedido ya estable»; «con timeoutMs 0 devuelve el pedido en tránsito».
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/fakes.spec.ts`; 2) el hook.
  - Depende de: 9.2, 8.1.

## 10. Casos de uso del pedido

- [ ] 10.1 [application] `PlaceOrderUseCase` con líneas.
  - Archivos: crea `services/api/src/orders/application/dtos/order.dtos.ts`, `services/api/src/orders/application/support/order-request.ts`, `services/api/src/orders/application/use-cases/place-order.use-case.ts` y `services/api/src/orders/application/use-cases/place-order.use-case.spec.ts`.
  - Hace (D7, D8 «Pasos de `PlaceOrder`», D10; D11 «`POST /orders` recibe»):
    - DTOs en `order.dtos.ts`:
      - `PlaceOrderCommand { source: OrderSource; customer: { phone: string; name: string | null }; cartCode: string | null; lines: { variantId: string; units: number }[] | null; deliveryMode: string; ref: string | null; recipientName: string | null; idempotencyKey: string | null; createdBy: string; maxWaitMs?: number }`.
      - `OrderResult { id; number; status; source; deliveryMode; ref; customerId; attempt; totalCents; paymentClaimedAt; paymentClaimedBy; paidAt; rejectReason; expireReason; attentionReason; createdAt; updatedAt; lines: OrderLineResult[]; settled: boolean; replayed: boolean }`.
      - `OrderLineResult { lineNo; variantId; sku; units; priceCents; status; reservationId; reservationStatus: string | null; expiresAt: Date | null; frozenUntil: Date | null }`: `status` es el de la línea; `reservationStatus`, `expiresAt` y `frozenUntil` salen de `statusOf` (D6 «Líneas»; `null` si la reserva aún no tiene fila).
      - El resultado nunca trae `recipientName` ni datos de la clienta (D7 «Resultados sin datos personales»).
      - `ORDER_RESULT_KEYS`, `ORDER_LINE_RESULT_KEYS` y `toOrderResult(order, views, settled, replayed)`.
    - `order-request.ts` valida antes de tocar nada, con `FieldValidationError` (422):
      - exactamente uno de `cartCode` o `lines` (campo `lines`);
      - `ref` con `Ref.of` (campo `ref`);
      - `deliveryMode` (campo `deliveryMode`);
      - `units` con `Units.of` (campo `lines[i].units`).
    - `execute`, en este orden (la clave y el carrito llegan en la tarea 10.2):
      1. valida;
      2. `directory.register(phone, name)`, en su propia transacción (D10);
      3. `pricing.price(ids)`: una variante ausente, inactiva o no publicada da `FieldValidationError` en `lines[i].variantId`, sin crear nada;
      4. `Order.place(...)`;
      5. `orders.create(order, { idempotency: null, pairLimit: source === 'AGENT' ? settings.maxPairsPerCustomer : null, cartCode: null }, now)`;
      6. `waiter.waitUntil(id, (s) => s !== 'RESERVING', wait)`, con `wait = Math.min(command.maxWaitMs ?? settings.settleWaitMs, settings.settleWaitMs)` (D7);
      7. `reservations.statusOf(...)`;
      8. el resultado, con `settled = status !== 'RESERVING'` y `replayed` según `create`.
  - Pruebas: con `InMemoryOrdersStore`, los fakes de 9.x y `FakeClock`:
    - OL «Order from lines» (`RESERVING`, origen `STAFF`, número mayor que el del pedido anterior, clienta registrada, precio actual);
    - OL «Invalid phone» (422 en `customer.phone`, sin pedido ni clienta);
    - OL «Both cart code and lines» (422, nada creado);
    - OL «Unavailable variant in the lines» (422 en `lines[1].variantId`, sin pedido);
    - OL «Invalid ref on create» y OL «Direct ref without a cart» (`live-dic` queda en el pedido);
    - OL «Cart over the limit by itself» (`AGENT`, 3 pares: `PairLimitExceededError`);
    - OL «Staff order is not capped» (`STAFF`, 3 pares, se crea) y parte de aplicación de OL «Staff orders count for the cap»;
    - OL «Customer kept when the order is refused» (por el tope);
    - OL «Wait runs out» (`ImmediateSettleWaiter` devuelve `RESERVING` con `settled: false`);
    - parte de aplicación de OL «Shorter wait per call»: con `settleWaitMs` 5000 y `maxWaitMs: 0`, un waiter espía recibe `timeoutMs` 0;
    - parte de aplicación de OL «Third simultaneous pair from the same phone» (3 llamadas `AGENT` a la vez: 2 creadas, 1 rechazada).
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/place-order.use-case.spec.ts`; 2) el hook.
  - Depende de: 9.3, 9.4, 9.5, 8.7.

- [ ] 10.2 [application] `PlaceOrderUseCase` con clave de idempotencia, código de carrito y `ref`.
  - Archivos: modifica `place-order.use-case.ts`, `order-request.ts` y `place-order.use-case.spec.ts`.
  - Hace (D8 «Crear es idempotente» y «Pasos de `PlaceOrder`»; D9 «Consumo» y «`ref`»):
    - La clave se valida con `^[A-Za-z0-9._:-]{8,64}$`; si no cumple, `FieldValidationError` en `idempotencyKey`.
    - `requestHash` es `sha256` de `JSON.stringify([source, teléfono sin espacios ni guiones, cartCode ?? lines, deliveryMode, ref, recipientName])`.
    - El orden de `execute` pasa a ser:
      1. valida;
      2. si llegó clave, `orders.findByIdempotencyKey(key)`. Si existe con la misma huella, espera como en 10.1 y devuelve ese pedido con `replayed: true`; si la huella es otra, lanza `OrderIdempotencyConflictError`. Esto va antes de leer el carrito, así un reintento cuyo código ya consumió ese mismo pedido no recibe `CART_CODE_CONSUMED`;
      3. con `cartCode`: `CartCode.parse` (campo `cartCode` si es inválido) y `carts.findByCode`; si es `null`, lanza `CartCodeNotFoundError`. Toma las líneas y el `ref` del carrito sin mirar si está consumido o vencido: eso lo decide `create` en su paso 3;
      4. registra a la clienta;
      5. lee precios. Una línea del carrito con una variante ausente, inactiva o no publicada da `FieldValidationError` en `cartCode`, con el índice de la línea en el mensaje, sin crear nada ni gastar el código;
      6. `create` con `idempotency: { key, requestHash }` y `cartCode`. `create` vuelve a comprobar la clave bajo su candado por si dos llegan a la vez.
    - El `ref` del carrito manda sobre el recibido.
  - Pruebas:
    - OL «Retry with the same key» (un solo pedido y un solo conjunto de reservas; la repetición trae `replayed: true`);
    - OL «Retry does not count twice for the cap» (`AGENT`, 2 pares, clave `agente-0001`);
    - OL «Sequential retry after the cart code was consumed» (clave `pedido-0003`: la segunda llamada devuelve el mismo pedido);
    - OL «Same key, different content» (`OrderIdempotencyConflictError`);
    - OL «Invalid key format» (`corta`: 422 en `idempotencyKey`);
    - parte de aplicación de OL «Same key at the same time with the same cart code»;
    - OL «Variant unpublished after the cart was issued» (422 en `cartCode`; el código sigue sin consumir);
    - OL «Both refs» (manda `live-nov`) y parte de aplicación de OL «Ref from the cart»;
    - CC «Expired code» (con `FakeClock` avanzado más de 24 h);
    - CC «Unknown code on create»;
    - CC «Consumed code rejected»;
    - CC «Order refused by the pair limit» (el código sigue vigente y se puede leer).
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/place-order.use-case.spec.ts`; 2) el hook.
  - Depende de: 10.1.

- [ ] 10.3 [application] `ConfirmPaymentUseCase`.
  - Archivos: crea `services/api/src/orders/application/use-cases/confirm-payment.use-case.ts` y `services/api/src/orders/application/use-cases/confirm-payment.use-case.spec.ts`. Suma `ConfirmPaymentCommand { orderId: string; confirmedBy: string; maxWaitMs?: number }` a `order.dtos.ts`.
  - Hace (D6 «Confirmar pago sin una segunda conexión»; D7):
    1. `findById`, sin bloquear; si no existe, `OrderNotFoundError`.
    2. Si el pedido está `RESERVED` y tiene líneas no vendidas, llama a `reservations.freezeAll(orderId, ids de las no vendidas, now)` y el resultado da `'FROZEN'` o `'NOT_FROZEN'`; si no, `'NOT_ATTEMPTED'`.
    3. `orders.modify(id, (o) => o.confirmPayment({ by, freeze, now }), now)`.
    4. `waitUntil(id, (s) => s !== 'RESERVING' && s !== 'CONFIRMING', wait)`, con la misma regla de `maxWaitMs` que la tarea 10.1. Confirmar un pedido que ya está `CONFIRMING` espera igual que la primera vez; uno `PAID` vuelve enseguida porque ya es estable.
    5. El resultado con `statusOf`.
    - Nunca abre la transacción del pedido mientras congela. El pago tardío no revisa el tope.
  - Pruebas:
    - OL «Confirm twice» (la segunda devuelve el pedido sin cambios y con el mismo `paymentClaimedAt`);
    - OL «Confirm a cancelled order» y OL «Confirm a rejected order» (conflicto);
    - OL «Confirm an order whose lines are all sold» (un `EXPIRED` con `SALE_AFTER_CLOSE` y un `RESERVED`, los dos con todas las líneas `SOLD`: `PAID` sin motivo de atención, sin llamar a `freezeAll`);
    - OL «Confirm while still reserving»;
    - parte de aplicación de OL «Late payment is not capped» (2 pares `RESERVED` de la clienta y el pago tardío de su `EXPIRED` no lanza `PairLimitExceededError`; la e2e es la tarea 14.6);
    - parte de aplicación de OL «Reserved order whose reservation expired without being swept» (`freezeAll` da `false` y el pedido toma el pago tardío);
    - OL «Reason cleared by a confirmation»;
    - OL «Confirm again after a crash between freezing and saving»: con `failNextModify()`, la primera confirmación congela y falla al guardar; la segunda encuentra las reservas `FROZEN` (`freezeAll` da `true`), el pedido pasa a `CONFIRMING` y no toma el pago tardío;
    - parte de aplicación de OL «Confirm a confirming order» (con un pedido `CONFIRMING`, la llamada espera con el predicado de arriba);
    - «un id desconocido da OrderNotFoundError».
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/confirm-payment.use-case.spec.ts`; 2) el hook.
  - Depende de: 10.1.

- [ ] 10.4 [application] `CancelOrderUseCase`, `GetOrderUseCase` y la lista blanca de resultados.
  - Archivos: crea `services/api/src/orders/application/use-cases/cancel-order.use-case.ts`, `services/api/src/orders/application/use-cases/get-order.use-case.ts`, `services/api/src/orders/application/use-cases/cancel-get-order.use-case.spec.ts` y `services/api/src/orders/application/use-cases/order-results-whitelist.spec.ts`. Suma `CancelOrderCommand { orderId }` y `GetOrderQuery { orderId: string; paidOnly: boolean }` a `order.dtos.ts`.
  - Hace (D6; D7 «Resultados sin datos personales»; D11 y P5):
    - `CancelOrderUseCase`: `modify(id, (o) => o.cancel(now))` y el resultado (`settled: true`).
    - `GetOrderUseCase`: si el id no es un uuid, no existe, o `paidOnly` y el pedido no está `PAID`, lanza `OrderNotFoundError`. Si no, devuelve el resultado.
  - Pruebas:
    - `cancel-get-order.use-case.spec.ts`: OL «Cancel twice»; OL «Cancel a paid order» (conflicto); parte de aplicación de OL «Dispatch reads an unpaid order» (`paidOnly` y `RESERVED` dan `OrderNotFoundError`, igual que un id inexistente).
    - `order-results-whitelist.spec.ts`, OL «No personal keys in results»: crea, confirma, cancela y consulta con los casos de uso. Todas las claves de cada resultado, y de cada línea, están en `ORDER_RESULT_KEYS` y `ORDER_LINE_RESULT_KEYS` e incluyen `customerId`. Una función recursiva recorre cada resultado, también los objetos anidados, y no encuentra ninguna de las claves `phone`, `name`, `customerName`, `customerPhone` ni `recipientName`.
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases`; 2) el hook.
  - Depende de: 10.3.

- [ ] 10.5 [application] `GetOrderContactUseCase` y `ListOpenOrdersByCustomerUseCase`.
  - Archivos: crea `services/api/src/orders/application/use-cases/get-order-contact.use-case.ts`, `services/api/src/orders/application/use-cases/list-open-orders-by-customer.use-case.ts` y `services/api/src/orders/application/use-cases/customer-orders.use-cases.spec.ts`.
  - Hace (D7):
    - `GetOrderContactUseCase.execute(orderId)` devuelve `{ customerPhone: string; customerName: string | null; recipientName: string | null }`: lee el pedido (`OrderNotFoundError` si no existe), la clienta con `CustomerDirectoryPort.find` y el `recipientName` del pedido. Solo lo usan las rutas del personal (D7 «Resultados sin datos personales»).
    - `ListOpenOrdersByCustomerUseCase.execute(customerId)` devuelve `OrderResult[]` de `findOpenByCustomer`. No tiene ruta HTTP.
  - Pruebas: OL «Open orders only» (con uno `RESERVED`, uno `PAID` y uno `EXPIRED`, devuelve solo el `RESERVED`, sin `phone` ni `name`); «el contacto devuelve el teléfono y el nombre de la clienta y el nombre de quien recibe»; «un pedido desconocido da OrderNotFoundError».
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/customer-orders.use-cases.spec.ts`; 2) el hook.
  - Depende de: 10.4.

- [ ] 10.6 [application] `ApplyReservationFactUseCase`.
  - Archivos: crea `services/api/src/orders/application/use-cases/apply-reservation-fact.use-case.ts` y `services/api/src/orders/application/use-cases/apply-reservation-fact.use-case.spec.ts`. Suma `ApplyReservationFactCommand` (los campos de `ReservationFact`) a `order.dtos.ts`.
  - Hace (D6 «Suscriptores»: solo marca líneas y cambia el estado, nunca congela): `modify(holderRef, (o) => o.applyFact(fact, now), now)`. Si el pedido no existe, termina sin error.
  - Pruebas:
    - OL «Repeated fact» (`modify` dos veces con el mismo `activated` publica un solo `order.reserved`);
    - SE «Reservation fact delivered twice»;
    - OL «Fact from a previous attempt»;
    - parte de aplicación de OL «Reservation activated after cancelling»;
    - «un holderRef desconocido no lanza».
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/apply-reservation-fact.use-case.spec.ts`; 2) el hook.
  - Depende de: 10.4.

- [ ] 10.7 [application] `ReconcileTransitOrdersUseCase`, la conciliación de pedidos en tránsito.
  - Archivos: crea `services/api/src/orders/application/use-cases/reconcile-transit-orders.use-case.ts` y `services/api/src/orders/application/use-cases/reconcile-transit-orders.use-case.spec.ts`.
  - Hace (D6 «Conciliación de pedidos en tránsito» y fila «Conciliación, sin resolver»):
    - `execute(): Promise<{ reconciled: number }>`: `findInTransitSince(now - reservingTimeoutSeconds * 1000, now - confirmingTimeoutSeconds * 1000, 100)`.
    - Para cada id:
      - lee el pedido y llama a `reservations.statusOf` con el `reservationId` vigente de cada línea;
      - aplica por `modify` el hecho que corresponde a cada vista: `ACTIVE` da `activated`, `SOLD` da `sold`, `RELEASED` da `released`, `EXPIRED` da `expired` y `REJECTED` da `rejected` con su `rejectReason`. `FROZEN` y las reservas sin fila no dan hecho. Son los mismos hechos idempotentes que llegan por evento (`order.applyFact`, tareas 8.6 y 8.7);
      - si después de eso el pedido sigue `RESERVING`, llama a `order.timeOutReserving(now)` en el mismo `modify`. Un `CONFIRMING` con reservas vivas no cambia: lo resuelve el vencimiento del congelamiento.
    - El conciliador (tarea 11.10) repite si `reconciled === 100`.
  - Pruebas, con `FakeClock`:
    - OL «Reservation command never answered»: a los 119 s en `RESERVING` no cambia; a los 121 s queda `EXPIRED` con `RESERVING_TIMEOUT`, con `order.expired` y `order.attention_required`, y `ListOpenOrdersByCustomerUseCase` ya no lo lista (deja de contar para el tope).
    - Parte de aplicación de OL «Sales applied but the fact was lost»: un `CONFIRMING` cuyas reservas `FakeOrderReservations` muestra `SOLD`, a los 121 s queda `PAID` con `order.paid`.
    - OL «Confirming with live reservations waits»: un `CONFIRMING` con reservas `FROZEN` no cambia.
    - OL «At most 100 per pass»: 150 pedidos atascados en `RESERVING` dan `reconciled` 100 y después 50.
    - «un RESERVING cuya reserva figura ACTIVE pasa a RESERVED en lugar de vencer».
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/reconcile-transit-orders.use-case.spec.ts`; 2) el hook.
  - Depende de: 10.5.

- [ ] 10.8 [application] `IssueCartUseCase`.
  - Archivos: crea `services/api/src/orders/application/dtos/cart.dtos.ts`, `services/api/src/orders/application/use-cases/issue-cart.use-case.ts` y `services/api/src/orders/application/use-cases/issue-cart.use-case.spec.ts`.
  - Hace (D9):
    - `IssueCartCommand { lines: { variantId: string; units: number }[]; ref: string | null }` e `IssueCartResult { code: string; expiresAt: Date }`.
    - `execute`:
      1. valida el `ref` (`FieldValidationError` en `ref`);
      2. `Cart.issue` valida el tamaño con `cartMaxLines`, `cartMaxUnits` y `cartTtlSeconds`;
      3. `pricing.price(ids)`: una variante ausente o no publicada da `FieldValidationError` en `lines.<i>.variantId`;
      4. `carts.purgeExpired(now, 100)`;
      5. genera el código e `insert`; si choca, reintenta hasta 3 veces más (4 intentos en total, D9 «Código») y, si los cuatro chocan, lanza `Error` sin guardar nada.
    - No recibe precios: el comando no tiene ese campo.
  - Pruebas:
    - CC «Cart issued» (2 variantes publicadas con `ref` `live-nov`: código de 8 caracteres, vencimiento a 24 h y el carrito guarda el `ref`);
    - CC «Empty cart», CC «Unpublished variant», CC «Unknown variant», CC «Cart too large» y CC «Invalid ref» (422, sin carrito guardado);
    - parte de aplicación de CC «Purge on issue»;
    - CC «Code collision is retried»: con `collideNext(2)` el carrito se emite con el tercer código; con `collideNext(4)` la emisión falla y no queda ningún carrito.
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/issue-cart.use-case.spec.ts`; 2) el hook.
  - Depende de: 9.5, 9.1.

- [ ] 10.9 [application] `ReadCartUseCase`.
  - Archivos: crea `services/api/src/orders/application/use-cases/read-cart.use-case.ts` y `services/api/src/orders/application/use-cases/read-cart.use-case.spec.ts`. Amplía `cart.dtos.ts`.
  - Hace (D7 «`ReadCart` y el agente»; D9 «`GET /carts/:code`»):
    - `ReadCartResult` es una de cuatro formas: `{ status: 'NOT_FOUND' }`, `{ status: 'EXPIRED' }`, `{ status: 'CONSUMED'; orderId: string }` o `{ status: 'ACTIVE'; lines: CartLineResult[]; ref: string | null; expiresAt: Date }`.
    - `CartLineResult { variantId; productName; size; color; sku; priceCents; units; subtotalCents; available; enough: boolean }`, calculado en ese momento con `CatalogPricingPort`.
    - Un código mal formado responde `NOT_FOUND`. Leer no consume.
  - Pruebas:
    - CC «Read twice before reserving» (dos lecturas y después `PlaceOrderUseCase` con el código crea el pedido con esas líneas);
    - CC «Unknown code»;
    - CC «Consumed code tells its order»;
    - CC «Ambiguous letters»;
    - parte de aplicación de CC «Altered price ignored» (la línea muestra el precio del servidor);
    - CC «Expired code» al leer (con `FakeClock` avanzado más de 24 h, da `EXPIRED`).
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/read-cart.use-case.spec.ts`; 2) el hook.
  - Depende de: 10.8, 10.2.

## 11. Infraestructura del pedido

- [ ] 11.1 [infrastructure] `TypeOrmCartsRepository` y el esqueleto de `OrdersModule`.
  - Archivos: crea `services/api/src/orders/infrastructure/persistence/typeorm-carts.repository.ts`, `services/api/src/orders/orders.module.ts`, `services/api/test/orders/orders-sql.ts` (ayudas `insertCustomer(db)`, que devuelve el id, e `insertOrderVariant(db)`, que usa `insertVariant`) y `services/api/test/orders/typeorm-orders.e2e-spec.ts`. Modifica `services/api/src/app.module.ts` (agrega `OrdersModule` a `imports`).
  - Hace (D9; tabla de contratos, fila `CartsRepository`):
    - `insert`: `INSERT INTO carts (code, lines, ref, expires_at, created_at) VALUES ($1, $2::jsonb, $3, $4, $5) ON CONFLICT (code) DO NOTHING RETURNING code`; devuelve `true` si insertó.
    - `purgeExpired(now, limit)`: `DELETE FROM carts WHERE ctid IN (SELECT ctid FROM carts WHERE expires_at <= $1 AND consumed_at IS NULL LIMIT $2)`; devuelve las filas borradas.
    - `findByCode`: `SELECT`.
    - `OrdersModule` empieza con `providers: [{ provide: CARTS_REPOSITORY, useClass: TypeOrmCartsRepository }]`.
  - Pruebas: `typeorm-orders.e2e-spec.ts` corre `cartsRepositoryContract('TypeORM + Postgres', …)`, con `truncateAll` en la fábrica y `consume` por SQL. Incluye CC «Purge on issue» en Postgres.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts`; 2) el hook.
  - Depende de: 9.1, 2.2.

- [ ] 11.2 [infrastructure] `TypeOrmOrdersRepository`: filas, conversión y `create` sin guardas.
  - Archivos: crea `services/api/src/orders/infrastructure/persistence/order.rows.ts` (`OrderRow`, `OrderLineRow`, `toOrder(row, lines)` y los parámetros de `INSERT`/`UPDATE`) y `services/api/src/orders/infrastructure/persistence/typeorm-orders.repository.ts`. Modifica `orders.module.ts` (provider `{ provide: ORDERS_REPOSITORY, useClass: TypeOrmOrdersRepository }`) y amplía `typeorm-orders.e2e-spec.ts`.
  - Hace (D6 «Acciones directas»):
    - `create` corre en un `dataSource.transaction`:
      - inserta el pedido con `RETURNING number` y llama a `order.assignNumber(Number(number))`, porque `bigint` llega como texto;
      - inserta las líneas;
      - publica cada evento de `order.pullEvents()` con `EventOutbox.publish(manager, { type, aggregateId, payload, occurredAt })`, con el mismo `manager`.
    - En esta tarea `create` lanza `new Error('guardas: tarea 11.3')` si la guarda trae algo que no sea nulo.
    - `findByIdempotencyKey`, `modify`, `findById`, `findOpenByCustomer` y `findInTransitSince` lanzan `new Error('no implementado: tarea 11.4')` hasta la tarea 11.4. La clase implementa el puerto entero, así que compila.
  - Pruebas: `typeorm-orders.e2e-spec.ts` corre `ordersCreateContract('TypeORM + Postgres', …)`, con un mundo que usa `insertCustomer`, `insertOrderVariant` y `SELECT type, payload FROM domain_events WHERE aggregate_id = $1 ORDER BY seq`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts`; 2) el hook.
  - Depende de: 11.1, 9.2.

- [ ] 11.3 [infrastructure] `create` con candados, tope y consumo del código.
  - Archivos: modifica `typeorm-orders.repository.ts` (`create`) y amplía `typeorm-orders.e2e-spec.ts`.
  - Hace (D8 «Orden de los pasos en `OrdersRepository.create`»), todo en la misma transacción y con funciones de 25 líneas como máximo:
    1. Si llega clave: `SELECT pg_advisory_xact_lock($1, hashtext($2))` con `NS_ORDER_IDEMPOTENCY` (de `advisory-locks.ts`) y la clave. Después busca `SELECT … FROM orders WHERE idempotency_key = $1`. Si existe, compara `request_hash`: si es igual, devuelve `{ order, replayed: true }`; si no, lanza `OrderIdempotencyConflictError`.
    2. Si `pairLimit` no es nulo: `pg_advisory_xact_lock(NS_ORDER_CUSTOMER, hashtext(customerId))`. Después `SELECT COALESCE(SUM(l.units), 0)::int AS units FROM order_lines l JOIN orders o ON o.id = l.order_id WHERE o.customer_id = $1 AND o.status IN ('RESERVING','RESERVED','CONFIRMING')`. Si esas unidades más las del pedido nuevo pasan `pairLimit`, lanza `PairLimitExceededError`.
    3. Si hay código: `UPDATE carts SET consumed_at = $2, order_id = $3 WHERE code = $1 AND consumed_at IS NULL AND expires_at > $2 RETURNING code`. Si no actualiza, lee `consumed_at` y `expires_at` y lanza `CartCodeConsumedError`, `CartCodeExpiredError` o `CartCodeNotFoundError`.
    4. Inserta, como en la tarea 11.2.
    - Si el `INSERT` falla por `UQ_orders_idempotency` (código `23505`), lo trata como el paso 1: vuelve a leer y devuelve el pedido, o lanza el conflicto.
  - Pruebas: `typeorm-orders.e2e-spec.ts` corre `ordersGuardContract('TypeORM + Postgres', …)`, con todos sus casos contra Postgres:
    - OL «Third simultaneous pair from the same phone», a nivel de repositorio;
    - CC «Two orders with the same code at once», a nivel de repositorio;
    - «la misma clave a la vez con el mismo código».
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts`; 2) el hook.
  - Depende de: 11.2, 1.4.

- [ ] 11.4 [infrastructure] `modify`, `findByIdempotencyKey` y las lecturas de pedidos.
  - Archivos: modifica `typeorm-orders.repository.ts` y amplía `typeorm-orders.e2e-spec.ts`.
  - Hace:
    - `modify(id, fn, now)` corre en una transacción:
      - lee `SELECT * FROM orders WHERE id = $1 FOR UPDATE` y sus líneas; si no existe, `OrderNotFoundError`;
      - aplica `fn(order)` y escribe `UPDATE orders SET … , status_since = …, updated_at = $now` (la entidad ya movió `statusSince` si cambió el estado);
      - actualiza `reservation_id` y `reservation_status` de cada línea con `UPDATE order_lines … WHERE order_id = $1 AND line_no = $2`;
      - publica `pullEvents()` con el mismo `manager`;
      - devuelve el pedido.
    - `findById`: pedido y líneas, dos consultas.
    - `findOpenByCustomer`: `status IN ('RESERVING','RESERVED','CONFIRMING')`.
    - `findByIdempotencyKey(key)`: `SELECT … FROM orders WHERE idempotency_key = $1` y sus líneas.
    - `findInTransitSince(reservingBefore, confirmingBefore, limit)`: `SELECT id FROM orders WHERE (status = 'RESERVING' AND status_since <= $1) OR (status = 'CONFIRMING' AND status_since <= $2) ORDER BY status_since LIMIT $3`. Usa el índice `IDX_orders_transit`.
  - Pruebas: `typeorm-orders.e2e-spec.ts` corre `ordersModifyContract('TypeORM + Postgres', …)`, con «carrera entre un hecho y Confirmar pago» y OL «Open orders only» contra Postgres.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts`; 2) el hook.
  - Depende de: 11.3, 9.3.

- [ ] 11.5 [infrastructure] `SqlCatalogPricing`.
  - Archivos: crea `services/api/src/orders/infrastructure/persistence/sql-catalog-pricing.ts`. Modifica `orders.module.ts` (provider `{ provide: CATALOG_PRICING, useClass: SqlCatalogPricing }`) y amplía `typeorm-orders.e2e-spec.ts`.
  - Hace (D9 «Precio y disponibilidad»): una sola consulta de solo lectura, sin N+1:
    - `SELECT v.id, v.sku, p.name AS product_name, v.size, v.color, v.price_cents, COALESCE(s.on_hand - s.reserved, 0) AS available, (v.active AND ${PUBLISHED}) AS published FROM product_variants v JOIN products p ON p.id = v.product_id JOIN categories c ON c.id = p.category_id LEFT JOIN stock_levels s ON s.variant_id = v.id WHERE v.id = ANY($1::uuid[])`;
    - `PUBLISHED` viene de `src/catalog/infrastructure/persistence/published.sql.ts` (tarea 1.5). Un adaptador de infraestructura puede importarlo (D1).
    - Los ids que no son uuid se descartan antes de consultar.
  - Pruebas: `typeorm-orders.e2e-spec.ts` corre `catalogPricingContract('SQL + Postgres', …)`, con variantes y stock sembrados por SQL. Caso propio «una consulta por llamada»: con `vi.spyOn(dataSource, 'query')`, `price` de 1 y de 5 variantes hace exactamente 1 llamada cada vez (N17; patrón de ARCHITECTURE.md §16).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts`; 2) el hook.
  - Depende de: 11.1, 9.5, 1.5.

- [ ] 11.6 [infrastructure] `InventoryOrderReservationsAdapter`.
  - Archivos: crea `services/api/src/orders/infrastructure/inventory/inventory-order-reservations.adapter.ts`. Modifica `orders.module.ts` (`imports: [InventoryModule]` y provider `{ provide: ORDER_RESERVATIONS, useClass: InventoryOrderReservationsAdapter }`) y amplía `typeorm-orders.e2e-spec.ts`.
  - Hace (D3 «Puerto en `orders`»; D1 «Dependencias entre módulos»):
    - Inyecta `FreezeHolderReservationsUseCase` y `GetReservationStatusUseCase`, que exporta `InventoryModule` (tarea 6.7). No usa el repositorio de `inventory`, que no se exporta.
    - `freezeAll(orderId, ids, now)` llama a `FreezeHolderReservationsUseCase.execute({ holderRef: orderId, reservationIds: ids, now })`; el plazo lo pone inventario.
    - `statusOf` llama a `GetReservationStatusUseCase.execute(ids)` y convierte las vistas, con `rejectReason`.
  - Pruebas: `typeorm-orders.e2e-spec.ts` corre `orderReservationsContract('inventario + Postgres', …)`, con las reservas sembradas por `insertReservation` (`test/inventory/inventory-sql.ts`).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts`; 2) el hook.
  - Depende de: 11.1, 9.4, 6.7.

- [ ] 11.7 [infrastructure] `CustomersDirectoryAdapter`.
  - Archivos: crea `services/api/src/orders/infrastructure/customers/customers-directory.adapter.ts`. Modifica `orders.module.ts` (`imports: [CustomersModule]` y provider `{ provide: CUSTOMER_DIRECTORY, useClass: CustomersDirectoryAdapter }`) y amplía `typeorm-orders.e2e-spec.ts`.
  - Hace (D10; D1):
    - `register` llama a `RegisterCustomerUseCase` y traduce `InvalidPhoneNumberError` a `FieldValidationError([{ field: 'customer.phone', message }])` e `InvalidCustomerNameError` a `field: 'customer.name'`.
    - `find(id)` llama a `FindCustomerUseCase`, que `CustomersModule` exporta («Puertos nuevos y firmas», `CustomerDirectoryPort`).
  - Pruebas: `typeorm-orders.e2e-spec.ts` corre `customerDirectoryContract('clientas + Postgres', …)`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts`; 2) el hook.
  - Depende de: 11.1, 9.4, 7.3.

- [ ] 11.8 [infrastructure] `PollingSettleWaiter`, `ORDER_SETTINGS` y el reloj del módulo.
  - Archivos: crea `services/api/src/orders/infrastructure/settle/polling-settle-waiter.ts` y `services/api/src/orders/infrastructure/settle/polling-settle-waiter.spec.ts`. Modifica `orders.module.ts` y amplía `typeorm-orders.e2e-spec.ts`.
  - Hace (D7; D12):
    - `PollingSettleWaiter`, con `constructor(@Inject(ORDERS_REPOSITORY) orders, @Inject(CLOCK) clock, @Inject(ORDER_SETTINGS) settings, @Optional() @Inject(SETTLE_SLEEP) sleep?: (ms: number) => Promise<void>)`. `SETTLE_SLEEP` es un `Symbol` del mismo archivo; por defecto, una espera con `setTimeout`.
    - `waitUntil`: lee el pedido; si `settled(status)` o si `clock.now()` ya pasó `inicio + timeoutMs`, lo devuelve; si no, espera `settings.settlePollMs` y repite.
    - `OrdersModule` suma:
      - `imports: [ClockModule]`;
      - `{ provide: ORDER_SETTINGS, inject: [ConfigService], useFactory }`, que arma `{ maxPairsPerCustomer: ORDER_MAX_PAIRS_PER_CUSTOMER, settleWaitMs: ORDER_SETTLE_WAIT_MS, settlePollMs: 100, reservingTimeoutSeconds: ORDER_RESERVING_TIMEOUT_SECONDS, confirmingTimeoutSeconds: ORDER_CONFIRMING_TIMEOUT_SECONDS, cartMaxLines: CART_MAX_LINES, cartMaxUnits: CART_MAX_UNITS, cartTtlSeconds: CART_TTL_SECONDS }`;
      - `{ provide: SETTLE_WAITER, useClass: PollingSettleWaiter }`.
  - Pruebas:
    - `polling-settle-waiter.spec.ts` corre `settleWaiterContract` contra `PollingSettleWaiter`, con `InMemoryOrdersRepository`, `FakeClock` y un `sleep` que avanza el reloj. Casos propios: «sondea cada settlePollMs hasta que el pedido cambia» (el `sleep` cambia el estado en la tercera llamada y hay tres lecturas); «se rinde al pasar timeoutMs».
    - `typeorm-orders.e2e-spec.ts` corre `settleWaiterContract('Polling + Postgres', …)` con `TypeOrmOrdersRepository`.
  - Verifica: 1) `pnpm --dir services/api test src/orders/infrastructure/settle/polling-settle-waiter.spec.ts`; 2) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts`; 3) el hook.
  - Depende de: 11.4, 9.5, 1.3.

- [ ] 11.9 [infrastructure] Cableado de `OrdersModule` con sus casos de uso.
  - Archivos: modifica `services/api/src/orders/orders.module.ts` (agrega los diez casos de uso a `providers`). Crea `services/api/test/orders/orders-wiring.e2e-spec.ts`.
  - Hace (D1; Ubicación, `orders`): registra `PlaceOrderUseCase`, `ConfirmPaymentUseCase`, `CancelOrderUseCase`, `ApplyReservationFactUseCase`, `ReconcileTransitOrdersUseCase`, `GetOrderUseCase`, `GetOrderContactUseCase`, `ListOpenOrdersByCustomerUseCase`, `IssueCartUseCase` y `ReadCartUseCase`. `orders` importa `InventoryModule` y `CustomersModule`, y ninguno de los dos importa `orders`.
  - Pruebas: `orders-wiring.e2e-spec.ts`:
    - `app.get` resuelve los diez casos de uso y `ORDERS_REPOSITORY`, `CARTS_REPOSITORY`, `ORDER_RESERVATIONS`, `CUSTOMER_DIRECTORY`, `CATALOG_PRICING`, `SETTLE_WAITER`, `ORDER_SETTINGS` y `CLOCK`.
    - Con `startApp()`, `ORDER_SETTINGS` es `{ maxPairsPerCustomer: 2, settleWaitMs: 0, settlePollMs: 100, reservingTimeoutSeconds: 120, confirmingTimeoutSeconds: 120, cartMaxLines: 10, cartMaxUnits: 10, cartTtlSeconds: 86400 }`; `settleWaitMs` es 0 por `useTestDatabase`.
    - Con `startApp({ env: { ORDER_SETTLE_WAIT_MS: '5000' } })`, `settleWaitMs` es 5000.
    - Llamar a `app.get(PlaceOrderUseCase).execute(...)` con una variante sembrada da un pedido `RESERVING`.
    - OL «Shorter wait per call»: con `ORDER_SETTLE_WAIT_MS` en 5000 y la cola apagada, `execute({ …, maxWaitMs: 0 })` devuelve `RESERVING` en menos de 1000 ms.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/orders-wiring.e2e-spec.ts`; 2) el hook.
  - Depende de: 11.5, 11.6, 11.7, 11.8, 10.9, 10.7.

- [ ] 11.10 [infrastructure] `TransitOrdersReconciler`.
  - Archivos: crea `services/api/src/orders/infrastructure/queue/transit-orders-reconciler.ts` y `services/api/src/orders/infrastructure/queue/transit-orders-reconciler.spec.ts`. Modifica `orders.module.ts` (provider) y amplía `orders-wiring.e2e-spec.ts`.
  - Hace (D6 «Conciliación de pedidos en tránsito»), con el patrón de `ReservationSweeper` (tarea 6.3):
    - Mismo interruptor y mismo periodo que el barrido: `RESERVATION_SWEEPER` y `RESERVATION_SWEEP_MS`.
    - `reconcileUntilIdle()` llama a `ReconcileTransitOrdersUseCase.execute()` mientras `reconciled === 100`.
    - `onApplicationBootstrap` es síncrono.
  - Pruebas:
    - `transit-orders-reconciler.spec.ts`: con un caso de uso falso que devuelve 100 y después 3, hay 2 llamadas; con `off` no arranca.
    - `orders-wiring.e2e-spec.ts`: `app.get(TransitOrdersReconciler)` resuelve. Con `startApp({ env: { RESERVATION_SWEEPER: 'on', RESERVATION_SWEEP_MS: '100', ORDER_RESERVING_TIMEOUT_SECONDS: '5' } })` y un pedido `RESERVING` con `status_since` llevado 10 s atrás por SQL (sin reservas con fila), queda `EXPIRED` con `RESERVING_TIMEOUT` en menos de 3 s (sondeo; plazo de la prueba, 10 s).
  - Verifica: 1) `pnpm --dir services/api test src/orders/infrastructure/queue/transit-orders-reconciler.spec.ts`; 2) `pnpm --dir services/api test:e2e test/orders/orders-wiring.e2e-spec.ts`; 3) el hook.
  - Depende de: 11.9.

## 12. Suscriptores

- [ ] 12.1 [infrastructure] `OrderEventReader` y `OrderEventsSubscriber` (inventario).
  - Archivos: crea `services/api/src/inventory/infrastructure/events/order-event.reader.ts`, `services/api/src/inventory/infrastructure/events/order-events.subscriber.ts`, `services/api/src/inventory/infrastructure/events/order-events.subscriber.spec.ts` y `services/api/test/inventory/order-events-subscriber.e2e-spec.ts`. Modifica `inventory.module.ts` (provider `OrderEventsSubscriber`), `services/api/src/shared/application/events/event-subscriber.registry.ts` (el comentario que dice que no hay suscriptores en producción) y `services/api/test/inventory/inventory-api.e2e-spec.ts`.
  - Hace (D6 «Suscriptores»; D2 «Encolado»):
    - El suscriptor se llama `inventory.order-events` y se registra con `registry.register(this)` en su constructor.
    - `OrderEventReader` valida con Zod el payload de `order.placed`, `order.payment_confirmed`, `order.cancelled`, `order.rejected` y `order.expired`. Para cualquier otro tipo devuelve `null`; un payload inválido lanza, y la entrega se reintenta.
    - `handle(event)` arma la lista de comandos y llama **una vez** a `EnqueueReservationCommandUseCase.execute({ commands })`:
      - `order.placed`: un `RELEASE` por cada `release` y después un `RESERVE` por cada línea (`holderRef = orderId`, con su `lineNo`);
      - `order.payment_confirmed`: un `SELL` por cada línea (`orderNumber = number`, `confirmedBy`);
      - `order.cancelled`, `order.rejected` y `order.expired`: un `RELEASE` por cada `release`;
      - cualquier otro tipo, incluido `stock.applied`, se ignora sin error.
  - Pruebas:
    - `order-events.subscriber.spec.ts`: el lector recibe los payloads reales de `OrderPlaced.toPayload()`, `OrderPaymentConfirmed`, `OrderCancelled`, `OrderRejected` y `OrderExpired` del dominio de `orders` (`infrastructure` y las pruebas pueden importarlo); orden `RELEASE` antes que `RESERVE` (parte de suscriptor de SR «Release before reserve in a late payment»); `SELL` con `confirmedBy` y el número; SR «Unknown event type» (`stock.applied` no llama al caso de uso).
    - `order-events-subscriber.e2e-spec.ts`:
      - SCQ «Reservation command enqueued by the system»: tras `resetCatalog`, publica con `EventOutbox` un `order.placed` armado con `OrderPlaced` para una variante sembrada; después de `dispatchOnce()` hay un `RESERVE` `PENDING` de esa variante, sin ninguna ruta de inventario.
      - SR «Repeated delivery of an order event»: llamar dos veces a `app.get(OrderEventsSubscriber).handle(evento)` deja un solo `RESERVE` por línea y un solo `RELEASE` por reserva.
      - SR «Unknown event type»: una entrega de `stock.applied` queda `executed` y no crea comandos.
    - `inventory-api.e2e-spec.ts`: las aserciones que cuentan entregas (describe «Inventario: eventos al aplicar», `[1, 2]`, y «estado de las entregas de eventos», `pending: 2`) pasan a contar 2 más `app.get(EventSubscriberRegistry).names().length`, porque cada evento crea ahora una entrega por suscriptor de producción. Así siguen valiendo cuando la tarea 12.2 suma el suyo.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/infrastructure/events/order-events.subscriber.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/order-events-subscriber.e2e-spec.ts`; 3) `pnpm --dir services/api test:e2e test/inventory/inventory-api.e2e-spec.ts`; 4) el hook.
  - Depende de: 6.1, 8.2, 3.1, 0.1.

- [ ] 12.2 [infrastructure] `ReservationEventReader` y `ReservationEventsSubscriber` (pedidos).
  - Archivos: crea `services/api/src/orders/infrastructure/events/reservation-event.reader.ts`, `services/api/src/orders/infrastructure/events/reservation-events.subscriber.ts`, `services/api/src/orders/infrastructure/events/reservation-events.subscriber.spec.ts` y `services/api/test/orders/reservation-events-subscriber.e2e-spec.ts`. Modifica `orders.module.ts` (provider).
  - Hace (D6 «Suscriptores»):
    - El suscriptor se llama `orders.reservation-events` y se registra en su constructor.
    - `ReservationEventReader` valida con Zod los seis `reservation.*` y devuelve `null` para cualquier otro tipo.
    - Un hecho con `holderRef` nulo se ignora.
    - Cada hecho se convierte en `ApplyReservationFactUseCase.execute({ type, reservationId, holderRef, lineNo, reason })`: el tipo sin el prefijo `reservation.` y el motivo, `reason`.
  - Pruebas:
    - `reservation-events.subscriber.spec.ts`: el lector recibe los payloads reales de los seis `ReservationActivated.of(...)` … `ReservationSaleRejected.of(...)` del dominio de `inventory`; SE «Unknown event type is ignored» (`stock.applied` no llama al caso de uso).
    - `reservation-events-subscriber.e2e-spec.ts`: un pedido `RESERVING` creado con `PlaceOrderUseCase` y un `reservation.activated` de su línea publicado con `EventOutbox` dejan, tras `drainAll`, el pedido `RESERVED`; una entrega de `stock.applied` queda `executed` y ningún pedido cambia.
  - Verifica: 1) `pnpm --dir services/api test src/orders/infrastructure/events/reservation-events.subscriber.spec.ts`; 2) `pnpm --dir services/api test:e2e test/orders/reservation-events-subscriber.e2e-spec.ts`; 3) `pnpm --dir services/api test:e2e test/inventory/inventory-api.e2e-spec.ts`; 4) el hook.
  - Depende de: 11.9, 4.4, 3.1.

- [ ] 12.3 [infrastructure] e2e del pedido a través de la cola y los eventos: apartar, cancelar, vender y cierre previo.
  - Archivos: crea `services/api/test/orders/order-flow.e2e-spec.ts`.
  - Hace: usa `startApp()` (trabajadores apagados), `resetCatalog`, `stockedVariant`, los casos de uso por `app.get` y `drainAll`.
  - Pruebas:
    - OL «Pairs reserved» y OL «Multi-variant cart with stock» (3 variantes con stock: tras `drainAll`, `RESERVED` con 3 reservas `ACTIVE`).
    - OL «Cancel a reserved order» (el par vuelve al disponible) y SR «Cancelled order releases its pair».
    - OL «Sale applied»: confirmar y `drainAll` dejan `PAID` sin motivo de atención, con `order.paid`, un movimiento `SALE` y `on_hand` uno menos.
    - SR «Release that arrives before its reservation», el cierre previo provocado:
      - se crea el pedido y se hace fallar una vez su entrega a `inventory.order-events` con `UPDATE event_deliveries SET available_at = now() + interval '1 hour' WHERE subscriber = 'inventory.order-events'`;
      - se cancela y `drainAll`: el `RELEASE` queda `APPLIED` y la reserva, `RELEASED` con 0 unidades;
      - se devuelve la entrega con `available_at = now()` y `drainAll`: el `RESERVE` queda `REJECTED` con `NOT_APPLICABLE` y `reserved` vale 0.
    - OL «Shape of order.placed and order.payment_confirmed»: un pedido de 2 líneas; `order.placed` en `domain_events` lleva en `lines` cada reserva con `reservationId`, `lineNo`, `variantId` y `units` y `release` vacío; tras confirmar, `order.payment_confirmed` lleva las 2 reservas y `confirmedBy` con el id de quien confirmó.
    - SR «Reasons and operators of a full cycle»: el `RESERVE` tiene `reason = 'Reserva'` y `operator = 'system:orders'`; el `SELL`, `Venta pedido <número>` y el id de quien confirmó; y el `EXPIRE` de otro pedido vencido con `expireNow`, `Vencimiento de reserva` y `system:sweeper`.
    - OL «No phone in any order event» y CR «Order event»: después de crear, apartar, confirmar y pagar un pedido, ningún `payload::text` de `domain_events` contiene el teléfono ni el nombre de la clienta ni el `recipientName` con que se creó el pedido.
    - OL «Reservation activated after cancelling»: con el `RESERVE` pendiente en la cola (se entrega `order.placed` con `dispatchOnce` sin procesar la cola), se cancela; tras procesar el `RESERVE` y entregar su `reservation.activated`, la línea queda `ACTIVE`; tras `drainAll`, la línea queda `RELEASED`, el pedido sigue `CANCELLED` y la reserva queda `RELEASED`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/order-flow.e2e-spec.ts`; 2) el hook.
  - Depende de: 12.1, 12.2, 6.5.

- [ ] 12.4 [infrastructure] e2e del pedido: pago tardío, fallos y conciliación.
  - Archivos: crea `services/api/test/orders/order-recovery.e2e-spec.ts`.
  - Hace: igual que la tarea 12.3; usa `expireNow` (tarea 6.5) para vencer reservas.
  - Pruebas:
    - SR «Release before reserve in a late payment» y OL «Own reservation does not block the late payment»: el último par de una variante en un pedido `RESERVED`; su reserva se pasa por SQL a `expires_at = now() - interval '1 second'` sin barrer, así que no se puede congelar. Al confirmar y `drainAll`, el `RELEASE` viejo se procesa antes que el `RESERVE` nuevo y el pedido queda `RESERVED` con `PAYMENT_TO_CONFIRM`, no `EXPIRED`.
    - OL «Reserved order whose reservation expired without being swept»: el mismo camino; queda una reserva nueva.
    - OL «Reservation processing failed without payment»:
      - un decisor de prueba que siempre falla para una de las 3 variantes del pedido y usa `ReservationPolicy.decide` para las demás;
      - el `RESERVE` de esa variante se agota llamando a `app.get(STOCK_COMMAND_PROCESSING).processNext({ stock: StockPolicy.decide, reservation: decisorDePrueba }, futuro)` con un `futuro` que avanza 1 h por vuelta, hasta que devuelva `null`;
      - tras `drainAll`, el pedido queda `REJECTED` con `PROCESSING_FAILED` y ninguna otra reserva del pedido queda `ACTIVE`.
    - OL «Sale never requested»: un pedido `CONFIRMING` cuya entrega de `order.payment_confirmed` pasa a `needs_review` (`UPDATE event_deliveries SET status = 'needs_review' WHERE subscriber = 'inventory.order-events' AND status = 'pending'`). `expireNow` sobre su reserva `FROZEN` lo deja `EXPIRED` con `SALE_NOT_APPLIED` y publica `order.attention_required`.
    - OL «Partial sale then late payment»:
      - un pedido de 2 líneas (variantes A y B) llega a `CONFIRMING` con `ConfirmPaymentUseCase`, sin `drainAll`;
      - `expireNow(app, [reserva de B])` encola el `EXPIRE` de B antes que su `SELL`, porque `order.payment_confirmed` aún no se entregó;
      - tras `drainAll`, la línea 1 queda `SOLD`, B queda `EXPIRED` y el pedido, `EXPIRED` con `SALE_NOT_APPLIED`;
      - un pago tardío y `drainAll` dejan un `reservationId` nuevo solo en la línea 2 y el pedido `RESERVED`;
      - confirmar de nuevo y `drainAll` lo dejan `PAID`, con un solo movimiento `SALE` en A y dos en total.
    - OL «Reservation expires», en un `describe` propio con `startApp({ env: { RESERVATION_TTL_SECONDS: '1' } })`: un pedido de 2 líneas `RESERVED`; se lleva por SQL `expires_at` de la segunda reserva a una hora lejana, se espera 1,1 s, se corre `SweepDueReservationsUseCase.execute()` y `drainAll`. El pedido queda `EXPIRED` con `expireReason` `TTL`, `order.expired` lleva `reason: 'TTL'` y la otra reserva queda `RELEASED`.
    - OL «Reservation command never answered»: la entrega de `order.placed` pasa a `needs_review`, `status_since` se lleva 121 s atrás por SQL y `app.get(ReconcileTransitOrdersUseCase).execute()` lo deja `EXPIRED` con `RESERVING_TIMEOUT`.
    - OL «Sales applied but the fact was lost»: un pedido `CONFIRMING` cuyo `SELL` se procesa (`ProcessNextStockCommandUseCase` hasta `null`) y cuya entrega de `reservation.sold` pasa a `needs_review`; con `status_since` llevado 121 s atrás, `ReconcileTransitOrdersUseCase.execute()` lo deja `PAID` y publica `order.paid`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/order-recovery.e2e-spec.ts`; 2) el hook.
  - Depende de: 12.3.

## 13. Rutas

- [ ] 13.1 [shared] Un solo `ThrottlerModule` con los throttlers `login` y `cart-issue`.
  - Archivos:
    - Crea `services/api/src/shared/infrastructure/http/throttling.module.ts`, `services/api/src/orders/infrastructure/http/cart-issue-throttler.guard.ts`, `services/api/src/shared/infrastructure/http/throttling.spec.ts` y `services/api/test/shared/throttling.e2e-spec.ts`.
    - Modifica `services/api/src/identity/identity.module.ts`: quita `ThrottlerModule.forRoot(LOGIN_THROTTLER)` (línea 43) y su import.
    - Modifica `services/api/src/identity/infrastructure/http/login-throttler.guard.ts`: `LOGIN_ATTEMPTS_LIMIT` y `LOGIN_ATTEMPTS_WINDOW_MS` pasan a `throttling.module.ts` y el guard los importa de ahí; `LOGIN_THROTTLER` se borra.
    - Modifica `services/api/src/app.module.ts` (agrega `ThrottlingModule` a `imports`).
  - Hace (D9 «Límite por IP»):
    - `ThrottlingModule` importa `ThrottlerModule.forRootAsync({ inject: [ConfigService], useFactory: (config) => [{ name: 'login', ttl: LOGIN_ATTEMPTS_WINDOW_MS, limit: LOGIN_ATTEMPTS_LIMIT }, { name: 'cart-issue', ttl: CART_ISSUE_WINDOW_SECONDS * 1000, limit: CART_ISSUE_LIMIT }] })`. `ThrottlerModule` es global, así que lo ven los guards de `identity` y de `orders`.
    - Cada guard evalúa solo su throttler: `LoginThrottlerGuard` y `CartIssueThrottlerGuard` sobrescriben `protected handleRequest(requestProps: ThrottlerRequest)` y devuelven `true` sin llamar a `super` si `requestProps.throttler.name` no es `'login'` o `'cart-issue'`, respectivamente.
    - `CartIssueThrottlerGuard.getTracker` devuelve `` `cart:${request.ip}` ``.
    - El almacenamiento sigue en memoria, por instancia.
  - Pruebas:
    - `throttling.spec.ts`: cada guard devuelve `true` sin llamar a `super.handleRequest` para el throttler del otro nombre (con `vi.spyOn(ThrottlerGuard.prototype, 'handleRequest')`).
    - `throttling.e2e-spec.ts`, con `startApp({ env: { CART_ISSUE_LIMIT: '1' } })`: 5 inicios de sesión fallidos del mismo correo responden 401 y el sexto 429. Con el límite de carritos en 1, la prueba falla si el throttler `cart-issue` también se aplica al inicio de sesión.
    - `test/identity/auth-login.e2e-spec.ts` sigue pasando sin cambios.
  - Verifica: 1) `pnpm --dir services/api test src/shared/infrastructure/http/throttling.spec.ts`; 2) `pnpm --dir services/api test:e2e test/shared/throttling.e2e-spec.ts`; 3) `pnpm --dir services/api test:e2e test/identity/auth-login.e2e-spec.ts`; 4) el hook.
  - Depende de: 1.1, 0.2.

- [ ] 13.2 [infrastructure] `POST /public/carts`.
  - Archivos: crea `services/api/src/orders/infrastructure/http/carts.dto.ts`, `services/api/src/orders/infrastructure/http/public-carts.controller.ts` y `services/api/test/orders/carts-issue-api.e2e-spec.ts`. Modifica `orders.module.ts` (registra el controlador en `controllers`).
  - Hace (D9; D11):
    - Ruta `@Public()`, con `@UseGuards(CartIssueThrottlerGuard)`, 201 y cuerpo `{ code, expiresAt }`.
    - El esquema Zod del cuerpo solo valida tipos: `{ lines: z.array(z.object({ variantId: z.string(), units: z.number().int() })), ref: z.string().optional() }`, sin mínimos, máximos ni formato. Así, un carrito vacío, grande o con `ref` inválido llega al caso de uso y responde 422 por campo (`FieldValidationError`), no 400.
    - Zod descarta las claves desconocidas, así que un `price` enviado no llega.
  - Pruebas: `carts-issue-api.e2e-spec.ts`:
    - CC «Cart issued» (201 y 8 caracteres; `carts.ref` es `live-nov`).
    - CC «Altered price ignored» en la parte de emisión (`carts.lines` no tiene `price`).
    - CC «Empty cart», CC «Unpublished variant», CC «Unknown variant», CC «Cart too large» y CC «Invalid ref» (422 y `SELECT count(*) FROM carts` sin cambio).
    - CC «Purge on issue» (150 vencidos sin usar y uno consumido sembrados por SQL: tras emitir quedan 50 vencidos, el consumido y el nuevo).
    - CC «Limit reached», con `startApp({ env: { CART_ISSUE_LIMIT: '2' } })` en un `describe` propio: la misma `X-Forwarded-For` recibe 429 la tercera vez y otra IP sigue emitiendo.
    - CC «Client IP behind the shop server», en un `describe` con `CART_ISSUE_LIMIT: '1'`: dos `X-Forwarded-For` distintas emiten un carrito cada una con 201, y una segunda emisión de la primera recibe 429.
    - CC «Login limit unchanged», en ese mismo `describe`: tras agotar los carritos de una IP, 6 intentos fallidos de inicio de sesión con el mismo correo desde esa IP dan 401 cinco veces y 429 la sexta, y un inicio de sesión correcto con otro correo responde 200.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/carts-issue-api.e2e-spec.ts`; 2) el hook.
  - Depende de: 13.1, 11.9, 1.2.

- [ ] 13.3 [infrastructure] `GET /carts/:code`.
  - Archivos: crea `services/api/src/orders/infrastructure/http/carts.controller.ts` y `services/api/test/orders/carts-read-api.e2e-spec.ts`. Amplía `carts.dto.ts` (respuesta) y modifica `orders.module.ts`.
  - Hace (D9; D11): roles `ATENCION` y `GERENTE` con `@Roles`, como `inventory.controller.ts`. Responde 200 con el resultado de `ReadCartUseCase`: las líneas, o `{ status }`, o `{ status: 'CONSUMED', orderId }`.
  - Pruebas:
    - CC «Read twice before reserving» (dos `GET` y después `PlaceOrderUseCase` con el código: el pedido tiene esas líneas; la ruta `POST /orders` llega en la tarea 13.4).
    - CC «Unknown code» (200 `NOT_FOUND`).
    - CC «Consumed code tells its order».
    - CC «Ambiguous letters» (en minúsculas, con `O` en lugar de `0` y con `I` o `L` en lugar de `1`).
    - CC «Expired code» al leer (`expires_at` llevado al pasado por SQL: 200 con `EXPIRED`).
    - CC «Dispatch cannot read a code» (403).
    - CC «Altered price ignored» en la lectura (el precio es el de la variante).
    - Sin sesión responde 401.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/carts-read-api.e2e-spec.ts`; 2) el hook.
  - Depende de: 13.2.

- [ ] 13.4 [infrastructure] `POST /orders`.
  - Archivos: crea `services/api/src/orders/infrastructure/http/orders.dto.ts`, `services/api/src/orders/infrastructure/http/orders.controller.ts` y `services/api/test/orders/orders-create-api.e2e-spec.ts`. Modifica `orders.module.ts`.
  - Hace (D11; D7 «HTTP»):
    - Roles `ATENCION` y `GERENTE`. Cabecera opcional `Idempotency-Key` (`@Headers('idempotency-key')`).
    - El esquema Zod solo valida tipos: `{ customer: { phone: z.string(), name: z.string().optional() }, cartCode: z.string().optional(), lines: z.array(z.object({ variantId: z.string(), units: z.number().int() })).optional(), deliveryMode: z.string(), ref: z.string().optional(), recipientName: z.string().optional() }`. La exclusividad, el teléfono, el `ref` y la clave los valida el caso de uso con 422 por campo.
    - El comando lleva `source: 'STAFF'` y `createdBy` igual al id del usuario.
    - Responde 201 si se creó (`replayed: false`) y está estable; 200 si es una repetición de la clave y está estable; 202 si sigue en tránsito (D7 «HTTP»). Nunca devuelve `PAIR_LIMIT_EXCEEDED`, porque el origen es `STAFF`.
    - El cuerpo es el resultado más `contact: { customerPhone, customerName, recipientName }`, de `GetOrderContactUseCase`.
  - Pruebas: `orders-create-api.e2e-spec.ts`, con la espera en 0 y los trabajadores apagados:
    - OL «Order from lines» (202, `RESERVING`, origen `STAFF`, intento 1, número mayor que el anterior y precio de la variante).
    - OL «Invalid phone» (422 con `issues[0].field` igual a `customer.phone`; sin pedido ni clienta).
    - OL «Unavailable variant in the lines» (422 en `lines[1].variantId`), OL «Invalid ref on create» (422) y OL «Direct ref without a cart» (`live-dic`).
    - OL «Invalid key format» (`Idempotency-Key: corta` responde 422 y no crea nada).
    - OL «Variant unpublished after the cart was issued» (el producto se desactiva por SQL después de emitir: 422 y `GET /carts/:code` sigue dando el carrito vigente).
    - OL «Sequential retry after the cart code was consumed» (clave `pedido-0003`: la repetición devuelve el mismo id, sin `CART_CODE_CONSUMED`).
    - OL «Both cart code and lines» (422).
    - OL «No session» (401, nada creado).
    - OL «Retry with the same key» (202 con clave `pedido-0001`; tras `drainAll` el pedido está `RESERVED` y la repetición responde 200 con el mismo pedido `RESERVED`; un solo pedido con una sola reserva por línea).
    - OL «Same key, different content» (409 `ORDER_IDEMPOTENCY_CONFLICT`).
    - OL «Same key at the same time with the same cart code» (`Promise.all`: el mismo id y ningún 409).
    - CC «Consumed code rejected», CC «Two orders with the same code at once» (un 202 y un 409 `CART_CODE_CONSUMED`), CC «Expired code» (`expires_at` llevado al pasado por SQL: 409 `CART_CODE_EXPIRED`) y CC «Unknown code on create» (409 `CART_CODE_NOT_FOUND`).
    - CC «Code spent by a rejected order» (un carrito de una variante sin stock: tras `drainAll` el pedido queda `REJECTED`; `GET /carts/:code` responde `CONSUMED` con su id y reusar el código da 409 `CART_CODE_CONSUMED`).
    - OL «Both refs».
    - OL «Customer kept when the order is refused» (código inexistente: 409 y la clienta existe en `customers`).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/orders-create-api.e2e-spec.ts`; 2) el hook.
  - Depende de: 13.3.

- [ ] 13.5 [infrastructure] `GET /orders/:id` y los roles.
  - Archivos: amplía `orders.controller.ts` y crea `services/api/test/orders/orders-read-api.e2e-spec.ts`.
  - Hace (D11 y P5; D7 «Resultados sin datos personales»): roles `ATENCION`, `GERENTE` y `DESPACHO`. `paidOnly` vale `true` si el usuario no tiene `ATENCION` ni `GERENTE`. Responde 200 con el pedido y su `contact` (`GetOrderContactUseCase`), también para Despacho en un pedido `PAID`, porque coordina la entrega; si no, 404 `ORDER_NOT_FOUND`.
  - Pruebas:
    - OL «Dispatch reads a paid order» (el pedido se paga con `ConfirmPaymentUseCase` y `drainAll`; la respuesta trae líneas, estado, número y el `contact` con el teléfono y el nombre de la clienta y el nombre de quien recibe).
    - OL «Dispatch reads an unpaid order» (404 `ORDER_NOT_FOUND`, igual que con un id inexistente y con uno mal formado).
    - OL «Staff route shows the contact» (teléfono y nombre de la clienta y nombre de quien recibe).
    - OL «Frozen reservation on an active line»: un pedido `CONFIRMING` (confirmado sin `drainAll`) muestra la línea con `status: 'ACTIVE'` y `reservationStatus: 'FROZEN'` con su `frozenUntil`.
    - Sin sesión responde 401.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/orders-read-api.e2e-spec.ts`; 2) el hook.
  - Depende de: 13.4.

- [ ] 13.6 [infrastructure] `POST /orders/:id/confirm-payment` y `POST /orders/:id/cancel`.
  - Archivos: amplía `orders.controller.ts` y crea `services/api/test/orders/orders-payment-api.e2e-spec.ts`.
  - Hace (D11):
    - Roles `ATENCION` y `GERENTE`. `confirmedBy` es el id del usuario.
    - `confirm-payment` responde 200 si `settled` y 202 si no; `cancel` responde 200.
    - Errores: 404 `ORDER_NOT_FOUND` y 409 `ORDER_TRANSITION_CONFLICT`.
  - Pruebas: con `drainAll` entre pasos:
    - OL «Confirmation that runs out of wait» (la primera confirmación responde 202 con `CONFIRMING`);
    - OL «Confirm twice» (las dos llamadas; `PAID` con un solo `paymentClaimedAt`, un movimiento `SALE` y `on_hand` uno menos);
    - OL «Unknown order id» (`GET`, `confirm-payment` y `cancel` de un id inexistente responden 404 `ORDER_NOT_FOUND`);
    - OL «Confirm a cancelled order» y OL «Confirm a rejected order» (409);
    - OL «Dispatch tries to confirm» (403 y nada cambia);
    - OL «Cancel a reserved order» por HTTP;
    - OL «Cancel twice»;
    - OL «Cancel a paid order», OL «Cancel a confirming order» (sin `drainAll` tras confirmar) y OL «Cancel a rejected order» (409);
    - WS «Attention confirms a payment» (el operador del movimiento `SALE` es el id de Atención);
    - MT «Sale of a reserved pair with the type inactive» (`PATCH /inventory/movement-types/SALE` con `active: false` y después confirmar: `PAID` con un movimiento de tipo `SALE`).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/orders-payment-api.e2e-spec.ts`; 2) el hook.
  - Depende de: 13.5.

- [ ] 13.7 [infrastructure] Respuesta en la misma petición con los trabajadores encendidos.
  - Archivos: crea `services/api/test/orders/orders-settle.e2e-spec.ts`.
  - Hace (D7):
    - Arranca con `startApp({ env: { STOCK_QUEUE_WORKER: 'on', EVENT_DISPATCHER: 'on', ORDER_SETTLE_WAIT_MS: '5000' } })`, con `beforeAll` de 30 s y un plazo de 30 000 ms en cada `it`.
    - Después de `seedTokens`, la app ya registró a sus dos suscriptores (tarea 0.1).
  - Pruebas:
    - OL «Pair reserved within the wait» (201 con `RESERVED` y el `expiresAt` de la reserva en la línea).
    - OL «Staff order is not capped» (3 pares de una clienta: 201 con `RESERVED`, origen `STAFF` y 3 reservas `ACTIVE`).
    - OL «Wait runs out», en un `describe` con los trabajadores encendidos y `ORDER_SETTLE_WAIT_MS: '0'`: `POST /orders` responde 202 con `RESERVING` y un `GET /orders/:id` inmediato devuelve ese pedido.
    - OL «Rejected order in the body» (201 con `REJECTED` e `INSUFFICIENT_STOCK`).
    - OL «Late payment answered in the body» (`expireNow` de su reserva y confirmar responde 200 con `RESERVED` y `PAYMENT_TO_CONFIRM`).
    - OL «Confirm a confirming order», en un `describe` propio con `startApp({ env: { ORDER_SETTLE_WAIT_MS: '5000' } })` y los trabajadores apagados: `ConfirmPaymentUseCase` con `maxWaitMs: 0` deja el pedido `CONFIRMING`; una segunda confirmación por HTTP, con `drainAll` lanzado 200 ms después, responde 200 con `PAID`, y hay un solo `SELL`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/orders-settle.e2e-spec.ts`; 2) el hook.
  - Depende de: 13.6, 6.5.

## 14. Puerta de salida del Bloque 1

Una tarea por punto de la puerta de `openspec/ROADMAP.md` («Bloque 1 — Puerta de salida»), más la latencia de D7. Todas son e2e contra Postgres, en `services/api/test/gate/`, y corren en serie. Cada una empieza con `resetCatalog` y `seedTokens` o `resetDatabase`, y su afirmación medible puede fallar.

- [ ] 14.1 [infrastructure] Puerta: 50 reservas simultáneas del último par.
  - Archivos: crea `services/api/test/gate/last-pair.e2e-spec.ts`.
  - Hace: `startApp()` con los trabajadores apagados. El `it` tiene un plazo de 60 000 ms.
    - Siembra `stockedVariant(app, 1)`.
    - Crea 50 pedidos `STAFF` de 1 par a la vez (`Promise.all` de `PlaceOrderUseCase`), con 50 teléfonos distintos.
    - Entrega los `order.placed` con `dispatchOnce()` hasta que devuelva `false`.
    - Procesa la cola con 5 bucles concurrentes de `ProcessNextStockCommandUseCase.execute()` hasta `null`. Después de cada paso lee `SELECT on_hand - reserved AS available FROM stock_levels WHERE variant_id = $1` y guarda el mínimo.
    - Termina con `drainAll`.
  - Pruebas: SR «Last pair under contention» y el punto de la puerta: exactamente 1 pedido `RESERVED` y 49 `REJECTED` con `rejectReason` `INSUFFICIENT_STOCK`; `reserved` vale 1; el mínimo de `available` observado es 0 o más, y el `availableAfter` de cada evento `reservation.*` en `domain_events` también.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/gate/last-pair.e2e-spec.ts`; 2) el hook.
  - Depende de: 13.7.

- [ ] 14.2 [infrastructure] Puerta: una reserva vencida devuelve el par en 60 s o menos, con el barrido en su periodo máximo.
  - Archivos: crea `services/api/test/gate/expiry-60s.e2e-spec.ts`.
  - Hace: arranca con `startApp({ env: { STOCK_QUEUE_WORKER: 'on', EVENT_DISPATCHER: 'on', RESERVATION_SWEEPER: 'on', RESERVATION_SWEEP_MS: '30000', RESERVATION_TTL_SECONDS: '1', ORDER_SETTLE_WAIT_MS: '5000' } })`, con `beforeAll` de 30 000 ms y un plazo de 90 000 ms en el `it` (D4: plazo propio mayor que 60 s).
    - Siembra `stockedVariant(app, 1)` y crea un pedido de 1 par con `POST /orders`, que responde 201 `RESERVED` con el `expiresAt` de su línea.
    - Sondea cada 250 ms `on_hand - reserved` hasta que vuelva a 1.
  - Pruebas: SR «Expired reservation returns the pair» y el punto de la puerta: el momento en que el disponible volvió a 1, menos `expiresAt`, es de 60 000 ms o menos.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/gate/expiry-60s.e2e-spec.ts`; 2) el hook.
  - Depende de: 14.1.

- [ ] 14.3 [infrastructure] Puerta: tercer par simultáneo del mismo teléfono y carrito entero o nada.
  - Archivos: crea `services/api/test/gate/pair-limit-whole-cart.e2e-spec.ts`.
  - Hace: `startApp()` con `drainAll`. Llama al caso de uso con origen `AGENT` contra Postgres (D8: `POST /orders` crea pedidos `STAFF`).
  - Pruebas:
    - OL «Third simultaneous pair from the same phone»: tres `PlaceOrderUseCase` `AGENT` de 1 par a la vez, con el mismo teléfono. Exactamente 2 se crean y 1 recibe `PairLimitExceededError`. Tras `drainAll` hay 2 pedidos y 2 `RESERVE` en `stock_commands`, y ninguna reserva del tercero.
    - OL «Cart over the limit by itself» (`AGENT` con 3 pares).
    - OL «Staff orders count for the cap»: con un pedido `STAFF` `RESERVED` de 2 pares, el caso de uso con origen `AGENT` y 1 par recibe `PairLimitExceededError`.
    - CC «Order refused by the pair limit» (el código sigue vigente: `ReadCartUseCase` da `ACTIVE`).
    - OL «Customer kept when the order is refused».
    - OL «Multi-variant cart with one sold out»: 3 variantes, una con 0. Tras `drainAll`, el pedido queda `REJECTED` con `INSUFFICIENT_STOCK` y `reserved` es 0 en las tres.
    - OL «Multi-variant cart with stock»: `RESERVED` con 3 reservas `ACTIVE`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/gate/pair-limit-whole-cart.e2e-spec.ts`; 2) el hook.
  - Depende de: 14.2.

- [ ] 14.4 [infrastructure] Puerta: código consumido, dos lecturas y precio alterado.
  - Archivos: crea `services/api/test/gate/cart-code.e2e-spec.ts`.
  - Hace: todo por HTTP: `POST /public/carts`, `GET /carts/:code` y `POST /orders`, más `drainAll`.
  - Pruebas:
    - CC «Read twice before reserving»: dos `GET` devuelven las mismas líneas y el pedido creado con el código tiene esas líneas.
    - CC «Consumed code rejected»: un segundo `POST /orders` con el código, y otra clave, responde 409 `CART_CODE_CONSUMED`.
    - CC «Altered price ignored»: un carrito emitido con `price: 100` en la línea muestra en `GET` el `priceCents` real, y la línea del pedido guarda ese precio.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/gate/cart-code.e2e-spec.ts`; 2) el hook.
  - Depende de: 14.3.

- [ ] 14.5 [infrastructure] Puerta: confirmar dos veces deja un solo pago y descuenta una sola vez.
  - Archivos: crea `services/api/test/gate/confirm-twice.e2e-spec.ts`.
  - Hace: por HTTP y con `drainAll`.
  - Pruebas: OL «Confirm twice», en dos variantes:
    - seguidas: confirmar, `drainAll`, confirmar y `drainAll`; hay un solo `paidAt` y un solo `order.paid` del pedido en `domain_events`;
    - a la vez (OL «Confirm twice at the same time»): `Promise.all` de dos `POST /orders/:id/confirm-payment`, uno de Atención y otro de Gerente, y `drainAll`; además de lo de abajo, hay un solo `paidAt` y un solo `order.paid` del pedido en `domain_events`.
    - En las dos, el pedido queda `PAID` con un solo `paymentClaimedAt`, existe exactamente un movimiento con `type_code = 'SALE'` de esa variante, `on_hand` bajó en 1 y hay un solo `SELL` en `stock_commands`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/gate/confirm-twice.e2e-spec.ts`; 2) el hook.
  - Depende de: 14.4.

- [ ] 14.6 [infrastructure] Puerta: pago tardío con el par libre y sin él.
  - Archivos: crea `services/api/test/gate/late-payment.e2e-spec.ts`.
  - Hace: por HTTP, con `expireNow` y `drainAll`.
  - Pruebas:
    - OL «Late payment with the pair free»: un pedido vencido con `expireNow`; confirmar y `drainAll` lo dejan `RESERVED` en el intento 2 con `PAYMENT_TO_CONFIRM`, y en `domain_events` hay un `order.reserved` y un `order.attention_required` con `PAYMENT_TO_CONFIRM`; confirmar otra vez y `drainAll` lo dejan `PAID`.
    - OL «Late payment is not capped»: una clienta con 2 pares en pedidos `RESERVED` y otro pedido suyo vencido con `expireNow`; confirmar el pago tardío y `drainAll` lo dejan `RESERVED` con una reserva `ACTIVE` nueva, y la clienta tiene 3 pares apartados.
    - OL «Late payment without stock»:
      - el pedido A vence con `expireNow`;
      - el pedido B toma el último par y se paga hasta `PAID`;
      - confirmar A y `drainAll` lo dejan `EXPIRED` con `LATE_PAYMENT_NO_STOCK`, y existe un `order.attention_required` de A con ese motivo en `domain_events`;
      - `on_hand - reserved` es 0 o más en todo momento: se lee después de cada paso.
    - OL «Reservation expires with a claimed payment», en un `describe` con `startApp({ env: { RESERVATION_TTL_SECONDS: '1' } })`: un pedido llevado a `RESERVED` con `PAYMENT_TO_CONFIRM` por un pago tardío; tras esperar 1,1 s, `SweepDueReservationsUseCase.execute()` y `drainAll`, queda `EXPIRED` con `EXPIRED_WITH_PAYMENT` y el `order.expired` lleva `reason: 'TTL'`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/gate/late-payment.e2e-spec.ts`; 2) el hook.
  - Depende de: 14.5.

- [ ] 14.7 [infrastructure] Puerta: el 100 % de los pedidos creados desde un carrito con `ref` lo conservan.
  - Archivos: crea `services/api/test/gate/ref-kept.e2e-spec.ts`.
  - Hace: emite 10 carritos con `POST /public/carts`, con `ref` `live-a` a `live-j`, y crea un pedido con cada código por `POST /orders`. La muestra es de 10 (N17).
  - Pruebas: OL «Ref from the cart»: `SELECT count(*) FROM orders o JOIN carts c ON c.order_id = o.id WHERE o.ref = c.ref` es 10, y cada respuesta lleva el `ref` de su carrito.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/gate/ref-kept.e2e-spec.ts`; 2) el hook.
  - Depende de: 14.6.

- [ ] 14.8 [infrastructure] Latencia: 20 pedidos seguidos con un p95 de 2000 ms o menos.
  - Archivos: crea `services/api/test/gate/latency.e2e-spec.ts`.
  - Hace: arranca con `startApp({ env: { STOCK_QUEUE_WORKER: 'on', EVENT_DISPATCHER: 'on', ORDER_SETTLE_WAIT_MS: '5000' } })`, con los periodos de sondeo por defecto (`STOCK_QUEUE_POLL_MS=200` y `EVENT_DISPATCH_POLL_MS=500`), `beforeAll` de 30 000 ms y un plazo de 120 000 ms en el `it`. Siembra `stockedVariant(app, 20)` y hace 20 `POST /orders` de 1 par, uno tras otro, con 20 teléfonos, midiendo cada duración con `performance.now()`.
  - Pruebas: OL «Latency threshold»: los 20 responden 201. Con las duraciones ordenadas, `p95 = duraciones[Math.ceil(0.95 * 20) - 1]`, y `expect(p95).toBeLessThanOrEqual(2000)`. La prueba escribe el p95 con `console.info` para el informe.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/gate/latency.e2e-spec.ts`; 2) el hook.
  - Depende de: 14.7.

- [ ] 14.9 [infrastructure] Puerta: una prueba de contrato por puerto nuevo, en los dos lados.
  - Archivos: ninguno nuevo. Si falta una suite, la agrega en el archivo que nombra su tarea.
  - Hace: comprueba que cada contrato de la tabla «Pruebas de contrato por puerto» corre contra su fake (en un `*.spec.ts`) y contra su implementación real (en un `*.e2e-spec.ts`). El reloj no toca Postgres y corre sus dos lados en `src/shared/testing/clock.spec.ts`.
  - Pruebas: OL «Contract suites run on both sides», menos `pnpm check:full`, que lo corre la tarea 15.6.
  - Verifica, en este orden:
    1. `cd services/api && for c in stockReservationsRepositoryContract reservationCommandsRepositoryContract stockCommandProcessingContract ordersCreateContract ordersGuardContract ordersModifyContract cartsRepositoryContract customersRepositoryContract orderReservationsContract customerDirectoryContract catalogPricingContract settleWaiterContract; do grep -rlq --include='*.spec.ts' "$c(" src || { echo "falta el fake: $c"; exit 1; }; grep -rlq --include='*.e2e-spec.ts' "$c(" test || { echo "falta Postgres: $c"; exit 1; }; done && grep -q "clockContract(" src/shared/testing/clock.spec.ts`. Termina con código 0 solo si están todas.
    2. `pnpm --dir services/api test:e2e`, la suite e2e completa, que incluye `test/gate/`.
    3. El hook.
  - Depende de: 14.8.

## 15. Documentación y cierre

- [ ] 15.1 [documentación] `services/api/ARCHITECTURE.md`: patrón de reservas y pedidos.
  - Archivos: modifica `services/api/ARCHITECTURE.md`. Agrega la sección «## 18. Patrón: reservas y pedidos (contextos `inventory`, `orders` y `customers`)». En §17, la viñeta «Suscriptores» cambia «En este change no hay ninguno en producción» por los dos suscriptores y el registro en `onModuleInit`. En §12, la viñeta «Estados» suma los motivos `NOT_APPLICABLE`, `NOT_DUE` y `LINE_ALREADY_HELD`.
  - Hace: la sección 18, en viñetas cortas como §17:
    - la cola que decide también reservas (D2);
    - las máquinas de la reserva y del pedido (D5, D6);
    - congelar al confirmar (D3);
    - el barrido y la conciliación de pedidos en tránsito (D4, D6);
    - la respuesta en la misma petición (D7);
    - el tope, la idempotencia y los candados (D8);
    - el código del carrito y el límite por IP (D9);
    - las clientas (D10);
    - la tabla de puertos con su implementación y su fake;
    - el soporte de pruebas (`startApp({ env, beforeInit })`, `drainAll` y `expireNow`).
  - Verifica: 1) `for n in ReservationPolicy ReservationCommandHandler StockReservationsRepository ReservationCommandsRepository OrdersRepository CartsRepository CustomersRepository OrderReservationsPort CustomerDirectoryPort CatalogPricingPort SettleWaiterPort ClockPort ReservationSweeper TransitOrdersReconciler FreezeHolderReservationsUseCase OrderEventsSubscriber ReservationEventsSubscriber configureHttp ThrottlingModule advisory-locks drainAll; do grep -q "$n" services/api/ARCHITECTURE.md || { echo "falta $n"; exit 1; }; done`; 2) `grep -c "no hay ninguno en producción" services/api/ARCHITECTURE.md` da 0; 3) el hook.
  - Depende de: 14.9.

- [ ] 15.2 [documentación] `docs/database.dbml`: las tablas y columnas nuevas, con una prueba que las compara con la base.
  - Archivos: modifica `docs/database.dbml` (en `Table stock_commands`: `type_code` sin `not null`, `reservation_id`, `holder_ref` y `line_no`, y los tipos nuevos en la nota de `type`; tablas nuevas `stock_reservations`, `customers`, `orders`, `order_lines` y `carts`, con sus `Ref`). Crea `services/api/test/docs/dbml.e2e-spec.ts`.
  - Hace: la e2e lee `docs/database.dbml` (`join(process.cwd(), '..', '..', 'docs', 'database.dbml')`), toma de cada bloque `Table <nombre> {` el primer identificador de cada línea de columna, y para `stock_commands`, `stock_reservations`, `customers`, `orders`, `order_lines` y `carts` compara ese conjunto con `SELECT column_name FROM information_schema.columns WHERE table_name = $1`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/docs/dbml.e2e-spec.ts`; 2) el hook.
  - Depende de: 14.9.

- [ ] 15.3 [documentación] `openspec/ROADMAP.md`: diferencias con el roadmap y avance del bloque 1.
  - Archivos: modifica `openspec/ROADMAP.md`, secciones «### Reservas», «### Código del carrito» y la tabla de «## Avance».
  - Hace: aplica cada fila de la tabla «Diferencias con el roadmap» de `design.md`:
    - En «Reservas»:
      - la viñeta «El pedido tiene cuatro estados…» pasa a decir que el pedido tiene siete estados (`RESERVING`, `RESERVED`, `CONFIRMING`, `PAID`, `CANCELLED`, `EXPIRED` y `REJECTED`), con los cuatro del roadmap como estables, y por qué;
      - la viñeta de «La cola de stock que existe…» dice que reservar es un comando de la cola en el carril de la variante, con la respuesta en la misma petición;
      - el tope de 2 pares vale solo para pedidos del agente;
      - congelar a mano y la prórroga pasan a `admin-orders-crm` (bloque 4);
      - «Confirmar pago» congela las reservas 15 minutos mientras se aplica la venta;
      - el pago tardío aparta solo las líneas no vendidas y deja el aviso `PAYMENT_TO_CONFIRM`.
    - En «Código del carrito»: el código se consume al crear el pedido, aunque luego quede `REJECTED`; el botón de la demo queda fuera de este change.
    - En «Avance», la fila del bloque 1 pasa a: `Change \`orders-reservations\` aplicado el <fecha del commit>; puerta de salida pasada. Falta archivarlo`.
  - Verifica: 1) `grep -c "El pedido tiene cuatro estados" openspec/ROADMAP.md` da 0; 2) `grep -q "siete estados" openspec/ROADMAP.md && grep -q "se consume al crear el pedido" openspec/ROADMAP.md && grep -q "orders-reservations\` aplicado" openspec/ROADMAP.md`; 3) `openspec validate --all`; 4) el hook.
  - Depende de: 14.9.

- [ ] 15.4 [documentación] `README.md`: «Estado actual».
  - Archivos: modifica `README.md`, sección «## Estado actual».
  - Hace: el párrafo de la API suma reservas por la cola de stock, pedidos con su máquina de estados, clientas por teléfono y el código del carrito. La última línea pasa a «Todavía no existe: canal de WhatsApp, agente, tablero ni el carrito de la tienda.».
  - Verifica: 1) `grep -c "Todavía no existe: reservas" README.md` da 0; 2) `grep -q "código del carrito" README.md`; 3) el hook.
  - Depende de: 14.9.

- [ ] 15.5 [shared] `services/api/.env.example`: las variables nuevas.
  - Archivos: modifica `services/api/.env.example`. Agrega dos bloques después de «# --- Cola de stock ---»: «# --- Reservas y pedidos ---» y «# --- Carrito ---», más `TRUST_PROXY` con su comentario (D9: número de saltos, `true`/`false` o una lista; por defecto `loopback`).
  - Hace: las 14 variables de D12 con su valor por defecto y un comentario de una línea cada una. Ningún secreto.
  - Verifica: 1) `for v in RESERVATION_TTL_SECONDS RESERVATION_CONFIRM_HOLD_SECONDS RESERVATION_SWEEPER RESERVATION_SWEEP_MS ORDER_MAX_PAIRS_PER_CUSTOMER ORDER_SETTLE_WAIT_MS ORDER_RESERVING_TIMEOUT_SECONDS ORDER_CONFIRMING_TIMEOUT_SECONDS CART_MAX_LINES CART_MAX_UNITS CART_TTL_SECONDS CART_ISSUE_LIMIT CART_ISSUE_WINDOW_SECONDS TRUST_PROXY; do grep -q "^$v=" services/api/.env.example || { echo "falta $v"; exit 1; }; done`; 2) el hook (secretlint revisa el archivo).
  - Depende de: 14.9.

- [ ] 15.6 [todo el repositorio] Cierre: `pnpm check:full` en la raíz.
  - Archivos: ninguno, salvo los que haga falta corregir. Una corrección va en su propio commit, con el mismo formato.
  - Hace: corre `pnpm check:full` (`pnpm check && pnpm test:e2e && pnpm test:flows`). Necesita:
    - Docker levantado con `pnpm docker:up` (Postgres en `localhost:10001` y SeaweedFS en `127.0.0.1:10002`). La base `clic_moda_test` se migra sola en el `globalSetup` de las e2e, y los flujos usan su propia base, `clic_moda_flows`.
    - Los navegadores de Playwright instalados para `apps/admin`. Los flujos arrancan la API y la tienda solos (`apps/admin/playwright.config.*`, `webServer`), así que `pnpm dev` no debe estar corriendo.
  - Verifica: 1) `pnpm check:full` termina con código 0; 2) `openspec validate orders-reservations --strict`; 3) el hook.
  - Depende de: 15.1, 15.2, 15.3, 15.4, 15.5.

## Cobertura

### Piezas del design → tarea

Una pieza que crece en varias tareas lista la que la crea primero y después las que la amplían.

| Pieza (sección del design) | Tarea |
|---|---|
| **inventory · domain** | |
| `StockReservation` (entidad) | 4.2 |
| `ReservationStatus` | 4.1 |
| `ReservationCommand` (entidad, comparte tabla) | 4.3 |
| `ReservationCommandType` | 4.1 |
| `ReservationPolicy` | 4.5 |
| `ReservationDecision`, `ReservationState` y `ReservationSettings` (dominio) | 4.5 |
| `ReservationActivated`, `ReservationRejected`, `ReservationReleased`, `ReservationExpired`, `ReservationSold`, `ReservationSaleRejected` | 4.4 |
| `ReservationId`, `HolderRef` | 4.1 |
| `RejectReason` con `NOT_APPLICABLE`, `NOT_DUE` y `LINE_ALREADY_HELD` | 4.1 |
| Puerto `StockReservationsRepository` (`findDue`, `freezeAll`, `statusOf`, `overdueCount`) | 4.6 (implementación 5.3, 5.4) |
| Puerto `ReservationCommandsRepository` (`enqueueAll`) | 4.6 (implementación 5.1) |
| **inventory · application** | |
| `EnqueueReservationCommandUseCase` (no se exporta) | 6.1 |
| `SweepDueReservationsUseCase` | 6.2 |
| `FreezeHolderReservationsUseCase` y `GetReservationStatusUseCase` (exportados) | 6.7 |
| `ProcessNextStockCommandUseCase` con los dos decisores | 5.5 |
| `ReservationDecider`, `processNext(deciders, now)` y `ProcessedCommand` con `kind` | 4.6, 5.5 |
| Token `RESERVATION_SETTINGS` (`{ ttlSeconds, confirmHoldSeconds }`) y su `useFactory` | 4.6 |
| `dtos/reservation.dtos.ts` | 5.5, 6.1, 6.2 |
| `overdueReservations` en `stock.dtos.ts` y en `GetQueueStatusUseCase` | 6.4 |
| **inventory · infrastructure** | |
| `TypeOrmStockProcessingAdapter` ampliado | 5.5, 5.6, 5.7, 5.8 |
| `ReservationCommandHandler` (archivo propio, una función por tipo) | 5.6, 5.7 |
| `failed()` en una transacción, con el evento de los agotados | 5.8 |
| `TypeOrmReservationCommandsRepository` | 5.1 |
| `TypeOrmStockReservationsRepository` | 5.3, 5.4 |
| Filas y conversores en `inventory.rows.ts` | 5.1, 5.3 |
| `ReservationSweeper` (`queue/`) | 6.3 |
| `OrderEventsSubscriber` (`inventory.order-events`) y `OrderEventReader` | 12.1 |
| `InventoryModule`: tokens nuevos, `RESERVATION_SETTINGS` con `useFactory` y `exports` con `FreezeHolderReservationsUseCase` y `GetReservationStatusUseCase` (sin el repositorio) | 4.6, 5.1, 5.3, 5.6, 6.1, 6.2, 6.3, 6.7, 12.1 |
| `findById` filtra los tres tipos de movimiento; `existing()` da conflicto entre grupos; `queueStats` cuenta los dos grupos | 5.2 |
| **inventory · testing** | |
| `InMemoryReservationCommands` (sobre `InMemoryStockStore`) | 5.1 |
| `InMemoryStockReservations` | 5.3, 5.4 |
| `InMemoryStockProcessing` con reservas | 5.5, 5.6, 5.7, 5.8 |
| `reservation-commands-repository.contract.ts` (fake y Postgres) | 5.1 |
| `stock-reservations-repository.contract.ts` (fake y Postgres) | 5.3, 5.4 |
| `stock-command-processing.contract.ts` ampliado (fake y Postgres) | 5.5, 5.6, 5.7, 5.8 |
| **orders · domain** | |
| `Order`, `OrderLine` | 8.4, 8.5, 8.6, 8.7 |
| `OrderStatus`, `OrderSource`, `DeliveryMode`, `AttentionReason` | 8.1 |
| `CartCode`, `Cart` | 8.3 |
| `Ref`, `Units` | 8.1 |
| Eventos del pedido (`order.placed`, `.reserved`, `.payment_confirmed`, `.paid`, `.cancelled`, `.rejected`, `.expired`, `.attention_required`) | 8.2 |
| Errores: `PairLimitExceededError`, `CartCodeConsumedError`, `CartCodeExpiredError`, `CartCodeNotFoundError`, `OrderTransitionConflictError`, `OrderIdempotencyConflictError`, `OrderNotFoundError` | 8.1 |
| Puerto `OrdersRepository` (`create`, `findByIdempotencyKey`, `findOpenByCustomer`, `modify`, `findById`, `findInTransitSince`) | 8.4 |
| `statusSince` y `expireReason` del pedido | 8.4, 8.5 |
| Puerto `CartsRepository` (`insert`, `purgeExpired`, `findByCode`) | 8.3 |
| **orders · application** | |
| `PlaceOrderUseCase` | 10.1, 10.2 |
| `ConfirmPaymentUseCase` | 10.3 |
| `CancelOrderUseCase`, `GetOrderUseCase` | 10.4 |
| `ApplyReservationFactUseCase` | 10.6 |
| `ReconcileTransitOrdersUseCase` (conciliación de pedidos en tránsito) | 10.7 |
| `GetOrderContactUseCase`, `ListOpenOrdersByCustomerUseCase` | 10.5 |
| Espera máxima opcional `maxWaitMs` en `PlaceOrder` y `ConfirmPayment` | 10.1, 10.3 |
| `IssueCartUseCase` | 10.8 |
| `ReadCartUseCase` | 10.9 |
| Puerto `OrderReservationsPort` (`freezeAll`, `statusOf` con `rejectReason`) | 9.4 |
| Puerto `CustomerDirectoryPort` (`register`, `find`) | 9.4 |
| Puerto `CatalogPricingPort` (`price`, `VariantPricing`) | 9.5 |
| Puerto `SettleWaiterPort` (`waitUntil`) | 9.5 |
| Token `ORDER_SETTINGS` | 9.5 (`useFactory` en 11.8) |
| DTOs de comando y resultado | 10.1, 10.3, 10.4, 10.6, 10.8, 10.9 |
| **orders · infrastructure** | |
| `TypeOrmOrdersRepository` (candado por clienta, conteo, consumo del código, `modify` y outbox) | 11.2, 11.3, 11.4 |
| `TypeOrmCartsRepository` | 11.1 |
| `SqlCatalogPricing` | 11.5 |
| `InventoryOrderReservationsAdapter` (`inventory/`) | 11.6 |
| `CustomersDirectoryAdapter` (`customers/`) | 11.7 |
| `PollingSettleWaiter` | 11.8 |
| `TransitOrdersReconciler` (`queue/`) | 11.10 |
| `ReservationEventsSubscriber` (`orders.reservation-events`) y `ReservationEventReader` | 12.2 |
| `OrdersController` | 13.4, 13.5, 13.6 |
| `CartsController` | 13.3 |
| `PublicCartsController` | 13.2 |
| `CartIssueThrottlerGuard` | 13.1 |
| DTOs Zod de petición y respuesta | 13.2, 13.3, 13.4 |
| `OrdersModule` (importa `InventoryModule` y `CustomersModule`) | 11.1, 11.6, 11.7, 11.8, 11.9 |
| **orders · testing** | |
| `InMemoryOrdersRepository` | 9.2, 9.3 |
| `InMemoryCartsRepository` | 9.1 |
| `FakeOrderReservations`, `FakeCustomerDirectory` | 9.4 |
| `FakeCatalogPricing`, `ImmediateSettleWaiter` | 9.5 |
| `orders-repository.contract.ts` (fake y Postgres) | 9.2, 9.3 (Postgres 11.2, 11.3, 11.4) |
| `carts-repository.contract.ts` | 9.1 (Postgres 11.1) |
| `order-reservations.contract.ts` | 9.4 (Postgres 11.6) |
| `customer-directory.contract.ts` | 9.4 (Postgres 11.7) |
| `catalog-pricing.contract.ts` | 9.5 (Postgres 11.5) |
| `settle-waiter.contract.ts` (con un reloj y un temporizador inyectados) | 9.5 (real 11.8) |
| **customers** | |
| `Customer`, `PhoneNumber`, `CustomerName`, puerto `CustomersRepository` | 7.1 |
| `RegisterCustomerUseCase` y `FindCustomerUseCase` (exportados por `CustomersModule`) | 7.2, 7.3 |
| `TypeOrmCustomersRepository`, `CustomersModule` | 7.3 |
| `InMemoryCustomersRepository`, `customers-repository.contract.ts` | 7.2 (Postgres 7.3) |
| **catalog** | |
| `published.sql.ts` con `PUBLISHED` exportado | 1.5 |
| **shared** | |
| `clock.port.ts` (`ClockPort`, `CLOCK`), `SystemClock`, `FakeClock`, módulo del reloj, `clock.contract.ts` | 1.3 |
| `advisory-locks.ts` (`NS_ENQUEUE = 1`, `NS_PROCESS = 2`, `NS_ORDER_CUSTOMER = 3`, `NS_ORDER_IDEMPOTENCY = 4`) | 1.4 |
| Registro de suscriptores en `onModuleInit` de `EventDispatcher` | 3.1 |
| `configure-http.ts` (`configureHttp`, `TRUST_PROXY`) | 1.2 |
| `throttling.module.ts` (throttlers `login` y `cart-issue`) | 13.1 |
| `main.ts` con `NestExpressApplication` y `configureHttp` | 1.2 |
| Código fijo por clase en los errores (`readonly code: string`) | 8.1 |
| **Datos (D12)** | |
| Tabla `stock_commands`: `CK_stock_commands_type` con siete tipos | 2.1 |
| Columnas `stock_commands.reservation_id`, `holder_ref`, `line_no` y sus CHECK | 2.1 |
| `stock_commands.type_code DROP NOT NULL` y su CHECK | 2.1 |
| Índice `stock_commands (reservation_id)` | 2.1 |
| Tabla `stock_reservations`: `id`, `variant_id` (FK), `holder_ref`, `line_no`, `units`, `status`, `expires_at`, `frozen_until`, `created_at`, `updated_at`, `resolved_at` | 2.1 |
| CHECK de coherencia de `stock_reservations` (`ACTIVE` con `expires_at`, `FROZEN` con `frozen_until`, titular nulo solo en el cierre previo) | 2.1 |
| Índices parciales del barrido (`expires_at` en `ACTIVE`, `frozen_until` en `FROZEN`) e índice por `holder_ref` | 2.1 |
| Índice único parcial `(holder_ref, line_no) WHERE status IN ('ACTIVE','FROZEN','SOLD')` | 2.1 |
| `down` de la migración 1 que se niega con comandos de reserva | 2.1 |
| Tabla `customers` (`id`, `phone` único, `name`, fechas) | 2.2 |
| Tabla `orders` (`id`, `number`, `customer_id`, `source`, `status`, `delivery_mode`, `ref`, `recipient_name`, `attempt`, `status_since`, `payment_claimed_at`, `payment_claimed_by`, `paid_at`, `reject_reason`, `expire_reason`, `attention_reason`, `cart_code`, `created_by`, `idempotency_key`, `request_hash`, fechas, CHECK de valores) | 2.2 |
| Índices `orders (customer_id, status)` y `orders (status_since) WHERE status IN ('RESERVING','CONFIRMING')` | 2.2 |
| Tabla `order_lines` (`order_id`, `line_no`, `variant_id`, `units`, `price_cents`, `sku`, `reservation_id` único, `reservation_status`) | 2.2 |
| Tabla `carts` (`code`, `lines`, `ref`, `expires_at`, `consumed_at`, `order_id`, `created_at`) e índice por `expires_at` | 2.2 |
| **Variables (D12)** | |
| `RESERVATION_TTL_SECONDS`, `RESERVATION_CONFIRM_HOLD_SECONDS` | 1.1 (uso: 4.6, 6.7) |
| `RESERVATION_SWEEPER`, `RESERVATION_SWEEP_MS` | 1.1 (uso: 6.3, 11.10) |
| `ORDER_MAX_PAIRS_PER_CUSTOMER`, `ORDER_SETTLE_WAIT_MS`, `ORDER_RESERVING_TIMEOUT_SECONDS`, `ORDER_CONFIRMING_TIMEOUT_SECONDS` | 1.1 (uso: 11.8) |
| `CART_MAX_LINES`, `CART_MAX_UNITS`, `CART_TTL_SECONDS` | 1.1 (uso: 11.8) |
| `CART_ISSUE_LIMIT`, `CART_ISSUE_WINDOW_SECONDS` | 1.1 (uso: 13.1) |
| `TRUST_PROXY` | 1.1 (uso: 1.2) |
| **Rutas (D11)** | |
| `POST /public/carts` | 13.2 |
| `GET /carts/:code` | 13.3 |
| `POST /orders` (con `Idempotency-Key`) | 13.4 |
| `GET /orders/:id` | 13.5 |
| `POST /orders/:id/confirm-payment` | 13.6 |
| `POST /orders/:id/cancel` | 13.6 |
| **Módulos** | |
| `InventoryModule` (ampliado) | 4.6, 5.1, 5.3, 5.6, 6.1, 6.2, 6.3, 6.7, 12.1 |
| `OrdersModule` | 11.1 a 11.10, 12.2, 13.2 a 13.6 |
| `CustomersModule` | 7.3 |
| Módulo del reloj en `shared` | 1.3 |
| Módulo de throttling en `shared` | 13.1 |
| `AppModule` (importa los tres módulos nuevos) | 7.3, 11.1, 13.1 |

### Escenarios de los specs → tarea

«Existente» marca un escenario que ya cubre una prueba del repositorio. La tarea nombrada la vuelve a correr después de tocar el código que cubre.

| Escenario | Tarea |
|---|---|
| CC «Cart issued» | 13.2 (10.8) |
| CC «Altered price ignored» | 13.2, 13.3, 14.4 |
| CC «Empty cart» | 13.2 (8.3, 10.8) |
| CC «Unpublished variant» | 13.2 (10.8) |
| CC «Unknown variant» | 13.2 (10.8) |
| CC «Cart too large» | 13.2 (8.3) |
| CC «Invalid ref» | 13.2 |
| CC «Limit reached» | 13.2 |
| CC «Client IP behind the shop server» | 13.2 (1.2) |
| CC «Login limit unchanged» | 13.2 (13.1) |
| CC «Read twice before reserving» | 13.3, 14.4 |
| CC «Unknown code» | 13.3 (10.9) |
| CC «Consumed code tells its order» | 13.3 (10.9) |
| CC «Ambiguous letters» | 13.3 (8.3) |
| CC «Dispatch cannot read a code» | 13.3 |
| CC «Consumed code rejected» | 13.4, 14.4 |
| CC «Two orders with the same code at once» | 13.4 (11.3) |
| CC «Order refused by the pair limit» | 14.3 (10.2) |
| CC «Code spent by a rejected order» | 13.4 |
| CC «Expired code» (al leer) | 13.3 (10.9) |
| CC «Expired code» (al crear) | 13.4 (10.2, con reloj inyectado) |
| CC «Unknown code on create» | 13.4 (10.2) |
| CC «Purge on issue» | 13.2 (9.1, 11.1) |
| CC «Variant of an inactive category» | 13.2 (11.5) |
| CC «Code collision is retried» | 10.8 |
| CC «How TRUST_PROXY is read» | 1.2 |
| CC «Untrusted forwarded header is warned once» | 1.2 |
| CR «New customer» | 7.2 |
| CR «Same phone twice at the same time» | 7.3 |
| CR «Name kept» | 7.2 (7.3) |
| CR «Missing name completed» | 7.2 (7.3) |
| CR «Name too long» | 7.2 |
| CR «Local format» | 7.1, 7.2 |
| CR «Spaces and hyphens» | 7.1 |
| CR «Order event» | 8.2, 12.3 |
| MT «Inactive type on a new command» | existente (`test/inventory/inventory-api.e2e-spec.ts`, «un tipo de otra clase o desactivado…»); la vuelve a correr 5.2 |
| MT «Pending command keeps its type» | existente (`inventory-api.e2e-spec.ts`, «un comando pendiente se procesa aunque su tipo se desactive»); 5.2 |
| MT «Sale of a reserved pair with the type inactive» | 13.6 |
| MT «Existing data stays valid» | existente (`test/inventory/stock-migrations.e2e-spec.ts`, «migración de los tipos con datos anteriores»); la vuelven a correr 2.1 y 5.7 |
| MT «Deactivating a system type» | existente (`test/inventory/movement-types-api.e2e-spec.ts`, «renombrar conserva el código y desactivar un tipo de sistema responde 409»); 5.7 |
| MT «The sale type» | existente (`movement-types-api.e2e-spec.ts`, «todo el personal lee los tipos activos…», y los tipos de `movement-type-seed.ts`); 5.7 |
| OL «Order from lines» | 13.4 (8.4, 10.1) |
| OL «Invalid phone» | 13.4 (10.1) |
| OL «Both cart code and lines» | 13.4 (10.1) |
| OL «Customer kept when the order is refused» | 13.4, 14.3 (10.1) |
| OL «Retry with the same key» | 13.4 (10.2) |
| OL «Retry does not count twice for the cap» | 10.2 (9.2) |
| OL «Same key at the same time with the same cart code» | 13.4 (11.3) |
| OL «Same key, different content» | 13.4 (10.2) |
| OL «Staff route shows the contact» | 13.5 |
| OL «Open orders only» | 10.5 (9.3, 11.4) |
| OL «Pairs reserved» | 12.3 (8.6) |
| OL «Sale applied» | 12.3 (8.7) |
| OL «Multi-variant cart with one sold out» | 14.3 (8.6) |
| OL «Reservation processing failed without payment» | 12.4 (8.6) |
| OL «Multi-variant cart with stock» | 12.3, 14.3 |
| OL «Third simultaneous pair from the same phone» | 14.3 (9.2, 11.3) |
| OL «Cart over the limit by itself» | 14.3 (10.1) |
| OL «Staff order is not capped» | 13.7 (10.1) |
| OL «Late payment is not capped» | 14.6 (10.3) |
| OL «Confirm twice» | 13.6, 14.5 (10.3) |
| OL «Confirm a cancelled order» | 13.6 (8.5) |
| OL «Confirm a rejected order» | 13.6 (8.5) |
| OL «Confirm an order whose lines are all sold» | 10.3 (8.5) |
| OL «Confirm while still reserving» | 10.3 (8.5) |
| OL «Late payment with the pair free» | 14.6 (8.5) |
| OL «Late payment without stock» | 14.6 (8.6) |
| OL «Reserved order whose reservation expired without being swept» | 12.4 (10.3) |
| OL «Own reservation does not block the late payment» | 12.4 |
| OL «Partial sale then late payment» | 12.4 (8.7) |
| OL «Line already held does not close the order» | 8.6, 8.7 |
| OL «Sale that arrives after the sale rejection» | 8.7 |
| OL «Cancel a reserved order» | 13.6 (12.3) |
| OL «Cancel twice» | 13.6 (8.5, 10.4) |
| OL «Cancel a paid order» | 13.6 (8.5, 10.4) |
| OL «Cancel a confirming order» | 13.6 (8.5) |
| OL «Cancel a rejected order» | 13.6 (8.5) |
| OL «Cancel an order with a sold line» | 8.5 |
| OL «Cancel an order with a claimed payment» | 8.5 |
| OL «Reservation expires» | 12.4 (8.7) |
| OL «Reservation expires while the order is still reserving» | 8.7 |
| OL «Reservation expires with a claimed payment» | 14.6 (8.7) |
| OL «Sale never requested» | 12.4 (8.7) |
| OL «Reservation command never answered» | 12.4 (8.5, 10.7, 11.10) |
| OL «Reservation activated after cancelling» | 12.3 (8.6, 10.6) |
| OL «Repeated fact» | 10.6 (8.6) |
| OL «Fact from a previous attempt» | 10.6 (8.7) |
| OL «Sale not applied» | 8.7 |
| OL «Stock processing failed with a claimed payment» | 8.6 |
| OL «Reason cleared by a confirmation» | 10.3 (8.5) |
| OL «No phone in any order event» | 12.3 (8.2) |
| OL «Cancel releases the attempt» | 8.5 |
| OL «Pair reserved within the wait» | 13.7 |
| OL «Wait runs out» | 13.7 (10.1) |
| OL «Rejected order in the body» | 13.7 |
| OL «Latency threshold» | 14.8 |
| OL «Late payment answered in the body» | 13.7 |
| OL «Dispatch reads a paid order» | 13.5 |
| OL «Dispatch reads an unpaid order» | 13.5 (10.4) |
| OL «Dispatch tries to confirm» | 13.6 |
| OL «No session» | 13.4 |
| OL «Ref from the cart» | 14.7 (10.2) |
| OL «Both refs» | 13.4 (10.2) |
| OL «Contract suites run on both sides» | 14.9, 15.6 |
| OL «Unavailable variant in the lines» | 13.4 (10.1) |
| OL «Variant unpublished after the cart was issued» | 13.4 (10.2) |
| OL «Sequential retry after the cart code was consumed» | 13.4 (10.2) |
| OL «Invalid key format» | 13.4 (10.2) |
| OL «No personal keys in results» | 10.4 |
| OL «Staff orders count for the cap» | 14.3 (9.2, 10.1) |
| OL «Confirm twice at the same time» | 14.5 |
| OL «Confirm a confirming order» | 13.7 (10.3) |
| OL «Confirm again after a crash between freezing and saving» | 10.3 |
| OL «Last line sold while reserving or reserved» | 8.7 |
| OL «Repeated sale on a paid order» | 8.7 |
| OL «Sale that arrives at a closed order» | 8.7 |
| OL «Cancel without a claimed payment clears the reason» | 8.5 |
| OL «Reservation expires with a claimed payment while reserving» | 8.7 |
| OL «Sales applied but the fact was lost» | 12.4 (10.7) |
| OL «Confirming with live reservations waits» | 10.7 |
| OL «At most 100 per pass» | 10.7 (11.10) |
| OL «Facts that arrive at closed orders» | 8.6, 8.7 |
| OL «Cancel with a claimed payment changes the reason» | 8.5 |
| OL «Shape of order.placed and order.payment_confirmed» | 12.3 (8.2) |
| OL «Paid carries nothing to release» | 8.2, 8.7 |
| OL «Confirmation that runs out of wait» | 13.6 |
| OL «Shorter wait per call» | 11.9 (10.1) |
| OL «Frozen reservation on an active line» | 13.5 |
| OL «Unknown order id» | 13.6 |
| OL «Direct ref without a cart» | 13.4 (10.1) |
| OL «Invalid ref on create» | 13.4 (10.1) |
| PC «Deactivate a product» | existente (`test/catalog/catalog-api.e2e-spec.ts`, «desactiva producto y variante sin borrarlos»); 5.1 |
| PC «Delete is not offered» | existente (mismo caso de `catalog-api.e2e-spec.ts`); 5.1 |
| PC «Change a SKU» | 5.1 |
| SCQ «Command accepted» | existente (`inventory-api.e2e-spec.ts`, «responde 202 con el id y Location…»); 5.2 |
| SCQ «Restart does not lose commands» | existente (contrato de procesamiento, «un fallo no cambia nada: el comando sigue PENDING…»); 5.8 |
| SCQ «Invalid command is not queued» | existente (`inventory-api.e2e-spec.ts`, «rechaza lo inválido sin encolar…»); 5.2 |
| SCQ «Applied command» | existente (contrato de procesamiento, «un ingreso queda APPLIED…»); 5.5 |
| SCQ «Applied reservation command» | 5.6 |
| SCQ «Rejected command» | existente (contrato, «una salida mayor al disponible queda REJECTED…»); 5.5 |
| SCQ «Final states do not change» | existente (contrato, «un comando resuelto no se procesa dos veces»); 5.5 |
| SCQ «Transient failure» | existente (contrato, «un fallo no cambia nada…»); 5.8 |
| SCQ «Retries exhausted» | existente (contrato, «agotados los 5 intentos…»); 5.8 |
| SCQ «Reservation retries exhausted» | 5.8 |
| SCQ «Sale retries exhausted» | 5.8 |
| SCQ «Poll until resolved» | existente (`inventory-api.e2e-spec.ts`, «responde 202 con el id y Location…»); 5.2 |
| SCQ «Command with a type» | existente (`inventory-api.e2e-spec.ts`, «una salida con el tipo "Merma o daño"…»); 5.2 |
| SCQ «Command without a type» | existente (`src/inventory/application/use-cases/enqueue-with-type.spec.ts`); 5.2 |
| SCQ «Type of another class» | existente (`inventory-api.e2e-spec.ts`, «un tipo de otra clase o desactivado…»); 5.2 |
| SCQ «Reservation commands and the type» | 5.1 (4.3) |
| SCQ «Reservation command enqueued by the system» | 12.1 |
| SCQ «Mixed lane» | 5.6 (5.2) |
| SCQ «Only movements and sales write the history» | 5.7 |
| SCQ «Same reservation requested twice» | 5.1 (6.1) |
| SCQ «Expiry after freezing» | 6.2 |
| SCQ «Query a reservation command by id» | 5.2 |
| SCQ «Staff key collides with a reservation key» | 5.2 |
| SCQ «Overdue reservation in the status» | 6.4 (5.4) |
| SE «Applied command» | existente (`inventory-api.e2e-spec.ts`, «aplicar guarda un evento y una entrega por suscriptor…»); 12.1 la ajusta y la corre |
| SE «Rejected command» | existente (mismo caso); 12.1 |
| SE «Rejected reservation» | 5.6 |
| SE «Sale of a reserved pair» | 5.7 |
| SE «Failure inside the transaction» | 5.7 (más el caso existente de `inventory-api.e2e-spec.ts`) |
| SE «Redelivery» | existente (`src/shared/testing/event-deliveries.contract.ts`, «una entrega ejecutada no vuelve a entregarse…», en `test/events/typeorm-events.e2e-spec.ts`); 3.1 |
| SE «Reservation fact delivered twice» | 10.6 |
| SE «First request after start» | 3.1 |
| SE «Dispatcher off at start» | 3.1 |
| SE «Unknown event type is ignored» | 12.2 |
| SR «Reservation behind a pending withdraw» | 5.6 |
| SR «Reservation accepted» | 5.6 (4.5) |
| SR «Reservation rejected» | 5.6 (4.5) |
| SR «Last pair under contention» | 5.6, 14.1 |
| SR «Release of a sold reservation» | 5.7 (4.5) |
| SR «Reserve over an existing row» | 5.6 (4.5) |
| SR «Release that arrives before its reservation» | 5.6, 12.3 |
| SR «New reservation for a sold line» | 5.7 |
| SR «Cancelled order releases its pair» | 5.6, 12.3 |
| SR «Release of a frozen reservation» | 5.6 |
| SR «Sale of a frozen reservation» | 5.7 |
| SR «Sale of the last reserved pair» | 5.7 |
| SR «Sale requested twice» | 5.7 |
| SR «Sale with the type deactivated» | 5.7 |
| SR «Sale of an expired reservation» | 5.7 |
| SR «Sale of an overdue reservation not yet swept» | 5.7 (4.5) |
| SR «Due reservation» | 5.7, 6.5 |
| SR «Expiry that is not due» | 5.7 (4.5) |
| SR «Frozen reservation reaches the end of its hold» | 6.2 |
| SR «Expired reservation returns the pair» | 14.2 |
| SR «Many overdue reservations at once» | 6.6 (6.2, 6.3) |
| SR «Sweep repeated» | 6.2 |
| SR «Expiry that failed is retried until it applies» | 6.2 |
| SR «Release that exhausted its retries» | 6.4 (5.4) |
| SR «Two reservations held for the sale» | 5.3 |
| SR «One of two reservations already overdue» | 5.3 (4.2) |
| SR «Freezing again keeps the hold» | 5.3 |
| SR «Frozen reservation past its hold» | 5.3 (4.2) |
| SR «Release before reserve in a late payment» | 12.4 (12.1) |
| SR «Repeated delivery of an order event» | 12.1 |
| SR «Unknown event type» | 12.1 |
| SR «Activated reservation event» | 5.6 (4.4) |
| SR «Rejected reservation event» | 5.6 |
| SR «Release over other final states» | 5.7 |
| SR «Expiry over a final state or a missing row» | 5.7 |
| SR «Sale over a released, rejected or missing reservation» | 5.7 |
| SR «Reservations waiting after a failure do not block the sweep» | 6.2 (5.4) |
| SR «Out-of-range period stops the start» | 1.1 |
| SR «Sweep turned off» | 6.3 |
| SR «Reasons and operators of a full cycle» | 12.3 (4.3) |
| SR «Exhausted reserve with a pre-closed row» | 5.8 |
| WS «Withdraw more than available» | existente (contrato, «una salida mayor al disponible queda REJECTED…»); 5.5 |
| WS «Count adjusted below the reserved units» | 5.6 |
| WS «Receive merchandise» | existente (`inventory-api.e2e-spec.ts`, «responde 202 con el id y Location…»); 5.2 |
| WS «Stock count correction» | existente (contrato, «un ajuste por conteo calcula el cambio al procesar»); 5.5 |
| WS «Reason is required» | existente (`inventory-api.e2e-spec.ts`, «rechaza lo inválido sin encolar…»); 5.2 |
| WS «Ledger matches stock» | existente (contrato, «el stock siempre coincide con la suma de los movimientos»); 5.5 |
| WS «Reservation without a movement» | 5.6 |
| WS «Attention tries to adjust» | existente (`inventory-api.e2e-spec.ts`, «Gerente y Despacho escriben (202); Atención recibe 403…»); 5.2 |
| WS «Attention confirms a payment» | 13.6 (5.7) |

## Workflow follow-up

- Archivar el change con `/opsx:archive orders-reservations` cuando todas las casillas estén marcadas y la puerta de salida del Bloque 1 (grupo 14) pase.
- Después de archivar, revisar que los cuatro specs nuevos tengan su propósito y no un texto provisional: `openspec/specs/cart-codes/spec.md`, `openspec/specs/customer-registry/spec.md`, `openspec/specs/order-lifecycle/spec.md` y `openspec/specs/stock-reservations/spec.md`. Su `## Purpose` debe ser el mismo de `openspec/changes/archive/<fecha>-orders-reservations/specs/<spec>/spec.md`. Si dice «TBD» o queda vacío, copiar el del delta.
- Editar a mano el propósito de `openspec/specs/stock-events/spec.md`, que un delta no puede cambiar. Agregar al final del párrafo de `## Purpose`: «También define los hechos de reservas y de pedidos que viajan por el mismo motor, y que todos los suscriptores quedan registrados al arrancar, antes de aceptar peticiones.»
- Editar a mano el propósito de `openspec/specs/stock-command-queue/spec.md`. Agregar al final del párrafo de `## Purpose`: «La misma cola decide también las reservas de pares (reservar, liberar, vencer y vender un par reservado) en el carril de cada variante, con el mismo orden de llegada y los mismos reintentos.»
- Correr `openspec validate --all` y confirmar esas dos ediciones en un commit `docs(openspec): completa el propósito de stock-events y stock-command-queue`.
