# Tasks

## Cómo se ejecutan estas tareas

- **Dónde.** Todas las tareas son de `services/api`, salvo las del grupo 15, que dicen dónde van. Las rutas se escriben completas desde la raíz del repositorio. Las decisiones citadas (D1 a D12, «Puertos nuevos y firmas», «Pruebas de contrato por puerto») son secciones de `design.md`. Los escenarios se citan con el prefijo de su spec: CC (`cart-codes`), CR (`customer-registry`), MT (`movement-types`), OL (`order-lifecycle`), PC (`product-catalog`), SCQ (`stock-command-queue`), SE (`stock-events`), SR (`stock-reservations`) y WS (`warehouse-stock`).
- **Qué corre el hook.** `.husky/pre-commit` corre `pnpm verify:projects`, `lint-staged` (secretos), `pnpm lint:all`, `pnpm test:all` (solo `*.spec.ts`) y `pnpm build:all` en los tres proyectos. **No** corre las e2e (`*.e2e-spec.ts`) ni los contratos contra Postgres. La tarea que las nombra en «Verifica» las corre a mano antes del commit, con la base levantada (`pnpm docker:up`).
- **Comando de las e2e.** `pnpm --dir services/api test:e2e <archivo>`, sin `--` (pnpm pasa el archivo a Vitest; con `--` se corren todas). El script compila antes. Vitest corta cada prueba a los 5 s y cada gancho a los 10 s: una prueba que espera a trabajadores reales fija su propio plazo (`it(nombre, fn, ms)` y `beforeAll(fn, ms)`).
- **Una sola base de pruebas** (`clic_moda_test`, `fileParallelism: false`): las e2e y las migraciones van en serie, nunca dos a la vez, ni siquiera desde árboles distintos.
- **Trabajadores en las e2e.** `useTestDatabase` apaga la cola, el despachador, el barrido y la conciliación de pedidos, y deja `ORDER_SETTLE_WAIT_MS=0` (tarea 0.1): crear y confirmar responden 202 y la prueba avanza el trabajo con `drainAll` (tarea 0.3). Una e2e que necesita otros valores arranca con `startApp({ env })` (tarea 0.2), que reemplaza `ConfigService`. Cambiar `process.env` dentro de una prueba no sirve, porque `ConfigModule.forRoot` valida el entorno al importar `app.module.ts`.
- **Reglas.** El lint (`.oxlintrc.json`) impone funciones de 25 líneas como máximo, también en las pruebas, y las capas: `domain` no importa frameworks y `application` solo importa `@nestjs/common` y el dominio. Que un contexto no importe código de otro fuera de un adaptador de infraestructura es una regla del design (D1) que el lint no comprueba: la revisa quien hace la tarea. `src/<contexto>/testing/` (fakes y contratos) queda fuera de las capas (ARCHITECTURE.md §8); las tareas que solo tocan esa carpeta llevan la etiqueta `[testing]`, y las de documentación, `[documentación]`.
- **Paralelismo.** Dos tareas corren a la vez solo en árboles de trabajo separados (`git worktree add`), cada una en su rama, que se integra a `feat/orders-reservations` antes de la tarea que depende de ella. En un mismo árbol el hook de un agente ve los cambios sin confirmar de otro.
- **Cierre de cada tarea.** Un commit en español con el formato del repo (`feat(orders): …`, `test(inventory): …`, `docs(api): …`), que marca su casilla `[x]` en este archivo. Sin `Co-Authored-By`, sin enlaces de sesión y nunca con `--no-verify`. El hook tarda cerca de 1 minuto.
- **Si el texto de una tarea choca con el código o con `design.md`**, se para y se informa; no se decide por cuenta propia.

### Orden de los grupos

Las tareas van en el orden de su número. Toda tarea que corre una e2e o una migración va en serie con las demás que lo hacen. Solo pueden ir a la vez, en otro árbol, tareas que no corren e2e y no tocan los mismos archivos:

| Orden | Grupo | Puede ir en paralelo (en otro árbol) con |
|---|---|---|
| 1 | 0. Soporte de pruebas | — (en serie: e2e) |
| 2 | 1. Configuración y piezas compartidas | — (en serie: todas corren e2e) |
| 3 | 2. Migraciones | — (en serie: e2e y migraciones) |
| 4 | 3. Registro de suscriptores | — (e2e) |
| 5 | 4. Dominio de la reserva | 4.1 a 4.5 con 8.1 a 8.8 y con 7.1 y 7.2 (sin e2e); 4.6 en serie (e2e) |
| 6 | 5. Persistencia y procesamiento de inventario | — (en serie: e2e y los mismos archivos) |
| 7 | 6. Aplicación, barrido y cableado de inventario | — (en serie: dependen en cadena y corren e2e) |
| 8 | 7. Clientas | 7.1 y 7.2 con el grupo 4 (sin e2e); 7.3 en serie (e2e) |
| 9 | 8. Dominio del pedido | con 4.1 a 4.5 y con 7.1 y 7.2 (sin e2e); dentro del grupo, en serie |
| 10 | 9. Puertos y fakes del pedido | — (en serie: comparten `src/orders/testing/`) |
| 11 | 10. Casos de uso del pedido | — (en serie: dependen en cadena) |
| 12 | 11. Infraestructura del pedido | — (en serie: e2e y `orders.module.ts`) |
| 13 | 12. Suscriptores y e2e del pedido | — (en serie: e2e) |
| 14 | 13. Rutas | — (en serie: e2e) |
| 15 | 14. Puerta de salida del Bloque 1 | — (en serie: e2e) |
| 16 | 15. Documentación y cierre | 15.1, 15.3, 15.4 y 15.5 entre sí (sin e2e); 15.2 y 15.6 en serie |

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
  - Hace: nueva firma `startApp(options: { env?: Record<string, string>; overrides?: { token: unknown; useValue: unknown }[]; beforeInit?: (app: INestApplication<App>) => void | Promise<void> } = {}): Promise<INestApplication<App>>` (design, Context «Soporte de pruebas»).
    - Con `env`, compila con `.overrideProvider(ConfigService).useValue(new ConfigService(envSchema.parse({ ...process.env, ...options.env })))`. `ConfigService.get` busca primero en su configuración interna, así que todo `useFactory` que inyecta `ConfigService` recibe esos valores: la base de datos, los trabajadores, `RESERVATION_SETTINGS`, `ORDER_SETTINGS` y el throttler. Se comprobó que así `STOCK_QUEUE_WORKER='on'` arranca `StockCommandProcessor`.
    - Cada elemento de `overrides` se aplica con `.overrideProvider(token).useValue(useValue)` antes de `compile()`: el `FakeClock` en `CLOCK`, la `SLEEP` de prueba, un suscriptor que falla o un repositorio de prueba.
    - Después de `createNestApplication` y antes de `app.init()` llama a `await options.beforeInit?.(app)`.
    - Sin opciones se comporta igual que hoy.
  - Pruebas: `harness.e2e-spec.ts`:
    - «startApp con env cambia la configuración que ve la app»: `startApp({ env: { STOCK_QUEUE_WORKER: 'on', STOCK_QUEUE_POLL_MS: '777' } })`, `app.get(ConfigService).get('STOCK_QUEUE_WORKER')` es `'on'` (el entorno de prueba lo fuerza a `off`, así que la prueba falla si la anulación no funciona) y `get('STOCK_QUEUE_POLL_MS')` es `777`. Cierra la app.
    - «overrides se aplica antes de compilar»: con `overrides: [{ token: EventSubscriberRegistry, useValue: registroDePrueba }]`, `app.get(EventSubscriberRegistry)` es `registroDePrueba`.
    - «beforeInit corre antes de iniciar»: con `vi.spyOn(EventDispatcher.prototype, 'onApplicationBootstrap')` que anota `'bootstrap'` en una lista y un `beforeInit` que anota `'beforeInit'`, la lista queda `['beforeInit', 'bootstrap']`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/support/harness.e2e-spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/inventory-api.e2e-spec.ts`; 3) el hook.
  - Depende de: 0.1.

- [ ] 0.3 [infrastructure] Ayudas para avanzar el trabajo y sembrar stock.
  - Archivos: crea `services/api/test/support/work.ts` y amplía `services/api/test/support/harness.e2e-spec.ts`.
  - Hace:
    - `drainAll(app: INestApplication, maxRounds = 10_000): Promise<number>`: repite `const processed = await app.get(ProcessNextStockCommandUseCase).execute()` y `const delivered = await app.get(EventDispatcher).dispatchOnce(app.get<ClockPort>(CLOCK).now())` (la hora del reloj de la app, así funciona también con un `FakeClock` inyectado; `CLOCK` existe en `inventory.ports.ts` hasta la tarea 1.3, que actualiza este import) hasta una vuelta en la que `processed === null` y `delivered === false`. Si llega a `maxRounds`, lanza `new Error('drainAll no terminó')`. Devuelve la cantidad de vueltas. Una entrega reprogramada a futuro por un fallo no se toma.
    - `stockedVariant(app: INestApplication, onHand: number): Promise<string>`: crea la variante con `insertVariant(app.get(DataSource), { sku: <aleatorio>, productName: <aleatorio> })` (`services/api/test/inventory/inventory-sql.ts`), inserta `INSERT INTO stock_levels (variant_id, on_hand) VALUES ($1, $2)` y devuelve el id como texto.
    - La ayuda para llevar un pedido a `EXPIRED` necesita el barrido y la construye la tarea 6.5 (`expireNow`).
  - Pruebas: `harness.e2e-spec.ts`, caso «drainAll aplica la cola y entrega los eventos»:
    - arranca con `startApp({ beforeInit })` y un `beforeInit` que registra un suscriptor de prueba que guarda los tipos que recibe;
    - corre `resetCatalog(app)` y `stockedVariant(app, 0)`;
    - encola con `app.get(EnqueueStockCommandUseCase).execute(new EnqueueStockCommand(variantId, 'RECEIVE', 3, 'Prueba harness', 'u-1'))` y corre `drainAll(app)`;
    - el comando queda `APPLIED`, `stock_levels.on_hand` vale 3, el suscriptor recibió un `stock.applied` y `SELECT count(*) FROM event_deliveries WHERE status = 'pending'` vale 0.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/support/harness.e2e-spec.ts`; 2) el hook.
  - Depende de: 0.2.

- [ ] 0.4 [infrastructure] Suscriptor de prueba que falla y ayudas para mover entregas.
  - Archivos: amplía `services/api/test/support/events.ts` y `services/api/test/support/harness.e2e-spec.ts`.
  - Hace (design, Context «Soporte de pruebas»):
    - `failingSubscriber(name: string): EventSubscriber & { calls: number }`: un suscriptor con el nombre dado que lanza siempre. Con `startApp({ overrides: [{ token: <clase del suscriptor real>, useValue: failingSubscriber('<su nombre>') }], beforeInit: (app) => app.get(EventSubscriberRegistry).register(<ese objeto>) })` reemplaza al real, cuyo constructor ya no corre; así su entrega llega a «necesita revisión» tras 5 intentos.
    - `delayDeliveries(app, subscriber: string, ms: number)`: `UPDATE event_deliveries SET available_at = available_at + ($2 || ' milliseconds')::interval WHERE subscriber = $1 AND status = 'pending'`.
    - `releaseDeliveries(app, subscriber: string, at: Date)`: `UPDATE event_deliveries SET available_at = $2 WHERE subscriber = $1 AND status = 'pending'`.
    - `exhaustDeliveries(app, subscriber: string)`: llama a `dispatchOnce` con la hora de `CLOCK` adelantada 1 h por vuelta hasta que no queden entregas `pending` de ese suscriptor (requiere que el suscriptor falle).
  - Pruebas: en `harness.e2e-spec.ts`, con `failingSubscriber('prueba.falla')` registrado en `beforeInit`, un evento publicado y `exhaustDeliveries`: la entrega queda `needs_review` con 5 intentos y `calls` vale 5; `delayDeliveries` corre `available_at` y `drainAll` ya no la entrega.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/support/harness.e2e-spec.ts`; 2) el hook.
  - Depende de: 0.3.

## 1. Configuración y piezas compartidas

- [ ] 1.1 [shared] Variables nuevas del entorno.
  - Archivos: modifica `services/api/src/shared/infrastructure/config/env.schema.ts` (objeto `envSchema`) y `services/api/src/shared/infrastructure/config/env.schema.spec.ts` (constante `DEFAULTS` y casos nuevos).
  - Hace: agrega las 13 variables de D12, cada una con un comentario de una línea (un valor fuera de rango, no entero o de otro tipo impide arrancar y el error nombra la variable). Además, un `.superRefine` del objeto exige `ORDER_RESERVING_TIMEOUT_SECONDS < RESERVATION_TTL_SECONDS`; si no, agrega un error cuyo mensaje nombra las dos variables (D12):
    - `RESERVATION_TTL_SECONDS: z.coerce.number().int().min(1).max(86400).default(1800)`.
    - `RESERVATION_CONFIRM_HOLD_SECONDS: …min(60).max(3600).default(900)`.
    - `RESERVATION_SWEEPER: z.enum(['on', 'off']).default('on')`.
    - `RESERVATION_SWEEP_MS: …min(100).max(30000).default(15000)`.
    - `ORDER_MAX_PAIRS_PER_CUSTOMER: …min(1).max(20).default(2)`.
    - `ORDER_SETTLE_WAIT_MS: …min(0).max(15000).default(5000)`.
    - `ORDER_RESERVING_TIMEOUT_SECONDS: …min(5).max(3600).default(120)`.
    - `CART_MAX_LINES: …min(1).max(50).default(10)` y `CART_MAX_UNITS: …min(1).max(50).default(10)`.
    - `CART_TTL_SECONDS: …min(60).max(604800).default(86400)`.
    - `CART_ISSUE_LIMIT: …min(1).max(1000).default(20)` y `CART_ISSUE_WINDOW_SECONDS: …min(1).max(86400).default(600)`.
    - `TRUST_PROXY: z.string().min(1).default('loopback')`. Su interpretación y la validación de la lista las agrega la tarea 1.2.
  - Pruebas: en `env.schema.spec.ts`, `DEFAULTS` suma las 13 con sus valores por defecto: el caso existente compara el objeto entero con `toEqual` y falla si falta una. Casos nuevos: `RESERVATION_SWEEP_MS` de 30001 y de 99 se rechazan y 30000 y 100 se aceptan; `ORDER_SETTLE_WAIT_MS` de 0 se acepta y de 15001 se rechaza; `RESERVATION_TTL_SECONDS` de 0 se rechaza; `RESERVATION_SWEEPER` de `'x'` se rechaza; `RESERVATION_SWEEP_MS` de `'150.5'` se rechaza (no entero); `ORDER_RESERVING_TIMEOUT_SECONDS: '1800'` con el TTL por defecto (1800) se rechaza y `'1799'` se acepta. En `test/config.e2e-spec.ts` (cada variable en la lista `KEYS` que restaura `snapshotEnv`), un `it.each` por valor: `compileConfig()` rechaza con un error cuyo texto contiene el nombre de la variable. SR «Out-of-range reservation settings stop the start» (`RESERVATION_TTL_SECONDS` 0 y 86401, `RESERVATION_CONFIRM_HOLD_SECONDS` 59 y 3601, `RESERVATION_SWEEP_MS` 99 y 30001, `RESERVATION_SWEEPER` `x`), OL «Out-of-range order settings stop the start» (`ORDER_MAX_PAIRS_PER_CUSTOMER` 0 y 21, `ORDER_SETTLE_WAIT_MS` -1 y 15001, `ORDER_RESERVING_TIMEOUT_SECONDS` 4 y 3601) y CC «Out-of-range cart settings stop the start» (los límites de las cinco `CART_*`), comprobando los valores que nombre cada escenario en su spec.
  - Verifica: 1) `pnpm --dir services/api test src/shared/infrastructure/config/env.schema.spec.ts`; 2) `pnpm --dir services/api test:e2e test/config.e2e-spec.ts`; 3) el hook.
  - Depende de: ninguna.

- [ ] 1.2 [shared] `configureHttp` compartida entre `main.ts` y las pruebas, con `TRUST_PROXY`.
  - Archivos: crea `services/api/src/shared/infrastructure/http/configure-http.ts`, `services/api/src/shared/infrastructure/http/configure-http.spec.ts` y `services/api/test/shared/configure-http.e2e-spec.ts`. Modifica `services/api/src/main.ts` (función `bootstrap`, líneas 7-12) y `services/api/test/support/http.ts` (función `startApp`).
  - Hace (D9 «IP de la clienta»):
    - `parseTrustProxy(raw: string): boolean | number | string[]`: si es un entero (`/^\d+$/`), el número de saltos; `'true'` y `'false'`, el booleano; cualquier otro valor, la lista separada por comas y recortada (incluye nombres de Express como `loopback`). Una lista vacía o con una entrada que no es dirección IP (`net.isIP`), subred (`dirección/prefijo`) ni nombre de Express (`loopback`, `linklocal`, `uniquelocal`) lanza. En `env.schema.ts`, `TRUST_PROXY` suma un `.refine` que usa `parseTrustProxy`, así ese valor impide arrancar (D9 y D12).
    - `configureHttp(app: NestExpressApplication, config: ConfigService<Env, true>): void` hace `app.set('trust proxy', parseTrustProxy(config.get('TRUST_PROXY', { infer: true })))`. Además registra con `app.use` un middleware: si la petición trae `x-forwarded-for` y `app.getHttpAdapter().getInstance().get('trust proxy fn')(req.socket.remoteAddress, 0)` es falso, escribe un `Logger.warn` una sola vez por app: la bandera vive en el cierre del middleware que crea cada llamada a `configureHttp`, no en el módulo, para que el orden de las pruebas no la consuma.
    - `main.ts` crea la app con `NestFactory.create<NestExpressApplication>(AppModule)` y llama a `configureHttp(app, config)` antes de `setupDocs` y de `listen`.
    - `startApp` crea la app con `createNestApplication<NestExpressApplication>()` y llama a `configureHttp(app, app.get(ConfigService))` antes de `beforeInit`.
  - Pruebas:
    - CC «Invalid TRUST_PROXY stops the start», en `test/config.e2e-spec.ts` con `compileConfig()`: `no-es-una-direccion` y `,` rechazan con un error que nombra `TRUST_PROXY`.
    - `configure-http.spec.ts`: `' , '` y `'loopback, nada'` lanzan; `'2'` da `2`; `'true'` da `true`; `'false'` da `false`; `'loopback'` da `['loopback']`; `'10.0.0.1, 10.0.0.0/8'` da `['10.0.0.1', '10.0.0.0/8']`.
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
    - Crea `services/api/src/shared/infrastructure/clock/sleep.ts` (`export type Sleep = (ms: number) => Promise<void>`, `export const SLEEP = Symbol('Sleep')` y `sleep`, con `setTimeout` de `node:timers/promises`) y `services/api/src/shared/testing/fake-sleep.ts` (`FakeSleep`: una función `Sleep` que avanza el `FakeClock` en `ms`, resuelve enseguida y guarda cada pausa en `pauses: number[]`). `ClockModule` registra además `{ provide: SLEEP, useValue: sleep }` y lo exporta (D7 «La ayuda de espera `SLEEP`»; no es un puerto y no lleva contrato).
    - Borra `services/api/src/inventory/infrastructure/clock/system-clock.ts`, `FakeClock` de `src/inventory/testing/fakes.ts` y `ClockPort`/`CLOCK` de `inventory.ports.ts`. La línea 1 de `src/inventory/testing/fakes.ts` (`import type { ClockPort, VariantLookupPort } from '../application/ports/inventory.ports.js'`) queda solo con `VariantLookupPort`. `test/support/work.ts` (tarea 0.3) pasa a importar `CLOCK` y `ClockPort` de `shared`.
    - Cambia los imports en `src/inventory/application/use-cases/`: `create-movement-type.use-case.ts:17`, `enqueue-stock-command.use-case.ts:33-34`, `get-queue-status.use-case.ts:12`, `process-next-stock-command.use-case.ts:6-7`, `review-event-deliveries.use-cases.ts:9`, `enqueue-with-type.spec.ts:4`, `inventory.use-cases.spec.ts:10` y `movement-types.use-cases.spec.ts:7`.
    - En `src/inventory/inventory.module.ts`: quita `{ provide: CLOCK, useClass: SystemClock }` (línea 74) y `CLOCK` de `exports` (línea 86), y agrega `imports: [ClockModule]`. Nadie fuera de `inventory` importa `CLOCK` hoy.
  - Hace: un solo `ClockPort`, un solo `SystemClock` y un solo `FakeClock`, que usan `inventory` y `orders` («Puertos nuevos y firmas», último punto; Ubicación, `shared`). `clockContract(label, make)`, donde `make` devuelve `{ clock: ClockPort; pass(ms: number): Promise<void> }`.
  - Pruebas: `clock.spec.ts` corre `clockContract` contra `FakeClock` (con `pass` igual a `advance`) y contra `SystemClock` (con `pass` igual a una espera real de `ms`). Casos del contrato: «dos lecturas seguidas nunca retroceden» y «tras `pass(20)` la hora avanzó al menos 20 ms». Caso solo del fake: «sin `advance` la hora no cambia» (tabla «Pruebas de contrato por puerto», fila `ClockPort`). En el mismo spec: `FakeSleep(clock)(500)` adelanta el reloj 500 ms y deja `pauses` en `[500]`.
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
      - `CK_stock_commands_holder`: `CHECK (("holder_ref" IS NOT NULL) = ("type" IN ('RESERVE','SELL')) AND ("line_no" IS NOT NULL) = ("type" IN ('RESERVE','SELL')))`: no nulos en `RESERVE` y `SELL`, nulos en los demás (D2 «Esquema»).
      - `CK_stock_commands_type_code`: `CHECK (("type_code" IS NULL) = ("type" IN ('RESERVE','RELEASE','EXPIRE')))`.
      - `CREATE INDEX "IDX_stock_commands_reservation" ON "stock_commands" ("reservation_id")`.
    - `stock_reservations`:
      - Columnas: `id uuid` (`PK_stock_reservations`); `variant_id uuid NOT NULL` con `FK_stock_reservations_variant` a `product_variants(id)` `ON DELETE RESTRICT`; `holder_ref character varying(64)`; `line_no smallint`; `units integer NOT NULL` con `CK_stock_reservations_units CHECK ("units" >= 0)`; `status character varying(10) NOT NULL` con `CK_stock_reservations_status CHECK ("status" IN ('ACTIVE','FROZEN','SOLD','RELEASED','EXPIRED','REJECTED'))`; `reject_reason character varying(20)` (nulo) con `CK_stock_reservations_reject_reason CHECK ("reject_reason" IS NULL OR "reject_reason" IN ('INSUFFICIENT_STOCK','LINE_ALREADY_HELD','PROCESSING_FAILED'))`; `sale_failed boolean NOT NULL DEFAULT false`; `expire_attempts smallint NOT NULL DEFAULT 0` con `CK_stock_reservations_expire_attempts CHECK ("expire_attempts" >= 0)`; `expire_retry_at timestamptz` (nulo; D4 «Estado del vencimiento en la fila»); `expires_at`, `frozen_until` y `resolved_at` (`timestamptz`, nulos); `created_at` y `updated_at` (`timestamptz NOT NULL DEFAULT now()`).
      - CHECK de coherencia: `CK_stock_reservations_rejected CHECK (("reject_reason" IS NOT NULL) = ("status" = 'REJECTED'))`, `CK_stock_reservations_active CHECK ("status" <> 'ACTIVE' OR "expires_at" IS NOT NULL)`, `CK_stock_reservations_frozen CHECK ("status" <> 'FROZEN' OR "frozen_until" IS NOT NULL)` y `CK_stock_reservations_holder CHECK (("holder_ref" IS NOT NULL AND "line_no" IS NOT NULL) OR ("status" = 'RELEASED' AND "units" = 0))`.
      - Índices: `IDX_stock_reservations_due_active ("expires_at") WHERE "status" = 'ACTIVE'`, `IDX_stock_reservations_due_frozen ("frozen_until") WHERE "status" = 'FROZEN'`, `IDX_stock_reservations_holder ("holder_ref")` y el único `UQ_stock_reservations_line ("holder_ref", "line_no") WHERE "status" IN ('ACTIVE','FROZEN','SOLD')`.
    - `down`: primero `SELECT count(*)::int AS n FROM stock_commands WHERE type IN ('RESERVE','RELEASE','EXPIRE','SELL')`. Si `n > 0`, lanza `new Error(\`No se puede deshacer AddStockReservations: hay ${n} comandos de reserva\`)`. Si no, borra `stock_reservations`, el índice, los tres CHECK nuevos y las tres columnas; vuelve a `type_code SET NOT NULL`; y restaura `CK_stock_commands_type` con `('RECEIVE','WITHDRAW','ADJUST')` (texto de `1794400000003-CreateStockCommands.ts:26`).
  - Pruebas: `reservation-migrations.e2e-spec.ts`, con `newDataSource`, `undoUntil` y `restoreMigrations` de `test/inventory/legacy-migrations.ts`, `insertVariant` de `test/inventory/inventory-sql.ts` y `restoreMigrations` en `afterAll`. Una ayuda local `insertCommand(db, overrides)` inserta en `stock_commands` con todas las columnas obligatorias. Casos:
    - «los comandos anteriores quedan iguales»: `undoUntil(db, 'AddStockReservations1794900000001')`, `legacyPair(db, variant, ['RECEIVE', 4], true)`, foto de `SELECT id, type, type_code, quantity, status FROM stock_commands`, `restoreMigrations` y la misma foto.
    - «un RESERVE sin reservation_id se rechaza»: el error menciona `CK_stock_commands_reservation`.
    - «titular y línea» (SR «Reservation command without holder or line», en la base): un `RESERVE` sin titular, un `RESERVE` sin línea, un `SELL` sin titular y un `SELL` sin línea se rechazan con `CK_stock_commands_holder`; un `RELEASE` con `holder_ref` y sin `line_no` también se rechaza, y un `RELEASE` con los dos nulos se acepta.
    - «type_code nulo solo en RESERVE, RELEASE y EXPIRE»: un `RECEIVE` sin `type_code` y un `RESERVE` con `type_code = 'SALE'` se rechazan con `CK_stock_commands_type_code`; un `SELL` con `'SALE'` se acepta.
    - «coherencia de stock_reservations»: una `REJECTED` sin `reject_reason` y una `ACTIVE` con `reject_reason` se rechazan; `sale_failed` vale `false` por defecto; una `ACTIVE` sin `expires_at` se rechaza; una `ACTIVE` sin `holder_ref` se rechaza; una `RELEASED` con 0 unidades y sin titular se acepta; dos `ACTIVE` con el mismo `(holder_ref, line_no)` se rechazan con `UQ_stock_reservations_line`.
    - «el down se niega con un comando de reserva y restaura sin ellos»: con un `RESERVE` válido, `undoUntil(db, 'AddStockReservations1794900000001')` falla con `/1 comandos de reserva/`; tras borrarlo, deshace, y `information_schema.columns` dice `is_nullable = 'NO'` para `stock_commands.type_code`.
    - `test/inventory/stock-migrations.e2e-spec.ts` deshace migraciones en su primer caso antes de vaciar nada, y en la corrida completa otras e2e dejan comandos de reserva, con los que este `down` se niega. Se modifica su `beforeAll` (línea 13) para llamar a `truncateAll(db)` después de `newDataSource()`, y lo mismo en `reservation-migrations.e2e-spec.ts` y, en la tarea 2.2, en `order-migrations.e2e-spec.ts`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/inventory/reservation-migrations.e2e-spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/stock-migrations.e2e-spec.ts` (deshace por encima de esta migración); 3) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts`; 4) la suite completa `pnpm --dir services/api test:e2e`, para comprobar que `stock-migrations` pasa también después de las demás; 5) el hook.
  - Depende de: ninguna.

