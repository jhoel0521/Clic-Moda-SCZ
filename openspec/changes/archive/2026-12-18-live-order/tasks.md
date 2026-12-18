# Tasks

## Cómo se ejecutan

- **Dónde.** En los grupos 1 a 3, las rutas van desde `services/api/`; en el 4 y el 5, desde `apps/shop/src/`; en el resto, desde la raíz. Las que dicen `/docs/…` o `/apps/…` van siempre desde la raíz del repositorio. D1 a D14 son secciones de `design.md`, que también define los términos.
- **Escenarios.** Se citan por su nombre en inglés y su spec: LU (`live-updates`), LK (`order-link`), WC (`web-checkout`), COH (`customer-order-history`), OD (`order-desk`), OL (`order-lifecycle`), SK (`shop-checkout`), SAP (`shop-account-pages`), SC (`shop-cart`), SCP (`shop-catalog-pages`), PP (`product-photos`), PC (`public-catalog`) y PD (`production-deployment`). Cada prueba lleva el suyo en el nombre (`LU Order marked prepared: …`), como las que ya hay.
- **Una sola prueba al final.** Quien hace una tarea escribe el código y sus pruebas, pero no corre pruebas ni hace commits. «Comprueba» dice qué prueba demuestra la tarea. Todas se corren juntas en 8.4; ahí se arregla lo que falle y se hace el commit.
- **Orden.** Hay tres carriles que no comparten archivos y pueden ir a la vez: API (grupos 1, 2 y 3), tienda (4 y 5) y panel con producción (6 y 7). Dentro de un carril, las tareas van en orden. La tienda prueba contra `test/api-stub.ts`, así que no espera a la API. El grupo 8 empieza cuando los tres terminaron.
- **Lint.** Máximo 25 líneas por función, también en pruebas. `domain` no importa frameworks y `application` solo `@nestjs/common`.
- **Quién.** Los grupos 1 a 7 y las tareas 8.1 a 8.3 las hacen subagentes. De la 8.4 a la 8.7 las hace quien coordina.
- **Pantallas.** Antes de tocar HTML, CSS o JavaScript de cliente: skill `modern-web-guidance` y `.ux/standard/`. Solo tokens de `.ux/standard/tokens.json`.
- **Si una tarea choca con el código o con `design.md`,** quien la hace se detiene e informa. No decide por su cuenta.

## 1. API: avisos en vivo

- [x] 1.1 [shared: domain, application, infrastructure] Errores 503 y puerto de avisos (D5).
  - Crea en `src/shared/`: `domain/errors/live.errors.ts` y `application/live/live-changes.port.ts`.
  - Modifica `domain/errors/domain.error.ts` (`UnavailableError`) y `infrastructure/http/domain-error.filter.ts`, con sus pruebas: responde 503 con el código y el mensaje del error.
  - Comprueba: `domain-error.filter.spec.ts` con `LiveLimitReachedError`.

- [x] 1.2 [shared: infrastructure, testing] Avisos en memoria (D3, D4, D5).
  - Crea en `src/shared/`: `infrastructure/live/local-live-changes.ts` con su `.spec.ts`, `infrastructure/live/live.module.ts` (global) y `testing/live-changes.contract.ts`. Modifica `src/app.module.ts`.
  - El contrato recibe `make(): LiveChangesPort` y cubre: avisa a ese tema y no a otro; varios en un mismo tema; soltar deja de avisar y libera el lugar; soltar dos veces libera uno solo; fallan el 11.º de un tema, el 21.º de una IP y el 501.º en total; sin IP no cuenta el tope de IP; si un `onChange` lanza, `notify` no lanza y los demás reciben el aviso.
  - Comprueba: `local-live-changes.spec.ts`, que corre el contrato.

- [x] 1.3 [shared: infrastructure] Del puerto a un flujo SSE (D2, D4, D5).
  - Crea `src/shared/infrastructure/live/live-stream.ts` y su `.spec.ts`. Exporta `PING_MS` (25 s) y `MAX_AGE_MS` (30 min).
  - Comprueba, con reloj falso: cada mensaje es `{ type, data: '' }`, también `ping`; `ready` es lo primero al suscribirse; `changed` con cada aviso; LU «Quiet order» y «Connection reaches its age limit»; sin lugar lanza antes de devolver el flujo; con el `AbortSignal` ya abortado devuelve un flujo vacío sin tomar lugar; y si se aborta antes de suscribirse, suelta el lugar.

