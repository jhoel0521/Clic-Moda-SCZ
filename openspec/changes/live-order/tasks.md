# Tasks

## Cómo se ejecutan

- **Dónde.** Las rutas van desde la raíz del repositorio. D1 a D14 son secciones de `design.md`. Los escenarios se citan por su nombre en inglés y su spec: LU (`live-updates`), LK (`order-link`), WC (`web-checkout`), COH (`customer-order-history`), OD (`order-desk`), SK (`shop-checkout`), SAP (`shop-account-pages`), SC (`shop-cart`), SCP (`shop-catalog-pages`), PP (`product-photos`), PC (`public-catalog`), PD (`production-deployment`).
- **Una sola prueba al final.** Quien hace una tarea escribe el código y sus pruebas, pero no corre pruebas ni hace commits. «Comprueba» dice qué prueba demuestra la tarea; todas se corren juntas en el grupo 7, y ahí se arregla lo que falle y se hace el commit.
- **Las pruebas citan su escenario** en el nombre (`LU Order marked prepared: …`), como las que ya hay.
- **Orden.** API (grupos 1, 2 y 3, en serie), tienda (grupos 4 y 5, en serie) y panel (grupo 6) son tres carriles que no comparten archivos y pueden ir a la vez. La tienda prueba contra `apps/shop/src/test/api-stub.ts`, así que no espera a la API. El grupo 7 va al final.
- **Reglas del lint.** Máximo 25 líneas por función, también en pruebas. `domain` no importa frameworks y `application` solo `@nestjs/common`.
- **Pantallas.** Antes de tocar HTML, CSS o JavaScript de cliente: skill `modern-web-guidance` y `.ux/standard/`. Solo tokens de `.ux/standard/tokens.json`.
- **Si una tarea choca con el código o con `design.md`**, se detiene y se informa. No se decide por cuenta propia.

## 1. API: avisos en vivo

- [ ] 1.1 [shared: domain, application, testing] Puerto de avisos, límites y falso en memoria (D5).
  - Crea en `services/api/src/shared/`: `domain/errors/live.errors.ts`, `application/live/live-changes.port.ts`, `application/live/live-watchers.ts` con su `.spec.ts`, `testing/live-changes.contract.ts`, `testing/in-memory-live-changes.ts` con su `.spec.ts`.
  - Modifica `domain/errors/domain.error.ts` (clase base `UnavailableError`), `infrastructure/http/domain-error.filter.ts` y su prueba: `UnavailableError` responde 503.
  - El contrato recibe `make()` con `{ changes, notify(topic) }` y cubre: avisa al tema y no a otro; varios que miran el mismo tema; dejar de mirar no avisa más y libera el lugar; el 11.º de un tema y el 501.º en total fallan; cerrar llama a `onEnd` una vez.
  - Comprueba: `live-watchers.spec.ts`, `in-memory-live-changes.spec.ts` y `domain-error.filter.spec.ts`.

- [ ] 1.2 [shared: infrastructure] Avisos por PostgreSQL (D3, D4).
  - Crea en `services/api/src/shared/infrastructure/live/`: `pg-live-changes.ts`, `live-notifier.ts` y `live.module.ts` (global). Crea `services/api/test/live/pg-live-changes.e2e-spec.ts`. Modifica `services/api/src/app.module.ts`.
  - `PgLiveChanges` conecta al primer `watch`, reconecta con espera de 1 s a 30 s, avisa a todos al volver y cierra en `beforeApplicationShutdown`. Los plazos se pueden acortar en las pruebas.
  - Comprueba: la e2e corre `liveChangesContract` y suma LU «Source lost and recovered» (corta la conexión con `pg_terminate_backend`), LU «Source unavailable on opening», que una transacción deshecha no avisa y que una API que no mira nada no abre la conexión.

- [ ] 1.3 [shared: infrastructure] Del puerto a un flujo SSE (D2, D5).
  - Crea `services/api/src/shared/infrastructure/live/live-stream.ts` y su `.spec.ts`.
  - Emite `ready` al quedar escuchando, `changed` con cada aviso y `ping` cada 25 s, sin datos. Al cancelar, deja de mirar, también si se cancela antes de terminar de conectar. Un fallo de `watch` sale antes de mandar cabeceras.
  - Comprueba: `live-stream.spec.ts` con reloj falso, incluido LU «Quiet order».