- [ ] 2.2 [infrastructure] Migraciones de clientas, pedidos y carritos, y tablas que vacían las pruebas.
  - Archivos: crea `services/api/src/shared/infrastructure/database/migrations/1794900000002-CreateCustomers.ts` (`CreateCustomers1794900000002`), `services/api/src/shared/infrastructure/database/migrations/1794900000003-CreateOrders.ts` (`CreateOrders1794900000003`) y `services/api/test/orders/order-migrations.e2e-spec.ts`. Modifica `services/api/test/support/http.ts` (arreglo `CATALOG_TABLES`, línea 59) y amplía `services/api/test/support/harness.e2e-spec.ts`.
  - Hace (D12 puntos 2 y 3), con `import type` en la primera línea:
    - `customers`:
      - Columnas: `id uuid` (PK); `phone character varying(16) NOT NULL` (`UQ_customers_phone`); `name character varying(80)` (nulo); `created_at` y `updated_at` (`timestamptz NOT NULL DEFAULT now()`).
    - `orders`:
      - Identidad, clienta y origen: `id uuid` (PK); `number bigint GENERATED ALWAYS AS IDENTITY` (`UQ_orders_number`); `customer_id uuid NOT NULL` con FK a `customers(id)` `ON DELETE RESTRICT`; `source varchar(5) NOT NULL CHECK (IN ('AGENT','STAFF'))`.
      - Estado y entrega: `status varchar(10) NOT NULL CHECK (IN ('RESERVING','RESERVED','CONFIRMING','PAID','CANCELLED','EXPIRED','REJECTED'))`; `delivery_mode varchar(8) NOT NULL CHECK (IN ('DELIVERY','PICKUP'))`; `ref varchar(32)` con `CHECK ("ref" IS NULL OR "ref" ~ '^[a-z0-9_-]{1,32}$')`; `recipient_name varchar(80)`.
      - Intento y pago: `attempt smallint NOT NULL CHECK (>= 1)`; `status_since timestamptz NOT NULL` (cada cambio de estado lo fija, D6 «Tabla de conciliación»); `payment_claimed_at timestamptz`; `payment_claimed_by uuid`; `paid_at timestamptz`.
      - Motivos: `reject_reason varchar(30)` con `CHECK (IS NULL OR IN ('INSUFFICIENT_STOCK','PROCESSING_FAILED','LINE_ALREADY_HELD'))`; `expire_reason varchar(30)` con `CHECK (IS NULL OR IN ('TTL','SALE_NOT_APPLIED','LATE_PAYMENT_NO_STOCK','STOCK_PROCESSING_FAILED','RESERVING_TIMEOUT'))`; `attention_reason varchar(30)` con `CHECK (IS NULL OR IN ('PAYMENT_TO_CONFIRM','LATE_PAYMENT_NO_STOCK','SALE_NOT_APPLIED','STOCK_PROCESSING_FAILED','RESERVING_TIMEOUT','EXPIRED_WITH_PAYMENT','SALE_AFTER_CLOSE','CANCELLED_WITH_PAYMENT','PAYMENT_ON_CLOSED_ORDER'))`.
      - Origen del pedido e idempotencia: `cart_code char(8)`; `created_by uuid` (nulo si lo creó el agente, D11); `idempotency_key varchar(64) NOT NULL` (`UQ_orders_idempotency`, D8: clave obligatoria); `request_hash char(64) NOT NULL`.
      - Fechas: `created_at` y `updated_at`.
      - Índices: `IDX_orders_customer_status ("customer_id", "status")` y `IDX_orders_reconcile ("id") WHERE "status" <> 'PAID'`, para el recorrido de la conciliación periódica (D12).
    - `order_lines`:
      - Columnas: `order_id uuid NOT NULL` con FK a `orders(id)`; `line_no smallint NOT NULL CHECK (>= 1)`; `variant_id uuid NOT NULL` con FK a `product_variants(id)` `ON DELETE RESTRICT`; `units integer NOT NULL CHECK (> 0)`; `price_cents integer NOT NULL CHECK (> 0)`; `sku citext NOT NULL` (mismo tipo que `product_variants.sku`); `reservation_id uuid NOT NULL` (`UQ_order_lines_reservation`); `reservation_status varchar(10) NOT NULL CHECK (IN ('REQUESTED','ACTIVE','SOLD','RELEASED','EXPIRED','REJECTED'))`; `reject_reason varchar(20)` (nulo) con `CHECK (IS NULL OR IN ('INSUFFICIENT_STOCK','LINE_ALREADY_HELD','PROCESSING_FAILED'))`.
      - PK `(order_id, line_no)`.
    - `carts`:
      - Columnas: `code char(8)` (PK); `lines jsonb NOT NULL`; `ref varchar(32)` con el mismo CHECK que `orders.ref`; `expires_at timestamptz NOT NULL`; `consumed_at timestamptz`; `order_id uuid` sin FK (D12 explica por qué: el código se consume antes de insertar el pedido); `created_at timestamptz NOT NULL DEFAULT now()`.
      - Índice `IDX_carts_expires ("expires_at")`.
    - `down`: borra en orden inverso.
    - `order-migrations.e2e-spec.ts` llama a `truncateAll(db)` en su `beforeAll`, antes de deshacer nada (ver tarea 2.1).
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
    - Propiedades: `{ id: ReservationId; holderRef: HolderRef | null; lineNo: number | null; variantId: VariantId; units: number; status: ReservationStatus; rejectReason: 'INSUFFICIENT_STOCK' | 'LINE_ALREADY_HELD' | 'PROCESSING_FAILED' | null; saleFailed: boolean; expireAttempts: number; expireRetryAt: Date | null; expiresAt: Date | null; frozenUntil: Date | null; createdAt: Date; updatedAt: Date; resolvedAt: Date | null }` (D2 «La fila de la reserva»).
    - Fábricas:
      - `static restore(props)`.
      - `static activate(input: { id; holderRef; lineNo; variantId; units }, now, ttlSeconds)`: `ACTIVE`, con `expiresAt = now + ttlSeconds * 1000`.
      - `static rejected(input, reason, now)`: `REJECTED`, con `rejectReason = reason` y `resolvedAt = now`.
      - `markSaleFailed(now)`: fija `saleFailed = true` (lo usa `failed()` en la tarea 5.11).
      - `static preClosed(id, variantId, now)`: `RELEASED`, con 0 unidades, `holderRef` y `lineNo` nulos y `resolvedAt = now` (cierre previo, D2).
    - Lecturas: `get isLive` (`ACTIVE` o `FROZEN`); `dueAt(): Date | null` (`expiresAt` si está `ACTIVE`, `frozenUntil` si está `FROZEN`, si no `null`); `isDue(now)` (`dueAt() <= now`); `canFreeze(now)` (`ACTIVE` con `expiresAt > now`, o `FROZEN` con `frozenUntil > now`).
    - Cambios:
      - `freeze(now, holdSeconds)`: desde `ACTIVE` pasa a `FROZEN` con `frozenUntil = now + holdSeconds * 1000`; desde `FROZEN` no cambia nada. En los dos casos pone `expireAttempts = 0` y `expireRetryAt = null` (D3). Lanza `IllegalReservationTransitionError` si `!canFreeze(now)`.
      - `deferExpiry(generation: number, resolvedAt: Date)`: pone `expireAttempts = generation + 1` y `expireRetryAt = resolvedAt` si `generation + 1 <= 3`, o `resolvedAt + 600 s` desde la 4 (D4 «Estado del vencimiento en la fila»). `retryAfterEnqueueError(now)`: `expireRetryAt = now + 600 s` (D4 punto 2).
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
      - `release({ reservationId, variantId, units }, now)`: sin titular ni línea; clave `RELEASE:<reserva>`, motivo `Liberación de reserva`, operador `system:orders`, `typeCode` nulo.
      - `expire({ reservationId, variantId, units, dueAt, generation }, now)`: clave `EXPIRE:<reserva>:<dueAt.getTime()>`, más `:<generation>` si `generation > 0`. Motivo `Vencimiento de reserva`, operador `system:sweeper`, `typeCode` nulo.
      - `sell({ reservationId, holderRef, lineNo, variantId, units, orderNumber, confirmedBy }, now)`: lleva titular y línea (D2 «Esquema»); clave `SELL:<reserva>`, motivo `Venta pedido ${orderNumber}`, operador `confirmedBy`, `typeCode = TypeCode.of('SALE')`.
    - `requestHash`: `sha256` hexadecimal de `JSON.stringify([clave, unidades, idVariante])`.
    - `static restore(props)`, `snapshot`, `reject(reason, now)`, `apply(movementId: MovementId | null, now)` y `scheduleRetry(attempts, retryAt)`, con el mismo orden de argumentos y la misma máquina `PENDING → APPLIED | REJECTED` que `StockCommand` (`stock-command.entity.ts:85-100`).
  - Pruebas: `reservation-command.entity.spec.ts`: SCQ «Key shapes» (las cuatro claves, y las generaciones 0 y 1 de un `EXPIRE` que vence en el epoch 1767225600000); un `expire` con `generation` 999999 da una clave de 64 caracteres que `IdempotencyKey.of` acepta (D2: 7 + 36 + 13 + 2 + 6); los motivos y operadores exactos; `typeCode` nulo en `reserve`, `release` y `expire` y `SALE` en `sell` (parte de dominio de SCQ «Reservation commands and the type»); la misma entrada da el mismo `requestHash` y otras unidades dan otro; `apply` desde `REJECTED` lanza `IllegalCommandTransitionError`.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/domain/entities/reservation-command.entity.spec.ts`; 2) el hook.
  - Depende de: 4.1.

- [ ] 4.4 [domain] Eventos de reserva.
  - Archivos: crea `services/api/src/inventory/domain/events/reservation-events.ts` y `services/api/src/inventory/domain/events/reservation-events.spec.ts`.
  - Hace (D2 «Eventos de reserva»; Ubicación, `inventory` *domain*):
    - Constantes de tipo: `RESERVATION_ACTIVATED = 'reservation.activated'`, `RESERVATION_REJECTED = 'reservation.rejected'`, `RESERVATION_RELEASED = 'reservation.released'`, `RESERVATION_EXPIRED = 'reservation.expired'`, `RESERVATION_SOLD = 'reservation.sold'` y `RESERVATION_SALE_REJECTED = 'reservation.sale_rejected'`, con la unión `ReservationEventType`.
    - Payload: `ReservationEventPayload { reservationId: string; holderRef: string | null; lineNo: number | null; variantId: string; units: number; status: ReservationStatus | null; availableAfter: number; reason: RejectReason | null; occurredAt: string }`.
    - Una clase base `ReservationEvent` con `type`, `aggregateId` (el id de la reserva), `occurredAt` y `toPayload()`. Seis subclases (`ReservationActivated`, `ReservationRejected`, `ReservationReleased`, `ReservationExpired`, `ReservationSold` y `ReservationSaleRejected`), cada una con `static of(input: { reservationId; holderRef; lineNo; variantId; units; status }, availableAfter: number, occurredAt: Date, reason: RejectReason | null = null)`.
    - `status` es `null` solo en un `reservation.sale_rejected` de un `SELL` sin fila, que lleva el titular y la línea del comando (D2 «Eventos de reserva»).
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
      - `RESERVE` sin fila, línea libre y `u > disponible`: `INSERT` `REJECTED` con `rejectReason` `INSUFFICIENT_STOCK`, comando `REJECTED` `INSUFFICIENT_STOCK`, `reservation.rejected`.
      - `RESERVE` sin fila y `lineHeld`: `INSERT` `REJECTED` con `rejectReason` `LINE_ALREADY_HELD`, comando `REJECTED` `LINE_ALREADY_HELD`, `reservation.rejected`. La línea ocupada se mira antes que el stock.
      - `RELEASE`, `EXPIRE` y `SELL` usan `u = reservation.units` (las unidades de la fila), nunca las del comando (D2 «Columnas obligatorias compartidas»); solo `RESERVE` usa las del comando.
      - `RESERVE` con fila: `NONE`, `REJECTED` `NOT_APPLICABLE`, sin evento.
      - `RELEASE` sobre `ACTIVE` o `FROZEN`: `UPDATE` a `RELEASED`, `reservedDelta = -u`, `APPLIED`, `reservation.released`.
      - `RELEASE` sin fila: `INSERT` `preClosed`, `APPLIED`, sin evento.
      - `RELEASE` sobre un final: `NONE`, `NOT_APPLICABLE`, sin evento.
      - `EXPIRE` sobre una viva que ya vence (`isDue(now)`): `UPDATE` a `EXPIRED`, `-u`, `APPLIED`, `reservation.expired`.
      - `EXPIRE` sobre una viva que no vence: `NONE`, `NOT_DUE`, sin evento.
      - `EXPIRE` sobre un final o sin fila: `NONE`, `NOT_APPLICABLE`, sin evento.
      - `SELL` sobre `ACTIVE` o `FROZEN`, aunque haya vencido: `UPDATE` a `SOLD`, `reservedDelta = -u`, `onHandDelta = -u`, `APPLIED`, `reservation.sold`. El adaptador escribe el movimiento y `stock.applied` porque `onHandDelta ≠ 0`.
      - `SELL` sobre `SOLD`: `NONE`, `NOT_APPLICABLE`, sin evento.
      - `SELL` sobre `RELEASED`, `EXPIRED`, `REJECTED` o sin fila: `NONE`, `NOT_APPLICABLE`, `reservation.sale_rejected` (sin fila: con el titular y la línea del comando y `status: null`).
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
      - `DueReservation { reservationId: string; variantId: string; units: number; dueAt: Date; generation: number }` («Puertos nuevos y firmas»).
      - `HolderReservationRow { reservationId: string; lineNo: number; status: ReservationStatus; rejectReason: string | null; expiresAt: Date | null; frozenUntil: Date | null; saleFailed: boolean }`, las columnas de `ReservationSnapshot` (D3).
      - `interface StockReservationsRepository { findDue(now: Date, limit: number): Promise<DueReservation[]>; freezeAll(holderRef: string, reservationIds: string[], now: Date, holdSeconds: number): Promise<boolean>; findByHolder(holderRef: string): Promise<HolderReservationRow[]>; overdueCount(now: Date): Promise<number>; deferExpiry(reservationId: string, until: Date): Promise<void> }`.
      - `STOCK_RESERVATIONS_REPOSITORY = Symbol('StockReservationsRepository')`. No se exporta fuera de `inventory` («Puertos nuevos y firmas»).
    - `reservation-commands.repository.port.ts`: `interface ReservationCommandsRepository { enqueueAll(commands: ReservationCommand[]): Promise<number> }` (cuántos creó; una clave que ya existía no cuenta) y `RESERVATION_COMMANDS_REPOSITORY`.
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
    - Si no inserta, lee `SELECT type, request_hash FROM stock_commands WHERE idempotency_key = $1`. Si el tipo no es de reserva, o si `request_hash.trim()` difiere, lanza `IdempotencyConflictError` y la transacción entera se deshace. Si no, la omite: es una repetición y no cuenta.
    - Devuelve cuántos comandos creó («Puertos nuevos y firmas»).
    - El fake hace lo mismo sobre el almacén en memoria: revisa todo el lote antes de guardar nada y busca la clave en `store.commands` y en `store.reservationCommands`.
  - Pruebas: `reservationCommandsRepositoryContract(label, make)`. El mundo es `{ commands: ReservationCommandsRepository; movements: StockCommandsRepository; newVariant(): Promise<VariantId>; pendingOf(variantId): Promise<{ type: string; key: string | null }[]> }`; `pendingOf` lista los `PENDING` de los dos grupos por `seq`: en el fake, desde el almacén; en Postgres, con `SELECT type, idempotency_key AS key FROM stock_commands WHERE variant_id = $1 AND status = 'PENDING' ORDER BY seq`. Casos:
    - SCQ «Same reservation requested twice»: dos `enqueueAll` del mismo `RESERVE` dejan uno solo.
    - «un lote conserva el orden recibido»: `RELEASE` y después `RESERVE`.
    - «orden con los comandos de movimiento»: `RECEIVE` (con `movements.enqueue`), un `RESERVE` y un `WITHDRAW` quedan en ese orden.
    - «conflicto entre grupos»: una salida con la clave `RESERVE:<id>` y después `enqueueAll([release nuevo, ese reserve])` lanzan `IdempotencyConflictError`, y el `RELEASE` no queda.
    - «misma clave con otro contenido»: lanza conflicto.
    - «cuenta los creados sin las claves repetidas»: un lote de 3 con 1 ya existente devuelve 2.
    - «titular y línea obligatorios en RESERVE y SELL», solo en `typeorm-inventory.e2e-spec.ts`: un `INSERT` directo de un `SELL` sin `holder_ref` falla por `CK_stock_commands_holder`.
    - SCQ «Reservation commands and the type», solo en `typeorm-inventory.e2e-spec.ts`: tras encolar un `RESERVE` y un `SELL`, `type_code` es nulo y `'SALE'`.
    - PC «Change the SKU of a variant with reservations», en `catalog-api.e2e-spec.ts` con el patrón de los casos de SKU que ya tiene: una variante sin movimientos y con un `RESERVE` encolado (`app.get(RESERVATION_COMMANDS_REPOSITORY).enqueueAll(...)`) rechaza el cambio de SKU con 409.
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

- [ ] 5.3 [infrastructure] `StockReservationsRepository`: congelar y leer por titular.
  - Archivos: crea `services/api/src/inventory/infrastructure/persistence/typeorm-stock-reservations.repository.ts`, `services/api/src/inventory/testing/in-memory-stock-reservations.ts` (clase `InMemoryStockReservations`, sobre `InMemoryStockStore.reservations`) y `services/api/src/inventory/testing/stock-reservations-repository.contract.ts` (`stockReservationsRepositoryContract`). Modifica `inventory.rows.ts` (suma `ReservationRow` y `toReservation(row)`), `services/api/test/inventory/inventory-sql.ts` (suma `insertReservation(db, reservation: StockReservation)`), `in-memory-stock.spec.ts`, `typeorm-inventory.e2e-spec.ts` e `inventory.module.ts` (provider `{ provide: STOCK_RESERVATIONS_REPOSITORY, useClass: TypeOrmStockReservationsRepository }`, sin agregarlo a `exports`: `orders` usa los casos de uso de la tarea 6.7).
  - Hace (D3 «Congelar», «Todas o ninguna» y `listByHolder`):
    - `freezeAll(holderRef, ids, now, holdSeconds)`, en una transacción:
      - Con lista vacía devuelve `true` sin tocar nada. Quita los ids repetidos y corre `SELECT id, status, expires_at, frozen_until FROM stock_reservations WHERE id = ANY($1::uuid[]) AND holder_ref = $2 ORDER BY id FOR UPDATE`.
      - Devuelve `false` sin cambiar nada si faltan filas (sin fila o de otro titular) o si alguna no cumple «`ACTIVE` con `expires_at > now`» ni «`FROZEN` con `frozen_until > now`».
      - Si todas cumplen, corre `UPDATE stock_reservations SET status = 'FROZEN', frozen_until = $2, updated_at = $3 WHERE id = ANY($1::uuid[]) AND status = 'ACTIVE'`, con `frozen_until = now + holdSeconds`; para todas las pedidas pone `expire_attempts = 0` y `expire_retry_at = NULL` (D3); devuelve `true`. El plazo de una `FROZEN` vigente no se toca.
    - `findByHolder(holderRef)`: `SELECT id, line_no, status, reject_reason, expires_at, frozen_until, sale_failed FROM stock_reservations WHERE holder_ref = $1 ORDER BY line_no, created_at`, por el índice `IDX_stock_reservations_holder`. La fila de un cierre previo no tiene titular y no aparece (D3).
    - `findDue` y `overdueCount` lanzan `new Error('no implementado: tarea 5.4')`, en el adaptador y en el fake, hasta la tarea 5.4.
    - El fake usa `StockReservation.canFreeze` y `freeze`.
  - Pruebas: `stockReservationsRepositoryContract(label, make)`. El mundo es `{ reservations: StockReservationsRepository; commands: ReservationCommandsRepository; newVariant(): Promise<VariantId>; seed(reservation: StockReservation): Promise<void> }`; en Postgres, `seed` usa `insertReservation`. Casos:
    - SR «Two reservations held for the sale»: dos `ACTIVE` quedan `FROZEN` con el mismo `frozenUntil`, 900 s después.
    - SR «One of two reservations already overdue»: devuelve `false` y ninguna cambia.
    - SR «Freezing again keeps the hold»: `true` y `frozenUntil` igual.
    - SR «Frozen reservation past its hold»: `false`.
    - SR «Freezing with a foreign, missing or ended reservation»: un id de otro titular, uno sin fila, una `SOLD` y una `RELEASED` dan `false` y ninguna cambia.
    - SR «Repeated ids»: el mismo id dos veces congela una vez y da `true`.
    - SR «Empty list»: `freezeAll` con `[]` da `true` y nada cambia.
    - «congelar pone expire_attempts en 0 y expire_retry_at en nulo».
    - SR «Holder read»: `findByHolder` devuelve las reservas vigentes y de intentos anteriores con línea, estado, motivo de rechazo, vencimientos y `saleFailed`, sin la fila de un cierre previo.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts`; 3) el hook.
  - Depende de: 5.1.