## 2. API: enlace, aviso y cuenta del pedido

- [x] 2.1 [orders: domain, application] Código de enlace (D8).
  - Crea en `src/orders/domain/value-objects/`: `crockford.ts`, `order-link-code.vo.ts` y `order-link-code.vo.spec.ts`. Modifica `cart-code.vo.ts` para usar `crockford.ts`.
  - Modifica `order.entity.ts` (`OrderProps`, `PlaceOrderInput`, lectura `linkCode`), `place-order.use-case.ts` (genera el código), `src/orders/testing/order-builders.ts` y las pruebas que llaman a `Order.place`.
  - Comprueba: `order-link-code.vo.spec.ts` (LK «Two orders in a row»; `parse` con minúsculas, con `O`, `I` y `L`, y con `A-0012` y `A0012`, que dan null; 10 caracteres con 7 bytes fijos), `order.entity.spec.ts` (LK «Code after paying») y la prueba de `CartCode`, sin cambios.

- [x] 2.2 [shared: infrastructure] Migración `1795500000001-AddOrderLinkCode` (D8, Migration Plan).
  - Crea la migración en `src/shared/infrastructure/database/migrations/` y `test/orders/link-code-migration.e2e-spec.ts`. Modifica `/docs/database.dbml`.
  - Crea `testLinkCode()` en `test/orders/orders-sql.ts` y suma `link_code` a los `INSERT INTO orders` de `orders-sql.ts` (los dos), `test/privacy/retention-sql.ts`, `test/support/harness.e2e-spec.ts` y `test/orders/order-migrations.e2e-spec.ts`; en este último, también a su lista `ORDER_COLUMNS`.
  - No toca `hold-migration`, `web-source-migration` ni `retention-migration`: siembran después de deshacer migraciones, cuando la columna no existe.
  - Comprueba: la e2e nueva (LK «Orders created before this change», formato, único y vuelta atrás con `undoUntil`) y `test/docs/dbml.e2e-spec.ts`.

- [x] 2.3 [orders: domain, infrastructure] Guardar el código y buscar por él.
  - Modifica `orders.repository.port.ts` (`findIdByLinkCode`), `order.rows.ts`, `typeorm-orders.repository.ts` (`INSERT_ORDER` y `orderParams` suman `link_code` como `$23`), `in-memory-orders.repository.ts` y `orders-repository.contract.ts`.
  - Comprueba: el contrato contra el falso y Postgres (guarda y devuelve el código; lo encuentra; uno que no existe da null) y que repetir la misma clave devuelve el pedido con su mismo código.

- [x] 2.4 [orders: application, infrastructure] Mostrar el código.
  - Modifica `order.dtos.ts`, `public-order.dtos.ts`, `support/public-order.ts`, `account-orders.reader.port.ts`, `sql-account-orders.reader.ts`, su falso y su contrato: `linkCode` en la vista pública y en la lista de la cuenta.
  - `toOrderResponse` (`orders.dto.ts`) lo quita: las respuestas del personal no cambian.
  - `chat-order.ts` lo excluye del tipo: el agente no lo recibe (D8). No se agrega ahí.
  - Comprueba: `public-order.spec.ts`, `account-orders.use-cases.spec.ts` y `test/orders/public-orders-api.e2e-spec.ts` con sus listas de claves permitidas al día (WC «Allowed keys only» y «Link code in the public view») y LK «Same order repeated» (dos `POST /public/orders` con la misma `Idempotency-Key`); `test/orders/orders-read-api.e2e-spec.ts` con LK «Order read by the team»; `chat-orders.use-cases.spec.ts` con LK «Order read by the agent».

- [x] 2.5 [orders: application] Leer un pedido por cualquiera de los dos enlaces (D5).
  - Crea `support/find-web-order.ts` y `use-cases/find-public-order-id.use-case.ts`, con sus `.spec.ts`. Modifica `get-public-order.use-case.ts` para usar `findWebOrder`, y `orders.module.ts`.
  - Comprueba: esas pruebas y `public-orders-api.e2e-spec.ts` con WC «Follow by link code», «Staff order by link code» y «Staff order is not public», y LK «Lowercase link» y «Readable code is not a link» (404 `ORDER_NOT_FOUND`).

