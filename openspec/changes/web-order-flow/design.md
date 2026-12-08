# Design

## Context

La motivación está en `proposal.md` y el comportamiento en los specs de este change. Este design dice cómo se construye y dónde va cada pieza.

Términos. La **línea de venta** son los pasos 1 a 6 de `proposal.md` (la clienta arma y confirma el pedido en la tienda, paga por WhatsApp y una persona confirma el pago en el panel). El **código** es el texto `A-0012` que sale del número del pedido (D1). La **posición** de un pedido es el número de 4 dígitos del código, sin la letra. La **vista pública** es la respuesta de `GET /public/orders/:id` y de `POST /public/orders` (D4). El **enlace secreto** es la dirección `/pedido/<id>` de la tienda, donde `<id>` es el uuid del pedido. Las **reglas de compra** son la respuesta de `GET /public/checkout-rules` (D5). Una **línea descrita** es una línea del pedido con el nombre del producto, su `slug`, la talla, el color y la foto principal (D7).

Estado verificado en el código el 2026-12-08 (rutas relativas a la raíz del repositorio):

- **Pedidos.** `services/api/src/orders/application/use-cases/place-order.use-case.ts` valida (`validatePlaceOrder`, en `application/support/order-request.ts`), repite por clave (`findByIdempotencyKey` con `requestHashOf`, antes de leer precios), registra a la clienta (`CustomerDirectoryPort.register`), lee precios con `CatalogPricingPort.price` (una variante ausente o no publicada da 422 en `lines[i].variantId`), crea con `OrdersRepository.create` y espera con `SettleWaiterPort`. El tope se pasa con `pairLimit: command.source === 'AGENT' ? … : null`. `validatePlaceOrder` acepta `customer.name` nulo. Una variante repetida da 422 en `lines[i].variantId` de la segunda aparición.
- **Valores y base.** `ORDER_SOURCES = ['AGENT', 'STAFF']` en `orders/domain/value-objects/order-values.ts`; `CK_orders_source` repite la lista en la migración `1794900000003-CreateOrders.ts`; `orders.source` es `varchar(5)`, así que `WEB` cabe. `orders.number` es `bigint GENERATED ALWAYS AS IDENTITY` con `UQ_orders_number` y puede tener huecos. La última migración es `1794900000003`.
- **Resultados.** `OrderResult` y `toOrderResult` (`orders/application/dtos/order.dtos.ts`) no llevan nombres ni teléfono; las líneas llevan `variantId`, `sku`, `units`, `priceCents`, `status`, `reservationStatus`, `expiresAt` y `frozenUntil`. El controlador (`orders/infrastructure/http/orders.controller.ts`) suma el contacto con `GetOrderContactUseCase` y arma `OrderResponseDto = OrderResult & { contact }` en `orders.dto.ts`, donde viven también `createStatusCode` y `confirmStatusCode`. La prueba `order-results-whitelist.spec.ts` recorre los resultados buscando las claves `phone`, `name`, `customerName`, `customerPhone` y `recipientName`: ninguna descripción nueva puede usar la clave `name`.
- **Rutas.** `POST /orders`, `GET /orders/:id`, `POST /orders/:id/confirm-payment` y `POST /orders/:id/cancel`, con `@Roles`. `GET /orders/:id` con Despacho pasa `onlyPaid`. No hay lista. `POST /public/carts` es la única ruta pública del contexto: `@Public()` de `@nestjs/authentication` y `CartIssueThrottlerGuard`.
- **Límites por IP.** `services/api/src/shared/infrastructure/http/throttling.module.ts` registra los throttlers `login` y `cart-issue`; `LoginThrottlerGuard` y `CartIssueThrottlerGuard` sobrescriben `handleRequest` para contar solo el suyo y `getTracker` para la clave. `configureHttp` fija `trust proxy` desde `TRUST_PROXY` (por defecto `loopback`).
- **Configuración del pedido.** `OrderSettings` (`orders/application/ports/order-settings.ts`) trae `maxPairsPerCustomer`, `settleWaitMs`, `settlePollMs`, `reservingTimeoutSeconds`, `cartMaxLines`, `cartMaxUnits` y `cartTtlSeconds`; no trae `RESERVATION_TTL_SECONDS`. `OrdersModule` la arma con `useFactory`.
- **Precios del catálogo.** `SqlCatalogPricing` (`orders/infrastructure/persistence/sql-catalog-pricing.ts`) es SQL de solo lectura sobre `product_variants`, `products`, `categories` y `stock_levels`, usa `PUBLISHED` de `catalog/infrastructure/persistence/published.sql.ts` y descarta ids que no son uuid. `product_variants.sku` es `citext` con `UQ_product_variants_sku`. Las variantes no se borran: se desactivan.
- **Catálogo público.** No expone ids de variante; por variante da `size`, `color`, `sku`, `price` y `availability`. Las fotos salen de `product_photos (product_id, position, media_id)`, sin clave foránea hacia `media_assets (id, alt, revision, published, …)`; el catálogo omite las imágenes que ya no existen o no están publicadas y la primera que queda es la principal (`catalog/application/support/to-public.ts`, `resolvePhotos`). Las direcciones públicas son `/m/<id>/thumb-<rev>.webp`, `/m/<id>/card-<rev>.webp` y `/m/<id>/link-<rev>.jpg`. `products.slug` existe (migración `1794700000001-AddProductSlug.ts`) pero `docs/database.dbml` no lo documenta.
- **Lectura separada.** `PublicCatalogReader` es un puerto del dominio de `catalog` (`catalog/domain/public-catalog.reader.port.ts`) con su adaptador `SqlPublicCatalogReader`.
- **Caché pública.** `sendCacheableJson` (`shared/infrastructure/http/cacheable-json.ts`) pone `ETag` fuerte y `Cache-Control: public, max-age=15`.
- **Tienda.** `apps/shop` llama a la API solo desde su servidor (`src/lib/api-server.ts`, `catalog.ts` y `settings.ts`, con caché de 15 s). `src/lib/whatsapp.ts` (`whatsappLink`, `hasWhatsapp`), `src/lib/inquiry.ts` y `src/lib/format.ts` (`formatBs`, que da «Bs 280,00») ya existen. `src/middleware.ts` guarda el `ref` en una cookie de sesión y lo deja en `Astro.locals.ref`. La navegación sale de `src/lib/nav.ts` (`NAV_LINKS`: Inicio, Catálogo y Contacto) y `MobileBottomNav.astro` suma WhatsApp como cuarta pestaña. El detalle (`src/pages/p/[slug].astro`) pinta `InquiryCta.astro` en bloques `data-live` que `src/scripts/picker.ts` reemplaza al cambiar la talla. El pie (`StoreFooter.astro`) dice «No guardamos datos personales.» y `src/pages/footer.test.ts` lo comprueba. `robots.txt` sale de `buildRobots` (`src/lib/sitemap.ts`). Las pruebas son de vitest con `src/test/api-stub.ts`, que contesta por ruta; no hay Playwright.
- **Protección de origen de Astro.** `astro.config.mjs` no tiene bloque `security`, así que vale el valor por defecto de Astro 7.4.8: `checkOrigin: true` y `allowedDomains: []`. La comprobación (`node_modules/astro/dist/core/app/origin-check.js`) deja pasar un `POST` de formulario con `Sec-Fetch-Site: same-origin` y rechaza con 403 uno con otro valor; sin esa cabecera compara `Origin` con `url.origin`. Con `allowedDomains` vacío, el adaptador de Node (`core/app/node.js`) arma la URL con `localhost:<puerto>` y no confía en `X-Forwarded-For`: `clientAddress` es la dirección del socket. Detrás del proxy de producción eso tiene dos efectos: un navegador que no manda `Sec-Fetch-Site` recibe 403 en todo formulario, y todas las clientas tendrían la IP del proxy. `allowedDomains` se fija al construir (va en el manifiesto) y acepta comodines.
- **Panel.** El navegador habla solo con el panel: `src/lib/client-api.ts` y el proxy `src/pages/api/[...path].ts`, con la lista `ALLOWED` (`catalog/`, `inventory/`, `auth/me`), que reenvía `Idempotency-Key`. Los permisos están en `src/lib/session.ts` (`Permission = 'catalog:write' | 'stock:write'`, `can`). En `src/layouts/AdminLayout.astro`, `allLinks` arma el menú y `readOnly = !can(catalog:write) && !can(stock:write)` marca a Atención como de solo lectura en todo el panel. Las fotos se piden por `/api/public/media/<id>/<formato>-<rev>.<ext>` (`variantUrl` de `src/lib/media.ts`). Los componentes comunes están en `src/components/ui.tsx`. Playwright vive en `apps/admin/e2e` y cada spec nuevo se agrega a `testMatch` de cada proyecto en `playwright.config.ts`.
- **Pruebas de la API.** `useTestDatabase` deja `ORDER_SETTLE_WAIT_MS=0` y apaga los trabajadores, así que crear responde 202 y la prueba avanza con `drainAll`. `startApp({ env })` sustituye la configuración. Todas las peticiones de supertest salen de la misma IP: una e2e que crea más de 20 pedidos web (el límite por defecto) sube `WEB_ORDER_LIMIT` con `startApp({ env })`. `test/orders/orders-sql.ts` tiene `insertCustomer` e `insertOrderVariant`. `test/docs/dbml.e2e-spec.ts` compara `docs/database.dbml` con la base para `stock_commands`, `stock_reservations`, `customers`, `orders`, `order_lines` y `carts`.