- [ ] 5.4 [infrastructure] `StockReservationsRepository`: vencidas (`findDue` y `deferExpiry`).
  - Archivos: modifica `typeorm-stock-reservations.repository.ts`, `in-memory-stock-reservations.ts`, `stock-reservations-repository.contract.ts` y sus dos fábricas.
  - Hace (D4 «Generaciones», «Estado del vencimiento en la fila» y punto 1; «Puertos nuevos y firmas»):
    - `findDue(now, limit)`: `SELECT id, variant_id, units, CASE status WHEN 'ACTIVE' THEN expires_at ELSE frozen_until END AS due_at, expire_attempts AS generation FROM stock_reservations r WHERE ((status = 'ACTIVE' AND expires_at <= $1) OR (status = 'FROZEN' AND frozen_until <= $1)) AND (expire_retry_at IS NULL OR expire_retry_at <= $1) AND NOT EXISTS (SELECT 1 FROM stock_commands c WHERE c.reservation_id = r.id AND c.type = 'EXPIRE' AND c.status = 'PENDING') ORDER BY due_at LIMIT $2`. No lee claves.
    - `deferExpiry(reservationId, until)`: `UPDATE stock_reservations SET expire_retry_at = $2, updated_at = now() WHERE id = $1`.
    - En `findDue` el fake usa las mismas columnas en memoria; `overdueCount` sigue lanzando hasta la tarea 5.5.
    - El mundo del contrato suma `rejectCommand(key, reason, at)` (en Postgres, `UPDATE stock_commands SET status = 'REJECTED', reject_reason = $2, resolved_at = $3 WHERE idempotency_key = $1`) y `setExpiryState(reservationId, attempts, retryAt)` (en Postgres, un `UPDATE` de las dos columnas).
  - Pruebas: SR «Sweep in order of due time» (150 vencidas, `limit` 100: las 100 primeras); «salta las que tienen un EXPIRE pendiente»; «una FROZEN vence por frozen_until»; «devuelve generation = expire_attempts»; SR «The ten-minute wait is exact» en la parte de repositorio (con `expire_retry_at` a 600 s del resultado: a los 599 s no aparece y a los 600 s sí); «deferExpiry la aparta hasta esa hora»; parte de repositorio de SR «Reservations waiting after a failure do not block the sweep».
  - Verifica: 1) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts`; 3) el hook.
  - Depende de: 5.3.

- [ ] 5.5 [infrastructure] `StockReservationsRepository`: retenidas (`overdueCount`).
  - Archivos: modifica `typeorm-stock-reservations.repository.ts`, `in-memory-stock-reservations.ts` y `stock-reservations-repository.contract.ts`.
  - Hace (D4 «Vigilancia»): `overdueCount(now)` cuenta las reservas distintas `ACTIVE` o `FROZEN` con vencimiento `<= now - 60 s`, o con un `RELEASE` `REJECTED` con `PROCESSING_FAILED`.
  - Pruebas: «vencida hace 60 s cuenta y hace 59 s no»; parte de repositorio de SR «Release that exhausted its retries».
  - Verifica: 1) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts`; 3) el hook.
  - Depende de: 5.4.

- [ ] 5.6 [infrastructure] Cambio de firma de `processNext` con todos sus usos en un commit.
  - Archivos:
    - `services/api/src/inventory/application/ports/inventory.ports.ts`: `ProcessedCommand` (líneas 32-37) y `processNext` (línea 44).
    - `services/api/src/inventory/infrastructure/persistence/typeorm-stock-processing.adapter.ts`: `processNext` (línea 52), `tryProcess` (61), `inTransaction` (74, conversión en 88), `countAttempt` (98) y `failed` (227-251).
    - `services/api/src/inventory/testing/in-memory-stock-processing.ts`: `processNext` (22), `candidate` (34-43), `resolve` (46) y `failed` (82).
    - `services/api/src/inventory/application/use-cases/process-next-stock-command.use-case.ts`: `ProcessedResult` y `execute`, línea 28.
    - Crea `services/api/src/inventory/application/dtos/reservation.dtos.ts`.
    - `services/api/src/inventory/testing/stock-command-processing.contract.ts`: constantes `decide` (línea 50) y `boom` (51-53), y llamadas en las líneas 59, 69, 76, 90, 180, 197, 209 y 223.
    - Crea `services/api/src/inventory/testing/throwing-deciders.ts`.
  - Hace (D2 «Firmas»):
    - `type ProcessingDeciders = { stock: StockDecider; reservation: ReservationDecider }` y `processNext(deciders: ProcessingDeciders, now: Date): Promise<ProcessedCommand | null>`.
    - `ProcessedCommand` es la unión de D2 «Firmas»: `{ kind: 'MOVEMENT'; command: StockCommand; movement: StockMovement | null; outcome: ProcessOutcome }` o `{ kind: 'RESERVATION'; command: ReservationCommand; reservation: StockReservation | null; outcome: ProcessOutcome }`. `processed?.command.status` de `inventory.use-cases.spec.ts:155` sigue compilando; los accesos a `.movement` del contrato (líneas 76-90 y las demás que lo lean) pasan a estrechar antes con `result?.kind === 'MOVEMENT'`.
    - En el adaptador:
      - Después de `CLAIM` decide por `rows[0].type`. Un tipo de movimiento sigue igual que hoy con `deciders.stock`.
      - Un tipo de reserva se convierte con `toReservationCommand`, cuenta su intento y lanza `new Error('Comando de reserva sin manejador (tarea 5.7)')`. Cae en `failed()`, que reintenta: hoy no se encola ningún comando de reserva fuera de los contratos.
      - `countAttempt` recibe el id como texto.
      - `failed()` convierte la fila según su tipo y devuelve la rama que corresponde, todavía sin transacción (la tarea 5.11 la reescribe).
    - En el fake: `candidate` une `store.commands` y `store.reservationCommands` por `seq`, el más antiguo de cada variante; la rama de reserva lanza igual que en el adaptador; `failed` maneja los dos tipos.
    - El caso de uso llama a `processNext({ stock: StockPolicy.decide, reservation: ReservationPolicy.decide }, now)`. `ProcessedResult` pasa a `{ kind: 'MOVEMENT'; command: StockCommandResult; outcome } | { kind: 'RESERVATION'; command: ReservationCommandResult; outcome }`.
    - `throwing-deciders.ts` (design, Ubicación `inventory` *testing*): `alwaysThrows: ProcessingDeciders`, cuyos dos decisores lanzan `new Error('fallo simulado')`, y `throwsFor(variantId: string): ProcessingDeciders`, que lanza solo para comandos de esa variante y usa `StockPolicy.decide` y `ReservationPolicy.decide` para las demás. La constante `boom` del contrato (líneas 51-53) se reemplaza por `alwaysThrows`.
    - `reservation.dtos.ts` define `ReservationCommandResult = { id, type, reservationId, status, rejectReason }` (D2 «Firmas») y `toReservationCommandResult(command)`.
    - `StockCommandProcessor` y `src/seed/seed-catalog.ts:117` solo comparan con `null` y no cambian.
  - Pruebas: el contrato existente pasa sin cambios de expectativas. Caso nuevo: «un ingreso devuelve kind MOVEMENT».
  - Verifica: 1) `pnpm --dir services/api test`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts`; 3) `pnpm --dir services/api test:e2e test/inventory/inventory-api.e2e-spec.ts`; 4) el hook.
  - Depende de: 5.1, 4.6.

- [ ] 5.7 [infrastructure] `ReservationCommandHandler`: `RESERVE`.
  - Archivos: crea `services/api/src/inventory/infrastructure/persistence/reservation-command.handler.ts`. Modifica `typeorm-stock-processing.adapter.ts` (rama de reserva de `inTransaction`; inyecta el manejador), `in-memory-stock-processing.ts` (constructor y rama de reserva), `in-memory-stock-store.ts` (`published` pasa a `(StockApplied | ReservationEvent)[]`), `stock-command-processing.contract.ts` (mundo y casos), sus dos fábricas e `inventory.module.ts` (provider `ReservationCommandHandler`).
  - Hace (D2 «Un carril, dos decisiones», «Decisión pura y sentencias» y «Línea ocupada»):
    - Clase `@Injectable() ReservationCommandHandler` con `constructor(outbox: EventOutbox, @Inject(RESERVATION_SETTINGS) settings: ReservationSettings)` y `handle(manager, command, decide, now): Promise<ProcessedCommand>`, una función por tipo de 25 líneas como máximo. `RELEASE`, `EXPIRE` y `SELL` lanzan `new Error('pendiente')` hasta las tareas 5.8, 5.9 y 5.10.
    - Estado: `INSERT INTO stock_levels (variant_id) VALUES ($1) ON CONFLICT DO NOTHING`; `SELECT * FROM stock_levels WHERE variant_id = $1 FOR UPDATE`; `SELECT * FROM stock_reservations WHERE id = $1 FOR UPDATE`; `lineHeld`: `SELECT 1 FROM stock_reservations WHERE holder_ref = $1 AND line_no = $2 AND status IN ('ACTIVE','FROZEN','SOLD') AND id <> $3 LIMIT 1`.
    - `RESERVE`: `UPDATE stock_levels SET reserved = reserved + $2, updated_at = $3 WHERE variant_id = $1 AND on_hand - reserved >= $2 RETURNING on_hand, reserved`; `INSERT` de la fila (`ACTIVE`, o `REJECTED` con `reject_reason`); comando `UPDATE stock_commands SET status = …, reject_reason = …, resolved_at = $3 WHERE id = $1 AND status = 'PENDING'`; evento con `outbox.publish(manager, …)` y `availableAfter = on_hand - reserved`.
    - Fake: `InMemoryStockProcessing(store, settings = { ttlSeconds: 1800, confirmHoldSeconds: 900 })`, mismo estado desde el almacén. El fake cambia `on_hand` y `reserved` armando un nivel nuevo con `StockLevel.restore({ variantId, onHand, reserved, location: level.location, reorderLevel: level.reorderLevel })` (hoy `StockLevel` no tiene una operación para `reserved`, y `applyDelta` lanza si `on_hand` queda por debajo de `reserved`).
    - El mundo del contrato suma `reservationCommands`, `reservations` y `eventsOfAggregate(id)` (en Postgres, `SELECT type, payload FROM domain_events WHERE aggregate_id = $1 ORDER BY seq`).
  - Pruebas, contra el fake y contra Postgres:
    - SR «RESERVE in every state» (filas `RESERVE` de D2, con estado, motivo, `rejectReason`, nivel y evento);
    - SR «Reservation of a variant without a stock level»;
    - SR «Last pair under contention» (50 a la vez con `Promise.all`; 1 `ACTIVE`, 49 `REJECTED` y `availableAfter` de cada evento 0 o más);
    - SR «Reservation behind a pending withdraw»; SCQ «Mixed lane»;
    - SR «New reservation for a held line» con la línea ocupada por una `ACTIVE` y por una `FROZEN`;
    - SR «Reservation accepted», SR «Reservation rejected», SR «Activated reservation event», SR «Rejected reservation event», SE «Rejected reservation», SCQ «Applied reservation command»;
    - WS «Count adjusted below the reserved units».
  - Verifica: 1) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts`; 3) el hook.
  - Depende de: 5.3, 5.6.

- [ ] 5.8 [infrastructure] `ReservationCommandHandler`: `RELEASE` y cierre previo.
  - Archivos: modifica `reservation-command.handler.ts`, `in-memory-stock-processing.ts` y `stock-command-processing.contract.ts`.
  - Hace (D2 «Cierre previo», «Una actualización de stock sin efecto es un error»):
    - `RELEASE` usa las unidades de la fila: `UPDATE stock_levels SET reserved = reserved - $2, updated_at = $3 WHERE variant_id = $1 AND reserved >= $2 RETURNING on_hand, reserved`; si no cambia ninguna fila, lanza (se reintenta y, agotado, queda `PROCESSING_FAILED`).
    - Cierre previo: `INSERT INTO stock_reservations (...) VALUES (...) ON CONFLICT (id) DO NOTHING`, `RELEASED` con 0 unidades y titular, línea y fechas nulos; decide por las filas afectadas (si es 0, vuelve a leer la fila `FOR UPDATE` y decide como un `RELEASE` sobre ella). Comando `APPLIED`, sin evento.
    - Fake igual.
  - Pruebas: SR «RELEASE in every state»; SR «Units come from the reservation row» para `RELEASE`; SR «Release that arrives before its reservation»; SR «Cancelled order releases its pair»; WS «Reservation without a movement»; «un RELEASE con `reserved` incoherente (puesto por SQL en Postgres) lanza y el comando sigue PENDING con un intento».
  - Verifica: 1) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts`; 3) el hook.
  - Depende de: 5.7.

- [ ] 5.9 [infrastructure] `ReservationCommandHandler`: `EXPIRE`.
  - Archivos: modifica `reservation-command.handler.ts`, `in-memory-stock-processing.ts` y `stock-command-processing.contract.ts`.
  - Hace (D2, filas `EXPIRE`; D4 «Estado del vencimiento en la fila»):
    - Vencida: `UPDATE stock_levels SET reserved = reserved - $2, updated_at = $3 WHERE variant_id = $1 AND reserved >= $2 RETURNING on_hand, reserved` con las unidades de la fila (sin filas, lanza), reserva `EXPIRED`, `reservation.expired`.
    - `NOT_DUE`: la reserva no cambia de estado, pero en la misma transacción se anota el intento con `StockReservation.deferExpiry(n, now)`: `expire_attempts = n + 1` y `expire_retry_at` (D4), donde `n` es la generación de la clave del comando (0 sin sufijo).
    - Fake igual.
  - Pruebas: SR «EXPIRE in every state» (también una `ACTIVE` y una `FROZEN` que no vencen, con `NOT_DUE`); SR «Units come from the reservation row» para `EXPIRE`; «un NOT_DUE de la generación 2 deja expire_attempts en 3 y expire_retry_at en la hora de resolución; uno de la generación 3, en esa hora más 600 s».
  - Verifica: 1) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts`; 3) el hook.
  - Depende de: 5.8.

- [ ] 5.10 [infrastructure] `ReservationCommandHandler`: `SELL`.
  - Archivos:
    - Modifica `reservation-command.handler.ts` e `in-memory-stock-processing.ts`.
    - Crea `services/api/src/inventory/infrastructure/persistence/stock-writes.ts` con `writeMovement(manager, movement)` y `recordStockApplied(manager, outbox, movement, reserved)`, sacadas de `typeorm-stock-processing.adapter.ts:149-181`; el adaptador pasa a usarlas.
    - Modifica `stock-command-processing.contract.ts` y `services/api/test/inventory/inventory-api.e2e-spec.ts` (describe «Inventario: eventos y transacción»).
  - Hace (D2, filas `SELL`, «Vender contra vencer»):
    - `UPDATE stock_levels SET on_hand = on_hand - $2, reserved = reserved - $2, updated_at = $3 WHERE variant_id = $1 AND reserved >= $2 RETURNING on_hand, reserved` con las unidades de la fila (sin filas, lanza; no reutiliza `changeStock`). Movimiento `StockMovement.restore({ id: MovementId.generate(), variantId, commandId: command.id, type: 'WITHDRAW', typeCode: TypeCode.of('SALE'), delta: -u, balanceAfter: <on_hand devuelto>, reason: command.reason, operator: command.operator, occurredAt: now })`, `stock.applied`, `reservation.sold` y `movement_id` en el comando. Sin fila: `reservation.sale_rejected` con el titular y la línea del comando y `status: null`.
    - No valida que `SALE` esté activo. El fake igual; El fake cambia `on_hand` y `reserved` armando un nivel nuevo con `StockLevel.restore({ variantId, onHand, reserved, location: level.location, reorderLevel: level.reorderLevel })` (hoy `StockLevel` no tiene una operación para `reserved`, y `applyDelta` lanza si `on_hand` queda por debajo de `reserved`).
    - El mundo del contrato suma `deactivateType(code)` (en Postgres, `UPDATE movement_types SET active = false WHERE code = $1`; en el fake no hace nada).
  - Pruebas: SR «SELL in every state»; SR «Units come from the reservation row» para `SELL`; SR «New reservation for a held line» con una `SOLD`; SR «Sale of a frozen reservation»; SR «Sale of the last reserved pair»; SR «Sale requested twice»; SR «Sale with the type deactivated»; SR «Sale of an overdue reservation not yet swept» en los dos órdenes (también una `FROZEN` vencida sin barrer); SE «Sale of a reserved pair»; SCQ «Only movements and sales write the history»; parte de contrato de WS «Attention confirms a payment»; en `inventory-api.e2e-spec.ts`, SE «Failure inside the transaction» para un `SELL` (con el disparador del caso existente).
  - Verifica: 1) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts`; 3) `pnpm --dir services/api test:e2e test/inventory/inventory-api.e2e-spec.ts`; 4) `pnpm --dir services/api test:e2e test/inventory/movement-types-api.e2e-spec.ts`; 5) el hook.
  - Depende de: 5.9.

- [ ] 5.11 [infrastructure] `failed()` en una transacción, con el evento de los agotados.
  - Archivos: modifica `typeorm-stock-processing.adapter.ts` (`failed`, líneas 227-251), `in-memory-stock-processing.ts` (`failed`) y `stock-command-processing.contract.ts`.
  - Hace (D2 «Reintentos agotados»):
    - `failed(id, attempts, now)` pasa a `this.dataSource.transaction(async (manager) => …)`, partida en `markExhausted`, `scheduleRetry` y `publishExhausted`, de 25 líneas como máximo cada una.
    - Agotado: `UPDATE stock_commands SET status = 'REJECTED', reject_reason = 'PROCESSING_FAILED', resolved_at = $2 WHERE id = $1 AND status = 'PENDING' RETURNING *`. Conserva la guarda `status = 'PENDING'`.
    - Solo si ese `UPDATE` tocó una fila de un comando de reserva:
      - `RESERVE`: `INSERT INTO stock_reservations (id, holder_ref, line_no, variant_id, units, status, reject_reason, created_at, updated_at, resolved_at) VALUES ($1, $2, $3, $4, $5, 'REJECTED', 'PROCESSING_FAILED', $6, $6, $6) ON CONFLICT (id) DO NOTHING` (una fila de cierre previo no se toca) y publica `reservation.rejected` con motivo `PROCESSING_FAILED`.
      - `SELL`: `UPDATE stock_reservations SET sale_failed = true, updated_at = $2 WHERE id = $1` si la fila existe, y publica `reservation.sale_rejected` con motivo `PROCESSING_FAILED`; con fila, con su estado; sin fila, con el titular y la línea del comando y `status: null` (D2 «Reintentos agotados» y «Eventos de reserva»).
      - `RELEASE` y `EXPIRE` no publican. Un `EXPIRE` agotado, en la misma transacción, actualiza `expire_attempts` y `expire_retry_at` de la reserva como un `NOT_DUE` (tarea 5.9) y escribe `this.logger.error` con la reserva y la generación de su clave (0 sin sufijo) (D4 punto 3).
      - `availableAfter` sale de `SELECT on_hand - reserved FROM stock_levels WHERE variant_id = $1` (0 si no hay fila).
    - No agotado: `UPDATE stock_commands SET available_at = $2 WHERE id = $1 AND status = 'PENDING'`.
    - El fake hace lo mismo.
  - Pruebas: casos nuevos del contrato, con el decisor de prueba que siempre lanza (`alwaysThrows`, en `src/inventory/testing/`, design Ubicación «testing») en los dos decisores y el reloj avanzando entre intentos, como el caso existente de la línea 223:
    - SCQ «Reservation retries exhausted» (comando `REJECTED`/`PROCESSING_FAILED`, reserva `REJECTED` con `rejectReason` `PROCESSING_FAILED` y `reservation.rejected` con ese motivo);
    - SCQ «Sale retries exhausted» (stock sin cambio y `reservation.sale_rejected` con ese motivo) y SR «Exhausted sale marks the reservation» (`findByHolder` trae `saleFailed: true`);
    - SR «Exhausted command already resolved by another process»: si el comando ya no está `PENDING` cuando corre `failed()` (el mundo del contrato suma `resolveCommand(commandId)`, un `UPDATE` directo a `REJECTED`, y lo llama entre dos intentos), no se guarda ni se publica nada.
    - «un RELEASE agotado no publica y la reserva sigue ACTIVE».
    - SR «Exhausted expiry publishes nothing» (generación 2: la reserva no cambia de estado, deja `expire_attempts` en 3, ningún evento y un error con la reserva y la generación 2 por `vi.spyOn(Logger.prototype, 'error')`, solo en Postgres).
    - SR «Exhausted sale without a row» (no se crea fila y se publica `reservation.sale_rejected` con `PROCESSING_FAILED`, `status: null` y el titular y la línea del comando).
    - SR «Exhausted reserve with a pre-closed row»: con la fila `RELEASED` de 0 unidades de un cierre previo, el `RESERVE` agotado queda `REJECTED`/`PROCESSING_FAILED`, la fila sigue `RELEASED` con 0 unidades y se publica un solo `reservation.rejected`.
    - Los casos existentes de reintentos siguen pasando: SCQ «Retries exhausted» y «Transient failure».
  - Verifica: 1) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts`; 3) el hook.
  - Depende de: 5.10.

## 6. Aplicación, barrido y cableado de inventario

- [ ] 6.1 [application] `EnqueueReservationCommandUseCase`.
  - Archivos: crea `services/api/src/inventory/application/use-cases/enqueue-reservation-command.use-case.ts` y `services/api/src/inventory/application/use-cases/enqueue-reservation-command.use-case.spec.ts`. Amplía `services/api/src/inventory/application/dtos/reservation.dtos.ts`. En `inventory.module.ts`, lo agrega a `providers` fuera de `USE_CASES`, así no entra en `exports` (D2 «Encolado»: no se exporta).
  - Hace:
    - `ReservationCommandRequest` es una de tres formas: `{ type: 'RESERVE'; reservationId; holderRef; lineNo; variantId; units }`, `{ type: 'RELEASE'; reservationId; variantId; units }` o `{ type: 'SELL'; reservationId; holderRef; lineNo; variantId; units; orderNumber: number; confirmedBy: string }`. Va dentro de `EnqueueReservationCommands { commands: readonly ReservationCommandRequest[] }`.
    - `execute(input)` arma cada `ReservationCommand` con la fábrica de su tipo y `clock.now()` (`CLOCK` de `shared`), y llama una sola vez a `RESERVATION_COMMANDS_REPOSITORY.enqueueAll(commands)`, en el orden recibido; devuelve `{ created }` con lo que devolvió `enqueueAll`.
  - Pruebas: con `InMemoryReservationCommands` y `FakeClock`:
    - «conserva el orden RELEASE antes que RESERVE»;
    - «repetir la misma entrada no crea nada nuevo» (parte de aplicación de SCQ «Same reservation requested twice»);
    - «SELL lleva confirmedBy como operador y el motivo Venta pedido 12».
  - Verifica: 1) `pnpm --dir services/api test src/inventory/application/use-cases/enqueue-reservation-command.use-case.spec.ts`; 2) el hook.
  - Depende de: 5.1, 1.3.

- [ ] 6.2 [application] `SweepDueReservationsUseCase`.
  - Archivos: crea `services/api/src/inventory/application/use-cases/sweep-due-reservations.use-case.ts` y `services/api/src/inventory/application/use-cases/sweep-due-reservations.use-case.spec.ts`. Amplía `reservation.dtos.ts` con `SweepResult`. Registra el caso de uso en `inventory.module.ts`, fuera de `exports` (D1).
  - Hace (D4 pasos 1 y 2, «Sin esperar cuando hay trabajo»): `SWEEP_BATCH = 100`. `execute()` lee `findDue(now, 100)` y, por cada vencida, arma `ReservationCommand.expire({ reservationId, variantId, units, dueAt, generation }, now)` y llama a `enqueueAll([comando])` (una reserva por llamada). Si una llamada lanza, llama a `deferExpiry(reservationId, now + 600 s)` y anota el error. Devuelve `{ created, failed: [{ reservationId, error }] }` (D4 punto 2), con `created` igual a la suma de lo que devolvió `enqueueAll`. La aplicación no registra.
  - Pruebas: con `InMemoryStockStore`, los fakes de inventario, `InMemoryStockProcessing` y `FakeClock`:
    - SR «Sweep repeated» (la segunda pasada da `created: 0`);
    - parte de aplicación de SR «Many overdue reservations at once» (250: 100, 100 y 50);
    - SR «Existing keys and failed enqueues do not fill the batch», en la parte de aplicación (100 vencidas, 2 con su `EXPIRE` ya existente y 1 cuyo encolado lanza, con un repositorio de comandos de prueba: `created` 97 y `failed` con 1);
    - SR «A failed enqueue waits ten minutes» (100 que fallan siempre y una nueva: la pasada siguiente encola solo la nueva; las 100 vuelven a intentarse a los 600 s);
    - SR «Expiry not due is enqueued again at the same pace» (con un decisor de prueba que decide `NOT_DUE`: generaciones 1, 2 y 3 en las pasadas siguientes, desde la 4 cada 10 min);
    - SR «Expiry that failed is retried until it applies» (con `alwaysThrows`; con el decisor real, la siguiente generación la deja `EXPIRED`);
    - SR «Reservations waiting after a failure do not block the sweep»;
    - SR «Frozen reservation reaches the end of its hold»;
    - SCQ «Expiry after freezing».
  - Verifica: 1) `pnpm --dir services/api test src/inventory/application/use-cases/sweep-due-reservations.use-case.spec.ts`; 2) el hook.
  - Depende de: 5.4, 5.11, 1.3.

