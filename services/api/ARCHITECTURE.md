# Arquitectura del API (hexagonal)

Estándar obligatorio para todo lo que se construya en `services/api`. Lo hace cumplir el linter
(`.oxlintrc.json`) y lo exigen `openspec/config.yaml` y los changes de OpenSpec.

## 1. Regla de oro

Las dependencias apuntan **hacia adentro**:

```
infrastructure  →  application  →  domain
```

| Capa | Contiene | Puede importar |
|---|---|---|
| `domain` | Entidades, objetos de valor, errores de dominio, **puertos de repositorio** | Nada de frameworks ni de otras capas (solo TypeScript y `shared/domain`) |
| `application` | Casos de uso, DTOs de comandos/consultas/resultados, **puertos de servicios externos** | `domain` y los decoradores `@Injectable`/`@Inject` de `@nestjs/common`. Nunca infraestructura, TypeORM ni Express |
| `infrastructure` | Adaptadores: persistencia, HTTP, CLI, paquetes de terceros | Todo |

## 2. Estructura

```
src/
  <contexto>/                      un contexto delimitado: identity, catalog, orders...
    domain/
      entities/        user.entity.ts
      value-objects/   email.vo.ts  user-id.vo.ts  role.vo.ts
      errors/          invalid-email.error.ts
      users.repository.port.ts     interfaz + token del puerto de repositorio
    application/
      use-cases/       authenticate-staff.use-case.ts
      dtos/            authenticate-staff.command.ts  authenticate-staff.result.ts
      ports/           password-hasher.port.ts        (servicios externos)
    infrastructure/
      persistence/     user.orm-entity.ts  user.mapper.ts  typeorm-users.repository.ts
      http/            auth.controller.ts  login.request.dto.ts  login.response.dto.ts  roles.guard.ts
      cli/             assign-roles.ts
      external/        authentication-package.password-hasher.ts
    <contexto>.module.ts           raíz de composición
  shared/
    domain/            domain-error.ts  value-object.ts
    application/       use-case.ts
    infrastructure/    config/  database/  docs/  http/ (filtro de errores)
  <modulo-tecnico>/infrastructure/ health/ …   módulos sin dominio: solo infraestructura
```

> Los nombres de contexto (`identity`) y de archivo de arriba son **ejemplos**; los reales se
> crean en cada rebanada. Lo que sí es fijo es la estructura de capas y las reglas.

## 3. Puertos: interfaz + token

Las interfaces de TypeScript no existen en ejecución y Nest necesita un valor para inyectar, así que
cada puerto es una **interfaz y un token `Symbol` definidos juntos**:

```ts
// domain/users.repository.port.ts
export interface UsersRepository {
  findByEmail(email: Email): Promise<User | null>;
  save(user: User): Promise<void>;
}
export const USERS_REPOSITORY = Symbol('UsersRepository');
```

- Los puertos de **repositorio** pertenecen al dominio. Los de **servicios externos** (hash de
  contraseña, emisor de tokens, correo, reloj) a la aplicación.
- La **implementación** vive en `infrastructure` y solo se enlaza en el módulo:

```ts
// identity.module.ts
providers: [{ provide: USERS_REPOSITORY, useClass: TypeOrmUsersRepository }, AuthenticateStaffUseCase]
```

- El caso de uso recibe el puerto con `@Inject(USERS_REPOSITORY)` y no sabe quién lo implementa.

## 4. Objetos de valor

Inmutables, **autovalidados al crearse** y comparados **por valor**. Lanzan un error de dominio si
el valor no es válido; no existe una instancia inválida.

```ts
export class Email extends ValueObject<{ value: string }> {
  static of(raw: string): Email {
    const value = raw.trim().toLowerCase();
    if (!value.includes('@')) throw new InvalidEmailError(raw);
    return new Email({ value });
  }
  get value(): string { return this.props.value; }
}
```

## 5. DTOs: uno por capa, sin mezclar

| Dónde | Qué | Cómo |
|---|---|---|
| `infrastructure/http` | DTO de **petición** y de **respuesta** HTTP | Esquema Zod (`StandardSchemaValidationPipe`); es el único lugar donde se valida formato de transporte |
| `application/dtos` | **Comando**, **consulta** y **resultado** del caso de uso | Clases o interfaces de solo lectura, sin decoradores de transporte |
| `domain` | Entidades y objetos de valor | Nunca DTOs |

Los **mappers** convierten en cada frontera (`LoginRequestDto → AuthenticateStaffCommand`,
`UserOrmEntity ↔ User`, `AuthenticateStaffResult → LoginResponseDto`). Las entidades de TypeORM son
modelos de persistencia: **nunca entran al dominio** y el dominio **nunca sale por HTTP**.

## 6. Casos de uso

Una clase por caso de uso, nombre `<Verbo><Objeto>UseCase`, método `execute(input): Promise<output>`
(contrato `UseCase<Input, Output>` de `shared/application`). Sin lógica de negocio en controladores,
guards ni CLI: esos solo traducen entrada y salida. Las reglas de negocio que no dependen de ningún
puerto (invariantes) van en el dominio.

## 7. Errores

Los errores de negocio extienden `DomainError` (`ValidationError`, `NotFoundError`,
`ConflictError`, `ForbiddenError`…). Un **único filtro** en `shared/infrastructure/http` los traduce a
HTTP (400, 404, 409, 403). Ninguna otra capa conoce códigos HTTP.

## 8. Pruebas

| Capa | Cómo se prueba |
|---|---|
| `domain` | Unitarias puras: sin Nest, sin base de datos, sin *mocks* |
| `application` | Unitarias con **fakes en memoria** de los puertos |
| `infrastructure` | e2e con Postgres real (`pnpm test:e2e`, base `clic_moda_test`) |
| Puertos | **Prueba de contrato**: una misma suite (`xxxContract(factory)`) se ejecuta contra el *fake* y contra la implementación real, de modo que el fake no puede divergir |

Los **fakes en memoria y las suites de contrato** viven en `src/<contexto>/testing/` (fuera de las
tres capas, por eso pueden importar de todas). La suite `xxxRepositoryContract(label, make)` se
registra desde un `*.spec.ts` (contra el fake) y desde un `test/**/*.e2e-spec.ts` (contra la
implementación real). Cada llamada a `make` debe devolver un repositorio **vacío**.

Las migraciones generadas con `pnpm migration:generate` hay que revisarlas y cambiar su primera
línea a `import type { MigrationInterface, QueryRunner } from 'typeorm'`: en las e2e se cargan
directamente desde TypeScript y los tipos no existen en ejecución.

## 9. Nombres de archivo

`*.entity.ts`, `*.vo.ts`, `*.error.ts` (dominio) · `*.port.ts` · `*.use-case.ts` ·
`*.command.ts` / `*.query.ts` / `*.result.ts` / `*.request.dto.ts` / `*.response.dto.ts` ·
`*.mapper.ts` · `*.orm-entity.ts` · `typeorm-*.repository.ts` · `*.controller.ts` · `*.guard.ts`.

## 10. Cómo se hace cumplir

`.oxlintrc.json` define reglas `no-restricted-imports` por carpeta: una violación (p. ej. `domain`
importando `@nestjs/common`, o `application` importando `infrastructure`) hace fallar `pnpm lint` y
el commit, nombrando archivo e import. Además todo change de OpenSpec que toque el API debe ubicar
cada pieza en su capa y cada tarea indica la suya.

## 11. Checklist para una funcionalidad nueva

1. ¿Es una regla de negocio? → `domain` (entidad, objeto de valor, invariante).
2. ¿Hace falta algo externo (base de datos, correo, reloj)? → define el **puerto** (interfaz + token).
3. Caso de uso en `application` con su comando y su resultado; pruébalo con fakes.
4. Adaptadores en `infrastructure` (repositorio, controlador, CLI) y **prueba de contrato** del puerto.
5. Enlaza todo en el módulo del contexto.
6. `pnpm lint && pnpm test && pnpm test:e2e` en `services/api`.

## 12. Patrón: cola de comandos de escritura (inventario)

Las escrituras de stock no cambian el stock en la petición: **entran a una cola** y un procesador las aplica en orden. Así nunca se vende de más aunque lleguen muchas a la vez.

- **Entrada:** `POST /inventory/commands` valida, guarda un comando `PENDING` y responde **202** con `Location` y el cuerpo del comando. La cabecera `Idempotency-Key` (opcional; el panel siempre la envía) hace que un reintento con la misma clave y el mismo contenido devuelva el mismo comando; con la misma clave y otro contenido, conflicto. Sin clave no hay idempotencia.
- **Estados:** `PENDING → APPLIED | REJECTED` (final e inmutable). Motivos de rechazo: `INSUFFICIENT_STOCK`, `BELOW_RESERVED`, `NO_CHANGE`, `PROCESSING_FAILED`, y los de las reservas: `NOT_APPLICABLE`, `NOT_DUE` y `LINE_ALREADY_HELD` (§18).
- **Procesamiento:** `StockCommandProcessor` (sondeo `STOCK_QUEUE_POLL_MS`, se apaga con `STOCK_QUEUE_WORKER=off`) llama a `StockCommandProcessingPort.processNext`: **una transacción por comando** (reclamo con bloqueo consultivo y `SKIP LOCKED`, decisión de `StockPolicy`, actualización condicional del nivel, movimiento inmutable y estado final). Solo el comando más antiguo de cada variante puede procesarse; uno en espera de reintento bloquea a los posteriores de su variante.
- **Reintentos:** `attempts` se incrementa en su propia transacción antes de procesar; espera creciente, máximo 5 y luego `REJECTED` por `PROCESSING_FAILED`.
- **Salida:** el cliente consulta `GET /inventory/commands/:id` hasta un estado final (el panel lo hace y muestra "En cola" → "Listo" o el motivo del rechazo).
- **Capas:** `StockCommand`, `StockLevel`, `StockPolicy` y los objetos de valor en `domain`; casos de uso y puertos en `application`; adaptadores SQL, controladores y el procesador en `infrastructure`. Cada puerto tiene su prueba de contrato contra el fake y contra Postgres.