## Goals / Non-Goals

**Goals:**
- Cada paso de la línea de venta es una acción del sistema con su ruta: crear el pedido, leerlo, buscarlo, confirmar el pago y cancelar. Un bot podrá hacer lo mismo que hoy hace una persona.
- El pedido web reutiliza entero el camino de `POST /orders`: no hay una segunda forma de crear, reservar ni esperar.
- Ningún dato personal sale por una ruta pública. La vista pública se arma por lista blanca.
- La tienda y el panel funcionan en el teléfono; la tienda, también sin JavaScript.
- La lista, la búsqueda y las descripciones hacen un número fijo de consultas por petición.

**Non-Goals:**
- Búsqueda sin acentos o por similitud; índices de texto.
- Más de una instancia de la API (el límite por IP vive en memoria, como `login` y `cart-issue`).
- Notificar al panel en vivo (se sondea cada 15 s).
- Cambiar `cart-codes` o el flujo del agente.

## Decisions

### D1. El código sale del número

`OrderCode` es un objeto de valor de `services/api/src/orders/domain/value-objects/order-code.vo.ts`, sin dependencias:

- `OrderCode.fromNumber(n)`: con `k = floor((n - 1) / 9999)` y `posición = ((n - 1) mod 9999) + 1`. El alfabeto es `ABCDEFGHJKLMNPQRSTUVWXYZ` (24 letras, sin `I` ni `O`). La serie `k` se escribe en numeración biyectiva de base 24: de 0 a 23 una letra, de 24 a 599 dos (`AA` es 24), de 600 en adelante tres. La posición va con 4 dígitos y un guion: `A-0001`. `n` menor que 1 lanza un error de dominio.
- `OrderCode.parse(texto)`: recorta, pasa a mayúsculas y quita espacios y guiones; acepta `^([A-HJ-NP-Z]{1,2})(\d{1,4})$` con posición de 1 a 9999. Devuelve el código o `null`. `toNumber()` invierte la fórmula: `k * 9999 + posición`.
- `toString()` da el texto con guion; `position` da la posición.

Por qué del número y no una columna: `number` ya es único, creciente y legible; el código es una función pura de él, sin migración, sin secuencia por letra y sin carreras. Alternativa descartada: una columna `code` con su propia secuencia, que obliga a migrar, a rellenar y a mantener dos identificadores en sincronía.

Por qué solo 1 o 2 letras al leer: los SKU son `XXX-TALLA[-COL]` (`SkuGenerator`), con un prefijo de 3 letras; un SKU sin color como `BOT-38` se leería como el código `BOT-0038`. Con dos letras como máximo se cubren 600 series (5 999 400 pedidos) y un texto de tres letras siempre se busca como texto. El formato sigue con tres letras más allá de `ZZ-9999`; esos códigos no se pueden buscar por código (Risks).

`toOrderResult` suma `code: OrderCode.fromNumber(order.number).toString()`. Así lo llevan todas las respuestas del personal sin tocar los casos de uso.

### D2. Origen `WEB` y tope de pares

- `ORDER_SOURCES` pasa a `['AGENT', 'STAFF', 'WEB']`. Se agrega `PAIR_CAPPED_SOURCES = ['AGENT', 'WEB']` y la función pura `isPairCapped(source)` en el mismo archivo. `PlaceOrderUseCase` usa `pairLimit: isPairCapped(command.source) ? … : null`.
- La migración `services/api/src/shared/infrastructure/database/migrations/1795000000001-AddWebOrderSource.ts` reemplaza `CK_orders_source` por `CHECK ("source" IN ('AGENT','STAFF','WEB'))`. Su `down` cuenta los pedidos `WEB` y, si hay alguno, lanza un error que lo dice; si no, vuelve a la restricción anterior.
- `createdBy` de un pedido `WEB` es nulo, como el del agente.