- [ ] 6.3 [infrastructure] `ReservationSweeper` y cableado del módulo de inventario.
  - Archivos: crea `services/api/src/inventory/infrastructure/queue/reservation-sweeper.ts` y `services/api/src/inventory/infrastructure/queue/reservation-sweeper.spec.ts`. Modifica `inventory.module.ts` (provider `ReservationSweeper`) y amplía `services/api/test/inventory/inventory-wiring.e2e-spec.ts`.
  - Hace (D4 «Sin esperar cuando hay trabajo»), con el patrón de `StockCommandProcessor`, inyectando `SLEEP` (D7):
    - `onApplicationBootstrap()` es síncrono y no arranca con `RESERVATION_SWEEPER=off`; `onApplicationShutdown` espera el ciclo.
    - `runPass(): Promise<void>`: llama a `SweepDueReservationsUseCase.execute()`, registra con `this.logger.error` cada elemento de `failed` (con la reserva) y, si `created < 100`, llama a `sleep(RESERVATION_SWEEP_MS)`; si `created === 100`, no espera. Si `execute` lanza, registra el error y llama a `sleep(RESERVATION_SWEEP_MS)`.
    - `run()` repite `runPass()` mientras esté encendido.
  - Pruebas:
    - `reservation-sweeper.spec.ts`, con un caso de uso falso y `FakeSleep`: una pasada con `created` 100 no pide pausa y una con 50 pide una de `RESERVATION_SWEEP_MS`; un `failed` se registra (`vi.spyOn(Logger.prototype, 'error')`; parte de SR «An enqueue error does not stop the pass»); una pasada que lanza registra y pide la pausa; con `off` no llama al caso de uso.
    - `inventory-wiring.e2e-spec.ts`: `app.get` resuelve `RESERVATION_COMMANDS_REPOSITORY`, `STOCK_RESERVATIONS_REPOSITORY`, `ReservationCommandHandler`, `EnqueueReservationCommandUseCase`, `SweepDueReservationsUseCase`, `ReservationSweeper` y `SLEEP`; `Reflect.getMetadata('exports', InventoryModule)` no contiene el repositorio, `EnqueueReservationCommandUseCase` ni `SweepDueReservationsUseCase`; con `startApp({ env: { RESERVATION_SWEEPER: 'on', RESERVATION_SWEEP_MS: '100' } })` y una reserva `ACTIVE` vencida sembrada con `insertReservation`, en menos de 3 s aparece un `EXPIRE` `PENDING` (sondeo cada 100 ms; plazo del `it`, 10 000 ms).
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
    - Caso nuevo, SR «Release that exhausted its retries»: una reserva `ACTIVE` y su `RELEASE` procesado con el decisor que siempre lanza hasta agotarse dan `overdueReservations` igual a 1.
    - En `inventory-api.e2e-spec.ts`, `GET /inventory/queue` incluye `overdueReservations: 0`. SCQ «Overdue reservation in the status»: con una reserva `ACTIVE` sembrada con `insertReservation` y `expires_at` 61 s en el pasado según la hora de la base (el barrido está apagado), la respuesta trae `overdueReservations: 1`.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/application/use-cases/inventory.use-cases.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/inventory-api.e2e-spec.ts`; 3) el hook.
  - Depende de: 5.11, 5.5.

- [ ] 6.5 [infrastructure] Ayuda de prueba `expireNow` para llevar reservas y pedidos a vencidos.
  - Archivos: amplía `services/api/test/support/work.ts`. Crea `services/api/test/inventory/reservation-expiry.e2e-spec.ts`.
  - Hace: `expireNow(app: INestApplication, reservationIds?: string[]): Promise<void>`:
    - Toma `now = app.get<ClockPort>(CLOCK).now()` (funciona con un `FakeClock` inyectado) y corre `UPDATE stock_reservations SET expires_at = CASE WHEN status = 'ACTIVE' THEN $1::timestamptz - interval '1 second' ELSE expires_at END, frozen_until = CASE WHEN status = 'FROZEN' THEN $1::timestamptz - interval '1 second' ELSE frozen_until END WHERE status IN ('ACTIVE','FROZEN')`, más `AND id = ANY($2::uuid[])` si llegan ids.
    - Después corre `await app.get(SweepDueReservationsUseCase).execute()` y `await drainAll(app)`.
    - Es el camino de las e2e con los trabajadores apagados. La puerta del vencimiento real (tarea 14.2) usa `RESERVATION_TTL_SECONDS=1` con el barrido encendido.
  - Pruebas: `reservation-expiry.e2e-spec.ts`: `startApp()`, `resetCatalog`, `stockedVariant(app, 1)`, un `RESERVE` con `app.get(EnqueueReservationCommandUseCase)` y `drainAll`. La reserva queda `ACTIVE` y `reserved = 1`. Después `expireNow(app)` y queda `EXPIRED`, con `reserved = 0` y un `reservation.expired` en `domain_events` (e2e de la fila de `EXPIRE` vencido de SR «EXPIRE in every state»).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/inventory/reservation-expiry.e2e-spec.ts`; 2) el hook.
  - Depende de: 6.3, 0.3.

- [ ] 6.6 [infrastructure] e2e de 250 reservas vencidas a la vez.
  - Archivos: crea `services/api/test/inventory/many-overdue.e2e-spec.ts`.
  - Hace: arranca con `startApp({ env: { STOCK_QUEUE_WORKER: 'on', RESERVATION_SWEEPER: 'on', RESERVATION_SWEEP_MS: '30000', RESERVATION_TTL_SECONDS: '1' } })`, con `beforeAll` de 60 s.
  - Pruebas: SR «Many overdue reservations at once», con un plazo de 90 000 ms en el `it`:
    - siembra `stockedVariant(app, 250)` y encola 250 `RESERVE` de 1 par, con 250 reservas y titulares distintos, en una llamada a `EnqueueReservationCommandUseCase`;
    - sondea cada 500 ms hasta ver 250 `ACTIVE` (como mucho 20 s);
    - sondea cada 500 ms hasta ver 250 `EXPIRED`;
    - afirma que el momento en que se vio la última `EXPIRED` menos el menor `expires_at` es de 60 000 ms o menos;
    - afirma que `SELECT count(*), count(DISTINCT reservation_id) FROM stock_commands WHERE type = 'EXPIRE'` da 250 y 250;
    - afirma que `reserved` vuelve a 0.
    - ordenados por `seq`, los 250 `EXPIRE` se parten en tres grupos de 100, 100 y 50 por `accepted_at` (la hora de encolado), y el primero de la segunda y de la tercera pasada está a menos de 30 s del último de la pasada anterior: corrieron sin esperar el periodo.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/inventory/many-overdue.e2e-spec.ts`; 2) el hook.
  - Depende de: 6.3, 0.3.

- [ ] 6.7 [application] Casos de uso que `inventory` exporta para `orders`.
  - Archivos: crea `services/api/src/inventory/application/use-cases/freeze-holder-reservations.use-case.ts`, `services/api/src/inventory/application/use-cases/list-holder-reservations.use-case.ts` y `services/api/src/inventory/application/use-cases/holder-reservations.use-cases.spec.ts`. Amplía `reservation.dtos.ts` con `HolderReservationView`. Modifica `inventory.module.ts` (los dos en `USE_CASES`, que también es la lista de `exports`) y amplía `services/api/test/inventory/inventory-wiring.e2e-spec.ts`.
  - Hace (D3 «Puerto en `orders`»; «Puertos nuevos y firmas», servicios; D1):
    - `FreezeHolderReservationsUseCase.execute({ holderRef, reservationIds, now }): Promise<boolean>` llama a `STOCK_RESERVATIONS_REPOSITORY.freezeAll(holderRef, reservationIds, now, settings.confirmHoldSeconds)`, con `RESERVATION_SETTINGS` inyectado: el plazo solo lo conoce inventario.
    - `ListHolderReservationsUseCase.execute(holderRef): Promise<HolderReservationView[]>` llama a `findByHolder` y convierte cada fila a `HolderReservationView = { reservationId, lineNo, status, rejectReason, expiresAt, frozenUntil, saleFailed }`.
  - Pruebas:
    - `holder-reservations.use-cases.spec.ts`, con `InMemoryStockReservations` y `FakeClock`: «congela con el plazo de RESERVATION_SETTINGS» (`confirmHoldSeconds: 900` da `frozenUntil` 15 min después); «devuelve false si una ya venció»; «la lectura por titular trae línea, estado, motivo de rechazo, vencimientos y venta fallida».
    - `inventory-wiring.e2e-spec.ts`: `Reflect.getMetadata('exports', InventoryModule)` contiene `FreezeHolderReservationsUseCase` y `ListHolderReservationsUseCase`.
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
    - CR «Name trimmed» (`'  Ana  '` da `'Ana'`) y CR «Name of only spaces» (`'   '` lanza).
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
    - Modifica `services/api/src/shared/domain/errors/domain.error.ts`: en `ValidationError`, `NotFoundError`, `ConflictError`, `ForbiddenError`, `UnauthenticatedError` y `FieldValidationError`, `readonly code = '…'` pasa a `readonly code: string = '…'`, con el mismo valor (D11, «Cambio en `shared`»).
    - Amplía `services/api/src/shared/infrastructure/http/domain-error.filter.spec.ts`.
  - Hace (D6, D8, D9, D11):
    - Uniones `as const` en `order-values.ts`: `ORDER_STATUSES` (los siete de D6) y `OPEN_STATUSES = ['RESERVING', 'RESERVED', 'CONFIRMING']`; `ORDER_SOURCES` (`AGENT`, `STAFF`); `DELIVERY_MODES` (`DELIVERY`, `PICKUP`); `LINE_STATUSES` (`REQUESTED`, `ACTIVE`, `SOLD`, `RELEASED`, `EXPIRED`, `REJECTED`) con el tipo `LineStatus`; `ATTENTION_REASONS` (los nueve de D6 «Caso abierto», con `PAYMENT_ON_CLOSED_ORDER`); `EXPIRE_REASONS` (`TTL`, `SALE_NOT_APPLIED`, `LATE_PAYMENT_NO_STOCK`, `STOCK_PROCESSING_FAILED`, `RESERVING_TIMEOUT`) con el tipo `ExpireReason`; `ORDER_REJECT_REASONS` (`INSUFFICIENT_STOCK`, `PROCESSING_FAILED`, `LINE_ALREADY_HELD`, D6 «Motivo de rechazo») con el tipo `OrderRejectReason`.
    - `Ref.of(raw)` exige `^[a-z0-9_-]{1,32}$` (`InvalidRefError`); `Units.of(n)`, un entero de 1 o más (`InvalidUnitsError`). Los dos son `ValidationError`.
    - Errores de D11: `PairLimitExceededError` (`PAIR_LIMIT_EXCEEDED`), `CartCodeConsumedError`, `CartCodeExpiredError`, `CartCodeNotFoundError` (`CART_CODE_CONSUMED`, `CART_CODE_EXPIRED`, `CART_CODE_NOT_FOUND`), `OrderTransitionConflictError` (`ORDER_TRANSITION_CONFLICT`) y `OrderIdempotencyConflictError` (`ORDER_IDEMPOTENCY_CONFLICT`) extienden `ConflictError`; `OrderNotFoundError` (`ORDER_NOT_FOUND`) extiende `NotFoundError`; `CartCodeUnavailableError` (`CART_CODE_UNAVAILABLE`) extiende `DomainError` sin clase base de estado (D9).
  - Pruebas: `value-objects.spec.ts`: `Ref.of('Live Nov!')` lanza y `'live-nov'` se acepta; `Units.of(0)` lanza. `domain-error.filter.spec.ts`: cada error sale con su estado (409, 404) y su código, y `CartCodeUnavailableError` sale con 500 y `{ statusCode: 500, error: 'CART_CODE_UNAVAILABLE', message: 'Error interno' }`.
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/value-objects/value-objects.spec.ts src/shared/infrastructure/http/domain-error.filter.spec.ts`; 2) `pnpm --dir services/api test` (ningún error existente cambia de código); 3) el hook.
  - Depende de: ninguna.

- [ ] 8.2 [domain] Eventos del pedido.
  - Archivos: crea `services/api/src/orders/domain/events/order-events.ts` y `services/api/src/orders/domain/events/order-events.spec.ts`.
  - Hace (D6 «Eventos del pedido»): payload base `{ orderId, number, customerId, attempt, status }`; `ReservationRef { reservationId, variantId, units }` y `LineRef { reservationId, lineNo, variantId, units }`. Clases con `type`, `aggregateId` (el id del pedido), `occurredAt` y `toPayload()`: `OrderPlaced` (`lines: LineRef[]`, `release: ReservationRef[]`), `OrderReserved`, `OrderPaymentConfirmed` (`lines: LineRef[]`, `confirmedBy`), `OrderPaid` (sin `release`), `OrderCancelled` y `OrderRejected` (`release`), `OrderExpired` (`release`, `reason: ExpireReason`) y `OrderAttentionRequired` (`reason: AttentionReason`). Unión `OrderEvent`. Nunca llevan teléfono ni nombre.
  - Pruebas: las claves de cada payload son exactamente las de su lista blanca y ninguna es `phone` ni `name` (parte de dominio de CR «Order event», OL «Common fields of every order event» y OL «Paid carries nothing to release»).
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/events/order-events.spec.ts`; 2) el hook.
  - Depende de: 8.1.

- [ ] 8.3 [domain] `CartCode`, `Cart` y el puerto `CartsRepository`.
  - Archivos: crea `services/api/src/orders/domain/value-objects/cart-code.vo.ts`, `services/api/src/orders/domain/entities/cart.entity.ts`, `services/api/src/orders/domain/carts.repository.port.ts`, `services/api/src/orders/domain/value-objects/cart-code.vo.spec.ts` y `services/api/src/orders/domain/entities/cart.entity.spec.ts`. Suma `InvalidCartCodeError` (`ValidationError`) a `order.errors.ts`.
  - Hace (D9 «Código» y «Consumo»):
    - `CartCode`: alfabeto de Crockford `0123456789ABCDEFGHJKMNPQRSTVWXYZ`; `CartCode.generate(random: (size: number) => Uint8Array = randomBytes)` toma 5 bytes (40 bits) y los parte en 8 grupos de 5 bits (`randomBytes` de `node:crypto`, que el dominio ya usa en `stock-command.entity.ts`); `CartCode.parse(raw)` recorta, pasa a mayúsculas y cambia `O` por `0` e `I` y `L` por `1`; si no quedan 8 caracteres del alfabeto, `InvalidCartCodeError`.
    - `Cart`: `{ code; lines: { variantId; units }[]; ref: Ref | null; expiresAt; consumedAt; orderId; createdAt }`. `Cart.issue({ code, lines, ref }, now, limits: { maxLines; maxUnits; ttlSeconds })` lanza `FieldValidationError([{ field: 'lines', message }])` si no hay líneas o se pasa de `maxLines` líneas o `maxUnits` unidades (D11 «400 o 422»), y fija `expiresAt = now + ttlSeconds`. `statusAt(now)` da `CONSUMED`, `EXPIRED` (si `expiresAt <= now`, D9) o `ACTIVE`.
    - Puerto `CartsRepository` de «Puertos nuevos y firmas» y `CARTS_REPOSITORY`.
  - Pruebas: CC «Ambiguous letters» en el dominio (`parse('abcdoefi')` y `parse('ABCD0EF1')` son iguales); un código generado tiene 8 caracteres del alfabeto y con bytes fijos da un valor fijo; CC «Empty cart» y CC «Cart too large» en el dominio; parte de dominio de CC «Cart issued» (vence 24 h después); `statusAt` en el límite exacto de `expiresAt` da `EXPIRED`.
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain`; 2) el hook.
  - Depende de: 8.1.

- [ ] 8.4 [domain] `Order` al crearse, `OrderLine`, `ReservationSnapshot` y el puerto `OrdersRepository`.
  - Archivos: crea `services/api/src/orders/domain/entities/order-line.ts`, `services/api/src/orders/domain/entities/order.entity.ts`, `services/api/src/orders/domain/reservation-snapshot.ts`, `services/api/src/orders/domain/orders.repository.port.ts` y `services/api/src/orders/domain/entities/order.entity.spec.ts`.
  - Hace (D6 «Líneas», tabla de acciones, fila «Crear»; «Puertos nuevos y firmas»):
    - `OrderLine`: `{ lineNo; variantId; sku; units; priceCents; reservationId; status: LineStatus; rejectReason: OrderRejectReason | null }`. `advanceTo(status, reservationId?, rejectReason?)` solo avanza (D6 «Líneas»): `REQUESTED`, después `ACTIVE`, después `RELEASED`, `EXPIRED` o `REJECTED`; desde `REQUESTED` puede saltar a cualquiera; a `SOLD` se llega desde cualquiera (con el `reservationId` vendido); `SOLD` nunca retrocede. Devuelve `false` si no avanza. `restartWith(reservationId)` deja la línea `REQUESTED` con una reserva nueva; es la única excepción y solo la usa el intento nuevo.
    - `ReservationSnapshot = { reservationId; lineNo; status; rejectReason; expiresAt; frozenUntil; saleFailed }` (D3).
    - `Order` (D6 «Métodos de `Order`»): `{ id; number: number | null; customerId; source; status; statusSince; deliveryMode; ref; recipientName; attempt; paymentClaimedAt; paymentClaimedBy; paidAt; rejectReason; expireReason; attentionReason; cartCode; createdBy: string | null; lines; createdAt; updatedAt }`. `Order.place({ id, customerId, source, deliveryMode, ref, recipientName, cartCode, createdBy, lines: [{ lineNo, variantId, sku, units, priceCents, reservationId }] }, now)`: los ids los genera quien llama (`randomUUID()` en el caso de uso); todas las líneas `REQUESTED`, `RESERVING`, `statusSince = now`, `attempt = 1`; `ref`, `recipientName`, `cartCode` y `createdBy` pueden ser nulos (el agente crea con `createdBy` nulo, D11); acumula `order.placed` con `lines` y `release = []`. `assignNumber(n)` (lo llama el repositorio). `pullEvents()` arma los payloads con el `number` actual (lanza si es `null`) y vacía la lista. `restore` y `snapshot`.
    - Puerto `OrdersRepository` con las siete firmas de «Puertos nuevos y firmas» (`create` con la guarda de idempotencia obligatoria, `findByIdempotencyKey`, `findOpenByCustomer`, `modify<T>(id, fn, now): Promise<{ order; result: T }>`, `findById`, `findIdByReservationId` y `findForReconciliation(afterId, expiredSince, limit)`) y `ORDERS_REPOSITORY`.
  - Pruebas: parte de dominio de OL «Order from lines» (intento 1, líneas numeradas, `reservationId` distintos) y de OL «Agent order has no creator»; `pullEvents()` da `order.placed` con las líneas y `release` vacío, y otra llamada da `[]`; reglas de `advanceTo` (parte de dominio de OL «A sold line never goes back»).
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/entities`; 2) el hook.
  - Depende de: 8.2, 8.3.

- [ ] 8.5 [domain] `Order.reconcile` y `reconcileWithoutRead`: reglas de líneas, `release` y la tabla de `RESERVING`.
  - Archivos: crea `services/api/src/orders/domain/entities/order-reconcile.ts` (funciones puras de 25 líneas como máximo) y `services/api/src/orders/domain/entities/order-reconcile-reserving.spec.ts`. Modifica `order.entity.ts` (tipo `ReconcileReport`).
  - Hace (D6 «Las reservas avisan; el pedido lee», «Métodos de `Order`», «Reglas de líneas», «Tabla de conciliación», «`release`»):
    - `reconcile(snapshots, readAt, now, reservingTimeoutSeconds): ReconcileReport`, con `ReconcileReport = { ignored: ReservationSnapshot[] }` (las filas de una línea que el pedido no tiene). Primero las reglas (a) y (b) por número de línea; después la primera regla de la tabla del estado. La regla 6 de `RESERVING` compara `statusSince <= readAt - plazo` (la hora de la lectura); `now` fija `statusSince` en cada cambio de estado.
    - `reconcileWithoutRead(now, reservingTimeoutSeconds)`: solo la regla del plazo de `RESERVING` con `now`; su `release` lleva las reservas vigentes no vendidas.
    - Toda salida a `EXPIRED`, `REJECTED` o `CANCELLED` arma `release` desde la lectura (D6 «`release`»). A `PAID`: `paidAt`, limpia `attentionReason` y `expireReason`, `order.paid`. A `EXPIRED`: `expireReason`. A `REJECTED`: `rejectReason` de la primera línea rechazada. Sin cambio de estado, `statusSince` no cambia.
    - En los demás estados `reconcile` aplica solo las reglas de líneas hasta la tarea 8.6.
  - Pruebas, una por regla con el estado construido: OL «Line without a row does not change»; OL «Reserving, nothing decided yet»; OL «Reserving, all lines sold»; OL «Reserving, a line rejected without payment»; OL «Reserving, two lines rejected for different reasons»; OL «Reserving, a rejection wins over an expiry»; OL «Reserving, a line rejected for stock with payment»; OL «Reserving, a line rejected for another reason with payment»; OL «Reserving, line held by a live reservation of a previous attempt»; OL «Reserving, line held by a sold reservation of a previous attempt»; OL «Reserving, a reservation expired without payment»; OL «Reserving, a reservation expired with payment»; OL «Reserving, a reservation released»; OL «Reserving, all unsold lines active without payment»; OL «Reserving, all unsold lines active with payment»; OL «Reserving past its deadline»; OL «Reserving, all active after the deadline»; OL «Stale read past the reserving deadline»; parte de dominio de OL «Row of an unknown line» (la fila de la línea 7 va en `ignored`) y de OL «Read error on an overdue reserving order» (`reconcileWithoutRead`); partes de dominio de OL «Pairs reserved», OL «Multi-variant cart with one sold out» y OL «Cancel releases the attempt».
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/entities`; 2) el hook.
  - Depende de: 8.4.

- [ ] 8.6 [domain] `Order.reconcile`: los demás estados y las lecturas viejas.
  - Archivos: modifica `order-reconcile.ts` y crea `services/api/src/orders/domain/entities/order-reconcile-others.spec.ts`.
  - Hace (D6 «Tabla de conciliación» y «Situaciones que las rutas no alcanzan»): filas de `PAID`, `CANCELLED` y `REJECTED`, `EXPIRED`, `RESERVED` y `CONFIRMING`.
  - Pruebas: OL «Reserved, all lines sold»; OL «Reserved, a reservation expired without payment»; OL «Reserved, a reservation released or rejected»; OL «Reserved, a reservation expired with payment»; OL «Reserved, reservations alive»; OL «Confirming, all lines sold»; OL «Confirming, a reservation expired»; OL «Confirming, a reservation released or rejected»; OL «Confirming, a sale failed»; OL «Confirming, sales on their way»; OL «Paid does not change»; OL «Sale after a cancelled or rejected order»; OL «Other changes on a closed order»; OL «Expired order with all lines sold»; OL «Sale after an expired order»; OL «Sale that arrives after the sale failure» en el dominio (dos conciliaciones: la venta fallida y después la línea 1 `SOLD`); OL «Expired order without news»; OL «Expired order keeps its reason and releases» en el dominio; OL «Expire reason cleared when paid»; OL «Each change sets statusSince»; OL «Stale read applied after a newer one»; OL «A sold line never goes back»; partes de dominio de OL «Repeated notice» y OL «Notice of a previous attempt».
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/entities`; 2) el hook.
  - Depende de: 8.5.

- [ ] 8.7 [domain] «Confirmar pago» e intento nuevo.
  - Archivos: modifica `order.entity.ts` (tipo `ConfirmStep`) y crea `services/api/src/orders/domain/entities/order-confirm.spec.ts`.
  - Hace (D6 «Métodos de `Order`», «Acciones de una persona», «Confirmar pago, paso a paso», «Caso abierto»); ningún método lanza: devuelven el resultado y el caso de uso lanza después de `modify`, para que se guarde lo conciliado:
    - `claimPayment(by, now)`: fija `paymentClaimedAt` y `paymentClaimedBy` si no estaban; nunca se borran.
    - `confirmPayment(by, snapshots, now): ConfirmStep`, con `ConfirmStep = { kind: 'DONE' } | { kind: 'CONFLICT' } | { kind: 'FREEZE'; reservationIds: string[] }`: en `PAID` y `CONFIRMING`, `DONE`; en `CANCELLED` y `REJECTED`, anota el pago, guarda `PAYMENT_ON_CLOSED_ORDER`, acumula `order.attention_required` y devuelve `CONFLICT`; en `RESERVING`, anota el pago y `DONE`; en `EXPIRED`, anota el pago y llama a `startAttempt`; en `RESERVED`, anota el pago y devuelve `FREEZE` con los `reservationId` vigentes de las líneas no vendidas.
    - `completeConfirmation(frozen, frozenIds, by, snapshots, now): ConfirmStep`: si sigue `RESERVED` y las vigentes no vendidas son exactamente `frozenIds` con `frozen: true`, pasa a `CONFIRMING`, limpia `attentionReason` y acumula `order.payment_confirmed`; con `frozen: false`, `startAttempt(snapshots, now)`; si las vigentes no son las congeladas, no cambia y devuelve `DONE`; si el estado cambió, aplica la fila de su estado.
    - `startAttempt(snapshots, now)`: calcula el `release` antes de dar ids nuevos, `attempt + 1`, `restartWith` de cada línea no vendida, `RESERVING`, limpia `attentionReason` y `expireReason`, y acumula `order.placed`.
  - Pruebas: una por fila de «Confirmar pago» de la tabla de acciones, con: OL «Confirm a closed order» en el dominio; OL «Confirm while still reserving»; OL «Reason cleared by a confirmation»; OL «Reason cleared by a new attempt» en el dominio; OL «Release of a new attempt» en el dominio; OL «Partial sale then late payment» en el dominio; parte de dominio de OL «Other reservations after freezing»; OL «Shape of order.placed and order.payment_confirmed» en el dominio.
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/entities`; 2) el hook.
  - Depende de: 8.6.

