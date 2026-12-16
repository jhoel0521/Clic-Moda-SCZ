# Design

## Resumen

Un contexto nuevo `privacy` en la API borra, en una pasada diaria que corre solo en el proceso del servidor HTTP, los pedidos que nunca se pagaron cuando se cumple su plazo, las clientas que se quedan sin pedidos y las cuentas que nadie usa. Arranca simulando, y una simulación nunca borra; borra solo con `RETENTION_PURGE=on`. Cada borrado de cuenta queda anotado, con la fecha y el id, en un archivo fuera de la base, para volver a aplicarlo después de restaurar una copia. Los plazos viven en la configuración de la API, que los publica para que `/privacidad` los diga. El motivo está en `proposal.md`.

Los encabezados `## Context`, `## Goals / Non-Goals`, `## Decisions`, `## Risks / Trade-offs`, `## Migration Plan` y `## Open Questions` son los del formato de OpenSpec y quedan en inglés.

## Context

### Dónde están los datos de contacto

Verificado en el código y en `docs/database.dbml` el 2026-12-15, con `customer-accounts` aplicándose:

- **`customers`:** `phone` (E.164, `NOT NULL`, único) y `name`. `TypeOrmCustomersRepository.register` hace un `INSERT … ON CONFLICT (phone)`; si la clienta no tenía nombre, guarda el nuevo (spec `customer-registry`, «Missing name completed»); `updated_at` cambia solo entonces. Las ayudas de prueba insertan clientas con SQL sin nombrar columnas nuevas (`services/api/test/orders/orders-sql.ts`, `services/api/test/support/harness.e2e-spec.ts`, `services/api/test/orders/order-migrations.e2e-spec.ts`).
- **`orders`:** `customer_id` es `NOT NULL` con `FK_orders_customer … ON DELETE RESTRICT`; `recipient_name` guarda el nombre de quien recibe. `request_hash` es el SHA-256 de un JSON con el teléfono y el nombre (`requestHashOf` en `services/api/src/orders/application/support/order-request.ts`): con números de 8 dígitos se invierte por fuerza bruta, así que también es un dato de contacto. Estados: `RESERVING`, `RESERVED`, `CONFIRMING`, `PAID`, `CANCELLED`, `EXPIRED` y `REJECTED`.
- **`orders.delivery_address`** (de `order-delivery`, D1 y D9 de su design, migración `1795200000002-AddOrderDelivery`): `varchar(300)`, nula, solo con `delivery_mode = 'DELIVERY'`. El equipo la escribe en el panel también en un pedido sin pagar. Es un dato personal, y `order-delivery` ya la nombra en `/privacidad`.
- **`order_lines`:** `FK_order_lines_order … ON DELETE RESTRICT`; `reservation_status` (`REQUESTED`, `ACTIVE`, `SOLD`, `RELEASED`, `EXPIRED`, `REJECTED`).
- **Stock del pedido sin clave foránea:** `stock_reservations.holder_ref` (estados `ACTIVE`, `FROZEN`, `SOLD`, `RELEASED`, `EXPIRED`, `REJECTED`) y `stock_commands.holder_ref` (con `status` `PENDING`) guardan el id del pedido. Cancelar un pedido `EXPIRED` sin pago limpia `attention_reason` sin mirar las reservas (`services/api/src/orders/domain/entities/order-cancel.ts`), así que `attention_reason` nulo no asegura que el stock esté liberado. `carts.order_id` y `domain_events` no guardan datos de contacto.
- **`customer_accounts`** (de `customer-accounts`): correo, nombre y WhatsApp. `DeleteAccountUseCase` (`services/api/src/accounts/application/use-cases/delete-account.use-case.ts`) llama a `CustomerAccountsRepository.delete`, que borra sesiones y cuenta en una transacción; las claves en cascada borran enlaces, lista y carrito, y `orders.account_id` queda nulo. Lo usan la ruta del Gerente (`customer-accounts-staff.controller.ts`) y nadie más. `TypeOrmCustomerAccountsRepository` inserta cuentas sin nombrar columnas nuevas.
- **Sesiones:** `TypeOrmCustomerSessionStore.createSession` hace dos consultas sueltas, sin transacción (borra las vencidas e inserta). `customer_sessions` borra sus filas vencidas, así que no sirve para saber cuándo se usó una cuenta hace un año.
- **Candados:** `OrdersRepository.create` toma `pg_advisory_xact_lock(NS_ORDER_CUSTOMER, hashtext(<clienta>))` antes de contar e insertar (`services/api/src/shared/infrastructure/database/advisory-locks.ts`). `PlaceOrderUseCase` registra a la clienta **antes**, en otra transacción.
- **Procesos periódicos:** `ReservationSweeper` arranca en `onApplicationBootstrap`, y los comandos (`services/api/src/identity/infrastructure/cli/reset-password.ts`) crean el contexto con `NestFactory.createApplicationContext(AppModule)`, que también llama a ese gancho: un proceso periódico con esa forma corre también dentro de cada comando. `services/api/src/main.ts` es el único punto que levanta el servidor HTTP.
- **Copias:** `production-deploy` guarda la base y las imágenes `BACKUP_KEEP_DAYS` días (14) con `deploy/backup.sh` y las restaura con `deploy/restore.sh`; toda copia, también fuera del servidor, dura como máximo ese plazo (su D11). Restaurar devuelve lo borrado después de la fecha de la copia.