### D3. El pedido de la tienda delega en el pedido de siempre

`PlaceWebOrderUseCase` (aplicación, `orders/application/use-cases/place-web-order.use-case.ts`) recibe `PlaceWebOrderCommand` (`orders/application/dtos/web-order.dtos.ts`):

```ts
interface PlaceWebOrderCommand {
  readonly customer: { readonly phone: string; readonly name: string | null };
  readonly lines: readonly { readonly sku: string; readonly units: number }[];
  readonly deliveryMode: string;
  readonly ref: string | null;
  readonly idempotencyKey: string | null;
}
```

Pasos, cada uno en una función privada:

1. **Nombre.** Recorta `customer.name`; nulo, vacío o de más de 80 caracteres lanza `FieldValidationError` en `customer.name` («Escribe tu nombre (hasta 80 caracteres)»). Va antes que todo para que un pedido sin nombre no registre a nadie.
2. **SKU a variante.** Llama a `CatalogPricingPort.variantIdsBySku(skus)`, que devuelve un `Map` de SKU en minúsculas a id de variante para **toda variante que exista**, activa o no, publicada o no. Un SKU ausente da `FieldValidationError` con un problema por cada `lines[i].sku` («Ese producto ya no existe»). Ninguna llamada antes de este paso registra a la clienta.
3. **Delegar.** Llama a `PlaceOrderUseCase.execute` con `source: 'WEB'`, `cartCode: null`, las líneas ya con `variantId`, `customer: { phone, name }` (el nombre recortado), `recipientName` igual a ese nombre, `ref`, la clave y `createdBy: null`.
4. **Traducir errores de línea.** Si el delegado lanza `FieldValidationError`, cada campo `lines[i].variantId` pasa a `lines[i].sku`, con el mensaje «Ese producto no está disponible» o, si es repetido, «Ese producto está repetido». Los demás campos pasan iguales. Un error que no es `FieldValidationError` sale tal cual.
5. **Vista pública.** Con el `OrderResult` del delegado arma la vista con `toPublicOrder` (D4) y devuelve `{ order: PublicOrderResult, replayed }`.

Por qué se resuelve la existencia y no la publicación: `PlaceOrderUseCase` repite por clave antes de leer precios. Si el paso 2 rechazara un SKU no publicado, el reintento de un pedido ya creado cuyo producto se despublicó daría 422 en lugar del pedido original. Resolviendo solo la existencia, la publicación la decide el delegado después de la repetición, como en `POST /orders`. Como un SKU existente siempre da la misma variante, la huella de idempotencia es la misma con cualquier mayúscula.

Por qué ampliar `CatalogPricingPort` y no un puerto nuevo: la lectura es de las mismas tablas, del mismo contexto consumidor y con el mismo adaptador (`SqlCatalogPricing`, una consulta `WHERE lower(v.sku) = ANY($1)` sobre `citext`); un puerto aparte duplicaría fake, contrato y cableado. Alternativa descartada: que `PlaceOrderCommand` acepte SKU, que mezcla dos formas de nombrar la variante en el comando común y cambia la huella de los pedidos existentes.

`CatalogPricingPort` queda:

```ts
interface CatalogPricingPort {
  price(variantIds: string[]): Promise<Map<string, VariantPricing>>;
  // SKU en minúsculas → id de la variante, para toda variante que exista (activa o no). Sin N+1.
  variantIdsBySku(skus: string[]): Promise<Map<string, string>>;
}
```

### D4. Vista pública del pedido

- `PublicOrderResult` y `PublicOrderLineResult` (`orders/application/dtos/public-order.dtos.ts`) tienen exactamente las claves del spec `web-checkout` («The public order view carries no personal data»). `photo` es `{ alt, thumb, card } | null`, con las direcciones de la tienda (`/m/<id>/thumb-<rev>.webp` y `/m/<id>/card-<rev>.webp`); la función `publicPhoto(ref)` vive en `orders/application/support/public-photo.ts`, porque `orders` no importa código de `catalog` fuera de un adaptador.
- `toPublicOrder(order: OrderResult, descriptions)` copia campo por campo (lista blanca), calcula `expiresAt` con `earliestActiveExpiry(order.lines)` (el menor `expiresAt` de las líneas con `reservationStatus` `ACTIVE`, o null) y describe cada línea. Una prueba compara las claves con la lista permitida, como hace el catálogo.
- `GetPublicOrderUseCase` (aplicación) recibe `{ orderId }`: un id que no es uuid (`isOrderId`), que no existe o cuyo origen no es `WEB` lanza `OrderNotFoundError`; si no, lee las reservas con `OrderReservationsPort.listByHolder`, arma el `OrderResult` con `toOrderResult`, pide las descripciones y devuelve `toPublicOrder`. No escribe nada.
- `PublicOrdersController` (`orders/infrastructure/http/public-orders.controller.ts`, ruta `public/orders`): `POST` con `@Public()`, `@UseGuards(WebOrderThrottlerGuard)`, el esquema de forma `createWebOrderSchema` y el código de `createStatusCode`; `GET :id` con `@Public()` y `Cache-Control: no-store`. El esquema solo valida tipos (`customer.phone` y `customer.name` texto o nulo, `lines` lista de `{ sku: string, units: number entero }`, `deliveryMode` texto, `ref` texto o nulo); todo lo demás es 422 del caso de uso, como en `POST /orders`.

Por qué el id es el enlace secreto: es un uuid v4 (122 bits aleatorios) que ya existe y no se muestra en ningún otro lugar público; un token aparte obligaría a una columna, a su índice y a guardarlo en la tienda igual que el id. El código no sirve de enlace: es correlativo. Solo los pedidos `WEB` son públicos porque los demás nunca se entregaron a la clienta por un enlace.

### D5. Reglas de compra

`OrderSettings` suma `holdSeconds` (de `RESERVATION_TTL_SECONDS`). `GetCheckoutRulesUseCase` (aplicación) devuelve `{ maxPairs: maxPairsPerCustomer, maxLines: cartMaxLines, holdSeconds }`. `PublicCheckoutRulesController` (`public/checkout-rules`, `@Public()`) responde con `sendCacheableJson`.

`maxLines` se suma a las reglas porque la tienda necesita `CART_MAX_LINES` para limitar el carrito sin repetir el valor, y la API es la única que lo conoce. Las unidades se limitan con `maxPairs`, que en la web siempre es el tope que manda (cuenta además los pares abiertos de la clienta). Si alguien configura `CART_MAX_UNITS` por debajo de `ORDER_MAX_PAIRS_PER_CUSTOMER`, la API responde 422 en `lines` y la tienda lo muestra (D10).