- [ ] 8.8 [domain] Cancelar.
  - Archivos: modifica `order.entity.ts` y crea `services/api/src/orders/domain/entities/order-cancel.spec.ts`.
  - Hace (D6, filas de «Cancelar»): `cancel(snapshots, now): 'DONE' | 'CONFLICT'`, después de `reconcile`. Desde `RESERVING`, `RESERVED` y `EXPIRED`, `CANCELLED` con `order.cancelled` y `release`; con pago anotado, `CANCELLED_WITH_PAYMENT` y `order.attention_required`; sin pago, limpia `attentionReason`; `expireReason` se conserva. `CANCELLED` devuelve `DONE` sin cambiar; `CONFIRMING`, `PAID` y `REJECTED` devuelven `CONFLICT` sin lanzar.
  - Pruebas: OL «Cancel twice»; OL «Cancel a paid order»; OL «Cancel a confirming order»; OL «Cancel a rejected order»; OL «Cancel an order with a sold line»; OL «Cancel an order with a claimed payment»; OL «Cancel without a claimed payment clears the reason»; OL «Cancel with a claimed payment changes the reason»; partes de dominio de OL «Cancel reconciles first» y OL «Cancel an order that reconciles to paid».
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/entities`; 2) el hook.
  - Depende de: 8.7.

## 9. Puertos y fakes del pedido

- [ ] 9.1 [testing] `InMemoryCartsRepository`, `CollidingCartsRepository` y el contrato de carritos.
  - Archivos: crea `services/api/src/orders/testing/in-memory-orders-store.ts` (`InMemoryOrdersStore`, con `orders`, `carts`, `published` y el contador de números), `services/api/src/orders/testing/in-memory-carts.repository.ts`, `services/api/src/orders/testing/colliding-carts.repository.ts`, `services/api/src/orders/testing/carts-repository.contract.ts` (`cartsRepositoryContract`) y `services/api/src/orders/testing/in-memory-orders.spec.ts`.
  - Hace (D9 «Código» y «Purga»): `insert` da `false` si el código existe; `purgeExpired(now, limit)` borra hasta `limit` vencidos (`expires_at <= now`) y no consumidos; `findByCode` no consume. `CollidingCartsRepository(inner, n)` envuelve al fake y devuelve `false` en los primeros `n` `insert`. El mundo del contrato es `{ carts; consume(code, orderId, at) }`.
  - Pruebas: contra el fake: «emite y lee»; «un código repetido no se inserta»; «leer no consume»; parte de repositorio de CC «Purge on issue» (150 vencidos y uno consumido: 100, después 50, y el consumido sigue).
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/in-memory-orders.spec.ts`; 2) el hook.
  - Depende de: 8.3.

- [ ] 9.2 [testing] `InMemoryOrdersRepository` y el contrato de creación.
  - Archivos: crea `services/api/src/orders/testing/in-memory-orders.repository.ts` y `services/api/src/orders/testing/orders-repository.contract.ts` (exporta `ordersCreateContract`). Amplía `in-memory-orders.spec.ts`.
  - Hace («Puertos nuevos y firmas»): el fake implementa los siete métodos sobre `InMemoryOrdersStore`. `create` con la clave obligatoria: si existe, compara la huella; si no, guarda el pedido con número creciente y los eventos de `pullEvents()`. En esta tarea no revisa el tope ni el código (los agrega la 9.3). `modify<T>` aplica `fn`, guarda, publica y devuelve `{ order, result }`; si `fn` lanza no guarda nada. `failModifyOnCall(n)` hace que la llamada número `n` a `modify` (contadas desde ese momento) lance después de `fn` sin guardar nada; así una prueba hace fallar el segundo `modify` de un mismo `execute` (lo usa la tarea 10.5). `findIdByReservationId` y `findForReconciliation` según sus firmas.
  - Pruebas: mundo `{ orders; carts; newCustomer(); newVariant(); eventsOf(orderId) }`, contra el fake: «crea un pedido RESERVING con número»; «dos pedidos seguidos tienen números crecientes»; «guarda order.placed con el cambio»; «findByIdempotencyKey encuentra el pedido por su clave»; «la misma clave con el mismo contenido devuelve el original con replayed true»; «la misma clave con otro contenido da OrderIdempotencyConflictError sin crear».
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/in-memory-orders.spec.ts`; 2) el hook.
  - Depende de: 9.1, 8.4.

- [ ] 9.3 [testing] Contrato de las guardas de creación: tope y código del carrito.
  - Archivos: amplía `in-memory-orders.repository.ts`, `orders-repository.contract.ts` (exporta `ordersGuardContract`) e `in-memory-orders.spec.ts`.
  - Hace (D8 «Orden de los pasos en `OrdersRepository.create`»): el fake suma el tope (si `pairLimit` no es nulo, cuenta `RESERVING`, `RESERVED` y `CONFIRMING` de cualquier origen) y el consumo del código; una falla no deja nada.
  - Pruebas, `ordersGuardContract` contra el fake: la repetición no cuenta para el tope ni toca el código; la misma clave a la vez con el mismo código da el mismo pedido a las dos; 2 abiertos más 1 con límite 2 se rechaza; 3 pares solos se rechazan; un `STAFF` `RESERVED` de 2 pares cuenta; `PAID`, `EXPIRED` y `CANCELLED` no cuentan (parte de repositorio de OL «Closed orders do not count»); `pairLimit` nulo no revisa; tres a la vez con límite 2 crean dos; consumo del código en la misma transacción; consumido, vencido (`expires_at <= now`) e inexistente lanzan su error; con el tope rechazado el código sigue sin consumir; dos claves distintas con el mismo código a la vez: una se crea y la otra recibe `CartCodeConsumedError`.
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/in-memory-orders.spec.ts`; 2) el hook.
  - Depende de: 9.2.

- [ ] 9.4 [testing] Contrato de `modify` y de las lecturas de pedidos.
  - Archivos: amplía `orders-repository.contract.ts` (exporta `ordersModifyContract`), `in-memory-orders.repository.ts` si alguna lectura falla, e `in-memory-orders.spec.ts`.
  - Hace (D6 «Acciones directas» y «Conciliación periódica»; D7 «Pedidos abiertos de una clienta»).
  - Pruebas: `ordersModifyContract`, contra el fake: «modify aplica fn, guarda, publica y devuelve el resultado de fn»; «si fn lanza no se guarda nada»; «modify guarda aunque el caso de uso lance después» (fn devuelve un valor y el llamador lanza: lo guardado queda); «modify de un id inexistente lanza OrderNotFoundError»; «statusSince cambia solo en cada cambio de estado»; «findById devuelve el pedido con sus líneas»; parte de repositorio de OL «Open orders only»; «findIdByReservationId encuentra el pedido por la reserva vigente y da null con otra»; «findForReconciliation trae RESERVING, RESERVED y CONFIRMING, los EXPIRED, CANCELLED y REJECTED con statusSince posterior a closedSince y no los anteriores, nunca los PAID, por id desde afterId y hasta el límite»; «carrera entre una conciliación y Confirmar pago»: dos `modify` a la vez, uno anota el pago y otro concilia, y se conservan los dos efectos.
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/in-memory-orders.spec.ts`; 2) el hook.
  - Depende de: 9.3.

- [ ] 9.5 [application] Puertos `OrderReservationsPort` y `CustomerDirectoryPort`, con fakes y contratos.
  - Archivos: crea `services/api/src/orders/application/ports/order-reservations.port.ts`, `services/api/src/orders/application/ports/customer-directory.port.ts`, `services/api/src/orders/testing/fake-order-reservations.ts`, `services/api/src/orders/testing/fake-customer-directory.ts`, `services/api/src/orders/testing/order-reservations.contract.ts`, `services/api/src/orders/testing/customer-directory.contract.ts` y `services/api/src/orders/testing/fakes.spec.ts`.
  - Hace (D3 «Puerto en `orders`»; D10; «Puertos nuevos y firmas»):
    - `OrderReservationsPort`: `listByHolder(holderRef): Promise<ReservationSnapshot[]>` y `freezeAll(holderRef, reservationIds, now): Promise<boolean>`; token `ORDER_RESERVATIONS`.
    - `CustomerDirectoryPort`: `register(phone, name): Promise<string>` y `find(id)`; los errores de validación salen como `FieldValidationError` en `customer.phone` y `customer.name` (D10); token `CUSTOMER_DIRECTORY`.
    - `FakeOrderReservations`: reservas por titular que la prueba fija o hace avanzar (`set(holderRef, snapshots)`), `freezeAll` con las reglas de D3 (lista vacía da `true`), `failFor(holderRef)` para que `listByHolder` lance con ese titular (tareas 10.4 y 10.8) y `onFreeze(callback)` que corre después de congelar (lo usa OL «Other reservations after freezing» en la tarea 10.5).
    - `FakeCustomerDirectory`: usa `RegisterCustomerUseCase` y `FindCustomerUseCase` con `InMemoryCustomersRepository` y traduce sus errores como el adaptador.
  - Pruebas, en `fakes.spec.ts` contra los fakes:
    - `orderReservationsContract` (tabla de contratos): leer por titular vigentes y de intentos anteriores con línea, estado, motivo de rechazo, vencimientos y venta fallida, sin las que no tienen fila; congelar todas o ninguna (otro titular, sin fila, `SOLD`, `RELEASED`, ids repetidos) con el plazo de inventario.
    - `customerDirectoryContract`: registrar y encontrar; teléfono y nombre inválidos como error por campo.
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/fakes.spec.ts`; 2) el hook.
  - Depende de: 7.2, 8.4.

- [ ] 9.6 [application] Puertos `CatalogPricingPort` y `SettleWaiterPort`, `ORDER_SETTINGS`, fakes y contratos.
  - Archivos: crea `services/api/src/orders/application/ports/catalog-pricing.port.ts`, `services/api/src/orders/application/ports/settle-waiter.port.ts`, `services/api/src/orders/application/ports/order-settings.ts`, `services/api/src/orders/testing/fake-catalog-pricing.ts`, `services/api/src/orders/testing/immediate-settle-waiter.ts`, `services/api/src/orders/testing/catalog-pricing.contract.ts` y `services/api/src/orders/testing/settle-waiter.contract.ts`. Amplía `fakes.spec.ts`.
  - Hace («Puertos nuevos y firmas»; D7; D12): `CatalogPricingPort.price` con `VariantPricing`; `SettleWaiterPort.waitUntil`; `OrderSettings { maxPairsPerCustomer; settleWaitMs; settlePollMs; reservingTimeoutSeconds; closedWatchSeconds; cartMaxLines; cartMaxUnits; cartTtlSeconds }` y `ORDER_SETTINGS`. `ImmediateSettleWaiter` lee el pedido una vez.
  - Pruebas: `catalogPricingContract`: solo publicadas; variante inactiva de un producto con otra activa (`published: false`); precio del servidor; disponible con reservadas; un id desconocido no está en el mapa. `settleWaiterContract` (con el `FakeClock` y `FakeSleep` de la tarea 1.3): devuelve al cumplirse la condición; devuelve el pedido en tránsito al agotar el plazo; con plazo 0 no pide ninguna pausa.
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/fakes.spec.ts`; 2) el hook.
  - Depende de: 9.2, 1.3.

## 10. Casos de uso del pedido

- [ ] 10.1 [application] Validación de `PlaceOrder` y DTOs del pedido.
  - Archivos: crea `services/api/src/orders/application/dtos/order.dtos.ts`, `services/api/src/orders/application/support/order-request.ts` y `services/api/src/orders/application/support/order-request.spec.ts`.
  - Hace (D8 «Crear es idempotente» y paso 1 de «Pasos de `PlaceOrder`»; D11 «400 o 422»):
    - `PlaceOrderCommand { source; customer: { phone; name }; cartCode: string | null; lines: { variantId; units }[] | null; deliveryMode; ref; recipientName; idempotencyKey: string | null; createdBy: string | null; maxWaitMs?: number }`.
    - `OrderResult` con los campos de D11 menos el contacto (`id`, `number`, `status`, `source`, `deliveryMode`, `ref`, `customerId`, `createdBy`, `attempt`, `totalCents`, `paymentClaimedAt`, `paymentClaimedBy`, `paidAt`, `rejectReason`, `expireReason`, `attentionReason`, `createdAt`, `updatedAt`, `lines`, `settled`, `replayed`); cada línea con `lineNo`, `variantId`, `sku`, `units`, `priceCents`, `status` y `reservationStatus`, `expiresAt`, `frozenUntil` de `listByHolder` (nulos sin fila). `toOrderResult(order, snapshots, settled, replayed)`.
    - `validatePlaceOrder(command)`: junta los errores y lanza un `FieldValidationError` (422) con los campos de D11: `idempotencyKey` (falta o no cumple `^[A-Za-z0-9._:-]{8,64}$`), `cartCode` (los dos o ninguno), `lines` (vacía, o más de `cartMaxLines` líneas o `cartMaxUnits` unidades), `lines[i].units`, `lines[i].variantId` (la segunda aparición de una variante repetida), `deliveryMode` y `ref`.
    - `requestHashOf(command)`: `sha256` de origen, teléfono sin espacios ni guiones, `cartCode` o las líneas ordenadas por variante, modalidad, `ref` y `recipientName` (D8).
  - Pruebas: los ocho casos de OL «Field errors» que no necesitan la clienta (código y líneas, ninguno, `lines` vacía, 11 líneas, `lines[0].units`, `deliveryMode`); OL «Missing key»; OL «Invalid key format»; OL «Repeated variant in the lines»; OL «Invalid ref on create»; «la huella no cambia con las líneas en otro orden» (parte de OL «Same lines in another order»).
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/support/order-request.spec.ts`; 2) el hook.
  - Depende de: 9.4, 9.5, 9.6.

- [ ] 10.2 [application] `PlaceOrderUseCase` con líneas.
  - Archivos: crea `services/api/src/orders/application/use-cases/place-order.use-case.ts` y `services/api/src/orders/application/use-cases/place-order.use-case.spec.ts`.
  - Hace (D8 «Pasos de `PlaceOrder`», D7, D10): `execute` llama a una función privada por paso, de 25 líneas como máximo: 1) `validatePlaceOrder`; 2) `findByIdempotencyKey` (la repetición la completa la tarea 10.3); 3) el código del carrito (tarea 10.3); 4) `directory.register`; 5) `pricing.price`: una variante ausente, inactiva o no publicada da 422 en `lines[i].variantId`; 6) `Order.place` con `randomUUID()` para el pedido y cada reserva, y `create` con `idempotency: { key, requestHash }`, `pairLimit` solo si el origen es `AGENT` y `cartCode: null`. Después espera hasta salir de `RESERVING` con `wait = Math.min(maxWaitMs ?? settleWaitMs, settleWaitMs)`, lee `listByHolder` y arma el resultado.
  - Pruebas, con los fakes de 9.x y `FakeClock`: OL «Order from lines»; OL «Agent order has no creator»; los casos de OL «Field errors» de `customer.phone` y `customer.name` (sin pedido ni clienta); OL «Unavailable variant in the lines»; OL «Direct ref without a cart»; OL «Cart over the limit by itself»; partes de aplicación de OL «Staff order is not capped», OL «Staff orders count for the cap», OL «Closed orders do not count» y OL «Customer kept when the order is refused by the cap»; parte de aplicación de OL «Wait runs out» y de OL «Shorter wait per call on create» (un waiter espía recibe `timeoutMs` 0) y de OL «Longer wait per call is capped» (recibe `settleWaitMs`); parte de aplicación de OL «Third simultaneous pair from the same phone».
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/place-order.use-case.spec.ts`; 2) el hook.
  - Depende de: 10.1.

- [ ] 10.3 [application] `PlaceOrderUseCase`: repetición de la clave y código de carrito.
  - Archivos: modifica `place-order.use-case.ts` y `place-order.use-case.spec.ts`.
  - Hace (D8 pasos 2 y 3; D9 «Consumo» y «`ref`»): paso 2: si la clave existe con la misma huella, espera como en 10.2 y devuelve el pedido con `replayed: true`; con otra huella, `OrderIdempotencyConflictError`. Paso 3, antes de registrar a la clienta: `CartCode.parse` y `carts.findByCode`; si no existe, venció (`statusAt(now)`) o está consumido, lanza `CartCodeNotFoundError`, `CartCodeExpiredError` o `CartCodeConsumedError` sin registrar ni crear nada; si sirve, toma sus líneas y su `ref` (el del carrito manda). En el paso 5, una variante del carrito ausente, inactiva o no publicada da 422 en `cartLines[i].variantId` sin gastar el código.
  - Pruebas: partes de aplicación de OL «Retry with the same key» y OL «Retry while the order is still in transit»; OL «Sequential retry after the cart code was consumed»; OL «Retry does not count twice for the cap»; OL «Same key, different content»; OL «Same lines in another order»; parte de aplicación de OL «Same key at the same time with the same cart code»; OL «Variant unpublished after the cart was issued»; OL «Both refs»; parte de aplicación de OL «Ref from the cart»; OL «Customer not registered when the cart code is refused»; CC «Expired code» al crear (con `FakeClock`); CC «Unknown code on create»; CC «Consumed code rejected»; CC «Order refused by the pair limit».
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/place-order.use-case.spec.ts`; 2) el hook.
  - Depende de: 10.2.

- [ ] 10.4 [application] `ReconcileOrderUseCase`.
  - Archivos: crea `services/api/src/orders/application/use-cases/reconcile-order.use-case.ts` y `services/api/src/orders/application/use-cases/reconcile-order.use-case.spec.ts`.
  - Hace (D6 «Las reservas avisan; el pedido lee» y «Suscriptores»): recibe `{ orderId, reservationId }` (`orderId` es el `holderRef` del aviso, o nulo). Si `orderId` no es un uuid, no consulta con él; busca por `orderId` o, si no hay, con `findIdByReservationId`; si no hay pedido, devuelve `null`. Si hay: `readAt = clock.now()`, `listByHolder(orderId)` fuera de la transacción; si la lectura lanza, `modify(id, (o) => o.reconcileWithoutRead(now, reservingTimeoutSeconds))` y devuelve `readError`; si no, `modify(id, (o) => o.reconcile(read, readAt, now, reservingTimeoutSeconds))`. Devuelve `{ order, readError, ignored }`. No registra nada.
  - Pruebas: OL «The notice content is not used»; OL «Repeated notice»; OL «Notice of a previous attempt»; parte de aplicación de OL «Notice without a holder» (busca por la reserva); parte de aplicación de OL «Notice without an order» (`null`, también con un `holderRef` que no es uuid); parte de aplicación de OL «Row of an unknown line» (`ignored`); parte de aplicación de OL «Read error on an overdue reserving order» (con `failFor`); SE «Reservation fact delivered twice».
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/reconcile-order.use-case.spec.ts`; 2) el hook.
  - Depende de: 10.2, 8.6.

- [ ] 10.5 [application] `ConfirmPaymentUseCase`.
  - Archivos: crea `services/api/src/orders/application/use-cases/confirm-payment.use-case.ts` y `services/api/src/orders/application/use-cases/confirm-payment.use-case.spec.ts`. Suma `ConfirmPaymentCommand { orderId; confirmedBy; maxWaitMs?: number }`.
  - Hace (D6 «Confirmar pago, paso a paso»), una función privada por paso, de 25 líneas como máximo, cada una con su propia hora del reloj: 1) `listByHolder`; 2) `modify` con `reconcile` y `confirmPayment`, que devuelve el `ConfirmStep`; 3) si es `FREEZE`, `freezeAll(orderId, reservationIds, now)` sin transacción abierta; 4) `modify` con `completeConfirmation`; 5) si algún paso dio `CONFLICT`, lanza `OrderTransitionConflictError` después de su `modify`; si no, espera (como 10.2) hasta salir de `RESERVING` y `CONFIRMING`. Un id desconocido da `OrderNotFoundError`.
  - Pruebas: partes de aplicación de OL «Confirm twice» y OL «Confirm twice at the same time»; OL «Confirm a confirming order» en la aplicación; OL «Confirm a closed order» y OL «Confirm an order that the same call rejects» en la aplicación (409 con el pago anotado y guardado); OL «Confirm again after a crash between freezing and saving» y OL «Crash after claiming and nobody confirms again» (con `failModifyOnCall(2)`); OL «Other reservations after freezing» (con `onFreeze`); OL «Reserved order with an expired line is reconciled before paying late»; OL «Reserved order whose reservation cannot be frozen» en la aplicación; parte de aplicación de OL «Late payment is not capped» y de OL «Shorter wait per call on confirm».
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/confirm-payment.use-case.spec.ts`; 2) el hook.
  - Depende de: 10.4, 8.7.

- [ ] 10.6 [application] `CancelOrderUseCase`, `GetOrderUseCase` y la lista blanca de resultados.
  - Archivos: crea `services/api/src/orders/application/use-cases/cancel-order.use-case.ts`, `services/api/src/orders/application/use-cases/get-order.use-case.ts`, `services/api/src/orders/application/use-cases/cancel-get-order.use-case.spec.ts` y `services/api/src/orders/application/use-cases/order-results-whitelist.spec.ts`. Suma `CancelOrderCommand { orderId }` y `GetOrderQuery { orderId: string; onlyPaid: boolean }`.
  - Hace (D6 «Cancelar»; D11): `CancelOrderUseCase` lee con `listByHolder` y en un `modify` concilia y llama a `cancel`; si devuelve `CONFLICT`, lanza `OrderTransitionConflictError` después de `modify`, con lo conciliado ya guardado. `GetOrderUseCase` lanza `OrderNotFoundError` si el id no es un uuid, no existe, o `onlyPaid` y el pedido no está `PAID`.
  - Pruebas: OL «Cancel twice»; OL «Cancel a paid order»; partes de aplicación de OL «Cancel reconciles first» y OL «Cancel an order that reconciles to paid» (409 y el pedido queda `PAID`); parte de aplicación de OL «Dispatch reads an unpaid order»; OL «No personal keys in results» (recorre cada resultado, también los objetos anidados, y no aparece `phone`, `name`, `customerName`, `customerPhone` ni `recipientName`, y sí `customerId`).
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases`; 2) el hook.
  - Depende de: 10.5, 8.8.

- [ ] 10.7 [application] `GetOrderContactUseCase` y `ListOpenOrdersByCustomerUseCase`.
  - Archivos: crea `services/api/src/orders/application/use-cases/get-order-contact.use-case.ts`, `services/api/src/orders/application/use-cases/list-open-orders-by-customer.use-case.ts` y `services/api/src/orders/application/use-cases/customer-orders.use-cases.spec.ts`.
  - Hace (D7): `GetOrderContactUseCase.execute(orderId)` devuelve `{ customerPhone, customerName, recipientName }`; `ListOpenOrdersByCustomerUseCase.execute(customerId)` devuelve los `RESERVING`, `RESERVED` y `CONFIRMING` sin datos personales.
  - Pruebas: OL «Open orders only»; «el contacto trae el teléfono y el nombre de la clienta y el nombre de quien recibe».
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/customer-orders.use-cases.spec.ts`; 2) el hook.
  - Depende de: 10.6.