- [x] 2.6 [orders: infrastructure] Avisar al guardar (D3).
  - Crea `src/orders/infrastructure/persistence/visible-state.ts` (`visibleState(order: Order): string`) con su `.spec.ts`. Modifica `typeorm-orders.repository.ts`: recibe `LIVE_CHANGES` en el constructor y `modify` avisa después de la transacción.
  - Crea `test/orders/order-live-notices.e2e-spec.ts`, que mira con el puerto, sin HTTP.
  - Comprueba: la e2e con LU «Order marked prepared», «Change that was not saved», «Reconciliation without changes», «Change of another order», «Change while disconnected» y «Two changes at once» (`Promise.all` de dos acciones sobre el mismo pedido).

- [x] 2.7 [orders: infrastructure] El límite de lecturas agrupa IPv6 (D5).
  - Modifica `public-order-read-throttler.guard.ts` (`getTracker` usa `super.getTracker`) y su `.spec.ts`.
  - Comprueba: esa prueba y `test/orders/public-orders-limit.e2e-spec.ts` con WC «IPv6 addresses of one network».

- [x] 2.8 [orders: infrastructure] Ruta `GET /public/orders/:id/live` (D4, D5).
  - Modifica `public-orders.controller.ts` (`@Public`, `@Sse`, `PublicOrderReadThrottlerGuard` y después `LiveOrderGuard`, que busca el pedido y toma el lugar) y crea `live-order.guard.ts` y `close-signal.ts`.
  - Crea `test/orders/public-orders-live-api.e2e-spec.ts`: abre conexiones reales con la API en un puerto libre y las cierra antes de `app.close()`.
  - Comprueba: cada mensaje llega con su línea `data: ` (se lee el texto crudo); LU «Watch by link code», «Order that cannot be watched», «Content of the notice», «Change right after opening», «Too many pages of one order», «Too many pages from one network», «Page closed» y «Too many openings from one IP»; el 503 llega como JSON, no como aviso; y `test/accounts/route-separation.e2e-spec.ts` con la ruta nueva.

- [x] 2.9 [orders: domain, application, infrastructure] Saber si el pedido se puede agregar (D11).
  - Modifica `order-account-links.port.ts`, `sql-order-account-links.ts`, `fake-order-account-links.ts` y `order-account-links.contract.ts` (`linkStateOf`). Crea `get-order-account-link.use-case.ts` con su `.spec.ts`. Modifica `account-order.dtos.ts` (`OrderAccountLinkResult`), `customer-orders.controller.ts` (`@Get(':id/account-link')`) y `orders.module.ts`.
  - Comprueba: el contrato contra el falso y Postgres, y `test/orders/customer-orders.e2e-spec.ts` con COH «Order without an account», «Order already mine», «Order that cannot be added» y «Question without a session».

- [x] 2.10 [docs] Documentar el patrón de avisos.
  - Suma a `ARCHITECTURE.md` una sección «Patrón: avisos en vivo»: cuándo usarlo, el tema, por qué no lleva datos y por qué `data: ''` es obligatorio, los topes, que supone un solo proceso y qué tendrá que sumar el chat (su ruta, su tema y sus topes). Actualiza ahí la sección de pedidos con el código de enlace.
  - Comprueba: `rg` encuentra cada archivo y clase que nombra.

## 3. API: color de la foto

- [x] 3.1 [catalog: domain] Color en la foto (D12).
  - Modifica `product-photos.vo.ts` (`ProductPhoto`) y `product.entity.ts` (`setPhotos` y `changeVariant`). Crea `src/catalog/domain/same-color.ts` con su `.spec.ts`.
  - Adapta a `ProductPhoto` lo que hoy arma `ProductPhotos` con `PhotoRef`: `product-photos.vo.spec.ts`, `entities.spec.ts`, `products-repository.contract.ts`, `catalog.mapper.ts` y `set-product-photos.use-case.ts`, todavía sin color.
  - Comprueba, en las pruebas del dominio: PP «Color of another product» (`FieldValidationError` en `photos.0.color`), «Color in other case», «Two spellings of one color» y «Last variant renamed».

- [x] 3.2 [shared, catalog: infrastructure] Migración `1795500000002-AddPhotoColor` y guardado.
  - Crea la migración y `test/catalog/photo-color-migration.e2e-spec.ts`. Modifica `/docs/database.dbml`, `product-photo.orm-entity.ts`, `catalog.mapper.ts`, `in-memory-products.repository.ts` y `products-repository.contract.ts`.
  - Comprueba: la e2e nueva (PP «Photos saved before this change» y vuelta atrás), el contrato contra el falso y Postgres, y `test/docs/dbml.e2e-spec.ts`, que suma `product_photos` a su lista `TABLES`.