Para otra escritura crítica con el mismo riesgo de carreras (por ejemplo, reservas), reutiliza este patrón en vez de inventar otro.

## 13. Pruebas de flujos y de carga

- **Flujos** (`apps/admin/e2e`, `pnpm test:flows`): Playwright contra la API real con su propia base `clic_moda_flows`.
- **Carga** (`e2e/load`, `pnpm load`): k6 en Docker con cada servicio limitado a 0.5 CPU y 250 MB. Los umbrales (p95, p99, errores y que nunca se venda de más) hacen fallar la corrida; los números medidos están en el `design.md` de `catalog-warehouse`.

## 14. Patrón: imágenes (contexto `media`)

Una foto se sube una vez y la API genera, **al subirla**, los formatos que cada canal necesita (`link` 1200×630, `square`, `portrait`, `story`, y `thumb`, `card` y `logo` en WebP para la tienda; `logo` conserva la transparencia y entra completo en 640×320). No hay redimensionado bajo demanda.

- **Dominio:** `MediaAsset`, `MediaVariant`; objetos de valor `MediaFormat`, `FocalPoint`, `Framing`, `AltText`, `ImageDimensions`, `Revision`; `computeCrop` (función pura que el admin copia en `apps/admin/src/lib/crop.ts` con los mismos casos de prueba). Puerto `MediaAssetsRepository`.
- **Aplicación:** puertos `MediaStoragePort` (archivos) e `ImageProcessorPort` (sharp); casos de uso `UploadMedia`, `ChangeFocalPoint`, `DeleteMedia`, `ListMedia`, `GetMediaMaster`, `GetPublicVariant`, `PurgeObsoleteMedia`.
- **Infraestructura:** `TypeOrmMediaAssetsRepository`, `SharpImageProcessor`, `S3MediaStorage` (SeaweedFS, desarrollo) y `DiskMediaStorage` (producción, en un volumen de Docker), elegidos con `MEDIA_STORAGE=s3|disk`; controladores `MediaAdminController` (`/media`, solo Gerente) y `MediaPublicController` (`/public/media/:id/:formato-:rev.:ext`).
- **Privacidad:** se valida el tipo por los bytes, se corrige la orientación y se **quitan los metadatos (EXIF y GPS)**; la copia maestra nunca sale por la ruta pública.
- **Revisiones inmutables:** cambiar el enfoque crea la revisión siguiente; la anterior se conserva 30 días y se depura sola. Las variantes se sirven con `Cache-Control: public, max-age=31536000, immutable` y `ETag`.
- **Entrega:** navegador o rastreador → tienda `/m/*` (Astro) → API → disco (producción) o SeaweedFS (desarrollo). En producción las imágenes viven en el volumen `media` de `docker-compose.prod.yml`; SeaweedFS solo existe en desarrollo (solo `127.0.0.1:10002`) y la API es el único cliente del almacenamiento. Sin CORS y sin exponer el almacenamiento.
- **Pruebas:** cada puerto tiene su contrato (fake, disco y SeaweedFS real para el almacenamiento; fake y Postgres para el repositorio); e2e con la API real; flujos del admin con Playwright. Las e2e de la API guardan en disco; el contrato de S3 y una e2e completa usan SeaweedFS si hay claves en `.env`.
- **Variables:** `MEDIA_STORAGE`, `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `MEDIA_DISK_DIR` (API); `SITE_URL` (tienda, origen público para canonical y `og:image`; se lee al ejecutar) y `SHOP_URL` (admin, dominio de las vistas previas).

## 15. Patrón: configuración de la tienda (contexto `settings`)

- **Una sola fila** (`store_settings`, `id = 1`): `StoreSettingsRepository` solo tiene `find` y `save`; el `PUT` reemplaza todo.
- **Validación en el dominio:** cada campo es un objeto de valor (`BrandName`, `WhatsAppNumber`, `SocialUrl`, `BrandColor`…). `BrandColor` solo existe si cumple el contraste AA (`palette.ts`, función pura que el admin copia con los mismos casos fijos).
- **Errores por campo:** `UpdateSettingsUseCase` junta todos los campos inválidos (`IssueCollector`) y lanza `FieldValidationError`; el filtro global lo traduce a HTTP 422 con `issues: [{ field, message }]`.
- **Otro contexto por un puerto:** el logo y la imagen de compartir son solo identificadores; `MediaReferencesPort` (implementado en `infrastructure/media` sobre el repositorio de `media`) comprueba que existan y entrega la revisión para armar `/m/<id>/<formato>-<revisión>.<ext>`. `settings` no importa nada de `media` fuera de ese adaptador.
- **Lectura pública:** `@Public()` en el `GET`, `ETag` fuerte (huella del cuerpo) y `Cache-Control: public, max-age=15`; sin datos de pago ni privados.

## 16. Patrón: lectura pública del catálogo (contexto `catalog`)

- **Slug estable del producto:** se fija al registrar (`Slug.fromTextOrDefault` + `allocateSlug`, con sufijo `-2`, `-3`…) y no cambia al renombrar, para que los enlaces compartidos sigan valiendo. La migración rellena los existentes en TypeScript (autocontenida: una migración no importa código del proyecto) y una prueba comprueba que da lo mismo que el dominio.
- **Fotos en el agregado:** `Product.photos` (`ProductPhotos`: 0 a 8, sin repetidos, la primera es la principal) y la tabla `product_photos` sin clave foránea hacia `media_assets` (borrar una imagen no falla; el lector la omite). `PUT /catalog/products/:id/photos` solo Gerente.
- **Otro contexto por un puerto, sin N+1:** `MediaReferencesPort` (adaptador único `CatalogMediaReferencesAdapter` sobre `MediaAssetsRepository.findByIds`) resuelve las fotos de TODA la página con una consulta. Una e2e comprueba que el listado de 48 productos hace las mismas consultas que el de 3.
- **Modelo de lectura separado del de escritura:** `PublicCatalogReader` (SQL) devuelve `PublishedProduct`; los casos de uso `ListPublicCatalog`, `GetPublicProduct`, `ListPublicFilters` y `ListPublishedSlugs` arman un DTO público **por lista blanca** (una prueba compara las claves permitidas) para que un campo interno nuevo nunca se filtre. La definición de «publicado» es una sola y la usan el listado, el detalle, los filtros y el sitemap.
- **Disponibilidad como estado:** `availabilityOf` (`in_stock`, `low` de 1 a 3, `out`) y `aggregateAvailability` son funciones puras del dominio; nunca sale la cantidad.
- **Caché:** `sendCacheableJson` (`ETag` fuerte y `Cache-Control: public, max-age=15`) lo comparten la configuración y el catálogo. Peor caso entre un movimiento de stock y lo que ve el visitante: cola (200 ms) + 15 s de la API + 15 s de la tienda ≈ 30 s.

## 17. Patrón: tipos de movimiento y eventos (contexto `inventory` + `shared/infrastructure/events`)

- **La clase manda, el tipo explica.** `type` (`RECEIVE`, `WITHDRAW`, `ADJUST`) sigue siendo lo que usa `StockPolicy`; `type_code` apunta a `movement_types` (datos que el Gerente administra: el código sale del nombre y nunca cambia, la clase tampoco, no se borra, los de sistema no se desactivan; triggers lo garantizan en la base). Un comando acepta un tipo activo de su misma clase; uno ya aceptado se procesa aunque su tipo se desactive después.
- **Idempotencia compatible hacia atrás.** `fingerprintOf` solo agrega el código del tipo a la huella cuando NO es el de sistema de la clase; una prueba con la huella calculada antes del cambio lo vigila.
- **Saldo en el movimiento (kardex).** `balance_after` se escribe en `apply()` con el `on_hand` que devuelve la misma sentencia que cambia el stock; el último saldo de una variante es su stock. La migración rellena el histórico por `seq` y falla nombrando las variantes si no coincide.
- **Outbox transaccional.** `apply()` guarda el evento `stock.applied` (`StockApplied`, objeto de valor del dominio, sin motivo ni operador) con el MISMO `EntityManager` que cambia el stock y crea una entrega por cada suscriptor registrado en ese momento (`EventOutbox`, en `shared/infrastructure/events`). La aplicación de `inventory` no conoce las tablas.
- **Entregas.** `EventDispatcher` (apagable con `EVENT_DISPATCHER=off`) reclama una entrega con una sentencia ya confirmada que suma el intento y la reserva (`FOR UPDATE … SKIP LOCKED`), ejecuta al suscriptor fuera de esa transacción y la marca `executed`, la reprograma con espera creciente o, a los 5 intentos, la pasa a `needs_review`. Garantía: **al menos una vez**; un suscriptor debe ser idempotente por el id del evento. `seq` solo ordena dentro de una variante.
- **Suscriptores.** Se registran solos con `EventSubscriberRegistry.register(this)` desde el constructor de su proveedor, y `EventDispatcher` los inserta en `event_subscribers` en `onModuleInit`, antes de aceptar peticiones y también con el despachador apagado. Hay dos: `OrderEventsSubscriber` (`inventory.order-events`, convierte los eventos del pedido en comandos de reserva) y `ReservationEventsSubscriber` (`orders.reservation-events`, concilia el pedido con sus reservas). Los dos ignoran sin error los tipos que no manejan. Las pruebas de fallos usan además uno con errores inyectados (`failingSubscriber`).
- **Pruebas.** `EventDeliveriesPort` tiene suite de contrato (fake en memoria y Postgres); el contrato de procesamiento comprueba saldo y eventos con una secuencia mezclada; las migraciones se prueban con datos anteriores usando el ejecutor real de TypeORM (`undoLastMigration` por nombre).

## 18. Patrón: reservas y pedidos (contextos `inventory`, `orders` y `customers`)

- **La cola decide también las reservas (D2).** `RESERVE`, `RELEASE`, `EXPIRE` y `SELL` son comandos de `stock_commands` en el mismo carril por variante que los ingresos, salidas y ajustes: mismo orden de llegada, mismos reintentos y un solo reclamo. Tras reclamar, `TypeOrmStockProcessingAdapter` despacha por tipo: los tres de siempre siguen por `StockPolicy`; los cuatro nuevos van a `ReservationCommandHandler` (misma transacción, una función por tipo), que decide con `ReservationPolicy` y aplica con actualizaciones condicionales de `stock_levels`. `ReservationCommand` es una entidad aparte que comparte tabla; `CommandType` no se amplía. Las claves de idempotencia salen del id de la reserva (`RESERVE:<reserva>`, `RELEASE:<reserva>`, `SELL:<reserva>`, `EXPIRE:<reserva>:<vencimiento>[:<n>]`) y la de `EXPIRE` la arma `expireKey`. `OrderEventsSubscriber` convierte `order.placed` en `RELEASE` y luego `RESERVE`, `order.payment_confirmed` en `SELL` y todo evento con `release` en `RELEASE`, encolados juntos en una transacción. `order.returned` no lleva reserva: va a `EnqueueOrderReturnUseCase`, que encola un ingreso por cada par devuelto.
- **Máquina de la reserva (D5).** `StockReservation` (tabla `stock_reservations`) pasa por `ACTIVE`, `FROZEN`, `SOLD`, `RELEASED`, `EXPIRED` y `REJECTED`; los cuatro últimos son finales. «Solicitada» es el `RESERVE` pendiente en la cola. Una línea de un pedido no puede quedar `ACTIVE`, `FROZEN` o `SOLD` dos veces: lo impide el índice único parcial `(holder_ref, line_no)`, y el manejador lo consulta antes de insertar para decidir `LINE_ALREADY_HELD` sin disparar el índice. Un `RELEASE` que llega antes que su `RESERVE` deja una fila de cierre previo (`RELEASED` con 0 unidades) y el `RESERVE` tardío no aparta nada.
- **Máquina del pedido (D6).** `Order` (dominio puro) pasa por `RESERVING`, `RESERVED`, `CONFIRMING`, `PAID`, `CANCELLED`, `EXPIRED` y `REJECTED`: `RESERVING` y `CONFIRMING` son de tránsito y `EXPIRED` no es final, porque un pago tardío lo reabre. Toda acción sobre un pedido existente pasa por `OrdersRepository.modify(id, fn, now)`, que bloquea la fila, aplica la función pura, guarda y publica los eventos de la entidad en la misma transacción; `create` es la única otra escritura. Los hechos son `order.placed`, `order.reserved`, `order.payment_confirmed`, `order.paid`, `order.cancelled`, `order.rejected`, `order.expired`, `order.returned` (cierre con devolución, sección «La entrega de un pedido pagado») y `order.attention_required` (abrir un caso es guardar `attentionReason` y publicar este último).
- **Congelar al confirmar (D3).** «Confirmar pago» concilia, anota el pago, congela con `OrderReservationsPort.freezeAll` (escritura directa, todas o ninguna, sin cambiar unidades) y pasa a `CONFIRMING` publicando `order.payment_confirmed`; de ese evento sale el `SELL`. `FreezeHolderReservationsUseCase` congela sin plazo: una reserva `ACTIVE` que no ha vencido pasa a `FROZEN` sin `frozen_until`, una `FROZEN` no cambia y el barrido no la vence nunca. Un pedido `CONFIRMING` tampoco vence: si su venta no llega, sigue `CONFIRMING` con `SALE_NOT_APPLIED` y sus pares apartados hasta que se vende o una persona lo cancela. Si no se puede congelar, empieza un pago tardío: un intento nuevo para las líneas no vendidas, que deja `PAYMENT_TO_CONFIRM` si el par sigue libre y `LATE_PAYMENT_NO_STOCK` si no. Cada paso toma su propia hora del reloj y nunca retiene dos conexiones a la vez.
- **El barrido y las generaciones de `EXPIRE` (D4).** `ReservationSweeper` (`RESERVATION_SWEEP_MS`; se apaga con `RESERVATION_SWEEPER=off`) llama a `SweepDueReservationsUseCase`, que toma hasta 100 vencidas y encola un `EXPIRE` por reserva; nunca cambia un estado. Si un `EXPIRE` queda `NOT_DUE` o agota sus reintentos, la reserva avanza su generación (`expire_attempts`) y no se vuelve a encolar hasta `expire_retry_at`, 60 s después (`EXPIRE_RETRY_SECONDS`). Una pasada que crea 100 comandos no espera, y la espera usa el token `SLEEP`, que se aborta al cerrar la app. `overdueReservations` en `GET /inventory/queue` cuenta las reservas retenidas de más.
- **Conciliación por estado real (D6).** Un aviso `reservation.*` solo despierta al pedido (`ReservationEventsSubscriber` toma el titular y la reserva y llama a `ReconcileOrderUseCase`): el caso de uso lee todas las reservas del titular con `listByHolder` y `Order.reconcile` aplica las reglas de líneas y después la tabla de conciliación, así que un aviso perdido, repetido o fuera de orden no cambia el resultado. Si la lectura falla, `reconcileWithoutRead` aplica solo el plazo de `RESERVING` (`ORDER_RESERVING_TIMEOUT_SECONDS`). `OrdersReconciler`, con el periodo y el interruptor del barrido, recorre por id los pedidos `RESERVING`, `RESERVED` y `CONFIRMING`, 100 por pasada, con `ReconcileOpenOrdersUseCase`. Confirmar el pago de un pedido `CANCELLED` o `REJECTED` anota el pago, guarda `PAYMENT_ON_CLOSED_ORDER` y responde 409.
- **La respuesta en la misma petición (D7).** `PlaceOrderUseCase` y `ConfirmPaymentUseCase` escriben y esperan con `SettleWaiterPort` (`PollingSettleWaiter`, sondeo de 100 ms) hasta `ORDER_SETTLE_WAIT_MS`. Con el pedido estable responden 201 o 200; si la espera se agota, 202 con el pedido en tránsito y quien llama consulta `GET /orders/:id`. Los resultados llevan `customerId` y nunca teléfono ni nombres: el contacto lo suma el controlador con `GetOrderContactUseCase`.
- **El tope, la idempotencia y los candados (D8).** `POST /orders` exige `Idempotency-Key`: la misma clave con el mismo contenido devuelve el pedido original y con otro contenido da `ORDER_IDEMPOTENCY_CONFLICT`. `OrdersRepository.create` hace todo en una transacción y en este orden: candado por clave, candado por clienta y conteo de pares (solo con origen `AGENT`, `ORDER_MAX_PAIRS_PER_CUSTOMER`), consumo del código y alta del pedido. Los espacios de candado viven en `shared/infrastructure/database/advisory-locks.ts`: `NS_ENQUEUE`, `NS_PROCESS`, `NS_ORDER_CUSTOMER` y `NS_ORDER_IDEMPOTENCY`.
- **El código del carrito y el límite por IP (D9).** `POST /public/carts` emite un código de 8 caracteres (`CartCode`, 40 bits) que vale `CART_TTL_SECONDS` y no se gasta al leerlo: se consume al crear el pedido, aunque luego quede `REJECTED`. Precio y disponibilidad se recalculan con `CatalogPricingPort`. Al emitir se purgan hasta 100 carritos vencidos, sin temporizador propio. Un solo `ThrottlingModule` registra los throttlers `login` y `cart-issue`, y cada guard cuenta solo el suyo. `configureHttp` fija `trust proxy` desde `TRUST_PROXY` y lo llaman `main.ts` y `startApp`, así que las e2e prueban la misma configuración que producción.
- **Las clientas (D10).** `customers` guarda a la clienta por su teléfono en E.164 (`RegisterCustomerUseCase` es idempotente y no tiene ruta HTTP). `orders` la usa por `CustomerDirectoryPort`, que traduce los errores de validación a `FieldValidationError` en `customer.phone` y `customer.name`. El teléfono nunca viaja en un evento.
- **El pedido de la tienda y la lista del personal.** El origen `WEB` se suma a `AGENT` y `STAFF`, y el tope de pares por teléfono vale para todo origen salvo `STAFF` (`PlaceOrderUseCase` pasa `pairLimit` nulo solo a `STAFF`). El tope global de la web viaja en `CreateGuard.webHoldLimit` (de `WEB_HOLD_PAIRS_LIMIT`, solo para pedidos `WEB`) y `OrdersRepository.create` lo revisa al contar los pares apartados sin pago. `PlaceWebOrderUseCase` resuelve los SKU con `CatalogPricingPort.variantIdsBySku` y delega en `PlaceOrderUseCase`. `GetPublicOrderUseCase` y `PlaceWebOrderUseCase` devuelven la vista pública con `toPublicOrder`, una lista blanca de campos sin datos de la clienta. `OrderCode` deriva el código legible (`A-0001`) de `number`, sin guardarlo aparte. Los throttlers `web-order` y `web-order-no-ip` (`WebOrderThrottlerGuard`) limitan `POST /public/orders` por IP y sin IP, y `web-order-read` (`PublicOrderReadThrottlerGuard`) limita `GET /public/orders/:id`. `GetCheckoutRulesUseCase` sirve `GET /public/checkout-rules`. `ListOrdersUseCase` arma `GET /orders` con `OrderDeskReader` (grupos, páginas, volumen web y búsqueda clasificada por `classifyDeskQuery`). `DescribeOrderLinesUseCase` suma a las respuestas del personal `productName`, `slug`, `size`, `color` y `photo` (`{ id, revision, alt }`) con `LineDescriptionsPort`.

- **La entrega de un pedido pagado.** El paso (`delivery_status`: `PENDING`, `PREPARED`, `SENT`, `DELIVERED`, `RETURNED`) es un dato aparte del estado: el pedido sigue `PAID`, con la hora y la persona de cada paso (`prepared_*`, `sent_*`, `delivered_*`, `returned_*`). `RETURNED` (cerrado con devolución) es un paso y no un `OrderStatus`: el pago existió y las reservas ya son ventas, así que la conciliación, la cancelación y los topes lo siguen viendo `PAID`. La modalidad (`delivery_mode`) puede ser `DELIVERY` (Yango), `PICKUP` o `TERMINAL`. El recojo va de `PENDING` a `PREPARED` y a `DELIVERED`; el domicilio y la terminal pasan además por `SENT`.
  - **Funciones puras de `domain`.** Cada una devuelve un resultado y no lanza: `markPreparedChange`, `markSentChange`, `markDeliveredChange` y `setDeliveryChange` (`order-delivery.ts`), `stepBackChange` (`order-delivery-back.ts`), `reportProblemChange` y `solveProblemChange` (`order-problem.ts`), `returnChange` (`order-return.ts`) y `setNoteChange` y `setTrackingChange` (`order-texts.ts`). Los resultados son `DONE`, `SAME` y `CONFLICT`, y según la función `PROBLEM_OPEN`, `ADDRESS_MISSING` o `INVALID`. Repetir un paso es `SAME`: no cambia nada, no agrega historial y no publica eventos. Volver un paso lleva la hora del paso que se deshace (`at`): si otra persona ya lo rehízo, es `CONFLICT` y no se pierde su trabajo. Los valores nuevos son `DestinationCity`, `RecipientPhone`, `PickupTime` y `DispatchText` (`value-objects/`); `REQUEST_MODES` (`DELIVERY`, `PICKUP`) es lo que valida `application/support/order-request.ts`, así que la tienda no ofrece terminal.
  - **El historial se escribe con el cambio.** `Change` suma `log` y `Order` lo acumula como los eventos (`pullLog()`); `OrdersRepository.modify` lo guarda en `order_delivery_log` en la misma transacción. Un paso nunca queda sin su historial ni al revés. Guarda nombres de datos y notas, nunca teléfonos ni direcciones.
  - **Casos de uso.** `AdvanceDeliveryUseCase` (`prepared`, `sent`, `delivered`), `StepBackDeliveryUseCase`, `SetDeliveryUseCase`, `SetOrderTextUseCase`, `OrderProblemUseCase` y `ReturnOrderUseCase` lo hacen todo en un solo `modify`. `DescribeStaffOrderUseCase` arma toda respuesta del personal (`StaffOrderView`, sin `linkCode`) y suma el estante y el estado de los pares devueltos. `GetDispatchBoardUseCase` lee el tablero y `GetOrderHistoryUseCase` el historial.
  - **Rutas.** `GET /orders/dispatch`, `GET /orders/:id/history`, `POST /orders/:id/prepared`, `sent`, `delivered`, `step-back`, `problem` y `problem/solved`, `PUT /orders/:id/delivery`, `note` y `tracking`, para Atención, Gerente y Despacho; `POST /orders/:id/return`, solo Atención y Gerente. Despacho solo actúa sobre `PAID` (si no, 404). Todas responden 200 con el pedido. `GET /orders` suma al filtro por paso los valores `open` (por entregar) y `closed` (entregados y cerrados), siempre sobre `PAID`.
  - **Los lectores nuevos.** `DispatchBoardReader` (`domain/dispatch-board.reader.port.ts`, `SqlDispatchBoardReader`) trae todo lo abierto en una consulta, sin páginas, con tope de 300; la urgencia y el orden son funciones puras (`dispatch-alert.ts`, `dispatch-sort.ts`). `OrderHistoryReader` (`SqlOrderHistoryReader`) une `users` para el nombre. `ShelfLocationsPort` (`SqlShelfLocations`) lee el estante en `stock_levels` y `ReturnRestockPort` (`SqlReturnRestock`) lee `stock_commands`: son SQL de lectura, y `orders` no importa código de `inventory`. `OrderDeskReader` suma las horas de cada paso, la cita y la ciudad. Cada uno tiene su prueba de contrato (fake y Postgres).
  - **Los datos del envío.** `dispatchDataOf(order)` arma `OrderDispatchData` (ciudad, quién recibe, nota, seguimiento, problema y nota del cierre). Solo sale en el contacto del personal y en el resultado de la entrega, nunca en `OrderResult`: `order-results-whitelist.spec.ts` lo vigila. La vista pública, «Mis pedidos», `public-order.ts`, `chat-order.ts` y lo que lee el agente de ventas no cambian: solo llevan el paso. La dirección (`DeliveryAddress`, 5 a 300 caracteres) y el teléfono de quien recibe nunca viajan en eventos ni en registros. La migración `1795700000001-ExtendOrderDispatch` agrega las columnas, la tabla `order_delivery_log` y los `CHECK`; su reversa conserva los pedidos (pasos nuevos a los más cercanos) y pierde historial, notas y citas.
  - **Los pares que vuelven.** Cerrar con devolución publica `order.returned` con las líneas marcadas. `OrderEventReader` lo lee y `OrderEventsSubscriber` llama a `EnqueueOrderReturnUseCase` (`inventory/application/use-cases`), que por cada línea encola un `StockCommand` de ingreso (clave `order-return:<orderId>:<lineNo>`, idempotente) por la cola de la sección 12, con el tipo `CUSTOMER_RETURN` o `RECEIVE` si ese está desactivado. No usa `EnqueueStockCommandUseCase`: un par devuelto se cuenta aunque su variante esté apagada. Ese tipo de evento no lleva `reservationId` y no sigue el camino de las reservas. Si el ingreso falla, la página del pedido lo dice y una persona lo registra.
  - **Las devoluciones de dinero (`order-refunds`).** Toda devolución es en dinero: no hay saldo, crédito ni nota a favor. Cada una tiene su estado (`OrderRefund`: `DUE`, `DONE` o `VOID`), aparte del estado del pedido y del paso de la entrega, y un pedido puede tener varias (`OrderProps.refunds`). El motivo es `RETURN` (cerrar con devolución), `UNUSED` (pago en un pedido cancelado o rechazado), `PAIRS` (un par apartado, con sus `RefundLine`) o `EXTRA` (otro motivo); las dos primeras nacen solas y a un pedido le cabe como mucho una `UNUSED`. Las reglas son funciones puras de `domain` que devuelven `Change` más un resultado: `openRefundChange` (`order-refund-open.ts`), `settleRefundChange`, `reopenRefundChange` y `voidRefundChange` (`order-refund-settle.ts`), con las cuentas en `order-refund.ts` (`unitsOut`, `unitsLeft`, `pairsCents`). Registrar y quitar llevan una `key` (uuid) que se guarda en `last_key`, y corregir lleva la hora que se vio (`at`): así una respuesta perdida repite sin duplicar, y un reintento tardío o un segundo teléfono reciben `ORDER_REFUND_CONFLICT` (409) en lugar de pisar el cambio. `no` es el siguiente número del pedido. `order-return.ts`, `order-cancel.ts` y `order-confirm.ts` abren la devolución que les toca, y `cancel` recibe quién cancela. Los casos de uso son `OpenRefundUseCase`, `SettleRefundUseCase`, `ReopenRefundUseCase` y `VoidRefundUseCase`, con `POST /orders/:id/refunds`, `/:no/done`, `/:no/reopen` y `/:no/void` en `order-refunds.controller.ts`, solo para Atención y Gerente; Despacho solo las ve. `OrdersRepository` guarda y lee `refunds` sin puerto nuevo (en consultas aparte, después del bloqueo), y `visibleState` suma el número y el estado de cada devolución viva. Las tablas son `order_refunds` y `order_refund_lines` (migración `1795800000001-AddOrderRefunds`, con las reglas en `CHECK`); su reversa borra las dos tablas y las anotaciones `REFUND_*` del historial. La lista (`OrderDeskReader`) suma el grupo `refund`, `refundDue` y `refundsDue`; el tablero resta los pares apartados; `IDLE_ACCOUNT` no borra una cuenta con una devolución `DUE`. La vista pública (`PublicOrderView`) lleva `refunds` sin las `VOID` y sin personas, medio ni notas; «Mis pedidos», `ChatOrderResult` y lo que lee el agente no las llevan, y `order-results-whitelist.spec.ts` y las claves prohibidas del agente lo vigilan. Las notas y las personas de una devolución nunca salen de las rutas del personal.
  - **Los pares que se apartan.** Una `PAIRS` con líneas `restock` publica `order.pairs_returned` (`OrderPairsReturned`), con `refundNo`, `returnedBy` y las líneas, y sin datos personales. `OrderEventReader` lo lee como otra forma de `RETURNED` y `OrderEventsSubscriber` llama al mismo `EnqueueOrderReturnUseCase`. La clave del ingreso es `order-return:<orderId>:<lineNo>` sin `refundNo`, como hasta ahora, y `order-refund:<orderId>:<refundNo>:<lineNo>` con él: dos devoluciones de una misma línea suman dos veces, y una entrega repetida, ninguna. `order.returned` ahora lleva los pares que quedan (`unitsLeft`), no los de la línea. `ReturnRestockPort.statusOf` recibe `refs` (`refundNo` o null, y `lineNo`) para decir el estado de cada ingreso. Quitar una devolución no descuenta el stock: el par pudo venderse.
- **El código de enlace y el pedido en vivo.** Cada pedido lleva `link_code` (10 caracteres Crockford base32, 50 bits, `OrderLinkCode`, en `orders` con `UQ_orders_link_code` y `CK_orders_link_code`); la migración `1795500000001-AddOrderLinkCode` lo rellena en los pedidos que ya existen. Es el enlace corto de la clienta: `GET /public/orders/:id` y `GET /public/orders/:id/live` aceptan el uuid o el código (`findWebOrder`, solo pedidos `WEB`; `FindPublicOrderIdUseCase` resuelve el uuid para el aviso). `linkCode` sale en la vista pública y en «Mis pedidos», nunca en las respuestas del personal (`toOrderResponse` lo quita) ni en lo que lee el agente de ventas (`ChatOrderResult`). `OrdersRepository.modify` calcula `visibleState` (`status:deliveryStatus:deliveryMode`) y, con la transacción ya cerrada, avisa `order:<id>` por `LiveChangesPort` solo si cambió. `GET /customer/orders/:id/account-link` (`GetOrderAccountLinkUseCase`, `OrderAccountLinksPort.linkStateOf`) responde `MINE`, `AVAILABLE` o `NONE` sin decir de quién es un pedido ajeno. El límite de lectura por IP agrupa las direcciones IPv6 por /64.

- **Los puertos, su implementación y su fake.** Cada uno tiene su prueba de contrato, que corre contra el fake (en un `*.spec.ts`) y contra Postgres (en un `test/**/*.e2e-spec.ts`):

| Puerto | Implementación | Fake |
|---|---|---|
| `StockReservationsRepository` | `TypeOrmStockReservationsRepository` | `InMemoryStockReservations` |
| `ReservationCommandsRepository` | `TypeOrmReservationCommandsRepository` | `InMemoryReservationCommands` |
| `OrdersRepository` (`create` recibe `CreateGuard.webHoldLimit`) | `TypeOrmOrdersRepository` | `InMemoryOrdersRepository` |
| `CartsRepository` | `TypeOrmCartsRepository` | `InMemoryCartsRepository` |
| `CustomersRepository` | `TypeOrmCustomersRepository` | `InMemoryCustomersRepository` |
| `OrderReservationsPort` | `InventoryOrderReservationsAdapter` (sobre `FreezeHolderReservationsUseCase` y `ListHolderReservationsUseCase`) | `FakeOrderReservations` |
| `CustomerDirectoryPort` | `CustomersDirectoryAdapter` | `FakeCustomerDirectory` |
| `CatalogPricingPort` (suma `variantIdsBySku`) | `SqlCatalogPricing` | `FakeCatalogPricing` |
| `LineDescriptionsPort` | `SqlLineDescriptions` | `FakeLineDescriptions` |
| `OrderDeskReader` | `SqlOrderDeskReader` | `InMemoryOrderDeskReader` |
| `SettleWaiterPort` | `PollingSettleWaiter` | `ImmediateSettleWaiter` |
| `ClockPort` (en `shared`) | `SystemClock` | `FakeClock` |

- **El soporte de pruebas.** `startApp({ env, overrides, beforeInit })` sustituye la configuración y los proveedores (el `FakeClock` en `CLOCK`, `FakeSleep` en `SLEEP`) y corre un gancho antes de iniciar. `useTestDatabase` apaga la cola, el despachador, el barrido y la conciliación y deja `ORDER_SETTLE_WAIT_MS=0`; la prueba avanza el trabajo con `drainAll` (cola y entregas hasta que no quede nada), vence reservas con `expireNow`, deja una entrega en «necesita revisión» con `failingSubscriber` y lleva un pedido a un estado con `bringOrderTo`. Un TTL de reserva menor que 121 exige fijar también `ORDER_RESERVING_TIMEOUT_SECONDS: '5'`. `docs/database.dbml` se compara con la base en `test/docs/dbml.e2e-spec.ts`.
- **La vuelta atrás.** El código anterior no puede leer un comando de reserva pendiente, y uno solo frena la cola de todas las variantes. El orden es: 1) poner `RESERVATION_SWEEPER=off` y `EVENT_DISPATCHER=off` y dejar de crear pedidos; 2) esperar a que no quede ningún comando de reserva pendiente, con una consulta por tipo, porque `GET /inventory/queue` cuenta todos juntos:

  ```sql
  SELECT count(*) FROM stock_commands WHERE status = 'PENDING' AND type IN ('RESERVE','RELEASE','EXPIRE','SELL');
  ```

  3) cerrar las reservas vivas en una transacción, dejando `reserved` coherente:

  ```sql
  BEGIN;
  UPDATE stock_levels sl SET reserved = sl.reserved - r.units
    FROM (SELECT variant_id, sum(units) AS units FROM stock_reservations
          WHERE status IN ('ACTIVE','FROZEN') GROUP BY variant_id) r
    WHERE sl.variant_id = r.variant_id;
  UPDATE stock_reservations SET status = 'RELEASED', resolved_at = now() WHERE status IN ('ACTIVE','FROZEN');
  COMMIT;
  ```

  4. solo entonces volver al código anterior. El `down` de la migración `1794900000001` se niega a correr si existe algún comando de reserva; si ya hubo ventas, el esquema se queda y se vuelve atrás solo el código.

- **`seen_at` de la clienta.** `CustomersRepository.register` renueva `customers.seen_at` en cada llamada (también en la que no cambia nada); el borrado por plazo (sección 21) lo lee.

## 19. Patrón: cuentas de clienta (contexto `accounts`)

- **Un contexto aparte del personal (D1).** `accounts` tiene sus tres capas y sus tablas (`customer_accounts`, `customer_sessions`, `customer_oidc_logins`, `customer_password_resets`, `customer_wishlist_items`, `customer_carts` y `orders.account_id`, todo en la migración `1795100000001`). No usa `users` ni `customers`. `accounts` no importa nada interno de `identity` (solo el decorador `@Roles` en sus rutas del equipo) y `identity` no importa nada de `accounts`.
- **La configuración raíz del paquete (D6).** `AuthenticationModule.forRootAsync` vive en `src/authentication/authentication-root.module.ts`, un módulo sin dominio junto a `app.module.ts`. Junta las opciones del personal y `buildCustomerAuthenticationOptions(settings, clock)`, con `ClockModule` importado porque no es global. Cada contexto registra sus almacenes desde su módulo: `accounts`, `sessions` y `oidcStates`. `identity` ya no registra ninguno: la sesión del personal es la sección 24.
- **La sesión de clienta (D7).** Cookie `clic_customer_sid`, sin `Secure` y sin prefijo. La sesión vive en `customer_sessions` y se cierra a los 365 días **sin uso**, no desde que se abrió: `idleTtl` de 365 días, `touchInterval` de 1 hora y un `absoluteTtl` de 100 años, porque el paquete siempre pide un tope. El plazo es una constante que comparten las opciones y el almacén; no sale de `RETENTION_IDLE_ACCOUNT_DAYS`. La tienda alarga su propia cookie a 400 días en cada página con sesión, y la API es quien decide cuándo vence. Solo la tienda llama a la API, por la red interna, y copia cada cookie a una propia. `CustomerSessionsPort` abre, renueva y cierra la sesión **dentro de un controlador**, que es donde el paquete conoce la petición: los casos de alta y de entrada no abren la sesión, la abre el controlador con `open(accountId)`. Con Google, el paquete (`OidcService`) abre la sesión en `finish`; `CustomerOidcResolver` (registrado como el manejador `oidc`) solo resuelve la cuenta y rechaza con 403 si Google no afirma el correo como verificado. `oidc.providers` es una función: con Google apagado da `undefined` y las rutas responden 404.
- **Separación del personal sin depender del orden de los guards (D8).** `shared/infrastructure/auth/customer-session.ts` tiene `CustomerPrincipal`, la marca `CUSTOMER_ROUTE`, `CustomerSessionProvider` (base que solo lee la cookie en una ruta marcada) y `@CustomerRoute({ optional? })`. `CustomerSessionAuth` (`order` 1) la extiende y comprueba que la cuenta exista. **Una ruta de clienta lleva `@CustomerRoute()`; una del personal no lleva `@Public()` ni `@CustomerRoute`**, así que una sesión de clienta nunca abre una ruta del personal ni un token del personal una de clienta. `POST /public/orders` y `POST /customer/auth/logout` usan `optional: true`. `test/accounts/route-separation.e2e-spec.ts` saca la tabla de rutas de los metadatos de Nest (`test/support/routes.ts`) y lo comprueba en las dos direcciones.
- **El correo identifica la cuenta y el WhatsApp lo valida una persona (D2, D5).** El correo se guarda normalizado y es único; solo Google lo da por verificado, y si Google llega a una cuenta de contraseña con el correo sin verificar, Google gana (quita contraseña y WhatsApp, cierra sesiones y conserva carrito, lista y pedidos). El WhatsApp es un dato del perfil; Gerente y Atención lo validan a mano (`ValidateWhatsAppUseCase`: fecha, autor y un índice único parcial) y entonces se enlazan los pedidos `WEB` sin cuenta de ese número.
- **La excepción de importación (D5).** `accounts/infrastructure/orders/orders-phone-links.adapter.ts` importa `LinkWebOrdersByPhoneUseCase`, que exporta `OrdersModule`, y es la única importación de `orders` que hace `accounts`. `orders` no importa nada de `accounts`; las dos comparten `shared/infrastructure/auth/customer-session.ts`. Con `catalog` pasa igual: `CatalogWishlistProducts` solo llama casos de uso (`FindPublishedProductIdUseCase`, `ListPublicCardsUseCase`).
- **El enlace de contraseña del equipo (D10).** `CreateResetLinkUseCase` guarda solo el SHA-256 de un token de 256 bits, con 60 minutos de vida y un solo uso, e invalida los anteriores de la cuenta; `UseResetLinkUseCase` valida la contraseña antes de gastar el enlace y, en una transacción, lo marca usado, pone la contraseña y cierra las sesiones. El token solo sale en la respuesta que lo crea (`no-store`).
- **Los pedidos de la cuenta (D11).** El pedido nace con su cuenta (`PlaceOrderCommand.accountId`, que `requestHashOf` no lee) y `OrdersRepository.create` revisa el tope de 2 pares por cuenta en la misma transacción. `OrderAccountLinksPort` (reclamar un pedido y enlazar por número) es una **excepción a «toda acción sobre un pedido pasa por `modify`»**: enlaza con una escritura condicional que no cambia el estado ni publica eventos. El historial lo lee `AccountOrdersReader`, no `OrderDeskReader`, para que el teléfono y los nombres nunca puedan salir.
- **Límites (D12).** Tres throttlers más: `customer-auth` (por IP, compartido por registrarse, entrar, Google y el enlace), `customer-login` (por correo normalizado al entrar; por cuenta al cambiar la contraseña; un texto que no es correo no cuenta) y `web-order-account` (por cuenta, con o sin IP). Como los guards de `@nestjs/throttler` arman la clave con la clase y el método, los de `accounts` sobrescriben `generateKey` para que las rutas compartan el cupo.
- **El registro de borrados y la última entrada.** `ACCOUNT_ERASURE_LOG` (`FileAccountErasureLog`, en `ERASURE_LOG_PATH`) guarda una línea por cuenta borrada y `DeleteAccountUseCase` la escribe antes de borrar; `createSession` y `touchSession` anotan el uso en `last_sign_in_at`. **Regla: la cuenta antes que las sesiones.** `createSession` anota el ingreso en la cuenta antes de borrar las sesiones vencidas (las de más de 365 días sin uso, además de las de `expires_at` pasado) y el borrado salta las filas ocupadas con `FOR UPDATE SKIP LOCKED`; `touchSession` actualiza la sesión y la cuenta en una sola sentencia, y la parte de la cuenta también salta las filas ocupadas. Así todos los caminos toman la cuenta primero, como el cambio de contraseña con un enlace y la toma de la cuenta con Google, y Postgres no corta ninguno por un bloqueo cruzado. La pasada diaria que los usa la arranca `main.ts` (sección 21).
- **Los puertos, su implementación y su fake.** Cada uno tiene su prueba de contrato contra el fake (en un `*.spec.ts`) y contra Postgres (en un `test/**/*.e2e-spec.ts`):

| Puerto                               | Implementación                                                 | Fake                          | Contrato                                                                                                                                                                                       |
| ------------------------------------ | -------------------------------------------------------------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CustomerAccountsRepository`         | `TypeOrmCustomerAccountsRepository`                            | `InMemoryCustomerAccounts`    | `customerAccountsContract`                                                                                                                                                                     |
| `PasswordResetsRepository`           | `TypeOrmPasswordResetsRepository`                              | `InMemoryPasswordResets`      | `passwordResetsContract`                                                                                                                                                                       |
| `WishlistRepository`                 | `TypeOrmWishlistRepository`                                    | `InMemoryWishlist`            | `wishlistContract`                                                                                                                                                                             |
| `SavedCartsRepository`               | `TypeOrmSavedCartsRepository`                                  | `InMemorySavedCarts`          | `savedCartsContract`                                                                                                                                                                           |
| `CustomerPasswordHasherPort`         | `PackageCustomerPasswordHasher`                                | `FakePasswordHasher`          | `passwordHasherContract` (los dos en `*.spec.ts`)                                                                                                                                              |
| `ResetTokensPort`                    | `RandomResetTokens`                                            | `FakeResetTokens`             | `resetTokensContract` (los dos en `*.spec.ts`)                                                                                                                                                 |
| `CustomerSessionsPort`               | `PackageCustomerSessions`                                      | `FakeCustomerSessions`        | `customerSessionsContract` contra el fake; el adaptador, en `test/accounts/package-customer-sessions.e2e-spec.ts` y en las e2e de rutas, porque fuera de un controlador funciona solo en parte |
| `WishlistProductsPort`               | `CatalogWishlistProducts`                                      | `FakeWishlistProducts`        | `wishlistProductsContract`                                                                                                                                                                     |
| `PhoneOrdersPort`                    | `OrdersPhoneLinks`                                             | `FakePhoneOrders`             | lo prueban el caso de uso y `test/accounts/customer-accounts-staff.e2e-spec.ts`                                                                                                                |
| `sessions`, `oidcStates` del paquete | `TypeOrmCustomerSessionStore`, `TypeOrmCustomerOidcStateStore` | los del paquete               | `authenticationStoreContract` con `concurrent: true` y `maxPending`                                                                                                                            |
| `OrderAccountLinksPort`              | `SqlOrderAccountLinks`                                         | `FakeOrderAccountLinks`       | `orderAccountLinksContract`                                                                                                                                                                    |
| `AccountOrdersReader`                | `SqlAccountOrdersReader`                                       | `InMemoryAccountOrdersReader` | `accountOrdersReaderContract`                                                                                                                                                                  |
| `PublicCatalogReader`                | `SqlPublicCatalogReader`                                       | `InMemoryPublicCatalogReader` | `publicCatalogReaderContract`                                                                                                                                                                  |
| `OrdersRepository` (ampliado)        | `TypeOrmOrdersRepository`                                      | `InMemoryOrdersRepository`    | su contrato, con casos del tope por cuenta                                                                                                                                                     |