- [ ] 10.8 [application] `ReconcileOpenOrdersUseCase`, la conciliación periódica.
  - Archivos: crea `services/api/src/orders/application/use-cases/reconcile-open-orders.use-case.ts` y `services/api/src/orders/application/use-cases/reconcile-open-orders.use-case.spec.ts`.
  - Hace (D6 «Conciliación periódica»): `execute(afterId: string | null)` llama a `findForReconciliation(afterId, now - closedWatchSeconds * 1000, 100)` y a `ReconcileOrderUseCase` para cada id. Devuelve `{ reconciled, failed: [{ orderId, error }], lastId }` (D6) y, para que `OrdersReconciler` los registre, `readErrors: [{ orderId, error }]` e `ignored: [{ orderId, reservationIds }]` con lo que devolvió `ReconcileOrderUseCase` (ver informe). Un error con un pedido no detiene a los demás. El cursor lo guarda `OrdersReconciler` (tarea 11.10).
  - Pruebas, con `FakeClock`: parte de aplicación de OL «Reservation command never answered»; parte de aplicación de OL «Sales applied but the notice was lost»; OL «Confirming with live reservations waits»; OL «Closed orders are watched for a while» (899 s sí, 900 s no); parte de aplicación de OL «Sale after a cancellation with its notice lost»; OL «At most 100 per pass, evenly»; parte de aplicación de OL «An error does not stop the pass»; parte de aplicación de OL «Read error on an overdue reserving order».
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/reconcile-open-orders.use-case.spec.ts`; 2) el hook.
  - Depende de: 10.7.

- [ ] 10.9 [application] `IssueCartUseCase`.
  - Archivos: crea `services/api/src/orders/application/dtos/cart.dtos.ts`, `services/api/src/orders/application/use-cases/issue-cart.use-case.ts` y `services/api/src/orders/application/use-cases/issue-cart.use-case.spec.ts`.
  - Hace (D9): valida `ref` y tamaño (422 en `ref` y `lines`); `pricing.price`: ausente, inactiva o no publicada da 422 en `lines[i].variantId`; después de validar y antes de insertar, `purgeExpired(now, 100)`; genera e `insert`, y reintenta hasta 3 veces (4 intentos); si los cuatro chocan, lanza `CartCodeUnavailableError` sin guardar nada. Devuelve `{ code, expiresAt }`. `execute` llama a una función privada por paso.
  - Pruebas: CC «Cart issued»; CC «Empty cart»; CC «Unpublished variant»; CC «Variant of an inactive category»; CC «Inactive variant of a published product»; CC «Unknown variant»; CC «Cart too large»; CC «Invalid ref»; CC «Code collision is retried» (`CollidingCartsRepository` con 2); CC «Every attempt collides» (con 4: `CartCodeUnavailableError` y ningún carrito); parte de aplicación de CC «Purge on issue».
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/issue-cart.use-case.spec.ts`; 2) el hook.
  - Depende de: 9.6, 9.1.

- [ ] 10.10 [application] `ReadCartUseCase`.
  - Archivos: crea `services/api/src/orders/application/use-cases/read-cart.use-case.ts` y `services/api/src/orders/application/use-cases/read-cart.use-case.spec.ts`. Amplía `cart.dtos.ts`.
  - Hace (D7 «`ReadCart` y el agente»; D9 «`GET /carts/:code`»): `{ status: 'NOT_FOUND' }`, `{ status: 'EXPIRED' }`, `{ status: 'CONSUMED', orderId }` o `{ status: 'VALID', code, ref, expiresAt, lines, totalCents }` (`ref` nulo si el carrito no lo trae), con cada línea (`variantId`, `productName`, `size`, `color`, `sku`, `units`, `priceCents`, `subtotalCents`, `available`, `enough`) recalculada en cada lectura. Un código mal formado da `NOT_FOUND`. Leer no consume.
  - Pruebas: CC «Read twice before reserving»; CC «Line details»; CC «Availability changes between reads»; CC «Unknown code»; CC «Consumed code tells its order»; CC «Ambiguous letters»; parte de aplicación de CC «Altered price ignored»; CC «Expired code» al leer (con `FakeClock`).
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/read-cart.use-case.spec.ts`; 2) el hook.
  - Depende de: 10.9, 10.3.


## 11. Infraestructura del pedido

- [ ] 11.1 [infrastructure] `TypeOrmCartsRepository` y el esqueleto de `OrdersModule`.
  - Archivos: crea `services/api/src/orders/infrastructure/persistence/typeorm-carts.repository.ts`, `services/api/src/orders/orders.module.ts`, `services/api/test/orders/orders-sql.ts` (`insertCustomer(db)` e `insertOrderVariant(db)`) y `services/api/test/orders/typeorm-orders.e2e-spec.ts`. Modifica `services/api/src/app.module.ts` (agrega `OrdersModule`).
  - Hace (D9): `insert`: `INSERT INTO carts (code, lines, ref, expires_at, created_at) VALUES ($1, $2::jsonb, $3, $4, $5) ON CONFLICT (code) DO NOTHING RETURNING code`; `purgeExpired(now, limit)`: `DELETE FROM carts WHERE ctid IN (SELECT ctid FROM carts WHERE expires_at <= $1 AND consumed_at IS NULL LIMIT $2)`; `findByCode`: `SELECT`. `OrdersModule` empieza con `{ provide: CARTS_REPOSITORY, useClass: TypeOrmCartsRepository }`.
  - Pruebas: `typeorm-orders.e2e-spec.ts` corre `cartsRepositoryContract('TypeORM + Postgres', …)` con `truncateAll` en la fábrica.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts`; 2) el hook.
  - Depende de: 9.1, 2.2.

- [ ] 11.2 [infrastructure] `TypeOrmOrdersRepository`: filas, conversión y `create` sin guardas.
  - Archivos: crea `services/api/src/orders/infrastructure/persistence/order.rows.ts` y `services/api/src/orders/infrastructure/persistence/typeorm-orders.repository.ts`. Modifica `orders.module.ts` (`ORDERS_REPOSITORY`) y amplía `typeorm-orders.e2e-spec.ts`.
  - Hace (D6 «Acciones directas»): `create` en una transacción inserta el pedido con `RETURNING number`, `assignNumber(Number(number))`, inserta las líneas (con `reject_reason`) y publica `pullEvents()` con `EventOutbox.publish` y el mismo `manager`. En esta tarea la búsqueda de la clave, el tope y el código (pasos 1 a 3 de D8) lanzan `new Error('tarea 11.3')` si la guarda los pide salvo la clave nueva; los otros seis métodos lanzan `new Error('no implementado: tarea 11.4')`.
  - Pruebas: corre `ordersCreateContract('TypeORM + Postgres', …)` salvo el caso de `findByIdempotencyKey`, que se activa en 11.4.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts`; 2) el hook.
  - Depende de: 11.1, 9.2.

- [ ] 11.3 [infrastructure] `create` con candados, tope y consumo del código.
  - Archivos: modifica `typeorm-orders.repository.ts` (`create`) y amplía `typeorm-orders.e2e-spec.ts`.
  - Hace (D8 «Orden de los pasos en `OrdersRepository.create`»), en la misma transacción y con una función privada por paso, de 25 líneas como máximo:
    1. `SELECT pg_advisory_xact_lock($1, hashtext($2))` con `NS_ORDER_IDEMPOTENCY` y la clave; busca la clave; misma huella devuelve `{ order, replayed: true }`, otra lanza `OrderIdempotencyConflictError`.
    2. Si `pairLimit` no es nulo: `pg_advisory_xact_lock(NS_ORDER_CUSTOMER, hashtext(customerId))` y `SELECT COALESCE(SUM(l.units), 0)::int FROM order_lines l JOIN orders o ON o.id = l.order_id WHERE o.customer_id = $1 AND o.status IN ('RESERVING','RESERVED','CONFIRMING')`; si con el pedido se pasa, `PairLimitExceededError`.
    3. Si hay código: `UPDATE carts SET consumed_at = $now, order_id = $pedido WHERE code = $1 AND consumed_at IS NULL AND expires_at > $now`; sin filas, lee y lanza `CartCodeConsumedError`, `CartCodeExpiredError` o `CartCodeNotFoundError`.
    4. Inserta con `INSERT INTO orders (...) VALUES (...) ON CONFLICT (idempotency_key) DO NOTHING RETURNING id`. Si no devuelve fila, otra petición guardó la clave: vuelve a leerla en la misma transacción y la trata como el paso 1; como el paso 3 ya consumió el código en esta transacción, la deshace antes de devolver (lanza un error interno que el repositorio atrapa fuera de `transaction` y convierte en el resultado del paso 1), para no gastar el código.
  - Pruebas: corre `ordersGuardContract('TypeORM + Postgres', …)` con todos sus casos.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts`; 2) el hook.
  - Depende de: 11.2, 1.4.

- [ ] 11.4 [infrastructure] `modify<T>` y las lecturas de pedidos.
  - Archivos: modifica `typeorm-orders.repository.ts` y amplía `typeorm-orders.e2e-spec.ts`.
  - Hace («Puertos nuevos y firmas»): `modify<T>` en una transacción con `SELECT … FOR UPDATE` (sin fila, `OrderNotFoundError`), `fn`, `UPDATE orders` (con `status_since`), `UPDATE order_lines` por línea (`reservation_id`, `reservation_status`, `reject_reason`), publica `pullEvents()` y devuelve `{ order, result }`. `findByIdempotencyKey`, `findById`, `findOpenByCustomer`, `findIdByReservationId` (`SELECT order_id FROM order_lines WHERE reservation_id = $1`) y `findForReconciliation(afterId, closedSince, limit)`: `SELECT id FROM orders WHERE status <> 'PAID' AND ($1::uuid IS NULL OR id > $1) AND (status IN ('RESERVING','RESERVED','CONFIRMING') OR status_since > $2) ORDER BY id LIMIT $3`, por el índice `IDX_orders_reconcile`.
  - Pruebas: corre `ordersModifyContract('TypeORM + Postgres', …)` y el caso de `findByIdempotencyKey` de `ordersCreateContract`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts`; 2) el hook.
  - Depende de: 11.3, 9.4.

- [ ] 11.5 [infrastructure] `SqlCatalogPricing`.
  - Archivos: crea `services/api/src/orders/infrastructure/persistence/sql-catalog-pricing.ts`. Modifica `orders.module.ts` (`CATALOG_PRICING`) y amplía `typeorm-orders.e2e-spec.ts`.
  - Hace (D9): una consulta: `SELECT v.id, v.sku, p.name AS product_name, v.size, v.color, v.price_cents, COALESCE(s.on_hand - s.reserved, 0) AS available, (v.active AND ${PUBLISHED}) AS published FROM product_variants v JOIN products p ON p.id = v.product_id JOIN categories c ON c.id = p.category_id LEFT JOIN stock_levels s ON s.variant_id = v.id WHERE v.id = ANY($1::uuid[])`, con `PUBLISHED` de `published.sql.ts` y la variante pedida activa. Los ids que no son uuid se descartan antes.
  - Pruebas: corre `catalogPricingContract('SQL + Postgres', …)`; «una consulta por llamada» con `vi.spyOn(dataSource, 'query')` para 1 y 5 variantes.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts`; 2) el hook.
  - Depende de: 11.1, 9.6, 1.5.

- [ ] 11.6 [infrastructure] `InventoryOrderReservationsAdapter`.
  - Archivos: crea `services/api/src/orders/infrastructure/inventory/inventory-order-reservations.adapter.ts`. Modifica `orders.module.ts` (`imports: [InventoryModule]`, `ORDER_RESERVATIONS`) y amplía `typeorm-orders.e2e-spec.ts`.
  - Hace (D3): `listByHolder` llama a `ListHolderReservationsUseCase` y convierte a `ReservationSnapshot`; `freezeAll(holderRef, ids, now)` llama a `FreezeHolderReservationsUseCase`. No usa el repositorio de inventario.
  - Pruebas: corre `orderReservationsContract('inventario + Postgres', …)` con reservas sembradas por `insertReservation`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts`; 2) el hook.
  - Depende de: 11.1, 9.5, 6.7.

- [ ] 11.7 [infrastructure] `CustomersDirectoryAdapter`.
  - Archivos: crea `services/api/src/orders/infrastructure/customers/customers-directory.adapter.ts`. Modifica `orders.module.ts` (`imports: [CustomersModule]`, `CUSTOMER_DIRECTORY`) y amplía `typeorm-orders.e2e-spec.ts`.
  - Hace (D10): `register` con `RegisterCustomerUseCase`, que traduce `InvalidPhoneNumberError` a `FieldValidationError` en `customer.phone` y `InvalidCustomerNameError` en `customer.name`; `find` con `FindCustomerUseCase`.
  - Pruebas: corre `customerDirectoryContract('clientas + Postgres', …)`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts`; 2) el hook.
  - Depende de: 11.1, 9.5, 7.3.

- [ ] 11.8 [infrastructure] `PollingSettleWaiter`, `ORDER_SETTINGS` y el reloj del módulo.
  - Archivos: crea `services/api/src/orders/infrastructure/settle/polling-settle-waiter.ts` y `services/api/src/orders/infrastructure/settle/polling-settle-waiter.spec.ts`. Modifica `orders.module.ts` y amplía `typeorm-orders.e2e-spec.ts`.
  - Hace (D7 «Cómo espera `PollingSettleWaiter`» y «La ayuda de espera `SLEEP`»; D12): inyecta `ORDERS_REPOSITORY`, `CLOCK`, `ORDER_SETTINGS` y `SLEEP`; lee con `findById`; si `settled` o `clock.now() >= inicio + timeoutMs`, devuelve; si no, `sleep(settlePollMs)`. `OrdersModule` suma `ClockModule` (que provee `CLOCK` y `SLEEP`), `ORDER_SETTINGS` con `useFactory` (`settlePollMs: 100`, `closedWatchSeconds` de `RESERVATION_CONFIRM_HOLD_SECONDS`, los demás de sus variables) y `SETTLE_WAITER`.
  - Pruebas: `polling-settle-waiter.spec.ts` corre `settleWaiterContract` con `InMemoryOrdersRepository`, `FakeClock` y `FakeSleep`; `typeorm-orders.e2e-spec.ts` lo corre con `TypeOrmOrdersRepository`.
  - Verifica: 1) `pnpm --dir services/api test src/orders/infrastructure/settle/polling-settle-waiter.spec.ts`; 2) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts`; 3) el hook.
  - Depende de: 11.4, 9.6, 1.3.

- [ ] 11.9 [infrastructure] Cableado de `OrdersModule` con sus casos de uso.
  - Archivos: modifica `orders.module.ts` y crea `services/api/test/orders/orders-wiring.e2e-spec.ts`.
  - Hace (D1; Ubicación, `orders`): registra `PlaceOrderUseCase`, `ConfirmPaymentUseCase`, `CancelOrderUseCase`, `ReconcileOrderUseCase`, `ReconcileOpenOrdersUseCase`, `GetOrderUseCase`, `GetOrderContactUseCase`, `ListOpenOrdersByCustomerUseCase`, `IssueCartUseCase` y `ReadCartUseCase`.
  - Pruebas: `app.get` resuelve los diez y todos los tokens de `orders`; con `startApp()`, `ORDER_SETTINGS` es `{ maxPairsPerCustomer: 2, settleWaitMs: 0, settlePollMs: 100, reservingTimeoutSeconds: 120, closedWatchSeconds: 900, cartMaxLines: 10, cartMaxUnits: 10, cartTtlSeconds: 86400 }`.
    - OL «Shorter wait per call on create»: con `ORDER_SETTLE_WAIT_MS` 5000 y la cola apagada, `PlaceOrderUseCase` con `maxWaitMs: 0` devuelve `RESERVING` en menos de 1000 ms.
    - OL «Longer wait per call is capped»: con `ORDER_SETTLE_WAIT_MS: '1000'` y `overrides` con un `FakeClock` en `CLOCK` y `FakeSleep` en `SLEEP`, `maxWaitMs: 60000` devuelve `RESERVING` cuando el reloj marca 1000 ms desde el inicio.
    - OL «Shorter wait per call on confirm»: igual con `ConfirmPaymentUseCase` sobre un pedido `RESERVED`. Los suscriptores todavía no existen (tarea 12.2), así que el pedido se lleva a `RESERVED` así: se crea con `PlaceOrderUseCase`, se inserta su reserva `ACTIVE` con `insertReservation` (titular = id del pedido, línea 1, id = el `reservationId` de la línea) y se llama a `app.get(ReconcileOrderUseCase).execute({ orderId, reservationId: null })`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/orders-wiring.e2e-spec.ts`; 2) el hook.
  - Depende de: 11.5, 11.6, 11.7, 11.8, 10.10, 10.8.

- [ ] 11.10 [infrastructure] `OrdersReconciler`.
  - Archivos: crea `services/api/src/orders/infrastructure/queue/orders-reconciler.ts` y `services/api/src/orders/infrastructure/queue/orders-reconciler.spec.ts`. Modifica `orders.module.ts` y amplía `orders-wiring.e2e-spec.ts`.
  - Hace (D6 «Conciliación periódica»), con el patrón de `ReservationSweeper` y `SLEEP`: mismo interruptor y periodo (`RESERVATION_SWEEPER`, `RESERVATION_SWEEP_MS`); `runPass()` llama al caso de uso con el último id guardado en memoria; si trae 100 no espera; si trae menos, vuelve el cursor a `null` y pide `sleep(RESERVATION_SWEEP_MS)`; registra con `this.logger.error` cada `failed` y cada `readErrors` (con el id del pedido) y con `this.logger.warn` cada `ignored`. Si la pasada entera lanza, registra y espera el periodo.
  - Pruebas: `orders-reconciler.spec.ts`, con un caso de uso falso y `FakeSleep`: OL «A full pass runs the next one without waiting» (100: sin pausa; 50: una pausa de `RESERVATION_SWEEP_MS`); el cursor avanza y vuelve a `null`; OL «An error does not stop the pass» y OL «Row of an unknown line» en el registro (logger de prueba); una pasada que lanza registra y pide la pausa; con `off` no arranca. `orders-wiring.e2e-spec.ts`: SR «Sweep turned off» (con `RESERVATION_SWEEPER=off`, `RESERVATION_SWEEP_MS=100`, `ORDER_RESERVING_TIMEOUT_SECONDS=5`, la cola encendida y el despachador apagado: tras 1500 ms de espera real, ningún `EXPIRE` y el pedido sigue `RESERVING`) y, con el barrido encendido, un pedido `RESERVING` con `status_since` 10 s atrás queda `EXPIRED` con `RESERVING_TIMEOUT` en menos de 3 s (plazo del `it`, 10 000 ms).
  - Verifica: 1) `pnpm --dir services/api test src/orders/infrastructure/queue/orders-reconciler.spec.ts`; 2) `pnpm --dir services/api test:e2e test/orders/orders-wiring.e2e-spec.ts`; 3) el hook.
  - Depende de: 11.9.

## 12. Suscriptores

- [ ] 12.1 [infrastructure] `OrderEventReader` y `OrderEventsSubscriber` (inventario).
  - Archivos: crea `services/api/src/inventory/infrastructure/events/order-event.reader.ts`, `services/api/src/inventory/infrastructure/events/order-events.subscriber.ts`, `services/api/src/inventory/infrastructure/events/order-events.subscriber.spec.ts` y `services/api/test/inventory/order-events-subscriber.e2e-spec.ts`. Modifica `inventory.module.ts`, el comentario de `services/api/src/shared/application/events/event-subscriber.registry.ts` y `services/api/test/inventory/inventory-api.e2e-spec.ts`.
  - Hace (D6 «Suscriptores»; D2 «Encolado»): nombre `inventory.order-events`, registro en el constructor. El lector Zod valida `order.placed`, `order.payment_confirmed`, `order.cancelled`, `order.rejected` y `order.expired`; otros tipos dan `null`. Una llamada a `EnqueueReservationCommandUseCase` por evento: `order.placed` da los `RELEASE` de `release` y después los `RESERVE` de `lines`; `order.payment_confirmed` da un `SELL` por línea con `holderRef` (el `orderId`), `lineNo`, `orderNumber` y `confirmedBy`; los otros tres, los `RELEASE`.
  - Pruebas: `order-events.subscriber.spec.ts`: el lector recibe los payloads reales de las clases de `orders` (`OrderPlaced`, `OrderPaymentConfirmed`, `OrderCancelled`, `OrderRejected`, `OrderExpired`); `RELEASE` antes que `RESERVE`; SR «Unknown event type». `order-events-subscriber.e2e-spec.ts`: SCQ «Reservation command enqueued by the system»; SR «Repeated delivery of an order event»; SR «Unknown event type» en Postgres. `inventory-api.e2e-spec.ts`: cambian tres aserciones que cuentan entregas, porque cada evento crea ahora además una entrega por suscriptor de producción (`n = app.get(EventSubscriberRegistry).names().length`): la de la línea 229 (`[1, 2]` pasa a `[1, 2 + n]`) y las de las líneas 287 y 288 (`pending: 2` pasa a `pending: 2 + n`, y `pending: 1` a `pending: 1 + n`).
  - Verifica: 1) `pnpm --dir services/api test src/inventory/infrastructure/events/order-events.subscriber.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/order-events-subscriber.e2e-spec.ts`; 3) `pnpm --dir services/api test:e2e test/inventory/inventory-api.e2e-spec.ts`; 4) el hook.
  - Depende de: 6.1, 8.2, 3.1, 0.1.

- [ ] 12.2 [infrastructure] `ReservationEventReader` y `ReservationEventsSubscriber` (pedidos).
  - Archivos: crea `services/api/src/orders/infrastructure/events/reservation-event.reader.ts`, `services/api/src/orders/infrastructure/events/reservation-events.subscriber.ts`, `services/api/src/orders/infrastructure/events/reservation-events.subscriber.spec.ts` y `services/api/test/orders/reservation-events-subscriber.e2e-spec.ts`. Modifica `orders.module.ts`.
  - Hace (D6 «Suscriptores»): nombre `orders.reservation-events`. El lector Zod valida los seis `reservation.*` (acepta `status: null`) y da `null` para otros tipos. Toma `holderRef` y `reservationId` y llama a `ReconcileOrderUseCase`; si devuelve `null`, `this.logger.warn` con la reserva y termina sin error; si trae `readError`, lo registra con `this.logger.error` y termina sin error; cada fila `ignored` se registra con `this.logger.warn`. Nunca congela.
  - Pruebas: el lector recibe los payloads reales de `ReservationActivated` … `ReservationSaleRejected` (también uno sin fila con `status: null`); SE «Unknown event type is ignored»; OL «Notice without an order» (con el logger de prueba). La e2e: un `reservation.activated` publicado para un pedido `RESERVING` con su reserva `ACTIVE` lo deja `RESERVED` tras `drainAll`; OL «Notice without a holder» (el aviso sin `holderRef` encuentra el pedido por la reserva).
  - Verifica: 1) `pnpm --dir services/api test src/orders/infrastructure/events/reservation-events.subscriber.spec.ts`; 2) `pnpm --dir services/api test:e2e test/orders/reservation-events-subscriber.e2e-spec.ts`; 3) `pnpm --dir services/api test:e2e test/inventory/inventory-api.e2e-spec.ts`; 4) el hook.
  - Depende de: 11.9, 4.4, 3.1.

- [ ] 12.3 [infrastructure] Ayudas de prueba para llevar un pedido a un estado.
  - Archivos: crea `services/api/test/support/orders.ts` y `services/api/test/orders/order-helpers.e2e-spec.ts`.
  - Hace: `placeTestOrder(app, { lines, source?, phone?, key? })` crea un pedido con `PlaceOrderUseCase` (clave aleatoria si no llega) y devuelve su id; `bringOrderTo(app, orderId, status)` lo avanza con los casos de uso, `drainAll` y `expireNow`: `RESERVED` (`drainAll`), `CONFIRMING` (`ConfirmPaymentUseCase` con `maxWaitMs: 0`, sin `drainAll`), `PAID` (`CONFIRMING` y `drainAll`), `EXPIRED` (`RESERVED` y `expireNow` con su reserva, `drainAll`), `CANCELLED` (`CancelOrderUseCase`). Las dos usan la hora de `CLOCK`.
  - Pruebas: `order-helpers.e2e-spec.ts` lleva un pedido a cada uno de los cinco estados y comprueba el estado.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/order-helpers.e2e-spec.ts`; 2) el hook.
  - Depende de: 12.1, 12.2, 6.5.

- [ ] 12.4 [infrastructure] e2e del pedido por la cola y los avisos: apartar, cancelar, vender y cierre previo.
  - Archivos: crea `services/api/test/orders/order-flow.e2e-spec.ts`.
  - Hace: `startApp()` (trabajadores apagados), `resetCatalog`, `stockedVariant`, `placeTestOrder`, `bringOrderTo` y `drainAll`; plazo de 30 000 ms en cada `it`.
  - Pruebas: OL «Pairs reserved»; OL «Multi-variant cart with stock»; OL «Cancel a reserved order» y SR «Cancelled order releases its pair»; OL «Sale applied» (`PAID` sin motivo de atención, `order.paid`, un movimiento `SALE`); SR «Release that arrives before its reservation» provocado (la entrega de `order.placed` a `inventory.order-events` se corre 1 h, se cancela y `drainAll`, se devuelve y `drainAll`: el `RESERVE` queda `NOT_APPLICABLE` y `reserved` en 0); OL «Reservation activated after cancelling»; OL «Shape of order.placed and order.payment_confirmed»; SR «Reasons and operators of a full cycle» (el `EXPIRE` con `expireNow`); OL «Common fields of every order event» y CR «Order event» (ningún `payload::text` contiene el teléfono, el nombre ni el `recipientName`).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/order-flow.e2e-spec.ts`; 2) el hook.
  - Depende de: 12.3.