### Términos

- **Pedido cerrado sin pago:** `CANCELLED`, `EXPIRED` o `REJECTED`, con `paid_at` nulo y sin pago anotado (`payment_claimed_at` nulo).
- **Caso abierto:** `attention_reason` no nulo.
- **Stock vivo:** una línea con `reservation_status` `REQUESTED`, `ACTIVE` o `SOLD`, una reserva con `holder_ref` del pedido en `ACTIVE`, `FROZEN` o `SOLD`, o un comando de stock `PENDING` con ese `holder_ref`.
- **Pedido borrable:** cerrado sin pago, sin caso abierto, sin stock vivo y con `status_since` anterior al corte.
- **Pedido abierto:** `RESERVING`, `RESERVED` o `CONFIRMING`, o con un caso abierto.
- **Plazo:** `RETENTION_NEVER_PAID_DAYS` días para pedidos y clientas; `RETENTION_IDLE_ACCOUNT_DAYS` días para cuentas.
- **Corte:** la hora del reloj de la API menos el plazo.
- **Pasada:** una ejecución del borrado por plazo, simulada o real. Este documento no usa «barrido».

## Goals / Non-Goals

**Goals:**
- Que ningún dato de contacto de quien nunca pagó viva más que su plazo, salvo en las copias durante `BACKUP_KEEP_DAYS` días más.
- Que un error de configuración o de operación no borre nada: simulación por defecto, una simulación que no puede borrar, plazos con mínimos y nada de borrar cuentas el día del despliegue.
- Que un borrado de cuenta no vuelva con una copia restaurada.
- Que el número que lee la clienta y el que usa el borrado salgan de la misma variable.

**Non-Goals:** borrar en las copias ya hechas, avisar a la clienta antes de borrar, una pantalla del panel, deshacer un borrado.

## Decisions

### D1. Se borra el pedido borrable entero

Una pasada real borra las líneas y el pedido de cada pedido borrable (Términos).

- **Desde `status_since`:** el plazo cuenta desde que el pedido se cerró. Un pedido que vuelve a abrirse por un pago tardío cambia su `status_since` y su `payment_claimed_at`, así que sale de la selección.
- **Un caso abierto espera:** se cuenta aparte (`ordersHeldByCase`).
- **Stock vivo espera:** un pedido así todavía ocupa o vendió unidades, y borrarlo dejaría una reserva sin titular que retiene stock para siempre. Se cuenta aparte (`ordersHeldByStock`) para que la simulación lo muestre y el equipo lo revise.

**Por qué el pedido entero:** un pedido que nunca se pagó no es registro de venta. Borrarlo quita a la vez `recipient_name`, `delivery_address`, `request_hash` y la relación con la clienta, sin tocar `customers.phone` ni el dominio `Order`. El número del pedido queda como hueco, que ya está permitido (`docs/database.dbml`, `orders.number`).