- **El soporte de pruebas.** `test/support/accounts.ts` da `signUpCustomer`, `loginCustomer`, `saveProfile` y `customerCookie` (la cabecera `cookie` de la clienta) y `OPEN_CUSTOMER_LIMITS`: todas las peticiones de supertest salen de la misma IP, así que una e2e que registra o hace entrar muchas veces sube `CUSTOMER_AUTH_LIMIT` y `CUSTOMER_LOGIN_LIMIT` (solo la de los límites los deja en su valor). `test/support/oidc-issuer.ts` es un emisor OIDC de prueba en `127.0.0.1` con el que las e2e de Google recorren el flujo completo (`GOOGLE_ISSUER` solo existe para él; en producción debe estar vacía o ser el de Google). `test/support/routes.ts` lista y clasifica las rutas para la separación del personal.

## 20. Patrón: canal y conversaciones (contexto `conversations`)

El contexto recibe los mensajes de las clientas por un canal, los procesa uno a uno y envía las respuestas. El canal es un puerto (`ChannelPort`) con un adaptador, el simulador; quien responde es otro puerto (`ConversationResponderPort`).

- **Una conversación a la vez (cola con reclamo).** Reclamar un mensaje es un `UPDATE … WHERE id = (SELECT … FOR UPDATE SKIP LOCKED) RETURNING *`. Solo se reclama el más antiguo de una conversación que no tenga otro mensaje de entrada en `PROCESSING` con el plazo vigente, así que dos procesos nunca atienden la misma conversación a la vez. El plazo (`lease_until`) y `attempts` cierran el caso del proceso que cae: otro lo reclama con `attempts + 1`, y terminar un mensaje solo vale si sigue en `PROCESSING` con los mismos `attempts`. Pasados `MAX_CLAIMS` reclamos el chat se deriva con `RESPONDER`.
- **Se envía como mucho una vez.** Un mensaje de salida pasa `PENDING` → `SENDING` (confirmado antes de llamar al canal) → `SENT`. Si el proceso cae entre enviar y marcar, el mensaje queda en `SENDING`: pasado el plazo se marca `UNKNOWN` y el chat se deriva con `SEND_UNKNOWN`. Nunca vuelve a `PENDING`, porque no se sabe si salió.
- **Pausa y interruptor.** Cuando una persona escribe, el chat pasa a `PERSON` y las respuestas del agente aún pendientes se descartan. `PERSON` y `WAITING_PERSON` se devuelven al agente solo con la acción explícita. El interruptor del agente (`channel_settings`, fila única) deriva los chats que esperan respuesta y deja el resto como está.
- **Dos puertos de aplicación.** `ChannelPort` (enviar) y `ConversationResponderPort` (decidir). `sales-agent` reemplaza al segundo; el adaptador de WhatsApp reemplazará al primero.
- **La columna del tablero se calcula (`admin-orders-crm` D2).** `caseColumn` (`domain/case-column.ts`) es una función pura de los hechos del chat: espera a una persona (o hay un borrador pendiente, o una venta retenida de `paid-order-hold`), la atiende una persona, está cerrado, tiene un pedido `RESERVED` del mismo teléfono, o lo atiende el agente. Nada la guarda: `CaseBoardReader` (`SqlCaseBoardReader`) junta `conversations`, el último mensaje, el borrador, quien tomó el caso y los pedidos en una sola consulta, y lee tablas de otros contextos solo en lectura. `ListCasesUseCase` arma las cinco columnas con sus totales y la hora del servidor.
- **«En cobro» alarga, no congela (D3).** Una persona que toma un caso alarga `expires_at` de las reservas `ACTIVE` de los pedidos `RESERVED` del teléfono, con un tope de 24 horas desde la primera toma (`held_since`); devolver o cerrar lo suelta al plazo normal sin pasar del que tenía, y un adjunto suma una prórroga única (`attachment_extended_at`) que no pasa del tope. Son escrituras condicionales de `inventory` (`UPDATE … WHERE status = 'ACTIVE' AND expires_at > now`): compiten con el barrido por el candado de la fila, así que una reserva que ya venció no revive, y la cola respeta el vencimiento nuevo porque un `EXPIRE` viejo termina `NOT_DUE`. `FROZEN` sigue significando «pagado, sin plazo» y no se toca. `conversations` llega a esto solo por `ChatOrdersPort` y su adaptador (única importación de `orders`); un fallo al alargar se registra, sin datos de la clienta, y no deshace el cambio del chat.
- **Revisión de borradores (D4).** El borrador del agente (`DRAFT`) se aprueba, se corrige o se rechaza con una sola sentencia condicional (`status = 'DRAFT' AND reviewed_by IS NULL`): dos personas a la vez dejan un solo mensaje y la segunda recibe `DRAFT_ALREADY_REVIEWED`. Un borrador revisado sale por el envío de siempre aunque el chat ya no esté en `AGENT` (`claimOutbound` solo exige ese estado a los mensajes del agente sin revisar), y con la ventana de 24 horas cerrada no sale y sigue pendiente. Confirmar un pago desde la tarjeta manda `expectedStatus`: el pedido, ya conciliado, se compara antes de anotar el pago y un estado distinto responde 409 `ORDER_STATUS_CHANGED` (el cuerpo de error suma `details` solo cuando el error lo trae).
- **Pruebas.** Los fakes comparten `InMemoryConversationStore`; los contratos (`conversations.contract.ts`, `conversation-messages.contract.ts`) corren contra el fake y contra Postgres. `RecordingChannel` y `ScriptedResponder` sirven a las pruebas de la puerta; el trabajador se apaga en las pruebas (`CONVERSATION_WORKER=off`) y `drainAll` vacía la cola.

