# Tasks

## Cómo se ejecutan estas tareas

- **Dónde.** Todas las tareas son de `services/api`, salvo las del grupo 15, que dicen dónde van. Las rutas se escriben completas desde la raíz del repositorio. Las decisiones citadas (D1 a D12, «Puertos nuevos y firmas», «Ubicación de cada pieza», «Pruebas de contrato por puerto») son secciones de `design.md`. Los escenarios se citan con el prefijo de su spec: CC (`cart-codes`), CR (`customer-registry`), MT (`movement-types`), OL (`order-lifecycle`), PC (`product-catalog`), SCQ (`stock-command-queue`), SE (`stock-events`), SR (`stock-reservations`) y WS (`warehouse-stock`). CC tiene dos escenarios «Expired code»: se citan «Expired code (al leer)» y «Expired code (al crear)».
- **Qué corre el hook.** `.husky/pre-commit` corre `pnpm verify:projects`, `lint-staged` (secretos), `pnpm lint:all` (oxlint y `prettier --check`), `pnpm test:all` (solo `*.spec.ts`) y `pnpm build:all` en los tres proyectos. **No** corre las e2e (`*.e2e-spec.ts`) ni los contratos contra Postgres, y **no** comprueba los tipos de `*.spec.ts` ni de `services/api/test/` (el build solo compila `src` sin pruebas). La tarea que nombra una e2e en «Verifica» la corre a mano antes del commit, con la base levantada (`pnpm docker:up`).
- **El cierre de cada tarea**, en este orden, desde la raíz del repositorio:
  1. `pnpm --dir services/api format` (el hook rechaza un archivo sin formatear).
  2. `pnpm --dir services/api exec tsc --noEmit -p tsconfig.json` termina sin errores: compila también las pruebas y `services/api/test/`, que el hook no revisa. Pasa sin errores sobre el árbol del 2026-12-02.
  3. Un commit en español con el formato del repo (`feat(orders): …`, `test(inventory): …`, `docs(api): …`) que incluye la casilla de la tarea marcada `[x]` en este archivo. Sin `Co-Authored-By`, sin enlaces de sesión y nunca con `--no-verify`: el hook corre lint, pruebas unitarias y build de los tres proyectos.
  En «Verifica», «el cierre» nombra estos tres pasos.
- **Comandos de «Verifica».** Corren en `sh` (Git Bash en Windows, el mismo intérprete del hook), desde la raíz del repositorio, nunca en PowerShell.
- **Comando de las e2e.** `pnpm --dir services/api test:e2e <archivo>`, sin `--` (pnpm pasa el archivo a Vitest; con `--` se corren todas). El script compila antes. Vitest corta cada prueba a los 5 s y cada gancho a los 10 s: una prueba que espera a trabajadores reales fija su propio plazo (`it(nombre, fn, ms)` y `beforeAll(fn, ms)`).
- **Una sola base de pruebas** (`clic_moda_test`, `fileParallelism: false`): las e2e y las migraciones van en serie, nunca dos a la vez, ni siquiera desde árboles distintos.
- **Trabajadores en las e2e.** `useTestDatabase` apaga la cola, el despachador, el barrido y la conciliación de pedidos, y deja `ORDER_SETTLE_WAIT_MS=0` (tarea 0.1): crear y confirmar responden 202 y la prueba avanza el trabajo con `drainAll` (tarea 0.3). Una e2e que necesita otros valores arranca con `startApp({ env })` (tarea 0.2), que reemplaza `ConfigService`. Cambiar `process.env` dentro de una prueba no sirve, porque `ConfigModule.forRoot` valida el entorno al importar `app.module.ts`.
- **Regla del TTL en las pruebas** (D4, «Regla para todas las pruebas»; D12). La API no arranca si `ORDER_RESERVING_TIMEOUT_SECONDS` no es menor que `RESERVATION_TTL_SECONDS`. Todo `startApp({ env })` que fije `RESERVATION_TTL_SECONDS` por debajo de 121 fija también `ORDER_RESERVING_TIMEOUT_SECONDS: '5'`. El TTL mínimo es 6. Una prueba que necesita vencer un pedido ya apartado usa un `FakeClock` en `CLOCK`, no un TTL corto.
- **Funciones de 25 líneas.** El lint (`services/api/.oxlintrc.json`) impone 25 líneas como máximo por función, sin líneas en blanco ni comentarios, también en las pruebas. `failed()` (`typeorm-stock-processing.adapter.ts:227-251`) ya mide 25 e `inTransaction` (`:74-94`) 21: lo que se les suma va en funciones nuevas, una por tipo o fase. Un `describe` con muchos casos se parte en funciones `xxxCases(make)` como `basicCases` y `retryCases` de `services/api/src/inventory/testing/stock-command-processing.contract.ts`, y una fábrica de contratos que crece se parte igual. Cada tarea dice dónde se parte lo que crece.
- **Capas.** `domain` no importa frameworks y `application` solo importa `@nestjs/common` y el dominio (lo revisa el lint). Que un contexto no importe código de otro fuera de un adaptador de infraestructura es una regla del design (D1) que el lint no comprueba: la revisa quien hace la tarea. `src/<contexto>/testing/` (fakes y contratos) queda fuera de las capas (`services/api/ARCHITECTURE.md` §8); por eso un fake de `orders/testing` puede usar piezas de `customers/testing` (tarea 9.5). Las tareas que solo tocan esa carpeta llevan la etiqueta `[testing]`, y las de documentación, `[documentación]`.
- **Paralelismo.** Dos tareas corren a la vez solo en árboles de trabajo separados (`git worktree add`), cada una en su rama. Cada árbol nuevo corre `pnpm install:all` antes de empezar. Quien reparte las tareas integra cada rama en `feat/orders-reservations` (merge sin force-push) antes de lanzar la tarea que depende de ella. En un mismo árbol el hook de un agente ve los cambios sin confirmar de otro.
- **Párrafo de grupo.** Algunos grupos empiezan con un párrafo que fija valores comunes de sus pruebas (plazos, arranque de la app) y nombres de ayudas. Ese párrafo vale para todas las tareas del grupo y se entrega junto con cada una; las rutas de los archivos que una tarea toca están siempre completas en su «Archivos».
- **Si el texto de una tarea choca con el código o con `design.md`**, se para y se informa; no se decide por cuenta propia.

### Orden de los grupos

Las tareas van en el orden de su número. Toda tarea que corre una e2e o una migración va en serie con las demás que lo hacen. Solo pueden ir a la vez, en otro árbol, tareas que no corren e2e, no dependen una de otra y no tocan los mismos archivos:

| Orden | Grupo | Puede ir en paralelo (en otro árbol) con |
|---|---|---|
| 1 | 0. Soporte de pruebas | — (en serie: e2e) |
| 2 | 1. Configuración y piezas compartidas | — (en serie: todas corren e2e) |
| 3 | 2. Migraciones | — (en serie: e2e y migraciones) |
| 4 | 3. Registro de suscriptores | — (e2e) |
| 5 | 4. Dominio de la reserva | 4.1 a 4.6 (sin e2e; entre sí en cadena) con la cadena 8.1 a 8.10 y con la cadena 7.1 y 7.2; 4.7 en serie (e2e) |
| 6 | 5. Persistencia y procesamiento de inventario | — (en serie: e2e y los mismos archivos) |
| 7 | 6. Aplicación, barrido y cableado de inventario | — (en serie: dependen en cadena y corren e2e) |
| 8 | 7. Clientas | 7.1 y 7.2 con la cadena 4.1 a 4.6 y con la cadena 8.1 a 8.10 (sin e2e); 7.3 en serie (e2e) |
| 9 | 8. Dominio del pedido | la cadena 8.1 a 8.10 con la cadena 4.1 a 4.6 y con la cadena 7.1 y 7.2 (sin e2e); dentro del grupo, en serie |
| 10 | 9. Puertos y fakes del pedido | — (en serie: comparten `services/api/src/orders/testing/`) |
| 11 | 10. Casos de uso del pedido | — (en serie: dependen en cadena) |
| 12 | 11. Infraestructura del pedido | — (en serie: e2e y `orders.module.ts`) |
| 13 | 12. Suscriptores y e2e del pedido | — (en serie: e2e) |
| 14 | 13. Rutas | — (en serie: e2e) |
| 15 | 14. Puerta de salida del Bloque 1 | — (en serie: e2e) |
| 16 | 15. Documentación y cierre | 15.1, 15.3, 15.4, 15.5 y 15.6 entre sí (sin e2e, archivos distintos); 15.2 y 15.7 en serie |

## 0. Soporte de pruebas

- [x] 0.1 [infrastructure] Volver a registrar los suscriptores tras vaciar la base y apagar el barrido en las pruebas.
  - Archivos: crea `services/api/test/support/events.ts` y `services/api/test/support/harness.e2e-spec.ts`. Modifica `services/api/test/support/test-db.ts` (función `useTestDatabase`), `services/api/test/support/identity.ts` (función `resetDatabase`, líneas 19-21) y `services/api/test/support/http.ts` (función `resetCatalog`, al final).
  - Hace:
    - `registerSubscribersAgain(app: INestApplication): Promise<void>` en `events.ts`: `await app.get<EventDeliveriesPort>(EVENT_DELIVERIES).registerSubscribers(app.get(EventSubscriberRegistry).names(), new Date())`. Motivo: `truncateAll` y `resetCatalog` vacían `event_subscribers`, y `EventOutbox.publish` solo crea entregas para las filas que existen (design, Context «Soporte de pruebas»; D7 «Registro de suscriptores al arrancar»).
    - `resetDatabase(app)` llama a `registerSubscribersAgain(app)` después de `truncateAll`. `resetCatalog(app)` lo llama después de `reseedMovementTypes`. `truncateAll(dataSource)` (`services/api/test/support/db.ts`) no cambia: recibe solo un `DataSource` y los contratos e2e lo llaman sin app.
    - `useTestDatabase()` agrega `process.env.RESERVATION_SWEEPER = 'off'` (el barrido y la conciliación de pedidos comparten el interruptor, D4 y D6 «Conciliación periódica») y `process.env.ORDER_SETTLE_WAIT_MS = '0'` (crear y confirmar no esperan, D7), cada una con su comentario. Las dos variables entran a `env.schema.ts` en la tarea 1.1; hasta entonces Zod las ignora sin error.
  - Pruebas: `harness.e2e-spec.ts`, caso «resetCatalog y resetDatabase vuelven a registrar los suscriptores»: `startApp()`, `app.get(EventSubscriberRegistry).register({ name: 'prueba.registro', handle: async () => {} })`, `resetCatalog(app)` y `SELECT count(*) FROM event_subscribers WHERE name = 'prueba.registro'` vale 1; después `resetDatabase(app)` y vuelve a valer 1. Caso «useTestDatabase apaga el barrido y no espera»: `process.env.RESERVATION_SWEEPER` es `'off'` y `process.env.ORDER_SETTLE_WAIT_MS` es `'0'`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/support/harness.e2e-spec.ts` (base levantada); 2) `pnpm --dir services/api test:e2e test/inventory/inventory-api.e2e-spec.ts` (sigue pasando); 3) el cierre.
  - Depende de: ninguna.

- [x] 0.2 [infrastructure] `startApp` con variables propias, sustituciones y un gancho antes de iniciar.
  - Archivos: modifica `services/api/test/support/http.ts` (función `startApp`, líneas 17-22) y amplía `services/api/test/support/harness.e2e-spec.ts`.
  - Hace: nueva firma `startApp(options: { env?: Record<string, string>; overrides?: { token: unknown; useValue: unknown }[]; beforeInit?: (app: INestApplication<App>) => void | Promise<void> } = {}): Promise<INestApplication<App>>`; el tipo de retorno no cambia (design, Context «Soporte de pruebas»).
    - Con `env`, compila con `.overrideProvider(ConfigService).useValue(new ConfigService(envSchema.parse({ ...process.env, ...options.env })))`. `process.env` ya trae las variables `DB_*` de la base de pruebas (`services/api/test/support/setup-env.ts`), así que `env` solo cambia lo que nombra. `ConfigService.get` busca primero en su configuración interna, así que todo `useFactory` que inyecta `ConfigService` recibe esos valores: la base de datos, los trabajadores, `RESERVATION_SETTINGS`, `ORDER_SETTINGS` y el throttler. Un valor que `envSchema` rechaza hace fallar `startApp`.
    - Cada elemento de `overrides` se aplica con `.overrideProvider(token).useValue(useValue)` antes de `compile()`: el `FakeClock` en `CLOCK`, la `SLEEP` de prueba, un suscriptor que falla o un repositorio de prueba.
    - Después de `createNestApplication` y antes de `app.init()` llama a `await options.beforeInit?.(app)`.
    - Sin opciones se comporta igual que hoy.
  - Pruebas: `harness.e2e-spec.ts`:
    - «startApp con env cambia la configuración que ve la app»: `startApp({ env: { STOCK_QUEUE_WORKER: 'on', STOCK_QUEUE_POLL_MS: '777' } })`, `app.get(ConfigService).get('STOCK_QUEUE_WORKER')` es `'on'` (el entorno de prueba lo fuerza a `off`, así que la prueba falla si la anulación no funciona) y `get('STOCK_QUEUE_POLL_MS')` es `777`. Este caso comprueba también que con `STOCK_QUEUE_WORKER='on'` arranca `StockCommandProcessor`: `app.get(StockCommandProcessor)` existe y la app se cierra sin error. Cierra la app.
    - «overrides se aplica antes de compilar»: con `overrides: [{ token: EventSubscriberRegistry, useValue: registroDePrueba }]`, `app.get(EventSubscriberRegistry)` es `registroDePrueba`.
    - «beforeInit corre antes de iniciar»: con `vi.spyOn(EventDispatcher.prototype, 'onApplicationBootstrap')` que anota `'bootstrap'` en una lista y un `beforeInit` que anota `'beforeInit'`, la lista queda `['beforeInit', 'bootstrap']`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/support/harness.e2e-spec.ts` (base levantada); 2) `pnpm --dir services/api test:e2e test/inventory/inventory-api.e2e-spec.ts`; 3) el cierre.
  - Depende de: 0.1.

- [x] 0.3 [infrastructure] Ayudas para avanzar el trabajo y sembrar stock.
  - Archivos: crea `services/api/test/support/work.ts` y amplía `services/api/test/support/harness.e2e-spec.ts`.
  - Hace:
    - `drainAll(app: INestApplication, maxRounds = 10_000): Promise<number>`: repite `const processed = await app.get(ProcessNextStockCommandUseCase).execute()` y `const delivered = await app.get(EventDispatcher).dispatchOnce(app.get<ClockPort>(CLOCK).now())` (la hora del reloj de la app, así funciona también con un `FakeClock` inyectado; `CLOCK` y `ClockPort` se importan hoy de `services/api/src/inventory/application/ports/inventory.ports.ts`, y la tarea 1.3 cambia este import) hasta una vuelta en la que `processed === null` y `delivered === false`. Si llega a `maxRounds`, lanza `new Error('drainAll no terminó')`. Devuelve la cantidad de vueltas. Una entrega reprogramada a futuro por un fallo no se toma.
    - `stockedVariant(app: INestApplication, onHand: number): Promise<string>`: crea la variante con `insertVariant(app.get(DataSource), { sku: <aleatorio>, productName: <aleatorio> })` (`services/api/test/inventory/inventory-sql.ts`), inserta `INSERT INTO stock_levels (variant_id, on_hand) VALUES ($1, $2)` y devuelve el id como texto.
    - La ayuda para llevar un pedido a `EXPIRED` necesita el barrido y la construye la tarea 6.5 (`expireNow`).
  - Pruebas: `harness.e2e-spec.ts`, caso «drainAll aplica la cola y entrega los eventos»:
    - arranca con `startApp({ beforeInit })` y un `beforeInit` que registra un suscriptor de prueba que guarda los tipos que recibe;
    - corre `resetCatalog(app)` y `stockedVariant(app, 0)`;
    - encola con `app.get(EnqueueStockCommandUseCase).execute(new EnqueueStockCommand(variantId, 'RECEIVE', 3, 'Prueba harness', 'u-1'))` y corre `drainAll(app)`;
    - el comando queda `APPLIED`, `stock_levels.on_hand` vale 3, el suscriptor recibió un `stock.applied` y `SELECT count(*) FROM event_deliveries WHERE status = 'pending'` vale 0.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/support/harness.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 0.2.

- [x] 0.4 [infrastructure] Suscriptor de prueba que falla y ayudas para mover entregas.
  - Archivos: amplía `services/api/test/support/events.ts` y `services/api/test/support/harness.e2e-spec.ts`.
  - Hace (design, Context «Soporte de pruebas»):
    - `failingSubscriber(name: string): EventSubscriber & { calls: number }`: un suscriptor con el nombre dado que lanza siempre. Con `startApp({ overrides: [{ token: <clase del suscriptor real>, useValue: failingSubscriber('<su nombre>') }], beforeInit: (app) => app.get(EventSubscriberRegistry).register(<ese objeto>) })` reemplaza al real, cuyo constructor ya no corre; así su entrega llega a «necesita revisión» tras 5 intentos.
    - `delayDeliveries(app, subscriber: string, ms: number)`: `UPDATE event_deliveries SET available_at = available_at + ($2 || ' milliseconds')::interval WHERE subscriber = $1 AND status = 'pending'`.
    - `releaseDeliveries(app, subscriber: string, at: Date)`: `UPDATE event_deliveries SET available_at = $2 WHERE subscriber = $1 AND status = 'pending'`.
    - `exhaustDeliveries(app, subscriber: string)`: llama a `dispatchOnce` con la hora de `CLOCK` adelantada 1 h por vuelta hasta que no queden entregas `pending` de ese suscriptor (requiere que el suscriptor falle). `CLOCK` se importa del mismo lugar que en `work.ts`.
  - Pruebas: en `harness.e2e-spec.ts`, con `failingSubscriber('prueba.falla')` registrado en `beforeInit`, un evento publicado y `exhaustDeliveries`: la entrega queda `needs_review` con 5 intentos y `calls` vale 5; `delayDeliveries` corre `available_at` y `drainAll` ya no la entrega.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/support/harness.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 0.3.

## 1. Configuración y piezas compartidas

- [x] 1.1 [shared] Variables nuevas del entorno.
  - Archivos: modifica `services/api/src/shared/infrastructure/config/env.schema.ts` (objeto `envSchema`), `services/api/src/shared/infrastructure/config/env.schema.spec.ts` (constante `DEFAULTS` y casos nuevos) y `services/api/test/config.e2e-spec.ts` (lista `KEYS`, línea 11, y casos nuevos).
  - Hace: agrega las 13 variables de D12, cada una con un comentario de una línea (un valor fuera de rango, no entero o de otro tipo impide arrancar y el error nombra la variable). Además, un `.superRefine` del objeto exige `ORDER_RESERVING_TIMEOUT_SECONDS < RESERVATION_TTL_SECONDS`; si no, agrega un error cuyo mensaje nombra las dos variables (D12):
    - `RESERVATION_TTL_SECONDS: z.coerce.number().int().min(6).max(86400).default(1800)`.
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
  - Pruebas:
    - `env.schema.spec.ts`: `DEFAULTS` suma las 13 con sus valores por defecto; el caso existente compara el objeto entero con `toEqual` y falla si falta una. Casos nuevos: `RESERVATION_SWEEP_MS` de 30001 y de 99 se rechazan y 30000 y 100 se aceptan; `ORDER_SETTLE_WAIT_MS` de 0 se acepta y de 15001 se rechaza; `RESERVATION_SWEEP_MS` de `'150.5'` se rechaza (no entero); `ORDER_RESERVING_TIMEOUT_SECONDS: '1800'` con el TTL por defecto (1800) se rechaza y `'1799'` se acepta.
    - `test/config.e2e-spec.ts`: cada variable nueva entra en `KEYS`, que restaura `snapshotEnv`. Un `it.each` por valor comprueba que `compileConfig()` rechaza con un error cuyo texto contiene el nombre de la variable, con los valores exactos de cada escenario:
      - SR «Out-of-range reservation settings stop the start»: `RESERVATION_TTL_SECONDS` en `5`, `86401` y `treinta` (los tres con `ORDER_RESERVING_TIMEOUT_SECONDS=5`), `RESERVATION_CONFIRM_HOLD_SECONDS` en `59` y `3601`, `RESERVATION_SWEEP_MS` en `99` y `30001`, y `RESERVATION_SWEEPER` en `maybe`.
      - SR «TTL not above the reserving deadline»: `RESERVATION_TTL_SECONDS=100` con el plazo por defecto rechaza y el texto contiene `RESERVATION_TTL_SECONDS` y `ORDER_RESERVING_TIMEOUT_SECONDS`.
      - SR «Shortest settings of the gate tests start»: con `RESERVATION_TTL_SECONDS=6` y `ORDER_RESERVING_TIMEOUT_SECONDS=5`, `compileConfig()` resuelve.
      - OL «Out-of-range order settings stop the start»: `ORDER_MAX_PAIRS_PER_CUSTOMER` en `0`, `21` y `dos`, `ORDER_SETTLE_WAIT_MS` en `-1` y `15001`, `ORDER_RESERVING_TIMEOUT_SECONDS` en `4` y `3601`, y el par `ORDER_RESERVING_TIMEOUT_SECONDS=120` con `RESERVATION_TTL_SECONDS=120`, cuyo error nombra las dos.
      - CC «Out-of-range cart settings stop the start»: `CART_MAX_LINES` en `0`, `51` y `diez`, `CART_MAX_UNITS` en `0` y `51`, `CART_TTL_SECONDS` en `59` y `604801`, `CART_ISSUE_LIMIT` en `0` y `1001`, y `CART_ISSUE_WINDOW_SECONDS` en `0` y `86401`.
  - Verifica: 1) `pnpm --dir services/api test src/shared/infrastructure/config/env.schema.spec.ts`; 2) `pnpm --dir services/api test:e2e test/config.e2e-spec.ts` (base levantada); 3) el cierre.
  - Depende de: ninguna.

- [x] 1.2 [shared] `configureHttp` compartida entre `main.ts` y las pruebas, con `TRUST_PROXY`.
  - Archivos: crea `services/api/src/shared/infrastructure/http/configure-http.ts`, `services/api/src/shared/infrastructure/http/configure-http.spec.ts` y `services/api/test/shared/configure-http.e2e-spec.ts`. Modifica `services/api/src/main.ts` (función `bootstrap`, líneas 7-12), `services/api/test/support/http.ts` (función `startApp`), `services/api/src/shared/infrastructure/config/env.schema.ts` (`TRUST_PROXY`), `services/api/src/shared/infrastructure/config/env.schema.spec.ts` y `services/api/test/config.e2e-spec.ts`.
  - Hace (D9 «IP de la clienta»; D12):
    - `parseTrustProxy(raw: string): boolean | number | string[]`: si es un entero (`/^\d+$/`), el número de saltos; `'true'` y `'false'`, el booleano; cualquier otro valor, la lista separada por comas y recortada. Lanza si la lista queda vacía o si una entrada no es una dirección IP (`net.isIP`), una subred `dirección/prefijo` con el prefijo entero de 0 a 32 para IPv4 o de 0 a 128 para IPv6 (`10.0.0.0/99` lanza), ni un nombre de Express (`loopback`, `linklocal`, `uniquelocal`). En `env.schema.ts`, `TRUST_PROXY` suma un `.refine` que usa `parseTrustProxy`, así un valor inválido impide arrancar.
    - `configureHttp(app: NestExpressApplication, config: ConfigService<Env, true>): void` hace `app.set('trust proxy', parseTrustProxy(config.get('TRUST_PROXY', { infer: true })))`. Además registra con `app.use` un middleware: si la petición trae `x-forwarded-for` y `app.getHttpAdapter().getInstance().get('trust proxy fn')(req.socket.remoteAddress, 0)` es falso, escribe un `Logger.warn` una sola vez. La bandera vive en el cierre del middleware que crea cada llamada a `configureHttp`: en producción hay una sola app por proceso, así que es una vez por proceso, como piden D9 y el spec, y en las pruebas cada app empieza sin aviso.
    - `main.ts` crea la app con `NestFactory.create<NestExpressApplication>(AppModule)` y llama a `configureHttp(app, config)` antes de `setupDocs` y de `listen`.
    - `startApp` conserva su tipo de retorno y llama a `configureHttp(app as unknown as NestExpressApplication, app.get(ConfigService))` después de `createNestApplication` y antes de `beforeInit`.
  - Pruebas:
    - CC «Invalid TRUST_PROXY stops the start», en `test/config.e2e-spec.ts` con `compileConfig()` y `TRUST_PROXY` en `KEYS`: `no-es-una-direccion`, `,` y `10.0.0.0/99` rechazan con un error que nombra `TRUST_PROXY`.
    - `configure-http.spec.ts`: `' , '`, `'loopback, nada'` y `'10.0.0.0/99'` lanzan; `'2'` da `2`; `'true'` da `true`; `'false'` da `false`; `'loopback'` da `['loopback']`; `'127.0.0.1,10.0.0.5'` da `['127.0.0.1', '10.0.0.5']`; `'10.0.0.1, 10.0.0.0/8'` da `['10.0.0.1', '10.0.0.0/8']`.
    - `configure-http.e2e-spec.ts`, con `startApp({ env, beforeInit: (app) => app.use('/__ip', (req, res) => res.json({ ip: req.ip })) })`, una app por valor de `TRUST_PROXY`, y `GET /__ip` con `X-Forwarded-For: 203.0.113.7` desde la misma máquina (supertest):
      - CC «How TRUST_PROXY is read»: sin definir (`env` sin `TRUST_PROXY`), con `'loopback'` y con `'true'`, `ip` es `'203.0.113.7'`; con `'false'`, `ip` no es `'203.0.113.7'` (es la dirección de la misma máquina).
      - CC «TRUST_PROXY with hops, subnets and lists»: con `'1'` y con `'127.0.0.1,10.0.0.5'`, `ip` es `'203.0.113.7'`; con `'10.0.0.0/8'`, `ip` no es `'203.0.113.7'`.
      - CC «Untrusted forwarded header is warned once»: con `'false'` y `vi.spyOn(Logger.prototype, 'warn')`, dos peticiones con la cabecera dejan una sola llamada.
      - Que el límite de carritos cuente esa IP lo prueba la tarea 13.3.
  - Verifica: 1) `pnpm --dir services/api test src/shared/infrastructure/http/configure-http.spec.ts`; 2) `pnpm --dir services/api test:e2e test/shared/configure-http.e2e-spec.ts` (base levantada); 3) `pnpm --dir services/api test:e2e test/config.e2e-spec.ts`; 4) `pnpm --dir services/api test:e2e test/identity/auth-login.e2e-spec.ts` (`trust proxy` cambia `request.ip` también en el inicio de sesión; debe seguir pasando); 5) el cierre.
  - Depende de: 1.1, 0.2.

- [x] 1.3 [shared] Mover el reloj a `shared` y crear la ayuda de espera `SLEEP`, con sus usos en el mismo commit.
  - Archivos:
    - Crea `services/api/src/shared/application/clock.port.ts` (`ClockPort` y `CLOCK`, mismo texto que `services/api/src/inventory/application/ports/inventory.ports.ts:22-26`).
    - Crea `services/api/src/shared/infrastructure/clock/system-clock.ts` (`SystemClock`), `services/api/src/shared/infrastructure/clock/sleep.ts` y `services/api/src/shared/infrastructure/clock/clock.module.ts` (`ClockModule`).
    - Crea `services/api/src/shared/testing/fake-clock.ts` (`FakeClock` con `now()` y `advance(ms)`, copiado de `services/api/src/inventory/testing/fakes.ts:4-15`), `services/api/src/shared/testing/fake-sleep.ts`, `services/api/src/shared/testing/clock.contract.ts` y `services/api/src/shared/testing/clock.spec.ts`.
    - Borra `services/api/src/inventory/infrastructure/clock/system-clock.ts`, `FakeClock` de `services/api/src/inventory/testing/fakes.ts` y `ClockPort`/`CLOCK` de `services/api/src/inventory/application/ports/inventory.ports.ts`. La línea 1 de `fakes.ts` queda solo con `VariantLookupPort`.
    - Cambia los imports de `CLOCK`, `ClockPort` y `FakeClock` en `services/api/src/inventory/application/use-cases/`: `create-movement-type.use-case.ts:17`, `enqueue-stock-command.use-case.ts:33-34`, `get-queue-status.use-case.ts:12`, `process-next-stock-command.use-case.ts:6-7`, `review-event-deliveries.use-cases.ts:9`, `enqueue-with-type.spec.ts:4`, `inventory.use-cases.spec.ts:10` y `movement-types.use-cases.spec.ts:7`. Si `grep -rn "FakeClock\|ClockPort\|CLOCK" services/api/src services/api/test` muestra otro archivo que los importe de `inventory`, también cambia.
    - Cambia el import de `CLOCK` y `ClockPort` en `services/api/test/support/work.ts` (tarea 0.3) y `services/api/test/support/events.ts` (tarea 0.4).
    - Modifica `services/api/src/inventory/inventory.module.ts`: quita `{ provide: CLOCK, useClass: SystemClock }` (línea 74) y `CLOCK` de `exports` (línea 86); agrega `imports: [ClockModule]` y `ClockModule` a `exports`, para que quien hoy recibe `CLOCK` por `InventoryModule` lo siga recibiendo (D1 «Exportaciones de `InventoryModule`»).
  - Hace («Puertos nuevos y firmas», último punto; D7 «La ayuda de espera `SLEEP`»):
    - Un solo `ClockPort`, un solo `SystemClock` y un solo `FakeClock`, que usan `inventory` y `orders`.
    - `sleep.ts`: `export type Sleep = (ms: number, signal?: AbortSignal) => Promise<void>`, `export const SLEEP = Symbol('Sleep')` y `export const sleep: Sleep`, que espera con `setTimeout(ms, undefined, { signal })` de `node:timers/promises` y, si la señal se aborta, resuelve sin error (atrapa el `AbortError`), así quien espera solo mira `signal.aborted` al volver.
    - `ClockModule`: `providers: [{ provide: CLOCK, useClass: SystemClock }, { provide: SLEEP, useValue: sleep }]` y `exports: [CLOCK, SLEEP]`.
    - `FakeSleep` (`fake-sleep.ts`): `new FakeSleep(clock: FakeClock)`, con `readonly sleep: Sleep` que avanza el reloj en `ms`, guarda `ms` en `pauses: number[]` y resuelve enseguida, y no espera nada si la señal ya está abortada. `SLEEP` no es un puerto y no lleva contrato (D7).
    - `clockContract(label, make)`, donde `make` devuelve `{ clock: ClockPort; pass(ms: number): Promise<void> }`.
  - Pruebas: `clock.spec.ts` corre `clockContract` contra `FakeClock` (con `pass` igual a `advance`) y contra `SystemClock` (con `pass` igual a una espera real de `ms`). Casos del contrato: «dos lecturas seguidas nunca retroceden» y «tras `pass(20)` la hora avanzó al menos 20 ms». Caso solo del fake: «sin `advance` la hora no cambia» (tabla «Pruebas de contrato por puerto», fila `ClockPort`). En el mismo spec: `new FakeSleep(clock).sleep(500)` adelanta el reloj 500 ms y deja `pauses` en `[500]`; `sleep(30_000, señal)` de producción con la señal abortada a los 10 ms resuelve sin error en menos de 1000 ms.
  - Verifica: 1) `pnpm --dir services/api test src/shared/testing/clock.spec.ts`; 2) `pnpm --dir services/api test`; 3) `pnpm --dir services/api test:e2e test/inventory/inventory-api.e2e-spec.ts` (base levantada) (la app arranca con `CLOCK` de `ClockModule`); 4) `pnpm --dir services/api test:e2e test/support/harness.e2e-spec.ts` (`drainAll` y `exhaustDeliveries` con el import nuevo); 5) `grep -rn "inventory/infrastructure/clock" services/api/src services/api/test` y `grep -n "FakeClock" services/api/src/inventory/testing/fakes.ts` no devuelven nada; 6) el cierre.
  - Depende de: 0.3, 0.4.

- [x] 1.4 [shared] Espacios de candado consultivo en un solo archivo.
  - Archivos: crea `services/api/src/shared/infrastructure/database/advisory-locks.ts` y `services/api/src/shared/infrastructure/database/advisory-locks.spec.ts`. Quita `NS_ENQUEUE` y `NS_PROCESS` con su comentario de `services/api/src/inventory/infrastructure/persistence/inventory.rows.ts:106-109`. Cambia los imports en `services/api/src/inventory/infrastructure/persistence/typeorm-stock-commands.repository.ts:11` y `services/api/src/inventory/infrastructure/persistence/typeorm-stock-processing.adapter.ts:16-23`.
  - Hace: `export const NS_ENQUEUE = 1`, `NS_PROCESS = 2`, `NS_ORDER_CUSTOMER = 3` y `NS_ORDER_IDEMPOTENCY = 4`, con el comentario sobre por qué encolar y procesar no comparten clave (D8, «Los espacios de candado»). `NS_ORDER_CUSTOMER` y `NS_ORDER_IDEMPOTENCY` quedan sin usar hasta la tarea 11.4; oxlint no marca exportaciones sin uso.
  - Pruebas: `advisory-locks.spec.ts` comprueba los cuatro valores exactos y que son distintos entre sí.
  - Verifica: 1) `pnpm --dir services/api test src/shared/infrastructure/database/advisory-locks.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts` (base levantada); 3) el cierre.
  - Depende de: ninguna.

- [x] 1.5 [infrastructure] Fragmento SQL `PUBLISHED` exportado.
  - Archivos: crea `services/api/src/catalog/infrastructure/persistence/published.sql.ts`. Modifica `services/api/src/catalog/infrastructure/persistence/sql-public-catalog.reader.ts`: borra la constante local de las líneas 14-17 e importa la nueva.
  - Hace: `export const PUBLISHED`, con el mismo texto y comentario que hoy (producto activo, categoría activa y al menos una variante activa; usa los alias `p` y `c`). La usará `SqlCatalogPricing` (tarea 11.5, D9).
  - Pruebas: sin prueba nueva. La e2e del catálogo público cubre las cuatro consultas que usan el fragmento.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/catalog/public-catalog.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: ninguna.

## 2. Migraciones

- [x] 2.1 [infrastructure] Migración `1794900000001-AddStockReservations` y su prueba.
  - Archivos: crea `services/api/src/shared/infrastructure/database/migrations/1794900000001-AddStockReservations.ts` (clase `AddStockReservations1794900000001`) y `services/api/test/inventory/reservation-migrations.e2e-spec.ts`. Modifica `services/api/test/inventory/stock-migrations.e2e-spec.ts` (`beforeAll`, línea 13).
  - Hace (D2 «Esquema», D12 punto 1). La primera línea es `import type { MigrationInterface, QueryRunner } from 'typeorm'` (ARCHITECTURE.md §8). Las sentencias van en arreglos `UP` y `DOWN`, como en `1794800000002-AddTypeCodeToStock.ts`.
    - `stock_commands`:
      - `DROP CONSTRAINT "CK_stock_commands_type"` y de nuevo `CHECK ("type" IN ('RECEIVE','WITHDRAW','ADJUST','RESERVE','RELEASE','EXPIRE','SELL'))`.
      - `ADD COLUMN "reservation_id" uuid`, `ADD COLUMN "holder_ref" character varying(64)` y `ADD COLUMN "line_no" smallint`.
      - `ALTER COLUMN "type_code" DROP NOT NULL`.
      - `CK_stock_commands_reservation`: `CHECK (("reservation_id" IS NOT NULL) = ("type" IN ('RESERVE','RELEASE','EXPIRE','SELL')))`.
      - `CK_stock_commands_holder`: `CHECK ((("holder_ref" IS NOT NULL) = ("type" = 'RESERVE')) AND (("line_no" IS NOT NULL) = ("type" = 'RESERVE')))`: no nulos en `RESERVE`, nulos en todos los demás tipos (D2 «Esquema»).
      - `CK_stock_commands_type_code`: `CHECK (("type_code" IS NULL) = ("type" IN ('RESERVE','RELEASE','EXPIRE')))`.
      - `CREATE INDEX "IDX_stock_commands_reservation" ON "stock_commands" ("reservation_id")`.
    - `stock_reservations`:
      - Columnas: `id uuid` (`PK_stock_reservations`); `variant_id uuid NOT NULL` con `FK_stock_reservations_variant` a `product_variants(id)` `ON DELETE RESTRICT`; `holder_ref character varying(64)`; `line_no smallint`; `units integer NOT NULL` con `CK_stock_reservations_units CHECK ("units" >= 0)`; `status character varying(10) NOT NULL` con `CK_stock_reservations_status CHECK ("status" IN ('ACTIVE','FROZEN','SOLD','RELEASED','EXPIRED','REJECTED'))`; `reject_reason character varying(20)` (nulo) con `CK_stock_reservations_reject_reason CHECK ("reject_reason" IS NULL OR "reject_reason" IN ('INSUFFICIENT_STOCK','LINE_ALREADY_HELD','PROCESSING_FAILED'))`; `sale_failed boolean NOT NULL DEFAULT false`; `expire_attempts integer NOT NULL DEFAULT 0` con `CK_stock_reservations_expire_attempts CHECK ("expire_attempts" BETWEEN 0 AND 999999)`; `expire_retry_at timestamptz` (nulo; D4 «Estado del vencimiento en la fila»); `expires_at`, `frozen_until` y `resolved_at` (`timestamptz`, nulos); `created_at` y `updated_at` (`timestamptz NOT NULL DEFAULT now()`).
      - CHECK de coherencia: `CK_stock_reservations_rejected CHECK (("reject_reason" IS NOT NULL) = ("status" = 'REJECTED'))`, `CK_stock_reservations_active CHECK ("status" <> 'ACTIVE' OR "expires_at" IS NOT NULL)`, `CK_stock_reservations_frozen CHECK ("status" <> 'FROZEN' OR "frozen_until" IS NOT NULL)` y `CK_stock_reservations_holder CHECK (("holder_ref" IS NOT NULL AND "line_no" IS NOT NULL) OR ("status" = 'RELEASED' AND "units" = 0))`.
      - Índices: `IDX_stock_reservations_due_active ("expires_at") WHERE "status" = 'ACTIVE'`, `IDX_stock_reservations_due_frozen ("frozen_until") WHERE "status" = 'FROZEN'`, `IDX_stock_reservations_holder ("holder_ref")` y el único `UQ_stock_reservations_line ("holder_ref", "line_no") WHERE "status" IN ('ACTIVE','FROZEN','SOLD')`.
    - `down`: primero `SELECT count(*)::int AS n FROM stock_commands WHERE type IN ('RESERVE','RELEASE','EXPIRE','SELL')`. Si `n > 0`, lanza `new Error(\`No se puede deshacer AddStockReservations: hay ${n} comandos de reserva\`)`. Si no, borra `stock_reservations`, el índice, los tres CHECK nuevos y las tres columnas; vuelve a `type_code SET NOT NULL`; y restaura `CK_stock_commands_type` con `('RECEIVE','WITHDRAW','ADJUST')` (texto de `1794400000003-CreateStockCommands.ts:26`).
    - `stock-migrations.e2e-spec.ts` deshace migraciones en su primer caso antes de vaciar nada, y en la corrida completa otras e2e dejan comandos de reserva, con los que este `down` se niega. Su `beforeAll` (línea 13) llama a `truncateAll(db)` después de `newDataSource()`, y lo mismo hace el `beforeAll` de `reservation-migrations.e2e-spec.ts`.
  - Pruebas: `reservation-migrations.e2e-spec.ts`, con `newDataSource`, `undoUntil` y `restoreMigrations` de `services/api/test/inventory/legacy-migrations.ts`, `insertVariant` de `services/api/test/inventory/inventory-sql.ts` y `restoreMigrations` en `afterAll`. Un `beforeEach` llama a `truncateAll(db)` (`services/api/test/support/db.ts`) y cada caso crea su variante después: con solo vaciar `stock_commands`, el segundo caso choca con `UQ_product_variants_size_color`. No se usa `legacyPair` de `legacy-migrations.ts`: siembra un movimiento sin `balance_after`, que es obligatorio desde `AddMovementBalance1794800000003`, y solo sirve con un esquema anterior a esa migración. Una ayuda local `insertCommand(db, overrides)` inserta en `stock_commands` con todas las columnas obligatorias. Casos:
    - «los comandos anteriores quedan iguales»: `undoUntil(db, 'AddStockReservations1794900000001')`, un `INSERT` directo en `stock_commands` de un `RECEIVE` `APPLIED` con `type_code = 'RECEIVE'` y solo las columnas anteriores a esta migración (`id, variant_id, type, type_code, quantity, reason, operator, request_hash, status, resolved_at`), foto de `SELECT id, type, type_code, quantity, status FROM stock_commands`, `restoreMigrations` y la misma foto.
    - «un comando de reserva sin reservation_id se rechaza»: un `RESERVE` y un `SELL` sin `reservation_id` fallan con `CK_stock_commands_reservation`.
    - SR «Reservation command without holder or line», en la base: un `RESERVE` sin titular, un `RESERVE` sin línea y un `SELL` con titular y línea fallan con `CK_stock_commands_holder` y no queda ningún comando. Además, un `RELEASE` con `holder_ref` y un `EXPIRE` con `line_no` fallan con el mismo CHECK, y un `RELEASE` con los dos nulos se acepta (plan de migración, punto 1).
    - «type_code nulo solo en RESERVE, RELEASE y EXPIRE»: un `RECEIVE` sin `type_code` y un `RESERVE` con `type_code = 'SALE'` se rechazan con `CK_stock_commands_type_code`; un `SELL` con `'SALE'` y sin titular ni línea se acepta.
    - «coherencia de stock_reservations»: una `REJECTED` sin `reject_reason` y una `ACTIVE` con `reject_reason` se rechazan; `sale_failed` vale `false` y `expire_attempts` vale 0 por defecto; `expire_attempts` de 1000000 y de -1 se rechazan con `CK_stock_reservations_expire_attempts`; una `ACTIVE` sin `expires_at` se rechaza; una `ACTIVE` sin `holder_ref` se rechaza; una `RELEASED` con 0 unidades y sin titular se acepta; dos `ACTIVE` con el mismo `(holder_ref, line_no)` se rechazan con `UQ_stock_reservations_line`.
    - «el down se niega con un comando de reserva y restaura sin ellos»: con un `RESERVE` válido, `undoUntil(db, 'AddStockReservations1794900000001')` falla con `/1 comandos de reserva/`; tras borrarlo, deshace, y `information_schema.columns` dice `is_nullable = 'NO'` para `stock_commands.type_code`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/inventory/reservation-migrations.e2e-spec.ts` (base levantada); 2) `pnpm --dir services/api test:e2e test/inventory/stock-migrations.e2e-spec.ts` (deshace por encima de esta migración; vuelve a correr MT «Existing data stays valid»); 3) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts`; 4) la suite completa `pnpm --dir services/api test:e2e`, para comprobar que `stock-migrations` pasa también después de las demás; 5) el cierre.
  - Depende de: ninguna.

- [x] 2.2 [infrastructure] Migración `1794900000002-CreateCustomers`.
  - Archivos: crea `services/api/src/shared/infrastructure/database/migrations/1794900000002-CreateCustomers.ts` (`CreateCustomers1794900000002`) y `services/api/test/orders/order-migrations.e2e-spec.ts`. Modifica `services/api/test/support/http.ts` (arreglo `CATALOG_TABLES`, línea 59) y amplía `services/api/test/support/harness.e2e-spec.ts`.
  - Hace (D12 punto 2), con `import type` en la primera línea y arreglos `UP` y `DOWN`:
    - `customers`: `id uuid` (`PK_customers`); `phone character varying(16) NOT NULL` (`UQ_customers_phone`); `name character varying(80)` (nulo); `created_at` y `updated_at` (`timestamptz NOT NULL DEFAULT now()`).
    - `down`: `DROP TABLE "customers"`.
    - `CATALOG_TABLES` suma `'customers'`: `resetCatalog` hace un solo `TRUNCATE … CASCADE`, y `CASCADE` solo vacía las tablas que *referencian* a las listadas; `customers` no referencia ninguna, así que sin listarla sobrevive al reset.
    - `order-migrations.e2e-spec.ts` llama a `truncateAll(db)` en su `beforeAll`, antes de deshacer nada (ver tarea 2.1).
  - Pruebas:
    - `order-migrations.e2e-spec.ts`: «columnas de customers»: `information_schema.columns` de `customers` coincide con la lista de arriba; «teléfono único»: dos filas con el mismo teléfono se rechazan con `UQ_customers_phone`; «se deshace y se rehace»: `undoUntil(db, 'CreateCustomers1794900000002')` deja sin la tabla `customers` y `restoreMigrations` la recrea.
    - `harness.e2e-spec.ts`, caso «resetCatalog vacía customers»: inserta una fila en `customers`, corre `resetCatalog(app)` y la tabla queda en 0.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/order-migrations.e2e-spec.ts` (base levantada); 2) `pnpm --dir services/api test:e2e test/support/harness.e2e-spec.ts`; 3) el cierre.
  - Depende de: 2.1, 0.3.

- [x] 2.3 [infrastructure] Migración `1794900000003-CreateOrders` (pedidos, líneas y carritos) y tablas que vacían las pruebas.
  - Archivos: crea `services/api/src/shared/infrastructure/database/migrations/1794900000003-CreateOrders.ts` (`CreateOrders1794900000003`). Amplía `services/api/test/orders/order-migrations.e2e-spec.ts` y `services/api/test/support/harness.e2e-spec.ts`, y modifica `services/api/test/support/http.ts` (`CATALOG_TABLES`).
  - Hace (D12 punto 3), con `import type` en la primera línea y arreglos `UP` y `DOWN`. Las fechas `created_at` y `updated_at` son `timestamptz NOT NULL DEFAULT now()`; las demás fechas, `timestamptz`. Los nombres siguen el patrón del repo: `PK_<tabla>`, `FK_<tabla>_<columna sin _id>`, `UQ_<tabla>_<columna>`, `CK_<tabla>_<columna>` e `IDX_<tabla>_<columnas>`.
    - `orders`:
      - Identidad, clienta y origen: `id uuid` (PK); `number bigint GENERATED ALWAYS AS IDENTITY` (`UQ_orders_number`); `customer_id uuid NOT NULL` con `FK_orders_customer` a `customers(id)` `ON DELETE RESTRICT`; `source character varying(5) NOT NULL` con CHECK `IN ('AGENT','STAFF')`.
      - Estado y entrega: `status character varying(10) NOT NULL` con CHECK `IN ('RESERVING','RESERVED','CONFIRMING','PAID','CANCELLED','EXPIRED','REJECTED')`; `delivery_mode character varying(8) NOT NULL` con CHECK `IN ('DELIVERY','PICKUP')`; `ref character varying(32)` con `CHECK ("ref" IS NULL OR "ref" ~ '^[a-z0-9_-]{1,32}$')`; `recipient_name character varying(80)`.
      - Intento y pago: `attempt smallint NOT NULL` con `CHECK ("attempt" >= 1)`; `status_since timestamptz NOT NULL` (cada cambio de estado lo fija, D6); `payment_claimed_at timestamptz`; `payment_claimed_by uuid`; `paid_at timestamptz`.
      - Motivos: `reject_reason character varying(30)` con `CHECK (IS NULL OR IN ('INSUFFICIENT_STOCK','PROCESSING_FAILED','LINE_ALREADY_HELD'))`; `expire_reason character varying(30)` con `CHECK (IS NULL OR IN ('TTL','SALE_NOT_APPLIED','LATE_PAYMENT_NO_STOCK','STOCK_PROCESSING_FAILED','RESERVING_TIMEOUT'))`; `attention_reason character varying(30)` con `CHECK (IS NULL OR IN ('PAYMENT_TO_CONFIRM','LATE_PAYMENT_NO_STOCK','SALE_NOT_APPLIED','STOCK_PROCESSING_FAILED','RESERVING_TIMEOUT','EXPIRED_WITH_PAYMENT','SALE_AFTER_CLOSE','CANCELLED_WITH_PAYMENT','PAYMENT_ON_CLOSED_ORDER'))`.
      - Origen del pedido e idempotencia: `cart_code character(8)`; `created_by uuid` (nulo si lo creó el agente, D11); `idempotency_key character varying(64) NOT NULL` (`UQ_orders_idempotency_key`, D8: clave obligatoria); `request_hash character(64) NOT NULL`.
      - Fechas: `created_at` y `updated_at`.
      - Índice: solo `IDX_orders_customer_status ("customer_id", "status")`, que usa el conteo del tope. La conciliación periódica recorre por la clave primaria y no lleva índice propio (D12).
    - `order_lines`:
      - Columnas: `order_id uuid NOT NULL` con `FK_order_lines_order` a `orders(id)` `ON DELETE RESTRICT`; `line_no smallint NOT NULL` con `CHECK ("line_no" >= 1)`; `variant_id uuid NOT NULL` con `FK_order_lines_variant` a `product_variants(id)` `ON DELETE RESTRICT`; `units integer NOT NULL` con `CHECK ("units" > 0)`; `price_cents integer NOT NULL` con `CHECK ("price_cents" > 0)`; `sku citext NOT NULL` (mismo tipo que `product_variants.sku`); `reservation_id uuid NOT NULL` (`UQ_order_lines_reservation_id`); `reservation_status character varying(10) NOT NULL` con CHECK `IN ('REQUESTED','ACTIVE','SOLD','RELEASED','EXPIRED','REJECTED')`; `reject_reason character varying(20)` (nulo) con `CHECK (IS NULL OR IN ('INSUFFICIENT_STOCK','LINE_ALREADY_HELD','PROCESSING_FAILED'))`.
      - `PK_order_lines` sobre `(order_id, line_no)`.
    - `carts`:
      - Columnas: `code character(8)` (`PK_carts`); `lines jsonb NOT NULL`; `ref character varying(32)` con el mismo CHECK que `orders.ref`; `expires_at timestamptz NOT NULL`; `consumed_at timestamptz`; `order_id uuid` sin FK (D12 explica por qué: el código se consume antes de insertar el pedido); `created_at timestamptz NOT NULL DEFAULT now()`.
      - Índice `IDX_carts_expires_at ("expires_at")`.
    - `down`: borra `carts`, `order_lines` y `orders`, en ese orden.
    - `CATALOG_TABLES` suma `'orders'` y `'carts'`:
      - `order_lines` cae sola (FK a `orders` y a `product_variants`), y `stock_reservations` también (FK a `product_variants`).
      - `carts` no tiene FK: sin listarla, sobrevive al reset.
      - `resetCatalog` no usa `RESTART IDENTITY`, así que `orders.number` no vuelve a 1: ninguna prueba debe suponer el número.
  - Pruebas:
    - `order-migrations.e2e-spec.ts`:
      - «columnas»: `information_schema.columns` de `orders`, `order_lines` y `carts` coincide con las listas de arriba.
      - «CHECK»: un pedido con `status = 'X'` y uno con `ref = 'Live Nov!'` se rechazan.
      - «número creciente»: dos pedidos insertados seguidos tienen el segundo `number` mayor que el primero.
      - «clave de idempotencia única»: dos pedidos con la misma `idempotency_key` se rechazan con `UQ_orders_idempotency_key`.
      - «índices de orders»: `SELECT indexname FROM pg_indexes WHERE tablename = 'orders'` contiene `IDX_orders_customer_status` y ningún otro índice que no sea de una clave primaria o única.
      - «se deshace y se rehace»: `undoUntil(db, 'CreateOrders1794900000003')` deja sin las tablas `orders`, `order_lines` ni `carts`, y `restoreMigrations` las recrea.
    - `harness.e2e-spec.ts`, caso «resetCatalog vacía las tablas nuevas»: inserta una fila en `customers`, `orders`, `order_lines`, `carts` y `stock_reservations` (las de líneas y reservas con una variante de `insertVariant`), corre `resetCatalog(app)` y las cinco tablas quedan en 0.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/order-migrations.e2e-spec.ts` (base levantada); 2) `pnpm --dir services/api test:e2e test/support/harness.e2e-spec.ts`; 3) `pnpm --dir services/api test:e2e test/inventory/reservation-migrations.e2e-spec.ts`; 4) el cierre.
  - Depende de: 2.2.

## 3. Registro de suscriptores al arrancar

- [x] 3.1 [shared] `EventDispatcher` registra los suscriptores en `onModuleInit`.
  - Archivos: modifica `services/api/src/shared/infrastructure/events/event-dispatcher.ts` (clase `EventDispatcher`) y `services/api/src/shared/infrastructure/events/event-dispatcher.spec.ts`. Crea `services/api/test/events/subscriber-registration.e2e-spec.ts`.
  - Hace (D7 «Registro de suscriptores al arrancar»):
    - La clase pasa a `implements OnModuleInit, OnApplicationBootstrap, OnApplicationShutdown`, con `async onModuleInit(): Promise<void> { await this.deliveries.registerSubscribers(this.registry.names(), new Date()); }`. Nest lo espera antes de cualquier `onApplicationBootstrap` y antes de `listen`.
    - `onApplicationBootstrap` (línea 36) no cambia y sigue síncrono. `dispatchOnce` (línea 49) sigue registrando.
  - Pruebas:
    - `event-dispatcher.spec.ts`: la línea 125 (`dispatcher.onApplicationBootstrap();`) **no cambia**. Sigue síncrona, así que no deja una promesa suelta ni rompe `typescript/no-floating-promises`, y los casos existentes registran con `dispatchOnce`. Caso nuevo «onModuleInit registra los suscriptores sin ninguna pasada»: `setup(a, b)`, `await dispatcher.onModuleInit()`, `publish()` y `(await store.stats(T0)).pending` vale 2, sin llamar a `dispatchOnce`.
    - `subscriber-registration.e2e-spec.ts`. No usa `resetCatalog`, `seedTokens` ni `resetDatabase`: vuelven a registrar y ocultarían un `onModuleInit` roto. En `beforeAll`, con `newDataSource()` de `services/api/test/inventory/legacy-migrations.ts`, corre `TRUNCATE event_subscribers CASCADE` y cierra ese `DataSource`. Después arranca con `startApp({ beforeInit })` y un `beforeInit` que registra el suscriptor `prueba.arranque`, que guarda los ids que recibe.
      - SE «First request after start»: sin llamar a `dispatchOnce`, `event_subscribers` contiene `prueba.arranque`. Un evento publicado con `app.get(DataSource).transaction((m) => app.get(EventOutbox).publish(m, { type: 'prueba.evento', aggregateId: randomUUID(), payload: {}, occurredAt: new Date() }))` tiene una entrega para `prueba.arranque`.
      - SE «Dispatcher off at start»: con `EVENT_DISPATCHER=off`, la entrega queda `pending`; después de llamar a `dispatchOnce()` hasta que devuelva `false`, queda `executed` y el suscriptor recibió el id.
  - Verifica: 1) `pnpm --dir services/api test src/shared/infrastructure/events/event-dispatcher.spec.ts`; 2) `pnpm --dir services/api test:e2e test/events/subscriber-registration.e2e-spec.ts` (base levantada); 3) `pnpm --dir services/api test:e2e test/events/typeorm-events.e2e-spec.ts` (vuelve a correr SE «Redelivery»); 4) el cierre.
  - Depende de: 0.2.

## 4. Dominio de la reserva

- [x] 4.1 [domain] Tipos de comando de reserva, estados, motivos e identificadores.
  - Archivos: modifica `services/api/src/inventory/domain/value-objects/command-values.ts`, `services/api/src/inventory/domain/value-objects/ids.vo.ts` y `services/api/src/inventory/domain/errors/inventory.errors.ts`. Crea `services/api/src/inventory/domain/value-objects/reservation-values.ts`. Amplía `services/api/src/inventory/domain/value-objects/value-objects.spec.ts`.
  - Hace (D2 «`CommandType` no se amplía»; Ubicación, `inventory` *domain*):
    - En `command-values.ts`: `RESERVATION_COMMAND_TYPES = ['RESERVE', 'RELEASE', 'EXPIRE', 'SELL'] as const`, `type ReservationCommandType` e `isReservationCommandType(raw: string): raw is ReservationCommandType`. `REJECT_REASONS` suma `'NOT_APPLICABLE'`, `'NOT_DUE'` y `'LINE_ALREADY_HELD'`. `COMMAND_TYPES`, `CommandType` y `parseCommandType` no cambian.
    - En `ids.vo.ts`: `ReservationId` con `of(raw)` y `generate()`, igual que `CommandId`. Un valor que no es uuid lanza `InvalidInventoryIdError('reserva', raw)`.
    - En `reservation-values.ts`: `RESERVATION_STATUSES = ['ACTIVE', 'FROZEN', 'SOLD', 'RELEASED', 'EXPIRED', 'REJECTED'] as const`, `type ReservationStatus` y `type ReservationRejectReason = 'INSUFFICIENT_STOCK' | 'LINE_ALREADY_HELD' | 'PROCESSING_FAILED'`. El objeto de valor `HolderRef` recorta y exige de 1 a 64 caracteres (`varchar(64)`); si no cumple, lanza `InvalidHolderRefError`. `assertLineNo(n: number): number` exige un entero de 1 a 32767 (`smallint`); si no cumple, lanza `InvalidLineNoError`.
    - En `inventory.errors.ts`: `InvalidHolderRefError` e `InvalidLineNoError`, que extienden `ValidationError`.
  - Pruebas: `value-objects.spec.ts`: `ReservationId.of('x')` lanza; `HolderRef.of('')` y uno de 65 caracteres lanzan, y uno de 64 se acepta; `assertLineNo(0)` y `assertLineNo(1.5)` lanzan; `isReservationCommandType('RESERVE')` es `true` y `('RECEIVE')`, `false`; `parseCommandType('RESERVE')` sigue lanzando `InvalidCommandTypeError` (D2).
  - Verifica: 1) `pnpm --dir services/api test src/inventory/domain/value-objects/value-objects.spec.ts`; 2) el cierre.
  - Depende de: ninguna.

- [x] 4.2 [domain] Entidad `StockReservation`.
  - Archivos: crea `services/api/src/inventory/domain/entities/stock-reservation.entity.ts` y `services/api/src/inventory/domain/entities/stock-reservation.entity.spec.ts`. Agrega `IllegalReservationTransitionError` (extiende `ConflictError`, como `IllegalCommandTransitionError`) a `services/api/src/inventory/domain/errors/inventory.errors.ts`. Agrega `export const EXPIRE_RETRY_SECONDS = 60` a `services/api/src/inventory/domain/value-objects/reservation-values.ts` (D4 «Avanzar la generación»: una constante del código, no una variable de entorno).
  - Hace (D2 «La fila de la reserva», D3, D4, D5):
    - Propiedades: `{ id: ReservationId; holderRef: HolderRef | null; lineNo: number | null; variantId: VariantId; units: number; status: ReservationStatus; rejectReason: ReservationRejectReason | null; saleFailed: boolean; expireAttempts: number; expireRetryAt: Date | null; expiresAt: Date | null; frozenUntil: Date | null; createdAt: Date; updatedAt: Date; resolvedAt: Date | null }`.
    - Fábricas:
      - `static restore(props)`.
      - `static activate(input: { id; holderRef; lineNo; variantId; units }, now, ttlSeconds)`: `ACTIVE`, con `expiresAt = now + ttlSeconds * 1000`.
      - `static rejected(input, reason: ReservationRejectReason, now)`: `REJECTED`, con `rejectReason = reason` y `resolvedAt = now`; `expiresAt` y `frozenUntil` nulos.
      - `static preClosed(id, variantId, now)`: `RELEASED`, con 0 unidades, `holderRef`, `lineNo`, `expiresAt` y `frozenUntil` nulos y `resolvedAt = now` (cierre previo, D2).
    - Lecturas: `get isLive` (`ACTIVE` o `FROZEN`); `dueAt(): Date | null` (`expiresAt` si está `ACTIVE`, `frozenUntil` si está `FROZEN`, si no `null`); `isDue(now)` (`dueAt() <= now`); `canFreeze(now)` (`ACTIVE` con `expiresAt > now`, o `FROZEN` con `frozenUntil > now`).
    - Cambios:
      - `freeze(now, holdSeconds)`: desde `ACTIVE` pasa a `FROZEN` con `frozenUntil = now + holdSeconds * 1000`, `expireAttempts = 0` y `expireRetryAt = null`. Desde una `FROZEN` vigente no cambia nada, tampoco `expireAttempts` ni `expireRetryAt` (D3). Lanza `IllegalReservationTransitionError` si `!canFreeze(now)`.
      - `advanceExpiry(dueAtMs: number, generation: number, resolvedAt: Date): boolean`: si la reserva está viva, `dueAt()?.getTime() === dueAtMs` y `expireAttempts === generation`, pone `expireAttempts = generation + 1` y `expireRetryAt = resolvedAt + EXPIRE_RETRY_SECONDS * 1000` y devuelve `true`; si no, no cambia nada y devuelve `false` (D4 «Avanzar la generación»).
      - `markSaleFailed(now)`: solo si está viva, fija `saleFailed = true` y devuelve `true`; si no, devuelve `false` sin cambiar nada (D2 «Reintentos agotados»).
      - `close(status: 'SOLD' | 'RELEASED' | 'EXPIRED', now)`: solo desde `ACTIVE` o `FROZEN`, y fija `resolvedAt`. Desde un final lanza.
    - `snapshot` y los getters de cada propiedad. Los usan los fakes de las tareas 5.3 y 5.9 y la política de la tarea 4.5.
  - Pruebas: `stock-reservation.entity.spec.ts`: `activate` con TTL de 1800 da `expiresAt` 30 min después; forma de `preClosed` y de `rejected`; `freeze` de una `ACTIVE` con `expireAttempts` 2 fija `frozenUntil` a 900 s, `expireAttempts` 0 y `expireRetryAt` nulo; congelar de nuevo una `FROZEN` con `expireAttempts` 1 no mueve `frozenUntil` ni `expireAttempts`; `canFreeze` es `false` para una `ACTIVE` con `expiresAt` igual a `now` y para una `FROZEN` con su plazo alcanzado (parte de dominio de SR «Frozen reservation past its hold» y «One of two reservations already overdue»); `advanceExpiry` con el vencimiento y la generación vigentes deja `expireAttempts` en `n + 1` y `expireRetryAt` 60 s después de la resolución, y con otro vencimiento o con otra generación devuelve `false` sin cambiar nada; `markSaleFailed` de una `RELEASED` devuelve `false`; `close` desde `SOLD` lanza; `isDue` usa `frozenUntil` en una `FROZEN`.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/domain/entities/stock-reservation.entity.spec.ts`; 2) el cierre.
  - Depende de: 4.1.

- [x] 4.3 [domain] Entidad `ReservationCommand` y la clave de `EXPIRE`.
  - Archivos: crea `services/api/src/inventory/domain/entities/reservation-command.entity.ts`, `services/api/src/inventory/domain/entities/reservation-command.entity.spec.ts`, `services/api/src/inventory/domain/value-objects/expire-key.ts` y `services/api/src/inventory/domain/value-objects/expire-key.spec.ts`.
  - Hace (D2 «Columnas obligatorias compartidas», «Claves de idempotencia» y «Ubicación del código»):
    - `expire-key.ts`, el único lugar donde se arma y se lee la clave de `EXPIRE` (lo usan el barrido, el manejador de `EXPIRE` y `failed()`): `expireKey(reservationId: string, dueAt: Date, generation: number): string` da `EXPIRE:<reserva>:<dueAt.getTime()>`, más `:<generation>` si `generation > 0`; `parseExpireKey(key: string): { reservationId: string; dueAtMs: number; generation: number } | null` hace lo inverso (generación 0 sin sufijo) y da `null` si la clave no tiene esa forma.
    - Propiedades de `ReservationCommand`: `{ id: CommandId; seq: number | null; reservationId: ReservationId; variantId: VariantId; type: ReservationCommandType; holderRef: HolderRef | null; lineNo: number | null; units: Quantity; reason: Reason; operator: Operator; typeCode: TypeCode | null; idempotencyKey: IdempotencyKey; requestHash: string; status: CommandStatus; rejectReason: RejectReason | null; attempts: number; availableAt: Date; acceptedAt: Date; resolvedAt: Date | null; movementId: MovementId | null }`.
    - Fábricas, todas con `now` como último argumento. Dejan el comando `PENDING`, con `attempts = 0`, `availableAt = acceptedAt = now` y `units = Quantity.positive(units)`. Solo `reserve` lleva titular y línea; las demás los dejan nulos (D2 «Esquema»):
      - `reserve({ reservationId, holderRef, lineNo, variantId, units }, now)`: clave `RESERVE:<reserva>`, motivo `Reserva`, operador `system:orders`, `typeCode` nulo.
      - `release({ reservationId, variantId, units }, now)`: clave `RELEASE:<reserva>`, motivo `Liberación de reserva`, operador `system:orders`, `typeCode` nulo.
      - `expire({ reservationId, variantId, units, dueAt, generation }, now)`: clave `expireKey(reservationId, dueAt, generation)`, motivo `Vencimiento de reserva`, operador `system:sweeper`, `typeCode` nulo.
      - `sell({ reservationId, variantId, units, orderNumber, confirmedBy }, now)`: clave `SELL:<reserva>`, motivo `Venta pedido ${orderNumber}`, operador `confirmedBy`, `typeCode = TypeCode.of('SALE')`.
    - `requestHash`: `sha256` hexadecimal de `JSON.stringify([clave, unidades, idVariante])`.
    - `static restore(props)`, `snapshot`, `reject(reason, now)`, `apply(movementId: MovementId | null, now)` y `scheduleRetry(attempts, retryAt)`, con el mismo orden de argumentos y la misma máquina `PENDING → APPLIED | REJECTED` que `StockCommand` (`stock-command.entity.ts:85-100`).
  - Pruebas:
    - `expire-key.spec.ts`: parte de dominio de SCQ «Key shapes» para `EXPIRE` (generaciones 0 y 1 de una reserva que vence en el epoch 1767225600000 dan `EXPIRE:<id>:1767225600000` y `EXPIRE:<id>:1767225600000:1`); `parseExpireKey` devuelve las tres partes y `generation` 0 sin sufijo; `parseExpireKey('RESERVE:<id>')` da `null`; la generación 999999 da una clave de 64 caracteres que `IdempotencyKey.of` acepta (D2: 7 + 36 + 13 + 2 + 6).
    - `reservation-command.entity.spec.ts`: SCQ «Key shapes» en el dominio (las cuatro formas); los motivos y operadores exactos; `holderRef` y `lineNo` no nulos solo en `reserve`; `typeCode` nulo en `reserve`, `release` y `expire` y `SALE` en `sell` (parte de dominio de SCQ «Reservation commands and the type»); la misma entrada da el mismo `requestHash` y otras unidades dan otro; `apply` desde `REJECTED` lanza `IllegalCommandTransitionError`.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/domain/entities/reservation-command.entity.spec.ts src/inventory/domain/value-objects/expire-key.spec.ts`; 2) el cierre.
  - Depende de: 4.1.

- [x] 4.4 [domain] Eventos de reserva.
  - Archivos: crea `services/api/src/inventory/domain/events/reservation-events.ts` y `services/api/src/inventory/domain/events/reservation-events.spec.ts`.
  - Hace (D2 «Eventos de reserva»; Ubicación, `inventory` *domain*):
    - Constantes de tipo: `RESERVATION_ACTIVATED = 'reservation.activated'`, `RESERVATION_REJECTED = 'reservation.rejected'`, `RESERVATION_RELEASED = 'reservation.released'`, `RESERVATION_EXPIRED = 'reservation.expired'`, `RESERVATION_SOLD = 'reservation.sold'` y `RESERVATION_SALE_REJECTED = 'reservation.sale_rejected'`, con la unión `ReservationEventType`.
    - Payload: `ReservationEventPayload { reservationId: string; holderRef: string; lineNo: number; variantId: string; units: number; status: ReservationStatus; availableAfter: number; reason: RejectReason | null; occurredAt: string }`. Todo evento de reserva lleva titular, línea y estado: los de `RESERVE` los toman del comando y los demás, de la fila (D2 «Eventos de reserva»).
    - Una clase base `ReservationEvent` con `type`, `aggregateId` (el id de la reserva), `occurredAt` y `toPayload()`. Seis subclases (`ReservationActivated`, `ReservationRejected`, `ReservationReleased`, `ReservationExpired`, `ReservationSold` y `ReservationSaleRejected`), cada una con `static of(input: { reservationId; holderRef; lineNo; variantId; units; status }, availableAfter: number, occurredAt: Date, reason: RejectReason | null = null)`.
    - No llevan datos de personas, como `StockApplied`.
  - Pruebas: `reservation-events.spec.ts`: las claves de `toPayload()` de cada uno de los seis son exactamente las de `ReservationEventPayload` (lista blanca, parte de dominio de SR «Activated reservation event»); `type` es la constante y `aggregateId`, el id de la reserva.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/domain/events/reservation-events.spec.ts`; 2) el cierre.
  - Depende de: 4.1.

- [x] 4.5 [domain] `ReservationPolicy.decide`, la tabla de efectos de D2.
  - Archivos: crea `services/api/src/inventory/domain/reservation-policy.ts` y `services/api/src/inventory/domain/reservation-policy.spec.ts`.
  - Hace (D2 «Firmas», «Decisión pura y sentencias» y «Efecto de cada comando»):
    - Tipos:
      - `ReservationSettings { readonly ttlSeconds: number; readonly confirmHoldSeconds: number }`.
      - `ReservationState { reservation: StockReservation | null; lineHeld: boolean; level: StockLevel }`.
      - `ReservationDecision { outcome: 'APPLIED' | 'REJECTED'; rejectReason: RejectReason | null; write: 'INSERT' | 'UPDATE' | 'NONE'; reservation: StockReservation | null; reservedDelta: number; onHandDelta: number; fact: ReservationEventType | null }`. `reservation` es la fila a guardar, nueva o cambiada; nunca muta `state.reservation`, sino que la copia con `StockReservation.restore`.
    - `ReservationPolicy.decide(command: ReservationCommand, state: ReservationState, now: Date, settings: ReservationSettings): ReservationDecision` despacha a `decideReserve`, `decideRelease`, `decideExpire` y `decideSell`, de 25 líneas como máximo cada una (una auxiliar más por función si se pasa). `RELEASE`, `EXPIRE` y `SELL` usan `u = reservation.units` (las unidades de la fila), nunca las del comando (D2 «Columnas obligatorias compartidas»); solo `RESERVE` usa las del comando. Las 14 filas de la tabla «Efecto de cada comando» de D2:
      - `RESERVE` sin fila, línea libre y `u <= disponible`: `INSERT` `ACTIVE` (`activate` con `settings.ttlSeconds`), `reservedDelta = +u`, `APPLIED`, `reservation.activated`.
      - `RESERVE` sin fila, línea libre y `u > disponible`: `INSERT` `REJECTED` con `rejectReason` `INSUFFICIENT_STOCK`, comando `REJECTED` `INSUFFICIENT_STOCK`, `reservation.rejected`.
      - `RESERVE` sin fila y `lineHeld`: `INSERT` `REJECTED` con `rejectReason` `LINE_ALREADY_HELD`, comando `REJECTED` `LINE_ALREADY_HELD`, `reservation.rejected`. La línea ocupada se mira antes que el stock.
      - `RESERVE` con fila: `NONE`, `REJECTED` `NOT_APPLICABLE`, sin evento.
      - `RELEASE` sobre `ACTIVE` o `FROZEN`: `UPDATE` a `RELEASED`, `reservedDelta = -u`, `APPLIED`, `reservation.released`.
      - `RELEASE` sin fila: `INSERT` `preClosed`, `APPLIED`, sin evento.
      - `RELEASE` sobre un final: `NONE`, `NOT_APPLICABLE`, sin evento.
      - `EXPIRE` sobre una viva que ya vence (`isDue(now)`): `UPDATE` a `EXPIRED`, `-u`, `APPLIED`, `reservation.expired`.
      - `EXPIRE` sobre una viva que no vence: `NONE`, `NOT_DUE`, sin evento. Avanzar la generación no es de la política: lo hace el manejador (tarea 5.11).
      - `EXPIRE` sobre un final o sin fila: `NONE`, `NOT_APPLICABLE`, sin evento.
      - `SELL` sobre `ACTIVE` o `FROZEN`, aunque haya vencido: `UPDATE` a `SOLD`, `reservedDelta = -u`, `onHandDelta = -u`, `APPLIED`, `reservation.sold`. El adaptador escribe el movimiento y `stock.applied` porque `onHandDelta ≠ 0`.
      - `SELL` sobre `SOLD`: `NONE`, `NOT_APPLICABLE`, sin evento.
      - `SELL` sobre `RELEASED`, `EXPIRED` o `REJECTED`: `NONE`, `NOT_APPLICABLE`, `reservation.sale_rejected`.
      - `SELL` sin fila: `NONE`, `NOT_APPLICABLE`, sin evento.
  - Pruebas: `reservation-policy.spec.ts`, un `it` por cada una de las 14 filas, cuyo nombre empieza con «D2:», agrupados en una función `xxxCases()` por tipo de comando, más:
    - «RESERVE fija el vencimiento con el TTL de settings» (con `ttlSeconds: 6`, `expiresAt = now + 6 s`);
    - «SELL vende una ACTIVE vencida» (parte de dominio de SR «Sale of an overdue reservation not yet swept»);
    - «EXPIRE de una FROZEN vence por frozen_until y no por expires_at»;
    - «RELEASE, EXPIRE y SELL usan las unidades de la fila» (comando de 2 unidades, fila de 1: `reservedDelta = -1`).
    - Partes de dominio de SR «Reservation accepted», «Reservation rejected», «Sale of a reservation without a row» y «RESERVE in every state».
  - Verifica: 1) `pnpm --dir services/api test src/inventory/domain/reservation-policy.spec.ts`; 2) el cierre.
  - Depende de: 4.2, 4.3, 4.4.

- [x] 4.6 [domain] Puertos de repositorio de reservas.
  - Archivos: crea `services/api/src/inventory/domain/stock-reservations.repository.port.ts` y `services/api/src/inventory/domain/reservation-commands.repository.port.ts`.
  - Hace («Puertos nuevos y firmas»):
    - `stock-reservations.repository.port.ts`:
      - `DueReservation { reservationId: string; variantId: string; units: number; dueAt: Date; generation: number }`.
      - `HolderReservationRow { reservationId: string; lineNo: number; status: ReservationStatus; rejectReason: ReservationRejectReason | null; expiresAt: Date | null; frozenUntil: Date | null; saleFailed: boolean }`, las columnas de `ReservationSnapshot` (D3).
      - `interface StockReservationsRepository { findDue(now: Date, limit: number): Promise<DueReservation[]>; freezeAll(holderRef: string, reservationIds: string[], now: Date, holdSeconds: number): Promise<boolean>; deferExpiry(reservationId: string, until: Date): Promise<void>; findByHolder(holderRef: string): Promise<HolderReservationRow[]>; overdueCount(now: Date): Promise<number> }`.
      - `STOCK_RESERVATIONS_REPOSITORY = Symbol('StockReservationsRepository')`. No se exporta fuera de `inventory`.
    - `reservation-commands.repository.port.ts`: `interface ReservationCommandsRepository { enqueueAll(commands: ReservationCommand[]): Promise<number> }` (cuántos creó; una clave que ya existía no cuenta) y `RESERVATION_COMMANDS_REPOSITORY = Symbol('ReservationCommandsRepository')`.
    - Son solo tipos: no tienen implementación hasta las tareas 5.1 y 5.3, y no rompen el lint.
  - Pruebas: sin prueba propia; los contratos de las tareas 5.1 y 5.3 los ejercen. El paso 2 del cierre comprueba los tipos.
  - Verifica: 1) `pnpm --dir services/api exec tsc --noEmit -p tsconfig.json`; 2) el cierre.
  - Depende de: 4.3.

- [x] 4.7 [application] `ReservationDecider` y `RESERVATION_SETTINGS`.
  - Archivos: modifica `services/api/src/inventory/application/ports/inventory.ports.ts` y `services/api/src/inventory/inventory.module.ts` (arreglo `providers`). Crea `services/api/src/inventory/application/ports/inventory.ports.spec.ts` y `services/api/test/inventory/inventory-wiring.e2e-spec.ts`.
  - Hace (D2 «Firmas»; D12 «La aplicación no puede leer `ConfigService`»):
    - `inventory.ports.ts`: `export type ReservationDecider = (command: ReservationCommand, state: ReservationState, now: Date, settings: ReservationSettings) => ReservationDecision`; reexporta `ReservationSettings`; `export const RESERVATION_SETTINGS = Symbol('ReservationSettings')`. Los tipos viven en el dominio (tarea 4.5) porque `ReservationPolicy` los usa y el dominio no importa la aplicación.
    - `InventoryModule`: `{ provide: RESERVATION_SETTINGS, inject: [ConfigService], useFactory: (config: ConfigService<Env, true>) => ({ ttlSeconds: config.get('RESERVATION_TTL_SECONDS', { infer: true }), confirmHoldSeconds: config.get('RESERVATION_CONFIRM_HOLD_SECONDS', { infer: true }) }) }`.
  - Pruebas:
    - `inventory.ports.spec.ts`: `const decider: ReservationDecider = ReservationPolicy.decide` y `typeof decider` es `'function'`. Si la firma no coincide, falla el paso 2 del cierre (`tsc --noEmit` compila los `*.spec.ts`).
    - `inventory-wiring.e2e-spec.ts`: con `startApp()`, `app.get(RESERVATION_SETTINGS)` es `{ ttlSeconds: 1800, confirmHoldSeconds: 900 }`; con `startApp({ env: { RESERVATION_TTL_SECONDS: '6', ORDER_RESERVING_TIMEOUT_SECONDS: '5' } })`, `ttlSeconds` vale 6.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/application/ports/inventory.ports.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/inventory-wiring.e2e-spec.ts` (base levantada); 3) el cierre.
  - Depende de: 4.5, 1.1, 0.2.

## 5. Persistencia y procesamiento de inventario

En este grupo, `adaptador` es `services/api/src/inventory/infrastructure/persistence/typeorm-stock-processing.adapter.ts`, `fake de procesamiento` es `services/api/src/inventory/testing/in-memory-stock-processing.ts`, `contrato de procesamiento` es `services/api/src/inventory/testing/stock-command-processing.contract.ts`, `almacén` es `services/api/src/inventory/testing/in-memory-stock-store.ts`, `spec del fake` es `services/api/src/inventory/testing/in-memory-stock.spec.ts` y `e2e de inventario` es `services/api/test/inventory/typeorm-inventory.e2e-spec.ts`. Las funciones de fábrica de la e2e de inventario (`queueContracts`, `processingContracts`) miden hoy 13 y 20 líneas: cada contrato nuevo se registra en una función nueva de esa e2e, no en las existentes.

- [x] 5.1 [infrastructure] `TypeOrmReservationCommandsRepository.enqueueAll`, su fake y su contrato.
  - Archivos:
    - Crea `services/api/src/inventory/infrastructure/persistence/typeorm-reservation-commands.repository.ts`, `services/api/src/inventory/testing/in-memory-reservation-commands.repository.ts` (clase `InMemoryReservationCommands`) y `services/api/src/inventory/testing/reservation-commands-repository.contract.ts` (`reservationCommandsRepositoryContract`).
    - Modifica `services/api/src/inventory/infrastructure/persistence/inventory.rows.ts`: `CommandRow` (líneas 21-39) pasa a `type_code: string | null` y suma `reservation_id: string | null`, `holder_ref: string | null` y `line_no: number | null`; `toCommand` (líneas 62-81) usa `TypeCode.of(row.type_code as string)` (todo comando de movimiento tiene código); y se agrega `toReservationCommand(row: CommandRow): ReservationCommand`.
    - Modifica `services/api/src/inventory/testing/in-memory-stock-store.ts`: suma `readonly reservationCommands = new Map<string, ReservationCommand>()` y `readonly reservations = new Map<string, StockReservation>()`. `nextSeq()` lo comparten los dos tipos de comando.
    - Registra el contrato en `services/api/src/inventory/testing/in-memory-stock.spec.ts` y en `services/api/test/inventory/typeorm-inventory.e2e-spec.ts` (función nueva `reservationQueueContracts`, Postgres, con `truncateAll` en la fábrica).
    - En `services/api/src/inventory/inventory.module.ts` agrega `{ provide: RESERVATION_COMMANDS_REPOSITORY, useClass: TypeOrmReservationCommandsRepository }`.
    - Amplía `services/api/test/catalog/catalog-api.e2e-spec.ts`.
  - Hace (D2 «Encolado»):
    - `enqueueAll(commands)` corre todo en un `dataSource.transaction`, partido en `lockLanes(manager, commands)` e `insertCommand(manager, command): Promise<boolean>`.
    - `lockLanes` toma `SELECT pg_advisory_xact_lock($1, hashtext($2))` con `NS_ENQUEUE` (de `advisory-locks.ts`) para cada variante distinta, en orden de id de variante (comparación de texto).
    - `insertCommand`, en el orden recibido: `INSERT INTO stock_commands (id, variant_id, type, quantity, reason, operator, idempotency_key, request_hash, status, attempts, available_at, accepted_at, type_code, reservation_id, holder_ref, line_no) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'PENDING', 0, $9, $9, $10, $11, $12, $13) ON CONFLICT (idempotency_key) DO NOTHING RETURNING id`, y devuelve si insertó.
    - Una clave que ya existe no crea nada y no se compara su huella, sea de un comando de reserva o de uno de movimiento; no lanza conflicto (D2 «Encolado»; SCQ «Commands are idempotent»).
    - Devuelve cuántos comandos creó («Puertos nuevos y firmas»).
    - El fake hace lo mismo sobre el almacén: una clave presente en `store.commands` o en `store.reservationCommands` no crea nada.
  - Pruebas: `reservationCommandsRepositoryContract(label, make)`. El mundo es `{ commands: ReservationCommandsRepository; movements: StockCommandsRepository; newVariant(): Promise<VariantId>; pendingOf(variantId): Promise<{ type: string; key: string | null; units: number }[]> }`; `pendingOf` lista los `PENDING` de los dos grupos por `seq`: en el fake, desde el almacén; en Postgres, con `SELECT type, idempotency_key AS key, quantity AS units FROM stock_commands WHERE variant_id = $1 AND status = 'PENDING' ORDER BY seq`. Casos:
    - SCQ «Same reservation requested twice»: dos `enqueueAll` del mismo `RESERVE` dejan uno solo; el segundo devuelve 0.
    - «un lote conserva el orden recibido»: `RELEASE` y después `RESERVE`.
    - «orden con los comandos de movimiento»: `RECEIVE` (con `movements.enqueue`), un `RESERVE` y un `WITHDRAW` quedan en ese orden.
    - «clave ya usada por un comando de movimiento»: una salida con la clave `RESERVE:<id>` y después `enqueueAll([ese reserve])` devuelve 0, no lanza y solo queda la salida.
    - SCQ «Reservation key repeated with other content»: con un `RESERVE` de 1 unidad encolado, `enqueueAll` de otro `RESERVE` de la misma reserva con 2 unidades devuelve 0, no lanza y el pendiente sigue con 1 unidad.
    - «cuenta los creados sin las claves repetidas»: un lote de 3 con 1 ya existente devuelve 2.
    - «titular y línea solo en RESERVE», solo en la e2e de inventario: un `INSERT` directo de un `RESERVE` sin `holder_ref` y otro de un `SELL` con `holder_ref` y `line_no` fallan por `CK_stock_commands_holder`.
    - SCQ «Reservation commands and the type», solo en la e2e de inventario: tras encolar un `RESERVE` y un `SELL`, `type_code` es nulo y `'SALE'`.
    - PC «Change the SKU of a variant with reservations», en `catalog-api.e2e-spec.ts`: una variante sin movimientos y con un `RESERVE` encolado (`app.get(RESERVATION_COMMANDS_REPOSITORY).enqueueAll(...)`) rechaza con 409 el cambio de SKU hecho con la misma llamada del caso «el Gerente edita el producto y cambia el precio y el SKU de una variante» (línea 141: `PATCH /catalog/variants/:id` con `sku`).
  - Verifica: 1) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts` (base levantada); 3) `pnpm --dir services/api test:e2e test/catalog/catalog-api.e2e-spec.ts` (vuelve a correr PC «Deactivate a product» y «Delete is not offered»); 4) `pnpm --dir services/api test src/catalog` (vuelve a correr PC «Change a SKU»); 5) el cierre.
  - Depende de: 2.1, 4.6, 1.4.

- [x] 5.2 [infrastructure] `StockCommandsRepository` aparta los comandos de reserva.
  - Archivos: modifica `services/api/src/inventory/infrastructure/persistence/typeorm-stock-commands.repository.ts` (`findById`, líneas 39-45; `existing`, líneas 55-63), `services/api/src/inventory/testing/in-memory-stock-commands.repository.ts` (`enqueue`, líneas 19-29; `findById`; `queueStats`, líneas 36-43), `services/api/src/inventory/testing/stock-commands-repository.contract.ts`, `services/api/src/inventory/testing/in-memory-stock.spec.ts`, `services/api/test/inventory/typeorm-inventory.e2e-spec.ts` y `services/api/test/inventory/inventory-api.e2e-spec.ts`.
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
  - Verifica: 1) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts` (base levantada); 3) `pnpm --dir services/api test:e2e test/inventory/inventory-api.e2e-spec.ts` (vuelve a correr los escenarios existentes de SCQ, MT y WS que la tabla le asigna); 4) el cierre.
  - Depende de: 5.1.

- [x] 5.3 [infrastructure] `StockReservationsRepository`: congelar y leer por titular.
  - Archivos: crea `services/api/src/inventory/infrastructure/persistence/typeorm-stock-reservations.repository.ts`, `services/api/src/inventory/testing/in-memory-stock-reservations.ts` (clase `InMemoryStockReservations`, sobre `InMemoryStockStore.reservations`) y `services/api/src/inventory/testing/stock-reservations-repository.contract.ts` (`stockReservationsRepositoryContract`). Modifica `services/api/src/inventory/infrastructure/persistence/inventory.rows.ts` (suma `ReservationRow` y `toReservation(row)`), `services/api/test/inventory/inventory-sql.ts` (suma `insertReservation(db, reservation: StockReservation)`, que inserta todas las columnas de la fila), `services/api/src/inventory/testing/in-memory-stock.spec.ts`, `services/api/test/inventory/typeorm-inventory.e2e-spec.ts` (función nueva `reservationsContracts`) y `services/api/src/inventory/inventory.module.ts` (provider `{ provide: STOCK_RESERVATIONS_REPOSITORY, useClass: TypeOrmStockReservationsRepository }`, sin agregarlo a `exports`: `orders` usa los casos de uso de la tarea 6.7).
  - Hace (D3 «Congelar», «Todas o ninguna» y `listByHolder`):
    - `freezeAll(holderRef, ids, now, holdSeconds)`, en una transacción, partida en `lockRequested`, `allFreezable` y `freezeActive`:
      - Con lista vacía devuelve `true` sin tocar nada. Quita los ids repetidos y corre `SELECT id, status, expires_at, frozen_until FROM stock_reservations WHERE id = ANY($1::uuid[]) AND holder_ref = $2 ORDER BY id FOR UPDATE`.
      - Devuelve `false` sin cambiar nada si faltan filas (sin fila o de otro titular) o si alguna no cumple «`ACTIVE` con `expires_at > now`» ni «`FROZEN` con `frozen_until > now`».
      - Si todas cumplen, corre `UPDATE stock_reservations SET status = 'FROZEN', frozen_until = $2, expire_attempts = 0, expire_retry_at = NULL, updated_at = $3 WHERE id = ANY($1::uuid[]) AND status = 'ACTIVE'`, con `frozen_until = now + holdSeconds`, y devuelve `true`. Una `FROZEN` vigente no cambia: ni su plazo ni `expire_attempts` ni `expire_retry_at` («Puertos nuevos y firmas»; D3).
    - `findByHolder(holderRef)`: `SELECT id, line_no, status, reject_reason, expires_at, frozen_until, sale_failed FROM stock_reservations WHERE holder_ref = $1 ORDER BY line_no, created_at`, por el índice `IDX_stock_reservations_holder`. La fila de un cierre previo no tiene titular y no aparece (D3).
    - `findDue`, `deferExpiry` y `overdueCount` lanzan `new Error('no implementado: tarea 5.4')` (o `5.5`), en el adaptador y en el fake, hasta esas tareas.
    - El fake usa `StockReservation.canFreeze` y `freeze`.
  - Pruebas: `stockReservationsRepositoryContract(label, make)`. El mundo es `{ reservations: StockReservationsRepository; commands: ReservationCommandsRepository; newVariant(): Promise<VariantId>; seed(reservation: StockReservation): Promise<void>; rowOf(id): Promise<StockReservation | null> }`; en Postgres, `seed` usa `insertReservation`. Casos, uno por `it` y agrupados en funciones `freezeCases` y `holderCases`:
    - SR «Two reservations held for the sale»: dos `ACTIVE` quedan `FROZEN` con el mismo `frozenUntil`, 900 s después.
    - SR «One of two reservations already overdue»: una vence exactamente a `now`; devuelve `false` y ninguna cambia.
    - SR «Freezing again keeps the hold»: `true` y `frozenUntil` igual.
    - SR «Frozen reservation past its hold»: `false`.
    - SR «Freezing with a foreign, missing or ended reservation»: seis pruebas, una `ACTIVE` del titular junto con una de otro titular, un id sin fila, una `SOLD`, una `RELEASED`, una `EXPIRED` y una `REJECTED`: las seis dan `false` y ninguna cambia.
    - SR «Repeated ids»: el mismo id dos veces congela una vez y da `true`.
    - SR «Empty list»: `freezeAll` con `[]` da `true` y nada cambia.
    - «congelar una ACTIVE con expire_attempts 2 la deja en 0 y expire_retry_at nulo; congelar otra vez una FROZEN con expire_attempts 2 y expire_retry_at fijado no los cambia».
    - SR «Holder read»: con una `SOLD` de la línea 1 (intento 1), una `REJECTED` con `LINE_ALREADY_HELD` de la línea 1 (intento 2), una `FROZEN` con `saleFailed` de la línea 2, un `RESERVE` de la línea 3 encolado sin fila y una fila de cierre previo de una reserva de la línea 4, `findByHolder` devuelve las tres primeras con línea, estado, motivo de rechazo, vencimientos y `saleFailed`.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts` (base levantada); 3) el cierre.
  - Depende de: 5.1, 4.2.

- [x] 5.4 [infrastructure] `StockReservationsRepository`: vencidas (`findDue` y `deferExpiry`).
  - Archivos: modifica `services/api/src/inventory/infrastructure/persistence/typeorm-stock-reservations.repository.ts`, `services/api/src/inventory/testing/in-memory-stock-reservations.ts`, `services/api/src/inventory/testing/stock-reservations-repository.contract.ts`, `services/api/src/inventory/testing/in-memory-stock.spec.ts` y `services/api/test/inventory/typeorm-inventory.e2e-spec.ts`.
  - Hace (D4 «Generaciones», «Estado del vencimiento en la fila» y paso 1; «Puertos nuevos y firmas»):
    - `findDue(now, limit)`: `SELECT id, variant_id, units, CASE status WHEN 'ACTIVE' THEN expires_at ELSE frozen_until END AS due_at, expire_attempts AS generation FROM stock_reservations r WHERE ((status = 'ACTIVE' AND expires_at <= $1) OR (status = 'FROZEN' AND frozen_until <= $1)) AND (expire_retry_at IS NULL OR expire_retry_at <= $1) AND NOT EXISTS (SELECT 1 FROM stock_commands c WHERE c.reservation_id = r.id AND c.type = 'EXPIRE' AND c.status = 'PENDING') ORDER BY due_at LIMIT $2`. No lee claves.
    - `deferExpiry(reservationId, until)`: `UPDATE stock_reservations SET expire_retry_at = $2, updated_at = now() WHERE id = $1`.
    - El fake usa las mismas columnas en memoria; `overdueCount` sigue lanzando hasta la tarea 5.5.
    - El mundo del contrato suma `setExpiryState(reservationId, attempts, retryAt)` (en Postgres, un `UPDATE` de las dos columnas).
  - Pruebas: en una función `dueCases`: SR «Sweep in order of due time» en la parte de repositorio (150 vencidas con horas distintas, `limit` 100: las 100 primeras); «salta las que tienen un EXPIRE pendiente»; «una FROZEN vence por frozen_until»; «devuelve generation = expire_attempts»; SR «The one-minute wait is exact» en la parte de repositorio (`expire_attempts` 5 y `expire_retry_at` en `t`: con `now = t - 1 s` no aparece y con `now = t` aparece con `generation` 5); «deferExpiry la aparta hasta esa hora»; parte de repositorio de SR «Reservations waiting after a failure do not block the sweep» (100 vencidas con `expire_retry_at` en el futuro y una vencida nueva: solo aparece la nueva).
  - Verifica: 1) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts` (base levantada); 3) el cierre.
  - Depende de: 5.3.

- [x] 5.5 [infrastructure] `StockReservationsRepository`: retenidas (`overdueCount`).
  - Archivos: modifica `services/api/src/inventory/infrastructure/persistence/typeorm-stock-reservations.repository.ts`, `services/api/src/inventory/testing/in-memory-stock-reservations.ts`, `services/api/src/inventory/testing/stock-reservations-repository.contract.ts`, `services/api/src/inventory/testing/in-memory-stock.spec.ts` y `services/api/test/inventory/typeorm-inventory.e2e-spec.ts`.
  - Hace (D4 «Vigilancia»): `overdueCount(now)` cuenta las reservas distintas `ACTIVE` o `FROZEN` con vencimiento (`expires_at` o `frozen_until` según su estado) `<= now - 60 s`, o con un `RELEASE` `REJECTED` con `PROCESSING_FAILED`. El mundo del contrato suma `rejectCommand(key, reason, at)` (en Postgres, `UPDATE stock_commands SET status = 'REJECTED', reject_reason = $2, resolved_at = $3 WHERE idempotency_key = $1`).
  - Pruebas: «vencida hace 60 s cuenta y hace 59 s no»; «una FROZEN con frozen_until hace 60 s cuenta»; parte de repositorio de SR «Release that exhausted its retries» (una `ACTIVE` sin vencer con su `RELEASE` `REJECTED`/`PROCESSING_FAILED` cuenta 1).
  - Verifica: 1) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts` (base levantada); 3) el cierre.
  - Depende de: 5.4.

- [x] 5.6 [infrastructure] Partir el adaptador de procesamiento sin cambiar su comportamiento.
  - Archivos: crea `services/api/src/inventory/infrastructure/persistence/stock-writes.ts`. Modifica `services/api/src/inventory/infrastructure/persistence/typeorm-stock-processing.adapter.ts`.
  - Hace (design, Context «Funciones cortas»; D2 «Ubicación del código»). Refactor puro, para que las tareas 5.7 a 5.14 sumen funciones nuevas sin alargar las existentes:
    - Mueve `writeMovement` (línea 163) y `recordEvent` (línea 149) del adaptador a funciones exportadas de `stock-writes.ts`: `writeMovement(manager: EntityManager, movement: StockMovement): Promise<void>` y `recordStockApplied(manager: EntityManager, outbox: EventOutbox, movement: StockMovement, reserved: number): Promise<void>`, con el mismo SQL. El adaptador las importa. Las usará también la venta (tarea 5.12).
    - De `inTransaction` (líneas 74-94) extrae `processMovement(manager, command: StockCommand, decide: StockDecider, now): Promise<ProcessedCommand>`, todo lo que viene después de reclamar y convertir la fila. `inTransaction` queda con el candado, el reclamo, la conversión, el conteo del intento y la llamada a `processMovement`.
    - De `failed()` (líneas 227-251) extrae `markExhausted(id, now)` (el `UPDATE … REJECTED … WHERE id = $1 AND status = 'PENDING'`) y `scheduleRetry(id, availableAt)` (el `UPDATE … available_at`). `failed()` queda eligiendo entre las dos y releyendo la fila.
  - Pruebas: sin pruebas nuevas. El contrato de procesamiento y las e2e existentes pasan sin cambios.
  - Verifica: 1) `pnpm --dir services/api test`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts` (base levantada); 3) `pnpm --dir services/api test:e2e test/inventory/inventory-api.e2e-spec.ts`; 4) el cierre.
  - Depende de: 1.4.

- [x] 5.7 [infrastructure] Cambio de firma de `processNext` con todos sus usos en un commit.
  - Archivos:
    - `services/api/src/inventory/application/ports/inventory.ports.ts`: `ProcessedCommand` (líneas 32-37) y `processNext` (línea 44).
    - `services/api/src/inventory/infrastructure/persistence/typeorm-stock-processing.adapter.ts`: `processNext` (línea 52), `tryProcess` (61), `inTransaction` (74), `countAttempt` (98) y `failed`.
    - `services/api/src/inventory/testing/in-memory-stock-processing.ts`: `processNext` (22), `candidate` (34-43), `resolve` (46) y `failed` (82).
    - `services/api/src/inventory/application/use-cases/process-next-stock-command.use-case.ts`: `ProcessedResult` y `execute`, línea 28.
    - `services/api/src/inventory/application/use-cases/inventory.use-cases.spec.ts` (lee `processed?.command.status`, línea 155; debe seguir compilando).
    - Crea `services/api/src/inventory/application/dtos/reservation.dtos.ts`.
    - `services/api/src/inventory/testing/stock-command-processing.contract.ts`: constantes `decide` (línea 50) y `boom` (51-53), y llamadas en las líneas 59, 69, 76, 90, 180, 197, 209 y 223.
    - Crea `services/api/src/inventory/testing/test-deciders.ts`.
    - `services/api/src/inventory/infrastructure/queue/stock-command-processor.ts` y `services/api/src/seed/seed-catalog.ts:117` solo comparan el resultado con `null`: se revisan y no cambian.
  - Hace (D2 «Firmas»):
    - `type ProcessingDeciders = { stock: StockDecider; reservation: ReservationDecider }` y `processNext(deciders: ProcessingDeciders, now: Date): Promise<ProcessedCommand | null>`.
    - `ProcessedCommand` es la unión de D2 «Firmas»: `{ kind: 'MOVEMENT'; command: StockCommand; movement: StockMovement | null; outcome: ProcessOutcome }` o `{ kind: 'RESERVATION'; command: ReservationCommand; reservation: StockReservation | null; outcome: ProcessOutcome }`. Los accesos a `.movement` del contrato (líneas 76-90 y las demás que lo lean) pasan a estrechar antes con `result?.kind === 'MOVEMENT'`.
    - En el adaptador:
      - Después de `CLAIM`, `inTransaction` despacha por `rows[0].type` en una función nueva `dispatchClaimed(manager, row, deciders, now)`. Un tipo de movimiento sigue igual que hoy, con `processMovement` y `deciders.stock`.
      - Un tipo de reserva se convierte con `toReservationCommand`, cuenta su intento y lanza `new Error('Comando de reserva sin manejador (tarea 5.8)')`. Cae en `failed()`, que reintenta: hoy no se encola ningún comando de reserva fuera de los contratos.
      - `countAttempt` recibe el id como texto.
      - `failed()` convierte la fila releída según su tipo con una función nueva `toProcessed(row)` y devuelve la rama que corresponde, todavía sin transacción (la reescriben las tareas 5.13 y 5.14).
    - En el fake: `candidate` une `store.commands` y `store.reservationCommands` por `seq`, el más antiguo de cada variante; la rama de reserva lanza igual que en el adaptador; `failed` maneja los dos tipos.
    - El caso de uso llama a `processNext({ stock: StockPolicy.decide, reservation: ReservationPolicy.decide }, now)`. `ProcessedResult` pasa a `{ kind: 'MOVEMENT'; command: StockCommandResult; outcome } | { kind: 'RESERVATION'; command: ReservationCommandResult; outcome }`.
    - `test-deciders.ts` (design, Ubicación `inventory` *testing*): `alwaysThrows: ProcessingDeciders`, cuyos dos decisores lanzan `new Error('fallo simulado')`, y `throwsFor(variantId: string): ProcessingDeciders`, que lanza solo para comandos de esa variante y usa `StockPolicy.decide` y `ReservationPolicy.decide` para las demás. La constante `boom` del contrato (líneas 51-53) se reemplaza por `alwaysThrows`, y `decide` por `{ stock: StockPolicy.decide, reservation: ReservationPolicy.decide }`.
    - `reservation.dtos.ts` define `ReservationCommandResult = { id, type, reservationId, status, rejectReason }` (D2 «Firmas») y `toReservationCommandResult(command)`.
  - Pruebas: el contrato existente pasa sin cambios de expectativas. Caso nuevo: «un ingreso devuelve kind MOVEMENT».
  - Verifica: 1) `pnpm --dir services/api test`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts` (base levantada); 3) `pnpm --dir services/api test:e2e test/inventory/inventory-api.e2e-spec.ts`; 4) el cierre.
  - Depende de: 5.6, 5.1, 4.7.

- [x] 5.8 [infrastructure] `ReservationCommandHandler`: `RESERVE` en Postgres.
  - Archivos: crea `services/api/src/inventory/infrastructure/persistence/reservation-command.handler.ts`. Modifica `services/api/src/inventory/infrastructure/persistence/typeorm-stock-processing.adapter.ts` (rama de reserva de `dispatchClaimed`; inyecta el manejador), `services/api/src/inventory/inventory.module.ts` (provider `ReservationCommandHandler`), `services/api/src/inventory/testing/stock-command-processing.contract.ts` (exporta `reservationProcessingContract(label, make)` con su mundo y sus casos) y `services/api/test/inventory/typeorm-inventory.e2e-spec.ts` (función nueva `reservationProcessingContracts`, que lo registra solo en Postgres).
  - Hace (D2 «Un carril, dos decisiones», «Decisión pura y sentencias» y «Línea ocupada»):
    - Clase `@Injectable() ReservationCommandHandler` con `constructor(outbox: EventOutbox, @Inject(RESERVATION_SETTINGS) settings: ReservationSettings)` y `handle(manager, command, decide: ReservationDecider, now): Promise<ProcessedCommand>`, partido en `loadState`, una función por tipo y las escrituras, de 25 líneas como máximo cada una. `RELEASE`, `EXPIRE` y `SELL` lanzan `new Error('pendiente: tareas 5.10 a 5.12')`.
    - `loadState`: `INSERT INTO stock_levels (variant_id) VALUES ($1) ON CONFLICT DO NOTHING`; `SELECT * FROM stock_levels WHERE variant_id = $1 FOR UPDATE`; `SELECT * FROM stock_reservations WHERE id = $1 FOR UPDATE`; y, solo en `RESERVE`, `lineHeld`: `SELECT 1 FROM stock_reservations WHERE holder_ref = $1 AND line_no = $2 AND status IN ('ACTIVE','FROZEN','SOLD') AND id <> $3 LIMIT 1`.
    - `RESERVE` aplicado: `UPDATE stock_levels SET reserved = reserved + $2, updated_at = $3 WHERE variant_id = $1 AND on_hand - reserved >= $2 RETURNING on_hand, reserved`; si no devuelve fila, lanza (D2 «Una actualización de stock sin efecto es un error»).
    - La fila, aplicada o rechazada: `INSERT INTO stock_reservations (id, variant_id, holder_ref, line_no, units, status, reject_reason, expires_at, created_at, updated_at, resolved_at) VALUES (…)` con los valores de `decision.reservation`.
    - El comando: `UPDATE stock_commands SET status = $2, reject_reason = $3, resolved_at = $4 WHERE id = $1 AND status = 'PENDING'`.
    - El evento: `outbox.publish(manager, …)` con titular y línea del comando y `availableAfter = on_hand - reserved` después del cambio (sin cambio, el leído).
    - El mundo de `reservationProcessingContract` es el de `stockCommandProcessingContract` más `reservationCommands: ReservationCommandsRepository`, `seedReservation(r)`, `reservationOf(id): Promise<StockReservation | null>`, `levelOf(variantId): Promise<{ onHand: number; reserved: number } | null>`, `setLevel(variantId, onHand, reserved)` y `eventsOfAggregate(id)` (en Postgres, `SELECT type, payload FROM domain_events WHERE aggregate_id = $1 ORDER BY seq`). Los casos van en funciones `reserveCases(make)`.
  - Pruebas: solo contra Postgres en esta tarea:
    - SR «RESERVE in every state» (sin fila con disponible suficiente e insuficiente, y con fila en cada uno de los seis estados);
    - SR «Reservation accepted», SR «Reservation rejected», SR «Reservation of a variant without a stock level»;
    - SR «New reservation for a held line» con la línea ocupada por una `ACTIVE` y por una `FROZEN`;
    - SR «Activated reservation event», SR «Rejected reservation event», SE «Rejected reservation», SCQ «Applied reservation command».
  - Verifica: 1) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts` (base levantada); 2) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts` (sigue pasando sin el contrato nuevo); 3) el cierre.
  - Depende de: 5.7, 5.3.

- [x] 5.9 [testing] `RESERVE` en el fake de procesamiento, y carril y concurrencia en los dos lados.
  - Archivos: modifica `services/api/src/inventory/testing/in-memory-stock-processing.ts` (constructor y rama de reserva), `services/api/src/inventory/testing/in-memory-stock-store.ts` (`published` pasa a `(StockApplied | ReservationEvent)[]`), `services/api/src/inventory/testing/in-memory-stock.spec.ts` (registra `reservationProcessingContract` y ajusta `eventsOf`, línea 45, al nuevo tipo de `published`) y `services/api/src/inventory/testing/stock-command-processing.contract.ts`.
  - Hace: `InMemoryStockProcessing(store, settings: ReservationSettings = { ttlSeconds: 1800, confirmHoldSeconds: 900 })`, con el mismo estado que el manejador, leído del almacén, y la misma decisión de `ReservationPolicy`. El fake cambia `on_hand` y `reserved` armando un nivel nuevo con `StockLevel.restore({ variantId, onHand, reserved, location: level.location, reorderLevel: level.reorderLevel })` (hoy `StockLevel` no tiene una operación para `reserved`, y `applyDelta` lanza si `on_hand` queda por debajo de `reserved`). Una función por paso, de 25 líneas como máximo.
  - Pruebas: contra el fake y contra Postgres (casos nuevos en funciones `laneCases(make)`):
    - SR «Last pair under contention» (50 `RESERVE` de 1 par, de 50 titulares distintos, procesados con 5 bucles concurrentes de `processNext`: 1 `ACTIVE`, 49 `REJECTED` con `INSUFFICIENT_STOCK`, `availableAfter` de cada evento 0 o más, y al final 1 física y 1 reservada);
    - SR «Reservation behind a pending withdraw»; SCQ «Mixed lane»;
    - WS «Count adjusted below the reserved units».
    - Los casos de la tarea 5.8 pasan también contra el fake.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts` (base levantada); 3) el cierre.
  - Depende de: 5.8.

- [x] 5.10 [infrastructure] `ReservationCommandHandler`: `RELEASE` y cierre previo.
  - Archivos: modifica `services/api/src/inventory/infrastructure/persistence/reservation-command.handler.ts`, `services/api/src/inventory/testing/in-memory-stock-processing.ts` y `services/api/src/inventory/testing/stock-command-processing.contract.ts`.
  - Hace (D2 «Cierre previo», «Una actualización de stock sin efecto es un error»):
    - `RELEASE` usa las unidades de la fila: `UPDATE stock_levels SET reserved = reserved - $2, updated_at = $3 WHERE variant_id = $1 AND reserved >= $2 RETURNING on_hand, reserved`; si no cambia ninguna fila, lanza (se reintenta y, agotado, queda `PROCESSING_FAILED`).
    - Cierre previo: `INSERT INTO stock_reservations (id, variant_id, holder_ref, line_no, units, status, created_at, updated_at, resolved_at) VALUES ($1, $2, NULL, NULL, 0, 'RELEASED', $3, $3, $3) ON CONFLICT (id) DO NOTHING`; decide por las filas afectadas (si es 0, vuelve a leer la fila `FOR UPDATE` y decide como un `RELEASE` sobre ella). Comando `APPLIED`, sin evento.
    - Fake igual.
  - Pruebas: en funciones `releaseCases(make)`: SR «RELEASE in every state»; SR «Units come from the reservation row» para `RELEASE` (un `RELEASE` de 2 unidades encolado con `enqueueAll` para una `ACTIVE` de 1 par, con 3 físicas y 1 reservada: las reservadas bajan en 1); SR «Release that arrives before its reservation»; SR «Cancelled order releases its pair»; WS «Reservation without a movement»; SR «Reserved units out of step» para `RELEASE` (`setLevel` con 0 reservadas; con el reloj avanzando entre intentos, el comando termina `REJECTED`/`PROCESSING_FAILED`, las reservadas siguen en 0, las físicas no cambian y la reserva sigue `ACTIVE`).
  - Verifica: 1) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts` (base levantada); 3) el cierre.
  - Depende de: 5.9.

- [x] 5.11 [infrastructure] `ReservationCommandHandler`: `EXPIRE` y el auxiliar que avanza la generación.
  - Archivos: crea `services/api/src/inventory/infrastructure/persistence/expiry-generation.ts`. Modifica `services/api/src/inventory/infrastructure/persistence/reservation-command.handler.ts`, `services/api/src/inventory/testing/in-memory-stock-processing.ts` y `services/api/src/inventory/testing/stock-command-processing.contract.ts`.
  - Hace (D2, filas `EXPIRE`; D4 «Avanzar la generación»):
    - `advanceExpiryGeneration(manager: EntityManager, key: string, resolvedAt: Date): Promise<boolean>` en `expiry-generation.ts`, el único auxiliar que avanza la generación, que usarán el manejador (`NOT_DUE`) y `failed()` (tarea 5.13): lee la clave con `parseExpireKey` y corre `UPDATE stock_reservations SET expire_attempts = expire_attempts + 1, expire_retry_at = $4, updated_at = $5 WHERE id = $1 AND expire_attempts = $2 AND status IN ('ACTIVE','FROZEN') AND floor(extract(epoch FROM CASE status WHEN 'ACTIVE' THEN expires_at ELSE frozen_until END) * 1000) = $3`, con `$4 = resolvedAt + EXPIRE_RETRY_SECONDS`. Escribe solo si el vencimiento de la clave es el vigente de la fila y su generación es `expire_attempts`; si no, no escribe nada. Devuelve si actualizó.
    - `EXPIRE` vencido: `UPDATE stock_levels SET reserved = reserved - $2, updated_at = $3 WHERE variant_id = $1 AND reserved >= $2 RETURNING on_hand, reserved` con las unidades de la fila (sin filas, lanza), reserva `EXPIRED`, `reservation.expired`.
    - `NOT_DUE`: la reserva no cambia de estado; en la misma transacción el manejador llama a `advanceExpiryGeneration(manager, command.idempotencyKey, now)`.
    - El fake: una función `advanceExpiryInStore(store, key, resolvedAt)` con la misma regla, sobre `StockReservation.advanceExpiry`.
  - Pruebas: en funciones `expireCases(make)`, con el `now` que recibe `processNext`:
    - SR «EXPIRE in every state» (también una `ACTIVE` y una `FROZEN` que no vencen, con `NOT_DUE`);
    - SR «Units come from the reservation row» para `EXPIRE`;
    - «un NOT_DUE con el vencimiento vigente y la generación de la fila deja expire_attempts en n + 1 y expire_retry_at en la hora de resolución más 60 s»;
    - «un NOT_DUE de un vencimiento que ya cambió no escribe nada» (la clave lleva el vencimiento original y la fila ya está `FROZEN` con otro);
    - SR «Reserved units out of step» para `EXPIRE`.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts` (base levantada); 3) el cierre.
  - Depende de: 5.10.

- [x] 5.12 [infrastructure] `ReservationCommandHandler`: `SELL`.
  - Archivos: modifica `services/api/src/inventory/infrastructure/persistence/reservation-command.handler.ts` (usa `writeMovement` y `recordStockApplied` de `services/api/src/inventory/infrastructure/persistence/stock-writes.ts`), `services/api/src/inventory/testing/in-memory-stock-processing.ts`, `services/api/src/inventory/testing/stock-command-processing.contract.ts`, `services/api/test/inventory/typeorm-inventory.e2e-spec.ts` y `services/api/test/inventory/inventory-api.e2e-spec.ts` (describe «Inventario: eventos y transacción»).
  - Hace (D2, filas `SELL`, «Vender contra vencer»):
    - `UPDATE stock_levels SET on_hand = on_hand - $2, reserved = reserved - $2, updated_at = $3 WHERE variant_id = $1 AND reserved >= $2 RETURNING on_hand, reserved` con las unidades de la fila (sin filas, lanza; no reutiliza `changeStock`).
    - Movimiento `StockMovement.restore({ id: MovementId.generate(), variantId, commandId: command.id, type: 'WITHDRAW', typeCode: TypeCode.of('SALE'), delta: -u, balanceAfter: <on_hand devuelto>, reason: command.reason, operator: command.operator, occurredAt: now })`, `stock.applied`, `reservation.sold` con titular y línea de la fila, y `movement_id` en el comando.
    - `SELL` sobre `RELEASED`, `EXPIRED` o `REJECTED`: `reservation.sale_rejected` con titular, línea y estado de la fila. `SELL` sin fila: `NOT_APPLICABLE` sin evento.
    - No valida que `SALE` esté activo. El fake igual, armando el nivel con `StockLevel.restore` como en la tarea 5.9.
    - El mundo del contrato suma `deactivateType(code)` (en Postgres, `UPDATE movement_types SET active = false WHERE code = $1`; en el fake no hace nada).
  - Pruebas: en funciones `sellCases(make)`: SR «SELL in every state»; SR «Units come from the reservation row» para `SELL` (las físicas quedan en 2 y el movimiento es de −1); SR «New reservation for a held line» con una `SOLD`; SR «Sale of a frozen reservation»; SR «Sale of the last reserved pair»; SR «Sale requested twice»; SR «Sale with the type deactivated»; SR «Sale of an overdue reservation not yet swept» en los dos órdenes, con una `ACTIVE` y con una `FROZEN` vencidas sin barrer; SR «Sale of a reservation without a row»; SE «Sale of a reserved pair»; SCQ «Only movements and sales write the history»; parte de contrato de WS «Attention confirms a payment» (el movimiento lleva como operador el `confirmedBy` del `SELL`); SR «Reserved units out of step» para `SELL`; en `inventory-api.e2e-spec.ts`, SE «Failure inside the transaction» para un `SELL` (con el disparador del caso de la línea 238).
  - Verifica: 1) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts` (base levantada); 3) `pnpm --dir services/api test:e2e test/inventory/inventory-api.e2e-spec.ts`; 4) `pnpm --dir services/api test:e2e test/inventory/movement-types-api.e2e-spec.ts` (vuelve a correr MT «Deactivating a system type» y «The sale type»); 5) el cierre.
  - Depende de: 5.11.

- [x] 5.13 [infrastructure] `failed()` en una transacción, con los efectos de los agotados.
  - Archivos: modifica `services/api/src/inventory/infrastructure/persistence/typeorm-stock-processing.adapter.ts` (`failed`), `services/api/src/inventory/testing/in-memory-stock-processing.ts` (`failed`), `services/api/src/inventory/testing/stock-command-processing.contract.ts` y `services/api/test/inventory/typeorm-inventory.e2e-spec.ts`.
  - Hace (D2 «Reintentos agotados»; D4 «Avanzar la generación»):
    - `failed(id, attempts, now)`: si quedan intentos, `scheduleRetry` (tarea 5.6), sin cambio. Agotado, `exhaust(id, now)` corre `this.dataSource.transaction(async (manager) => …)` con funciones nuevas de 25 líneas como máximo: `markExhausted` (ahora con `manager`), `recordExhausted(manager, row, now)` y una por tipo: `exhaustReserve`, `exhaustSell` y `exhaustExpire`.
    - Agotado: `UPDATE stock_commands SET status = 'REJECTED', reject_reason = 'PROCESSING_FAILED', resolved_at = $2 WHERE id = $1 AND status = 'PENDING' RETURNING *`. Conserva la guarda `status = 'PENDING'`. Si no devuelve fila (otro proceso ya resolvió el comando), relee la fila y la devuelve sin guardar ni publicar nada.
    - Solo si ese `UPDATE` tocó la fila de un comando de reserva:
      - `RESERVE`: `INSERT INTO stock_reservations (id, variant_id, holder_ref, line_no, units, status, reject_reason, created_at, updated_at, resolved_at) VALUES ($1, $2, $3, $4, $5, 'REJECTED', 'PROCESSING_FAILED', $6, $6, $6) ON CONFLICT (id) DO NOTHING` (una fila de cierre previo no se toca) y publica `reservation.rejected` con titular y línea del comando, estado `REJECTED` y motivo `PROCESSING_FAILED`.
      - `SELL`: `UPDATE stock_reservations SET sale_failed = true, updated_at = $2 WHERE id = $1 AND status IN ('ACTIVE','FROZEN') RETURNING holder_ref, line_no, status`; con fila, publica `reservation.sale_rejected` con su titular, línea y estado y motivo `PROCESSING_FAILED`; sin fila, no guarda ni publica nada.
      - `EXPIRE`: llama a `advanceExpiryGeneration(manager, row.idempotency_key, now)` (tarea 5.11) y escribe `this.logger.error` con la reserva y la generación de su clave (`parseExpireKey`; 0 sin sufijo). No publica.
      - `RELEASE`: no publica nada.
      - `availableAfter` sale de `SELECT on_hand - reserved FROM stock_levels WHERE variant_id = $1` (0 si no hay fila).
    - El fake hace lo mismo sobre el almacén, sin registrar.
    - El mundo del contrato suma `resolveCommand(commandId)`: un `UPDATE` directo a `APPLIED`.
  - Pruebas: casos nuevos del contrato, en funciones `exhaustedCases(make)`, con `alwaysThrows` o `throwsFor` (tarea 5.7) y el reloj avanzando entre intentos, como el caso existente de la línea 223:
    - SCQ «Reservation retries exhausted» (comando `REJECTED`/`PROCESSING_FAILED`, reserva `REJECTED` con `rejectReason` `PROCESSING_FAILED` y `reservation.rejected` con ese motivo);
    - SCQ «Sale retries exhausted» y SR «Exhausted sale marks the reservation» (una `FROZEN`: sigue `FROZEN`, `saleFailed: true`, stock sin cambio y un solo `reservation.sale_rejected` con `PROCESSING_FAILED`);
    - SR «Exhausted sale without a row» (comando `REJECTED`/`PROCESSING_FAILED`, ninguna fila y ningún evento);
    - SR «Exhausted command already resolved by another process»: para un `RESERVE` y para un `SELL`, el mundo llama a `resolveCommand` entre el último intento y `failed()`; los comandos siguen `APPLIED`, ninguna reserva cambia y no se publica nada;
    - «un RELEASE agotado no publica y la reserva sigue ACTIVE»;
    - SR «Exhausted expiry publishes nothing» en la parte de procesamiento: un `EXPIRE` de generación 2 agotado deja la reserva en su estado, `expire_attempts` en 3, `expire_retry_at` en la hora de resolución más 60 s y ningún evento; en Postgres, además, `vi.spyOn(Logger.prototype, 'error')` recibe un error con la reserva y la generación 2;
    - «un EXPIRE agotado de un vencimiento que ya cambió no escribe nada»;
    - SR «Exhausted reserve with a pre-closed row»: con la fila `RELEASED` de 0 unidades de un cierre previo, el `RESERVE` agotado queda `REJECTED`/`PROCESSING_FAILED`, la fila sigue `RELEASED` con 0 unidades y se publica un solo `reservation.rejected`.
    - Los casos existentes siguen pasando: SCQ «Retries exhausted», «Transient failure» y «Restart does not lose commands».
  - Verifica: 1) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts` (base levantada); 3) el cierre.
  - Depende de: 5.12.

- [x] 5.14 [infrastructure] Sentencia de respaldo de `failed()` cuando su transacción también falla.
  - Archivos: modifica `services/api/src/inventory/infrastructure/persistence/typeorm-stock-processing.adapter.ts` (`failed`), `services/api/src/inventory/testing/in-memory-stock-processing.ts`, `services/api/src/inventory/testing/in-memory-stock-store.ts`, `services/api/src/inventory/testing/stock-command-processing.contract.ts` y `services/api/test/inventory/typeorm-inventory.e2e-spec.ts`.
  - Hace (D2 «Si la transacción de `failed()` también falla»):
    - `exhaust` envuelve la transacción de la tarea 5.13 en `try/catch`. Si lanza, escribe `this.logger.error` con el comando y el error, y corre aparte, en autocommit, `UPDATE stock_commands SET status = 'REJECTED', reject_reason = 'PROCESSING_FAILED', resolved_at = $2 WHERE id = $1 AND status = 'PENDING'`, sin efectos sobre la reserva y sin publicar; después relee la fila y la devuelve. Así el comando sale de la cabeza de `CANDIDATES` y la cola sigue con las demás variantes.
    - El fake: el almacén suma `failExhaustionRecording = false`; si vale `true`, el registro de los efectos de un agotado lanza antes de cambiar nada, y `failed` hace lo mismo que el adaptador.
    - El mundo del contrato suma `breakExhaustionRecording(): Promise<() => Promise<void>>`. En Postgres crea, con el mismo patrón que el disparador del caso existente de `services/api/test/inventory/inventory-api.e2e-spec.ts:240-257`, una función y un disparador `BEFORE INSERT OR UPDATE ON stock_reservations` que lanzan siempre, y devuelve la función que los borra. En el fake pone `failExhaustionRecording = true` y devuelve la que lo vuelve a `false`. La prueba la deshace en `finally`.
  - Pruebas: SR «Recording the exhaustion fails», contra el fake y contra Postgres: un `RESERVE` de la variante A procesado con `throwsFor(A)` hasta agotarse, con `breakExhaustionRecording` activo, y un `RECEIVE` pendiente de la variante B. El `RESERVE` queda `REJECTED`/`PROCESSING_FAILED`, no existe su fila de reserva, no se publica ningún evento de reserva, y el `processNext` siguiente deja `APPLIED` el `RECEIVE` de B. En Postgres, además, `vi.spyOn(Logger.prototype, 'error')` recibe el error.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts` (base levantada); 3) el cierre.
  - Depende de: 5.13.

- [x] 5.15 [infrastructure] La prueba existente de tipos de movimiento no deja rechazos sin manejar.
  - Archivos: modifica `services/api/test/inventory/typeorm-inventory.e2e-spec.ts` (función `typesGuards`, caso «el código y la clase no cambian y un tipo no se borra»).
  - Hace: ese caso lanza tres consultas a la vez y espera sus rechazos de una en una, así que la segunda y la tercera pueden rechazar antes de tener quien las espere, y Vitest informa un error sin manejar aunque todas las pruebas pasen. Ocurría antes de este change, en unas 3 de cada 4 corridas, y puede hacer fallar `pnpm check:full`. Cada consulta se lanza y se espera en la misma sentencia, una detrás de otra: `await expect(ctx.db().query(…)).rejects.toThrow(…)`, con las mismas tres consultas y los mismos tres textos esperados (`'no cambian'`, `'no cambian'` y `'se desactiva'`). No cambia ninguna otra prueba.
  - Pruebas: el mismo caso, con las mismas tres afirmaciones.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts` cinco veces seguidas (base levantada): las cinco terminan con código 0 y ninguna salida contiene «Unhandled»; 2) el cierre.
  - Depende de: ninguna.

- [x] 5.16 [domain] Un `SELL` sobre la fila de un cierre previo no publica.
  - Archivos: modifica `services/api/src/inventory/domain/reservation-policy.ts` (la rama de `SELL`), `services/api/src/inventory/domain/reservation-policy.spec.ts` y `services/api/src/inventory/testing/stock-command-processing.contract.ts`.
  - Hace (D2, tabla de efectos, fila de `SELL` sobre `RELEASED`, `EXPIRED` o `REJECTED`): la fila de un cierre previo (`RELEASED` con 0 unidades) no tiene titular ni línea. Hasta esta tarea la política le pide `reservation.sale_rejected`, el manejador no puede armar el evento sin titular y lanza, y el comando gasta sus 5 intentos, con el carril de la variante esperando, hasta quedar `PROCESSING_FAILED`. En `ReservationPolicy.decide`, un `SELL` sobre una fila cerrada sin `holderRef` queda `REJECTED` con `NOT_APPLICABLE`, sin escritura y sin hecho, igual que la venta repetida y la venta sin fila. El manejador y el fake no cambian: los dos deciden con la política.
  - Pruebas:
    - `reservation-policy.spec.ts`, «un SELL sobre un cierre previo no publica»: con una fila `RELEASED` de 0 unidades y sin titular, la decisión es `REJECTED` con `NOT_APPLICABLE`, sin escritura y sin hecho.
    - Contrato, función nueva `sellPreClosedCases(make)`, llamada junto a `sellWithoutRowCases(make)`: SR «Sale of a pre-closed reservation». Se procesa el `RELEASE` de una reserva sin fila (deja el cierre previo) y después su `SELL`. El `SELL` queda `REJECTED` con `NOT_APPLICABLE` en un solo intento, la fila sigue `RELEASED` con 0 unidades, el stock no cambia y la reserva no tiene eventos.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/domain/reservation-policy.spec.ts`; 2) `pnpm --dir services/api test src/inventory/testing/in-memory-stock.spec.ts`; 3) `pnpm --dir services/api test:e2e test/inventory/typeorm-inventory.e2e-spec.ts` (base levantada); 4) el cierre.
  - Depende de: 5.12.

## 6. Aplicación, barrido y cableado de inventario

- [x] 6.1 [application] `EnqueueReservationCommandUseCase`.
  - Archivos: crea `services/api/src/inventory/application/use-cases/enqueue-reservation-command.use-case.ts` y `services/api/src/inventory/application/use-cases/enqueue-reservation-command.use-case.spec.ts`. Amplía `services/api/src/inventory/application/dtos/reservation.dtos.ts`. En `services/api/src/inventory/inventory.module.ts`, lo agrega a `providers` fuera de `USE_CASES`, así no entra en `exports` (D1: no se exporta).
  - Hace:
    - `ReservationCommandRequest` es una de tres formas: `{ type: 'RESERVE'; reservationId; holderRef; lineNo; variantId; units }`, `{ type: 'RELEASE'; reservationId; variantId; units }` o `{ type: 'SELL'; reservationId; variantId; units; orderNumber: number; confirmedBy: string }`. Va dentro de `EnqueueReservationCommands { commands: readonly ReservationCommandRequest[] }`.
    - `execute(input)` arma cada `ReservationCommand` con la fábrica de su tipo y `clock.now()` (`CLOCK` de `shared`), y llama una sola vez a `RESERVATION_COMMANDS_REPOSITORY.enqueueAll(commands)`, en el orden recibido; devuelve `{ created }` con lo que devolvió `enqueueAll`.
  - Pruebas: con `InMemoryReservationCommands` y `FakeClock`:
    - «conserva el orden RELEASE antes que RESERVE»;
    - «repetir la misma entrada no crea nada nuevo» (parte de aplicación de SCQ «Same reservation requested twice»);
    - «SELL lleva confirmedBy como operador y el motivo Venta pedido 12, sin titular ni línea».
  - Verifica: 1) `pnpm --dir services/api test src/inventory/application/use-cases/enqueue-reservation-command.use-case.spec.ts`; 2) el cierre.
  - Depende de: 5.7, 1.3.

- [x] 6.2 [application] `SweepDueReservationsUseCase`.
  - Archivos: crea `services/api/src/inventory/application/use-cases/sweep-due-reservations.use-case.ts`, `services/api/src/inventory/application/use-cases/sweep-due-reservations.use-case.spec.ts` y `services/api/src/inventory/testing/throwing-reservation-commands.ts`. Amplía `services/api/src/inventory/application/dtos/reservation.dtos.ts` con `SweepResult` y `services/api/src/inventory/testing/test-deciders.ts` con `decidesNotDue`. Registra el caso de uso en `services/api/src/inventory/inventory.module.ts`, fuera de `exports` (D1).
  - Hace (D4 «`SweepDueReservationsUseCase`», «Sin esperar cuando hay trabajo»):
    - `SWEEP_BATCH = 100`. `execute()` lee `findDue(now, 100)` y, por cada vencida, arma `ReservationCommand.expire({ reservationId, variantId, units, dueAt, generation }, now)` y llama a `enqueueAll([comando])` (una reserva por llamada).
    - Si una llamada lanza, llama a `deferExpiry(reservationId, now + EXPIRE_RETRY_SECONDS * 1000)` y anota el error.
    - Devuelve `{ created, failed: [{ reservationId, error }] }` (D4 paso 2), con `created` igual a la suma de lo que devolvió `enqueueAll`. La aplicación no registra.
    - `ThrowingReservationCommands(inner: ReservationCommandsRepository, reservationIds: Set<string>)` (design, Ubicación `inventory` *testing*: el repositorio de comandos de prueba) delega en `inner` y lanza para los comandos de esas reservas.
    - `decidesNotDue: ProcessingDeciders` (el decisor de prueba que decide `NOT_DUE`): para un `EXPIRE` sobre una reserva viva devuelve `{ outcome: 'REJECTED', rejectReason: 'NOT_DUE', write: 'NONE', … }`; para lo demás usa `ReservationPolicy.decide` y `StockPolicy.decide`.
  - Pruebas: con `InMemoryStockStore`, `InMemoryStockReservations`, `InMemoryReservationCommands`, `InMemoryStockProcessing` y `FakeClock`, en funciones `sweepCases()` y `generationCases()`:
    - SR «Sweep repeated» (la segunda pasada da `created: 0` y existe un solo `EXPIRE`);
    - parte de aplicación de SR «Many overdue reservations at once» (250 vencidas: tres pasadas dan 100, 100 y 50, sin repetir ninguna);
    - parte de aplicación de SR «Existing keys and failed enqueues do not fill the batch» (100 vencidas, 2 con su `EXPIRE` ya existente y 1 cuyo encolado lanza con `ThrowingReservationCommands`: `created` 97 y `failed` con 1);
    - SR «A failed enqueue waits a minute» (100 que fallan siempre y una nueva: la pasada siguiente encola solo la nueva; las 100 vuelven a intentarse en la primera pasada a los 60 s o más);
    - parte de aplicación de SR «Reservations waiting after a failure do not block the sweep» (`created` 1);
    - SR «Expiry not due is enqueued again at the same pace» (con `decidesNotDue`: la generación 1 se encola con la clave terminada en `:1` en la primera pasada a los 60 s o más de procesar la 0, y la 2 y la 3 igual, 60 s después de la anterior);
    - SR «The one-minute wait is exact» (con `alwaysThrows`, la generación 4 queda `REJECTED`/`PROCESSING_FAILED`; una pasada a los 59 s de ese resultado no encola la 5 y otra a los 60 s sí);
    - SR «Expiry that failed is retried until it applies» en la aplicación (con `alwaysThrows`: la generación 0 sin sufijo, cada siguiente 60 s después de la anterior, `overdueCount` cuenta la reserva mientras tanto, y con los decisores reales la siguiente generación la deja `EXPIRED`; el registro de cada generación fallida lo prueba la tarea 5.13);
    - parte de aplicación de SR «Exhausted expiry publishes nothing» (tras agotarse la generación 2, la 3 se encola en la primera pasada a los 60 s o más);
    - SR «Frozen reservation reaches the end of its hold» (con el reloj avanzando 15 minutos);
    - SCQ «Expiry after freezing», con dos `FakeClock`, el del barrido 1 s por delante del de la confirmación: el barrido encola el `EXPIRE` del vencimiento original justo al vencer según su reloj; antes de procesarlo, `InMemoryStockReservations.freezeAll` la congela con la hora del otro reloj; el procesamiento deja ese `EXPIRE` `REJECTED` con `NOT_DUE` sin escribir la generación; al pasar `frozen_until`, el barrido encola un segundo `EXPIRE`, de generación 0 y con otra clave, que la deja `EXPIRED`.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/application/use-cases/sweep-due-reservations.use-case.spec.ts`; 2) el cierre.
  - Depende de: 5.4, 5.5, 5.14, 6.1.

- [x] 6.3 [infrastructure] `ReservationSweeper` y cableado del módulo de inventario.
  - Archivos: crea `services/api/src/inventory/infrastructure/queue/reservation-sweeper.ts` y `services/api/src/inventory/infrastructure/queue/reservation-sweeper.spec.ts`. Modifica `services/api/src/inventory/inventory.module.ts` (provider `ReservationSweeper`) y amplía `services/api/test/inventory/inventory-wiring.e2e-spec.ts`.
  - Hace (D4 «Sin esperar cuando hay trabajo»; D7 «La ayuda de espera `SLEEP`»), con el patrón de `StockCommandProcessor` e inyectando `SLEEP`:
    - `onApplicationBootstrap()` es síncrono, crea un `AbortController` y arranca `run()` sin esperarlo, salvo con `RESERVATION_SWEEPER=off`. `onApplicationShutdown()` aborta la señal y espera a que `run()` termine.
    - `runPass(): Promise<void>`: llama a `SweepDueReservationsUseCase.execute()`, registra con `this.logger.error` cada elemento de `failed` (con la reserva) y, si `created < 100`, llama a `sleep(RESERVATION_SWEEP_MS, signal)`; si `created === 100`, no espera. Si `execute` lanza, registra el error y llama a `sleep(RESERVATION_SWEEP_MS, signal)`.
    - `run()` repite `runPass()` mientras la señal no esté abortada.
  - Pruebas:
    - `reservation-sweeper.spec.ts`, con el `SweepDueReservationsUseCase` real sobre los fakes de la tarea 6.2, `FakeClock` y `FakeSleep`, llamando a `runPass()`:
      - SR «Many overdue reservations at once»: con 250 vencidas, tras la primera y la segunda pasada `pauses` sigue vacío y tras la tercera es `[RESERVATION_SWEEP_MS]`;
      - SR «Reservations waiting after a failure do not block the sweep» y SR «Existing keys and failed enqueues do not fill the batch»: la pasada pide una pausa de `RESERVATION_SWEEP_MS`;
      - SR «An enqueue error does not stop the pass»: con 3 vencidas y `ThrowingReservationCommands` para la segunda, se encolan la primera y la tercera y `vi.spyOn(Logger.prototype, 'error')` recibe un error con la segunda;
      - con un caso de uso falso que lanza, la pasada registra y pide la pausa;
      - con `off`, `onApplicationBootstrap` no llama al caso de uso.
    - `inventory-wiring.e2e-spec.ts`:
      - `app.get` resuelve `RESERVATION_COMMANDS_REPOSITORY`, `STOCK_RESERVATIONS_REPOSITORY`, `ReservationCommandHandler`, `EnqueueReservationCommandUseCase`, `SweepDueReservationsUseCase`, `ReservationSweeper` y `SLEEP`.
      - `Reflect.getMetadata('exports', InventoryModule)` sigue conteniendo lo que exportaba antes de este change (los casos de uso de `USE_CASES` y los seis puertos) y `ClockModule`, y no contiene `RESERVATION_COMMANDS_REPOSITORY`, `STOCK_RESERVATIONS_REPOSITORY`, `EnqueueReservationCommandUseCase` ni `SweepDueReservationsUseCase` (D1).
      - Con `startApp({ env: { RESERVATION_SWEEPER: 'on', RESERVATION_SWEEP_MS: '100' } })` y una reserva `ACTIVE` vencida sembrada con `insertReservation`, en menos de 3 s aparece un `EXPIRE` `PENDING` (sondeo cada 100 ms; plazo del `it`, 10 000 ms).
      - «cerrar la app no espera la pausa»: con `startApp({ env: { RESERVATION_SWEEPER: 'on', RESERVATION_SWEEP_MS: '30000' } })` y sin vencidas, `await app.close()` termina en menos de 2000 ms.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/infrastructure/queue/reservation-sweeper.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/inventory-wiring.e2e-spec.ts` (base levantada); 3) el cierre.
  - Depende de: 6.2.

- [x] 6.4 [application] `overdueReservations` en el estado de la cola.
  - Archivos: modifica `services/api/src/inventory/application/dtos/stock.dtos.ts` (`QueueStatusResult`, líneas 143-147), `services/api/src/inventory/application/use-cases/get-queue-status.use-case.ts` (constructor, líneas 20-24, y `execute`), `services/api/src/inventory/application/use-cases/inventory.use-cases.spec.ts` (función `setup`, línea 61, y el caso de `GetQueueStatusUseCase`, líneas 200-204) y `services/api/test/inventory/inventory-api.e2e-spec.ts`.
  - Hace (D4 «Vigilancia»):
    - `QueueStatusResult` suma `readonly overdueReservations: number`.
    - El constructor pasa a `(commands, @Inject(STOCK_RESERVATIONS_REPOSITORY) reservations, deliveries, clock)`, y `execute` agrega `overdueReservations: await this.reservations.overdueCount(now)`.
    - `toQueueResponse` (`services/api/src/inventory/infrastructure/http/inventory.dto.ts:73`) copia el objeto, así que el campo sale por `GET /inventory/queue` sin otro cambio.
  - Pruebas:
    - En `inventory.use-cases.spec.ts`, `setup` construye `new GetQueueStatusUseCase(commands, new InMemoryStockReservations(store), new InMemoryEventDeliveries(), clock)`. El `toEqual` de las líneas 200-204 suma `overdueReservations: 0`: es la prueba que compara el objeto entero y falla sin este cambio.
    - Caso nuevo, SR «Release that exhausted its retries»: una reserva `ACTIVE` y su `RELEASE` procesado con `alwaysThrows` hasta agotarse dan `overdueReservations` igual a 1 y ningún evento publicado.
    - En `inventory-api.e2e-spec.ts`: `GET /inventory/queue` incluye `overdueReservations: 0`. SCQ «Overdue reservation in the status», en un `describe` con `startApp({ overrides: [{ token: CLOCK, useValue: fakeClock }] })` (el barrido está apagado): una reserva `ACTIVE` sembrada con `insertReservation` y `expires_at` 60 s antes de `fakeClock.now()`; Gerente, Despacho y Atención consultan `GET /inventory/queue` y las tres respuestas traen `overdueReservations: 1`.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/application/use-cases/inventory.use-cases.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/inventory-api.e2e-spec.ts` (base levantada); 3) el cierre.
  - Depende de: 5.5, 5.14.

- [x] 6.5 [infrastructure] Ayuda de prueba `expireNow` para llevar reservas y pedidos a vencidos.
  - Archivos: amplía `services/api/test/support/work.ts`. Crea `services/api/test/inventory/reservation-expiry.e2e-spec.ts`.
  - Hace: `expireNow(app: INestApplication, reservationIds?: string[]): Promise<void>`:
    - Toma `now = app.get<ClockPort>(CLOCK).now()` (funciona con un `FakeClock` inyectado) y corre `UPDATE stock_reservations SET expires_at = CASE WHEN status = 'ACTIVE' THEN $1::timestamptz - interval '1 second' ELSE expires_at END, frozen_until = CASE WHEN status = 'FROZEN' THEN $1::timestamptz - interval '1 second' ELSE frozen_until END WHERE status IN ('ACTIVE','FROZEN')`, más `AND id = ANY($2::uuid[])` si llegan ids.
    - Después corre `await app.get(SweepDueReservationsUseCase).execute()` y `await drainAll(app)`.
    - Es el camino de las e2e con los trabajadores apagados. La puerta del vencimiento real (tarea 14.2) usa el barrido encendido.
  - Pruebas: `reservation-expiry.e2e-spec.ts`: `startApp()`, `resetCatalog`, `stockedVariant(app, 1)`, un `RESERVE` con `app.get(EnqueueReservationCommandUseCase)` y `drainAll`. La reserva queda `ACTIVE` y `reserved = 1`. Después `expireNow(app)` y queda `EXPIRED`, con `reserved = 0` y un `reservation.expired` en `domain_events` (e2e de la fila de `EXPIRE` vencido de SR «EXPIRE in every state»).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/inventory/reservation-expiry.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 6.3, 0.3.

- [x] 6.6 [infrastructure] e2e: 100 reservas vencidas vuelven en un minuto.
  - Archivos: crea `services/api/test/inventory/many-overdue.e2e-spec.ts`.
  - Hace (D4 «Peor caso y pruebas de la puerta»): arranca con `startApp({ env: { STOCK_QUEUE_WORKER: 'on', RESERVATION_SWEEPER: 'on', RESERVATION_SWEEP_MS: '30000' } })`, con `beforeAll` de 60 000 ms; corre `resetCatalog(app)` antes de sembrar. No cambia el TTL: las reservas se siembran.
  - Pruebas: SR «Many overdue reservations return within a minute», con un plazo de 90 000 ms en el `it`:
    - siembra `stockedVariant(app, 100)` y sube `stock_levels.reserved` a 100 en esa variante (si no, los `EXPIRE` caerían en la actualización sin efecto de D2 y terminarían `PROCESSING_FAILED`);
    - siembra 100 reservas `ACTIVE` de 1 par con `insertReservation`, titulares distintos y el mismo `expires_at`, 5 s después de la hora de la base (`SELECT now()`);
    - sondea cada 500 ms hasta que `on_hand - reserved` de la variante valga 100;
    - afirma que ese momento menos `expires_at` es de 60 000 ms o menos, que `SELECT count(*), count(DISTINCT reservation_id) FROM stock_commands WHERE type = 'EXPIRE'` da 100 y 100, y que las 100 reservas están `EXPIRED`.
    - Es una prueba de tiempo real. El `afterAll` cierra la app sin esperar la pausa del barrido (tarea 6.3).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/inventory/many-overdue.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 6.3, 0.3.

- [x] 6.7 [application] Casos de uso que `inventory` exporta para `orders`.
  - Archivos: crea `services/api/src/inventory/application/use-cases/freeze-holder-reservations.use-case.ts`, `services/api/src/inventory/application/use-cases/list-holder-reservations.use-case.ts` y `services/api/src/inventory/application/use-cases/holder-reservations.use-cases.spec.ts`. Amplía `services/api/src/inventory/application/dtos/reservation.dtos.ts` con `HolderReservationView`. Modifica `services/api/src/inventory/inventory.module.ts` (los dos en `USE_CASES`, que también es la lista de `exports`) y amplía `services/api/test/inventory/inventory-wiring.e2e-spec.ts`.
  - Hace (D3 «Puerto en `orders`»; «Puertos nuevos y firmas», servicios; D1):
    - `FreezeHolderReservationsUseCase.execute({ holderRef, reservationIds, now }): Promise<boolean>` llama a `STOCK_RESERVATIONS_REPOSITORY.freezeAll(holderRef, reservationIds, now, settings.confirmHoldSeconds)`, con `RESERVATION_SETTINGS` inyectado: el plazo solo lo conoce inventario.
    - `ListHolderReservationsUseCase.execute(holderRef): Promise<HolderReservationView[]>` llama a `findByHolder` y convierte cada fila a `HolderReservationView = { reservationId, lineNo, status, rejectReason, expiresAt, frozenUntil, saleFailed }`.
  - Pruebas:
    - `holder-reservations.use-cases.spec.ts`, con `InMemoryStockReservations` y `FakeClock`: «congela con el plazo de RESERVATION_SETTINGS» (`confirmHoldSeconds: 900` da `frozenUntil` 15 min después); «devuelve false si una ya venció»; «la lectura por titular trae línea, estado, motivo de rechazo, vencimientos y venta fallida».
    - `inventory-wiring.e2e-spec.ts`: `Reflect.getMetadata('exports', InventoryModule)` contiene `FreezeHolderReservationsUseCase` y `ListHolderReservationsUseCase`, además de lo que comprobó la tarea 6.3.
  - Verifica: 1) `pnpm --dir services/api test src/inventory/application/use-cases/holder-reservations.use-cases.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/inventory-wiring.e2e-spec.ts` (base levantada); 3) el cierre.
  - Depende de: 6.3.

- [x] 6.8 [testing] Las ayudas que vacían la base reintentan ante un interbloqueo.
  - Archivos: modifica `services/api/test/support/db.ts` (`truncateAll` y una función nueva `retryOnDeadlock`), `services/api/test/support/http.ts` (`resetCatalog`), `services/api/test/support/db.e2e-spec.ts` y `services/api/test/inventory/many-overdue.e2e-spec.ts`.
  - Hace: una e2e que arranca con algún trabajador encendido (la cola, el despachador, el barrido o la conciliación) vacía la base con ellos ya corriendo, y un `TRUNCATE` puede perder un interbloqueo contra la transacción de un trabajador; pasó en la tarea 6.6, que lo resolvió con un reintento local. `db.ts` exporta `retryOnDeadlock<T>(run: () => Promise<T>, attempts = 5): Promise<T>`: ejecuta `run` y, si lanza un interbloqueo de Postgres (un error con `code` `40P01` o cuyo mensaje contiene `deadlock detected`), lo repite, hasta `attempts` ejecuciones en total. Cualquier otro error, y el interbloqueo de la última ejecución, se relanzan tal cual. `truncateAll` envuelve con ella su sentencia `TRUNCATE`, y `resetCatalog` envuelve cada una de sus dos sentencias `TRUNCATE`. `many-overdue.e2e-spec.ts` borra `resetCatalogRetrying` y llama a `resetCatalog(app)`. El trabajador que pierde el interbloqueo no necesita nada: su bucle sigue en la vuelta siguiente.
  - Pruebas: en `db.e2e-spec.ts`, un `describe('retryOnDeadlock')` que no usa la base: «repite tras dos interbloqueos y devuelve el resultado» (una función que lanza dos veces un error con `code: '40P01'` y después devuelve 7: el resultado es 7 y se llamó 3 veces); «reconoce el interbloqueo por su mensaje» (lanza una vez `new Error('deadlock detected')` y después devuelve un valor); «otro error no se repite» (un error con `code: '23505'` se relanza y la función se llamó 1 vez); «el quinto interbloqueo se relanza» (siempre lanza `40P01`: rechaza con ese error y se llamó 5 veces).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/support/db.e2e-spec.ts` (base levantada); 2) `pnpm --dir services/api test:e2e test/support/harness.e2e-spec.ts`; 3) `pnpm --dir services/api test:e2e test/inventory/many-overdue.e2e-spec.ts`; 4) el cierre.
  - Depende de: 6.6.

## 7. Clientas

- [x] 7.1 [domain] Clienta, teléfono y nombre.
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
  - Verifica: 1) `pnpm --dir services/api test src/customers/domain/value-objects/value-objects.spec.ts`; 2) el cierre.
  - Depende de: ninguna.

- [x] 7.2 [application] `RegisterCustomerUseCase`, `FindCustomerUseCase`, su fake y su contrato.
  - Archivos: crea `services/api/src/customers/application/dtos/customer.dtos.ts`, `services/api/src/customers/application/use-cases/register-customer.use-case.ts`, `services/api/src/customers/application/use-cases/find-customer.use-case.ts`, `services/api/src/customers/application/use-cases/register-customer.use-case.spec.ts`, `services/api/src/customers/testing/in-memory-customers.repository.ts`, `services/api/src/customers/testing/customers-repository.contract.ts` (`customersRepositoryContract`) y `services/api/src/customers/testing/in-memory-customers.repository.spec.ts`.
  - Hace (D10):
    - `RegisterCustomerCommand { phone: string; name: string | null }` y `RegisterCustomerResult { customerId: string; phone: string; name: string | null }`.
    - `execute` arma `PhoneNumber` y, si llega nombre, `CustomerName`, antes de tocar el repositorio, y llama a `register`.
    - `FindCustomerUseCase.execute(id): Promise<{ id: string; phone: string; name: string | null } | null>` lee con `findById` («Puertos nuevos y firmas», `CustomerDirectoryPort`).
    - El fake: si el teléfono no existe, crea la clienta; si existe, la devuelve, conserva el nombre que tenía y completa el nombre solo si faltaba.
  - Pruebas:
    - Contrato (corre contra el fake en `in-memory-customers.repository.spec.ts`): «el mismo teléfono devuelve la misma clienta»; «dos registros a la vez devuelven el mismo id y dejan una sola» (`Promise.all`); «conserva el nombre»; «completa el nombre que faltaba»; «findById de un id desconocido da null».
    - `register-customer.use-case.spec.ts`: CR «New customer»; CR «Name kept»; CR «Missing name completed»; CR «Name too long» (rechaza y el repositorio queda vacío); CR «Local format» (rechaza y no crea); «FindCustomer devuelve teléfono y nombre, y null para un id desconocido».
  - Verifica: 1) `pnpm --dir services/api test src/customers`; 2) el cierre.
  - Depende de: 7.1.

- [x] 7.3 [infrastructure] `TypeOrmCustomersRepository` y `CustomersModule`.
  - Archivos: crea `services/api/src/customers/infrastructure/persistence/typeorm-customers.repository.ts`, `services/api/src/customers/customers.module.ts` y `services/api/test/customers/typeorm-customers.e2e-spec.ts`. Modifica `services/api/src/app.module.ts` (agrega `CustomersModule` a `imports`).
  - Hace (D10; D1 «Dependencias entre módulos»):
    - `register` en una sola escritura: `INSERT INTO customers (id, phone, name, created_at, updated_at) VALUES ($1, $2, $3, $4, $4) ON CONFLICT (phone) DO UPDATE SET name = COALESCE(customers.name, EXCLUDED.name) RETURNING id, phone, name, created_at, updated_at`.
    - `findById`: `SELECT id, phone, name, created_at, updated_at FROM customers WHERE id = $1`.
    - `CustomersModule`: `providers: [{ provide: CUSTOMERS_REPOSITORY, useClass: TypeOrmCustomersRepository }, RegisterCustomerUseCase, FindCustomerUseCase]` y `exports: [RegisterCustomerUseCase, FindCustomerUseCase]`. No tiene ruta HTTP.
  - Pruebas: `typeorm-customers.e2e-spec.ts` corre `customersRepositoryContract('TypeORM + Postgres', …)` con `truncateAll` en la fábrica, incluido CR «Same phone twice at the same time» en Postgres, y comprueba con `app.get` que `RegisterCustomerUseCase` y `FindCustomerUseCase` arrancan cableados.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/customers/typeorm-customers.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 7.2, 2.2.

- [x] 7.4 [infrastructure] Completar el nombre de una clienta actualiza `updated_at`.
  - Archivos: modifica `services/api/src/customers/infrastructure/persistence/typeorm-customers.repository.ts` (la sentencia `REGISTER`), `services/api/src/customers/testing/in-memory-customers.repository.ts` y `services/api/src/customers/testing/customers-repository.contract.ts`.
  - Hace (D10): la sentencia de registro completa el nombre de una clienta que no lo tenía, pero deja `updated_at` como estaba. El `DO UPDATE` suma `updated_at = CASE WHEN customers.name IS NULL AND EXCLUDED.name IS NOT NULL THEN EXCLUDED.updated_at ELSE customers.updated_at END`. El fake hace lo mismo. Un registro repetido que no cambia nada deja `updated_at` igual.
  - Pruebas: casos nuevos del contrato de clientas, que corren en los dos lados: «completar el nombre actualiza updatedAt» (un registro sin nombre a una hora y otro con nombre una hora después: `updatedAt` es la segunda hora y `createdAt` sigue en la primera); «un registro repetido no cambia updatedAt» (con el nombre ya puesto, otro registro una hora después, con otro nombre y sin nombre: el nombre y `updatedAt` quedan igual).
  - Verifica: 1) `pnpm --dir services/api test src/customers`; 2) `pnpm --dir services/api test:e2e test/customers/typeorm-customers.e2e-spec.ts` (base levantada); 3) el cierre.
  - Depende de: 7.3.

## 8. Dominio del pedido

En este grupo, las pruebas de conciliación usan una ayuda de prueba `orderIn(status, lines, opciones)` y `snap(reservationId, lineNo, status, extra)` que arman el estado; la crea la tarea 8.5 en `services/api/src/orders/testing/order-builders.ts` (fuera de las capas, como los fakes; lo importan solo las pruebas). Cada regla tiene su `it` y los `it` se agrupan en funciones `xxxCases()` por regla, de 25 líneas como máximo.

- [x] 8.1 [domain] Valores, errores del pedido y código fijo por clase.
  - Archivos:
    - Crea `services/api/src/orders/domain/value-objects/order-values.ts`, `services/api/src/orders/domain/value-objects/ref.vo.ts`, `services/api/src/orders/domain/value-objects/units.vo.ts`, `services/api/src/orders/domain/errors/order.errors.ts` y `services/api/src/orders/domain/value-objects/value-objects.spec.ts`.
    - Modifica `services/api/src/shared/domain/errors/domain.error.ts`: en `ValidationError`, `NotFoundError`, `ConflictError`, `ForbiddenError`, `UnauthenticatedError` y `FieldValidationError`, `readonly code = '…'` pasa a `readonly code: string = '…'`, con el mismo valor (D11, «Cambio en `shared`»). Las subclases existentes no cambian.
    - Amplía `services/api/src/shared/infrastructure/http/domain-error.filter.spec.ts`.
  - Hace (D6, D8, D9, D11):
    - Uniones `as const` en `order-values.ts`: `ORDER_STATUSES` (los siete de D6) y `OPEN_STATUSES = ['RESERVING', 'RESERVED', 'CONFIRMING']`; `ORDER_SOURCES` (`AGENT`, `STAFF`); `DELIVERY_MODES` (`DELIVERY`, `PICKUP`); `LINE_STATUSES` (`REQUESTED`, `ACTIVE`, `SOLD`, `RELEASED`, `EXPIRED`, `REJECTED`) con el tipo `LineStatus`; `ATTENTION_REASONS` (los nueve de D6 «Caso abierto», con `PAYMENT_ON_CLOSED_ORDER`); `EXPIRE_REASONS` (`TTL`, `SALE_NOT_APPLIED`, `LATE_PAYMENT_NO_STOCK`, `STOCK_PROCESSING_FAILED`, `RESERVING_TIMEOUT`) con el tipo `ExpireReason`; `ORDER_REJECT_REASONS` (`INSUFFICIENT_STOCK`, `PROCESSING_FAILED`, `LINE_ALREADY_HELD`, D6 «Motivo de rechazo») con el tipo `OrderRejectReason`.
    - `Ref.of(raw)` exige `^[a-z0-9_-]{1,32}$` (`InvalidRefError`); `Units.of(n)`, un entero de 1 o más (`InvalidUnitsError`). Los dos son `ValidationError`.
    - Errores de D11: `PairLimitExceededError` (`PAIR_LIMIT_EXCEEDED`), `CartCodeConsumedError`, `CartCodeExpiredError`, `CartCodeNotFoundError` (`CART_CODE_CONSUMED`, `CART_CODE_EXPIRED`, `CART_CODE_NOT_FOUND`), `OrderTransitionConflictError` (`ORDER_TRANSITION_CONFLICT`) y `OrderIdempotencyConflictError` (`ORDER_IDEMPOTENCY_CONFLICT`) extienden `ConflictError`; `OrderNotFoundError` (`ORDER_NOT_FOUND`) extiende `NotFoundError`; `CartCodeUnavailableError` (`CART_CODE_UNAVAILABLE`) extiende `DomainError` sin clase base de estado (D9).
  - Pruebas: `value-objects.spec.ts`: `Ref.of('Live Nov!')` lanza y `'live-nov'` se acepta; `Units.of(0)` lanza. `domain-error.filter.spec.ts`: cada error sale con su estado (409, 404) y su código en `error`, y `CartCodeUnavailableError` sale con 500 y `{ statusCode: 500, error: 'CART_CODE_UNAVAILABLE', message: 'Error interno' }`.
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/value-objects/value-objects.spec.ts src/shared/infrastructure/http/domain-error.filter.spec.ts`; 2) `pnpm --dir services/api test` (ningún error existente cambia de código); 3) el cierre.
  - Depende de: ninguna.

- [x] 8.2 [domain] Eventos del pedido.
  - Archivos: crea `services/api/src/orders/domain/events/order-events.ts` y `services/api/src/orders/domain/events/order-events.spec.ts`.
  - Hace (D6 «Eventos del pedido»): payload base `{ orderId, number, customerId, attempt, status }`; `ReservationRef { reservationId, variantId, units }` y `LineRef { reservationId, lineNo, variantId, units }`. Clases con `type`, `aggregateId` (el id del pedido), `occurredAt` y `toPayload()`: `OrderPlaced` (`lines: LineRef[]`, `release: ReservationRef[]`), `OrderReserved`, `OrderPaymentConfirmed` (`lines: LineRef[]`, `confirmedBy`), `OrderPaid` (sin `release`), `OrderCancelled` y `OrderRejected` (`release`), `OrderExpired` (`release`, `reason: ExpireReason`) y `OrderAttentionRequired` (`reason: AttentionReason`). Unión `OrderEvent`. Nunca llevan teléfono ni nombre.
  - Pruebas: las claves de cada payload son exactamente las de su lista blanca y ninguna es `phone` ni `name` (parte de dominio de CR «Order event», OL «Common fields of every order event» y OL «Paid carries nothing to release»).
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/events/order-events.spec.ts`; 2) el cierre.
  - Depende de: 8.1.

- [x] 8.3 [domain] `CartCode`, `Cart` y el puerto `CartsRepository`.
  - Archivos: crea `services/api/src/orders/domain/value-objects/cart-code.vo.ts`, `services/api/src/orders/domain/entities/cart.entity.ts`, `services/api/src/orders/domain/carts.repository.port.ts`, `services/api/src/orders/domain/value-objects/cart-code.vo.spec.ts` y `services/api/src/orders/domain/entities/cart.entity.spec.ts`. Suma `InvalidCartCodeError` (`ValidationError`) a `services/api/src/orders/domain/errors/order.errors.ts`.
  - Hace (D9 «Código» y «Consumo»):
    - `CartCode`: alfabeto de Crockford `0123456789ABCDEFGHJKMNPQRSTVWXYZ`; `CartCode.generate(random: (size: number) => Uint8Array = randomBytes)` toma 5 bytes (40 bits) y los parte en 8 grupos de 5 bits. `randomBytes` se importa de `node:crypto`, como `createHash` en `services/api/src/inventory/domain/entities/stock-command.entity.ts:1` (el lint del dominio permite `node:crypto`). `CartCode.parse(raw)` recorta, pasa a mayúsculas y cambia `O` por `0` e `I` y `L` por `1`; si no quedan 8 caracteres del alfabeto, `InvalidCartCodeError`.
    - `Cart`: `{ code; lines: { variantId; units }[]; ref: Ref | null; expiresAt; consumedAt; orderId; createdAt }`. `Cart.issue({ code, lines, ref }, now, limits: { maxLines; maxUnits; ttlSeconds })` lanza `FieldValidationError([{ field: 'lines', message }])` si no hay líneas o se pasa de `maxLines` líneas o de `maxUnits` unidades en total (D11 «400 o 422»), y fija `expiresAt = now + ttlSeconds`. `statusAt(now)` da `CONSUMED`, `EXPIRED` (si `expiresAt <= now`, D9) o `ACTIVE`.
    - Puerto `CartsRepository` de «Puertos nuevos y firmas» y `CARTS_REPOSITORY`.
  - Pruebas: CC «Ambiguous letters» en el dominio (`parse('abcdoefi')` y `parse('ABCD0EF1')` son iguales); un código generado tiene 8 caracteres del alfabeto y con bytes fijos da un valor fijo; CC «Empty cart» y CC «Cart too large» en el dominio; parte de dominio de CC «Cart issued» (vence 24 h después); `statusAt` en el límite exacto de `expiresAt` da `EXPIRED`.
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain`; 2) el cierre.
  - Depende de: 8.1.

- [x] 8.4 [domain] `Order` al crearse, `OrderLine`, `ReservationSnapshot` y el puerto `OrdersRepository`.
  - Archivos: crea `services/api/src/orders/domain/entities/order-line.ts`, `services/api/src/orders/domain/entities/order.entity.ts`, `services/api/src/orders/domain/reservation-snapshot.ts`, `services/api/src/orders/domain/orders.repository.port.ts` y `services/api/src/orders/domain/entities/order.entity.spec.ts`.
  - Hace (D6 «Líneas», «Métodos de `Order`», tabla de acciones, fila «Crear»; «Puertos nuevos y firmas»):
    - `OrderLine`: `{ lineNo; variantId; sku; units; priceCents; reservationId; status: LineStatus; rejectReason: OrderRejectReason | null }`. `advanceTo(status, reservationId?, rejectReason?)` solo avanza (D6 «Líneas»): `REQUESTED`, después `ACTIVE`, después `RELEASED`, `EXPIRED` o `REJECTED`; desde `REQUESTED` puede saltar a cualquiera; a `SOLD` se llega desde cualquiera (con el `reservationId` vendido); `SOLD` nunca retrocede. Devuelve `false` si no avanza. `restartWith(reservationId)` deja la línea `REQUESTED` con una reserva nueva; es la única excepción y solo la usa el intento nuevo.
    - `ReservationSnapshot = { reservationId; lineNo; status; rejectReason; expiresAt; frozenUntil; saleFailed }` (D3).
    - `Order` guarda su estado en `private props: OrderProps`, con `OrderProps = { id; number: number | null; customerId; source; status; statusSince; deliveryMode; ref; recipientName; attempt; paymentClaimedAt; paymentClaimedBy; paidAt; rejectReason; expireReason; attentionReason; cartCode; createdBy: string | null; lines: OrderLine[]; createdAt; updatedAt }`, y una lista privada de eventos pendientes. Los métodos de las tareas 8.5 a 8.10 llaman a funciones puras de otros archivos que reciben una copia de `OrderProps` y devuelven `{ props, events }` (y lo que el método devuelva); el método asigna `props` y agrega los eventos. Así esos archivos no tocan campos privados.
    - `Order.place({ id, customerId, source, deliveryMode, ref, recipientName, cartCode, createdBy, lines: [{ lineNo, variantId, sku, units, priceCents, reservationId }] }, now)`: los ids los genera quien llama (`randomUUID()` en el caso de uso); todas las líneas `REQUESTED`, `RESERVING`, `statusSince = now`, `attempt = 1`; `ref`, `recipientName`, `cartCode` y `createdBy` pueden ser nulos (el agente crea con `createdBy` nulo, D11); acumula `order.placed` con `lines` y `release = []`. `assignNumber(n)` (lo llama el repositorio). `pullEvents()` arma los payloads con el `number` actual (lanza si es `null`) y vacía la lista. `restore` y `snapshot`.
    - Puerto `OrdersRepository` con las seis firmas de «Puertos nuevos y firmas»: `create(order, guard: { idempotency: { key; requestHash }; pairLimit: number | null; cartCode: CartCode | null }, now): Promise<{ order: Order; replayed: boolean }>`, `findByIdempotencyKey(key)`, `modify<T>(id, fn: (order: Order) => T, now): Promise<{ order: Order; result: T }>`, `findById(id)`, `findIdByReservationId(reservationId)` y `findForReconciliation(afterId: string | null, limit: number): Promise<string[]>`; y `ORDERS_REPOSITORY`.
  - Pruebas: parte de dominio de OL «Order from lines» (intento 1, líneas numeradas, `reservationId` distintos, total) y de OL «Agent order has no creator»; `pullEvents()` da `order.placed` con las líneas y `release` vacío, y otra llamada da `[]`; reglas de `advanceTo` (parte de dominio de OL «A sold line never goes back»).
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/entities`; 2) el cierre.
  - Depende de: 8.2, 8.3.

- [x] 8.5 [domain] `Order.reconcile`: reglas de líneas y reglas 1 a 3 de `RESERVING`.
  - Archivos: crea `services/api/src/orders/domain/entities/order-reconcile.ts` (funciones puras de 25 líneas como máximo), `services/api/src/orders/testing/order-builders.ts` y `services/api/src/orders/domain/entities/order-reconcile-reserving.spec.ts`. Modifica `services/api/src/orders/domain/entities/order.entity.ts` (método `reconcile` y tipo `ReconcileReport`).
  - Hace (D6 «Las reservas avisan; el pedido lee», «Métodos de `Order`», «Reglas de líneas», «Tabla de conciliación»):
    - `reconcile(snapshots, readAt, now, reservingTimeoutSeconds): ReconcileReport`, con `ReconcileReport = { ignored: ReservationSnapshot[] }` (las filas de una línea que el pedido no tiene). Primero las reglas (a) y (b) por número de línea (`applyLineRules`); después la primera regla de la tabla del estado (`applyStateRules`, que despacha a una función por estado).
    - En esta tarea, `RESERVING` aplica sus reglas 1 a 3: todas `SOLD` a `PAID` (fija `paidAt`, limpia `attentionReason` y `expireReason`, `order.paid`); alguna no vendida `REJECTED` sin pago a `REJECTED` con el motivo de la primera línea rechazada (menor `lineNo`) y `order.rejected` con `release`; con pago a `EXPIRED` con `LATE_PAYMENT_NO_STOCK` (motivo `INSUFFICIENT_STOCK`) o `STOCK_PROCESSING_FAILED` (otro motivo), `order.expired` con `release` y `order.attention_required`. Los demás estados y las reglas 4 a 6 solo aplican las reglas de líneas hasta las tareas 8.6 a 8.8.
    - `release` (D6 «`release`»): toda reserva leída `ACTIVE` o `FROZEN` que el pedido deja, más las vigentes sin fila; `variantId` y `units` salen de la línea con ese `lineNo`. Cada cambio de estado fija `statusSince = now`; sin cambio de estado, `statusSince` no cambia y no se publica ningún evento de estado.
    - `updatedAt` (D6 «Métodos de `Order`»): `order.entity.ts` suma un ayudante privado `touching<T>(now: Date, run: () => T): T` que compara `JSON.stringify(this.snapshot())` antes y después de `run` y, si cambió, deja `updatedAt = now`. `reconcile` corre dentro de él, y lo mismo harán los métodos de las tareas 8.6, 8.9 y 8.10.
  - Pruebas: una por regla con el estado construido: OL «Line without a row does not change»; OL «Reserving, all lines sold»; OL «Reserving, a line rejected without payment»; OL «Reserving, two lines rejected for different reasons»; OL «Reserving, a rejection wins over an expiry»; OL «Reserving, a line rejected for stock with payment»; OL «Reserving, a line rejected for another reason with payment»; OL «Reserving, line held by a live reservation of a previous attempt»; parte de dominio de OL «Reserving, line held by a sold reservation of a previous attempt» (la línea 1 queda `SOLD` con la reserva del intento 1 y el pedido no pasa a `EXPIRED`; que quede `RESERVED` con `PAYMENT_TO_CONFIRM` es de la regla 5, tarea 8.6); parte de dominio de OL «Row of an unknown line» (la fila de la línea 7 va en `ignored`) y de OL «Multi-variant cart with one sold out»; «updatedAt cambia solo cuando algo cambia» (una conciliación que cambia una línea deja `updatedAt = now`, y otra igual después, sin novedades, no lo mueve). Las pruebas pasan un `readAt` y un `reservingTimeoutSeconds` realistas (por ejemplo, 30 s en el estado con un plazo de 120 s) y no afirman que el pedido sigue `RESERVING` donde las reglas 5 o 6 lo cambiarán en la tarea 8.6: comprueban las líneas, `ignored` y que el estado no es uno de los que dan las reglas 1 a 3.
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/entities`; 2) el cierre.
  - Depende de: 8.4.

- [x] 8.6 [domain] `Order.reconcile`: reglas 4 a 6 de `RESERVING` y `reconcileWithoutRead`.
  - Archivos: modifica `services/api/src/orders/domain/entities/order-reconcile.ts` y `services/api/src/orders/domain/entities/order.entity.ts` (método `reconcileWithoutRead`), y amplía `services/api/src/orders/domain/entities/order-reconcile-reserving.spec.ts`.
  - Hace (D6, tabla de `RESERVING`, reglas 4 a 6; «Métodos de `Order`»):
    - Regla 4: alguna no vendida `EXPIRED` o `RELEASED` a `EXPIRED` con `TTL` y `order.expired`; con pago, además `EXPIRED_WITH_PAYMENT` y `order.attention_required`.
    - Regla 5: todas las no vendidas `ACTIVE` a `RESERVED` y `order.reserved`; con pago, además `PAYMENT_TO_CONFIRM` y `order.attention_required`.
    - Regla 6: `statusSince <= readAt - reservingTimeoutSeconds` (la hora de la lectura) a `EXPIRED` con `RESERVING_TIMEOUT`, `order.expired` y `order.attention_required`.
    - `reconcileWithoutRead(now, reservingTimeoutSeconds)`: solo la regla 6, con `now` y las líneas del propio pedido; su `release` lleva las reservas vigentes no vendidas.
  - Pruebas: OL «Reserving, a reservation expired without payment»; OL «Reserving, a reservation expired with payment»; OL «Reserving, a reservation released»; OL «Reserving, all unsold lines active without payment»; OL «Reserving, all unsold lines active with payment»; OL «Reserving past its deadline»; OL «Reserving, nothing decided yet»; OL «Reserving, all active after the deadline»; OL «Stale read past the reserving deadline»; parte de dominio de OL «Read error on an overdue reserving order» (`reconcileWithoutRead` con `release`); parte de dominio de OL «Pairs reserved»; OL «Reserving, line held by a sold reservation of a previous attempt» completo (el pedido queda `RESERVED` con `PAYMENT_TO_CONFIRM` y no recibe `LATE_PAYMENT_NO_STOCK`). `reconcileWithoutRead` corre dentro de `touching` (tarea 8.5).
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/entities`; 2) el cierre.
  - Depende de: 8.5.

- [x] 8.7 [domain] `Order.reconcile`: `RESERVED` y `CONFIRMING`.
  - Archivos: modifica `services/api/src/orders/domain/entities/order-reconcile.ts` y crea `services/api/src/orders/domain/entities/order-reconcile-open.spec.ts`.
  - Hace (D6, tabla de conciliación, filas de `RESERVED` y `CONFIRMING`; «Situaciones que las rutas no alcanzan»): `RESERVED` regla 1 (todas `SOLD` a `PAID`) y regla 2 (alguna no vendida `EXPIRED`, `RELEASED` o `REJECTED` a `EXPIRED` con `TTL`; con pago, `EXPIRED_WITH_PAYMENT` y `order.attention_required`). `CONFIRMING` regla 1 (todas `SOLD` a `PAID`) y regla 2 (alguna no vendida `EXPIRED`, `RELEASED` o `REJECTED`, o cuya reserva vigente tiene `saleFailed`, a `EXPIRED` con `SALE_NOT_APPLIED`, `order.expired` y `order.attention_required`). Sin regla cumplida, nada cambia.
  - Pruebas: OL «Reserved, all lines sold»; OL «Reserved, a reservation expired without payment»; OL «Reserved, a reservation released or rejected»; OL «Reserved, a reservation expired with payment»; OL «Reserved, reservations alive»; OL «Confirming, all lines sold»; OL «Confirming, a reservation expired»; OL «Confirming, a reservation released or rejected»; OL «Confirming, a sale failed»; OL «Confirming, sales on their way»; OL «A sold line never goes back».
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/entities`; 2) el cierre.
  - Depende de: 8.6.

- [x] 8.8 [domain] `Order.reconcile`: pedidos cerrados o vencidos y lecturas viejas.
  - Archivos: modifica `services/api/src/orders/domain/entities/order-reconcile.ts` y crea `services/api/src/orders/domain/entities/order-reconcile-closed.spec.ts`.
  - Hace (D6, filas de `PAID`, `CANCELLED`, `REJECTED` y `EXPIRED`): `PAID` no cambia. `CANCELLED` y `REJECTED`: si alguna línea pasó a `SOLD` en esta conciliación, guarda `SALE_AFTER_CLOSE` y publica `order.attention_required`, sin cambiar de estado. `EXPIRED`: regla 1, todas `SOLD` a `PAID`; regla 2, alguna vendida ahora, `SALE_AFTER_CLOSE` y `order.attention_required`.
  - Pruebas: OL «Paid does not change»; OL «Sale after a cancelled or rejected order»; OL «Other changes on a closed order»; OL «Expired order with all lines sold»; OL «Sale after an expired order»; OL «Sale that arrives after the sale failure» en el dominio (dos conciliaciones: la venta fallida y después la línea 1 `SOLD`); OL «Expired order without news»; OL «Expired order keeps its reason and releases» en el dominio; OL «Expire reason cleared when paid»; OL «Stale read applied after a newer one»; partes de dominio de OL «Repeated notice» y OL «Notice of a previous attempt».
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/entities`; 2) el cierre.
  - Depende de: 8.7.

- [x] 8.9 [domain] «Confirmar pago» e intento nuevo.
  - Archivos: crea `services/api/src/orders/domain/entities/order-confirm.ts` y `services/api/src/orders/domain/entities/order-confirm.spec.ts`. Modifica `services/api/src/orders/domain/entities/order.entity.ts` (métodos y tipo `ConfirmStep`).
  - Hace (D6 «Métodos de `Order`», «Acciones de una persona», «Confirmar pago, paso a paso», «Caso abierto»); ningún método lanza: devuelven el resultado y el caso de uso lanza después de `modify`, para que se guarde lo conciliado. `newReservationIds: (lineNo: number) => string` da el id de la reserva nueva de cada línea; las pruebas pasan ids fijos:
    - `claimPayment(by, now)`: fija `paymentClaimedAt` y `paymentClaimedBy` si no estaban; nunca se borran.
    - `confirmPayment(by, snapshots, now, newReservationIds): ConfirmStep`, con `ConfirmStep = { kind: 'DONE' } | { kind: 'CONFLICT' } | { kind: 'FREEZE'; reservationIds: string[] }`, después de `reconcile`: en `PAID` y `CONFIRMING`, `DONE`; en `CANCELLED` y `REJECTED`, anota el pago, guarda `PAYMENT_ON_CLOSED_ORDER`, acumula `order.attention_required` y devuelve `CONFLICT`; en `RESERVING`, anota el pago y `DONE`; en `EXPIRED`, anota el pago, llama a `startAttempt` y `DONE`; en `RESERVED`, anota el pago y devuelve `FREEZE` con los `reservationId` vigentes de las líneas no vendidas.
    - `completeConfirmation(frozen: boolean, frozenIds, by, snapshots, now, newReservationIds): ConfirmStep`, en este orden (D6, paso 4): (1) si el estado ya no es `RESERVED`, aplica la fila de «Confirmar pago» de ese estado (por ejemplo, `CONFIRMING` o `PAID` devuelven `DONE`); (2) si `frozen` es `false`, llama a `startAttempt` solo si las reservas vigentes no vendidas siguen siendo `frozenIds`, y si no, devuelve `DONE` sin cambiar; (3) si `frozen` es `true` y las vigentes no vendidas son exactamente `frozenIds`, pasa a `CONFIRMING`, limpia `attentionReason` y acumula `order.payment_confirmed` con las líneas no vendidas y `confirmedBy`; si no, devuelve `DONE` sin cambiar.
    - `startAttempt(snapshots, now, newReservationIds)`: calcula el `release` con las reservas de las líneas antes de darles ids nuevos, `attempt + 1`, `restartWith(newReservationIds(lineNo))` de cada línea no vendida, `RESERVING`, limpia `attentionReason` y `expireReason`, y acumula `order.placed` con `lines` (solo las no vendidas) y `release`.
  - Pruebas: una por fila de «Confirmar pago» de la tabla de acciones: OL «Confirm a closed order» en el dominio; OL «Confirm while still reserving»; OL «Reason cleared by a confirmation»; OL «Reason cleared by a new attempt» en el dominio; OL «Release of a new attempt» en el dominio; OL «Partial sale then late payment» en el dominio; parte de dominio de OL «Other reservations after freezing» (vigentes distintas de `frozenIds`: `DONE` sin `order.payment_confirmed`); parte de dominio de OL «Freezing fails because another confirmation finished» (`completeConfirmation(false, …)` sobre un pedido ya `CONFIRMING`: `DONE`, sin intento nuevo ni `order.placed`); OL «Shape of order.placed and order.payment_confirmed» en el dominio; OL «Each change sets statusSince» (`reconcile` a `RESERVED` a las 10:00:01, `confirmPayment` y `completeConfirmation(true, …)` a `CONFIRMING` a las 10:05:00 y `reconcile` a `PAID` a las 10:05:02: tras cada cambio `statusSince` vale esa hora); «startAttempt usa los ids que da newReservationIds»; «los métodos de pago mueven updatedAt solo si cambian algo» (`claimPayment` la primera vez deja `updatedAt = now` y la segunda no lo mueve; `confirmPayment` sobre un pedido `PAID` no lo mueve). `claimPayment`, `confirmPayment` y `completeConfirmation` corren dentro de `touching` (tarea 8.5). «Después de `reconcile`» quiere decir que quien llama (el caso de uso o la prueba) concilia antes: estos métodos no llaman a `reconcile`.
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/entities`; 2) el cierre.
  - Depende de: 8.8.

- [x] 8.10 [domain] Cancelar.
  - Archivos: crea `services/api/src/orders/domain/entities/order-cancel.ts` y `services/api/src/orders/domain/entities/order-cancel.spec.ts`. Modifica `services/api/src/orders/domain/entities/order.entity.ts`.
  - Hace (D6, filas de «Cancelar»): `cancel(snapshots, now): 'DONE' | 'CONFLICT'`, después de `reconcile`. Desde `RESERVING`, `RESERVED` y `EXPIRED`, `CANCELLED` con `order.cancelled` y `release`; con pago anotado, `CANCELLED_WITH_PAYMENT` y `order.attention_required`; sin pago, limpia `attentionReason`; `expireReason` se conserva. `CANCELLED` devuelve `DONE` sin cambiar; `CONFIRMING`, `PAID` y `REJECTED` devuelven `CONFLICT` sin lanzar.
  - Pruebas: OL «Cancel twice»; OL «Cancel a paid order»; OL «Cancel a confirming order»; OL «Cancel a rejected order»; OL «Cancel an order with a sold line»; OL «Cancel an order with a claimed payment»; OL «Cancel without a claimed payment clears the reason»; OL «Cancel with a claimed payment changes the reason»; OL «Cancel releases the attempt» (una reserva `ACTIVE` y otra sin fila: `order.cancelled` lleva las dos); partes de dominio de OL «Cancel reconciles first» y OL «Cancel an order that reconciles to paid»; «cancelar mueve updatedAt solo si cambia algo» (cancelar un `RESERVED` deja `updatedAt = now`; cancelar otra vez no lo mueve). `cancel` corre dentro de `touching` (tarea 8.5) y no llama a `reconcile`: quien llama concilia antes.
  - Verifica: 1) `pnpm --dir services/api test src/orders/domain/entities`; 2) el cierre.
  - Depende de: 8.9.

## 9. Puertos y fakes del pedido

- [x] 9.1 [testing] `InMemoryCartsRepository`, `CollidingCartsRepository` y el contrato de carritos.
  - Archivos: crea `services/api/src/orders/testing/in-memory-orders-store.ts` (`InMemoryOrdersStore`, con `orders: Map<string, Order>`, `carts: Map<string, Cart>`, `published: OrderEvent[]` y el contador de números), `services/api/src/orders/testing/in-memory-carts.repository.ts`, `services/api/src/orders/testing/colliding-carts.repository.ts`, `services/api/src/orders/testing/carts-repository.contract.ts` (`cartsRepositoryContract`) y `services/api/src/orders/testing/in-memory-orders.spec.ts`.
  - Hace (D9 «Código» y «Purga»): `insert` da `false` si el código existe; `purgeExpired(now, limit)` borra hasta `limit` vencidos (`expires_at <= now`) y no consumidos y devuelve cuántos borró; `findByCode` no consume. `CollidingCartsRepository(inner, n)` envuelve al fake y devuelve `false` en los primeros `n` `insert`. El mundo del contrato es `{ carts: CartsRepository; consume(code, orderId, at): Promise<void> }`.
  - Pruebas: contra el fake: «emite y lee»; «un código repetido no se inserta»; «leer no consume»; parte de repositorio de CC «Purge on issue» (150 vencidos y uno consumido: 100, después 50, y el consumido sigue).
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/in-memory-orders.spec.ts`; 2) el cierre.
  - Depende de: 8.3, 8.4.

- [x] 9.2 [testing] `InMemoryOrdersRepository` y el contrato de creación.
  - Archivos: crea `services/api/src/orders/testing/in-memory-orders.repository.ts` y `services/api/src/orders/testing/orders-repository.contract.ts` (exporta `ordersCreateContract`). Amplía `services/api/src/orders/testing/in-memory-orders.spec.ts`.
  - Hace («Puertos nuevos y firmas»): el fake implementa los seis métodos sobre `InMemoryOrdersStore`. Guarda y devuelve copias (`Order.restore(order.snapshot())`), porque `Order` cambia sus líneas por dentro: lo que una prueba o un caso de uso haga con un pedido devuelto no cambia lo guardado. `create` con la clave obligatoria: si existe, compara la huella (misma: `{ order, replayed: true }`; otra: `OrderIdempotencyConflictError`); si no, guarda el pedido con número creciente y los eventos de `pullEvents()`. En esta tarea no revisa el tope ni el código (los agrega la 9.3). `modify<T>` aplica `fn`, guarda, publica y devuelve `{ order, result }`; si `fn` lanza no guarda nada. `failModifyOnCall(n)` hace que la llamada número `n` a `modify` (contadas desde ese momento) lance después de `fn` sin guardar nada; así una prueba hace fallar el segundo `modify` de un mismo `execute` (lo usa la tarea 10.7). `findIdByReservationId` busca por la reserva vigente de una línea y `findForReconciliation(afterId, limit)` devuelve ids de pedidos `RESERVING`, `RESERVED` o `CONFIRMING` mayores que `afterId`, por id ascendente.
  - Pruebas: casos de `ordersCreateContract`, en funciones `createCases(make)` y `replayCases(make)`, con el mundo `{ orders; carts; newCustomer(); newVariant(); eventsOf(orderId) }`, contra el fake: «crea un pedido RESERVING con número»; «dos pedidos seguidos tienen números crecientes»; «guarda order.placed con el cambio»; «findByIdempotencyKey encuentra el pedido por su clave»; «la misma clave con el mismo contenido devuelve el original con replayed true»; «la misma clave con otro contenido da OrderIdempotencyConflictError sin crear».
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/in-memory-orders.spec.ts`; 2) el cierre.
  - Depende de: 9.1.

- [x] 9.3 [testing] Contrato de las guardas de creación: tope y código del carrito.
  - Archivos: amplía `services/api/src/orders/testing/in-memory-orders.repository.ts`, `services/api/src/orders/testing/orders-repository.contract.ts` (exporta `ordersGuardContract`) y `services/api/src/orders/testing/in-memory-orders.spec.ts`.
  - Hace (D8 «Orden de los pasos en `OrdersRepository.create`»): el fake suma el tope (si `pairLimit` no es nulo, cuenta las unidades de las líneas de la clienta en pedidos `RESERVING`, `RESERVED` y `CONFIRMING` de cualquier origen) y el consumo del código; una falla no deja nada.
  - Pruebas: `ordersGuardContract` contra el fake, en funciones `capCases(make)` y `cartCases(make)`: la repetición no cuenta para el tope ni toca el código; la misma clave a la vez con el mismo código da el mismo pedido a las dos; 2 abiertos más 1 con límite 2 se rechaza; 3 pares solos se rechazan; un `STAFF` `RESERVED` de 2 pares cuenta; `PAID`, `EXPIRED` y `CANCELLED` no cuentan (parte de repositorio de OL «Closed orders do not count»); `pairLimit` nulo no revisa; tres a la vez con límite 2 crean dos; consumo del código en la misma transacción; consumido, vencido (`expires_at <= now`) e inexistente lanzan su error; con el tope rechazado el código sigue sin consumir; dos claves distintas con el mismo código a la vez: una se crea y la otra recibe `CartCodeConsumedError`.
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/in-memory-orders.spec.ts`; 2) el cierre.
  - Depende de: 9.2.

- [x] 9.4 [testing] Contrato de `modify` y de las lecturas de pedidos.
  - Archivos: amplía `services/api/src/orders/testing/orders-repository.contract.ts` (exporta `ordersModifyContract`), `services/api/src/orders/testing/in-memory-orders.repository.ts` si alguna lectura falla, y `services/api/src/orders/testing/in-memory-orders.spec.ts`.
  - Hace (D6 «Acciones directas» y «Conciliación periódica»).
  - Pruebas: `ordersModifyContract`, contra el fake, en funciones `modifyCases(make)` y `readCases(make)`: «modify aplica fn, guarda, publica y devuelve el resultado de fn»; «si fn lanza no se guarda nada» (`fn` cambia el pedido, por ejemplo lo cancela, y después lanza: `findById` lo devuelve como estaba y no hay eventos nuevos); «modify guarda aunque el caso de uso lance después» (fn devuelve un valor y el llamador lanza: lo guardado queda); «modify de un id inexistente lanza OrderNotFoundError»; «statusSince cambia solo en cada cambio de estado»; «updatedAt se guarda tal como lo deja el pedido» (un `modify` cuya `fn` cambia el pedido guarda el `updatedAt` nuevo; otro cuya `fn` no cambia nada lo deja igual); «findById devuelve el pedido con sus líneas»; «lo devuelto es una copia» (se cambia sin guardar el pedido que devolvió `findById`, por ejemplo cancelándolo: otra lectura lo devuelve sin ese cambio); «findIdByReservationId encuentra el pedido por la reserva vigente y da null con otra»; «findForReconciliation trae solo RESERVING, RESERVED y CONFIRMING, nunca PAID, EXPIRED, CANCELLED ni REJECTED, por id desde afterId y hasta el límite»; «carrera entre una conciliación y Confirmar pago»: dos `modify` a la vez, uno anota el pago y otro concilia, y se conservan los dos efectos.
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/in-memory-orders.spec.ts`; 2) el cierre.
  - Depende de: 9.3.

- [x] 9.5 [application] Puertos `OrderReservationsPort` y `CustomerDirectoryPort`, con fakes y contratos.
  - Archivos: crea `services/api/src/orders/application/ports/order-reservations.port.ts`, `services/api/src/orders/application/ports/customer-directory.port.ts`, `services/api/src/orders/testing/fake-order-reservations.ts`, `services/api/src/orders/testing/fake-customer-directory.ts`, `services/api/src/orders/testing/order-reservations.contract.ts`, `services/api/src/orders/testing/customer-directory.contract.ts` y `services/api/src/orders/testing/fakes.spec.ts`.
  - Hace (D3 «Puerto en `orders`»; D10; «Puertos nuevos y firmas»):
    - `OrderReservationsPort`: `listByHolder(holderRef): Promise<ReservationSnapshot[]>` y `freezeAll(holderRef, reservationIds, now): Promise<boolean>`; token `ORDER_RESERVATIONS = Symbol('OrderReservationsPort')`.
    - `CustomerDirectoryPort`: `register(phone: string, name: string | null): Promise<string>` y `find(id): Promise<{ id: string; phone: string; name: string | null } | null>`; los errores de validación salen como `FieldValidationError` en `customer.phone` y `customer.name` (D10); token `CUSTOMER_DIRECTORY = Symbol('CustomerDirectoryPort')`.
    - `FakeOrderReservations(clock: FakeClock, holdSeconds = 900)`: reservas por titular que la prueba fija o hace avanzar con `set(holderRef, snapshots)`; `freezeAll` con las reglas de D3 (lista vacía da `true`; todas o ninguna; plazo `now + holdSeconds`; una `FROZEN` vigente no cambia); `failFor(holderRef)` para que `listByHolder` lance con ese titular (tareas 10.5, 10.6, 10.8 y 10.10); `reads: string[]`, que registra el titular de cada llamada a `listByHolder` (tarea 10.10); y `onFreeze(callback)`, que corre después de congelar (tarea 10.7).
    - `FakeCustomerDirectory`: usa `RegisterCustomerUseCase` y `FindCustomerUseCase` con `InMemoryCustomersRepository` (piezas de `customers/testing` y `customers/application`; `testing/` queda fuera de la regla de D1, ver «Capas») y traduce `InvalidPhoneNumberError` a `FieldValidationError` en `customer.phone` e `InvalidCustomerNameError` en `customer.name`, como el adaptador.
  - Pruebas: en `fakes.spec.ts` contra los fakes:
    - `orderReservationsContract(label, make)` (tabla de contratos): leer por titular vigentes y de intentos anteriores con línea, estado, motivo de rechazo, vencimientos y venta fallida, sin las que no tienen fila; congelar todas o ninguna (otro titular, sin fila, `SOLD`, `RELEASED`, ids repetidos) con el plazo de inventario.
    - `customerDirectoryContract(label, make)`: registrar y encontrar; teléfono inválido como error en `customer.phone` y nombre inválido como error en `customer.name`.
    - Solo del fake: «reads registra cada lectura»; «failFor hace lanzar a ese titular».
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/fakes.spec.ts`; 2) el cierre.
  - Depende de: 7.2, 8.4, 1.3.

- [x] 9.6 [application] Puertos `CatalogPricingPort` y `SettleWaiterPort`, `ORDER_SETTINGS`, fakes y contratos.
  - Archivos: crea `services/api/src/orders/application/ports/catalog-pricing.port.ts`, `services/api/src/orders/application/ports/settle-waiter.port.ts`, `services/api/src/orders/application/ports/order-settings.ts`, `services/api/src/orders/testing/fake-catalog-pricing.ts`, `services/api/src/orders/testing/immediate-settle-waiter.ts`, `services/api/src/orders/testing/catalog-pricing.contract.ts` y `services/api/src/orders/testing/settle-waiter.contract.ts`. Amplía `services/api/src/orders/testing/fakes.spec.ts`.
  - Hace («Puertos nuevos y firmas»; D7; D12):
    - `CatalogPricingPort.price(variantIds: string[]): Promise<Map<string, VariantPricing>>`, con `VariantPricing = { variantId, sku, productName, size, color, priceCents, available, published }`; token `CATALOG_PRICING = Symbol('CatalogPricingPort')`.
    - `SettleWaiterPort.waitUntil(orderId, settled: (status: OrderStatus) => boolean, timeoutMs): Promise<Order>`; token `SETTLE_WAITER = Symbol('SettleWaiterPort')`.
    - `OrderSettings { maxPairsPerCustomer; settleWaitMs; settlePollMs; reservingTimeoutSeconds; cartMaxLines; cartMaxUnits; cartTtlSeconds }` y `ORDER_SETTINGS = Symbol('OrderSettings')` (D12).
    - `FakeCatalogPricing`: la prueba siembra con `set(pricing: VariantPricing)`; un id no sembrado no está en el mapa.
    - `ImmediateSettleWaiter(orders: OrdersRepository)` lee el pedido una vez y lo devuelve.
  - Pruebas: `catalogPricingContract(label, make)`: solo publicadas; variante inactiva de un producto con otra activa (`published: false`); precio del servidor; disponible con reservadas; un id desconocido no está en el mapa. `settleWaiterContract(label, make)` (con `FakeClock` y `FakeSleep` de la tarea 1.3): devuelve al cumplirse la condición; devuelve el pedido en tránsito al agotar el plazo; con plazo 0 no pide ninguna pausa. Los dos corren contra sus fakes en `fakes.spec.ts`.
  - Verifica: 1) `pnpm --dir services/api test src/orders/testing/fakes.spec.ts`; 2) el cierre.
  - Depende de: 9.2, 1.3.

## 10. Casos de uso del pedido

En este grupo, los casos de uso se prueban con los fakes de las tareas 9.x, `FakeClock` y, donde se espera, `ImmediateSettleWaiter`. Cada `execute` llama a una función privada por paso, de 25 líneas como máximo.

- [x] 10.1 [application] Validación de `PlaceOrder` y DTOs del pedido.
  - Archivos: crea `services/api/src/orders/application/dtos/order.dtos.ts`, `services/api/src/orders/application/support/order-request.ts` y `services/api/src/orders/application/support/order-request.spec.ts`.
  - Hace (D8 «Crear es idempotente» y paso 1 de «Pasos de `PlaceOrder`»; D11 «400 o 422»):
    - `PlaceOrderCommand { source; customer: { phone; name }; cartCode: string | null; lines: { variantId; units }[] | null; deliveryMode; ref; recipientName; idempotencyKey: string | null; createdBy: string | null; maxWaitMs?: number }`.
    - `OrderResult` con los campos de la respuesta de D11 menos el contacto: `id`, `number`, `status`, `source`, `deliveryMode`, `ref`, `customerId`, `createdBy`, `attempt`, `totalCents`, `paymentClaimedAt`, `paymentClaimedBy`, `paidAt`, `rejectReason`, `expireReason`, `attentionReason`, `createdAt`, `updatedAt` y `lines`; cada línea con `lineNo`, `variantId`, `sku`, `units`, `priceCents`, `status` y, de `listByHolder`, `reservationStatus`, `expiresAt` y `frozenUntil` (nulos sin fila). `toOrderResult(order, snapshots)`. `PlaceOrderResult = { order: OrderResult; replayed: boolean }`: la ruta necesita saber si fue una repetición para elegir 200 o 201 (D7); que el pedido siga en tránsito se lee de `status`.
    - `validatePlaceOrder(command, limits: { cartMaxLines: number; cartMaxUnits: number })`: junta los errores y lanza un `FieldValidationError` (422) con los campos de D11: `idempotencyKey` (falta o no cumple `^[A-Za-z0-9._:-]{8,64}$`), `cartCode` (los dos o ninguno), `lines` (vacía, o más de `cartMaxLines` líneas o `cartMaxUnits` unidades en total), `lines[i].units` (menos de 1), `lines[i].variantId` (la segunda aparición de una variante repetida), `deliveryMode` y `ref`.
    - `requestHashOf(command)`: `sha256` de origen, teléfono sin espacios ni guiones, `cartCode` o las líneas ordenadas por variante, modalidad, `ref` y `recipientName` (D8).
  - Pruebas: los siete casos de OL «Field errors» que no necesitan la clienta (código y líneas a la vez, ninguno, `lines` vacía, 11 líneas, 11 unidades en total, una línea de 0 unidades en `lines[0].units` y `deliveryMode` `MOTO`); OL «Missing key»; OL «Invalid key format»; OL «Repeated variant in the lines»; OL «Invalid ref on create»; «la huella no cambia con las líneas en otro orden» (parte de OL «Same lines in another order»).
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/support/order-request.spec.ts`; 2) el cierre.
  - Depende de: 9.4, 9.5, 9.6.

- [x] 10.2 [application] `PlaceOrderUseCase` con líneas.
  - Archivos: crea `services/api/src/orders/application/use-cases/place-order.use-case.ts` y `services/api/src/orders/application/use-cases/place-order.use-case.spec.ts`.
  - Hace (D8 «Pasos de `PlaceOrder`», D7, D10): `execute(command): Promise<PlaceOrderResult>` llama a una función privada por paso: 1) `validatePlaceOrder` con los límites de `ORDER_SETTINGS`; 2) `findByIdempotencyKey` (la repetición la completa la tarea 10.3); 3) el código del carrito (tarea 10.4); 4) `directory.register`; 5) `pricing.price`: una variante ausente, inactiva o no publicada da 422 en `lines[i].variantId`; 6) `Order.place` con `randomUUID()` para el pedido y cada reserva, y `create` con `idempotency: { key, requestHash }`, `pairLimit` solo si el origen es `AGENT` y `cartCode: null`. Después espera hasta salir de `RESERVING` con `SETTLE_WAITER.waitUntil` y `wait = Math.min(maxWaitMs ?? settleWaitMs, settleWaitMs)`, lee `listByHolder` y arma el resultado con `replayed: false`.
  - Pruebas: OL «Order from lines»; OL «Agent order has no creator»; los casos de OL «Field errors» de `customer.phone` y `customer.name` (sin pedido ni clienta); OL «Unavailable variant in the lines»; OL «Unknown variant in the lines»; OL «Direct ref without a cart»; OL «Cart over the limit by itself»; partes de aplicación de OL «Staff order is not capped», OL «Staff orders count for the cap», OL «Closed orders do not count» y OL «Customer kept when the order is refused by the cap»; parte de aplicación de OL «Wait runs out», de OL «Shorter wait per call on create» (un waiter espía recibe `timeoutMs` 0) y de OL «Longer wait per call is capped» (recibe `settleWaitMs`); parte de aplicación de OL «Third simultaneous pair from the same phone».
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/place-order.use-case.spec.ts`; 2) el cierre.
  - Depende de: 10.1.

- [x] 10.3 [application] `PlaceOrderUseCase`: repetición de la clave.
  - Archivos: modifica `services/api/src/orders/application/use-cases/place-order.use-case.ts` y `services/api/src/orders/application/use-cases/place-order.use-case.spec.ts`.
  - Hace (D8 «Crear es idempotente» y paso 2 de «Pasos de `PlaceOrder`»): primero cambia el puerto, porque `Order` no guarda la huella y el caso de uso no puede compararla: `OrdersRepository.findByIdempotencyKey(key, requestHash)` (`services/api/src/orders/domain/orders.repository.port.ts`) devuelve `null` sin la clave, el pedido con la misma huella, y lanza `OrderIdempotencyConflictError` con otra. El fake (`services/api/src/orders/testing/in-memory-orders.repository.ts`) cambia con él, y en `ordersCreateContract` (`services/api/src/orders/testing/orders-repository.contract.ts`) el caso «findByIdempotencyKey encuentra el pedido por su clave» pasa la huella con la que se creó el pedido y se suma «findByIdempotencyKey con otra huella lanza OrderIdempotencyConflictError». Esos tres archivos se suman a los de «Archivos», y a «Verifica» se suma `pnpm --dir services/api test src/orders/testing/in-memory-orders.spec.ts`. Paso 2 del caso de uso: llama a `findByIdempotencyKey(clave, requestHashOf(…))`; si devuelve un pedido, espera como en 10.2 y lo devuelve con `replayed: true`, sin registrar a la clienta ni llamar a `create`; el conflicto de otra huella sale tal cual del repositorio.
  - Pruebas: partes de aplicación de OL «Retry with the same key» y OL «Retry while the order is still in transit»; OL «Retry does not count twice for the cap»; OL «Same key, different content» (los cinco casos: otra variante, otro teléfono, otra modalidad, el `ref` "otro" y un nombre de quien recibe); OL «Same lines in another order».
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/place-order.use-case.spec.ts`; 2) el cierre.
  - Depende de: 10.2.

- [x] 10.4 [application] `PlaceOrderUseCase`: código de carrito y `ref`.
  - Archivos: modifica `services/api/src/orders/application/use-cases/place-order.use-case.ts` y `services/api/src/orders/application/use-cases/place-order.use-case.spec.ts`.
  - Hace (D8 pasos 3, 5 y 6; D9 «Consumo» y «`ref`»): paso 3, antes de registrar a la clienta: `CartCode.parse` y `carts.findByCode`; un código que `CartCode.parse` no acepta (`InvalidCartCodeError`) se trata como inexistente y lanza `CartCodeNotFoundError` sin leer la base, igual que en `ReadCart` (prueba: CC «Malformed code on create», sin registrar a la clienta); si no existe, venció (`statusAt(now)`) o está consumido, lanza `CartCodeNotFoundError`, `CartCodeExpiredError` o `CartCodeConsumedError` sin registrar ni crear nada; si sirve, toma sus líneas y su `ref` (el del carrito manda). En el paso 5, una variante del carrito ausente, inactiva o no publicada da 422 en `cartLines[i].variantId` sin gastar el código. El paso 6 pasa `cartCode` a `create`. La repetición de la clave (tarea 10.3) va antes que el paso 3, así que un reintento cuyo código ya consumió ese mismo pedido recibe su pedido.
  - Pruebas: OL «Sequential retry after the cart code was consumed»; parte de aplicación de OL «Same key at the same time with the same cart code»; OL «Variant unpublished after the cart was issued»; OL «Both refs»; parte de aplicación de OL «Ref from the cart»; OL «Customer not registered when the cart code is refused»; CC «Expired code (al crear)» (con `FakeClock` que avanza exactamente 24 h); CC «Unknown code on create»; CC «Consumed code rejected»; CC «Order refused by the pair limit».
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/place-order.use-case.spec.ts`; 2) el cierre.
  - Depende de: 10.3.

- [x] 10.5 [application] `ReconcileOrderUseCase`.
  - Archivos: crea `services/api/src/orders/application/use-cases/reconcile-order.use-case.ts` y `services/api/src/orders/application/use-cases/reconcile-order.use-case.spec.ts`.
  - Hace (D6 «Las reservas avisan; el pedido lee» y «Suscriptores»): recibe `{ orderId, reservationId }` (`orderId` es el `holderRef` del aviso, o nulo). Si `orderId` no es un uuid, no consulta con él; busca por `orderId` o, si no hay, con `findIdByReservationId`; si no hay pedido, devuelve `null`. Si hay: `readAt = clock.now()`, `listByHolder(orderId)` fuera de la transacción; si la lectura lanza, `modify(id, (o) => o.reconcileWithoutRead(now, reservingTimeoutSeconds), now)` y devuelve el error en `readError`; si no, `modify(id, (o) => o.reconcile(read, readAt, now, reservingTimeoutSeconds), now)`. Devuelve `{ order, readError, ignored }`. No registra nada.
  - Pruebas: OL «The notice content is not used»; OL «Repeated notice»; OL «Notice of a previous attempt»; parte de aplicación de OL «Notice without a holder» (busca por la reserva); parte de aplicación de OL «Notice without an order» (`null`, también con un `holderRef` que no es uuid); parte de aplicación de OL «Row of an unknown line» (`ignored`); parte de aplicación de OL «Read error on an overdue reserving order» (con `failFor`).
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/reconcile-order.use-case.spec.ts`; 2) el cierre.
  - Depende de: 10.2, 8.8.

- [x] 10.6 [application] `ConfirmPaymentUseCase`: los cinco pasos.
  - Archivos: crea `services/api/src/orders/application/use-cases/confirm-payment.use-case.ts` y `services/api/src/orders/application/use-cases/confirm-payment.use-case.spec.ts`. Suma `ConfirmPaymentCommand { orderId; confirmedBy; maxWaitMs?: number }` a `services/api/src/orders/application/dtos/order.dtos.ts`.
  - Hace (D6 «Acciones de una persona» y «Confirmar pago, paso a paso»), una función privada por paso, cada una con su propia hora del reloj:
    1. `listByHolder`. Si lanza, el caso de uso relanza el error sin cambiar nada (500; no anota el pago).
    2. `modify` con `reconcile` y `confirmPayment(by, snapshots, now, () => randomUUID())`, que devuelve el `ConfirmStep`.
    3. Si es `FREEZE`, `freezeAll(orderId, reservationIds, now)` sin transacción abierta.
    4. `modify` con `completeConfirmation(frozen, reservationIds, by, snapshots, now, () => randomUUID())`.
    5. Si algún paso dio `CONFLICT`, lanza `OrderTransitionConflictError` después de su `modify`; si no, espera (como 10.2) hasta salir de `RESERVING` y `CONFIRMING` y devuelve `OrderResult`. Un id desconocido da `OrderNotFoundError`.
  - Pruebas: partes de aplicación de OL «Confirm twice» y OL «Confirm twice at the same time»; OL «Confirm a confirming order» en la aplicación; OL «Confirm a closed order» y OL «Confirm an order that the same call rejects» en la aplicación (409 con el pago anotado y guardado); OL «Reserved order with an expired line is reconciled before paying late»; OL «Reserved order whose reservation cannot be frozen» en la aplicación; OL «Confirm and cancel when the reservation read fails» en la parte de confirmar (con `failFor`: lanza, el pedido sigue `RESERVED` sin pago y no se publica nada); parte de aplicación de OL «Late payment is not capped» y de OL «Shorter wait per call on confirm».
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/confirm-payment.use-case.spec.ts`; 2) el cierre.
  - Depende de: 10.5, 8.9.

- [x] 10.7 [application] `ConfirmPaymentUseCase`: caídas y carreras entre el congelamiento y el segundo guardado.
  - Archivos: crea `services/api/src/orders/application/use-cases/confirm-payment-races.use-case.spec.ts`.
  - Hace (D6 «Confirmar pago, paso a paso», último párrafo; OL «A confirmation does not sell reservations it did not freeze»): solo pruebas sobre el caso de uso de la tarea 10.6, con `failModifyOnCall` de `InMemoryOrdersRepository` y `onFreeze` de `FakeOrderReservations`. Si una prueba falla por el caso de uso, la tarea lo corrige en `services/api/src/orders/application/use-cases/confirm-payment.use-case.ts` y lo nombra en el commit.
  - Pruebas: OL «Confirm again after a crash between freezing and saving» (con `failModifyOnCall(2)`: el pago queda anotado, la segunda confirmación encuentra las reservas congeladas, pasa a `CONFIRMING` y no toma el pago tardío); OL «Other reservations after freezing» (con `onFreeze`, que cambia el pedido a un intento nuevo `RESERVED`: sigue `RESERVED`, sin `order.payment_confirmed`); OL «Freezing fails because another confirmation finished» (con `onFreeze` que deja el pedido `CONFIRMING` y una reserva `SOLD`, y `freezeAll` que devuelve `false`: devuelve `CONFIRMING` o `PAID`, sin intento nuevo ni otro `order.placed`).
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/confirm-payment-races.use-case.spec.ts`; 2) el cierre.
  - Depende de: 10.6.

- [x] 10.8 [application] `CancelOrderUseCase`, `GetOrderUseCase` y la lista blanca de resultados.
  - Archivos: crea `services/api/src/orders/application/use-cases/cancel-order.use-case.ts`, `services/api/src/orders/application/use-cases/get-order.use-case.ts`, `services/api/src/orders/application/use-cases/cancel-get-order.use-case.spec.ts` y `services/api/src/orders/application/use-cases/order-results-whitelist.spec.ts`. Suma `CancelOrderCommand { orderId }` y `GetOrderQuery { orderId: string; onlyPaid: boolean }` a `services/api/src/orders/application/dtos/order.dtos.ts`.
  - Hace (D6 «Cancelar» y «Acciones de una persona»; D11): `CancelOrderUseCase` lee con `listByHolder` (si lanza, relanza sin cambiar nada) y en un `modify` concilia y llama a `cancel`; si devuelve `CONFLICT`, lanza `OrderTransitionConflictError` después de `modify`, con lo conciliado ya guardado. `GetOrderUseCase` lanza `OrderNotFoundError` si el id no es un uuid, no existe, o `onlyPaid` y el pedido no está `PAID`.
  - Pruebas: OL «Cancel twice»; OL «Cancel a paid order»; partes de aplicación de OL «Cancel reconciles first» y OL «Cancel an order that reconciles to paid» (409 y el pedido queda `PAID`); OL «Confirm and cancel when the reservation read fails» en la parte de cancelar; parte de aplicación de OL «Dispatch reads an unpaid order»; OL «No personal keys in results» (crea, confirma, cancela y consulta, recorre cada resultado, también los objetos anidados, y no aparece `phone`, `name`, `customerName`, `customerPhone` ni `recipientName`, y sí `customerId`).
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases`; 2) el cierre.
  - Depende de: 10.7, 8.10.

- [x] 10.9 [application] `GetOrderContactUseCase`.
  - Archivos: crea `services/api/src/orders/application/use-cases/get-order-contact.use-case.ts` y `services/api/src/orders/application/use-cases/get-order-contact.use-case.spec.ts`. Suma `OrderContact { customerPhone: string; customerName: string | null; recipientName: string | null }` a `services/api/src/orders/application/dtos/order.dtos.ts`.
  - Hace (D7 «Resultados sin datos personales»): `GetOrderContactUseCase.execute(orderId): Promise<OrderContact>` lee el pedido con `findById` (sin pedido, `OrderNotFoundError`), la clienta con `CustomerDirectoryPort.find` y el nombre de quien recibe del pedido.
  - Pruebas: «el contacto trae el teléfono y el nombre de la clienta y el nombre de quien recibe»; «un id desconocido da OrderNotFoundError».
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/get-order-contact.use-case.spec.ts`; 2) el cierre.
  - Depende de: 10.8.

- [x] 10.10 [application] `ReconcileOpenOrdersUseCase`, la conciliación periódica.
  - Archivos: crea `services/api/src/orders/application/use-cases/reconcile-open-orders.use-case.ts` y `services/api/src/orders/application/use-cases/reconcile-open-orders.use-case.spec.ts`.
  - Hace (D6 «Conciliación periódica»): `execute(afterId: string | null)` llama a `findForReconciliation(afterId, 100)` y a `ReconcileOrderUseCase` para cada id, en orden. Un error con un pedido no detiene a los demás. Devuelve `{ reconciled: number; failed: { orderId; error }[]; readErrors: { orderId; error }[]; ignored: { orderId; reservationIds: string[] }[]; lastId: string | null }`: `reconciled` y `failed` son los de D6; `readErrors` e `ignored` llevan lo que devolvió `ReconcileOrderUseCase`, que `OrdersReconciler` registra (D6), y `lastId` es el último id leído, que `OrdersReconciler` recuerda (tarea 11.10). La pasada trae 100 si `reconciled + failed.length` es 100.
  - Pruebas: con `FakeClock` y `FakeOrderReservations`: parte de aplicación de OL «Reservation command never answered»; parte de aplicación de OL «Sales applied but the notice was lost»; OL «Confirming with live reservations waits»; OL «Closed orders are not walked» (con `reads`: no lee los titulares de un `EXPIRED`, un `CANCELLED` ni un `REJECTED`, que siguen sin cambios); OL «At most 100 per pass, evenly» (150 `RESERVED`: con `afterId` nulo lee los 100 de menor id, con el `lastId` devuelto lee los 50 restantes, y con `null` otra vez empieza por el de menor id); parte de aplicación de OL «An error does not stop the pass»; parte de aplicación de OL «Read error on an overdue reserving order».
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/reconcile-open-orders.use-case.spec.ts`; 2) el cierre.
  - Depende de: 10.5.

- [x] 10.11 [application] `IssueCartUseCase`.
  - Archivos: crea `services/api/src/orders/application/dtos/cart.dtos.ts`, `services/api/src/orders/application/use-cases/issue-cart.use-case.ts` y `services/api/src/orders/application/use-cases/issue-cart.use-case.spec.ts`.
  - Hace (D9; D11 «400 o 422»): junta los errores por campo y lanza un `FieldValidationError` (422): `ref`; `lines` (vacía o por encima de los máximos, con `Cart.issue`); `lines[i].units` (menos de 1); `lines[i].variantId` (variante repetida, en la segunda aparición). Después `pricing.price`: ausente, inactiva o no publicada da 422 en `lines[i].variantId`. Después de validar y antes de insertar, `purgeExpired(now, 100)`; genera e `insert`, y reintenta hasta 3 veces (4 intentos); si los cuatro chocan, lanza `CartCodeUnavailableError` sin guardar nada. Devuelve `{ code, expiresAt }`. `execute` llama a una función privada por paso.
  - Pruebas: CC «Cart issued»; CC «Empty cart»; CC «Unpublished variant»; CC «Variant of an inactive category»; CC «Inactive variant of a published product»; CC «Unknown variant»; CC «Cart too large»; CC «Zero units and repeated variant»; CC «Invalid ref»; CC «Code collision is retried» (`CollidingCartsRepository` con 2); CC «Every attempt collides» (con 4: `CartCodeUnavailableError` y ningún carrito); parte de aplicación de CC «Purge on issue».
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/issue-cart.use-case.spec.ts`; 2) el cierre.
  - Depende de: 9.6, 9.1.

- [x] 10.12 [application] `ReadCartUseCase`.
  - Archivos: crea `services/api/src/orders/application/use-cases/read-cart.use-case.ts` y `services/api/src/orders/application/use-cases/read-cart.use-case.spec.ts`. Amplía `services/api/src/orders/application/dtos/cart.dtos.ts`.
  - Hace (D7 «`ReadCart` y el agente»; D9 «`GET /carts/:code`»): `{ status: 'NOT_FOUND' }`, `{ status: 'EXPIRED' }`, `{ status: 'CONSUMED', orderId }` o `{ status: 'VALID', code, ref, expiresAt, lines, totalCents }` (`ref` nulo si el carrito no lo trae), con cada línea (`variantId`, `productName`, `size`, `color`, `sku`, `units`, `priceCents`, `subtotalCents`, `available`, `enough`) recalculada en cada lectura. Un código mal formado da `NOT_FOUND`. Leer no consume.
  - Pruebas: CC «Read twice before reserving»; CC «Line details»; CC «Availability changes between reads»; CC «Unknown code»; CC «Consumed code tells its order»; CC «Ambiguous letters»; parte de aplicación de CC «Altered price ignored»; CC «Expired code (al leer)» (con `FakeClock`).
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/read-cart.use-case.spec.ts`; 2) el cierre.
  - Depende de: 10.11, 10.4.

- [x] 10.13 [application] `ReadCartUseCase`: una variante que dejó de estar publicada se lee sin disponible.
  - Archivos: modifica `services/api/src/orders/application/use-cases/read-cart.use-case.ts` y `services/api/src/orders/application/use-cases/read-cart.use-case.spec.ts`.
  - Hace (D9 «`GET /carts/:code`»): `lineView` usa `available = 0` cuando `pricing.published` es falso, así que `enough` queda falso. El resto de la línea (nombre, talla, color, SKU, precio y subtotal) no cambia, y el código sigue `VALID` y sin consumir.
  - Pruebas: CC «Variant unpublished after the cart was issued (read)»: se emite un carrito, la variante pasa a no publicada en el fake de precios y la lectura trae `available` 0 y `enough` falso con el estado `VALID`; una segunda lectura devuelve lo mismo.
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases/read-cart.use-case.spec.ts`; 2) el cierre.
  - Depende de: 10.12.

- [x] 10.14 [application] Un id que no es uuid da `OrderNotFoundError` en confirmar, cancelar y contacto.
  - Archivos: modifica `services/api/src/orders/application/use-cases/confirm-payment.use-case.ts`, `services/api/src/orders/application/use-cases/cancel-order.use-case.ts` y `services/api/src/orders/application/use-cases/get-order-contact.use-case.ts`, y amplía `confirm-payment.use-case.spec.ts`, `cancel-get-order.use-case.spec.ts` y `get-order-contact.use-case.spec.ts` de la misma carpeta.
  - Hace (D11): `GetOrderUseCase` ya responde `OrderNotFoundError` a un id que no es uuid, pero los otros tres casos de uso lo pasan a la lectura de reservas y al repositorio, y con Postgres eso da un error de tipo (22P02) y un 500. Los tres comprueban primero el id con `isOrderId` (de `reconcile-order.use-case.ts`) y lanzan `OrderNotFoundError` sin leer reservas ni llamar al repositorio.
  - Pruebas: OL «Order id that is not a uuid» en la aplicación, un caso por caso de uso: con el id `'abc'` lanza `OrderNotFoundError`, `FakeOrderReservations` no registra ninguna lectura y no se publica nada.
  - Verifica: 1) `pnpm --dir services/api test src/orders/application/use-cases`; 2) el cierre.
  - Depende de: 10.9.

## 11. Infraestructura del pedido

En este grupo, `módulo de pedidos` es `services/api/src/orders/orders.module.ts` y `e2e de pedidos` es `services/api/test/orders/typeorm-orders.e2e-spec.ts`; cada contrato nuevo se registra en la e2e de pedidos en una función propia, de 25 líneas como máximo.

- [x] 11.1 [infrastructure] `TypeOrmCartsRepository` y el esqueleto de `OrdersModule`.
  - Archivos: crea `services/api/src/orders/infrastructure/persistence/typeorm-carts.repository.ts`, `services/api/src/orders/orders.module.ts`, `services/api/test/orders/orders-sql.ts` (`insertCustomer(db)` e `insertOrderVariant(db)`) y `services/api/test/orders/typeorm-orders.e2e-spec.ts`. Modifica `services/api/src/app.module.ts` (agrega `OrdersModule`).
  - Hace (D9): `insert`: `INSERT INTO carts (code, lines, ref, expires_at, created_at) VALUES ($1, $2::jsonb, $3, $4, $5) ON CONFLICT (code) DO NOTHING RETURNING code`; `purgeExpired(now, limit)`: `DELETE FROM carts WHERE ctid IN (SELECT ctid FROM carts WHERE expires_at <= $1 AND consumed_at IS NULL LIMIT $2)`, y devuelve la cantidad borrada; `findByCode`: `SELECT code, lines, ref, expires_at, consumed_at, order_id, created_at FROM carts WHERE code = $1`. `OrdersModule` empieza con `{ provide: CARTS_REPOSITORY, useClass: TypeOrmCartsRepository }`, sin `exports`.
  - Pruebas: la e2e de pedidos corre `cartsRepositoryContract('TypeORM + Postgres', …)` con `truncateAll` en la fábrica. Antes, en `services/api/src/orders/testing/carts-repository.contract.ts` (se suma a «Archivos»), el caso «purga hasta el límite de vencidos y conserva el consumido» cambia el id de pedido `'pedido-1'` por un uuid fijo (una constante `ORDER_ID`), porque `carts.order_id` es `uuid`. El fake sigue pasando: `pnpm --dir services/api test src/orders/testing/in-memory-orders.spec.ts` se suma a «Verifica».
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 9.1, 2.3.

- [x] 11.2 [infrastructure] `TypeOrmOrdersRepository`: filas, conversión, `create` sin guardas y `findById`.
  - Archivos: crea `services/api/src/orders/infrastructure/persistence/order.rows.ts` y `services/api/src/orders/infrastructure/persistence/typeorm-orders.repository.ts`. Modifica `services/api/src/orders/orders.module.ts` (`ORDERS_REPOSITORY`) y `services/api/src/orders/testing/orders-repository.contract.ts` (la opción `replay`), y amplía `services/api/test/orders/typeorm-orders.e2e-spec.ts`.
  - Hace (D6 «Acciones directas»): `create` en una transacción inserta el pedido con `RETURNING number`, `assignNumber(Number(number))`, inserta las líneas (con `reject_reason`) y publica `pullEvents()` con `EventOutbox.publish` y el mismo `manager`. Guarda `idempotency_key` y `request_hash` del `guard`. En esta tarea no busca la clave, no revisa el tope ni consume el código: si `guard.pairLimit` o `guard.cartCode` no son nulos, lanza `new Error('tarea 11.4')`. `findById` lee el pedido con sus líneas, ordenadas por `line_no`; el contrato lo usa para comprobar lo creado, y un id que no es uuid devuelve `null` sin consultar. Los otros cuatro métodos lanzan `new Error('no implementado')` hasta las tareas 11.3 y 11.4. Cada función, de 25 líneas como máximo (`insertOrder`, `insertLines`, `publishEvents`, `loadOrder`).
  - Pruebas: `ordersCreateContract` acepta `{ replay: boolean }` como tercer argumento (por defecto `true`, así el fake sigue corriendo todos sus casos). Con `false` corre solo `createCases` y `eventCases` («crea un pedido RESERVING con número», «dos pedidos seguidos tienen números crecientes» y «guarda order.placed con el cambio») y deja fuera `keyCases` y `replayCases` (búsqueda por clave, repetición y conflicto), que necesitan el paso 1 de D8 y se activan en la tarea 11.4. Aquí se llama con `false`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts` (base levantada); 2) `pnpm --dir services/api test src/orders/testing/in-memory-orders.spec.ts` (el fake sigue corriendo todos los casos); 3) el cierre.
  - Depende de: 11.1, 9.2.

- [x] 11.3 [infrastructure] `modify<T>` y las demás lecturas de pedidos.
  - Archivos: modifica `services/api/src/orders/infrastructure/persistence/typeorm-orders.repository.ts` y amplía `services/api/test/orders/typeorm-orders.e2e-spec.ts`.
  - Hace («Puertos nuevos y firmas»; D6 «Acciones directas» y «Conciliación periódica»):
    - `modify<T>` en una transacción, partido en funciones de 25 líneas como máximo: `SELECT … FOR UPDATE` (sin fila, `OrderNotFoundError`), `fn`, `UPDATE orders` (con `status_since`, y con `updated_at` tomado de `order.updatedAt`, sin poner la hora por su cuenta), `UPDATE order_lines` por línea (`reservation_id`, `reservation_status`, `reject_reason`), publica `pullEvents()` y devuelve `{ order, result }`. Si `fn` lanza, la transacción se deshace y no se guarda ni se publica nada.
    - `findIdByReservationId`: `SELECT order_id FROM order_lines WHERE reservation_id = $1`.
    - `findForReconciliation(afterId, limit)`: `SELECT id FROM orders WHERE status IN ('RESERVING','RESERVED','CONFIRMING') AND ($1::uuid IS NULL OR id > $1) ORDER BY id LIMIT $2`, por la clave primaria (D12: sin índice propio).
    - `findByIdempotencyKey` sigue lanzando `new Error('no implementado')` hasta la tarea 11.4.
  - Pruebas: corre `ordersModifyContract('TypeORM + Postgres', …)`. Sus pedidos se crean con `create` sin tope ni código, que ya funciona desde la tarea 11.2. Por el caso «carrera entre una conciliación y Confirmar pago», la e2e se corre tres veces seguidas antes de commitear.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 11.2, 9.4.

- [x] 11.4 [infrastructure] `create` con candados, tope y consumo del código, y `findByIdempotencyKey`.
  - Archivos: modifica `services/api/src/orders/infrastructure/persistence/typeorm-orders.repository.ts` (`create` y `findByIdempotencyKey`) y amplía `services/api/test/orders/typeorm-orders.e2e-spec.ts`.
  - Hace (D8 «Orden de los pasos en `OrdersRepository.create`»), en la misma transacción y con una función privada por paso, de 25 líneas como máximo:
    1. `SELECT pg_advisory_xact_lock($1, hashtext($2))` con `NS_ORDER_IDEMPOTENCY` y la clave; busca la clave (`SELECT … FROM orders WHERE idempotency_key = $1`); misma huella devuelve `{ order, replayed: true }`, otra lanza `OrderIdempotencyConflictError`. Esa misma búsqueda, sin el candado, implementa en esta tarea `findByIdempotencyKey(key, requestHash)`: `null` sin fila, el pedido con sus líneas con la misma `request_hash` y `OrderIdempotencyConflictError` con otra; los casos de `keyCases` y `replayCases` la usan.
    2. Si `pairLimit` no es nulo: `pg_advisory_xact_lock(NS_ORDER_CUSTOMER, hashtext(customerId))` y `SELECT COALESCE(SUM(l.units), 0)::int FROM order_lines l JOIN orders o ON o.id = l.order_id WHERE o.customer_id = $1 AND o.status IN ('RESERVING','RESERVED','CONFIRMING')`; si con el pedido se pasa, `PairLimitExceededError`.
    3. Si hay código: `UPDATE carts SET consumed_at = $now, order_id = $pedido WHERE code = $1 AND consumed_at IS NULL AND expires_at > $now`; sin filas, lee y lanza `CartCodeConsumedError`, `CartCodeExpiredError` o `CartCodeNotFoundError`.
    4. Inserta el pedido, sus líneas y `order.placed` (tarea 11.2) con un `INSERT` sin `ON CONFLICT`: el candado del paso 1 es el mecanismo, y el índice único de la clave queda solo como red, sin rama propia. Si alguna vez dispara, la transacción se deshace (el código no se gasta) y el error sale como 500.
  - Pruebas: corre `ordersCreateContract` completo (con `replay: true`) y `ordersGuardContract('TypeORM + Postgres', …)` con todos sus casos. Los casos del tope llevan los pedidos a su estado con `modify`, que ya funciona desde la tarea 11.3. Por los casos simultáneos (tres a la vez con tope 2, la misma clave a la vez y dos claves con el mismo código a la vez), la e2e se corre tres veces seguidas antes de commitear.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 11.3, 9.3, 1.4.

- [x] 11.5 [infrastructure] `SqlCatalogPricing`.
  - Archivos: crea `services/api/src/orders/infrastructure/persistence/sql-catalog-pricing.ts`. Modifica `services/api/src/orders/orders.module.ts` (`CATALOG_PRICING`) y amplía `services/api/test/orders/typeorm-orders.e2e-spec.ts`.
  - Hace (D9): una consulta: `SELECT v.id, v.sku, p.name AS product_name, v.size, v.color, v.price_cents, COALESCE(s.on_hand - s.reserved, 0) AS available, (v.active AND ${PUBLISHED}) AS published FROM product_variants v JOIN products p ON p.id = v.product_id JOIN categories c ON c.id = p.category_id LEFT JOIN stock_levels s ON s.variant_id = v.id WHERE v.id = ANY($1::uuid[])`, con `PUBLISHED` de `services/api/src/catalog/infrastructure/persistence/published.sql.ts` y la variante pedida activa. Los ids que no son uuid se descartan antes.
  - Pruebas: corre `catalogPricingContract('SQL + Postgres', …)`; «una consulta por llamada» con `vi.spyOn(dataSource, 'query')` para 1 y 5 variantes.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 11.1, 9.6, 1.5.

- [x] 11.6 [infrastructure] `InventoryOrderReservationsAdapter`.
  - Archivos: crea `services/api/src/orders/infrastructure/inventory/inventory-order-reservations.adapter.ts`. Modifica `services/api/src/orders/orders.module.ts` (`imports: [InventoryModule]`, `ORDER_RESERVATIONS`) y amplía `services/api/test/orders/typeorm-orders.e2e-spec.ts`.
  - Hace (D3): `listByHolder` llama a `ListHolderReservationsUseCase` y convierte a `ReservationSnapshot`; `freezeAll(holderRef, ids, now)` llama a `FreezeHolderReservationsUseCase`. No usa el repositorio de inventario.
  - Pruebas: corre `orderReservationsContract('inventario + Postgres', …)` con reservas sembradas por `insertReservation`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 11.1, 9.5, 6.7.

- [x] 11.7 [infrastructure] `CustomersDirectoryAdapter`.
  - Archivos: crea `services/api/src/orders/infrastructure/customers/customers-directory.adapter.ts`. Modifica `services/api/src/orders/orders.module.ts` (`imports: [CustomersModule]`, `CUSTOMER_DIRECTORY`) y amplía `services/api/test/orders/typeorm-orders.e2e-spec.ts`.
  - Hace (D10): `register` con `RegisterCustomerUseCase`, que traduce `InvalidPhoneNumberError` a `FieldValidationError` en `customer.phone` e `InvalidCustomerNameError` en `customer.name`; `find` con `FindCustomerUseCase`.
  - Pruebas: corre `customerDirectoryContract('clientas + Postgres', …)`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 11.1, 9.5, 7.3.

- [x] 11.8 [infrastructure] `PollingSettleWaiter`, `ORDER_SETTINGS` y el reloj del módulo.
  - Archivos: crea `services/api/src/orders/infrastructure/settle/polling-settle-waiter.ts` y `services/api/src/orders/infrastructure/settle/polling-settle-waiter.spec.ts`. Modifica `services/api/src/orders/orders.module.ts` y amplía `services/api/test/orders/typeorm-orders.e2e-spec.ts`.
  - Hace (D7 «Cómo espera `PollingSettleWaiter`» y «La ayuda de espera `SLEEP`»; D12): inyecta `ORDERS_REPOSITORY`, `CLOCK`, `ORDER_SETTINGS` y `SLEEP`; lee con `findById`; si `settled(status)` o `clock.now() >= inicio + timeoutMs`, devuelve; si no, `sleep(settlePollMs)` y vuelve a leer. `OrdersModule` importa `ClockModule` (que provee `CLOCK` y `SLEEP`) y registra `ORDER_SETTINGS` con `useFactory` desde `ConfigService` (`settlePollMs: 100` fijo; los demás de `ORDER_MAX_PAIRS_PER_CUSTOMER`, `ORDER_SETTLE_WAIT_MS`, `ORDER_RESERVING_TIMEOUT_SECONDS`, `CART_MAX_LINES`, `CART_MAX_UNITS` y `CART_TTL_SECONDS`) y `SETTLE_WAITER`.
  - Pruebas: `polling-settle-waiter.spec.ts` corre `settleWaiterContract` con `InMemoryOrdersRepository`, `FakeClock` y `FakeSleep`; la e2e de pedidos lo corre con `TypeOrmOrdersRepository`.
  - Verifica: 1) `pnpm --dir services/api test src/orders/infrastructure/settle/polling-settle-waiter.spec.ts`; 2) `pnpm --dir services/api test:e2e test/orders/typeorm-orders.e2e-spec.ts` (base levantada); 3) el cierre.
  - Depende de: 11.4, 9.6, 1.3.

- [x] 11.9 [infrastructure] Cableado de `OrdersModule` con sus casos de uso y sus exportaciones.
  - Archivos: modifica `services/api/src/orders/orders.module.ts` y crea `services/api/test/orders/orders-wiring.e2e-spec.ts`.
  - Hace (D1 «Exportaciones de `OrdersModule`»; Ubicación, `orders`): registra `PlaceOrderUseCase`, `ConfirmPaymentUseCase`, `CancelOrderUseCase`, `ReconcileOrderUseCase`, `ReconcileOpenOrdersUseCase`, `GetOrderUseCase`, `GetOrderContactUseCase`, `IssueCartUseCase` y `ReadCartUseCase`, y exporta solo `PlaceOrderUseCase`, `ConfirmPaymentUseCase`, `GetOrderUseCase` y `ReadCartUseCase`.
  - Pruebas: `app.get` resuelve los nueve y todos los tokens de `orders`; `Reflect.getMetadata('exports', OrdersModule)` contiene exactamente esos cuatro casos de uso; con `startApp()`, `ORDER_SETTINGS` es `{ maxPairsPerCustomer: 2, settleWaitMs: 0, settlePollMs: 100, reservingTimeoutSeconds: 120, cartMaxLines: 10, cartMaxUnits: 10, cartTtlSeconds: 86400 }`. Los pedidos los crea la prueba con `app.get(PlaceOrderUseCase)`:
    - OL «Shorter wait per call on create»: con `ORDER_SETTLE_WAIT_MS` 5000 y la cola apagada, `PlaceOrderUseCase` con `maxWaitMs: 0` devuelve `RESERVING` en menos de 1000 ms.
    - OL «Longer wait per call is capped»: con `ORDER_SETTLE_WAIT_MS: '1000'` y `overrides` con un `FakeClock` en `CLOCK` y `fakeSleep.sleep` en `SLEEP`, `maxWaitMs: 60000` devuelve `RESERVING` cuando el reloj marca 1000 ms desde el inicio.
    - OL «Shorter wait per call on confirm»: igual con `ConfirmPaymentUseCase` sobre un pedido `RESERVED`. Los suscriptores todavía no existen (tareas 12.1 y 12.2), así que el pedido se lleva a `RESERVED` así: se crea con `PlaceOrderUseCase`, se inserta su reserva `ACTIVE` con `insertReservation` (titular = id del pedido, línea 1, id = el `reservationId` de la línea) y se llama a `app.get(ReconcileOrderUseCase).execute({ orderId, reservationId: null })`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/orders-wiring.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 11.5, 11.6, 11.7, 11.8, 10.7, 10.9, 10.10, 10.12.

- [x] 11.10 [infrastructure] `OrdersReconciler`.
  - Archivos: crea `services/api/src/orders/infrastructure/queue/orders-reconciler.ts` y `services/api/src/orders/infrastructure/queue/orders-reconciler.spec.ts`. Modifica `services/api/src/orders/orders.module.ts` y amplía `services/api/test/orders/orders-wiring.e2e-spec.ts`.
  - Hace (D6 «Conciliación periódica»; D7 «La ayuda de espera `SLEEP`»), con el patrón de `ReservationSweeper` (tarea 6.3): mismo interruptor y periodo (`RESERVATION_SWEEPER`, `RESERVATION_SWEEP_MS`); `onApplicationBootstrap` síncrono con un `AbortController`, y `onApplicationShutdown` aborta y espera el bucle. `runPass()` llama a `ReconcileOpenOrdersUseCase.execute(cursor)` con el último id guardado en memoria; si la pasada trae 100, guarda `lastId` y no espera; si trae menos, vuelve el cursor a `null` y pide `sleep(RESERVATION_SWEEP_MS, signal)`. Registra con `this.logger.error` cada `failed` y cada `readErrors` (con el id del pedido) y con `this.logger.warn` cada `ignored`. Si la pasada entera lanza, registra y espera el periodo.
  - Pruebas:
    - `orders-reconciler.spec.ts`, con un caso de uso falso y `FakeSleep`: OL «A full pass runs the next one without waiting» (100: sin pausa; 50: una pausa de `RESERVATION_SWEEP_MS`); el cursor avanza y vuelve a `null`; OL «An error does not stop the pass» y OL «Row of an unknown line» en el registro (`vi.spyOn(Logger.prototype, 'error')` y `'warn'`); una pasada que lanza registra y pide la pausa; con `off` no arranca.
    - `orders-wiring.e2e-spec.ts`:
      - SR «Sweep turned off»: `startApp({ env: { RESERVATION_SWEEPER: 'off', RESERVATION_SWEEP_MS: '100', ORDER_RESERVING_TIMEOUT_SECONDS: '5', STOCK_QUEUE_WORKER: 'on', EVENT_DISPATCHER: 'off' } })`; siembra con `insertReservation` una reserva `ACTIVE` con `expires_at` ya pasado y crea con `PlaceOrderUseCase` un pedido `RESERVING` (el despachador apagado no entrega su `order.placed`); espera 7 s reales (plazo del `it`, 15 000 ms). Ningún `EXPIRE` en `stock_commands`, la reserva sigue `ACTIVE` y el pedido sigue `RESERVING`.
      - Con `startApp({ env: { RESERVATION_SWEEPER: 'on', RESERVATION_SWEEP_MS: '100', ORDER_RESERVING_TIMEOUT_SECONDS: '5' } })`, un pedido creado con `PlaceOrderUseCase` y puesto a `status_since = now() - interval '10 seconds'` por SQL queda `EXPIRED` con `RESERVING_TIMEOUT` en menos de 3 s (sondeo cada 100 ms; plazo del `it`, 10 000 ms).
      - «cerrar la app no espera la pausa»: con `RESERVATION_SWEEPER: 'on'` y `RESERVATION_SWEEP_MS: '30000'`, `await app.close()` termina en menos de 2000 ms.
  - Verifica: 1) `pnpm --dir services/api test src/orders/infrastructure/queue/orders-reconciler.spec.ts`; 2) `pnpm --dir services/api test:e2e test/orders/orders-wiring.e2e-spec.ts` (base levantada); 3) el cierre.
  - Depende de: 11.9, 6.3.

## 12. Suscriptores y e2e del pedido

En las e2e de este grupo cada `it` tiene un plazo de 30 000 ms, y la app arranca con los trabajadores apagados salvo que la tarea diga otra cosa.

- [x] 12.1 [infrastructure] `OrderEventReader` y `OrderEventsSubscriber` (inventario).
  - Archivos: crea `services/api/src/inventory/infrastructure/events/order-event.reader.ts`, `services/api/src/inventory/infrastructure/events/order-events.subscriber.ts`, `services/api/src/inventory/infrastructure/events/order-events.subscriber.spec.ts` y `services/api/test/inventory/order-events-subscriber.e2e-spec.ts`. Modifica `services/api/src/inventory/inventory.module.ts` (provider), el comentario de `services/api/src/shared/application/events/event-subscriber.registry.ts` y `services/api/test/inventory/inventory-api.e2e-spec.ts`.
  - Hace (D6 «Suscriptores»; D2 «Encolado»): nombre `inventory.order-events`, registro en el constructor. El lector Zod valida `order.placed`, `order.payment_confirmed`, `order.cancelled`, `order.rejected` y `order.expired`; otros tipos dan `null`. Una llamada a `EnqueueReservationCommandUseCase` por evento: `order.placed` da los `RELEASE` de `release` y después los `RESERVE` de `lines` (con titular = `orderId` y línea); `order.payment_confirmed` da un `SELL` por línea con `orderNumber` y `confirmedBy`, sin titular ni línea (el `SELL` los toma de la fila); los otros tres, los `RELEASE`.
  - Pruebas: `order-events.subscriber.spec.ts`: el lector recibe los payloads reales de las clases de `orders` (`OrderPlaced`, `OrderPaymentConfirmed`, `OrderCancelled`, `OrderRejected`, `OrderExpired`); `RELEASE` antes que `RESERVE`; SR «Unknown event type». `order-events-subscriber.e2e-spec.ts`: SCQ «Reservation command enqueued by the system»; SR «Repeated delivery of an order event»; SR «Unknown event type» en Postgres (con `drainAll`). `inventory-api.e2e-spec.ts`: cambian tres aserciones que cuentan entregas, porque cada evento crea ahora además una entrega por suscriptor de producción (`n = app.get(EventSubscriberRegistry).names().length`): la de la línea 229 (`[1, 2]` pasa a `[1, 2 + n]`) y las de las líneas 288 y 289 (`pending: 2` pasa a `pending: 2 + n`, y `pending: 1` a `pending: 1 + n`); vuelven a correr SE «Applied command» y «Rejected command».
  - Verifica: 1) `pnpm --dir services/api test src/inventory/infrastructure/events/order-events.subscriber.spec.ts`; 2) `pnpm --dir services/api test:e2e test/inventory/order-events-subscriber.e2e-spec.ts` (base levantada); 3) `pnpm --dir services/api test:e2e test/inventory/inventory-api.e2e-spec.ts`; 4) el cierre.
  - Depende de: 6.1, 8.2, 3.1, 0.3.

- [x] 12.2 [infrastructure] `ReservationEventReader` y `ReservationEventsSubscriber` (pedidos).
  - Archivos: crea `services/api/src/orders/infrastructure/events/reservation-event.reader.ts`, `services/api/src/orders/infrastructure/events/reservation-events.subscriber.ts`, `services/api/src/orders/infrastructure/events/reservation-events.subscriber.spec.ts` y `services/api/test/orders/reservation-events-subscriber.e2e-spec.ts`. Modifica `services/api/src/orders/orders.module.ts`. `services/api/test/inventory/inventory-api.e2e-spec.ts` no cambia: sus cuentas de entregas usan `n` (tarea 12.1).
  - Hace (D6 «Suscriptores»): nombre `orders.reservation-events`. El lector Zod reconoce los seis `reservation.*` y da `null` para otros tipos. Del payload solo exige `reservationId` (texto no vacío); `holderRef` puede faltar o venir nulo, y entonces el pedido se busca por la reserva. No exige `lineNo`, `status` ni ningún otro campo: el aviso solo dispara la conciliación y su contenido no se usa (D6 «Las reservas avisan; el pedido lee»). Inventario sigue publicando siempre titular, línea y estado (D2 «Eventos de reserva»). Toma `holderRef` y `reservationId` y llama a `ReconcileOrderUseCase`; si devuelve `null`, `this.logger.warn` con la reserva y termina sin error; si trae `readError`, lo registra con `this.logger.error` y termina sin error; cada fila `ignored` se registra con `this.logger.warn`. Nunca congela.
  - Pruebas: el lector recibe los payloads reales de `ReservationActivated` … `ReservationSaleRejected`; SE «Unknown event type is ignored» (una entrega de `stock.applied` termina sin error y ningún pedido cambia); OL «Notice without an order» (con `vi.spyOn(Logger.prototype, 'warn')`). La e2e: un `reservation.activated` publicado para un pedido `RESERVING` con su reserva `ACTIVE` lo deja `RESERVED` tras `drainAll`; OL «Notice without a holder» (un `reservation.activated` sin `holderRef`, publicado a mano con `EventOutbox`, encuentra el pedido por la reserva).
  - Verifica: 1) `pnpm --dir services/api test src/orders/infrastructure/events/reservation-events.subscriber.spec.ts`; 2) `pnpm --dir services/api test:e2e test/orders/reservation-events-subscriber.e2e-spec.ts` (base levantada); 3) `pnpm --dir services/api test:e2e test/inventory/inventory-api.e2e-spec.ts`; 4) el cierre.
  - Depende de: 11.9, 4.4, 3.1.

- [x] 12.3 [infrastructure] Ayudas de prueba para llevar un pedido a un estado.
  - Archivos: crea `services/api/test/support/orders.ts` y `services/api/test/orders/order-helpers.e2e-spec.ts`.
  - Hace: `placeTestOrder(app, { lines, source?, phone?, key? })` crea un pedido con `PlaceOrderUseCase` (clave aleatoria si no llega) y devuelve su id; `bringOrderTo(app, orderId, status)` lo avanza con los casos de uso, `drainAll` y `expireNow`: `RESERVED` (`drainAll`), `CONFIRMING` (`ConfirmPaymentUseCase` con `maxWaitMs: 0`, sin `drainAll`), `PAID` (`CONFIRMING` y `drainAll`), `EXPIRED` (`RESERVED` y `expireNow` con su reserva, `drainAll`), `CANCELLED` (`CancelOrderUseCase`). Las dos usan la hora de `CLOCK`.
  - Pruebas: `order-helpers.e2e-spec.ts` lleva un pedido a cada uno de los cinco estados y comprueba el estado.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/order-helpers.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 12.1, 12.2, 6.5.

- [x] 12.4 [infrastructure] e2e del pedido por la cola y los avisos: apartar, cancelar y vender.
  - Archivos: crea `services/api/test/orders/order-flow.e2e-spec.ts`.
  - Hace: `startApp()`, `resetCatalog`, `stockedVariant`, `placeTestOrder`, `bringOrderTo` y `drainAll`.
  - Pruebas: OL «Pairs reserved»; OL «Multi-variant cart with stock»; OL «Cancel a reserved order» y SR «Cancelled order releases its pair»; OL «Sale applied» (`PAID` sin motivo de atención, `order.paid`, un movimiento `SALE`); OL «Reservation activated after cancelling»; OL «Shape of order.placed and order.payment_confirmed»; OL «Common fields of every order event» y CR «Order event» (ningún `payload::text` de los eventos del pedido contiene el teléfono, el nombre ni el `recipientName`).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/order-flow.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 12.3.

- [x] 12.5 [infrastructure] e2e del pedido: cierre previo, entregas fuera de orden y motivos del ciclo.
  - Archivos: crea `services/api/test/orders/order-preclose.e2e-spec.ts`.
  - Hace: como 12.4, más `delayDeliveries` y `releaseDeliveries` (tarea 0.4), y un `FakeClock` en `CLOCK` para vencer.
  - Pruebas: SR «Release that arrives before its reservation» provocado (la entrega de `order.placed` a `inventory.order-events` se corre 1 h con `delayDeliveries`, se cancela el pedido y `drainAll`, se devuelve con `releaseDeliveries` y `drainAll`: el `RESERVE` queda `NOT_APPLICABLE` y `reserved` en 0); SR «Reasons and operators of a full cycle» (un pedido creado y pagado, otro `RESERVED` cancelado, y la reserva de un tercero vencida con `expireNow`: motivos y operadores de los cuatro comandos).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/order-preclose.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 12.4, 0.4.

- [x] 12.6 [infrastructure] e2e del pedido: fallos de procesamiento y ventas parciales.
  - Archivos: crea `services/api/test/orders/order-failures.e2e-spec.ts`.
  - Hace: trabajadores apagados, ayudas de 12.3 y, para agotar un comando, `app.get(STOCK_COMMAND_PROCESSING).processNext(throwsFor(variante), futuro)` con un `futuro` que avanza 1 h por vuelta hasta `null`, y `drainAll` para lo demás.
  - Pruebas: OL «Reservation processing failed without payment»; OL «Stock processing failed with a claimed payment»; OL «Partial sale then late payment» (termina `PAID` con dos movimientos `SALE`); OL «Sale that arrives after the sale failure», en el orden del escenario (con el despachador apagado: primero se agota el `SELL` de la línea 2, después se entrega `reservation.sale_rejected`, después se procesa el `SELL` de la línea 1 y al final se entrega `reservation.sold`; se ordenan las entregas con `delayDeliveries` y `releaseDeliveries`): dos `order.attention_required`, `SALE_NOT_APPLIED` y después `SALE_AFTER_CLOSE`; OL «Line already held by a sold reservation» (el aviso `reservation.sold` se pierde con `failingSubscriber('orders.reservation-events')` y `exhaustDeliveries`).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/order-failures.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 12.5, 5.7.

- [x] 12.7 [infrastructure] e2e del pedido: avisos perdidos y conciliación periódica.
  - Archivos: crea `services/api/test/orders/order-lost-notices.e2e-spec.ts`.
  - Hace: `startApp({ overrides: [{ token: CLOCK, useValue: fakeClock }, { token: <suscriptor>, useValue: failingSubscriber(<nombre>) }], beforeInit })` con `exhaustDeliveries` para dejar la entrega en «necesita revisión»; un `describe` por suscriptor reemplazado. La conciliación periódica corre con `app.get(ReconcileOpenOrdersUseCase).execute(null)` y el barrido con `app.get(SweepDueReservationsUseCase).execute()`.
  - Pruebas: OL «Sales applied but the notice was lost»; OL «Reservation command never answered» (el reloj avanza 120 s; después, otro pedido `AGENT` de 2 pares de la misma clienta ya no recibe `PAIR_LIMIT_EXCEEDED`); OL «Sale never requested» (el reloj avanza 15 min y corren el barrido, la cola y la conciliación); OL «The notice content is not used» en Postgres.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/order-lost-notices.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 12.6, 11.10.

- [x] 12.8 [infrastructure] e2e del pedido: acciones que concilian primero y caída tras anotar el pago.
  - Archivos: crea `services/api/test/orders/order-reconcile-first.e2e-spec.ts`.
  - Hace: como 12.7 (`FakeClock`, `failingSubscriber('orders.reservation-events')` y `exhaustDeliveries`).
  - Pruebas: OL «Confirm an order that the same call rejects»; OL «Cancel reconciles first»; OL «Cancel an order that reconciles to paid»; OL «Reserved order with an expired line is reconciled before paying late»; OL «Crash after claiming and nobody confirms again», sin reemplazar suscriptores: un pedido `RESERVED`, `vi.spyOn(app.get(ORDERS_REPOSITORY), 'modify')` deja pasar la primera llamada y hace fallar la segunda (`mockImplementationOnce` sobre la implementación real), `ConfirmPaymentUseCase` rechaza, se restaura el espía, el reloj pasa el fin del congelamiento (901 s), y corren el barrido, `drainAll` y `ReconcileOpenOrdersUseCase.execute(null)`: el pedido queda `EXPIRED` con `TTL` y `EXPIRED_WITH_PAYMENT`, y existe su `order.attention_required`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/order-reconcile-first.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 12.7.

- [x] 12.9 [infrastructure] e2e del pedido: vencimientos y pago tardío con el reloj inyectado.
  - Archivos: crea `services/api/test/orders/order-expiry.e2e-spec.ts`.
  - Hace (D4, última frase de «Peor caso y pruebas de la puerta»: las pruebas que vencen un pedido ya apartado usan el reloj inyectado): `startApp({ overrides: [{ token: CLOCK, useValue: fakeClock }] })`, trabajadores apagados y barrido apagado; el vencimiento se provoca adelantando `fakeClock` y llamando a `app.get(SweepDueReservationsUseCase).execute()` y `drainAll`, o con `expireNow`. Plazo de 10 000 ms por `it`.
  - Pruebas: OL «Reservation expires» (el `RESERVE` de la línea 1 se procesa con una llamada a `ProcessNextStockCommandUseCase.execute()`, el reloj avanza 60 s, se termina con `drainAll`, y después el reloj avanza hasta el vencimiento de la línea 1 y no el de la 2); OL «Reservation expires with a claimed payment»; OL «Expired order keeps its reason and releases»; OL «Sale not applied» (tras confirmar, la entrega de `order.payment_confirmed` a `inventory.order-events` se corre 1 h con `delayDeliveries`; el reloj pasa el fin del congelamiento, corren el barrido y `drainAll`); OL «Reserved order whose reservation cannot be frozen» (reloj pasado el vencimiento, sin barrer); OL «Own reservation does not block the late payment» y SR «Release before reserve in a late payment»; OL «Release of a new attempt»; OL «Reason cleared by a new attempt» (sin `drainAll` tras confirmar).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/order-expiry.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 12.8.

## 13. Rutas

En este grupo, `controlador de pedidos` es `services/api/src/orders/infrastructure/http/orders.controller.ts`, `controlador de carritos` es `services/api/src/orders/infrastructure/http/carts.controller.ts` y el módulo de pedidos es `services/api/src/orders/orders.module.ts`. Las e2e arrancan con `startApp()` y `seedTokens`, con los trabajadores apagados y `drainAll`, salvo que la tarea diga otra cosa.

- [x] 13.1 [shared] Un solo `ThrottlingModule` con los throttlers `login` y `cart-issue`.
  - Archivos: crea `services/api/src/shared/infrastructure/http/throttling.module.ts`, `services/api/src/orders/infrastructure/http/cart-issue-throttler.guard.ts`, `services/api/src/shared/infrastructure/http/throttling.spec.ts` y `services/api/test/shared/throttling.e2e-spec.ts`. Modifica los usuarios del throttler de hoy (D9, «Usuarios de lo que cambia»): `services/api/src/identity/identity.module.ts` (quita `ThrottlerModule.forRoot(LOGIN_THROTTLER)`, línea 43, y su import), `services/api/src/identity/infrastructure/http/login-throttler.guard.ts` (las constantes `LOGIN_ATTEMPTS_LIMIT`, `LOGIN_ATTEMPTS_WINDOW_MS` y `LOGIN_THROTTLER` pasan a `throttling.module.ts`, y el guard sobrescribe `handleRequest`) y `services/api/src/identity/infrastructure/http/auth.controller.ts` (sigue usando `LoginThrottlerGuard`; solo cambia su import si se mueve). Modifica `services/api/src/app.module.ts` (importa `ThrottlingModule`).
  - Hace (D9 «Límite por IP»): la clase `ThrottlingModule` registra `ThrottlerModule.forRootAsync` con `inject: [ConfigService]` y `[{ name: 'login', ttl: LOGIN_ATTEMPTS_WINDOW_MS, limit: LOGIN_ATTEMPTS_LIMIT }, { name: 'cart-issue', ttl: CART_ISSUE_WINDOW_SECONDS * 1000, limit: CART_ISSUE_LIMIT }]`. `@nestjs/throttler` 6.7.1 cuenta todos los throttlers registrados en cada guard (`throttler.guard.js:76-106`), así que cada guard sobrescribe `protected handleRequest(requestProps)` y devuelve `true` sin llamar a `super` si `requestProps.throttler.name` no es el suyo. `CartIssueThrottlerGuard.getTracker` devuelve `cart:<request.ip>`.
  - Pruebas: `throttling.spec.ts`: cada guard ignora el throttler del otro nombre y cuenta el suyo. `throttling.e2e-spec.ts` con `startApp({ env: { CART_ISSUE_LIMIT: '1' } })`: 5 inicios de sesión fallidos con el mismo correo dan 401 y el sexto 429 (el límite de inicio de sesión no cambia).
  - Verifica: 1) `pnpm --dir services/api test src/shared/infrastructure/http/throttling.spec.ts`; 2) `pnpm --dir services/api test:e2e test/shared/throttling.e2e-spec.ts` (base levantada); 3) `pnpm --dir services/api test:e2e test/identity/auth-login.e2e-spec.ts`; 4) el cierre.
  - Depende de: 1.1, 0.2.

- [x] 13.2 [infrastructure] `POST /public/carts`: emisión y validación.
  - Archivos: crea `services/api/src/orders/infrastructure/http/carts.dto.ts`, `services/api/src/orders/infrastructure/http/public-carts.controller.ts` y `services/api/test/orders/carts-issue-api.e2e-spec.ts`. Modifica `services/api/src/orders/orders.module.ts`.
  - Hace (D9; D11 «400 o 422»): `@Public()`, `@UseGuards(CartIssueThrottlerGuard)`, 201 `{ code, expiresAt }`. El esquema Zod valida solo forma (`lines` lista de objetos con `variantId` texto y `units` entero; `ref` texto opcional) y descarta un `price`; un fallo de forma responde 400. Los 422 salen de `IssueCartUseCase`.
  - Pruebas: CC «Cart issued»; CC «Altered price ignored» en la emisión (el carrito guardado no tiene precio); CC «Empty cart»; CC «Unpublished variant»; CC «Variant of an inactive category»; CC «Inactive variant of a published product»; CC «Unknown variant»; CC «Cart too large»; CC «Zero units and repeated variant»; CC «Invalid ref» (422 y ningún carrito en cada uno); CC «Cart body with the wrong shape» (`lines` texto: 400 y ningún código); CC «Purge on issue».
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/carts-issue-api.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 13.1, 11.9, 1.2.

- [x] 13.3 [infrastructure] `POST /public/carts`: límite por IP.
  - Archivos: crea `services/api/test/orders/carts-limit-api.e2e-spec.ts`.
  - Hace (D9 «Límite por IP» e «IP de la clienta»): una app por configuración, con `startApp({ env: { CART_ISSUE_LIMIT: … } })`; la IP de la clienta se simula con `X-Forwarded-For` desde la misma máquina (supertest), que con `TRUST_PROXY` por defecto (`loopback`) es de confianza.
  - Pruebas: CC «Limit reached» (`CART_ISSUE_LIMIT: '2'`: la tercera emisión con `X-Forwarded-For: 203.0.113.7` recibe 429 y no crea carrito, y una con `203.0.113.8` emite); CC «Client IP behind the shop server» (`CART_ISSUE_LIMIT: '1'`: A, B y otra vez A dan 201, 201 y 429); CC «Login does not use the cart quota» (`CART_ISSUE_LIMIT: '2'`: 5 inicios de sesión fallidos desde la misma IP y después 2 carritos con 201); CC «Login limit unchanged» (`CART_ISSUE_LIMIT: '1'`: se agota la emisión, 6 inicios de sesión fallidos con el mismo correo y el sexto recibe 429, y un inicio correcto con otro correo entra).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/carts-limit-api.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 13.2.

- [x] 13.4 [infrastructure] `GET /carts/:code`.
  - Archivos: crea `services/api/src/orders/infrastructure/http/carts.controller.ts` y `services/api/test/orders/carts-read-api.e2e-spec.ts`. Amplía `services/api/src/orders/infrastructure/http/carts.dto.ts` y modifica `services/api/src/orders/orders.module.ts`.
  - Hace (D9; D11): `ATENCION` y `GERENTE`; 200 con el resultado de `ReadCartUseCase`.
  - Pruebas: CC «Read twice before reserving» (después crea el pedido con `PlaceOrderUseCase`); CC «Line details»; CC «Availability changes between reads»; CC «Unknown code»; CC «Consumed code tells its order»; CC «Expired code (al leer)» (`expires_at` al pasado por SQL); CC «Ambiguous letters»; CC «Dispatch cannot read a code»; CC «Reading a code without a session»; CC «Altered price ignored» en la lectura.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/carts-read-api.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 13.3.

- [x] 13.5 [infrastructure] `POST /orders`: forma y errores por campo.
  - Archivos: crea `services/api/src/orders/infrastructure/http/orders.dto.ts`, `services/api/src/orders/infrastructure/http/orders.controller.ts` y `services/api/test/orders/orders-create-validation-api.e2e-spec.ts`. Modifica `services/api/src/orders/orders.module.ts`.
  - Hace (D7 «HTTP»; D11 «400 o 422» y la forma de la respuesta): `ATENCION` y `GERENTE`; cabecera `Idempotency-Key` (sin ella, el caso de uso da 422); Zod solo forma (400); `source: 'STAFF'`, `createdBy` = id del usuario. El código sale del resultado: con `replayed: false`, 201 si el pedido está estable y 202 si sigue `RESERVING`; con `replayed: true`, 200 si está estable y 202 si sigue en tránsito (D7). El cuerpo es el `OrderResult` más `contact`, con lo que devuelve `GetOrderContactUseCase` (`{ customerPhone, customerName, recipientName }`; D7 «Quién corre y quién espera»).
  - Pruebas: OL «Field errors» (los diez casos por HTTP); OL «Body with the wrong shape»; OL «Missing key»; OL «Invalid key format»; OL «Repeated variant in the lines»; OL «Unavailable variant in the lines»; OL «Unknown variant in the lines»; OL «Invalid ref on create»; OL «Order from lines» (202, con la cola apagada); OL «Direct ref without a cart»; OL «Error bodies» en la parte de crear (0 unidades en la primera línea: 422 con `error` `FIELD_VALIDATION` e `issues` con un elemento cuyo `field` es `lines[0].units`).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/orders-create-validation-api.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 13.4.

- [x] 13.6 [infrastructure] `POST /orders`: clave de idempotencia y código del carrito.
  - Archivos: crea `services/api/test/orders/orders-create-api.e2e-spec.ts`.
  - Hace: usa la ruta de la tarea 13.5.
  - Pruebas: OL «Retry with the same key»; OL «Retry while the order is still in transit»; OL «Sequential retry after the cart code was consumed»; OL «Same lines in another order»; OL «Same key, different content»; OL «Same key at the same time with the same cart code»; OL «Variant unpublished after the cart was issued»; OL «Customer not registered when the cart code is refused»; OL «Both refs»; CC «Consumed code rejected»; CC «Two orders with the same code at once»; CC «Expired code (al crear)» (por SQL); CC «Unknown code on create»; CC «Code spent by a rejected order».
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/orders-create-api.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 13.5.

- [x] 13.7 [infrastructure] `GET /orders/:id`.
  - Archivos: amplía `services/api/src/orders/infrastructure/http/orders.controller.ts` y crea `services/api/test/orders/orders-read-api.e2e-spec.ts`.
  - Hace (D11): `ATENCION`, `GERENTE` y `DESPACHO`; si quien consulta no tiene `ATENCION` ni `GERENTE`, `GetOrderUseCase` con `onlyPaid: true`. 200 con el pedido y `contact`; 404 `ORDER_NOT_FOUND`.
  - Pruebas: OL «Dispatch reads a paid order»; OL «Dispatch reads an unpaid order»; OL «Staff route shows the contact»; OL «Frozen reservation on an active line»; OL «Shape of a reserved order» (todos los campos de D11, con `createdBy`, las dos líneas `ACTIVE` con su reserva `ACTIVE` y su vencimiento, el total, intento 1 y los seis campos de pago y motivos nulos); OL «Error bodies» en la parte de consultar (404 con `error` `ORDER_NOT_FOUND`).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/orders-read-api.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 13.6.

- [x] 13.8 [infrastructure] `POST /orders/:id/confirm-payment` y `POST /orders/:id/cancel`.
  - Archivos: amplía `services/api/src/orders/infrastructure/http/orders.controller.ts` y crea `services/api/test/orders/orders-payment-api.e2e-spec.ts`.
  - Hace (D7 «HTTP»; D11): `ATENCION` y `GERENTE`; confirmar responde 200 con el pedido estable o 202 si sigue `RESERVING` o `CONFIRMING`; cancelar, 200; 404 y 409 según D11. Una lectura de reservas que falla sale como 500 sin cambiar nada (D6 «Acciones de una persona»).
  - Pruebas: OL «Confirmation that runs out of wait»; OL «Confirm twice»; OL «Confirm a closed order»; OL «Confirming a reserving order answers 202»; OL «Confirm while still reserving»; OL «Cancel twice»; OL «Cancel a paid order»; OL «Cancel a confirming order»; OL «Cancel a rejected order»; OL «Unknown order id»; OL «Order id that is not a uuid» por HTTP (consultar, confirmar y cancelar con `abc` responden 404 `ORDER_NOT_FOUND`); OL «Roles per route» (las cinco llamadas del escenario, sin sesión y con Despacho, y ninguna llamada rechazada cambia nada); OL «Error bodies» en la parte de cancelar un `PAID` (409 con `error` `ORDER_TRANSITION_CONFLICT`); OL «Confirm and cancel when the reservation read fails» por HTTP (`vi.spyOn(app.get(ListHolderReservationsUseCase), 'execute').mockRejectedValue(new Error('lectura'))`: confirmar y cancelar responden 500, el pedido sigue `RESERVED` sin pago y no se publica ningún evento); WS «Attention confirms a payment»; MT «Sale of a reserved pair with the type inactive».
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/orders-payment-api.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 13.7.

- [x] 13.9 [infrastructure] Respuesta en la misma petición con los trabajadores encendidos.
  - Archivos: crea `services/api/test/orders/orders-settle.e2e-spec.ts`.
  - Hace (D7): `startApp({ env: { STOCK_QUEUE_WORKER: 'on', EVENT_DISPATCHER: 'on', ORDER_SETTLE_WAIT_MS: '5000' } })`, `beforeAll` de 30 000 ms y 30 000 ms por `it`.
  - Pruebas: OL «Pair reserved within the wait»; OL «Rejected order in the body»; OL «Staff order is not capped» (201 con 3 reservas `ACTIVE`); OL «Late payment answered in the body»; OL «Confirmation ending expired answers 200»; OL «Confirm a confirming order» (en un `describe` con `ORDER_SETTLE_WAIT_MS: '5000'` y los trabajadores apagados: la primera confirmación se hace con `app.get(ConfirmPaymentUseCase).execute({ …, maxWaitMs: 0 })`, que no espera y deja el pedido `CONFIRMING`; la segunda, por HTTP, con `drainAll` lanzado 200 ms después, responde 200 `PAID` con un solo `SELL`); OL «Wait runs out» (en un `describe` con `ORDER_SETTLE_WAIT_MS: '0'` y la cola detenida).
  - Verifica: 1) `pnpm --dir services/api test:e2e test/orders/orders-settle.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 13.8, 6.5.

## 14. Puerta de salida del Bloque 1

Una tarea por punto de la puerta de `openspec/ROADMAP.md` («Bloque 1 — Puerta de salida»), más la latencia de D7. Todas son e2e contra Postgres, en `services/api/test/gate/`, y corren en serie. Cada una empieza con `resetCatalog` y `seedTokens` o `resetDatabase`, y su afirmación medible puede fallar. Todo `POST /orders` y toda llamada a `PlaceOrderUseCase` lleva su clave de idempotencia, que es obligatoria (D8).

- [x] 14.1 [infrastructure] Puerta: 50 reservas simultáneas del último par.
  - Archivos: crea `services/api/test/gate/last-pair.e2e-spec.ts`.
  - Hace: `startApp()` con los trabajadores apagados. El `it` tiene un plazo de 60 000 ms.
    - Siembra `stockedVariant(app, 1)`.
    - Crea 50 pedidos `STAFF` de 1 par a la vez (`Promise.all` de `PlaceOrderUseCase`), con 50 teléfonos distintos (50 titulares).
    - Entrega los `order.placed` con `dispatchOnce()` hasta que devuelva `false`.
    - Procesa la cola con una ayuda local `processConcurrently(app, loops: number, onStep: () => Promise<void>)`, que corre 5 bucles a la vez de `ProcessNextStockCommandUseCase.execute()` hasta `null` y llama a `onStep` después de cada paso; `onStep` lee `SELECT on_hand - reserved AS available FROM stock_levels WHERE variant_id = $1` y guarda el mínimo.
    - Termina con `drainAll`.
  - Pruebas: SR «Last pair under contention» y el punto de la puerta: exactamente 1 pedido `RESERVED` y 49 `REJECTED` con `rejectReason` `INSUFFICIENT_STOCK`; `on_hand` 1 y `reserved` 1; el mínimo de `available` observado es 0 o más, y el `availableAfter` de cada evento `reservation.*` en `domain_events` también.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/gate/last-pair.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 13.9, 12.3.

- [x] 14.2 [infrastructure] Puerta: una reserva vencida devuelve el par en 60 s o menos, con el barrido en su periodo máximo.
  - Archivos: crea `services/api/test/gate/expiry-60s.e2e-spec.ts`.
  - Hace (D4 «Peor caso y pruebas de la puerta»): arranca con `startApp({ env: { STOCK_QUEUE_WORKER: 'on', EVENT_DISPATCHER: 'on', RESERVATION_SWEEPER: 'on', RESERVATION_SWEEP_MS: '30000', RESERVATION_TTL_SECONDS: '6', ORDER_RESERVING_TIMEOUT_SECONDS: '5', ORDER_SETTLE_WAIT_MS: '5000' } })`, con `beforeAll` de 30 000 ms y un plazo de 90 000 ms en el `it`. El `afterAll` cierra la app sin esperar la pausa del barrido (tarea 6.3).
    - Siembra `stockedVariant(app, 1)` y crea un pedido de 1 par con `POST /orders`, que responde 201 `RESERVED` con el `expiresAt` de su línea (con 6 s de TTL, la reserva queda `ACTIVE` mucho antes de vencer).
    - Sondea cada 250 ms `on_hand - reserved` hasta que vuelva a 1.
  - Pruebas: SR «Expired reservation returns the pair» y el punto de la puerta: el momento en que el disponible volvió a 1, menos `expiresAt`, es de 60 000 ms o menos.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/gate/expiry-60s.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 14.1.

- [x] 14.3 [infrastructure] Puerta: tercer par simultáneo del mismo teléfono y carrito entero o nada.
  - Archivos: crea `services/api/test/gate/pair-limit-whole-cart.e2e-spec.ts`.
  - Hace: `startApp()` con `drainAll`. Llama al caso de uso con origen `AGENT` contra Postgres (D8: `POST /orders` crea pedidos `STAFF`).
  - Pruebas:
    - OL «Third simultaneous pair from the same phone»: tres `PlaceOrderUseCase` `AGENT` de 1 par a la vez, con el mismo teléfono. Exactamente 2 se crean y 1 recibe `PairLimitExceededError`. Tras `drainAll` hay 2 pedidos y 2 `RESERVE` en `stock_commands`, y ninguna reserva del tercero.
    - OL «Cart over the limit by itself» (`AGENT` con 3 pares).
    - OL «Staff orders count for the cap»: con un pedido `STAFF` `RESERVED` de 2 pares, el caso de uso con origen `AGENT` y 1 par recibe `PairLimitExceededError`.
    - OL «Closed orders do not count»: con pedidos de la clienta `PAID`, `EXPIRED` y `CANCELLED` de 2 pares cada uno (con `bringOrderTo`), el caso de uso `AGENT` con 2 pares crea el pedido.
    - CC «Order refused by the pair limit» (el código sigue vigente: `ReadCartUseCase` da `VALID`).
    - OL «Customer kept when the order is refused by the cap».
    - OL «Multi-variant cart with one sold out»: 3 variantes, una con 0. Tras `drainAll`, el pedido queda `REJECTED` con `INSUFFICIENT_STOCK` y `reserved` es 0 en las tres.
    - OL «Multi-variant cart with stock»: `RESERVED` con 3 reservas `ACTIVE`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/gate/pair-limit-whole-cart.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 14.2.

- [x] 14.4 [infrastructure] Puerta: código consumido, dos lecturas y precio alterado.
  - Archivos: crea `services/api/test/gate/cart-code.e2e-spec.ts`.
  - Hace: todo por HTTP: `POST /public/carts`, `GET /carts/:code` y `POST /orders`, más `drainAll`.
  - Pruebas:
    - CC «Read twice before reserving»: dos `GET` devuelven las mismas líneas y el pedido creado con el código tiene esas líneas.
    - CC «Consumed code rejected»: un segundo `POST /orders` con el código, y otra clave, responde 409 `CART_CODE_CONSUMED`.
    - CC «Altered price ignored»: un carrito emitido con `price: 100` en la línea muestra en `GET` el `priceCents` real, y la línea del pedido guarda ese precio.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/gate/cart-code.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 14.3.

- [x] 14.5 [infrastructure] Puerta: confirmar dos veces deja un solo pago y descuenta una sola vez.
  - Archivos: crea `services/api/test/gate/confirm-twice.e2e-spec.ts`.
  - Hace: por HTTP y con `drainAll`.
  - Pruebas: OL «Confirm twice», en dos variantes:
    - seguidas: confirmar, `drainAll`, confirmar y `drainAll`; hay un solo `paidAt` y un solo `order.paid` del pedido en `domain_events`;
    - a la vez (OL «Confirm twice at the same time»): `Promise.all` de dos `POST /orders/:id/confirm-payment`, uno de Atención y otro de Gerente, y `drainAll`; además de lo de abajo, hay un solo `paidAt` y un solo `order.paid` del pedido en `domain_events`.
    - En las dos, el pedido queda `PAID` con un solo `paymentClaimedAt`, hay un solo `order.payment_confirmed`, existe exactamente un movimiento con `type_code = 'SALE'` de esa variante, `on_hand` bajó en 1 y hay un solo `SELL` en `stock_commands`.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/gate/confirm-twice.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 14.4.

- [x] 14.6 [infrastructure] Puerta: pago tardío con el par libre y sin él.
  - Archivos: crea `services/api/test/gate/late-payment.e2e-spec.ts`.
  - Hace: por HTTP, con `expireNow` y `drainAll`.
  - Pruebas:
    - OL «Late payment with the pair free»: un pedido vencido con `expireNow`; confirmar y `drainAll` lo dejan `RESERVED` en el intento 2, sin `expireReason` y con `PAYMENT_TO_CONFIRM`, y en `domain_events` hay un `order.reserved` y un `order.attention_required` con `PAYMENT_TO_CONFIRM`; confirmar otra vez y `drainAll` lo dejan `PAID`.
    - OL «Late payment is not capped»: una clienta con 2 pares en pedidos `RESERVED` y otro pedido suyo vencido con `expireNow`; confirmar el pago tardío y `drainAll` lo dejan `RESERVED` con una reserva `ACTIVE` nueva, y la clienta tiene 3 pares apartados.
    - OL «Late payment without stock»:
      - el pedido A vence con `expireNow`;
      - el pedido B toma el último par y se paga hasta `PAID`;
      - confirmar A y `drainAll` lo dejan `EXPIRED` con `LATE_PAYMENT_NO_STOCK` como motivo de vencimiento y de atención, y existe un `order.attention_required` de A con ese motivo en `domain_events`;
      - `on_hand - reserved` es 0 o más después de cada paso, y vale exactamente 0 al final, tras vaciar la cola.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/gate/late-payment.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 14.5.

- [x] 14.7 [infrastructure] Puerta: el 100 % de los pedidos creados desde un carrito con `ref` lo conservan.
  - Archivos: crea `services/api/test/gate/ref-kept.e2e-spec.ts`.
  - Hace: emite 10 carritos con `POST /public/carts`, con `ref` `live-a` a `live-j`, y crea un pedido con cada código por `POST /orders`. La muestra son los 10 pedidos que pide OL «Ref from the cart».
  - Pruebas: OL «Ref from the cart»: `SELECT count(*) FROM orders o JOIN carts c ON c.order_id = o.id WHERE o.ref = c.ref` es 10, y cada respuesta lleva el `ref` de su carrito.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/gate/ref-kept.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 14.6.

- [x] 14.8 [infrastructure] Latencia: 20 pedidos seguidos con un p95 de 2000 ms o menos.
  - Archivos: crea `services/api/test/gate/latency.e2e-spec.ts`.
  - Hace (D7 «Latencia con umbral»): arranca con `startApp({ env: { STOCK_QUEUE_WORKER: 'on', EVENT_DISPATCHER: 'on', ORDER_SETTLE_WAIT_MS: '5000' } })`, sin tocar `STOCK_QUEUE_POLL_MS` ni `EVENT_DISPATCH_POLL_MS` (variables que ya existen en `env.schema.ts`, con 200 y 500 por defecto), `beforeAll` de 30 000 ms y un plazo de 60 000 ms en el `it`. Siembra `stockedVariant(app, 20)` y hace 20 `POST /orders` de 1 par, uno tras otro, con 20 teléfonos, midiendo cada duración con `performance.now()`.
  - Pruebas: OL «Latency threshold»: los 20 responden 201. Con las duraciones ordenadas, `p95 = duraciones[Math.ceil(0.95 * 20) - 1]`, y `expect(p95).toBeLessThanOrEqual(2000)`. La prueba escribe el p95 con `console.info` para el informe.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/gate/latency.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 14.7.

- [x] 14.9 [infrastructure] Puerta: una prueba de contrato por puerto nuevo, en los dos lados.
  - Archivos: ninguno. Si falta una suite, la tarea se para y lo informa con el nombre del contrato: la suite falta en la tarea que debía crearla.
  - Hace: comprueba que cada contrato de la tabla «Pruebas de contrato por puerto» corre contra su fake (en un `*.spec.ts`) y contra su implementación real (en un `*.e2e-spec.ts`). El reloj no toca Postgres y corre sus dos lados en `services/api/src/shared/testing/clock.spec.ts`.
  - Pruebas: OL «Contract suites run on both sides», menos `pnpm check:full`, que lo corre la tarea 15.7.
  - Verifica, en este orden:
    1. `cd services/api && for c in stockReservationsRepositoryContract reservationCommandsRepositoryContract stockCommandProcessingContract reservationProcessingContract ordersCreateContract ordersGuardContract ordersModifyContract cartsRepositoryContract customersRepositoryContract orderReservationsContract customerDirectoryContract catalogPricingContract settleWaiterContract; do grep -rlq --include='*.spec.ts' "$c(" src || { echo "falta el fake: $c"; exit 1; }; grep -rlq --include='*.e2e-spec.ts' "$c(" test || { echo "falta Postgres: $c"; exit 1; }; done && grep -q "clockContract(" src/shared/testing/clock.spec.ts`. Termina con código 0 solo si están todas.
    2. `pnpm --dir services/api test:e2e` (base levantada), la suite e2e completa, que incluye `test/gate/`.
    3. El cierre (sin cambios que confirmar salvo la casilla).
  - Depende de: 14.8.

## 15. Documentación y cierre

- [x] 15.1 [documentación] `services/api/ARCHITECTURE.md`: patrón de reservas y pedidos y vuelta atrás.
  - Archivos: modifica `services/api/ARCHITECTURE.md`. Agrega la sección «## 18. Patrón: reservas y pedidos (contextos `inventory`, `orders` y `customers`)». En §17, la viñeta «Suscriptores» cambia «En este change no hay ninguno en producción» por los dos suscriptores y el registro en `onModuleInit`. En §12, la viñeta «Estados» suma los motivos `NOT_APPLICABLE`, `NOT_DUE` y `LINE_ALREADY_HELD`.
  - Hace: la sección 18, en viñetas cortas como §17, una por cada punto:
    1. la cola que decide también reservas (D2);
    2. la máquina de la reserva (D5);
    3. la máquina del pedido (D6);
    4. congelar al confirmar (D3);
    5. el barrido y las generaciones de `EXPIRE` (D4);
    6. la conciliación por estado real (`reconcile`, su tabla y la conciliación periódica) (D6);
    7. la respuesta en la misma petición (D7);
    8. el tope, la idempotencia y los candados (D8);
    9. el código del carrito y el límite por IP (D9);
    10. las clientas (D10);
    11. la tabla de puertos con su implementación y su fake;
    12. el soporte de pruebas (`startApp({ env, overrides, beforeInit })`, `drainAll`, `expireNow`, `failingSubscriber`, `bringOrderTo`, `FakeSleep` y `SLEEP`);
    13. la vuelta atrás del plan de migración de `design.md`, con sus cuatro pasos en orden y sus dos sentencias: la consulta de pendientes por tipo (`SELECT count(*) FROM stock_commands WHERE status = 'PENDING' AND type IN ('RESERVE','RELEASE','EXPIRE','SELL')`) y el cierre de las reservas vivas en una transacción (`UPDATE stock_levels` restando de `reserved` la suma de unidades de las `ACTIVE` y `FROZEN` de cada variante, y `UPDATE stock_reservations SET status = 'RELEASED', resolved_at = now() WHERE status IN ('ACTIVE','FROZEN')`).
  - Pruebas: sin prueba de código: es documentación y la comprueban los comandos de «Verifica».
  - Verifica: 1) `test $(awk '/^## 18\./{f=1;next} /^## /{f=0} f' services/api/ARCHITECTURE.md | grep -c '^- ') -ge 13` (la sección tiene al menos 13 viñetas); 2) `for n in ReservationPolicy ReservationCommandHandler StockReservationsRepository ReservationCommandsRepository OrdersRepository CartsRepository CustomersRepository OrderReservationsPort CustomerDirectoryPort CatalogPricingPort SettleWaiterPort ClockPort ReservationSweeper OrdersReconciler ReconcileOrderUseCase FreezeHolderReservationsUseCase ListHolderReservationsUseCase SLEEP reconcileWithoutRead PAYMENT_ON_CLOSED_ORDER expire_retry_at expireKey OrderEventsSubscriber ReservationEventsSubscriber configureHttp ThrottlingModule advisory-locks drainAll "status = 'PENDING' AND type IN"; do awk '/^## 18\./{f=1;next} /^## /{f=0} f' services/api/ARCHITECTURE.md | grep -qF "$n" || { echo "falta $n"; exit 1; }; done`; 3) `grep -c "no hay ninguno en producción" services/api/ARCHITECTURE.md` da 0; 4) el cierre.
  - Depende de: 14.9.

- [x] 15.2 [documentación] `docs/database.dbml`: las tablas y columnas nuevas, con una prueba que las compara con la base.
  - Archivos: modifica `docs/database.dbml` (en `Table stock_commands`: `type_code` sin `not null`, `reservation_id`, `holder_ref` y `line_no`, y los tipos nuevos en la nota de `type`; tablas nuevas `stock_reservations`, `customers`, `orders`, `order_lines` y `carts`, con sus `Ref`). Crea `services/api/test/docs/dbml.e2e-spec.ts`.
  - Hace (D12, último párrafo): la e2e lee `docs/database.dbml` (`join(process.cwd(), '..', '..', 'docs', 'database.dbml')`), toma de cada bloque `Table <nombre> {` hasta su `}` el primer identificador de cada línea de columna, saltando las líneas vacías, las que empiezan con `Note:` o `//`, y el bloque `Indexes {` completo hasta su `}` (cuenta llaves), y para `stock_commands`, `stock_reservations`, `customers`, `orders`, `order_lines` y `carts` compara ese conjunto con `SELECT column_name FROM information_schema.columns WHERE table_name = $1`.
  - Pruebas: `services/api/test/docs/dbml.e2e-spec.ts`, descrita en «Hace»: falla si una columna de la base no está en el archivo o al revés.
  - Verifica: 1) `pnpm --dir services/api test:e2e test/docs/dbml.e2e-spec.ts` (base levantada); 2) el cierre.
  - Depende de: 14.9.

- [x] 15.3 [documentación] `openspec/ROADMAP.md`: diferencias con el roadmap y avance del bloque 1.
  - Archivos: modifica `openspec/ROADMAP.md`, secciones «### Reservas», «### Código del carrito» y la tabla de «## Avance».
  - Hace: aplica cada fila de la tabla «Diferencias con el roadmap» de `design.md` (doce filas):
    - En «Reservas»:
      - la viñeta «El pedido tiene cuatro estados…» pasa a decir que el pedido tiene siete estados (`RESERVING`, `RESERVED`, `CONFIRMING`, `PAID`, `CANCELLED`, `EXPIRED` y `REJECTED`), con los cuatro del roadmap como estables, y por qué;
      - la viñeta de «La cola de stock que existe…» dice que reservar es un comando de la cola en el carril de la variante, con la respuesta en la misma petición;
      - el tope de 2 pares vale solo para pedidos del agente;
      - congelar a mano y la prórroga pasan a `admin-orders-crm` (bloque 4);
      - «Confirmar pago» congela las reservas 15 minutos mientras se aplica la venta;
      - crear y confirmar esperan hasta 5 s y, si la espera se agota, responden 202 con el pedido en tránsito;
      - se puede cancelar también un pedido `RESERVING` o `EXPIRED`;
      - un pedido `EXPIRED` puede llegar a `PAID` si todas sus líneas quedan vendidas (no ocurre por las rutas);
      - el pago tardío aparta solo las líneas no vendidas y deja el aviso `PAYMENT_TO_CONFIRM`.
    - En «Código del carrito»: los carritos vencidos se purgan hasta 100 al emitir cada carrito, sin temporizador propio; el código se consume al crear el pedido, aunque luego quede `REJECTED`; el botón de la demo queda fuera de este change.
    - En «Avance», la fila del bloque 1 pasa a: `Change \`orders-reservations\` aplicado el <fecha del commit>; puerta de salida pasada. Falta archivarlo`.
  - Pruebas: sin prueba de código: es documentación y la comprueban los comandos de «Verifica».
  - Verifica: 1) `grep -c "El pedido tiene cuatro estados" openspec/ROADMAP.md` da 0; 2) `grep -q "siete estados" openspec/ROADMAP.md && grep -q "se consume al crear el pedido" openspec/ROADMAP.md && grep -q "202" openspec/ROADMAP.md && grep -q "sin temporizador" openspec/ROADMAP.md && grep -q "orders-reservations\` aplicado" openspec/ROADMAP.md`; 3) `openspec validate --all`; 4) el cierre.
  - Depende de: 14.9.

- [x] 15.4 [documentación] `README.md`: «Estado actual».
  - Archivos: modifica `README.md`, sección «## Estado actual».
  - Hace (D12, último párrafo): el párrafo de la API suma reservas por la cola de stock, pedidos con su máquina de estados, clientas por teléfono y el código del carrito. La última línea pasa a «Todavía no existe: canal de WhatsApp, agente, tablero ni el carrito de la tienda.».
  - Pruebas: sin prueba de código: es documentación y la comprueban los comandos de «Verifica».
  - Verifica: 1) `grep -c "Todavía no existe: reservas" README.md` da 0; 2) `grep -q "código del carrito" README.md`; 3) el cierre.
  - Depende de: 14.9.

- [x] 15.5 [shared] `services/api/.env.example`: las variables nuevas.
  - Archivos: modifica `services/api/.env.example`. Agrega dos bloques después de «# --- Cola de stock ---»: «# --- Reservas y pedidos ---» y «# --- Carrito ---», más `TRUST_PROXY` con su comentario (D9: número de saltos, `true`/`false` o una lista; por defecto `loopback`).
  - Hace (D12, último párrafo): las 13 variables de D12 con su valor por defecto y un comentario de una línea cada una. Ningún secreto.
  - Pruebas: sin prueba de código: la comprueba el bucle de «Verifica».
  - Verifica: 1) `for v in RESERVATION_TTL_SECONDS RESERVATION_CONFIRM_HOLD_SECONDS RESERVATION_SWEEPER RESERVATION_SWEEP_MS ORDER_MAX_PAIRS_PER_CUSTOMER ORDER_SETTLE_WAIT_MS ORDER_RESERVING_TIMEOUT_SECONDS CART_MAX_LINES CART_MAX_UNITS CART_TTL_SECONDS CART_ISSUE_LIMIT CART_ISSUE_WINDOW_SECONDS TRUST_PROXY; do grep -q "^$v=" services/api/.env.example || { echo "falta $v"; exit 1; }; done`; 2) el cierre (secretlint revisa el archivo).
  - Depende de: 14.9.

- [x] 15.6 [documentación] Propósito de los specs vigentes `stock-events` y `stock-command-queue`.
  - Archivos: modifica `openspec/specs/stock-events/spec.md` y `openspec/specs/stock-command-queue/spec.md`, solo el párrafo de `## Purpose` (design, Context «Propósito de los specs vigentes»: un delta no puede cambiarlo).
  - Hace:
    - En `stock-events`, agrega al final del párrafo de `## Purpose`: «También define los hechos de reservas y de pedidos que viajan por el mismo motor, y que todos los suscriptores quedan registrados al arrancar, antes de aceptar peticiones.»
    - En `stock-command-queue`, agrega al final del párrafo de `## Purpose`: «La misma cola decide también las reservas de pares (reservar, liberar, vencer y vender un par reservado) en el carril de cada variante, con el mismo orden de llegada y los mismos reintentos.»
  - Pruebas: sin prueba de código: la comprueban los comandos de «Verifica».
  - Verifica: 1) `grep -q "registrados al arrancar" openspec/specs/stock-events/spec.md && grep -q "decide también las reservas de pares" openspec/specs/stock-command-queue/spec.md`; 2) `openspec validate --all`; 3) el cierre.
  - Depende de: 14.9.

- [x] 15.7 [todo el repositorio] Cierre: `pnpm check:full` en la raíz.
  - Archivos: ninguno, salvo los que haga falta corregir. Una corrección va en su propio commit, con el mismo formato.
  - Hace: corre `pnpm check:full` (`pnpm check && pnpm test:e2e && pnpm test:flows`). Necesita:
    - Docker levantado con `pnpm docker:up` (Postgres en `localhost:10001` y SeaweedFS en `127.0.0.1:10002`). La base `clic_moda_test` se migra sola en el `globalSetup` de las e2e, y los flujos usan su propia base, `clic_moda_flows`.
    - Los navegadores de Playwright instalados para `apps/admin`. Los flujos arrancan la API y la tienda solos (`apps/admin/playwright.config.*`, `webServer`), así que `pnpm dev` no debe estar corriendo.
  - Pruebas: sin pruebas nuevas: corre todas las del repositorio.
  - Verifica: 1) `pnpm check:full` termina con código 0 (cierra OL «Contract suites run on both sides»); 2) `openspec validate orders-reservations --strict`; 3) el cierre.
  - Depende de: 15.1, 15.2, 15.3, 15.4, 15.5, 15.6.

- [x] 15.8 [documentación] Notas de `docs/database.dbml` y fecha del roadmap al día.
  - Archivos: modifica `docs/database.dbml` y `openspec/ROADMAP.md`.
  - Hace: tres notas del esquema quedaron con el texto de antes de este change. La de `stock_levels.reserved` pasa a decir que suma las unidades de las reservas `ACTIVE` y `FROZEN`; la de `domain_events.type`, que lleva `stock.applied`, `reservation.*` y `order.*`; y la de `domain_events.aggregate_id`, que es la variante, la reserva o el pedido según el evento. En el roadmap, la fecha de «Actualizado el» pasa al 2026-12-02.
  - Pruebas: sin prueba de código nueva; la e2e del dbml sigue pasando.
  - Verifica: 1) `grep -c "rebanadas 4 y 5" docs/database.dbml` da 0; 2) `grep -q "reservation\.\*" docs/database.dbml`; 3) `grep -q "Actualizado el 2026-12-02" openspec/ROADMAP.md`; 4) `pnpm --dir services/api test:e2e test/docs/dbml.e2e-spec.ts` (base levantada); 5) `openspec validate --all`.
  - Depende de: 15.2, 15.3.

## Cobertura

### Piezas del design → tarea

Cada pieza de «Ubicación de cada pieza», «Puertos nuevos y firmas», «Pruebas de contrato por puerto», D11 y D12. Una pieza que crece en varias tareas lista la que la crea primero y después las que la amplían.

| Pieza (sección del design) | Tarea |
|---|---|
| **inventory · domain** | |
| `StockReservation` (con `rejectReason`, `saleFailed`, `expireAttempts`, `expireRetryAt`, `freeze` que reinicia el contador solo de `ACTIVE` a `FROZEN`, `advanceExpiry` y `markSaleFailed`) y `EXPIRE_RETRY_SECONDS` | 4.2 |
| `ReservationStatus`, `ReservationCommandType`, `ReservationId`, `HolderRef`, `RejectReason` ampliado | 4.1 |
| `ReservationCommand` (entidad, comparte tabla; solo `RESERVE` con titular y línea) | 4.3 |
| `expireKey` y `parseExpireKey` | 4.3 |
| `ReservationPolicy`, `ReservationDecision`, `ReservationState`, `ReservationSettings` | 4.5 |
| Los seis eventos de reserva (titular, línea y estado siempre presentes) | 4.4 |
| `DueReservation` y `HolderReservationRow` | 4.6 |
| Puerto `StockReservationsRepository` (`findDue`, `freezeAll`, `deferExpiry`, `findByHolder`, `overdueCount`; no se exporta) | 4.6 (implementación 5.3, 5.4, 5.5) |
| Puerto `ReservationCommandsRepository` (`enqueueAll` devuelve cuántos creó) | 4.6 (implementación 5.1) |
| **inventory · application** | |
| `EnqueueReservationCommandUseCase` (no se exporta) | 6.1 |
| `SweepDueReservationsUseCase` (no se exporta) | 6.2 |
| `FreezeHolderReservationsUseCase`, `ListHolderReservationsUseCase` (exportados), `HolderReservationView` | 6.7 |
| `ProcessNextStockCommandUseCase` con los dos decisores; `ProcessedCommand` y `ProcessedResult` por `kind`; `ReservationCommandResult` en `reservation.dtos.ts` | 5.7 |
| `ReservationDecider` y `RESERVATION_SETTINGS` | 4.7 |
| `overdueReservations` en `stock.dtos.ts` y `GetQueueStatusUseCase` | 6.4 |
| **inventory · infrastructure** | |
| `TypeOrmStockProcessingAdapter` ampliado (partido en 5.6; despacho por tipo en 5.7) | 5.6, 5.7, 5.8, 5.13, 5.14 |
| `stock-writes.ts` (`writeMovement`, `recordStockApplied`) | 5.6 (uso en 5.12) |
| `ReservationCommandHandler` (una función por tipo; unidades de la fila; actualización sin efecto es error) | 5.8, 5.10, 5.11, 5.12 |
| Auxiliar que avanza la generación (`advanceExpiryGeneration`), usado por el `NOT_DUE` del manejador y por `failed()` | 5.11 (uso en 5.13) |
| `failed()` en una transacción con los efectos por tipo | 5.13 |
| Sentencia de respaldo de `failed()` cuando su transacción falla | 5.14 |
| `TypeOrmReservationCommandsRepository` | 5.1 |
| `TypeOrmStockReservationsRepository` | 5.3, 5.4, 5.5 |
| Filas y conversores en `inventory.rows.ts` | 5.1, 5.3 |
| `findById` filtrado, `existing()` con conflicto entre grupos, `queueStats` de los dos grupos | 5.2 |
| `ReservationSweeper` (con `SLEEP` interrumpible) | 6.3 |
| `OrderEventsSubscriber` (`inventory.order-events`) y `OrderEventReader` | 12.1 |
| `InventoryModule`: importa y reexporta `ClockModule`; tokens nuevos; `RESERVATION_SETTINGS`; conserva sus exportaciones y suma los dos casos de uso | 1.3, 4.7, 5.1, 5.3, 5.8, 6.1, 6.2, 6.3, 6.7, 12.1 |
| **inventory · testing** | |
| `InMemoryReservationCommands` e `InMemoryStockReservations` | 5.1, 5.3, 5.4, 5.5 |
| `InMemoryStockProcessing` con reservas | 5.7, 5.9, 5.10, 5.11, 5.12, 5.13, 5.14 |
| Decisor de prueba que siempre lanza (`alwaysThrows`) y por variante (`throwsFor`) | 5.7 |
| Decisor de prueba que decide `NOT_DUE` (`decidesNotDue`) | 6.2 |
| Repositorio de comandos de prueba que lanza (`ThrowingReservationCommands`) | 6.2 |
| Contrato de comandos de reserva | 5.1 |
| Contrato de reservas | 5.3, 5.4, 5.5 |
| Contrato de procesamiento ampliado (`stockCommandProcessingContract` y `reservationProcessingContract`) | 5.7, 5.8, 5.9, 5.10, 5.11, 5.12, 5.13, 5.14 |
| **orders · domain** | |
| `OrderStatus`, `LineStatus`, `OrderSource`, `DeliveryMode`, `AttentionReason` (con `PAYMENT_ON_CLOSED_ORDER`), `ExpireReason`, `OrderRejectReason`, `Ref`, `Units` | 8.1 |
| Errores de D11, incluido `CartCodeUnavailableError` | 8.1 |
| Eventos del pedido | 8.2 |
| `CartCode`, `Cart`, puerto `CartsRepository` | 8.3 |
| `Order.place`, `OrderLine`, `ReservationSnapshot`, puerto `OrdersRepository` (seis firmas) | 8.4 |
| `Order.reconcile`, `ReconcileReport` | 8.5, 8.6, 8.7, 8.8 |
| `reconcileWithoutRead` | 8.6 |
| `claimPayment`, `confirmPayment`, `completeConfirmation`, `startAttempt` (con `newReservationIds`), `ConfirmStep` | 8.9 |
| `cancel` | 8.10 |
| **orders · application** | |
| `PlaceOrderUseCase` (6 pasos, clave obligatoria, `maxWaitMs`) | 10.1, 10.2, 10.3, 10.4 |
| `ReconcileOrderUseCase` | 10.5 |
| `ConfirmPaymentUseCase` | 10.6, 10.7 |
| `CancelOrderUseCase`, `GetOrderUseCase` (`onlyPaid`) | 10.8 |
| `GetOrderContactUseCase` | 10.9 |
| `ReconcileOpenOrdersUseCase` | 10.10 |
| `IssueCartUseCase` | 10.11 |
| `ReadCartUseCase` (`VALID`) | 10.12 |
| `OrderReservationsPort` y `CustomerDirectoryPort` | 9.5 |
| `CatalogPricingPort`, `SettleWaiterPort`, `ORDER_SETTINGS` | 9.6 (`useFactory` en 11.8) |
| DTOs de comando y resultado | 10.1, 10.6, 10.8, 10.9, 10.11, 10.12 |
| **orders · infrastructure** | |
| `TypeOrmOrdersRepository` | 11.2, 11.3, 11.4 |
| `TypeOrmCartsRepository` | 11.1 |
| `SqlCatalogPricing` | 11.5 |
| `InventoryOrderReservationsAdapter` | 11.6 |
| `CustomersDirectoryAdapter` | 11.7 |
| `PollingSettleWaiter` | 11.8 |
| `OrdersReconciler` (con `SLEEP` interrumpible) | 11.10 |
| `ReservationEventsSubscriber` (`orders.reservation-events`) y `ReservationEventReader` | 12.2 |
| `PublicCartsController`, `CartsController`, `OrdersController` | 13.2; 13.4; 13.5, 13.7, 13.8 |
| `CartIssueThrottlerGuard` | 13.1 |
| DTOs Zod (solo forma, 400) | 13.2, 13.4, 13.5 |
| `OrdersModule` (importa `InventoryModule`, `CustomersModule` y `ClockModule`; exporta cuatro casos de uso) | 11.1, 11.2, 11.5, 11.6, 11.7, 11.8, 11.9, 11.10, 12.2, 13.2, 13.4, 13.5 |
| **orders · testing** | |
| `InMemoryCartsRepository`, `CollidingCartsRepository` | 9.1 |
| `InMemoryOrdersRepository` (con `failModifyOnCall`) | 9.2, 9.3, 9.4 |
| `FakeOrderReservations` (con `reads`, `failFor` y `onFreeze`), `FakeCustomerDirectory` | 9.5 |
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
| `sleep.ts` (`SLEEP`, `Sleep` con `AbortSignal`) y la `SLEEP` de prueba (`FakeSleep`) | 1.3 |
| `advisory-locks.ts` | 1.4 |
| Registro de suscriptores en `onModuleInit` | 3.1 |
| `configure-http.ts` y `main.ts` | 1.2 |
| `throttling.module.ts` (cada guard evalúa solo su throttler) | 13.1 |
| **Soporte de pruebas** | |
| `startApp({ env, overrides, beforeInit })` | 0.2 |
| Re-registro tras vaciar, `drainAll`, `stockedVariant` | 0.1, 0.3 |
| Suscriptor de prueba que falla y ayudas de entregas | 0.4 |
| `expireNow` | 6.5 |
| Ayudas para llevar un pedido a un estado | 12.3 |
| **Pruebas de contrato por puerto** | |
| `StockReservationsRepository` | 5.3, 5.4, 5.5 |
| `ReservationCommandsRepository` | 5.1 |
| `StockCommandProcessingPort` (ampliado) | 5.7 a 5.14 |
| `OrdersRepository` | 9.2, 9.3, 9.4 (Postgres en 11.2, 11.3, 11.4) |
| `CartsRepository` | 9.1 (Postgres en 11.1) |
| `CustomersRepository` | 7.2 (Postgres en 7.3) |
| `OrderReservationsPort` | 9.5 (real en 11.6) |
| `CustomerDirectoryPort` | 9.5 (real en 11.7) |
| `CatalogPricingPort` | 9.6 (Postgres en 11.5) |
| `SettleWaiterPort` | 9.6 (real en 11.8) |
| `ClockPort` | 1.3 |
| Comprobación de que todos corren en los dos lados | 14.9 |
| **Datos (D12)** | |
| `stock_commands`: tipos, `reservation_id`, `holder_ref` y `line_no` (solo en `RESERVE`), `type_code` nulo, CHECK e índice | 2.1 |
| `stock_reservations` (con `reject_reason`, `sale_failed`, `expire_attempts int` de 0 a 999999, `expire_retry_at`), CHECK e índices | 2.1 |
| `down` que se niega con comandos de reserva | 2.1 |
| `customers` | 2.2 |
| `orders` con su único índice `(customer_id, status)` | 2.3 |
| `order_lines`, `carts` | 2.3 |
| **Variables (D12)** | |
| Las 13 variables, enteros, TTL de 6 a 86400 y `ORDER_RESERVING_TIMEOUT_SECONDS < RESERVATION_TTL_SECONDS` | 1.1 |
| `TRUST_PROXY` validada | 1.2 |
| **Documentación (D12)** | |
| `ARCHITECTURE.md` (con la vuelta atrás del plan de migración) | 15.1 |
| `docs/database.dbml` con su prueba | 15.2 |
| `README.md` («Estado actual») | 15.4 |
| `services/api/.env.example` | 15.5 |
| «Diferencias con el roadmap» llevadas a `openspec/ROADMAP.md` | 15.3 |
| Propósito de `stock-events` y `stock-command-queue` (Context, «Propósito de los specs vigentes») | 15.6 |
| **Rutas (D11)** | |
| `POST /public/carts` | 13.2, 13.3 |
| `GET /carts/:code` | 13.4 |
| `POST /orders` | 13.5, 13.6 |
| `GET /orders/:id` | 13.7 |
| `POST /orders/:id/confirm-payment`, `POST /orders/:id/cancel` | 13.8 |
| Formato de los errores (404, 409, 422 con `issues`, 500) | 8.1, 13.5, 13.7, 13.8 |

### Escenarios de los specs → tarea

«Existente» marca un escenario que ya cubre una prueba del repositorio; la tarea nombrada la vuelve a correr después de tocar el código que cubre. Son 315 escenarios, todos los de los nueve specs.

| Escenario | Tarea |
|---|---|
| CC «Cart issued» | 8.3, 10.11, 13.2 |
| CC «Altered price ignored» | 10.12, 13.2, 13.4, 14.4 |
| CC «Cart body with the wrong shape» | 13.2 |
| CC «Empty cart» | 8.3, 10.11, 13.2 |
| CC «Unpublished variant» | 10.11, 13.2 |
| CC «Variant of an inactive category» | 10.11, 13.2 |
| CC «Inactive variant of a published product» | 10.11, 13.2 |
| CC «Unknown variant» | 10.11, 13.2 |
| CC «Cart too large» | 8.3, 10.11, 13.2 |
| CC «Zero units and repeated variant» | 10.11, 13.2 |
| CC «Invalid ref» | 10.11, 13.2 |
| CC «Code collision is retried» | 10.11 |
| CC «Every attempt collides» | 10.11 |
| CC «Limit reached» | 13.3 |
| CC «Client IP behind the shop server» | 13.3 |
| CC «How TRUST_PROXY is read» | 1.2 |
| CC «TRUST_PROXY with hops, subnets and lists» | 1.2 |
| CC «Untrusted forwarded header is warned once» | 1.2 |
| CC «Login does not use the cart quota» | 13.3 |
| CC «Login limit unchanged» | 13.3 |
| CC «Read twice before reserving» | 10.12, 13.4, 14.4 |
| CC «Line details» | 10.12, 13.4 |
| CC «Availability changes between reads» | 10.12, 13.4 |
| CC «Unknown code» | 10.12, 13.4 |
| CC «Consumed code tells its order» | 10.12, 13.4 |
| CC «Expired code (al leer)» | 10.12, 13.4 |
| CC «Ambiguous letters» | 8.3, 10.12, 13.4 |
| CC «Dispatch cannot read a code» | 13.4 |
| CC «Reading a code without a session» | 13.4 |
| CC «Consumed code rejected» | 10.4, 13.6, 14.4 |
| CC «Two orders with the same code at once» | 13.6 |
| CC «Order refused by the pair limit» | 10.4, 14.3 |
| CC «Code spent by a rejected order» | 13.6 |
| CC «Expired code (al crear)» | 10.4, 13.6 |
| CC «Unknown code on create» | 10.4, 13.6 |
| CC «Purge on issue» | 9.1, 10.11, 13.2 |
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
| MT «Existing data stays valid» | existente (`services/api/test/inventory/stock-migrations.e2e-spec.ts`, «deja cada comando y movimiento con el tipo de sistema de su clase…»); la vuelve a correr 2.1 |
| MT «Deactivating a system type» | existente (`services/api/test/inventory/movement-types-api.e2e-spec.ts`, «renombrar conserva el código y desactivar un tipo de sistema responde 409»); 5.12 |
| MT «The sale type» | existente (`movement-types-api.e2e-spec.ts`, «todo el personal lee los tipos activos…»); 5.12 |
| MT «Inactive type on a new command» | existente (`services/api/test/inventory/inventory-api.e2e-spec.ts`, «un tipo de otra clase o desactivado se rechaza con 422 sin encolar»); 5.2 |
| MT «Pending command keeps its type» | existente (`inventory-api.e2e-spec.ts`, «un comando pendiente se procesa aunque su tipo se desactive después»); 5.2 |
| MT «Sale of a reserved pair with the type inactive» | 13.8 |
| OL «Order from lines» | 8.4, 10.2, 13.5 |
| OL «Agent order has no creator» | 8.4, 10.2 |
| OL «Body with the wrong shape» | 13.5 |
| OL «Field errors» | 10.1, 10.2, 13.5 |
| OL «Customer kept when the order is refused by the cap» | 10.2, 14.3 |
| OL «Customer not registered when the cart code is refused» | 10.4, 13.6 |
| OL «Unavailable variant in the lines» | 10.2, 13.5 |
| OL «Unknown variant in the lines» | 10.2, 13.5 |
| OL «Variant unpublished after the cart was issued» | 10.4, 13.6 |
| OL «Missing key» | 10.1, 13.5 |
| OL «Invalid key format» | 10.1, 13.5 |
| OL «Repeated variant in the lines» | 10.1, 13.5 |
| OL «Same lines in another order» | 10.1, 10.3, 13.6 |
| OL «Retry with the same key» | 10.3, 13.6 |
| OL «Retry while the order is still in transit» | 10.3, 13.6 |
| OL «Sequential retry after the cart code was consumed» | 10.4, 13.6 |
| OL «Retry does not count twice for the cap» | 10.3 |
| OL «Same key at the same time with the same cart code» | 10.4, 13.6 |
| OL «Same key, different content» | 10.3, 13.6 |
| OL «No personal keys in results» | 10.8 |
| OL «Staff route shows the contact» | 13.7 |
| OL «Pairs reserved» | 8.6, 12.4 |
| OL «Sale applied» | 12.4 |
| OL «Each change sets statusSince» | 8.9 |
| OL «The notice content is not used» | 10.5, 12.7 |
| OL «Notice without a holder» | 10.5, 12.2 |
| OL «Line without a row does not change» | 8.5 |
| OL «A sold line never goes back» | 8.4, 8.7 |
| OL «Reserving, all lines sold» | 8.5 |
| OL «Reserving, a line rejected without payment» | 8.5 |
| OL «Reserving, two lines rejected for different reasons» | 8.5 |
| OL «Reserving, a rejection wins over an expiry» | 8.5 |
| OL «Reserving, a line rejected for stock with payment» | 8.5 |
| OL «Reserving, a line rejected for another reason with payment» | 8.5 |
| OL «Reserving, line held by a live reservation of a previous attempt» | 8.5 |
| OL «Reserving, line held by a sold reservation of a previous attempt» | 8.5 |
| OL «Reserving, a reservation expired without payment» | 8.6 |
| OL «Reserving, a reservation expired with payment» | 8.6 |
| OL «Reserving, a reservation released» | 8.6 |
| OL «Reserving, all unsold lines active without payment» | 8.6 |
| OL «Reserving, all unsold lines active with payment» | 8.6 |
| OL «Reserving, all active after the deadline» | 8.6 |
| OL «Reserving past its deadline» | 8.6 |
| OL «Reserving, nothing decided yet» | 8.6 |
| OL «Reserved, all lines sold» | 8.7 |
| OL «Reserved, a reservation expired without payment» | 8.7 |
| OL «Reserved, a reservation released or rejected» | 8.7 |
| OL «Reserved, a reservation expired with payment» | 8.7 |
| OL «Reserved, reservations alive» | 8.7 |
| OL «Confirming, all lines sold» | 8.7 |
| OL «Confirming, a reservation expired» | 8.7 |
| OL «Confirming, a reservation released or rejected» | 8.7 |
| OL «Confirming, a sale failed» | 8.7 |
| OL «Confirming, sales on their way» | 8.7 |
| OL «Paid does not change» | 8.8 |
| OL «Sale after a cancelled or rejected order» | 8.8 |
| OL «Other changes on a closed order» | 8.8 |
| OL «Expired order with all lines sold» | 8.8 |
| OL «Sale after an expired order» | 8.8 |
| OL «Expired order without news» | 8.8 |
| OL «Expired order keeps its reason and releases» | 8.8, 12.9 |
| OL «Stale read applied after a newer one» | 8.8 |
| OL «Stale read past the reserving deadline» | 8.6 |
| OL «Repeated notice» | 8.8, 10.5 |
| OL «Notice of a previous attempt» | 8.8, 10.5 |
| OL «Notice without an order» | 10.5, 12.2 |
| OL «Multi-variant cart with one sold out» | 8.5, 14.3 |
| OL «Reservation processing failed without payment» | 12.6 |
| OL «Multi-variant cart with stock» | 12.4, 14.3 |
| OL «Third simultaneous pair from the same phone» | 10.2, 14.3 |
| OL «Cart over the limit by itself» | 10.2, 14.3 |
| OL «Staff orders count for the cap» | 10.2, 14.3 |
| OL «Closed orders do not count» | 9.3, 10.2, 14.3 |
| OL «Staff order is not capped» | 10.2, 13.9 |
| OL «Late payment is not capped» | 10.6, 14.6 |
| OL «Confirm twice» | 10.6, 13.8, 14.5 |
| OL «Confirm twice at the same time» | 10.6, 14.5 |
| OL «Confirm again after a crash between freezing and saving» | 10.7 |
| OL «Crash after claiming and nobody confirms again» | 12.8 |
| OL «Other reservations after freezing» | 8.9, 10.7 |
| OL «Freezing fails because another confirmation finished» | 8.9, 10.7 |
| OL «Confirm a confirming order» | 10.6, 13.9 |
| OL «Confirm a closed order» | 8.9, 10.6, 13.8 |
| OL «Confirm an order that the same call rejects» | 10.6, 12.8 |
| OL «Confirm while still reserving» | 8.9, 13.8 |
| OL «Reserved order with an expired line is reconciled before paying late» | 10.6, 12.8 |
| OL «Confirm and cancel when the reservation read fails» | 10.6, 10.8, 13.8 |
| OL «Late payment with the pair free» | 14.6 |
| OL «Late payment without stock» | 14.6 |
| OL «Reserved order whose reservation cannot be frozen» | 10.6, 12.9 |
| OL «Own reservation does not block the late payment» | 12.9 |
| OL «Partial sale then late payment» | 8.9, 12.6 |
| OL «Line already held by a sold reservation» | 12.6 |
| OL «Sale that arrives after the sale failure» | 8.8, 12.6 |
| OL «Sales applied but the notice was lost» | 10.10, 12.7 |
| OL «Reservation command never answered» | 10.10, 12.7 |
| OL «Confirming with live reservations waits» | 10.10 |
| OL «Sale never requested» | 12.7 |
| OL «Closed orders are not walked» | 10.10 |
| OL «A full pass runs the next one without waiting» | 11.10 |
| OL «At most 100 per pass, evenly» | 10.10 |
| OL «Read error on an overdue reserving order» | 8.6, 10.5, 10.10 |
| OL «Row of an unknown line» | 8.5, 10.5, 11.10 |
| OL «An error does not stop the pass» | 10.10, 11.10 |
| OL «Cancel a reserved order» | 12.4 |
| OL «Cancel reconciles first» | 8.10, 10.8, 12.8 |
| OL «Cancel an order that reconciles to paid» | 8.10, 10.8, 12.8 |
| OL «Cancel without a claimed payment clears the reason» | 8.10 |
| OL «Cancel twice» | 8.10, 10.8, 13.8 |
| OL «Cancel a paid order» | 8.10, 10.8, 13.8 |
| OL «Cancel a confirming order» | 8.10, 13.8 |
| OL «Cancel a rejected order» | 8.10, 13.8 |
| OL «Cancel an order with a sold line» | 8.10 |
| OL «Cancel an order with a claimed payment» | 8.10 |
| OL «Reservation activated after cancelling» | 12.4 |
| OL «Reservation expires» | 12.9 |
| OL «Reservation expires with a claimed payment» | 12.9 |
| OL «Sale not applied» | 12.9 |
| OL «Stock processing failed with a claimed payment» | 12.6 |
| OL «Reason cleared by a new attempt» | 8.9, 12.9 |
| OL «Reason cleared by a confirmation» | 8.9 |
| OL «Cancel with a claimed payment changes the reason» | 8.10 |
| OL «Expire reason cleared when paid» | 8.8 |
| OL «Common fields of every order event» | 8.2, 12.4 |
| OL «Shape of order.placed and order.payment_confirmed» | 8.9, 12.4 |
| OL «Release of a new attempt» | 8.9, 12.9 |
| OL «Cancel releases the attempt» | 8.10 |
| OL «Paid carries nothing to release» | 8.2 |
| OL «Pair reserved within the wait» | 13.9 |
| OL «Wait runs out» | 10.2, 13.9 |
| OL «Confirmation that runs out of wait» | 13.8 |
| OL «Confirming a reserving order answers 202» | 13.8 |
| OL «Confirmation ending expired answers 200» | 13.9 |
| OL «Shorter wait per call on create» | 10.2, 11.9 |
| OL «Shorter wait per call on confirm» | 10.6, 11.9 |
| OL «Longer wait per call is capped» | 10.2, 11.9 |
| OL «Rejected order in the body» | 13.9 |
| OL «Late payment answered in the body» | 13.9 |
| OL «Frozen reservation on an active line» | 13.7 |
| OL «Shape of a reserved order» | 13.7 |
| OL «Error bodies» | 13.5, 13.7, 13.8 |
| OL «Latency threshold» | 14.8 |
| OL «Roles per route» | 13.8 |
| OL «Dispatch reads a paid order» | 13.7 |
| OL «Dispatch reads an unpaid order» | 10.8, 13.7 |
| OL «Unknown order id» | 13.8 |
| OL «Ref from the cart» | 10.4, 14.7 |
| OL «Direct ref without a cart» | 10.2, 13.5 |
| OL «Invalid ref on create» | 10.1, 13.5 |
| OL «Both refs» | 10.4, 13.6 |
| OL «Out-of-range order settings stop the start» | 1.1 |
| OL «Contract suites run on both sides» | 14.9, 15.7 |
| PC «Deactivate a product» | existente (`services/api/test/catalog/catalog-api.e2e-spec.ts`, «desactiva producto y variante sin borrarlos…»); 5.1 |
| PC «Delete is not offered» | existente (mismo caso de `catalog-api.e2e-spec.ts`); 5.1 |
| PC «Change a SKU» | existente (`services/api/src/catalog/application/use-cases/products.use-cases.spec.ts`, «cambia el SKU si no tiene movimientos y lo rechaza si ya los tiene»); 5.1 |
| PC «Change the SKU of a variant with reservations» | 5.1 |
| SCQ «Command accepted» | existente (`inventory-api.e2e-spec.ts`, «responde 202 con el id y Location…»); 5.2 |
| SCQ «Restart does not lose commands» | existente (contrato de procesamiento, «un fallo no cambia nada…»); 5.13 |
| SCQ «Invalid command is not queued» | existente (`inventory-api.e2e-spec.ts`, «rechaza lo inválido sin encolar…»); 5.2 |
| SCQ «Applied command» | existente (contrato de procesamiento, «un ingreso queda APPLIED…»); 5.7 |
| SCQ «Applied reservation command» | 5.8 |
| SCQ «Rejected command» | existente (contrato de procesamiento, «una salida mayor al disponible queda REJECTED…»); 5.7 |
| SCQ «Final states do not change» | existente (contrato de procesamiento, «un comando resuelto no se procesa dos veces»); 5.7 |
| SCQ «Transient failure» | existente (contrato de procesamiento, «un fallo no cambia nada…»); 5.13 |
| SCQ «Retries exhausted» | existente (contrato de procesamiento, «agotados los 5 intentos…»); 5.13 |
| SCQ «Reservation retries exhausted» | 5.13 |
| SCQ «Sale retries exhausted» | 5.13 |
| SCQ «Retry after a timeout» | existente (`inventory-api.e2e-spec.ts`, «una salida mayor al stock queda REJECTED y la misma clave devuelve el mismo comando»); 5.2 |
| SCQ «Same key, different content» | existente (`services/api/src/inventory/testing/stock-commands-repository.contract.ts`, «la misma clave con otro contenido es conflicto y no se guarda»); 5.2 |
| SCQ «Poll until resolved» | existente (`inventory-api.e2e-spec.ts`, «responde 202 con el id y Location…»); 5.2 |
| SCQ «Command with a type» | existente (`inventory-api.e2e-spec.ts`, «una salida con el tipo "Merma o daño"…»); 5.2 |
| SCQ «Command without a type» | existente (`services/api/src/inventory/application/use-cases/enqueue-with-type.spec.ts`); 5.2 |
| SCQ «Type of another class» | existente (`inventory-api.e2e-spec.ts`, «un tipo de otra clase o desactivado…»); 5.2 |
| SCQ «Reservation commands and the type» | 4.3, 5.1 |
| SCQ «Reservation command enqueued by the system» | 12.1 |
| SCQ «Mixed lane» | 5.2, 5.9 |
| SCQ «Only movements and sales write the history» | 5.12 |
| SCQ «Overdue reservation in the status» | 6.4 |
| SCQ «Same reservation requested twice» | 5.1, 6.1 |
| SCQ «Reservation key repeated with other content» | 5.1 |
| SCQ «Key shapes» | 4.3 |
| SCQ «Expiry after freezing» | 6.2 |
| SCQ «Query a reservation command by id» | 5.2 |
| SCQ «Staff key collides with a reservation key» | 5.2 |
| SE «Applied command» | existente (`inventory-api.e2e-spec.ts`, «aplicar guarda un evento y una entrega por suscriptor…»); 12.1 la ajusta |
| SE «Rejected command» | existente (mismo caso); 12.1 |
| SE «Rejected reservation» | 5.8 |
| SE «Sale of a reserved pair» | 5.12 |
| SE «Failure inside the transaction» | 5.12 |
| SE «Redelivery» | existente (`services/api/src/shared/testing/event-deliveries.contract.ts` en `services/api/test/events/typeorm-events.e2e-spec.ts`); 3.1 |
| SE «First request after start» | 3.1 |
| SE «Dispatcher off at start» | 3.1 |
| SE «Unknown event type is ignored» | 12.2 |
| SR «Reservation behind a pending withdraw» | 5.9 |
| SR «Units come from the reservation row» | 5.10, 5.11, 5.12 |
| SR «Reservation command without holder or line» | 2.1 |
| SR «Reservation accepted» | 4.5, 5.8 |
| SR «Reservation rejected» | 4.5, 5.8 |
| SR «Reservation of a variant without a stock level» | 5.8 |
| SR «Last pair under contention» | 5.9, 14.1 |
| SR «RESERVE in every state» | 4.5, 5.8 |
| SR «RELEASE in every state» | 5.10 |
| SR «EXPIRE in every state» | 5.11, 6.5 |
| SR «SELL in every state» | 5.12 |
| SR «Release that arrives before its reservation» | 5.10, 12.5 |
| SR «Sale of a reservation without a row» | 4.5, 5.12 |
| SR «New reservation for a held line» | 5.8, 5.12 |
| SR «Cancelled order releases its pair» | 5.10, 12.4 |
| SR «Reserved units out of step» | 5.10, 5.11, 5.12 |
| SR «Sale of a frozen reservation» | 5.12 |
| SR «Sale of the last reserved pair» | 5.12 |
| SR «Sale requested twice» | 5.12 |
| SR «Sale with the type deactivated» | 5.12 |
| SR «Sale of an overdue reservation not yet swept» | 4.5, 5.12 |
| SR «Frozen reservation reaches the end of its hold» | 6.2 |
| SR «Expired reservation returns the pair» | 14.2 |
| SR «Sweep in order of due time» | 5.4 |
| SR «Many overdue reservations at once» | 6.2, 6.3 |
| SR «Many overdue reservations return within a minute» | 6.6 |
| SR «Reservations waiting after a failure do not block the sweep» | 5.4, 6.2, 6.3 |
| SR «Sweep turned off» | 11.10 |
| SR «Existing keys and failed enqueues do not fill the batch» | 6.2, 6.3 |
| SR «Sweep repeated» | 6.2 |
| SR «Expiry not due is enqueued again at the same pace» | 6.2 |
| SR «The one-minute wait is exact» | 5.4, 6.2 |
| SR «Expiry that failed is retried until it applies» | 6.2 |
| SR «An enqueue error does not stop the pass» | 6.3 |
| SR «A failed enqueue waits a minute» | 6.2 |
| SR «Out-of-range reservation settings stop the start» | 1.1 |
| SR «TTL not above the reserving deadline» | 1.1 |
| SR «Shortest settings of the gate tests start» | 1.1 |
| SR «Release that exhausted its retries» | 5.5, 6.4 |
| SR «Two reservations held for the sale» | 5.3 |
| SR «One of two reservations already overdue» | 4.2, 5.3 |
| SR «Freezing again keeps the hold» | 5.3 |
| SR «Frozen reservation past its hold» | 4.2, 5.3 |
| SR «Freezing with a foreign, missing or ended reservation» | 5.3 |
| SR «Empty list» | 5.3 |
| SR «Repeated ids» | 5.3 |
| SR «Holder read» | 5.3 |
| SR «Release before reserve in a late payment» | 12.9 |
| SR «Repeated delivery of an order event» | 12.1 |
| SR «Unknown event type» | 12.1 |
| SR «Reasons and operators of a full cycle» | 12.5 |
| SR «Exhausted reserve with a pre-closed row» | 5.13 |
| SR «Exhausted sale marks the reservation» | 5.13 |
| SR «Exhausted sale without a row» | 5.13 |
| SR «Exhausted expiry publishes nothing» | 5.13, 6.2 |
| SR «Exhausted command already resolved by another process» | 5.13 |
| SR «Recording the exhaustion fails» | 5.14 |
| SR «Activated reservation event» | 4.4, 5.8 |
| SR «Rejected reservation event» | 5.8 |
| WS «Withdraw more than available» | existente (contrato de procesamiento, «una salida mayor al disponible…»); 5.7 |
| WS «Count adjusted below the reserved units» | 5.9 |
| WS «Receive merchandise» | existente (`inventory-api.e2e-spec.ts`, «responde 202 con el id y Location…»); 5.2 |
| WS «Stock count correction» | existente (contrato de procesamiento, «un ajuste por conteo calcula el cambio al procesar»); 5.7 |
| WS «Reason is required» | existente (`inventory-api.e2e-spec.ts`, «rechaza lo inválido sin encolar…»); 5.2 |
| WS «Ledger matches stock» | existente (contrato de procesamiento, «el stock siempre coincide con la suma de los movimientos»); 5.7 |
| WS «Reservation without a movement» | 5.10 |
| WS «Attention tries to adjust» | existente (`inventory-api.e2e-spec.ts`, «Gerente y Despacho escriben (202); Atención recibe 403…»); 5.2 |
| WS «Attention confirms a payment» | 5.12, 13.8 |

## Workflow follow-up

- Archivar el change con `/opsx:archive orders-reservations` cuando todas las casillas estén marcadas y la puerta de salida del Bloque 1 (grupo 14) pase.
- Después de archivar, revisar que los cuatro specs nuevos tengan su propósito y no un texto provisional: `openspec/specs/cart-codes/spec.md`, `openspec/specs/customer-registry/spec.md`, `openspec/specs/order-lifecycle/spec.md` y `openspec/specs/stock-reservations/spec.md`. Su `## Purpose` debe ser el mismo de `openspec/changes/archive/<fecha>-orders-reservations/specs/<spec>/spec.md`. Si dice «TBD» o queda vacío, copiar el del delta, correr `openspec validate --all` y confirmarlo en un commit `docs(openspec): completa el propósito de los specs nuevos de orders-reservations`.
- Comprobar que el archivo conservó las dos ediciones de propósito de la tarea 15.6 (`openspec/specs/stock-events/spec.md` y `openspec/specs/stock-command-queue/spec.md`).