**Alternativa descartada:** borrar solo los datos de contacto y dejar el pedido. Obliga a volver nulos `customers.phone`, `orders.customer_id` o los dos: cambian `Customer`, `Order`, `TypeOrmCustomersRepository.toDomain`, `GetOrderContactUseCase`, `SqlOrderDeskReader` y el panel, que tendría que pintar «Datos borrados». **Alternativa descartada:** un teléfono de reemplazo con forma E.164; un número falso pero válido puede ser el de alguien.

### D2. La clienta se borra cuando se queda sin pedidos

La pasada borra las filas de `customers` sin ningún pedido cuyo `seen_at` es anterior al mismo corte.

- **`seen_at`:** columna nueva, `NOT NULL DEFAULT now()`. `register` la pone en la hora de la escritura en toda llamada, nueva o repetida (el `ON CONFLICT` suma `seen_at = EXCLUDED.seen_at`), sin cambiar el teléfono ni el nombre que ya tenía. Con el valor por defecto, un `INSERT` que no la nombra (ayudas de prueba, una versión anterior del código después de una vuelta atrás) sigue funcionando.
- **Relleno de la migración:** un `UPDATE` aparte con la fecha del pedido más nuevo de la clienta o, sin pedidos, su `created_at`.

**Por qué `seen_at`:** `PlaceOrderUseCase` registra a la clienta en una transacción y crea el pedido en otra. Sin `seen_at`, una pasada podría borrar a la clienta entre las dos y el `INSERT` del pedido fallaría por la clave foránea. Con `seen_at`, una clienta registrada hace un segundo nunca está antes del corte.

### D3. Concurrencia y quién borra qué

Lotes de `RETENTION_BATCH = 50` (constante en `sql-retention.repository.ts`), cada lote en su transacción. 50 acota cuánto esperan los pedidos nuevos de esas clientas mientras dura el lote.

- **`purgeOrders`** borra pedidos y **las clientas de esos pedidos** que se quedan sin pedidos:
  1. `SELECT id, customer_id FROM orders o WHERE <pedido borrable> ORDER BY status_since LIMIT 50 FOR UPDATE SKIP LOCKED`. La condición completa se vuelve a evaluar sobre la fila bloqueada.
  2. `DELETE FROM order_lines WHERE order_id = ANY($1)` y `DELETE FROM orders WHERE id = ANY($1)`.
  3. Por cada clienta de esos pedidos, en orden de id: `pg_advisory_xact_lock(NS_ORDER_CUSTOMER, hashtext(id))` y `DELETE FROM customers WHERE id = $1 AND seen_at < $corte AND NOT EXISTS (SELECT 1 FROM orders WHERE customer_id = $1)`.
- **`purgeCustomers`** borra, en lotes de 50 por id y con el mismo punto 3, **las clientas que ya no tenían pedidos** antes de la pasada.
- **Pago tardío a la vez:** «Confirmar pago» bloquea la fila con `OrdersRepository.modify`. Si la pasada la bloqueó antes, la borra y confirmar responde 404. Si confirmar la tomó antes, la pasada la salta (`SKIP LOCKED`) o la encuentra con `payment_claimed_at` y no la selecciona.
- **Pedido nuevo a la vez:** el candado es el mismo que toma `create`, y la condición de `seen_at` excluye a la clienta recién registrada. Si la pasada borra a una clienta justo antes de que `register` corra, el `INSERT … ON CONFLICT` ya no choca y crea una fila nueva.
- **Orden de candados:** la pasada toma una sola clienta por vez dentro de su lote, en orden de id, y `create` toma una sola. No hay espera en ciclo.

**Alternativa descartada:** una sola transacción para todo. Retiene candados mientras corre y una falla a mitad deshace todo; con lotes, una falla deja borrado lo que ya se confirmó y la pasada siguiente sigue.

### D4. Cuentas sin uso

Decisión de este diseño: se construyen ahora, con `RETENTION_IDLE_ACCOUNT_DAYS=365` por omisión y la pasada en `simulate` por defecto (Open Questions).

