# Tasks

Todas las tareas son de `services/api`, salvo las de documentación. Funciones de 25 líneas como máximo. El hook de commit corre lint, pruebas y build: cada tarea se cierra con su commit pasando el hook, sin `--no-verify`.

## 1. Migraciones y configuración

- [ ] 1.1 [infrastructure] Migración `1794900000001-AddStockReservations`: amplía `CK_stock_commands_type`, agrega `reservation_id` con su CHECK, `type_code` nulo solo para `RESERVE`, `RELEASE` y `EXPIRE`, índice por `reservation_id`, y crea `stock_reservations` con sus CHECK e índices parciales (design D12). El `down` se niega a correr si hay comandos de reserva. Verificación: `pnpm migration:run` y `migration:revert` en la base de desarrollo; los CHECK rechazan un `RESERVE` sin `reservation_id` y un `RECEIVE` sin `type_code`
- [ ] 1.2 [test] Prueba de migración con datos anteriores (patrón `test/inventory/stock-migrations.e2e-spec.ts`): comandos y movimientos de antes quedan iguales tras subir, la migración se deshace sin comandos de reserva y se niega con uno. Verificación: `pnpm test:e2e` pasa
- [ ] 1.3 [infrastructure] Migraciones `1794900000002-CreateCustomers` y `1794900000003-CreateOrders` (`customers`, `orders`, `order_lines`, `carts`, design D12). Agregar las tablas nuevas a `CATALOG_TABLES` de `test/support/http.ts` en el orden correcto. Verificación: `pnpm migration:run` y `migration:revert`; `pnpm test:e2e` sigue pasando
- [ ] 1.4 [shared] Variables nuevas en `env.schema.ts` con sus valores por defecto y límites (tabla de D12), `.env.example` y `trust proxy` en `main.ts` con `TRUST_PROXY`. Verificación: prueba del esquema (valores por defecto, `RESERVATION_SWEEP_MS` mayor que 30000 rechazado) y `test/config.e2e-spec.ts`

## 2. Registro de suscriptores al arrancar

- [ ] 2.1 [shared] `EventDispatcher.onApplicationBootstrap` registra los suscriptores y espera, antes de mirar `EVENT_DISPATCHER`; `dispatchOnce` sigue registrando. Verificación: prueba unitaria con el fake de entregas y e2e que arranca con el despachador apagado, publica un evento y encuentra una entrega por suscriptor

## 3. Inventario: dominio de la reserva

- [ ] 3.1 [domain] Objetos de valor `ReservationId`, `HolderRef`, `ReservationStatus`, `ReservationCommandType`; `RejectReason` suma `NOT_APPLICABLE` y `NOT_DUE`. Verificación: pruebas de los objetos de valor (formatos inválidos lanzan error de dominio)
- [ ] 3.2 [domain] Entidad `StockReservation` con prorrogar (una vez, no vencida) y congelar (idempotente, no vencida), y entidad `ReservationCommand` con su huella y su clave de idempotencia (`RESERVE:`, `RELEASE:`, `SELL:`, `EXPIRE:<id>:<epoch ms>`). Verificación: pruebas de dominio (segunda prórroga no suma, congelar dos veces no mueve el tope, clave de 57 caracteres)
- [ ] 3.3 [domain] `ReservationPolicy.decide(comando, reserva, nivel, ahora)` con cada fila de la tabla de efectos de D2, incluido el cierre previo. Verificación: prueba de tabla pura, un caso por fila
- [ ] 3.4 [domain] Eventos de reserva como objetos de valor (`reservation.activated`, `.rejected`, `.released`, `.expired`, `.sold`, `.sale_rejected`) y puertos `StockReservationsRepository` y `ReservationCommandsRepository`. Verificación: prueba que compara las claves permitidas del payload (sin datos de personas)

## 4. Inventario: persistencia, procesamiento y contratos