## 2. API: enlace, aviso y cuenta del pedido

- [ ] 2.1 [orders: domain] Código de enlace (D8).
  - Crea en `services/api/src/orders/domain/value-objects/`: `crockford.ts`, `order-link-code.vo.ts` y `order-link-code.vo.spec.ts`. Modifica `cart-code.vo.ts` para usar `crockford.ts` sin cambiar su comportamiento.
  - Modifica `order.entity.ts` (`OrderProps`, `PlaceOrderInput`, lectura `linkCode`), `place-order.use-case.ts` (genera el código), `src/orders/testing/order-builders.ts` y las pruebas que llaman a `Order.place`.
  - Comprueba: `order-link-code.vo.spec.ts` (LK «Two orders in a row», «Lowercase link», «Readable code is not a link»), `order.entity.spec.ts` (LK «Code after paying») y la prueba de `CartCode`, sin cambios.

- [ ] 2.2 [shared: infrastructure] Migración `1795500000001-AddOrderLinkCode`.
  - Crea la migración (no importa código del proyecto) y `services/api/test/orders/link-code-migration.e2e-spec.ts`. Modifica `docs/database.dbml`.
  - Suma `link_code` en los `INSERT INTO orders` que corren con el esquema nuevo: `test/orders/orders-sql.ts`, `test/privacy/retention-sql.ts`, `test/support/harness.e2e-spec.ts` y los de las pruebas de migraciones que siembran después de migrar.
  - Comprueba: la e2e nueva (LK «Orders created before this change», formato, único y vuelta atrás con `undoUntil`) y `test/docs/dbml.e2e-spec.ts`.

- [ ] 2.3 [orders: domain, application, infrastructure] Guardar, leer y mostrar el código.
  - Modifica `orders.repository.port.ts` (`findIdByLinkCode`), `order.rows.ts`, `typeorm-orders.repository.ts`, `in-memory-orders.repository.ts` y `orders-repository.contract.ts`.
  - Modifica `order.dtos.ts`, `public-order.dtos.ts`, `support/public-order.ts`, `account-orders.reader.port.ts`, `sql-account-orders.reader.ts`, su falso y su contrato: `linkCode` en la vista pública y en la lista de la cuenta. `toOrderResponse` (`orders.dto.ts`) lo quita: la respuesta del personal no cambia.
  - Crea `find-public-order-id.use-case.ts` con su `.spec.ts`; `get-public-order.use-case.ts` lo usa para aceptar id o código.
  - Actualiza las listas de claves permitidas de `public-order.spec.ts`, `account-orders.use-cases.spec.ts` y `test/orders/public-orders-api.e2e-spec.ts`.
  - Comprueba: esas pruebas y los dos contratos; WC «Link code in the public view», «Follow by link code» y «Staff order by link code»; LK «Same order repeated».

- [ ] 2.4 [orders: infrastructure] Avisar al guardar (D3).
  - Crea `services/api/src/orders/infrastructure/persistence/visible-state.ts` (estado, paso de entrega y modalidad) con su `.spec.ts`. Modifica `typeorm-orders.repository.ts`: `modify` compara antes y después y llama a `LiveNotifier` en la misma transacción.
  - Crea `services/api/test/orders/order-live-notices.e2e-spec.ts`.
  - Comprueba: la e2e con LU «Order marked prepared», «Change that was not saved», «Reconciliation without changes» y «Change of another order», más dos cambios a la vez sobre el mismo pedido: llegan los dos avisos y el pedido queda bien.

- [ ] 2.5 [orders: infrastructure] Ruta `GET /public/orders/:id/live`.
  - Modifica `public-orders.controller.ts` (`@Public`, `PublicOrderReadThrottlerGuard`, `@Sse`) y `orders.module.ts`. Crea `services/api/test/orders/public-orders-live-api.e2e-spec.ts`, que abre conexiones reales con la API escuchando en un puerto libre.
  - Comprueba: LU «Watch by link code», «Order that cannot be watched», «Content of the notice», «Change right after opening», «Too many pages of one order», «Page closed» y «Close with open pages»; y que la apertura 121 desde una IP en un minuto recibe 429. `test/accounts/route-separation.e2e-spec.ts` sigue pasando con la ruta nueva.