- [x] 3.3 [catalog: application, infrastructure] Recibir y devolver el color.
  - Modifica `product.dtos.ts`, `set-product-photos.use-case.ts`, `get-product.use-case.ts`, `product.dto.ts` (`photosSchema`) y `products.controller.ts`. El error de imagen sigue en `photos.<posición>`.
  - Comprueba: `product-photos.use-cases.spec.ts` y `test/catalog/product-photos.e2e-spec.ts` con PP «Photos with colors», «Color of another product» y «Old request shape».

- [x] 3.4 [catalog: domain, application, infrastructure] Color en el catálogo público.
  - Modifica `public-catalog.reader.port.ts` (`photoIds` pasa a `photos: { mediaId, color }[]`), `sql-public-catalog.reader.ts`, `in-memory-public-catalog.reader.ts`, `public-catalog-reader.contract.ts`, `to-public.ts`, `public-catalog.dtos.ts` y `list-public-catalog.use-case.ts` (elige la foto por familia). Cambia a `photos` los dos cuerpos `mediaIds` de `test/catalog/public-catalog.e2e-spec.ts`.
  - Comprueba: `public-catalog.use-cases.spec.ts` y `test/catalog/public-catalog.e2e-spec.ts` con PC «Detail with colors», «Filter by black» y «No photo of the filtered color»; el listado sigue haciendo las mismas consultas con 3 productos que con 48.

- [x] 3.5 [orders: application, testing] La regla de la foto de una línea (D12).
  - Crea `src/orders/application/support/photo-for-color.ts` con su `.spec.ts`, que recorre la tabla de casos de D12.
  - Modifica `line-descriptions.contract.ts` (`PhotoSpec` suma `color`), `fake-line-descriptions.ts` (usa `photoForColor`) y `fakes.spec.ts`.
  - Comprueba: el contrato contra el falso con OD «First photo was deleted», «Product without photos», «Photo of the ordered color» y «Color without its own photo».

- [x] 3.6 [orders: infrastructure] La foto del color pedido, desde la base.
  - Modifica `sql-line-descriptions.ts` (una sola consulta trae las fotos publicadas de cada producto en orden; elige con `photoForColor`) e `insertPhoto` en `test/orders/orders-sql.ts`.
  - Comprueba: el contrato contra Postgres en `test/orders/sql-line-descriptions.e2e-spec.ts`; `public-orders-api.e2e-spec.ts` con WC «Line photo»: una línea «Beige» y una foto «Beige» que no es la principal; `orders-read-api.e2e-spec.ts` con OL «Read a described order»; y `orders-payment-api.e2e-spec.ts` con OL «Confirming returns the described order».

## 4. Tienda: el pedido

- [x] 4.1 [shop] Los pedidos que recuerda el navegador (D10).
  - Crea `lib/recent-orders.ts` y `lib/recent-orders.test.ts`. `readRecent(value, now)` da los ids vigentes, el más nuevo primero; `addRecent(value, id, now)` da el valor nuevo de la cookie.
  - Comprueba: SK «Browser with the old cookie», «More than 20 orders» y «Each order has its own 30 days»; un id repetido queda en su lugar y con su fecha; un texto roto da una lista vacía; y 20 pedidos pesan menos de 1.000 bytes.

- [x] 4.2 [shop] Recordar el pedido al confirmar (D9, D10).
  - Modifica `lib/orders.ts` (`linkCode` obligatorio en `PublicOrder`), `lib/checkout-post.ts` (usa `addRecent`, redirige al código de enlace y pierde `LAST_ORDER_COOKIE`), `pages/carrito.astro` y `pages/cuenta/salir.astro` (`RECENT_COOKIE`).
  - Suma `linkCode: '7K3M9QX2AB'` a los pedidos de prueba de `orders.test.ts`, `checkout.test.ts`, `order-page.test.ts`, `account-lists.test.ts` y `account-invite.test.ts`, y al `ORDER` de `/apps/shop/scripts/check-proxy.mjs`. Cambia por uuid los valores de `ultimo_pedido` en `cart-page.test.ts` y `account-home.test.ts`.
  - Comprueba: `checkout.test.ts` con SK «Reserved order», «Order without stock» y «Second order from the same browser»; `cart-page.test.ts` (el enlace lleva el id, sin la fecha) y `account-home.test.ts`.