- **`customer_accounts.last_sign_in_at`:** columna nueva, `NOT NULL DEFAULT now()`. La migración deja `now()` en las cuentas que existen, así que ninguna se borra antes de `RETENTION_IDLE_ACCOUNT_DAYS` días desde el despliegue; el `INSERT` de `TypeOrmCustomerAccountsRepository`, que no la nombra, sigue funcionando.
- **Quién la escribe:** `TypeOrmCustomerSessionStore.createSession`, que pasa a envolver en `dataSource.transaction(...)` el borrado de las vencidas, el `INSERT` de la sesión y `UPDATE customer_accounts SET last_sign_in_at = $1 WHERE id::text = $2` con el `createdAt` y el `userId` del registro de sesión. Si el `UPDATE` falla, la sesión no se crea. Toda entrada (contraseña, Google, enlace de contraseña, registro) abre la sesión por ahí. Un `userId` que no es una cuenta no actualiza nada.
- **Qué se borra:** cuentas con `last_sign_in_at` anterior al corte de cuentas **y sin ningún pedido abierto** (Términos). La pasada pide de a 50 ids y llama a `AccountEraserPort.erase(id)` por cada uno; el adaptador llama a `DeleteAccountUseCase`, que borra igual que cuando lo pide la clienta y lo anota (D11). Los pedidos quedan sin cuenta: con su nombre y su WhatsApp si se pagaron, y sujetos a D1 si no.

**Por qué en el almacén de sesiones:** es el único punto por el que pasan todas las formas de entrar. **Alternativa descartada:** leer `customer_sessions.last_active_at`; las sesiones vencidas se borran a los 30 días. **Alternativa descartada:** borrar en cascada desde SQL; saltaría `DeleteAccountUseCase` y su anotación.

### D5. Simulación, pasada real y comando

- `RunRetentionUseCase.execute({ mode, trigger })` con `mode` `SIMULATE` o `APPLY` y `trigger` `SWEEPER` o `CLI`.
- **`SIMULATE` solo lee:** llama a `count`, `countHeldByCase`, `countHeldByStock` y `countIdleAccounts`, que corren las mismas condiciones con `count(*)`, sin candados ni escrituras. No llama a `purgeOrders`, `purgeCustomers`, `idleAccounts` ni a `AccountEraserPort` (`erase`, `prune`): una prueba lo comprueba con dobles que fallan si se los llama.
- **`APPLY`:** llama a `purgeOrders`, `purgeCustomers`, a `idleAccounts(cutoffs, 50)` y `erase` hasta que la lista venga vacía o una vuelta no borre ninguna, a `countHeldByCase` y `countHeldByStock` (después de borrar, lo que quedó retenido) y, solo si el origen es `SWEEPER`, a `AccountEraserPort.prune`, que poda la anotación de D11 (el comando `retention --aplicar` no poda).
- Las dos devuelven un `RetentionReport` y lo guardan con `record`.
- **Comando:** `services/api/src/privacy/infrastructure/cli/retention.ts`, compilado a `dist/privacy/infrastructure/cli/retention.js`. Sin opciones simula; con `--aplicar`, borra aunque `RETENTION_PURGE` sea `off` o `simulate` (es un acto explícito del operador). Imprime una línea: `Borrado por plazo (simulación|real): pedidos <n>, clientas <n>, cuentas <n>, retenidos por un caso abierto <n>, retenidos por stock <n>`. La lógica vive en `runCommand(argv, useCase, print)`, que se prueba sin base. Script `retention` en `services/api/package.json`; en el servidor, `docker compose … exec api node dist/privacy/infrastructure/cli/retention.js`.

### D6. La pasada diaria corre solo en el servidor HTTP

`RetentionSweeper` (`services/api/src/privacy/infrastructure/schedule/retention-sweeper.ts`) **no** implementa `onApplicationBootstrap`: expone `start()`, que `services/api/src/main.ts` llama después de `app.listen`. Así ningún comando (`retention.js`, `seed-manager.js`, `reset-password.js`, la vuelta a aplicar borrados de D11) corre una pasada.