### D6. Límite por IP de la web

- `throttling.module.ts` suma `WEB_ORDER_THROTTLER_NAME = 'web-order'` con `ttl: WEB_ORDER_WINDOW_SECONDS * 1000` y `limit: WEB_ORDER_LIMIT`.
- `WebOrderThrottlerGuard` (`orders/infrastructure/http/web-order-throttler.guard.ts`) copia la forma de `CartIssueThrottlerGuard`: `getTracker` da `web-order:<request.ip>` y `handleRequest` deja pasar todo throttler que no sea `web-order`. Cuenta toda petición a `POST /public/orders`, también las que terminan en 422 o 409: frena también a quien prueba SKU o teléfonos.
- `request.ip` es la IP de la clienta solo si la petición llega desde una dirección de `TRUST_PROXY`. En producción la tienda llama a la API por la red interna, así que `TRUST_PROXY` debe incluir la dirección o la subred del contenedor de la tienda (Migration Plan). Las variables entran a `env.schema.ts` con `WEB_ORDER_LIMIT: z.coerce.number().int().min(1).max(1000).default(20)` y `WEB_ORDER_WINDOW_SECONDS: …min(1).max(86400).default(600)`.
- **El límite es de la compra sin cuenta** (decisión del dueño, 2026-12-08: «el límite por IP solo aplica para las anónimas», y la tienda debe animar a crear una cuenta). Hoy no existen cuentas de clienta, solo del personal, así que toda petición a `POST /public/orders` es anónima y cuenta para el límite. Cuando existan (`customer-accounts`), el pedido de una clienta con sesión no cuenta para el límite por IP: ese change le da un cupo propio por cuenta en el mismo guard. Mientras tanto el valor por defecto se queda en 20, porque todas las clientas reales compran sin cuenta.

### D7. Descripción de las líneas

`LineDescriptionsPort` (aplicación, `orders/application/ports/line-descriptions.port.ts`):

```ts
interface LineDescription {
  variantId: string;
  productName: string;
  slug: string;
  size: string;
  color: string | null;
  photo: { id: string; revision: number; alt: string } | null;
}
interface LineDescriptionsPort {
  // Una sola consulta para todo el lote; un id desconocido no está en el mapa.
  describe(variantIds: readonly string[]): Promise<Map<string, LineDescription>>;
}
export const LINE_DESCRIPTIONS = Symbol('LineDescriptionsPort');
```

- **Implementación:** `SqlLineDescriptions` (`orders/infrastructure/persistence/sql-line-descriptions.ts`), una sola consulta: `product_variants` con `products` y un `LEFT JOIN LATERAL` que toma de `product_photos` la de menor `position` cuya fila de `media_assets` existe con `published = true`. No filtra por activo: un pedido viejo de un producto desactivado sigue descrito. Descarta los ids que no son uuid.
- **Fake:** `FakeLineDescriptions` (`orders/testing/fake-line-descriptions.ts`), con `seed(description)`.
- **Contrato:** `lineDescriptionsContract(label, make)` (`orders/testing/line-descriptions.contract.ts`), contra el fake en `orders/testing/fakes.spec.ts` y contra Postgres en `services/api/test/orders/sql-line-descriptions.e2e-spec.ts`. `make()` devuelve `{ port, seed }`; en Postgres, `seed` inserta producto, variante, fotos e imágenes con SQL de prueba. Casos: describe varias variantes; foto de menor posición; la primera imagen borrada o no publicada cede a la siguiente; sin fotos da null; producto y variante inactivos se describen; id desconocido o mal formado no está.
- **Uso:** `DescribeOrderLinesUseCase` (aplicación) recibe un `OrderResult` (o varios) y devuelve las líneas con su descripción; la usan el controlador del personal (D9), `PlaceWebOrderUseCase`, `GetPublicOrderUseCase` y `ListOrdersUseCase`. Si una variante no tiene descripción (no debería pasar: las variantes no se borran), la línea sale con `productName` igual a su SKU y el resto nulo.

Por qué una lectura SQL propia y no `PublicCatalogReader` con `MediaReferencesPort`: el catálogo público lee por `slug`, solo lo publicado y en dos pasos; aquí se lee por id de variante, también lo inactivo, y en una consulta. Sigue el precedente de `SqlCatalogPricing`: SQL de solo lectura sobre tablas de otros contextos desde un adaptador de `orders`, sin importar su código.

### D8. Lista y búsqueda del personal

**Clasificar la búsqueda (dominio).** `classifyDeskQuery(raw)` en `orders/domain/desk-query.ts`, función pura:

1. Recorta; vacío o de más de 60 caracteres lanza `InvalidDeskQueryError` (`ValidationError`, campo `q`).
2. Si `OrderCode.parse` lo acepta: `{ kind: 'code', number }`.
3. Si, sin espacios, guiones ni `+`, son solo dígitos: de 1 a 4, `{ kind: 'position', position }` (0 da una posición imposible y la lista queda vacía); de 5 o más, `{ kind: 'phone', digits }`.
4. Si no: `{ kind: 'text', text }`.

**El puerto (dominio, como `PublicCatalogReader`).** `OrderDeskReader` en `orders/domain/order-desk.reader.port.ts`:

```ts
type DeskGroup = 'awaiting' | 'attention' | 'paid' | 'all';
interface DeskFilter {
  group: DeskGroup;
  onlyPaid: boolean;
  search: DeskSearch | null;
  page: number;      // desde 1
  pageSize: number;  // 20
}
interface DeskRow {
  id: string; number: number; status: OrderStatus; source: OrderSource;
  deliveryMode: DeliveryMode; totalCents: number; createdAt: Date;
  expiresAt: Date | null; attentionReason: AttentionReason | null; paymentClaimedAt: Date | null;
  customerPhone: string; customerName: string | null; recipientName: string | null;
  lines: { lineNo: number; variantId: string; sku: string; units: number; priceCents: number; status: LineStatus }[];
}
interface OrderDeskReader {
  list(filter: DeskFilter): Promise<{ rows: DeskRow[]; total: number }>;
}
export const ORDER_DESK_READER = Symbol('OrderDeskReader');
```