- [x] 4.3 [shop] Sumar los pedidos al entrar (D10).
  - Modifica `lib/finish-sign-in.ts`: reclama todos con `Promise.allSettled` y pierde `LAST_ORDER`. Cambia por uuid los valores de `ultimo_pedido` en `finish-sign-in.test.ts` y `account-sign-in.test.ts`.
  - Reescribe la prueba «Older order page» de `account-sign-in.test.ts`: se reclaman los pedidos de la cookie y no el de la página.
  - Comprueba: esas dos pruebas con SAP «Order made before creating the account», «Two orders made before creating the account», «Orders made before signing in to an existing account» y «Claim fails».

- [x] 4.4 [shop] Enlace corto en el mensaje y en «Mis pedidos» (D9).
  - Modifica `lib/order-message.ts` (recibe el enlace), `components/PayCta.astro`, `pages/pedido/[id].astro` y `pages/cuenta/pedidos.astro`.
  - Comprueba: `order-message.test.ts` con SK «Message for one pair» y «Two units and no color»; `order-page.test.ts` con SK «Link opened by the team» e «Invitation on the order page»; `account-lists.test.ts` con SAP «Order in the list».

- [x] 4.5 [shop] Ruta que reenvía los avisos (D6).
  - Crea `pages/pedido/[id]/vivo.ts`, `lib/order-live-proxy.ts` y `lib/order-live-proxy.test.ts`, que usa un servidor HTTP real.
  - Comprueba: SK «Notice relayed at once», «Error of the API», «Address of the customer» y «Page closed in the shop», con el corte antes y después de las cabeceras (en los dos, el servidor de prueba ve cerrarse la conexión); las cabeceras de D6; y un flujo que dura más que el plazo de 8 s, con el plazo acortado en la prueba.

- [x] 4.6 [shop] El servidor dice qué es final (D7).
  - Modifica `lib/order-status.ts` (`isFinalOrder(status, deliveryStatus)`; se borra `OPEN_STATUSES`), `components/OrderStatusBlock.astro` (`data-final`) y `pages/pedido/[id].astro`: la modalidad en un bloque `data-live`; `data-live-url` con la dirección de los avisos; el lugar del texto de actualización, vacío, que solo llena el guion; y el enlace «Actualizar estado», que va en el HTML y se ve sin JavaScript.
  - Comprueba: `order-status.test.ts` con los siete estados y los tres pasos; `order-page.test.ts` con SK «Without JavaScript» y «Delivered order».

- [x] 4.7 [shop] El guion de la página: leer (D7).
  - Reescribe la parte de lectura de `scripts/order-live.ts` y su prueba, con reloj falso: cada 10 s, la pestaña, las lecturas que fallan, el 404, el estado final y el texto de actualización. Todavía sin conexión en vivo.
  - Comprueba, en `order-live.test.ts`: SK «Reserving becomes reserved», «Hidden tab», «Back to the tab», «Hold extended by the team», «Late payment revives the order», «Late payment without pairs», «Order erased meanwhile», «Refresh stops on a final state» y «Connection lost and back».

- [x] 4.8 [shop] El guion de la página: la conexión en vivo (D7).
  - Crea `scripts/live-connection.ts` y su prueba, con reloj, azar y `EventSource` falsos: abre, escucha `ready`, `changed` y `ping`, y decide cuándo abrir otra. `order-live.ts` la usa para cambiar el ritmo de lectura.
  - Comprueba, en `live-connection.test.ts`: SK «Live connection unavailable», «Silent connection», «Connection renewed» y «API back after a restart»; que `changed` durante una lectura hace otra al terminar; y que nunca hay dos conexiones a la vez. En `order-live.test.ts`: con la pestaña oculta, con un 404 y en el estado final, la conexión se cierra.

- [x] 4.9 [shop] Consultar y agregar el pedido a la cuenta (D11).
  - Crea `lib/order-account.ts` con su prueba: `orderLinkState` (cualquier falla da `NONE`) y `addOrder` (`'ADDED' | 'NOT_ADDED' | 'SESSION_EXPIRED'`). Modifica `lib/account-api.ts`, `lib/account-notices.ts` (`pedido-no-agregado`) y `test/api-stub.ts` (`GET /customer/orders/:id/account-link`).
  - Comprueba: `order-account.test.ts` con los tres valores, la API caída y los tres resultados de agregar.