- [ ] 2.6 [orders: domain, application, infrastructure] Saber si el pedido se puede agregar (D11).
  - Modifica `order-account-links.port.ts` (`linkStateOf`), `sql-order-account-links.ts`, `fake-order-account-links.ts` y `order-account-links.contract.ts`. Crea `get-order-account-link.use-case.ts` con su `.spec.ts`. Modifica `customer-orders.controller.ts`, `account-order.dtos.ts` y `orders.module.ts`.
  - Comprueba: el contrato contra el falso y Postgres, y los cuatro escenarios de COH «The account knows whether an order can be added» en `test/orders/customer-orders.e2e-spec.ts`.

- [ ] 2.7 [docs] Documentar el patrón de avisos.
  - Suma a `services/api/ARCHITECTURE.md` una sección «Patrón: avisos en vivo»: cuándo usarlo, el tema, por qué el aviso no lleva datos, los límites y cómo lo usará el chat. Actualiza ahí la sección de pedidos con el código de enlace.
  - Comprueba: cada archivo y clase que nombra existe (`rg`).

## 3. API: color de la foto

- [ ] 3.1 [catalog: domain] [shared: infrastructure] Color en la foto y su migración (D12).
  - Crea `1795500000002-AddPhotoColor` y `services/api/test/catalog/photo-color-migration.e2e-spec.ts`. Modifica `docs/database.dbml`, `product-photos.vo.ts` y `product.entity.ts` (`setPhotos` revisa el color; `changeVariant` arrastra las fotos), con sus pruebas, y `catalog.errors.ts` si hace falta.
  - Comprueba: la e2e de la migración, PP «Photos saved before this change» y, en las pruebas del dominio, PP «Color of another product» y «Last variant renamed».

- [ ] 3.2 [catalog: application, infrastructure] Guardar y leer el color.
  - Modifica `product.dtos.ts`, `set-product-photos.use-case.ts`, `get-product.use-case.ts`, `product.dto.ts` (`photosSchema`), `products.controller.ts`, `product-photo.orm-entity.ts`, `catalog.mapper.ts`, `in-memory-products.repository.ts` y `products-repository.contract.ts`.
  - El error de color sale en `photos.<posición>.color`; el de imagen sigue en `photos.<posición>`.
  - Comprueba: `product-photos.use-cases.spec.ts`, el contrato y `test/catalog/product-photos.e2e-spec.ts` con PP «Photos with colors» y «Color of another product».

- [ ] 3.3 [catalog: domain, application, infrastructure] Color en el catálogo público.
  - Modifica `public-catalog.reader.port.ts` (`photoIds` pasa a `photos` con color), `sql-public-catalog.reader.ts`, `in-memory-public-catalog.reader.ts`, `to-public.ts`, `public-catalog.dtos.ts` y `list-public-catalog.use-case.ts` (elige la foto por la familia pedida).
  - Comprueba: `public-catalog.use-cases.spec.ts` y `test/catalog/public-catalog.e2e-spec.ts` con los tres escenarios de PC.

- [ ] 3.4 [orders: infrastructure, testing] La foto del color pedido en cada línea.
  - Modifica `sql-line-descriptions.ts`, `line-descriptions.contract.ts` (`PhotoSpec` suma `color`), `fake-line-descriptions.ts` y `test/orders/orders-sql.ts` (`insertPhoto`).
  - Comprueba: el contrato contra el falso y Postgres con OD «First photo was deleted», «Photo of the ordered color» y «Color without its own photo»; WC «Line photo» en `public-orders-api.e2e-spec.ts`.

## 4. Tienda: el pedido