### Anexo: de dónde sale cada dato

| Dato                          | Fuente                                                                                                 |
| ----------------------------- | ------------------------------------------------------------------------------------------------------ |
| Estado y motivo de derivación | `conversations.state`, `handoff_reason`                                                                |
| Ventana de 24 h               | `last_inbound_at` (menor que 24 h, estricto)                                                           |
| Cola de entrada               | `conversation_messages` con `direction = 'IN'` y `status`                                              |
| Salida y su resultado         | `conversation_messages` con `direction = 'OUT'`, `status`, `failure`                                   |
| Interruptor del agente        | `channel_settings` (fila `id = 1`)                                                                     |
| Adjuntos                      | `chat_attachments` (`bytea`; el tipo sale de los bytes)                                                |
| Columna de un caso            | calculada por `caseColumn`; no se guarda                                                               |
| Quién tomó el caso            | `conversations.taken_by`, `taken_at`                                                                   |
| «En cobro» de una reserva     | `stock_reservations.held_since`, `attachment_extended_at`                                              |
| Revisión de un borrador       | `conversation_messages.reviewed_by`, `reviewed_at`, `review_outcome`, `review_reason`, `original_body` |

Pruebas de contrato por puerto de `admin-orders-crm` (cada contrato corre contra el fake en un `*.spec.ts` y contra Postgres en una e2e):