- `start()`: si `RETENTION_PURGE` es `off`, no hace nada; si no, corre una pasada y duerme 24 horas con `SLEEP`, que se aborta al cerrar. `simulate` pasa `SIMULATE` y `on` pasa `APPLY`.
- `onApplicationShutdown` aborta la pausa y espera la pasada en curso.
- Una pasada que lanza un error escribe `La pasada de borrado por plazo falló: <clase del error> <código si tiene>` (nunca el mensaje, que puede traer valores de filas) y la siguiente vuelve a intentar.

**Por qué al arrancar el servidor:** la API se reinicia en cada despliegue; repetir una pasada no cambia el resultado. **Por qué 24 horas fijas:** el plazo se cuenta en días. **Por qué `simulate` por defecto:** el borrado es irreversible; se enciende después de leer una simulación (Migration Plan).

### D7. Registro de cada pasada

- Tabla `retention_runs`: `id` uuid, `started_at`, `finished_at`, `mode` (`SIMULATE` | `APPLY`), `trigger` (`SWEEPER` | `CLI`), `never_paid_days`, `idle_account_days`, `orders_deleted`, `customers_deleted`, `accounts_deleted`, `orders_held_by_case` y `orders_held_by_stock`. En una simulación, los conteos son los que borraría.
- `record(run)` guarda la fila de cada pasada que termina. Una pasada que falla no guarda fila: queda su línea de error en el log de la API.
- La línea del log repite la del comando. Ninguna fila ni línea lleva ids, códigos de pedido, nombres, teléfonos ni correos.

### D8. Plazos en un solo lugar

Variables nuevas en `services/api/src/shared/infrastructure/config/env.schema.ts`, su prueba, `services/api/.env.example` y `deploy/.env.example`; `docker-compose.prod.yml` se las pasa a la API:

| Variable | Rango | Por defecto |
|---|---|---|
| `RETENTION_NEVER_PAID_DAYS` | 30 a 3650 | 90 |
| `RETENTION_IDLE_ACCOUNT_DAYS` | 90 a 3650 | 365 |
| `RETENTION_PURGE` | `off`, `simulate`, `on` | `simulate` |
| `BACKUP_KEEP_DAYS` | 1 a 90 | 14 |
| `ERASURE_LOG_PATH` | texto | `.erasures/cuentas-borradas.log` (en producción, `/data/registro/cuentas-borradas.log`) |

`BACKUP_KEEP_DAYS` ya la usa `deploy/backup.sh`; la API la lee para publicarla y para podar la anotación de borrados. Las dos la leen de la misma `deploy/.env`.

**Por qué mínimos de 30 y 90 días:** un valor como `RETENTION_NEVER_PAID_DAYS=0` por error borraría todo pedido cerrado en la primera pasada.

### D9. Ruta pública y `/privacidad`

- `GET /public/privacy-terms` (`PrivacyTermsController`, `@Public()`) responde con `GetPrivacyTermsUseCase` `{ neverPaidDays, idleAccountDays, backupDays }` y la cabecera de caché corta de `services/api/src/shared/infrastructure/http/cacheable-json.ts`.
- `apps/shop/src/lib/privacy-terms.ts`: `privacyTerms()` pide la ruta con un tiempo máximo de 3 s y devuelve `PrivacyTerms | null`; `null` si no responde, si el estado no es 200 o si un campo no es un entero positivo. Sin caché propia ni reintento (a diferencia de `checkoutRules()`): la página se visita poco y la API ya responde con caché corta.
- `/privacidad` suma la sección «Cuánto tiempo guardamos tus datos», entre «Quién lo ve» y «Cómo pedir que borremos tu cuenta». Con plazos:
  - «Si haces un pedido y no lo pagas, lo borramos con tu nombre, tu WhatsApp y tu dirección de entrega {neverPaidDays} días después de que se cierra.»
  - «Si no entras a tu cuenta en {idleAccountDays} días y no tienes un pedido en curso, la borramos. Tus pedidos pagados quedan, sin la cuenta.»
  - «Las copias de seguridad guardan lo borrado {backupDays} días más.»

  Sin plazos: «Borramos los pedidos que no se pagan y las cuentas que no se usan pasado un plazo. Escríbenos por WhatsApp para saberlo o para pedir que borremos tus datos antes.»