- **Implementación:** `SqlOrderDeskReader` (`orders/infrastructure/persistence/sql-order-desk.reader.ts`). Dos consultas fijas: una con `count(*) OVER ()` que filtra, ordena por `created_at DESC, number DESC` y pagina los ids; otra que trae esos pedidos con la clienta, sus líneas en `json_agg` y `expiresAt` como `min(sr.expires_at)` de las reservas vigentes (`order_lines.reservation_id`) en `ACTIVE`. Filtros: `awaiting` es `status IN ('RESERVING','RESERVED','CONFIRMING')`, `attention` es `attention_reason IS NOT NULL`, `paid` es `status = 'PAID'`, `all` no filtra; `onlyPaid` suma `status = 'PAID'`. Búsqueda: `code` por `number`; `position` por `((number - 1) % 9999) + 1`; `phone` por `customers.phone LIKE '%' || $digits || '%'`; `text` por `ILIKE … ESCAPE '\'` (con `\`, `%` y `_` escapados en la aplicación del adaptador) sobre `customers.name`, `orders.recipient_name` y, con `EXISTS`, `products.name` y `order_lines.sku` de sus líneas.
- **Fake:** `InMemoryOrderDeskReader` (`orders/testing/in-memory-order-desk.reader.ts`), con `seed(row, productNames)`; aplica los mismos filtros en memoria.
- **Contrato:** `orderDeskReaderContract(label, make)` (`orders/testing/order-desk.reader.contract.ts`), partido en `groupCases`, `searchCases` y `pageCases`, contra el fake en un `*.spec.ts` y contra Postgres en `services/api/test/orders/sql-order-desk.reader.e2e-spec.ts`. `make()` devuelve `{ reader, seed }`; en Postgres `seed` inserta clienta, producto, variante, pedido, líneas y reservas con SQL de prueba. Primero van los casos que siembran y leen un pedido; después grupos, búsqueda y páginas.

**El caso de uso (aplicación).** `ListOrdersUseCase` recibe `ListOrdersQuery { group: string | null; q: string | null; page: string | null; onlyPaid: boolean }`. Valida `group` (nulo es `awaiting`, o `all` si hay `q`) y `page` (entero de 1 o más) con `FieldValidationError`; clasifica `q`; llama al lector; describe las líneas de toda la página con una sola llamada a `LineDescriptionsPort`; y devuelve `ListOrdersResult { items, total, page, pageSize }`. Cada ítem lleva `code` y el contacto. Es el resultado de una ruta del personal: el requisito «Use case results carry no personal data» habla de crear, confirmar, cancelar y consultar, y la lista lleva el contacto a propósito, como la respuesta HTTP de `GET /orders/:id`.

**La ruta.** `GET /orders` en `OrdersController`, con `@Roles('ATENCION', 'GERENTE', 'DESPACHO')`; `onlyPaid` sale de `seesAllOrders(user)`, como en `GET /orders/:id`. El esquema de la consulta (`listOrdersQuerySchema`) solo valida que sean textos.

Por qué dos consultas y no una vista materializada ni un índice de texto: el negocio vende menos de 5 mil Bs al mes; una búsqueda secuencial sobre miles de pedidos es rápida y la e2e de consultas fijas asegura que no crezca con la página. Se revisa si la lista pasa de 300 ms en el p95 (Risks).

### D9. Respuestas del personal con código y líneas descritas

`OrderResponseDto` pasa a `OrderResult & { contact; lines: DescribedLine[] }`, donde `DescribedLine` es la línea de siempre más `productName`, `slug`, `size`, `color` y `photo` (`{ id, revision } | null`). El controlador llama a `DescribeOrderLinesUseCase` después del caso de uso, igual que llama a `GetOrderContactUseCase`; `toOrderResponse(order, contact, descriptions)` los une. Así los cuatro casos de uso existentes no cambian y sus resultados siguen sin datos personales. El panel arma la dirección de la foto con su `variantUrl` (`/api/public/media/<id>/thumb-<rev>.webp`), por eso la respuesta del personal lleva id y revisión y no la dirección de la tienda.

### D10. Tienda

**Piezas puras (`apps/shop/src/lib/`), cada una con su prueba:**

- `cart.ts`: `CART_COOKIE = 'carrito'`; `readCart(raw)` valida con una función propia (lista de hasta 50 objetos con `slug` y `sku` de texto y `units` entero de 1 a 50) y da `[]` ante cualquier otra cosa; `writeCart(lines)`; `addLine`, `setUnits` y `removeLine` devuelven `{ lines, outcome }` con `outcome` `added`, `over-pairs`, `over-lines` o `unchanged`, según las reglas.
- `checkout-rules.ts`: lee `GET /public/checkout-rules` con la misma caché de 15 s y el mismo comportamiento ante fallos que `settings.ts`, pero sin valores por defecto: si nunca se pudo leer, devuelve `null` y agregar no cambia el carrito.
- `phone.ts`: `toE164Bo(raw)` quita espacios, guiones y paréntesis; `^(\+?591)?([67]\d{7})$` da `+591…`; otra cosa da `null`.
- `client-ip.ts`: `clientIp(read: () => string): string | null`, que devuelve `null` si `read` lanza o da un texto vacío.
- `orders.ts`: `placeWebOrder(body, key, clientIp: string | null)` (`POST /public/orders` con `Idempotency-Key` y, solo si la IP no es `null`, `X-Forwarded-For`; tiempo máximo de 8 s, que cubre la espera de 5 s de la API) y `getPublicOrder(id)` (sin caché). Devuelven una unión `{ ok: true, status, order } | { ok: false, status, body }` o lanzan `OrdersUnavailableError` si la API no responde.
- `order-message.ts`: `orderMessage(order)` arma el texto del spec: `Pedido A-0012`, una línea por línea del pedido (`<producto>, talla <talla>[, <color en minúsculas>][ (<n> pares)]`), `Total: <formatBs>` y `Quiero pagar.`.
- `order-status.ts`: el texto de cada estado y su paso siguiente (spec `shop-checkout`), y `holdUntil(expiresAt)` con `Intl.DateTimeFormat('es-BO', { timeZone: 'America/La_Paz', hour: '2-digit', minute: '2-digit' })`.

**Páginas.**

- `src/pages/carrito.astro` atiende `GET` y `POST`. En `POST` lee `accion` (`agregar`, `cambiar`, `quitar`, `confirmar`). Las tres primeras cambian la cookie y responden `Astro.redirect('/carrito', 303)` con un aviso de un solo uso en la cookie `carrito_aviso` (`httpOnly`, 60 s). `confirmar` normaliza el teléfono, llama a `placeWebOrder(body, key, Astro.locals.clientIp)` con la clave del campo oculto `clave`, y con 201, 200 o 202 guarda `ultimo_pedido` (`httpOnly`, `sameSite=lax`, 7 días), vacía el carrito si el estado es `RESERVED` o `RESERVING` y redirige con 303 a `/pedido/<id>`. Ante un error vuelve a pintar la página con lo escrito, el mensaje y la misma clave; con 409 `ORDER_IDEMPOTENCY_CONFLICT`, con una clave nueva. Un `GET` crea la clave con `crypto.randomUUID()`. La página pinta cada línea con `catalog.product(slug)` (caché de 15 s) y la variante por SKU; una línea cuyo producto o SKU ya no está se quita de la cookie con un aviso.
- `src/pages/pedido/[id].astro`: lee `getPublicOrder`; 404 con enlace al catálogo; si no, pinta código, líneas, total, modalidad, estado y la acción. Responde con `X-Robots-Tag: noindex`, `<meta name="robots" content="noindex">`, `Cache-Control: no-store` y `Referrer-Policy: no-referrer`. Los bloques que cambian con el estado van en `data-live`.
- `src/scripts/order-live.ts`: con la pestaña visible, cada 10 s pide la misma página y reemplaza los bloques `data-live` como `picker.ts`; se detiene en `PAID`, `CANCELLED`, `REJECTED` y `EXPIRED`. Sin JavaScript, el enlace «Actualizar estado» apunta a la misma página.

**Componentes.** `AddToCartForm.astro` (formulario `POST /carrito` con `accion=agregar`, `slug`, `sku`; en los bloques `data-live` del detalle y de la barra fija, así `picker.ts` lo actualiza al cambiar la talla), `CartLine.astro`, `CheckoutForm.astro`, `OrderLines.astro`, `OrderStatusBlock.astro`, `PayCta.astro` y `CartNavLink.astro`. `InquiryCta.astro` gana una variante secundaria (enlace con borde) para «Consultar por WhatsApp».

**Navegación.** `src/middleware.ts` deja `locals.cartCount` (`cartPairs(readCart(<cookie>))`) y `locals.clientIp` (`clientIp(() => context.clientAddress)`); `src/env.d.ts` declara los dos como obligatorios (`cartCount: number`, `clientIp: string | null`). `NAV_LINKS` suma `{ label: 'Carrito', href: '/carrito', icon: 'bag' }` entre Catálogo y Contacto; la barra inferior queda con 5 pestañas (Inicio, Catálogo, Carrito, Contacto y WhatsApp), de 72 px a 360 px. El número va en una insignia y el nombre accesible es «Carrito, N pares».

**`robots.txt`.** `buildRobots` suma `Disallow: /carrito` y `Disallow: /pedido/`.

**Pie.** La línea pasa a «Tu nombre y tu WhatsApp solo se usan para tu pedido.».

**Origen y IP detrás del proxy.** `astro.config.mjs` declara `security: { checkOrigin: true, allowedDomains }`, con `allowedDomains` armado al construir desde `SITE_URL` (`[{ protocol: 'https', hostname: <host de SITE_URL> }]`) más `localhost` para el desarrollo. El `Dockerfile` de la tienda recibe `ARG SITE_URL` antes de `pnpm build`. Con eso, detrás del proxy, `url.origin` es el del sitio, el `Origin` del navegador coincide y `clientAddress` toma el primer valor de `X-Forwarded-For`. Astro solo confía en `X-Forwarded-For` cuando el `Host` (o `X-Forwarded-Host`) de la petición coincide con `allowedDomains`; sin `allowedDomains`, el adaptador de Node usa `localhost` como host. La tienda manda ese valor a la API. Alternativa descartada: leer `X-Forwarded-For` a mano en la tienda, que repetiría la validación de Astro y confiaría en cualquier cabecera.

**Pruebas de páginas.** El contenedor de pruebas de Astro (`experimental_AstroContainer`) de la versión instalada, comprobado ejecutándolo: no corre `src/middleware.ts`; deja `clientAddress` vacío, así que leer `Astro.clientAddress` lanza `StaticClientAddressNotAvailable`; `renderToResponse` no pone las cabeceras `Set-Cookie` (las cookies escritas se leen con `App.getSetCookieFromResponse(response)` de `astro/app`); y `checkOrigin` no se aplica dentro del contenedor. Por eso las pruebas pasan `locals` con `testLocals(over)` de `apps/shop/src/test/locals.ts` (devuelve `{ ref: null, cartCount: 0, clientIp: null, ...over }`) y leen las cookies con `setCookies(response)` de `apps/shop/src/test/cookies.ts`. El cableado del middleware y el comportamiento detrás del proxy se comprueban contra el servidor construido con `pnpm --dir apps/shop check:proxy` (`apps/shop/scripts/check-proxy.mjs`): una API de mentira con `node:http`, el servidor de la tienda apuntando a ella y tres comprobaciones (insignia del carrito, envío aceptado detrás del proxy con `X-Forwarded-For` reenviado, envío de otro sitio rechazado).

**UX.** Toda pantalla nueva sigue `.ux/config.yaml` y `.ux/standard/` (tokens, marca y usuarios), se escribe con la skill `modern-web-guidance` y se revisa con `ux-check`. El detalle conserva una sola acción principal. `/carrito` y `/pedido/<id>` tienen una acción principal cada una («Confirmar pedido» y «Pagar por WhatsApp»).

### D11. Panel

- `src/lib/session.ts`: `Permission` suma `'orders:write'` (`GERENTE`, `ATENCION`) y `'orders:read'` (los tres roles). `AdminLayout.astro`: `allLinks` suma `{ href: '/pedidos', label: 'Pedidos', icon: 'receipt' }` para los tres roles, y `readOnly` pasa a `!can(catalog:write) && !can(stock:write) && !can(orders:write)`.
- Proxy: `isMedia` y `allowed` pasan de `src/pages/api/[...path].ts` a `src/lib/proxy-paths.ts`, con su prueba; `allowed` acepta `orders` exacto y `orders/…` (no `orders-algo`).
- `src/lib/orders.ts`: tipos de la respuesta, `GROUPS` (`esperando` → `awaiting`, `atencion` → `attention`, `pagados` → `paid`, `todos` → `all`), los textos de cada estado y de cada motivo de atención (por ejemplo `PAYMENT_TO_CONFIRM` «Pago anotado: falta confirmarlo», `EXPIRED_WITH_PAYMENT` «Venció con el pago anotado», `LATE_PAYMENT_NO_STOCK` «El pago quedó anotado, pero ya no hay stock de ese par»), `lineText`, `timeLeft(expiresAt, now)`, `chatLink(phone, name, code)` y `photoUrl(photo)` con `variantUrl`. Funciones puras con prueba.
- `src/pages/pedidos.astro` con la isla `OrdersBoard.tsx`: pestañas, buscador (`<form role="search">`), lista, paginación y detalle en una hoja (`OrderDetail.tsx`) que se abre con `?pedido=<id>` en la URL. `ConfirmDialog` usa `<dialog>` modal. El sondeo de la lista sigue el patrón de `src/lib/stock.ts`, con `visibilitychange`. «Confirmar pago» y «Cancelar pedido» aparecen solo en `RESERVING`, `RESERVED` y `EXPIRED`; la petición única se asegura desactivando el botón mientras se envía, porque las rutas de confirmar y cancelar no leen `Idempotency-Key`. Confirmar un `EXPIRED` es el pago tardío: con el par libre el pedido vuelve `RESERVED` con `PAYMENT_TO_CONFIRM` y se confirma otra vez; sin stock sigue `EXPIRED` con `LATE_PAYMENT_NO_STOCK`. Confirmar: 200 pinta el pedido; 202 consulta `GET /orders/:id` cada 2 s, hasta 30 s, mientras esté `RESERVING` o `CONFIRMING` y, si se agota, dice «Sigue confirmando; revisa en un momento»; 409 explica el motivo.
- Despacho: la isla recibe los permisos del servidor; sin `orders:write` muestra solo «Pagados» y oculta las acciones. La API filtra igual (D8), así que esconder las pestañas no es la seguridad.

### D12. Datos y configuración

- Migración `1795000000001-AddWebOrderSource` (D2). Sin tablas nuevas.
- Variables nuevas de la API: `WEB_ORDER_LIMIT` y `WEB_ORDER_WINDOW_SECONDS`, en `env.schema.ts`, `env.schema.spec.ts`, `test/config.e2e-spec.ts` y `services/api/.env.example`, que además explica que `TRUST_PROXY` debe incluir la red de la tienda en producción.
- `docs/database.dbml`: la nota de `orders.source` suma `WEB`; la de `orders.number` dice que de él sale el código `A-0001`; `products` suma `slug`.

### Ubicación de cada pieza

| Pieza | Capa | Archivo |
|---|---|---|
| `OrderCode` | domain | `orders/domain/value-objects/order-code.vo.ts` |
| `ORDER_SOURCES` con `WEB`, `PAIR_CAPPED_SOURCES`, `isPairCapped` | domain | `orders/domain/value-objects/order-values.ts` |
| `classifyDeskQuery`, `DeskSearch`, `InvalidDeskQueryError` | domain | `orders/domain/desk-query.ts`, `orders/domain/errors/order.errors.ts` |
| `OrderDeskReader` (puerto de lectura) | domain | `orders/domain/order-desk.reader.port.ts` |
| `LineDescriptionsPort` | application | `orders/application/ports/line-descriptions.port.ts` |
| `CatalogPricingPort.variantIdsBySku` | application | `orders/application/ports/catalog-pricing.port.ts` |
| `OrderSettings.holdSeconds` | application | `orders/application/ports/order-settings.ts` |
| `PlaceWebOrderCommand`, `PublicOrderResult`, `ListOrdersQuery`, `ListOrdersResult`, `CheckoutRulesResult` | application | `orders/application/dtos/web-order.dtos.ts`, `public-order.dtos.ts`, `desk.dtos.ts` |
| `toOrderResult` con `code` | application | `orders/application/dtos/order.dtos.ts` |
| `toPublicOrder`, `earliestActiveExpiry`, `publicPhoto` | application | `orders/application/support/public-order.ts`, `public-photo.ts` |
| `PlaceWebOrderUseCase`, `GetPublicOrderUseCase`, `GetCheckoutRulesUseCase`, `ListOrdersUseCase`, `DescribeOrderLinesUseCase` | application | `orders/application/use-cases/*.use-case.ts` |
| `SqlCatalogPricing.variantIdsBySku` | infrastructure | `orders/infrastructure/persistence/sql-catalog-pricing.ts` |
| `SqlLineDescriptions` | infrastructure | `orders/infrastructure/persistence/sql-line-descriptions.ts` |
| `SqlOrderDeskReader` | infrastructure | `orders/infrastructure/persistence/sql-order-desk.reader.ts` |
| `PublicOrdersController`, `PublicCheckoutRulesController`, `createWebOrderSchema`, `toPublicOrderResponse` | infrastructure | `orders/infrastructure/http/public-orders.controller.ts`, `public-checkout-rules.controller.ts`, `web-orders.dto.ts` |
| `GET /orders`, `listOrdersQuerySchema`, `toOrderResponse` con líneas descritas | infrastructure | `orders/infrastructure/http/orders.controller.ts`, `orders.dto.ts` |
| `WebOrderThrottlerGuard` | infrastructure | `orders/infrastructure/http/web-order-throttler.guard.ts` |
| Throttler `web-order`, variables nuevas | shared | `shared/infrastructure/http/throttling.module.ts`, `shared/infrastructure/config/env.schema.ts` |
| Migración del origen | shared | `shared/infrastructure/database/migrations/1795000000001-AddWebOrderSource.ts` |
| Fakes y contratos | testing | `orders/testing/` |
| Cableado | infrastructure | `orders/orders.module.ts` |

Todas las rutas son relativas a `services/api/src/`.

### Pruebas de contrato por puerto

| Puerto | Implementación | Fake | Contrato |
|---|---|---|---|
| `LineDescriptionsPort` (nuevo) | `SqlLineDescriptions` | `FakeLineDescriptions` | `lineDescriptionsContract` |
| `OrderDeskReader` (nuevo) | `SqlOrderDeskReader` | `InMemoryOrderDeskReader` | `orderDeskReaderContract` |
| `CatalogPricingPort` (ampliado) | `SqlCatalogPricing` | `FakeCatalogPricing` | `catalogPricingContract`, con casos nuevos de `variantIdsBySku` |

Cada contrato corre contra el fake en un `*.spec.ts` y contra Postgres en un `services/api/test/orders/*.e2e-spec.ts`.

### Recorrido de un pedido por la línea

1. La clienta elige talla y toca «Agregar al carrito»: `POST /carrito` (tienda), cookie actualizada, 303 a `/carrito`.
2. Escribe nombre y WhatsApp, elige recojo y toca «Confirmar pedido»: la tienda llama a `POST /public/orders` con la clave y su IP; `PlaceWebOrderUseCase` resuelve los SKU y delega; la API responde 201 con el pedido `RESERVED` y `code`; la tienda redirige a `/pedido/<id>`.
3. Toca «Pagar por WhatsApp»: se abre `wa.me` con `Pedido A-0012…`.
4. Atención abre «Pedidos», ve el pedido arriba de «Esperando pago» (o lo busca por `a12`, por el teléfono o por «sandalia»), revisa el total y le manda los datos para pagar por el chat.
5. La clienta paga fuera del sistema.
6. Atención toca «Confirmar pago»: `POST /orders/:id/confirm-payment`, 200 o 202 y sondeo hasta `PAID`. La página de la clienta pasa a «Pagado» en su siguiente lectura.

## Risks / Trade-offs

- **[El proxy no reenvía el dominio o la tienda se construye sin `SITE_URL`]** → Todas las clientas comparten la IP del proxy y el límite de 20 pedidos en 10 minutos vale para toda la tienda, que un Live agota; y un navegador sin `Sec-Fetch-Site` recibe 403. Mitigación: `allowedDomains` desde `SITE_URL` al construir, `check:proxy` contra el servidor construido y la lista de pasos de Migration Plan.
- **[Clientas que comparten IP]** → Las redes móviles entregan la misma IP pública a muchas clientas; en un Live, varias pueden chocar con el límite y leer «Hiciste varios pedidos seguidos». Mitigación: el límite es de 20 por defecto, igual que el de los códigos de carrito, y se sube con `WEB_ORDER_LIMIT` sin tocar código; el tope de pares por teléfono sigue frenando el abuso. Cuando existan las cuentas de clienta, quien compre con su cuenta queda fuera del límite.
- **[`X-Forwarded-For` falsificado]** → Una clienta puede mandar su propio `X-Forwarded-For`; si el proxy lo conserva a la izquierda, elige la IP con la que cuenta el límite. El freno de fondo es el tope de pares por teléfono, que no depende de la IP. Se acepta para este volumen.
- **[`TRUST_PROXY` de la API no incluye la tienda]** → La API cuenta la IP de la tienda para todas. Mitigación: `.env.example` lo explica y `configureHttp` ya avisa una vez si llega `X-Forwarded-For` de un origen no confiable.
- **[Pedidos basura sin cuenta]** → Alguien puede apartar 2 pares por teléfono inventado hasta que venzan. Mitigación: límite por IP, tope por teléfono y vencimiento de 30 minutos; la reputación por teléfono queda fuera.
- **[El enlace secreto se comparte]** → Quien tenga el enlace ve lo que se pidió, nunca quién lo pidió. La página no se indexa ni manda `Referer`.
- **[Códigos de tres letras]** → Después de `ZZ-9999` (casi 6 millones de pedidos) los códigos no se buscan por código; se buscan por teléfono, nombre o producto. Fuera de alcance real.
- **[Búsqueda sin índices]** → `ILIKE` con `%…%` recorre la tabla. Con el volumen del negocio es instantáneo; si el p95 de `GET /orders` pasa de 300 ms se agrega `pg_trgm`.
- **[Pedido pagado que vence]** → El hueco de `orders-reservations` sigue: si la venta no llega a aplicarse, el pedido pasa a `EXPIRED` y la clienta ve «Venció el apartado»; la página le pide escribir con su código si ya pagó. Se corrige en un change posterior.
- **[La persona tarda más de 30 minutos en cobrar]** → La reserva vence mientras se cobra. Alargarla al tomar el pedido queda en `admin-orders-crm`; hoy el pago tardío vuelve a apartar si el par sigue libre.
- **[El carrito se vacía en un pedido en tránsito que termina rechazado]** → Con 202 el carrito se vacía; si el pedido termina `REJECTED`, la clienta lo ve en su página y vuelve a armarlo desde el catálogo. Pasa solo si la cola tarda más de 5 s.
- **[Descripciones de líneas]** → Leen tablas de `catalog` y `media` desde `orders`. Es lectura, como `SqlCatalogPricing`, y la cubre su contrato contra Postgres.

## Migration Plan

1. Desplegar la API: la migración `1795000000001` amplía `CK_orders_source`; no toca filas.
2. Fijar en la API `WEB_ORDER_LIMIT` y `WEB_ORDER_WINDOW_SECONDS` (o dejar sus valores por defecto) y agregar a `TRUST_PROXY` la red interna desde la que llama la tienda.
3. Construir la tienda con `SITE_URL` como argumento de construcción y desplegarla. El proxy tiene que entregar a la tienda el `Host` del sitio, `X-Forwarded-Proto` y `X-Forwarded-For`; se comprueba con el paso 5.
4. Desplegar el panel.
5. Comprobar en producción: un pedido desde un teléfono, su código en el panel, confirmar pago y `PAID` en la página de la clienta; y que dos pedidos desde dos redes distintas no comparten el límite.

Vuelta atrás: el panel y la tienda vuelven a su versión anterior sin efecto en datos. La API anterior no conoce `WEB`: el `down` de la migración se niega a correr si hay pedidos `WEB`. Si ya los hay, se vuelve atrás solo la tienda (deja de crear pedidos) y la API se queda.

## Para los changes siguientes

- Despacho y entrega (paso 7): estados de despacho y entrega sobre los pedidos `PAID`, dirección y pantalla de Despacho, en un change posterior. La pestaña «Pagados» es su entrada.
- `admin-orders-crm`: «en cobro» (alargar la reserva al tomar el pedido), tablero de casos y pantalla de clientas; reutiliza `OrderDeskReader`.
- `sales-agent`: las herramientas del bot llaman a los mismos casos de uso: `ListOrdersUseCase` para buscar, `ConfirmPaymentUseCase` y `CancelOrderUseCase`. El origen `AGENT` ya tiene el tope.
- Cuentas de clienta: llegan en `customer-accounts`, que se aplica después de este change. La cuenta no se enlaza a la clienta por su teléfono, porque el número no está verificado; guarda los pedidos hechos con la sesión abierta y el último pedido de ese navegador. El pedido con sesión no cuenta para el límite por IP, y `/carrito` y `/pedido/<id>` invitan a crearla sin exigirla.
- Pedido pagado que retiene su par: si la venta no llega a aplicarse, el pedido conserva sus pares y avisa a una persona, en un change posterior.

## Diferencias con el roadmap

- El roadmap describe que el pedido nace cuando el agente lee el código del carrito. Con este change nace en la tienda, cuando la clienta confirma, y el chat de WhatsApp sirve para pagar. `cart-codes` queda para el agente y esta línea no lo usa.
- El carrito y el botón de la tienda eran de `shop-storefront-v2` (bloque 3) y la lista de pedidos de `admin-orders-crm` (bloque 4); este change los adelanta. El resto de esos changes sigue con su dueño.
- `GET /public/checkout-rules` lleva también `maxLines` (D5).