- [ ] 4.1 [infrastructure] Filas y conversores de reserva en `inventory.rows.ts`; `findById` filtra los tipos de movimiento; `existing()` responde conflicto si la clave es de otro grupo. Verificación: contrato de comandos de stock sin cambios y un caso nuevo de clave cruzada contra fake y Postgres
- [ ] 4.2 [infrastructure] `TypeOrmReservationCommandsRepository` (candado `NS_ENQUEUE`, `ON CONFLICT`, huella) y su fake sobre `InMemoryStockStore`. Verificación: `reservation-commands-repository.contract.ts` contra fake y Postgres (idempotencia, orden mezclado con comandos de movimiento)
- [ ] 4.3 [infrastructure] `TypeOrmStockReservationsRepository` (congelar todas o ninguna, prorrogar, leer por titular, buscar vencidas) y su fake. Verificación: `stock-reservations-repository.contract.ts` contra fake y Postgres
- [ ] 4.4 [application] `processNext(deciders, now)` con `ProcessedCommand` como unión; `ProcessNextStockCommandUseCase` pasa `StockPolicy` y `ReservationPolicy` y convierte los dos resultados. Verificación: pruebas del caso de uso con el fake
- [ ] 4.5 [infrastructure] `ReservationCommandHandler` en la transacción del adaptador: despacho por tipo tras `CLAIM`, lectura `FOR UPDATE` de nivel y reserva, UPDATE condicionales, movimiento `WITHDRAW`/`SALE` con saldo y eventos por `EventOutbox`. Verificación: `stock-command-processing.contract.ts` ampliado pasa contra Postgres
- [ ] 4.6 [infrastructure] Reintentos agotados de reserva: `failed()` convierte según el tipo y, en la misma transacción, guarda la reserva `REJECTED` y publica `reservation.rejected` (o `reservation.sale_rejected`). Verificación: caso de contrato con un decisor que siempre falla
- [ ] 4.7 [test] Ampliar `stock-command-processing.contract.ts` y `InMemoryStockProcessing`: cada fila de D2, carril mezclado, venta contra vencimiento en los dos órdenes, cierre previo, `SALE` desactivado vende igual y 50 `RESERVE` del último par (1 activa, 49 rechazadas, `reserved` = 1). Verificación: el contrato pasa contra fake y Postgres

## 5. Inventario: barrido y encolado

- [ ] 5.1 [application] `EnqueueReservationCommandUseCase` y `SweepDueReservationsUseCase` (hasta 100 por pasada, un `EXPIRE` por vencida, error registrado si su `EXPIRE` ya quedó rechazado), con el token `RESERVATION_SETTINGS`. Verificación: pruebas con fakes y reloj fijo (barrido repetido no duplica, prórroga permite reencolar)
- [ ] 5.2 [infrastructure] `ReservationSweeper` con el patrón de `StockCommandProcessor` (`RESERVATION_SWEEP_MS`, `RESERVATION_SWEEPER=off`) y `overdueReservations` en el estado de la cola. Verificación: prueba unitaria del ciclo encendido y apagado y e2e del estado de la cola
- [ ] 5.3 [infrastructure] El módulo de `inventory` exporta `StockReservationsRepository` y `EnqueueReservationCommandUseCase`. Verificación: `pnpm build` y `pnpm lint` (límites de capa) pasan

## 6. Clientas

- [ ] 6.1 [domain] `PhoneNumber` (E.164 tras quitar espacios y guiones), `CustomerName`, entidad `Customer` y puerto `CustomersRepository`. Verificación: pruebas de dominio (formato local rechazado, `+591 700-00001` normalizado)
- [ ] 6.2 [application] `RegisterCustomerUseCase` con DTOs. Verificación: pruebas con el fake (nuevo, repetido, nombre conservado)
- [ ] 6.3 [infrastructure] `TypeOrmCustomersRepository` con `ON CONFLICT`, fake y módulo `customers`. Verificación: `customers-repository.contract.ts` contra fake y Postgres, con dos registros simultáneos del mismo teléfono

## 7. Pedidos: dominio

- [ ] 7.1 [domain] Objetos de valor `OrderStatus`, `OrderSource`, `DeliveryMode`, `AttentionReason`, `Ref` (`^[a-z0-9_-]{1,32}$`), `Units`, y errores del pedido. Verificación: pruebas de los objetos de valor
- [ ] 7.2 [domain] Entidad `Order` con `OrderLine`: crear, intento nuevo (solo líneas no vendidas, reservas anteriores a liberar) y eventos acumulados. Verificación: pruebas de dominio de creación e intento nuevo
- [ ] 7.3 [domain] Acciones directas en `Order` (confirmar pago en cada estado, cancelar, reintentar, congelar), según la tabla de D6. Verificación: prueba de tabla, un caso por fila de acción directa
- [ ] 7.4 [domain] Hechos de reserva en `Order` (activada, rechazada, vendida, venta rechazada, vencida, liberada; vigente o no; repetida). Verificación: prueba de tabla, un caso por fila de hecho, incluido el pedido cancelado que recibe una activación