- La página ya nombra la dirección de entrega en «Qué guardamos» (lo suma `order-delivery`); este plan no toca esa lista.
- «Qué queda después de borrar» suma al final: «Los pedidos que nunca se pagaron se borran por plazo, como dice arriba.» Por eso el requisito «The privacy policy is public and linked» de `shop-account-pages` pasa a MODIFIED.

### D10. Ubicación de cada pieza

| Pieza | Capa | Archivo |
|---|---|---|
| `RetentionCutoffs` (objeto de valor: `fromDays(now, neverPaidDays, idleAccountDays)`, valida enteros positivos) | domain | `services/api/src/privacy/domain/value-objects/retention-cutoffs.vo.ts` |
| `RetentionReport`, `RetentionRun` | domain | `services/api/src/privacy/domain/retention-report.ts` |
| `RetentionRepository` + token `RETENTION_REPOSITORY` (`count`, `countHeldByCase`, `countHeldByStock`, `countIdleAccounts`, `purgeOrders`, `purgeCustomers`, `idleAccounts`, `record`) | domain | `services/api/src/privacy/domain/retention.repository.port.ts` |
| `AccountEraserPort` + token `ACCOUNT_ERASER` (`erase(accountId)`, `prune(before)`) | application | `services/api/src/privacy/application/ports/account-eraser.port.ts` |
| `RunRetentionUseCase`, `GetPrivacyTermsUseCase` | application | `services/api/src/privacy/application/use-cases/` |
| `RetentionSettings` + token (los valores de configuración) | application | `services/api/src/privacy/application/retention-settings.ts` |
| `SqlRetentionRepository` | infrastructure | `services/api/src/privacy/infrastructure/persistence/sql-retention.repository.ts` |
| `AccountsEraserAdapter` (llama a `DeleteAccountUseCase` y a `AccountErasureLog.prune`) | infrastructure | `services/api/src/privacy/infrastructure/accounts/accounts-eraser.adapter.ts` |
| `RetentionSweeper` | infrastructure | `services/api/src/privacy/infrastructure/schedule/retention-sweeper.ts` |
| Comando | infrastructure | `services/api/src/privacy/infrastructure/cli/retention.ts` |
| `PrivacyTermsController` | infrastructure | `services/api/src/privacy/infrastructure/http/privacy-terms.controller.ts` |
| `PrivacyModule` | composición | `services/api/src/privacy/privacy.module.ts` |
| `AccountErasureLog` + token `ACCOUNT_ERASURE_LOG` (`record`, `since`, `prune`) | application de `accounts` | `services/api/src/accounts/application/ports/account-erasure-log.port.ts` |
| `FileAccountErasureLog` | infrastructure de `accounts` | `services/api/src/accounts/infrastructure/erasures/file-account-erasure-log.ts` |
| Comando de volver a aplicar borrados | infrastructure de `accounts` | `services/api/src/accounts/infrastructure/cli/reapply-erasures.ts` |
| Fakes y contratos | testing | `services/api/src/privacy/testing/`, `services/api/src/accounts/testing/` |

`privacy` no importa código de `orders`, `customers` ni `accounts` fuera de infraestructura: el repositorio usa SQL sobre sus tablas, como `SqlOrderDeskReader`, y el adaptador importa `DeleteAccountUseCase` y `ACCOUNT_ERASURE_LOG` de `AccountsModule`, que los exporta.

### D11. Los borrados de cuentas vuelven a aplicarse después de restaurar

Restaurar una copia devuelve las cuentas borradas después de su fecha, a pedido o por plazo. Lo más chico que lo evita sin guardar datos de personas, y que vive en este plan:

- **Anotación fuera de la base:** `DeleteAccountUseCase` llama a `AccountErasureLog.record(accountId, now)` **antes** de borrar; `FileAccountErasureLog` agrega una línea `<fecha ISO>\t<uuid>` a `ERASURE_LOG_PATH` (sin correo, nombre ni teléfono). Si el borrado falla después, la línea de más no hace daño: volver a aplicarla da «no existe» y sigue. Si anotar falla, no se borra.
- **Dónde vive el archivo:** en producción, en el volumen `registro` de la API (`/data/registro`); `services/api/Dockerfile` crea esa carpeta con dueño `node`, igual que la de imágenes. No está en la base, así que restaurar no lo pisa.
- **Va en cada copia, sin depender de la API:** `deploy/backup.sh` suma `dump_erasures`, que escribe `cuentas-borradas.log` en la carpeta del día (y en `antes-de-restaurar-*`) leyendo el volumen `registro` desde `herramientas`, que lo monta en solo lectura en `/datos/registro`; así una copia se hace aunque la API esté caída, justo cuando más se necesita. Usa el mismo `.parcial` y `mv` que la base y las imágenes. Si el archivo todavía no existe, guarda uno vacío y la copia sigue. Entra en el archivo cifrado de fuera del servidor.
- **Volver a aplicar:** `reapply-erasures.js --desde <AAAA-MM-DD>` lee las líneas desde esa fecha y llama a `DeleteAccountUseCase.execute({ accountId, reapply: true })` por cada id: con `reapply` no anota otra vez, y una cuenta que no existe se salta. Imprime `Borrados vueltos a aplicar: <n> de <m>`. `deploy/restore.sh` hace dos pasos: (1) `merge_erasures`, con la API detenida y después de las migraciones, **une** las líneas del registro de la copia con las del volumen, sin repetir (`sort -u`), y escribe el resultado desde un contenedor de la API (`compose run --rm -T api`, usuario `node`) en un archivo aparte que reemplaza al original con `mv`: si se interrumpe, el registro de antes queda intacto. No se copia «solo si el volumen no tiene archivo»: un servidor nuevo que ya anotó un borrado lo perdería. Una copia hecha antes de que existiera este registro no trae el archivo y no es un error. (2) `reapply_erasures`, después de levantar: corre `reapply-erasures.js`; si falla, la restauración ya está hecha: lo dice así, imprime el comando para repetirlo y sale con 1.
- **Poda:** la pasada diaria real (`trigger: SWEEPER`) borra las líneas de más de `BACKUP_KEEP_DAYS + 1` días: ninguna copia es más vieja que eso. El comando `retention --aplicar` corre en otro proceso y no poda, para que un solo proceso reescriba el archivo y no se pierda una línea anotada a la vez.
- **Por qué en `accounts`:** el único que borra cuentas es `DeleteAccountUseCase`; anotar ahí cubre la ruta del Gerente y la pasada por plazo sin duplicar.

### D12. Pruebas de contrato por puerto

| Puerto | Implementación | Fake | Contrato |
|---|---|---|---|
| `RetentionRepository` | `SqlRetentionRepository` | `InMemoryRetentionRepository` | `retentionRepositoryContract(make)`: contra el fake en `services/api/src/privacy/testing/in-memory-retention.repository.spec.ts` y contra Postgres en `services/api/test/privacy/sql-retention.repository.e2e-spec.ts` |
| `AccountEraserPort` | `AccountsEraserAdapter` | `FakeAccountEraser` | `accountEraserContract(make)`: contra el fake en un `*.spec.ts` y contra el adaptador en `services/api/test/privacy/accounts-eraser.e2e-spec.ts` |
| `AccountErasureLog` | `FileAccountErasureLog` | `InMemoryAccountErasureLog` | `accountErasureLogContract(make)`: contra el fake y contra el archivo (en una carpeta temporal) en `services/api/src/accounts/testing/*.spec.ts` |
| `CustomersRepository` (amplía `register`) | `TypeOrmCustomersRepository` | `InMemoryCustomersRepository` | su contrato, con el caso de `seen_at` |

`make()` del repositorio devuelve `{ repo, seed, read }`: `seed.order({ status, statusSince, paid, claimed, attention, deliveryAddress, lineReservation, stockReservation, pendingCommand, customer })`, `seed.customer({ seenAt })` y `seed.account({ lastSignInAt, openOrder })` siembran; `read.orderExists(id)`, `read.customerExists(id)`, `read.addressExists(texto)` y `read.runs()` leen. En Postgres van primero los casos que siembran y leen.