- [ ] 4.1 [shop] Recordar todos los pedidos del navegador (D10).
  - Crea `apps/shop/src/lib/recent-orders.ts` y su prueba. Modifica `checkout-post.ts` (suma el pedido y redirige con `linkCode`), `finish-sign-in.ts` (reclama todos a la vez), `pages/carrito.astro` (usa el más nuevo) y `lib/orders.ts` (`linkCode` en `PublicOrder`).
  - Sin `linkCode` en la respuesta, la tienda usa el id.
  - Comprueba: `recent-orders.test.ts`, `checkout.test.ts` con SK «Reserved order», «Second order from the same browser», «Browser with the old cookie» y «More than 20 orders»; `finish-sign-in.test.ts` y `account-sign-in.test.ts` con SAP «Two orders made before creating the account» y «Claim fails»; `cart-page.test.ts`.

- [ ] 4.2 [shop] Enlace corto en el mensaje y en «Mis pedidos» (D9).
  - Modifica `lib/order-message.ts` (recibe el enlace), `components/PayCta.astro`, `pages/pedido/[id].astro` y `pages/cuenta/pedidos.astro`, con sus pruebas.
  - Comprueba: `order-message.test.ts` con SK «Message for one pair» y «Two units and no color»; `order-page.test.ts`; `account-lists.test.ts` con SAP «Order in the list».

- [ ] 4.3 [shop] Ruta que reenvía los avisos (D6).
  - Crea `apps/shop/src/pages/pedido/[id]/vivo.ts`, `lib/order-live-proxy.ts` y `lib/order-live-proxy.test.ts`, con un servidor HTTP real de prueba.
  - Comprueba: la prueba cubre las cabeceras, la IP de la clienta, los códigos 404, 429 y 503 sin cuerpo, la API caída (503), que cada aviso sale en cuanto llega y que cancelar la respuesta cierra la conexión con la API.

- [ ] 4.4 [shop] La página se actualiza hasta el final (D7).
  - Reescribe `scripts/order-live.ts` y su prueba. Modifica `lib/order-status.ts` (`isFinalOrder`; se borra `OPEN_STATUSES`), `OrderStatusBlock.astro` (`data-final`), `pages/pedido/[id].astro` (modalidad en un bloque `data-live`; texto de actualización; «Actualizar estado» solo sin JavaScript o sin conexión).
  - Comprueba: `order-live.test.ts` con reloj y conexión falsos, un caso por fila de la tabla de D7, y SK «Refresh stops on a final state», «Live connection unavailable», «Back to the tab», «Focus is kept» y «Connection lost and back»; `order-page.test.ts` con SK «Without JavaScript» y «Delivered order»; `order-status.test.ts`.

- [ ] 4.5 [shop] «Agregar a mi cuenta» (D11).
  - Crea `components/OrderAccountBlock.astro` y `lib/order-account.ts` con su prueba. Modifica `lib/account-api.ts` (consulta nueva), `lib/account-notices.ts` (dos avisos), `test/api-stub.ts` y `pages/pedido/[id].astro` (consulta en paralelo y `POST`).
  - Comprueba: `order-page.test.ts` con los cinco escenarios de SK «An order without an account is added from its page», que con `MINE` sale «Este pedido está en tu cuenta», y que un `POST` desde otro sitio recibe 403; `account-invite.test.ts` con SK «Older order page».

- [ ] 4.6 [shop] Política de privacidad.
  - Modifica `pages/privacidad.astro` y `privacy.test.ts`.
  - Comprueba: `privacy.test.ts` con SAP «Orders in the browser».

## 5. Tienda: la foto y el color

- [ ] 5.1 [shop] Elegir la foto de un color (D12).
  - Crea `apps/shop/src/lib/color-photo.ts` y su prueba: foto de un color y orden de la galería. Modifica `lib/catalog.ts` (`color` en `Photo`), `components/CartLine.astro`, `lib/card-variants.ts` (desempate por el color de la foto, D14) y `components/ProductCard.astro`.
  - Comprueba: `color-photo.test.ts`, `cart-page.test.ts` con SC «Two colors of the same model», `card-variants.test.ts` con SCP «Same price in every color» y un caso donde el color de la foto cuesta más: se abre el más barato.

- [ ] 5.2 [shop] La galería sigue al color (D13).
  - Modifica `components/ProductGallery.astro` (`data-color`, color en la posición), `pages/p/[slug].astro` (fotos del color primero), `scripts/gallery.ts` y `scripts/picker.ts` (evento `color-chosen`), y crea `scripts/gallery.test.ts`.
  - Comprueba: `gallery.test.ts` con SCP «Choose another color», «Color without a photo», «Browsing photos keeps the choice» y «Reduced motion»; `product-page.test.ts` con SCP «Color in the URL».