- [x] 4.10 [shop] «Agregar a mi cuenta» en la página (D11).
  - Crea `components/OrderAccountBlock.astro`. Modifica `pages/pedido/[id].astro` (consulta después de leer el pedido, `POST` y aviso).
  - Comprueba: `order-page.test.ts` con SK «Order made on another phone», «Order already in my account», «Only opening the link», «Order of another account», «Added by another account meanwhile», «Account service unavailable», «Session expired while adding» y «Older order page».
  - Suma a `/apps/shop/scripts/check-proxy.mjs` el caso SK «Order added from another site»: un `POST` a `/pedido/7K3M9QX2AB` con `Sec-Fetch-Site: cross-site` y la cookie `cuenta` recibe 403 y no llega a la API. `order-page.test.ts` no puede probarlo: su contenedor no revisa el origen.

- [x] 4.11 [shop] Política de privacidad.
  - Modifica `pages/privacidad.astro` y `privacy.test.ts`.
  - Comprueba: SAP «Orders in the browser».

## 5. Tienda: la foto y el color

- [x] 5.1 [shop] Elegir la foto de un color (D12, D14).
  - Crea `lib/color-photo.ts` (`photoForColor` y `colorFirst`) con su prueba, que recorre la misma tabla de D12. Modifica `lib/catalog.ts` (`color` en `Photo`), `components/CartLine.astro`, `lib/card-variants.ts` y `components/ProductCard.astro`. En `test/api-stub.ts`, las fotos de `card` y `detail` llevan `color`.
  - Comprueba: `color-photo.test.ts`; `cart-page.test.ts` con SC «Two colors of the same model»; `card-variants.test.ts` con SCP «Card content», «Sold out sizes and colors», «Same price in every color» y «Photo color costs more».

- [x] 5.2 [shop] La galería sigue al color (D13).
  - Modifica `components/ProductGallery.astro` (`data-color` y color en la posición), `pages/p/[slug].astro` (fotos del color primero), `scripts/gallery.ts` y `scripts/picker.ts` (evento `color-chosen`). Crea `scripts/gallery.test.ts`.
  - Las pruebas de `scripts/` corren sin navegador: `gallery.ts` exporta funciones puras para elegir la foto de un color, armar el texto de la posición y decidir si hay animación.
  - Comprueba: `gallery.test.ts` con SCP «Color without a photo», «Reduced motion» y el texto «Foto 2 de 5, beige»; `product-page.test.ts` con SCP «Color in the URL». «Choose another color» y «Browsing photos keeps the choice» se prueban en 8.3.

- [x] 5.3 [shop] Productos de prueba con fotos por color.
  - Modifica `/apps/shop/e2e/support/catalog.ts`: `createProduct` manda `{ photos: [{ mediaId, color }] }` y falla si la respuesta no es 2xx; hoy no la revisa y las fotos dejarían de guardarse sin aviso. Suma `seedTwoColorProduct()`: un producto con «Negro» y «Beige», con pares, y una foto distinta de cada color.
  - Comprueba: los flujos de navegador que ya existen siguen viendo fotos (8.4) y 8.3 usa el producto nuevo.

## 6. Panel y scripts: color de cada foto

- [x] 6.1 [admin] Lista «Color de la foto» en el editor (D12).
  - Modifica `apps/admin/src/lib/photos.ts` (la lista pasa a `{ mediaId, color }`; errores de `photos.N.color`), `apps/admin/src/components/catalogo/ProductPhotos.tsx` (`SelectField` del kit, no un control nativo) y sus pruebas.
  - Comprueba: `photos.test.ts` y `ProductPhotos.test.tsx` con PP «Set the color from the panel», «Product without colors» y el error de `photos.0.color`, que se muestra como «Foto 1».

- [x] 6.2 [admin] Flujo del editor en un navegador real.
  - Modifica `apps/admin/e2e/fotos-producto.spec.ts`.
  - Comprueba: PP «Set the color from the panel» y «Photo editor on a phone», a 360 px.
  - Depende de: 6.1. Corre en 8.4, con la API del grupo 3.

- [x] 6.3 [scripts] Scripts de carga.
  - Modifica `scripts/lib/seed-photos.mjs` y `scripts/lib/seed-photos.test.mjs` (cuerpo nuevo). Modifica el script privado `.local/catalogo/cargar.mjs`: manda el color de cada foto y compara con la respuesta nueva. Queda fuera de Git.
  - Comprueba: `seed-photos.test.mjs`. El script privado se comprueba en 8.6.