- [ ] 12.5 [infrastructure] e2e del pedido: fallos de procesamiento y ventas parciales.
  - Archivos: crea `services/api/test/orders/order-failures.e2e-spec.ts`.
  - Hace: trabajadores apagados, ayudas de 12.3 y, para agotar un comando, `app.get(STOCK_COMMAND_PROCESSING).processNext(throwsFor(variante), futuro)` con un `futuro` que avanza 1 h por vuelta hasta `null`. Plazo de 30 000 ms en cada `it`.
  - Pruebas: OL «Reservation processing failed without payment»; OL «Stock processing failed with a claimed payment»; OL «Partial sale then late payment» (termina `PAID` con dos movimientos `SALE`); OL «Sale that arrives after the sale failure» (dos `order.attention_required`: `SALE_NOT_APPLIED` y después `SALE_AFTER_CLOSE`); OL «Line already held by a sold reservation» (el aviso `reservation.sold` se pierde con `failingSubscriber('orders.reservation-events')`).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/order-failures.e2e-spec.ts`; 2) el hook.
  - Depende de: 12.4, 0.4, 5.6.

- [ ] 12.6 [infrastructure] e2e del pedido: avisos perdidos y conciliación.
  - Archivos: crea `services/api/test/orders/order-lost-notices.e2e-spec.ts`.
  - Hace: `startApp({ overrides: [{ token: CLOCK, useValue: fakeClock }, { token: <suscriptor>, useValue: failingSubscriber(<nombre>) }], beforeInit })` con `exhaustDeliveries` para dejar la entrega en «necesita revisión»; un `describe` por suscriptor reemplazado. Plazo de 30 000 ms en cada `it`.
  - Pruebas: OL «Sales applied but the notice was lost» y OL «Sale after a cancellation with its notice lost» (con `ReconcileOpenOrdersUseCase` y el reloj adelantado 120 s o 100 s); OL «Reservation command never answered»; OL «Sale never requested» (el reloj avanza 15 min y corren el barrido y la conciliación); OL «Confirm an order that the same call rejects»; OL «Cancel reconciles first»; OL «Cancel an order that reconciles to paid»; OL «Reserved order with an expired line is reconciled before paying late»; OL «The notice content is not used» en Postgres.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/order-lost-notices.e2e-spec.ts`; 2) el hook.
  - Depende de: 12.5, 11.10.

- [ ] 12.7 [infrastructure] e2e del pedido: vencimientos y pago tardío.
  - Archivos: crea `services/api/test/orders/order-expiry.e2e-spec.ts`.
  - Hace: un `describe` con `startApp({ env: { RESERVATION_TTL_SECONDS: '1', RESERVATION_SWEEP_MS: '100', RESERVATION_SWEEPER: 'on', STOCK_QUEUE_WORKER: 'on', EVENT_DISPATCHER: 'on' } })`, y otro con los trabajadores apagados y un `FakeClock` en `CLOCK` (barrido apagado). Plazo de 30 000 ms en cada `it` del primero (sondeo cada 200 ms hasta ver el estado esperado) y de 10 000 ms en el segundo.
  - Pruebas: OL «Reservation expires»; OL «Reservation expires with a claimed payment»; OL «Expired order keeps its reason and releases»; OL «Sale not applied»; OL «Reserved order whose reservation cannot be frozen» (reloj inyectado pasado el vencimiento); OL «Own reservation does not block the late payment» y SR «Release before reserve in a late payment»; OL «Release of a new attempt»; OL «Reason cleared by a new attempt» (cola detenida).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/order-expiry.e2e-spec.ts`; 2) el hook.
  - Depende de: 12.6.

## 13. Rutas

- [ ] 13.1 [shared] Un solo `ThrottlerModule` con los throttlers `login` y `cart-issue`.
  - Archivos: crea `services/api/src/shared/infrastructure/http/throttling.module.ts`, `services/api/src/orders/infrastructure/http/cart-issue-throttler.guard.ts`, `services/api/src/shared/infrastructure/http/throttling.spec.ts` y `services/api/test/shared/throttling.e2e-spec.ts`. Modifica `services/api/src/identity/identity.module.ts` (quita `ThrottlerModule.forRoot(LOGIN_THROTTLER)`, línea 43), `services/api/src/identity/infrastructure/http/login-throttler.guard.ts` (las constantes pasan a `throttling.module.ts`) y `services/api/src/app.module.ts`.
  - Hace (D9 «Límite por IP»): `ThrottlerModule.forRootAsync` con `[{ name: 'login', ttl: LOGIN_ATTEMPTS_WINDOW_MS, limit: LOGIN_ATTEMPTS_LIMIT }, { name: 'cart-issue', ttl: CART_ISSUE_WINDOW_SECONDS * 1000, limit: CART_ISSUE_LIMIT }]`. Cada guard sobrescribe `protected handleRequest(requestProps)` y devuelve `true` sin llamar a `super` si `requestProps.throttler.name` no es el suyo. `CartIssueThrottlerGuard.getTracker` devuelve `cart:<request.ip>`.
  - Pruebas: `throttling.spec.ts`: cada guard ignora el throttler del otro nombre. `throttling.e2e-spec.ts` con `CART_ISSUE_LIMIT: '1'`: 5 inicios de sesión fallidos dan 401 y el sexto 429. `test/identity/auth-login.e2e-spec.ts` sigue pasando.
  - Verifica: 1) `pnpm --dir services/api test src/shared/infrastructure/http/throttling.spec.ts`; 2) `pnpm --dir services/api test:e2e test/shared/throttling.e2e-spec.ts`; 3) `pnpm --dir services/api test:e2e test/identity/auth-login.e2e-spec.ts`; 4) el hook.
  - Depende de: 1.1, 0.2.

- [ ] 13.2 [infrastructure] `POST /public/carts`.
  - Archivos: crea `services/api/src/orders/infrastructure/http/carts.dto.ts`, `services/api/src/orders/infrastructure/http/public-carts.controller.ts` y `services/api/test/orders/carts-issue-api.e2e-spec.ts`. Modifica `orders.module.ts`.
  - Hace (D9; D11 «400 o 422»): `@Public()`, `CartIssueThrottlerGuard`, 201 `{ code, expiresAt }`. El esquema Zod valida solo forma (`lines` lista de objetos con `variantId` texto y `units` entero; `ref` texto opcional); los 422 salen del caso de uso; Zod descarta un `price`.
  - Pruebas: CC «Cart issued»; CC «Altered price ignored» en la emisión; CC «Empty cart», CC «Unpublished variant», CC «Variant of an inactive category», CC «Inactive variant of a published product», CC «Unknown variant», CC «Cart too large», CC «Invalid ref» (422 y ningún carrito); CC «Purge on issue»; CC «Limit reached» (`CART_ISSUE_LIMIT: '2'`); CC «Client IP behind the shop server» y CC «Login limit unchanged» (`CART_ISSUE_LIMIT: '1'`, como dicen sus escenarios); CC «Cart body with the wrong shape» (`lines` texto: 400 y ningún código).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/carts-issue-api.e2e-spec.ts`; 2) el hook.
  - Depende de: 13.1, 11.9, 1.2.

- [ ] 13.3 [infrastructure] `GET /carts/:code`.
  - Archivos: crea `services/api/src/orders/infrastructure/http/carts.controller.ts` y `services/api/test/orders/carts-read-api.e2e-spec.ts`. Amplía `carts.dto.ts` y modifica `orders.module.ts`.
  - Hace (D9; D11): `ATENCION` y `GERENTE`; 200 con el resultado de `ReadCartUseCase`.
  - Pruebas: CC «Read twice before reserving» (después crea el pedido con `PlaceOrderUseCase`); CC «Line details»; CC «Availability changes between reads»; CC «Unknown code»; CC «Consumed code tells its order»; CC «Expired code» al leer (`expires_at` al pasado por SQL); CC «Ambiguous letters»; CC «Dispatch cannot read a code»; CC «Reading a code without a session»; CC «Altered price ignored» en la lectura.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/carts-read-api.e2e-spec.ts`; 2) el hook.
  - Depende de: 13.2.

- [ ] 13.4 [infrastructure] `POST /orders`: forma y errores por campo.
  - Archivos: crea `services/api/src/orders/infrastructure/http/orders.dto.ts`, `services/api/src/orders/infrastructure/http/orders.controller.ts` y `services/api/test/orders/orders-create-validation-api.e2e-spec.ts`. Modifica `orders.module.ts`.
  - Hace (D7 «HTTP»; D11 «400 o 422»): `ATENCION` y `GERENTE`; cabecera `Idempotency-Key` (sin ella, el caso de uso da 422); Zod solo forma (400); `source: 'STAFF'`, `createdBy` = id del usuario. 201 si se creó y está estable, 200 si es una repetición estable, 202 en tránsito; el cuerpo suma `contact` de `GetOrderContactUseCase`.
  - Pruebas: OL «Field errors» (los ocho casos por HTTP); OL «Body with the wrong shape»; OL «Missing key»; OL «Invalid key format»; OL «Repeated variant in the lines»; OL «Unavailable variant in the lines»; OL «Invalid ref on create»; OL «Order from lines» (202); OL «Direct ref without a cart».
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/orders-create-validation-api.e2e-spec.ts`; 2) el hook.
  - Depende de: 13.3.

- [ ] 13.5 [infrastructure] `POST /orders`: clave de idempotencia y código del carrito.
  - Archivos: crea `services/api/test/orders/orders-create-api.e2e-spec.ts`.
  - Hace: usa la ruta de la tarea 13.4; plazo de 30 000 ms por `it`.
  - Pruebas: OL «Retry with the same key»; OL «Retry while the order is still in transit»; OL «Sequential retry after the cart code was consumed»; OL «Same lines in another order»; OL «Same key, different content»; OL «Same key at the same time with the same cart code»; OL «Variant unpublished after the cart was issued»; OL «Customer not registered when the cart code is refused»; OL «Both refs»; CC «Consumed code rejected»; CC «Two orders with the same code at once»; CC «Expired code» al crear (por SQL); CC «Unknown code on create»; CC «Code spent by a rejected order».
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/orders-create-api.e2e-spec.ts`; 2) el hook.
  - Depende de: 13.4.

- [ ] 13.6 [infrastructure] `GET /orders/:id`.
  - Archivos: amplía `orders.controller.ts` y crea `services/api/test/orders/orders-read-api.e2e-spec.ts`.
  - Hace (D11): `ATENCION`, `GERENTE` y `DESPACHO`; si quien consulta no tiene `ATENCION` ni `GERENTE`, `GetOrderUseCase` con `onlyPaid: true`. 200 con el pedido y `contact`; 404 `ORDER_NOT_FOUND`.
  - Pruebas: OL «Dispatch reads a paid order»; OL «Dispatch reads an unpaid order»; OL «Staff route shows the contact»; OL «Frozen reservation on an active line».
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/orders-read-api.e2e-spec.ts`; 2) el hook.
  - Depende de: 13.5.

- [ ] 13.7 [infrastructure] `POST /orders/:id/confirm-payment` y `POST /orders/:id/cancel`.
  - Archivos: amplía `orders.controller.ts` y crea `services/api/test/orders/orders-payment-api.e2e-spec.ts`.
  - Hace (D7 «HTTP»; D11): `ATENCION` y `GERENTE`; confirmar responde 200 estable o 202 en tránsito; cancelar, 200; 404 y 409 según D11.
  - Pruebas: OL «Confirmation that runs out of wait»; OL «Confirm twice»; OL «Confirm a closed order»; OL «Confirming a reserving order answers 202»; OL «Confirm while still reserving»; OL «Cancel twice»; OL «Cancel a paid order»; OL «Cancel a confirming order»; OL «Cancel a rejected order»; OL «Unknown order id»; OL «Roles per route» (las seis rutas sin sesión y con Despacho, según la tabla del escenario, sin cambios); WS «Attention confirms a payment»; MT «Sale of a reserved pair with the type inactive».
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/orders-payment-api.e2e-spec.ts`; 2) el hook.
  - Depende de: 13.6.

- [ ] 13.8 [infrastructure] Respuesta en la misma petición con los trabajadores encendidos.
  - Archivos: crea `services/api/test/orders/orders-settle.e2e-spec.ts`.
  - Hace (D7): `startApp({ env: { STOCK_QUEUE_WORKER: 'on', EVENT_DISPATCHER: 'on', ORDER_SETTLE_WAIT_MS: '5000' } })`, `beforeAll` de 30 s y 30 000 ms por `it`.
  - Pruebas: OL «Pair reserved within the wait»; OL «Rejected order in the body»; OL «Staff order is not capped» (201 con 3 reservas `ACTIVE`); OL «Late payment answered in the body»; OL «Confirmation ending expired answers 200»; OL «Confirm a confirming order» (en un `describe` con `ORDER_SETTLE_WAIT_MS: '5000'` y los trabajadores apagados: la primera confirmación se hace con `app.get(ConfirmPaymentUseCase).execute({ …, maxWaitMs: 0 })`, que no espera y deja el pedido `CONFIRMING`; la segunda, por HTTP, con `drainAll` lanzado 200 ms después, responde 200 `PAID` con un solo `SELL`); OL «Wait runs out» (en un `describe` con `ORDER_SETTLE_WAIT_MS: '0'` y la cola detenida).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/orders-settle.e2e-spec.ts`; 2) el hook.
  - Depende de: 13.7, 6.5.


## 14. Puerta de salida del Bloque 1

Una tarea por punto de la puerta de `openspec/ROADMAP.md` («Bloque 1 — Puerta de salida»), más la latencia de D7. Todas son e2e contra Postgres, en `services/api/test/gate/`, y corren en serie. Cada una empieza con `resetCatalog` y `seedTokens` o `resetDatabase`, y su afirmación medible puede fallar. Todo `POST /orders` y toda llamada a `PlaceOrderUseCase` lleva su clave de idempotencia, que es obligatoria (D8).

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
  - Depende de: 13.8, 12.3.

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
    - OL «Customer kept when the order is refused by the cap».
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
  - Hace: arranca con `startApp({ env: { STOCK_QUEUE_WORKER: 'on', EVENT_DISPATCHER: 'on', ORDER_SETTLE_WAIT_MS: '5000' } })`, con los periodos de sondeo por defecto (`STOCK_QUEUE_POLL_MS=200` y `EVENT_DISPATCH_POLL_MS=500`), `beforeAll` de 30 000 ms y un plazo de 60 000 ms en el `it` (OL «Latency threshold»). Siembra `stockedVariant(app, 20)` y hace 20 `POST /orders` de 1 par, uno tras otro, con 20 teléfonos, midiendo cada duración con `performance.now()`.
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
    - el barrido, la conciliación por estado real (`reconcile`, su tabla y la conciliación periódica) (D4, D6);
    - la respuesta en la misma petición (D7);
    - el tope, la idempotencia y los candados (D8);
    - el código del carrito y el límite por IP (D9);
    - las clientas (D10);
    - la tabla de puertos con su implementación y su fake;
    - el soporte de pruebas (`startApp({ env, overrides, beforeInit })`, `drainAll`, `expireNow`, `failingSubscriber`, `bringOrderTo`, `FakeSleep` y `SLEEP`).
  - Verifica: 1) `test $(awk '/^## 18\./{f=1;next} /^## /{f=0} f' services/api/ARCHITECTURE.md | grep -c '^- ') -ge 12` (la sección tiene al menos 12 viñetas); 2) `for n in ReservationPolicy ReservationCommandHandler StockReservationsRepository ReservationCommandsRepository OrdersRepository CartsRepository CustomersRepository OrderReservationsPort CustomerDirectoryPort CatalogPricingPort SettleWaiterPort ClockPort ReservationSweeper OrdersReconciler ReconcileOrderUseCase FreezeHolderReservationsUseCase ListHolderReservationsUseCase SLEEP reconcileWithoutRead PAYMENT_ON_CLOSED_ORDER expire_retry_at OrderEventsSubscriber ReservationEventsSubscriber configureHttp ThrottlingModule advisory-locks drainAll; do awk '/^## 18\./{f=1;next} /^## /{f=0} f' services/api/ARCHITECTURE.md | grep -q "$n" || { echo "falta $n"; exit 1; }; done`; 3) `grep -c "no hay ninguno en producción" services/api/ARCHITECTURE.md` da 0; 4) el hook.
  - Depende de: 14.9.

- [ ] 15.2 [documentación] `docs/database.dbml`: las tablas y columnas nuevas, con una prueba que las compara con la base.
  - Archivos: modifica `docs/database.dbml` (en `Table stock_commands`: `type_code` sin `not null`, `reservation_id`, `holder_ref` y `line_no`, y los tipos nuevos en la nota de `type`; tablas nuevas `stock_reservations`, `customers`, `orders`, `order_lines` y `carts`, con sus `Ref`). Crea `services/api/test/docs/dbml.e2e-spec.ts`.
  - Hace: la e2e lee `docs/database.dbml` (`join(process.cwd(), '..', '..', 'docs', 'database.dbml')`), toma de cada bloque `Table <nombre> {` hasta su `}` el primer identificador de cada línea de columna, saltando las líneas vacías, las que empiezan con `Note:` o `//`, y el bloque `Indexes {` completo hasta su `}` (cuenta llaves), y para `stock_commands`, `stock_reservations`, `customers`, `orders`, `order_lines` y `carts` compara ese conjunto con `SELECT column_name FROM information_schema.columns WHERE table_name = $1`.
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
  - Hace: las 13 variables de D12 con su valor por defecto y un comentario de una línea cada una. Ningún secreto.
  - Verifica: 1) `for v in RESERVATION_TTL_SECONDS RESERVATION_CONFIRM_HOLD_SECONDS RESERVATION_SWEEPER RESERVATION_SWEEP_MS ORDER_MAX_PAIRS_PER_CUSTOMER ORDER_SETTLE_WAIT_MS ORDER_RESERVING_TIMEOUT_SECONDS CART_MAX_LINES CART_MAX_UNITS CART_TTL_SECONDS CART_ISSUE_LIMIT CART_ISSUE_WINDOW_SECONDS TRUST_PROXY; do grep -q "^$v=" services/api/.env.example || { echo "falta $v"; exit 1; }; done`; 2) el hook (secretlint revisa el archivo).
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
| `StockReservation` (con `rejectReason`, `saleFailed`, `expireAttempts` y `expireRetryAt`) | 4.2 |
| `ReservationStatus`, `ReservationCommandType`, `ReservationId`, `HolderRef`, `RejectReason` ampliado | 4.1 |
| `ReservationCommand` (entidad, comparte tabla; `SELL` con titular y línea) | 4.3 |
| `ReservationPolicy`, `ReservationDecision`, `ReservationState`, `ReservationSettings` | 4.5 |
| Los seis eventos de reserva (con `status: null` sin fila) | 4.4 |
| `DueReservation` y `HolderReservationRow` | 4.6 |
| Puerto `StockReservationsRepository` (`findDue`, `freezeAll`, `findByHolder`, `overdueCount`, `deferExpiry`; no se exporta) | 4.6 (implementación 5.3, 5.4, 5.5) |
| Puerto `ReservationCommandsRepository` (`enqueueAll` devuelve cuántos creó) | 4.6 (implementación 5.1) |
| **inventory · application** | |
| `EnqueueReservationCommandUseCase` y `SweepDueReservationsUseCase` (no se exportan) | 6.1; 6.2 |
| `FreezeHolderReservationsUseCase`, `ListHolderReservationsUseCase` (exportados), `HolderReservationView` | 6.7 |
| `ProcessNextStockCommandUseCase` con los dos decisores; `ProcessedCommand` y `ProcessedResult` por `kind`; `ReservationCommandResult` | 5.6 |
| `ReservationDecider` y `RESERVATION_SETTINGS` | 4.6 |
| `overdueReservations` | 6.4 |
| **inventory · infrastructure** | |
| `TypeOrmStockProcessingAdapter` ampliado | 5.6 a 5.11 |
| `ReservationCommandHandler` (una función por tipo; unidades de la fila; actualización sin efecto es error; `NOT_DUE` anota el intento) | 5.7, 5.8, 5.9, 5.10 |
| `failed()` en una transacción | 5.11 |
| `TypeOrmReservationCommandsRepository` | 5.1 |
| `TypeOrmStockReservationsRepository` | 5.3, 5.4, 5.5 |
| Filas y conversores en `inventory.rows.ts` | 5.1, 5.3 |
| `findById` filtrado, `existing()` con conflicto entre grupos, `queueStats` de los dos grupos | 5.2 |
| `ReservationSweeper` (con `SLEEP`) | 6.3 |
| `OrderEventsSubscriber` (`inventory.order-events`) y `OrderEventReader` | 12.1 |
| `InventoryModule`: tokens, `RESERVATION_SETTINGS`, `ClockModule`, exports solo de los dos casos de uso | 1.3, 4.6, 5.1, 5.3, 5.7, 6.1, 6.2, 6.3, 6.7, 12.1 |
| **inventory · testing** | |
| `InMemoryReservationCommands` e `InMemoryStockReservations` | 5.1, 5.3, 5.4, 5.5 |
| `InMemoryStockProcessing` con reservas | 5.6 a 5.11 |
| Decisor de prueba que siempre lanza (`alwaysThrows`) y su variante por variante de producto (`throwsFor`) | 5.6 |
| Contratos de reservas, de comandos de reserva y de procesamiento | 5.1; 5.3, 5.4, 5.5; 5.6 a 5.11 |
| **orders · domain** | |
| `OrderStatus`, `LineStatus`, `OrderSource`, `DeliveryMode`, `AttentionReason` (con `PAYMENT_ON_CLOSED_ORDER`), `ExpireReason`, `OrderRejectReason`, `Ref`, `Units` | 8.1 |
| Errores de D11, incluido `CartCodeUnavailableError` | 8.1 |
| Eventos del pedido | 8.2 |
| `CartCode`, `Cart`, puerto `CartsRepository` | 8.3 |
| `Order.place`, `OrderLine`, `ReservationSnapshot`, puerto `OrdersRepository` (siete firmas) | 8.4 |
| `Order.reconcile`, `reconcileWithoutRead`, `ReconcileReport` | 8.5, 8.6 |
| `claimPayment`, `confirmPayment`, `completeConfirmation`, `startAttempt`, `ConfirmStep` | 8.7 |
| `cancel` | 8.8 |
| **orders · application** | |
| `PlaceOrderUseCase` (6 pasos, clave obligatoria, `maxWaitMs`) | 10.1, 10.2, 10.3 |
| `ReconcileOrderUseCase` | 10.4 |
| `ConfirmPaymentUseCase` | 10.5 |
| `CancelOrderUseCase`, `GetOrderUseCase` (`onlyPaid`) | 10.6 |
| `GetOrderContactUseCase`, `ListOpenOrdersByCustomerUseCase` | 10.7 |
| `ReconcileOpenOrdersUseCase` | 10.8 |
| `IssueCartUseCase` | 10.9 |
| `ReadCartUseCase` (`VALID`) | 10.10 |
| `OrderReservationsPort` y `CustomerDirectoryPort` | 9.5 |
| `CatalogPricingPort`, `SettleWaiterPort`, `ORDER_SETTINGS` (con `closedWatchSeconds`) | 9.6 (`useFactory` en 11.8) |
| DTOs de comando y resultado | 10.1, 10.5, 10.6, 10.9, 10.10 |
| **orders · infrastructure** | |
| `TypeOrmOrdersRepository` | 11.2, 11.3, 11.4 |
| `TypeOrmCartsRepository` | 11.1 |
| `SqlCatalogPricing` | 11.5 |
| `InventoryOrderReservationsAdapter` | 11.6 |
| `CustomersDirectoryAdapter` | 11.7 |
| `PollingSettleWaiter` | 11.8 |
| `OrdersReconciler` | 11.10 |
| `ReservationEventsSubscriber` (`orders.reservation-events`) y `ReservationEventReader` | 12.2 |
| `PublicCartsController`, `CartsController`, `OrdersController` | 13.2; 13.3; 13.4, 13.6, 13.7 |
| `CartIssueThrottlerGuard` | 13.1 |
| DTOs Zod (solo forma, 400) | 13.2, 13.3, 13.4 |
| `OrdersModule` | 11.1, 11.6 a 11.10, 12.2, 13.2 a 13.7 |
| **orders · testing** | |
| `InMemoryCartsRepository`, `CollidingCartsRepository` | 9.1 |
| `InMemoryOrdersRepository` (con `failModifyOnCall`) | 9.2, 9.3, 9.4 |
| `FakeOrderReservations`, `FakeCustomerDirectory` | 9.5 |
| `FakeCatalogPricing`, `ImmediateSettleWaiter` | 9.6 |
| Contratos de pedidos, carritos, reservas del titular, directorio, precios y espera | 9.1 a 9.6 (reales en 11.1 a 11.8) |
| **customers** | |
| `Customer`, `PhoneNumber`, `CustomerName`, puerto `CustomersRepository` | 7.1 |
| `RegisterCustomerUseCase`, `FindCustomerUseCase`, `InMemoryCustomersRepository` y su contrato | 7.2 |
| `TypeOrmCustomersRepository`, `CustomersModule` | 7.3 |
| **catalog** | |
| `published.sql.ts` | 1.5 |
| **shared** | |
| `domain.error.ts` con `readonly code: string` | 8.1 |
| `clock.port.ts`, `SystemClock`, `ClockModule`, `FakeClock`, `clock.contract.ts` | 1.3 |
| `sleep.ts` (`SLEEP`, `Sleep`) y la `SLEEP` de prueba (`FakeSleep`) | 1.3 |
| `advisory-locks.ts` | 1.4 |
| Registro de suscriptores en `onModuleInit` | 3.1 |
| `configure-http.ts` y `main.ts` | 1.2 |
| `throttling.module.ts` | 13.1 |
| **Soporte de pruebas** | |
| `startApp({ env, overrides, beforeInit })` | 0.2 |
| Re-registro tras vaciar, `drainAll`, `stockedVariant` | 0.1, 0.3 |
| Suscriptor de prueba que falla y ayudas de entregas | 0.4 |
| `expireNow` | 6.5 |
| Ayudas para llevar un pedido a un estado | 12.3 |
| **Datos (D12)** | |
| `stock_commands`: tipos, `reservation_id`, `holder_ref`, `line_no`, `type_code` nulo, CHECK e índice | 2.1 |
| `stock_reservations` (con `reject_reason`, `sale_failed`, `expire_attempts`, `expire_retry_at`), CHECK e índices | 2.1 |
| `down` que se niega con comandos de reserva | 2.1 |
| `customers` | 2.2 |
| `orders` e índices (parcial `(id) WHERE status <> 'PAID'`) | 2.2 |
| `order_lines`, `carts` | 2.2 |
| **Variables (D12)** | |
| Las 13 variables, enteros, y `ORDER_RESERVING_TIMEOUT_SECONDS < RESERVATION_TTL_SECONDS` | 1.1 |
| `TRUST_PROXY` validada | 1.2 |
| **Rutas (D11)** | |
| `POST /public/carts` | 13.2 |
| `GET /carts/:code` | 13.3 |
| `POST /orders` | 13.4, 13.5 |
| `GET /orders/:id` | 13.6 |
| `POST /orders/:id/confirm-payment`, `POST /orders/:id/cancel` | 13.7 |