| Puerto                                      | Implementación                       | Fake                           | Contrato                                                                          |
| ------------------------------------------- | ------------------------------------ | ------------------------------ | --------------------------------------------------------------------------------- |
| `CaseBoardReader`                           | `SqlCaseBoardReader`                 | `InMemoryCaseBoardReader`      | `caseBoardReaderContract`                                                         |
| `ChatOrdersPort`                            | `ChatOrdersAdapter`                  | `FakeChatOrders`               | `chatOrdersContract`                                                              |
| `CustomerSearchReader`                      | `SqlCustomerSearchReader`            | `InMemoryCustomerSearchReader` | `customerSearchReaderContract`                                                    |
| `StockReservationsRepository` (ampliado)    | `TypeOrmStockReservationsRepository` | `InMemoryStockReservations`    | su contrato, con las tres escrituras de «en cobro»                                |
| `OrderReservationsPort` (ampliado)          | `InventoryOrderReservationsAdapter`  | `FakeOrderReservations`        | su contrato, con los mismos casos                                                 |
| `ConversationMessagesRepository` (ampliado) | `TypeOrmConversationMessages`        | `InMemoryConversationMessages` | su contrato, con aprobar, corregir, rechazar y el reclamo de un borrador revisado |
| `AgentTextsRepository` (ampliado)           | `TypeOrmAgentTexts`                  | `InMemoryAgentTexts`           | su contrato, con `remove`                                                         |