## 8. Pedidos: aplicación

- [ ] 8.1 [application] Puertos `OrdersRepository` (en dominio), `OrderReservationsPort`, `CustomerDirectoryPort`, `CatalogPricingPort`, `SettleWaiterPort`, `ClockPort` y el token `ORDER_SETTINGS`, con sus fakes en `orders/testing`. Verificación: `pnpm lint` (límites de capa) y pruebas de los fakes
- [ ] 8.2 [application] `PlaceOrderUseCase` (clienta, líneas o código, precios del servidor, origen, espera acotada). Verificación: pruebas con fakes (líneas, código, límite, `ref` del carrito sobre el directo, espera agotada)
- [ ] 8.3 [application] `ConfirmPaymentUseCase` (congelar, pago tardío, repetido, conflicto) y `CancelOrderUseCase`. Verificación: pruebas con fakes por estado de origen
- [ ] 8.4 [application] `FreezeOrderUseCase`, `RetryOrderUseCase`, `ExtendOrderReservationsUseCase` y `GetOrderUseCase` (con estados y vencimientos por el puerto). Verificación: pruebas con fakes
- [ ] 8.5 [application] `ApplyReservationFactUseCase` (bloquea el pedido, aplica el hecho y congela cuando el pago ya estaba anotado). Verificación: pruebas con fakes, incluidos el hecho repetido y el de otro intento

## 9. Pedidos: infraestructura

- [ ] 9.1 [infrastructure] `TypeOrmOrdersRepository.create`: candado por clienta, conteo de pares si el origen es `AGENT`, consumo del código, pedido, líneas y eventos en una transacción. Verificación: `orders-repository.contract.ts` (límite, código no gastado si falla, número correlativo) contra fake y Postgres
- [ ] 9.2 [infrastructure] `TypeOrmOrdersRepository.modify` y `findById` (bloqueo `FOR UPDATE`, guardar y publicar con `EventOutbox`). Verificación: el mismo contrato, con dos modificaciones concurrentes que se serializan
- [ ] 9.3 [infrastructure] `InventoryOrderReservationsAdapter` y `CustomersDirectoryAdapter`. Verificación: `order-reservations.contract.ts` y `customer-directory.contract.ts` contra fake y Postgres
- [ ] 9.4 [infrastructure] `SqlCatalogPricing` (solo publicadas, precio, disponibilidad con reservadas, una consulta por conjunto). Verificación: `catalog-pricing.contract.ts` contra fake y Postgres
- [ ] 9.5 [infrastructure] `PollingSettleWaiter` con reloj y temporizador inyectados. Verificación: `settle-waiter.contract.ts` contra el fake y la implementación, sin temporizadores reales
- [ ] 9.6 [infrastructure] `OrdersModule` y `CustomersModule` registrados en `AppModule`; `ORDER_SETTINGS` armado desde `ConfigService` con `useFactory` (y `RESERVATION_SETTINGS` en el módulo de `inventory`). Verificación: `pnpm build` pasa, la API arranca y `pnpm test:e2e` sigue pasando

## 10. Código del carrito

- [ ] 10.1 [domain] `CartCode` (8 caracteres Crockford desde 5 bytes aleatorios, normalización de lectura) y entidad `Cart` (líneas, tamaño máximo, vigencia, consumido). Verificación: pruebas de dominio (alfabeto, normalización de `O`, `I`, `L`, tamaño máximo)
- [ ] 10.2 [application] `IssueCartUseCase` (valida variantes publicadas, ignora precios, purga acotada) y `ReadCartUseCase` (líneas recalculadas o motivo). Verificación: pruebas con fakes (precio alterado ignorado, leer dos veces, vencido, consumido)
- [ ] 10.3 [infrastructure] `TypeOrmCartsRepository` con colisión de código y purga acotada, y su fake. Verificación: `carts-repository.contract.ts` contra fake y Postgres
- [ ] 10.4 [infrastructure] `CartIssueThrottlerGuard` (throttler `cart-issue`, clave por `request.ip`); comprobar que convive con el throttler `login` y, si no, registrar los dos en un módulo compartido. Verificación: e2e que pasa el límite con una IP en `X-Forwarded-For` y sigue emitiendo con otra, y el límite de inicio de sesión sigue igual

## 11. Suscriptores y eventos entre contextos