### Escenarios de los specs → tarea

«Existente» marca un escenario que ya cubre una prueba del repositorio; la tarea nombrada la vuelve a correr después de tocar el código que cubre.

| Escenario | Tarea |
|---|---|
| CC «Cart issued» | 8.3, 10.9, 13.2 |
| CC «Altered price ignored» | 10.10, 13.2, 13.3, 14.4 |
| CC «Cart body with the wrong shape» | 13.2 |
| CC «Empty cart» | 8.3, 10.9, 13.2 |
| CC «Unpublished variant» | 10.9, 13.2 |
| CC «Variant of an inactive category» | 10.9, 13.2 |
| CC «Inactive variant of a published product» | 10.9, 13.2 |
| CC «Unknown variant» | 10.9, 13.2 |
| CC «Cart too large» | 8.3, 10.9, 13.2 |
| CC «Invalid ref» | 10.9, 13.2 |
| CC «Code collision is retried» | 10.9 |
| CC «Every attempt collides» | 10.9 |
| CC «Limit reached» | 13.2 |
| CC «Client IP behind the shop server» | 13.2 |
| CC «How TRUST_PROXY is read» | 1.2 |
| CC «Untrusted forwarded header is warned once» | 1.2 |
| CC «Login limit unchanged» | 13.2 |
| CC «Read twice before reserving» | 10.10, 13.3, 14.4 |
| CC «Line details» | 10.10, 13.3 |
| CC «Availability changes between reads» | 10.10, 13.3 |
| CC «Unknown code» | 10.10, 13.3 |
| CC «Consumed code tells its order» | 10.10, 13.3 |
| CC «Expired code (al leer)» | 10.10, 13.3 |
| CC «Ambiguous letters» | 8.3, 10.10, 13.3 |
| CC «Dispatch cannot read a code» | 13.3 |
| CC «Reading a code without a session» | 13.3 |
| CC «Consumed code rejected» | 10.3, 13.5, 14.4 |
| CC «Two orders with the same code at once» | 13.5 |
| CC «Order refused by the pair limit» | 10.3, 14.3 |
| CC «Code spent by a rejected order» | 13.5 |
| CC «Expired code (al crear)» | 10.3, 13.5 |
| CC «Unknown code on create» | 10.3, 13.5 |
| CC «Purge on issue» | 9.1, 10.9, 13.2 |
| CC «Out-of-range cart settings stop the start» | 1.1 |
| CC «Invalid TRUST_PROXY stops the start» | 1.2 |
| CR «New customer» | 7.2 |
| CR «Same phone twice at the same time» | 7.3 |
| CR «Name kept» | 7.2 |
| CR «Missing name completed» | 7.2 |
| CR «Name trimmed» | 7.1 |
| CR «Name of only spaces» | 7.1 |
| CR «Name too long» | 7.1, 7.2 |
| CR «Local format» | 7.1, 7.2 |
| CR «Spaces and hyphens» | 7.1 |
| CR «Order event» | 8.2, 12.4 |
| MT «Existing data stays valid» | existente (`test/inventory/stock-migrations.e2e-spec.ts`, «migración de los tipos con datos anteriores»); la vuelven a correr 2.1 y 5.10 |
| MT «Deactivating a system type» | existente (`test/inventory/movement-types-api.e2e-spec.ts`, «renombrar conserva el código y desactivar un tipo de sistema responde 409»); 5.10 |
| MT «The sale type» | existente (`movement-types-api.e2e-spec.ts`, «todo el personal lee los tipos activos…»); 5.10 |
| MT «Inactive type on a new command» | existente (`test/inventory/inventory-api.e2e-spec.ts`, «un tipo de otra clase o desactivado…»); 5.2 |
| MT «Pending command keeps its type» | existente (`inventory-api.e2e-spec.ts`, «un comando pendiente se procesa aunque su tipo se desactive después»); 5.2 |
| MT «Sale of a reserved pair with the type inactive» | 13.7 |
| OL «Order from lines» | 8.4, 10.2, 13.4 |
| OL «Agent order has no creator» | 8.4, 10.2 |
| OL «Body with the wrong shape» | 13.4 |
| OL «Field errors» | 10.1, 10.2, 13.4 |
| OL «Customer kept when the order is refused by the cap» | 10.2, 14.3 |
| OL «Customer not registered when the cart code is refused» | 10.3, 13.5 |
| OL «Unavailable variant in the lines» | 10.2, 13.4 |
| OL «Variant unpublished after the cart was issued» | 10.3, 13.5 |
| OL «Missing key» | 10.1, 13.4 |
| OL «Invalid key format» | 10.1, 13.4 |
| OL «Repeated variant in the lines» | 10.1, 13.4 |
| OL «Same lines in another order» | 10.1, 10.3, 13.5 |
| OL «Retry with the same key» | 10.3, 13.5 |
| OL «Retry while the order is still in transit» | 10.3, 13.5 |
| OL «Sequential retry after the cart code was consumed» | 10.3, 13.5 |
| OL «Retry does not count twice for the cap» | 10.3 |
| OL «Same key at the same time with the same cart code» | 10.3, 13.5 |
| OL «Same key, different content» | 10.3, 13.5 |
| OL «No personal keys in results» | 10.6 |
| OL «Staff route shows the contact» | 13.6 |
| OL «Open orders only» | 9.4, 10.7 |
| OL «Pairs reserved» | 8.5, 12.4 |
| OL «Sale applied» | 12.4 |
| OL «Each change sets statusSince» | 8.6 |
| OL «The notice content is not used» | 10.4, 12.6 |
| OL «Notice without a holder» | 10.4, 12.2 |
| OL «Line without a row does not change» | 8.5 |
| OL «A sold line never goes back» | 8.4, 8.6 |
| OL «Reserving, all lines sold» | 8.5 |
| OL «Reserving, a line rejected without payment» | 8.5 |
| OL «Reserving, two lines rejected for different reasons» | 8.5 |
| OL «Reserving, a rejection wins over an expiry» | 8.5 |
| OL «Reserving, a line rejected for stock with payment» | 8.5 |
| OL «Reserving, a line rejected for another reason with payment» | 8.5 |
| OL «Reserving, line held by a live reservation of a previous attempt» | 8.5 |
| OL «Reserving, line held by a sold reservation of a previous attempt» | 8.5 |
| OL «Reserving, a reservation expired without payment» | 8.5 |
| OL «Reserving, a reservation expired with payment» | 8.5 |
| OL «Reserving, a reservation released» | 8.5 |
| OL «Reserving, all unsold lines active without payment» | 8.5 |
| OL «Reserving, all unsold lines active with payment» | 8.5 |
| OL «Reserving, all active after the deadline» | 8.5 |
| OL «Reserving past its deadline» | 8.5 |
| OL «Reserving, nothing decided yet» | 8.5 |
| OL «Reserved, all lines sold» | 8.6 |
| OL «Reserved, a reservation expired without payment» | 8.6 |
| OL «Reserved, a reservation released or rejected» | 8.6 |
| OL «Reserved, a reservation expired with payment» | 8.6 |
| OL «Reserved, reservations alive» | 8.6 |
| OL «Confirming, all lines sold» | 8.6 |
| OL «Confirming, a reservation expired» | 8.6 |
| OL «Confirming, a reservation released or rejected» | 8.6 |
| OL «Confirming, a sale failed» | 8.6 |
| OL «Confirming, sales on their way» | 8.6 |
| OL «Paid does not change» | 8.6 |
| OL «Sale after a cancelled or rejected order» | 8.6 |
| OL «Other changes on a closed order» | 8.6 |
| OL «Expired order with all lines sold» | 8.6 |
| OL «Sale after an expired order» | 8.6 |
| OL «Expired order without news» | 8.6 |
| OL «Expired order keeps its reason and releases» | 8.6, 12.7 |
| OL «Stale read applied after a newer one» | 8.6 |
| OL «Stale read past the reserving deadline» | 8.5 |
| OL «Repeated notice» | 8.6, 10.4 |
| OL «Notice of a previous attempt» | 8.6, 10.4 |
| OL «Notice without an order» | 10.4, 12.2 |
| OL «Multi-variant cart with one sold out» | 8.5, 14.3 |
| OL «Reservation processing failed without payment» | 12.5 |
| OL «Multi-variant cart with stock» | 12.4, 14.3 |
| OL «Third simultaneous pair from the same phone» | 10.2, 14.3 |
| OL «Cart over the limit by itself» | 10.2, 14.3 |
| OL «Staff orders count for the cap» | 10.2, 14.3 |
| OL «Closed orders do not count» | 9.3, 10.2 |
| OL «Staff order is not capped» | 10.2, 13.8 |
| OL «Late payment is not capped» | 10.5, 14.6 |
| OL «Confirm twice» | 10.5, 13.7, 14.5 |
| OL «Confirm twice at the same time» | 10.5, 14.5 |
| OL «Confirm again after a crash between freezing and saving» | 10.5 |
| OL «Crash after claiming and nobody confirms again» | 10.5 |
| OL «Other reservations after freezing» | 8.7, 9.5, 10.5 |
| OL «Confirm a confirming order» | 10.5, 13.8 |
| OL «Confirm a closed order» | 8.7, 10.5, 13.7 |
| OL «Confirm an order that the same call rejects» | 10.5, 12.6 |
| OL «Confirm while still reserving» | 8.7, 13.7 |
| OL «Reserved order with an expired line is reconciled before paying late» | 10.5, 12.6 |
| OL «Late payment with the pair free» | 14.6 |
| OL «Late payment without stock» | 14.6 |
| OL «Reserved order whose reservation cannot be frozen» | 10.5, 12.7 |
| OL «Own reservation does not block the late payment» | 12.7 |
| OL «Partial sale then late payment» | 8.7, 12.5 |
| OL «Line already held by a sold reservation» | 12.5 |
| OL «Sale that arrives after the sale failure» | 8.6, 12.5 |
| OL «Sales applied but the notice was lost» | 10.8, 12.6 |
| OL «Reservation command never answered» | 10.8, 12.6 |
| OL «Confirming with live reservations waits» | 10.8 |
| OL «Sale never requested» | 12.6 |
| OL «Sale after a cancellation with its notice lost» | 10.8, 12.6 |
| OL «Closed orders are watched for a while» | 10.8 |
| OL «A full pass runs the next one without waiting» | 11.10 |
| OL «At most 100 per pass, evenly» | 10.8 |
| OL «Read error on an overdue reserving order» | 8.5, 10.4, 10.8 |
| OL «Row of an unknown line» | 8.5, 10.4, 11.10 |
| OL «An error does not stop the pass» | 10.8, 11.10 |
| OL «Cancel a reserved order» | 12.4 |
| OL «Cancel reconciles first» | 8.8, 10.6, 12.6 |
| OL «Cancel an order that reconciles to paid» | 8.8, 10.6, 12.6 |
| OL «Cancel without a claimed payment clears the reason» | 8.8 |
| OL «Cancel twice» | 8.8, 10.6, 13.7 |
| OL «Cancel a paid order» | 8.8, 10.6, 13.7 |
| OL «Cancel a confirming order» | 8.8, 13.7 |
| OL «Cancel a rejected order» | 8.8, 13.7 |
| OL «Cancel an order with a sold line» | 8.8 |
| OL «Cancel an order with a claimed payment» | 8.8 |
| OL «Reservation activated after cancelling» | 12.4 |
| OL «Reservation expires» | 12.7 |
| OL «Reservation expires with a claimed payment» | 12.7 |
| OL «Sale not applied» | 12.7 |
| OL «Stock processing failed with a claimed payment» | 12.5 |
| OL «Reason cleared by a new attempt» | 8.7, 12.7 |
| OL «Reason cleared by a confirmation» | 8.7 |
| OL «Cancel with a claimed payment changes the reason» | 8.8 |
| OL «Expire reason cleared when paid» | 8.6 |
| OL «Common fields of every order event» | 8.2, 12.4 |
| OL «Shape of order.placed and order.payment_confirmed» | 8.7, 12.4 |
| OL «Release of a new attempt» | 8.7, 12.7 |
| OL «Cancel releases the attempt» | 8.5 |
| OL «Paid carries nothing to release» | 8.2 |
| OL «Pair reserved within the wait» | 13.8 |
| OL «Wait runs out» | 10.2, 13.8 |
| OL «Confirmation that runs out of wait» | 13.7 |
| OL «Confirming a reserving order answers 202» | 13.7 |
| OL «Confirmation ending expired answers 200» | 13.8 |
| OL «Shorter wait per call on create» | 10.2, 11.9 |
| OL «Shorter wait per call on confirm» | 10.5, 11.9 |
| OL «Longer wait per call is capped» | 10.2, 11.9 |
| OL «Rejected order in the body» | 13.8 |
| OL «Late payment answered in the body» | 13.8 |
| OL «Frozen reservation on an active line» | 13.6 |
| OL «Latency threshold» | 14.8 |
| OL «Roles per route» | 13.7 |
| OL «Dispatch reads a paid order» | 13.6 |
| OL «Dispatch reads an unpaid order» | 10.6, 13.6 |
| OL «Unknown order id» | 13.7 |
| OL «Ref from the cart» | 10.3, 14.7 |
| OL «Direct ref without a cart» | 10.2, 13.4 |
| OL «Invalid ref on create» | 10.1, 13.4 |
| OL «Both refs» | 10.3, 13.5 |
| OL «Out-of-range order settings stop the start» | 1.1 |
| OL «Contract suites run on both sides» | 14.9 |
| PC «Deactivate a product» | existente (`test/catalog/catalog-api.e2e-spec.ts`, «desactiva producto y variante sin borrarlos…»); 5.1 |
| PC «Delete is not offered» | existente (mismo caso de `catalog-api.e2e-spec.ts`); 5.1 |
| PC «Change a SKU» | existente (`catalog-api.e2e-spec.ts`, «el Gerente edita el producto y cambia el precio y el SKU de una variante»); 5.1 |
| PC «Change the SKU of a variant with reservations» | 5.1 |
| SCQ «Command accepted» | existente (`inventory-api.e2e-spec.ts`, «responde 202 con el id y Location…»); 5.2 |
| SCQ «Restart does not lose commands» | existente (contrato de procesamiento, «un fallo no cambia nada…»); 5.11 |
| SCQ «Invalid command is not queued» | existente (`inventory-api.e2e-spec.ts`, «rechaza lo inválido sin encolar…»); 5.2 |
| SCQ «Applied command» | existente (contrato de procesamiento, «un ingreso queda APPLIED…»); 5.6 |
| SCQ «Applied reservation command» | 5.7 |
| SCQ «Rejected command» | existente (contrato, «una salida mayor al disponible queda REJECTED…»); 5.6 |
| SCQ «Final states do not change» | existente (contrato, «un comando resuelto no se procesa dos veces»); 5.6 |
| SCQ «Transient failure» | existente (contrato, «un fallo no cambia nada…»); 5.11 |
| SCQ «Retries exhausted» | existente (contrato, «agotados los 5 intentos…»); 5.11 |
| SCQ «Reservation retries exhausted» | 5.11 |
| SCQ «Sale retries exhausted» | 5.11 |
| SCQ «Poll until resolved» | existente (`inventory-api.e2e-spec.ts`, «responde 202 con el id y Location…»); 5.2 |
| SCQ «Command with a type» | existente (`inventory-api.e2e-spec.ts`, «una salida con el tipo "Merma o daño"…»); 5.2 |
| SCQ «Command without a type» | existente (`src/inventory/application/use-cases/enqueue-with-type.spec.ts`); 5.2 |
| SCQ «Type of another class» | existente (`inventory-api.e2e-spec.ts`, «un tipo de otra clase o desactivado…»); 5.2 |
| SCQ «Reservation commands and the type» | 4.3, 5.1 |
| SCQ «Reservation command enqueued by the system» | 12.1 |
| SCQ «Mixed lane» | 5.2, 5.7 |
| SCQ «Only movements and sales write the history» | 5.10 |
| SCQ «Overdue reservation in the status» | 6.4 |
| SCQ «Same reservation requested twice» | 5.1, 6.1 |
| SCQ «Key shapes» | 4.3 |
| SCQ «Expiry after freezing» | 6.2 |
| SCQ «Query a reservation command by id» | 5.2 |
| SCQ «Staff key collides with a reservation key» | 5.2 |
| SE «Applied command» | existente (`inventory-api.e2e-spec.ts`, «aplicar guarda un evento y una entrega por suscriptor…»); 12.1 la ajusta |
| SE «Rejected command» | existente (mismo caso); 12.1 |
| SE «Rejected reservation» | 5.7 |
| SE «Sale of a reserved pair» | 5.10 |
| SE «Failure inside the transaction» | 5.10 |
| SE «Redelivery» | existente (`src/shared/testing/event-deliveries.contract.ts` en `test/events/typeorm-events.e2e-spec.ts`); 3.1 |
| SE «Reservation fact delivered twice» | 10.4 |
| SE «First request after start» | 3.1 |
| SE «Dispatcher off at start» | 3.1 |
| SE «Unknown event type is ignored» | 12.2 |
| SR «Reservation behind a pending withdraw» | 5.7 |
| SR «Units come from the reservation row» | 5.8, 5.9, 5.10 |
| SR «Reservation command without holder or line» | 2.1 |
| SR «Reservation accepted» | 4.5, 5.7 |
| SR «Reservation rejected» | 5.7 |
| SR «Reservation of a variant without a stock level» | 5.7 |
| SR «Last pair under contention» | 5.7, 14.1 |
| SR «RESERVE in every state» | 5.7 |
| SR «RELEASE in every state» | 5.8 |
| SR «EXPIRE in every state» | 5.9, 6.5 |
| SR «SELL in every state» | 5.10 |
| SR «Release that arrives before its reservation» | 5.8, 12.4 |
| SR «New reservation for a held line» | 5.7, 5.10 |
| SR «Cancelled order releases its pair» | 5.8, 12.4 |
| SR «Sale of a frozen reservation» | 5.10 |
| SR «Sale of the last reserved pair» | 5.10 |
| SR «Sale requested twice» | 5.10 |
| SR «Sale with the type deactivated» | 5.10 |
| SR «Sale of an overdue reservation not yet swept» | 4.5, 5.10 |
| SR «Frozen reservation reaches the end of its hold» | 6.2 |
| SR «Expired reservation returns the pair» | 14.2 |
| SR «Sweep in order of due time» | 5.4 |
| SR «Many overdue reservations at once» | 6.2, 6.6 |
| SR «Reservations waiting after a failure do not block the sweep» | 5.4, 6.2 |
| SR «Sweep turned off» | 11.10 |
| SR «Existing keys and failed enqueues do not fill the batch» | 6.2 |
| SR «Sweep repeated» | 6.2 |
| SR «Expiry not due is enqueued again at the same pace» | 6.2 |
| SR «The ten-minute wait is exact» | 5.4 |
| SR «Expiry that failed is retried until it applies» | 6.2 |
| SR «An enqueue error does not stop the pass» | 6.3 |
| SR «A failed enqueue waits ten minutes» | 6.2 |
| SR «Out-of-range reservation settings stop the start» | 1.1 |
| SR «Release that exhausted its retries» | 5.5, 6.4 |
| SR «Two reservations held for the sale» | 5.3 |
| SR «One of two reservations already overdue» | 5.3 |
| SR «Freezing again keeps the hold» | 5.3 |
| SR «Frozen reservation past its hold» | 4.2, 5.3 |
| SR «Freezing with a foreign, missing or ended reservation» | 5.3 |
| SR «Empty list» | 5.3 |
| SR «Repeated ids» | 5.3 |
| SR «Holder read» | 5.3 |
| SR «Release before reserve in a late payment» | 12.7 |
| SR «Repeated delivery of an order event» | 12.1 |
| SR «Unknown event type» | 12.1 |
| SR «Reasons and operators of a full cycle» | 12.4 |
| SR «Exhausted reserve with a pre-closed row» | 5.11 |
| SR «Exhausted sale marks the reservation» | 5.11 |
| SR «Exhausted sale without a row» | 5.11 |
| SR «Exhausted expiry publishes nothing» | 5.11 |
| SR «Exhausted command already resolved by another process» | 5.11 |
| SR «Activated reservation event» | 4.4, 5.7 |
| SR «Rejected reservation event» | 5.7 |
| WS «Withdraw more than available» | existente (contrato, «una salida mayor al disponible…»); 5.6 |
| WS «Count adjusted below the reserved units» | 5.7 |
| WS «Receive merchandise» | existente (`inventory-api.e2e-spec.ts`, «responde 202 con el id y Location…»); 5.2 |
| WS «Stock count correction» | existente (contrato, «un ajuste por conteo calcula el cambio al procesar»); 5.6 |
| WS «Reason is required» | existente (`inventory-api.e2e-spec.ts`, «rechaza lo inválido sin encolar…»); 5.2 |
| WS «Ledger matches stock» | existente (contrato, «el stock siempre coincide con la suma de los movimientos»); 5.6 |
| WS «Reservation without a movement» | 5.8 |
| WS «Attention tries to adjust» | existente (`inventory-api.e2e-spec.ts`, «Gerente y Despacho escriben (202); Atención recibe 403…»); 5.2 |
| WS «Attention confirms a payment» | 5.10, 13.7 |

## Workflow follow-up

- Archivar el change con `/opsx:archive orders-reservations` cuando todas las casillas estén marcadas y la puerta de salida del Bloque 1 (grupo 14) pase.
- Después de archivar, revisar que los cuatro specs nuevos tengan su propósito y no un texto provisional: `openspec/specs/cart-codes/spec.md`, `openspec/specs/customer-registry/spec.md`, `openspec/specs/order-lifecycle/spec.md` y `openspec/specs/stock-reservations/spec.md`. Su `## Purpose` debe ser el mismo de `openspec/changes/archive/<fecha>-orders-reservations/specs/<spec>/spec.md`. Si dice «TBD» o queda vacío, copiar el del delta.
- Editar a mano el propósito de `openspec/specs/stock-events/spec.md`, que un delta no puede cambiar. Agregar al final del párrafo de `## Purpose`: «También define los hechos de reservas y de pedidos que viajan por el mismo motor, y que todos los suscriptores quedan registrados al arrancar, antes de aceptar peticiones.»
- Editar a mano el propósito de `openspec/specs/stock-command-queue/spec.md`. Agregar al final del párrafo de `## Purpose`: «La misma cola decide también las reservas de pares (reservar, liberar, vencer y vender un par reservado) en el carril de cada variante, con el mismo orden de llegada y los mismos reintentos.»
- Correr `openspec validate --all` y confirmar esas dos ediciones en un commit `docs(openspec): completa el propósito de stock-events y stock-command-queue`.