Los chats se borran por plazo en la pasada de `privacy` (sección 21, D12), no en este contexto: `privacy` lee sus tablas por SQL y también borra las filas de `simulator_deliveries` anteriores al mismo corte, que guardan teléfono y texto, sin conteo propio.

## 21. Patrón: borrado por plazo (contexto `privacy`)

Una pasada diaria borra los datos de quien nunca pagó y de las cuentas sin uso. `simulate` es el valor por defecto: solo cuenta y escribe su fila en `retention_runs`; `on` borra de forma definitiva.

- **Condición única.** `privacy/infrastructure/persistence/retention-conditions.ts` define cada condición como un fragmento SQL con nombre (`DELETABLE`, `LIVE_STOCK`, `IDLE_ACCOUNT`, `CHAT_QUIET`…); `count*`, `purge*` y la revisión sobre las filas bloqueadas usan los mismos, así que lo contado es lo que se borra. Nunca se borra un pedido pagado, con el pago anotado, con un caso abierto ni con stock vivo.
- **Lotes y candados.** `RETENTION_BATCH` (50) filas por transacción: `SELECT … FOR UPDATE OF o SKIP LOCKED`, la condición otra vez sobre lo bloqueado, y por clienta, en orden de id, el candado `NS_ORDER_CUSTOMER` que toma `create` antes de borrarla. `customers.seen_at` se renueva en cada `register` (sección 18).
- **Cuentas.** `RunRetentionUseCase` borra las inactivas (`customer_accounts.last_sign_in_at`, que anotan `createSession` y `touchSession`: cuenta el último uso de cualquier sesión) por el puerto `AccountEraserPort`, cuyo adaptador usa `DeleteAccountUseCase`; este anota el id en el registro de borrados (`ACCOUNT_ERASURE_LOG`, sección 19) antes de borrar.
- **Quién la arranca.** Solo `main.ts`, con `RetentionSweeper.start()` después de `listen`; el sweeper no implementa `onApplicationBootstrap`, así que ningún comando (`retention`, `reapply-erasures`, `seed-manager`…) corre la pasada. `RETENTION_PURGE` vale `off`, `simulate` u `on`.
- **Comandos.** `pnpm retention [--aplicar]` y `reapply-erasures --desde AAAA-MM-DD` (lo corre `deploy/restore.sh`).
- **Registros del agente (sales-agent D14).** La pasada vacía `request` y `response` de `agent_model_calls` anteriores a `RETENTION_AGENT_LOG_DAYS` (90) con `clearAgentLogs`, después de los chats; conserva tokens, costo, tiempo y error, de los que sale el gasto del mes. Las corridas y llamadas de un chat borrado caen por las claves en cascada. `SIMULATE` solo cuenta (`countAgentLogs`).
- **Poda del registro de borrados.** Solo la pasada diaria (`trigger: SWEEPER`) poda `ACCOUNT_ERASURE_LOG`; el comando `retention --aplicar` no, para que un solo proceso reescriba el archivo.
- **Registro.** Ni el log ni `retention_runs` llevan ids, códigos, nombres, teléfonos ni correos: solo ocho conteos (pedidos, clientas, cuentas, retenidos por caso y por stock, chats, chats retenidos y registros del agente vaciados).
- **Los puertos, su implementación y su fake.**