## Risks / Trade-offs

- **[Un plazo mal puesto borra de más]** → Mínimos de 30 y 90 días, simulación por defecto y el Migration Plan pide leer una simulación antes de encender.
- **[Lo borrado sigue en las copias]** → Toda copia dura como máximo `BACKUP_KEEP_DAYS` días y `/privacidad` lo dice. Restaurar devuelve pedidos y clientas que la pasada siguiente vuelve a borrar si siguen fuera del plazo, y las cuentas borradas se vuelven a borrar con D11.
- **[Pago tardío de un pedido borrado]** → «Confirmar pago» responde 404 y el equipo crea un pedido nuevo desde el panel. Pasa solo después de `RETENTION_NEVER_PAID_DAYS` días sin pagar.
- **[Un caso o un stock que nunca se resuelve retiene el pedido]** → La simulación y cada pasada cuentan los retenidos. Si el número crece, el equipo los revisa.
- **[Cuenta borrada sin aviso]** → La tienda no manda correos. `/privacidad` lo dice y el plazo es largo.
- **[Huecos en los números de pedido]** → Ya se aceptan. Un número borrado no se reusa.
- **[La primera pasada real borra muchas filas]** → La simulación previa da el número y la copia del día anterior queda como respaldo durante `BACKUP_KEEP_DAYS` días.
- **[`AccountsModule` cambia el borrado]** → El contrato del borrado de cuentas corre contra el adaptador real en una e2e.

## Migration Plan

**En el apply** (con los grupos 1 a 5 de `production-deploy` aplicados):

1. Migración `1795300000001-AddRetention`, que corre después de `1795200000001` (`paid-order-hold`) y `1795200000002` (`order-delivery`): suma `customers.seen_at` (`NOT NULL DEFAULT now()` y un `UPDATE` de relleno), `customer_accounts.last_sign_in_at` (`NOT NULL DEFAULT now()`) y crea `retention_runs`. `down` borra la tabla y las dos columnas.

**En el servidor** (fuera del apply, cuando `production-deploy` tenga su grupo 6 hecho; lo hace quien opera el servidor, con el visto bueno del Gerente):

2. Desplegar con `deploy/install.sh` sin tocar `RETENTION_PURGE`: la pasada diaria simula.
3. Correr la simulación (`docker compose … exec api node dist/privacy/infrastructure/cli/retention.js`) y leer los cinco números. Si alguno no tiene sentido, no seguir.
4. Comprobar que existe la copia del día en `$BACKUP_DIR`.
5. Poner `RETENTION_PURGE=on` en `deploy/.env` y `deploy/install.sh --sin-construir`. La primera pasada real queda en `retention_runs`.

Vuelta atrás: `RETENTION_PURGE=simulate` apaga el borrado sin construir. Lo ya borrado solo vuelve restaurando una copia. El `down` de la migración quita las columnas y la tabla, y con ellas el registro de las pasadas; la versión anterior del código sigue funcionando con las columnas puestas, porque tienen valor por defecto.

## Open Questions

Valores de negocio que fijan los socios (hoja de ruta, «Decisiones abiertas»). Cambiarlos es cambiar una variable; el plan no cambia.

- **Plazo de los pedidos nunca pagados.** Opciones: 30, 90 o 180 días. Valor inicial: 90 días, contados desde que el pedido se cerró. Decide el dueño.
- **Cuentas sin uso: qué y cuándo.** Opciones: borrar la cuenta entera a los 180, 365 o 730 días sin entrar; borrar solo las cuentas sin ningún pedido pagado; no borrar cuentas por plazo (`RETENTION_PURGE` no las separa: habría que poner el plazo en 3650). Valor inicial: la cuenta entera a los 365 días sin entrar, nunca con un pedido abierto, con sus pedidos guardados sin la cuenta. Decide el dueño.
- **Qué se borra de un pedido nunca pagado.** Opciones: el pedido entero (D1) o solo el nombre y el teléfono, dejando el pedido para estadísticas. Valor inicial: el pedido entero. Elegir la segunda cambia D1 y suma tareas en `customers`, `orders` y el panel. Decide el dueño.