## 7. Producción: el proxy

- [x] 7.1 [infra] Caddy no comprime los avisos (D6).
  - Modifica `deploy/Caddyfile`, en el bloque `(comun)`.
  - Comprueba: 8.5, con avisos reales. La regla exacta ya se probó al escribir D6.

## 8. Prueba única y cierre

- [x] 8.1 [shop] Flujo en un navegador real: el estado.
  - Crea `apps/shop/e2e/live-order-status.spec.ts` y suma `live-order` a `MOBILE` en `apps/shop/playwright.config.ts`. Crea `e2e/support/orders.ts`: pide por la tienda y, con `managerApi()`, confirma el pago, marca «preparado» y «entregado» y cambia la modalidad.
  - Comprueba: SK «From paid to delivered without reloading», «Delivery mode changed by the team», «Back to the tab» y «Focus is kept», a 360 px y sin desborde.
  - Depende de: grupos 1, 2 y 4.

- [x] 8.2 [shop] Flujo en un navegador real: la cuenta.
  - Crea `apps/shop/e2e/live-order-account.spec.ts`.
  - Comprueba: SAP «Two orders made before creating the account» y SK «Order made on another phone», con dos navegadores separados.
  - Depende de: 8.1.

- [x] 8.3 [shop] Flujo en un navegador real: el color.
  - Crea `apps/shop/e2e/live-order-color.spec.ts`, con un producto de dos colores y una foto de cada uno.
  - Comprueba: SCP «Choose another color», «Browsing photos keeps the choice» y «Photo of the filtered color», y SC «Two colors of the same model».
  - Depende de: grupos 3 y 5, y 8.1.

- [x] 8.4 Correr todo una vez.
  - Desde la raíz: `pnpm check:full`. Después, `SITE_URL=https://tienda.example.bo pnpm --dir apps/shop build` y `pnpm --dir apps/shop check:proxy`, que no forman parte de `check:full`. Lo que falle se arregla y se repite solo lo que falló; al final, una corrida completa y un commit.
  - Comprueba: `pnpm check:full` y `check:proxy` terminan con código 0.
  - Depende de: todas las anteriores.

- [x] 8.5 Probar detrás del proxy de producción.
  - Reconstruye el stack local `clic-moda-prod` sin borrar sus datos y sigue un pedido en `https://tienda.localhost` mientras se marca desde el panel.
  - Comprueba, con la hora de cada aviso anotada: PD «Notice through the production proxy», «Quiet connection through the proxy» y «Page closed behind the proxy»; SK «API back after a restart», reiniciando solo el contenedor de la API de ese stack; que los pedidos que ya había tienen código de enlace; y que un pedido sin cuenta ofrece «Agregar a mi cuenta» desde su enlace: el de prueba del dueño, si sigue en la base, o uno nuevo hecho sin sesión.
  - Depende de: 8.4.

- [x] 8.6 Cargar el color de las fotos en el stack local y revisar.
  - Corre `.local/catalogo/cargar.mjs --solo-colores` contra el stack local, primero con `--simular`. Ese modo solo pone el color que falta: la carga completa repondría precios, textos y orden de fotos editados en el panel.
  - Comprueba: las 101 fotos tienen color, una segunda corrida no cambia nada y, en tres modelos con varios colores, la galería, el carrito, el pedido y el panel muestran la foto del color elegido.
  - Depende de: 6.3 y 8.5.

- [x] 8.7 Revisión de pantallas.
  - Corre `ux-check` sobre lo cambiado en la tienda y el panel.
  - Comprueba: informe en `.ux/reports/` sin hallazgos bloqueantes, mayores ni menores.
  - Depende de: 8.6.

## Workflow follow-up

- Archivar este change en el mismo PR que lo construye, sin dejar propuestas abiertas, y marcar la parte 1 en `openspec/ROADMAP.md`.
- Al archivar, ajustar a mano el propósito de `customer-order-history`: dice «el último pedido de su navegador» y ahora son todos.
- Abrir el PR. Lo fusiona el dueño.
- Con el PR fusionado y la demo publicada: comprobar ahí que los avisos llegan sin demora (pasa por Traefik, no por Caddy) y cargar el color de las fotos con `--solo-colores`. La carga pide la contraseña del Gerente de la demo, que tiene el dueño.