| Puerto                | Implementación           | Fake                          | Contrato                      |
| --------------------- | ------------------------ | ----------------------------- | ----------------------------- |
| `RetentionRepository` | `SqlRetentionRepository` | `InMemoryRetentionRepository` | `retentionRepositoryContract` |
| `AccountEraserPort`   | `AccountsEraserAdapter`  | `FakeAccountEraser`           | `accountEraserContract`       |
| `AccountErasureLog`   | `FileAccountErasureLog`  | `InMemoryAccountErasureLog`   | `accountErasureLogContract`   |

## 22. Patrón: agente de ventas (contexto `agent`)

El agente responde los mensajes del chat con un modelo de lenguaje, sin que el modelo pueda inventar datos de la tienda. `agent` no importa `conversations`: `conversations` lo enchufa por el puerto `ConversationResponderPort` (`ConversationsModule.forRoot({ imports: [AgentModule], responder: AgentConversationResponder })`; sin `responder`, `AlwaysHandOffResponder`). `AgentModule` importa `OrdersModule`, `CatalogModule` y `ClockModule`.

- **La corrida (D3).** `RespondToMessageUseCase`: un reproceso devuelve la decisión guardada; antes del modelo deriva con `MODEL_OFF`, `SPEND_CAP`, `DAILY_LIMIT` (40 por chat y día en `America/La_Paz`) o `ASKED_FOR_PERSON`. Guarda una fila provisional `PROCESSING_FAILED` antes de llamar al modelo: si el proceso cae, el reproceso deriva sin llamarlo otra vez. Luego un bucle con tope de tiempo (`AGENT_RESPONSE_BUDGET_MS`, menor que el plazo del mensaje) y por llamada (`AGENT_MODEL_TIMEOUT_MS`); `RATE_LIMIT` por llamadas por minuto y `STEP_LIMIT` si se piden más de `AGENT_MAX_TOOL_STEPS` (6) herramientas.
- **Privacidad (D4).** `ConversationHistoryPort` entrega los últimos 30 mensajes y el contacto por separado; `redactContact` reemplaza el teléfono (8 últimos dígitos) y cada palabra del nombre por «[teléfono]» y «[nombre]» antes de armar la petición. Los mensajes de la clienta van como datos, no como instrucciones, y los resultados de herramientas no llevan `id` de pedido, teléfono ni nombres. La prueba de la puerta revisa el cuerpo guardado de cada llamada.
- **Herramientas (D5).** Siete (`search_models`, `check_availability`, `find_order`, `read_cart`, `hold_pair`, `order_summary`, `handoff`), una por archivo en `application/tools/`. Los argumentos se validan con funciones puras del dominio; **el teléfono lo pone el servidor** (`ToolContext`), el modelo no lo ve ni lo elige, así que un pedido de otro número da «no encontrado». Ese resultado deriva de inmediato con `ORDER_NOT_FOUND`: la clienta recibe solo la respuesta fija y el modelo no vuelve a hablar. `hold_pair` usa la clave de idempotencia `agent:<mensaje>:<paso>`.
- **El validador (D6).** Funciones puras en `domain/validator/`: el libro de hechos (`fact-ledger`), la normalización (`normalize`, `number-words`), la extracción de afirmaciones por frase (`extract-claims`) y la decisión (`validate-reply`). Bloquea precio, talla, disponibilidad, cantidad, pago, oferta, apartado y lo ilegible con un hallazgo; un bloqueo deriva con `VALIDATOR_BLOCKED`. Precio y disponibilidad valen solo si salieron en esta corrida; tallas y pedidos, en toda la conversación. La negación solo vale en la misma cláusula y cerca; el pago y las ofertas bloquean ante la duda. Límite conocido: una oferta se detecta por palabra, así que «hacemos cambios» pasa si el texto de cambios del negocio habla de cambios aunque no los prometa.
- **Límites y gasto (D7).** Cada llamada queda en `agent_model_calls` con tokens, costo y tiempo; el gasto del mes (`America/La_Paz`) sale de esa suma, y `GET /agent/status` marca `alert` y `cut`. Con el tope alcanzado, toda corrida deriva sin llamar al modelo.
- **Modelos (D2).** `LanguageModelPort` con `OffLanguageModel`, `ScriptedLanguageModel` (pruebas y desarrollo; no se acepta en producción) y `DeepSeekLanguageModel` (`fetch` inyectable, sin red en las pruebas).
- **Retención (D14).** La pasada de `privacy` vacía `request` y `response` de `agent_model_calls` pasados `RETENTION_AGENT_LOG_DAYS` (90) días; las corridas de un chat borrado caen por las claves en cascada.
- **Pruebas.** `makeAgentWorld` arma el caso de uso con fakes. 40 casos (`test/agent/cases/builder.json` e `independent.json`) corren contra el validador sin modelo y de punta a punta con un modelo que repite las herramientas esperadas; la evaluación con DeepSeek (`pnpm agent:eval`) se salta sin clave.