- [ ] 11.1 [infrastructure] `OrderEventReader` y `OrderEventsSubscriber` en `inventory`: `RELEASE` antes que `RESERVE`, `SELL` y liberaciones, con sus claves; ignora otros tipos. Verificación: pruebas unitarias del lector con el payload real que produce `orders` y del orden de encolado
- [ ] 11.2 [infrastructure] `ReservationEventReader` y `ReservationEventsSubscriber` en `orders`; ignora otros tipos. Verificación: pruebas unitarias del lector con el payload real que produce `inventory`
- [ ] 11.3 [test] e2e de la línea completa con el despachador y la cola apagados, avanzando con `dispatchOnce` y `processNext`: crear, apartar, confirmar y pagar; cancelar antes de que llegue la reserva (cierre previo). Verificación: `pnpm test:e2e` pasa

## 12. Rutas HTTP

- [ ] 12.1 [infrastructure] `PublicCartsController` (`POST /public/carts`) y `CartsController` (`GET /carts/:code`) con DTOs Zod. Verificación: e2e de emisión, validación (422), lectura y roles
- [ ] 12.2 [infrastructure] `OrdersController`: `POST /orders` y `GET /orders/:id` (201, 202, 409 con código, 422 por campo, roles). Verificación: e2e por respuesta y por rol, Despacho lee y no escribe
- [ ] 12.3 [infrastructure] `confirm-payment`, `cancel`, `freeze` y `retry` con roles y errores de conflicto. Verificación: e2e por ruta y por estado de origen

## 13. Puerta de salida del bloque 1 (e2e contra Postgres)

- [ ] 13.1 [test] 50 pedidos simultáneos de 1 par del último par, con teléfonos distintos: al vaciar cola y entregas, 1 pedido `RESERVED`, 49 `REJECTED` y el disponible nunca menor que 0 (consulta del mínimo después de cada paso). Verificación: `pnpm test:e2e` pasa
- [ ] 13.2 [test] Reserva vencida con el barrido y la cola encendidos (`RESERVATION_TTL_SECONDS=1`, barrido por defecto de 15 s): el par vuelve al disponible en 60 s o menos. Verificación: `pnpm test:e2e` pasa y registra el tiempo medido
- [ ] 13.3 [test] Tres pedidos simultáneos de origen `AGENT` de 1 par con el mismo teléfono, llamando al caso de uso: dos creados y uno rechazado con `PAIR_LIMIT_EXCEEDED`. Carrito de 3 variantes con una sin stock: pedido `REJECTED` y 0 reservadas en las tres. Verificación: `pnpm test:e2e` pasa
- [ ] 13.4 [test] Código consumido rechazado; leer dos veces antes de apartar funciona; precio alterado ignorado; 100 % de los pedidos desde carritos con `ref` lo conservan. Verificación: `pnpm test:e2e` pasa
- [ ] 13.5 [test] Confirmar dos veces (también a la vez): un solo pago confirmado, un solo movimiento `SALE` y la existencia baja una vez. Pago sobre una reserva vencida: con el par libre termina `PAID`; con el par vendido a otra queda `EXPIRED` con `LATE_PAYMENT_NO_STOCK` y `order.attention_required`. Verificación: `pnpm test:e2e` pasa
- [ ] 13.6 [test] Latencia: medir el p95 de `POST /orders` con despachador y cola encendidos. Verificación: valor anotado en `design.md`; si supera 2 s, abrir la tarea del aviso en proceso (riesgo «La espera tarda más de lo previsto»)

## 14. Documentación y cierre

- [ ] 14.1 [docs] Sección nueva en `services/api/ARCHITECTURE.md`: reservas en la cola, reloj de la reserva, barrido, máquina del pedido, eventos entre contextos y la espera acotada. Verificación: la sección nombra cada puerto nuevo y su contrato
- [ ] 14.2 [docs] `docs/database.dbml` con las cinco tablas nuevas y las columnas nuevas de `stock_commands`. Verificación: el archivo coincide con las migraciones (revisión de columnas y CHECK)
- [ ] 14.3 [docs] `openspec/ROADMAP.md`: viñetas de «Reservas» con el mecanismo elegido y los estados del pedido, y la fila del bloque 1 en «Avance»; «Estado actual» de `README.md`. Verificación: `openspec validate --all` pasa
- [ ] 14.4 [test] `pnpm check:full` en la raíz. Verificación: pasa sin errores

## Workflow follow-up

- Archivar el change con `/opsx:archive orders-reservations` cuando todas las tareas estén hechas y la puerta de salida del bloque 1 se cumpla.