## 6. Panel: color de cada foto

- [ ] 6.1 [admin] Lista «Color de la foto» en el editor.
  - Modifica `apps/admin/src/lib/photos.ts` (la lista pasa a `{ mediaId, color }`; errores de `photos.N.color`), `components/catalogo/ProductPhotos.tsx` (`SelectField` del kit, no un control nativo) y sus pruebas.
  - Comprueba: `photos.test.ts` y `ProductPhotos.test.tsx` con PP «Set the color from the panel», «Product without colors» y el error de color con el número de la foto.

- [ ] 6.2 [admin] [scripts] Flujo en el navegador y scripts de carga.
  - Modifica `apps/admin/e2e/fotos-producto.spec.ts`, `scripts/lib/seed-photos.mjs` y `scripts/lib/seed-photos.test.mjs` (cuerpo nuevo).
  - Modifica el script privado `.local/catalogo/cargar.mjs`: manda el color de cada foto y compara con la respuesta nueva. Queda fuera de Git.
  - Comprueba: el flujo con PP «Set the color from the panel» y «Photo editor on a phone» a 360 px; `seed-photos.test.mjs`; `node .local/catalogo/cargar.mjs --simular` contra el stack local.

## 7. Prueba única y cierre

- [ ] 7.1 [shop] Flujos del pedido en un navegador real.
  - Crea `apps/shop/e2e/live-order.spec.ts` con la API real y la suma a `MOBILE` en `apps/shop/playwright.config.ts`: pedido nuevo, pago, «preparado» y «entregado» sin recargar; pestaña oculta y de vuelta; dos pedidos y cuenta nueva; «Agregar a mi cuenta» desde otro navegador; pago tardío de un pedido vencido; cambio de color en un producto. A 360 px y con la página sin desborde.
  - Comprueba: el archivo cubre SK «From paid to delivered without reloading», «Delivery mode changed by the team», «Back to the tab», «Late payment revives the order», «Link opened by the team» y «Order made on another phone», SAP «Two orders made before creating the account» y SCP «Choose another color».

- [ ] 7.2 Correr todo una vez.
  - Desde la raíz: `pnpm check:full`. Lo que falle se arregla y se repite solo lo que falló; al final, una corrida completa.
  - Comprueba: `pnpm check:full` termina con código 0.

- [ ] 7.3 Probar detrás del proxy de producción.
  - Reconstruye el stack local `clic-moda-prod` sin borrar sus datos y sigue un pedido en `https://tienda.localhost` mientras se marca desde el panel.
  - Comprueba: PD «Notice through the production proxy» y «Quiet connection through the proxy», con la hora de cada aviso anotada; LU «API back after a restart», reiniciando solo el contenedor de la API de ese stack con la página abierta; la migración dio código a los pedidos que ya había; el pedido de prueba del dueño que quedó sin cuenta se agrega desde su enlace. Si el proxy demora los avisos, se corrige antes de seguir.

- [ ] 7.4 Cargar el color de las fotos en el stack local y revisar.
  - Corre `.local/catalogo/cargar.mjs` contra el stack local.
  - Comprueba: las 102 fotos tienen color, una segunda corrida no cambia nada y, en tres modelos con varios colores, la galería, el carrito, el pedido y el panel muestran la foto del color elegido.

- [ ] 7.5 Revisión de pantallas.
  - Corre `ux-check` sobre lo cambiado en la tienda y el panel.
  - Comprueba: informe en `.ux/reports/` sin hallazgos bloqueantes, mayores ni menores.

## Workflow follow-up

- Archivar este change en el mismo PR que lo construye, sin dejar propuestas abiertas, y marcar la parte 1 en `openspec/ROADMAP.md`.
- Al archivar, ajustar a mano el propósito de `customer-order-history`: dice «el último pedido de su navegador» y ahora son todos.
- Abrir el PR. Lo fusiona el dueño.
- Con el PR fusionado y la demo publicada, cargar ahí el color de las fotos. Pide la contraseña del Gerente de la demo, que tiene el dueño.