### Anexo B: pruebas de contrato por puerto (`sales-agent`)

| Puerto                            | Implementación                                   | Fake                      | Contrato                                                                                        |
| --------------------------------- | ------------------------------------------------ | ------------------------- | ----------------------------------------------------------------------------------------------- |
| `LanguageModelPort`               | `ScriptedLanguageModel`; `DeepSeekLanguageModel` | `ScriptedLanguageModel`   | `languageModelContract` (contra DeepSeek, con un servidor HTTP local en `test/agent/support/`) |
| `AgentRunsRepository`             | `TypeOrmAgentRuns`                               | `InMemoryAgentRuns`       | `agentRunsContract`                                                                             |
| `AgentTextsRepository`            | `TypeOrmAgentTexts`                              | `InMemoryAgentTexts`      | `agentTextsContract`                                                                            |
| `ConversationHistoryPort`         | `SqlConversationHistory`                         | `FakeConversationHistory` | `conversationHistoryContract`                                                                   |
| `CatalogLookupPort`               | `CatalogLookupAdapter`                           | `FixtureCatalogLookup`    | `catalogLookupContract`                                                                         |
| `OrderLookupPort`                 | `OrderLookupAdapter`                             | `FixtureOrderLookup`      | `orderLookupContract` (otro teléfono da no encontrado; nunca sale `id` ni teléfono)             |
| `RetentionRepository` (ampliado)  | `SqlRetentionRepository`                         | `InMemoryRetentionRepository` | `retentionRepositoryContract`, con `countAgentLogs` y `clearAgentLogs`                      |

Cada contrato corre contra el fake en un `*.spec.ts` y contra Postgres en `test/agent/*.e2e-spec.ts`.

## 23. Patrón: avisos en vivo (`shared/infrastructure/live`)

- **Cuándo usarlo.** Cuando una página abierta debe enterarse de que algo cambió sin sondear: el pedido de la clienta hoy; el chat después. El aviso solo despierta a la página, que vuelve a leer por su ruta de siempre.
- **El tema y el puerto.** Un tema es un texto (`order:<id>`). `LiveChangesPort` (`LIVE_CHANGES`, global por `LiveModule`) tiene `notify(topic)` y `watch(topic, owner, onChange)`, que devuelve un `release` que se puede llamar varias veces. `LocalLiveChanges` lo cumple en memoria; el contrato `liveChangesContract` corre contra él. Quien guarda avisa **después** de cerrar su transacción y nunca dentro.
- **La ruta.** `@Sse` con `liveStream(changes, { topic, owner, signal })`: manda `ready`, un `changed` por aviso y un `ping` cada `PING_MS` (25 s), y cierra a los `MAX_AGE_MS` (30 min). El lugar se toma en un guard (`LiveOrderGuard`), no en el método `@Sse`: con un interceptor global (el de `@nestjs/authentication`) Nest manda el 200 del flujo antes de que el método termine, y un 404 o 503 llegaría como `event: error` dentro de ese 200, mientras que el guard se espera y sus errores sí pasan por el filtro. El guard deja el flujo en la petición y usa `closeSignal` (evento `close` de la respuesta) porque `@SseSignal` aún no existe; el método solo lo devuelve. El chat debe hacer lo mismo con su propio guard. El lugar se libera una sola vez aunque haya varios finales.
- **Sin datos y `data: ''`.** El aviso no lleva datos: nada que filtrar. Aun así los tres mensajes llevan `data: ''`, porque Nest omite la línea `data:` si el valor es nulo y el navegador no entrega un evento sin ella (`formatMessage` usa `!isNil`).
- **Los topes.** `MAX_PER_TOPIC` 10, `MAX_PER_OWNER` 20 (el dueño es la IP, agrupada por /64 en IPv6; sin `x-forwarded-for` no hay dueño) y `MAX_TOTAL` 500. Al pasarlos, `LiveLimitReachedError` (`UnavailableError`, 503 `LIVE_LIMIT_REACHED`). Las aperturas se limitan además con `PublicOrderReadThrottlerGuard`.
- **Un solo proceso.** El puerto vive en la memoria del proceso: con varias réplicas un aviso solo llega a quien está conectado a la misma. Para escalar, otra implementación del puerto (por ejemplo sobre `LISTEN/NOTIFY`) sin tocar a quien avisa.
- **Lo que debe sumar el chat.** Su propia ruta (con la sesión del personal o de la clienta, no pública), su tema (`conversation:<id>`) y sus topes; el puerto y `liveStream` se reutilizan tal cual.

## 24. Patrón: sesión del personal (contexto `identity`)

- **La sesión vive en la base (D1).** Entrar crea una fila en `staff_sessions` y devuelve una clave al azar; cada petición busca la fila y cerrar es borrarla. No hay token que se renueve: dos pestañas no pueden sacar a la persona. Un token viejo (JWT) no lleva el prefijo y recibe 401.
- **La clave (D2).** `StaffSessionAuth` extiende `ApiKeyProvider` de `@nestjs/authentication`: claves `<prefijo>_<id>_<secreto>`, solo se guarda el SHA-256 y se compara en tiempo constante. Usa `CLOCK` en lugar de `Date.now` y ocupa el orden 0, el de las clientas es el 1. `findKey` lee la sesión y a la persona con sus roles actuales; si falta alguna, o no tiene roles, rechaza. **Nunca renueva en `findKey`:** ahí aún no se sabe si el secreto es bueno.
- **El plazo (D3).** `StaffSession` (dominio) trae `STAFF_SESSION_IDLE_MS` (90 días sin uso), `RENEW_AFTER_MS` (1 hora), `expiresAt()` y `renewalDue()`. `authenticate` renueva solo después de comprobar el secreto y pasada 1 hora, con `UPDATE … WHERE last_used_at < $2`, que nunca atrasa la hora; si falla, la petición sigue. Abrir una sesión borra las que llevan más de 90 días sin uso, después del `INSERT`.
- **Entrar mientras cambia la contraseña (D6).** `StaffSessionsRepository.open(session, verifiedHash)` inserta solo si la huella de la contraseña sigue siendo la comprobada (`INSERT … SELECT … FOR SHARE`). `UsersRepository.replacePassword` cambia la contraseña y borra las sesiones en una transacción, en ese orden. Los dos órdenes posibles dejan 0 sesiones. Las dos operaciones toman `users` antes que `staff_sessions`, así que no se bloquean entre sí.
- **Cerrar (D5, D7).** `POST /auth/logout` cierra la sesión de la petición (`@CurrentSession()`); `POST /auth/logout/all` cierra todas las de la persona. `ResetPasswordUseCase` usa `replacePassword`. `AssignRolesUseCase` llama a `closeAllOf` cuando la persona **no tenía ningún rol**: sin roles `findKey` rechaza pero la fila sigue, y al devolverlos el dispositivo de antes volvería a entrar sin contraseña.
- **Las pruebas.** `staff-sessions-repository.contract.ts` corre contra el falso en memoria y contra Postgres; `replacePassword` se suma al contrato de `UsersRepository`.
