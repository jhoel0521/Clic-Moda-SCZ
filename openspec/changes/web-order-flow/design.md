# Design

## Resumen

- La clienta arma un carrito en la tienda, lo confirma con su nombre y su WhatsApp, y sus pares quedan apartados un tiempo (30 minutos por defecto).
- La tienda le muestra el código de su pedido (`A-0012`) y un botón que abre WhatsApp con un mensaje listo para pagar.
- En el panel, Atención ve los pedidos que esperan pago, los busca por código, teléfono, nombre o producto, y confirma el pago o cancela.
- Despacho ve solo los pedidos pagados, con el nombre y el teléfono de la clienta para coordinar la entrega.
- Para que nadie aparte todo el stock sin pagar, hay un tope global de pares apartados desde la web (200 por defecto) y un límite de pedidos por IP. El panel muestra cuántos pares están apartados sin pago.
- Un pedido con el pago anotado todavía puede vencer. Es una excepción temporal a la regla del dueño: la cierra el plan `paid-order-hold`, y la tienda no se abre al público hasta aplicarlo.
- No hay pasarela de pago ni canal de WhatsApp conectado: el pago se hace por el chat, como hoy.

## Context

Hoy la API sabe apartar pares y confirmar un pago, pero la clienta no tiene cómo crear un pedido desde la tienda, el pedido no tiene un código que se pueda dictar y el panel no tiene dónde verlo ni buscarlo. Este plan arma el recorrido de venta completo sobre el camino de `POST /orders` que ya existe, sin una segunda forma de crear ni de apartar.

Los encabezados `## Context`, `## Goals / Non-Goals`, `## Decisions`, `## Risks / Trade-offs`, `## Migration Plan` y `## Open Questions` son los del formato de OpenSpec y quedan en inglés; el resto del documento está en español.

### Términos

- **Recorrido de venta:** los pasos 1 a 6 de la línea de venta del dueño. La clienta arma y confirma el pedido en la tienda, paga por WhatsApp y una persona confirma el pago en el panel.
- **Línea del pedido:** cada producto del pedido, con su variante y sus pares.
- **Pares:** lo que la clienta aparta. En la API el campo se llama `units`; en el texto se dice «pares».
- **Pedido web:** el que crea la tienda, con origen `WEB`. **Pedido del personal:** el que crea una persona por `POST /orders`, con origen `STAFF`.
- **Código:** el texto `A-0012` que sale del número del pedido (D1).
- **Vista pública:** lo que responden `POST /public/orders` y `GET /public/orders/:id` (D5). Se arma por **lista blanca**: se copia campo por campo solo lo permitido.
- **Enlace secreto:** la URL `/pedido/<id>` de la tienda, donde `<id>` es el uuid del pedido.
- **Reglas de compra:** lo que responde `GET /public/checkout-rules` (D6).
- **Línea descrita:** una línea del pedido con el nombre del producto, su `slug`, la talla, el color y la foto principal (D9).
- **Tope de pares por teléfono:** como máximo 2 pares apartados a la vez por clienta (valor por defecto de `ORDER_MAX_PAIRS_PER_CUSTOMER`).
- **Tope global de la web:** como máximo 200 pares apartados sin pago por pedidos web a la vez (valor por defecto de `WEB_HOLD_PAIRS_LIMIT`, D4).
- **Proxy:** el Traefik de Coolify que recibe las peticiones de internet y las pasa a la tienda.
- **Live:** una transmisión en vivo de venta, donde muchas clientas piden a la vez.

### Estado verificado del código

Comprobado el 2026-12-08. Las rutas van desde la raíz del repositorio.

- **Crear un pedido.** `services/api/src/orders/application/use-cases/place-order.use-case.ts` valida (`validatePlaceOrder`, en `services/api/src/orders/application/support/order-request.ts`), repite por clave antes de leer precios, registra a la clienta (`CustomerDirectoryPort.register`), lee precios con `CatalogPricingPort.price` y crea con `OrdersRepository.create`. El tope se pasa como `pairLimit: command.source === 'AGENT' ? this.settings.maxPairsPerCustomer : null`. Una variante ausente o no publicada da 422 en `lines[i].variantId` con «La variante no existe o no está disponible»; una repetida da 422 en el mismo campo con «La variante está repetida».
- **Guardar un pedido.** `TypeOrmOrdersRepository.create` (`services/api/src/orders/infrastructure/persistence/typeorm-orders.repository.ts`) hace todo en una transacción: busca la clave, revisa `guard.pairLimit`, consume el código de carrito e inserta. `CreateGuard` está en `services/api/src/orders/domain/orders.repository.port.ts`.
- **Valores y base.** `ORDER_SOURCES = ['AGENT', 'STAFF'] as const` en `services/api/src/orders/domain/value-objects/order-values.ts`, que también tiene `ATTENTION_REASONS` (nueve motivos). `CK_orders_source` repite la lista en `services/api/src/shared/infrastructure/database/migrations/1794900000003-CreateOrders.ts`; `orders.source` es `varchar(5)`. `orders.number` es `bigint GENERATED ALWAYS AS IDENTITY` y puede tener huecos.
- **Resultados.** `OrderResult` y `toOrderResult` (`services/api/src/orders/application/dtos/order.dtos.ts`) no llevan nombres ni teléfono; cada línea lleva `lineNo`, `variantId`, `sku`, `units`, `priceCents`, `status`, `reservationStatus`, `expiresAt` y `frozenUntil`. El controlador suma el contacto y arma `OrderResponseDto` en `services/api/src/orders/infrastructure/http/orders.dto.ts`, donde viven `createStatusCode(result: PlaceOrderResult)` (201 nuevo, 200 repetido, 202 en tránsito) y `confirmStatusCode`. `services/api/src/orders/application/use-cases/order-results-whitelist.spec.ts` busca en los resultados las claves `phone`, `name`, `customerName`, `customerPhone` y `recipientName`.
- **Rutas.** `POST /orders`, `GET /orders/:id`, `POST /orders/:id/confirm-payment` y `POST /orders/:id/cancel` en `services/api/src/orders/infrastructure/http/orders.controller.ts`; ahí está `seesAllOrders(user)`, que pasa `onlyPaid` para Despacho. No hay lista. `POST /public/carts` es la única ruta pública del contexto. `isOrderId` está en `services/api/src/orders/application/use-cases/reconcile-order.use-case.ts` y `OrderReservationsPort.listByHolder` en `services/api/src/orders/application/ports/order-reservations.port.ts`.
- **Límites por IP.** `services/api/src/shared/infrastructure/http/throttling.module.ts` registra `login` y `cart-issue` en una fábrica anónima dentro de `forRootAsync`. `CartIssueThrottlerGuard` sobrescribe `getTracker` y `handleRequest` para contar solo el suyo. `TRUST_PROXY` (por defecto `loopback`) fija `trust proxy` de Express.
- **Configuración del pedido.** `OrderSettings` (`services/api/src/orders/application/ports/order-settings.ts`) no trae `RESERVATION_TTL_SECONDS`. Once pruebas unitarias y `services/api/test/orders/orders-wiring.e2e-spec.ts` arman un `OrderSettings` literal.
- **Catálogo público.** No expone ids de variante; por variante da `size`, `color`, `sku`, `price` y `availability`. `product_variants.sku` es `citext` y único. Las variantes no se borran: se desactivan. La foto principal es la primera de `product_photos` cuya imagen existe y está publicada. La tienda ya sirve las fotos en `/m/<id>/<formato>-<rev>.<ext>` (`apps/shop/src/pages/m/` y `apps/shop/src/lib/media-proxy.ts`).
- **Tienda.** `apps/shop` llama a la API solo desde su servidor, con caché de 15 s para el catálogo y los ajustes. Ya existen `whatsappLink` (`apps/shop/src/lib/whatsapp.ts`) y `formatBs` (`apps/shop/src/lib/format.ts`, recibe un decimal como `"280.00"` y da «Bs 280,00»). `apps/shop/src/middleware.ts` guarda el `ref` de la visita. El pie dice «No guardamos datos personales.». `robots.txt` sale de `buildRobots` (`apps/shop/src/lib/sitemap.ts`) y lo prueba `apps/shop/src/pages/discovery.test.ts`. Las pruebas son de vitest; la tienda no tiene Playwright. `apps/shop/eslint.config.mjs` declara `process` solo para `*.config.{js,mjs,ts}` y activa `no-undef` en los `.mjs`.
- **Astro 7.4.8.** Sin bloque `security`, `allowedDomains` es `[]`. La protección de origen deja pasar un formulario con `Sec-Fetch-Site: same-origin`; sin esa cabecera, rechaza con 403 solo si llega un `Origin` distinto del de la URL. Con `allowedDomains` vacío, la URL se arma con `localhost` y detrás del proxy el `Origin` del sitio no coincide. Cuando el `Host` coincide con `allowedDomains`, `clientAddress` toma el valor de la **izquierda** de `X-Forwarded-For` (`apps/shop/node_modules/astro/dist/core/app/node.js`, líneas 61 y 107), que lo escribe la clienta.
- **Panel.** El navegador habla solo con el panel por el proxy `apps/admin/src/pages/api/[...path].ts`, cuya regla `allowed` usa `ALLOWED`, `isSettings` e `isMedia`. Los permisos están en `apps/admin/src/lib/session.ts`. `apps/admin/src/layouts/AdminLayout.astro` arma el menú y la variable `readOnly`. No existen todavía el icono `receipt` (`apps/admin/src/lib/icons.ts`) ni un componente de diálogo de confirmación; `apps/admin/src/components/MovementSheet.tsx` usa `<dialog>`. Ningún archivo del panel sondea una lista con `visibilitychange`.
- **Pruebas de la API.** `useTestDatabase` deja `ORDER_SETTLE_WAIT_MS=0` y apaga la cola de stock y el despachador de eventos, así que crear responde 202 y la prueba avanza con `drainAll`. Todas las peticiones de supertest salen de la misma IP.

## Goals / Non-Goals

**Goals:**
- Las rutas de crear, leer, buscar, confirmar el pago y cancelar quedan disponibles para que un bot las use después.
- El pedido web reutiliza entero el camino de `POST /orders`: no hay una segunda forma de crear, apartar ni esperar.
- Ningún dato personal sale por una ruta pública.
- Nadie puede apartar sin pagar más pares de los que fija el tope global de la web.
- La tienda y el panel funcionan en el teléfono; la tienda, también sin JavaScript.
- La lista, la búsqueda y las descripciones hacen un número fijo de consultas por petición.

**Non-Goals:**
- Búsqueda sin acentos o por similitud; índices de texto.
- Más de una instancia de la API (los límites por IP viven en memoria, como `login` y `cart-issue`).
- Avisar al panel en vivo: la lista se vuelve a pedir cada 15 s.
- Cambiar `cart-codes` o el flujo del agente.
- Retener los pares de un pedido con el pago anotado (`paid-order-hold`).

**Diferencias con la hoja de ruta anterior.** La hoja de ruta del 2026-12-08 ya describe este recorrido: este plan es el primero de su Etapa 1. Respecto de la versión del 2026-12-01:
- el pedido nace en la tienda cuando la clienta confirma, no cuando el agente lee un código de carrito; el chat sirve para pagar y `cart-codes` queda para el agente;
- el carrito y el botón eran de `shop-storefront-v2` (bloque 3 de esa versión) y la lista de pedidos de `admin-orders-crm` (bloque 4 de esa versión); este plan los adelanta y el resto de esos planes sigue con su dueño;
- `GET /public/checkout-rules` lleva también `maxLines` (D6).

## Arquitectura propuesta

Recorrido de un pedido web:

1. La clienta elige talla y toca «Agregar al carrito». La tienda guarda la línea en su cookie `carrito` y la lleva a `/carrito`.
2. Escribe su nombre y su WhatsApp, elige recojo y toca «Confirmar pedido». La tienda llama a `POST /public/orders` con una clave de idempotencia y la IP de la clienta. La API resuelve los SKU, revisa los topes, aparta los pares y responde con el pedido y su código. La tienda la lleva a `/pedido/<id>`.
3. La clienta toca «Pagar por WhatsApp» y se abre el chat con `Pedido A-0012…`.
4. Atención abre «Pedidos» en el panel y ve el pedido en la pestaña «Esperando pago», o lo busca por `a12`, por el teléfono o por «sandalia». Revisa el total y le pasa los datos para pagar por el chat.
5. La clienta paga fuera del sistema.
6. Atención toca «Confirmar pago». El pedido pasa a `PAID` y la página de la clienta dice «Pagado».

Piezas nuevas, por proyecto:

- **API:** el código del pedido (D1), el origen `WEB` (D2), el caso de uso del pedido web (D3), el tope global (D4), la vista pública (D5), las reglas de compra (D6), tres límites por IP (D7), las líneas descritas (D9), la lista del personal (D10) y las respuestas del personal con código y líneas (D11).
- **Tienda:** la IP de la clienta (D8), el carrito, `/carrito`, `/pedido/<id>` y la comprobación detrás del proxy (D12).
- **Panel:** la pantalla «Pedidos» con su detalle (D13).

## Decisions

### D1. El código sale del número

`OrderCode` es un objeto de valor del dominio, sin dependencias. La serie avanza como las columnas de una hoja de cálculo: `A` a `Z` sin `I` ni `O` (24 letras), después `AA`, `AB`… hasta `ZZ`, y después tres letras. Cada serie tiene las posiciones `0001` a `9999`. Al leer se aceptan solo 1 o 2 letras y de 1 a 4 dígitos, sin importar mayúsculas, espacios, guion ni ceros a la izquierda: `a12` es `A-0012`. Toda respuesta de pedido lleva `code`.

Por qué: `number` ya es único, creciente y legible; el código es una función de él, sin migración, sin secuencia por letra y sin carreras.

Por qué solo 1 o 2 letras al leer: los SKU empiezan con 3 letras (`BOT-38`) y se leerían como un código. Dos letras cubren casi 6 millones de pedidos. Después de `ZZ-9999` el código sigue con tres letras y se busca como texto (lo dice el spec `order-codes`).

Alternativa descartada: una columna `code` con su propia secuencia, que obliga a migrar, a rellenar y a mantener dos identificadores. Alternativa descartada: lanzar un error después de `ZZ-9999`, que impediría crear y leer pedidos; tres letras siguen funcionando.

### D2. Origen `WEB` y tope de pares por teléfono

- `ORDER_SOURCES` pasa a `['AGENT', 'STAFF', 'WEB']`. Una migración amplía `CK_orders_source`; su vuelta atrás se niega a correr si hay pedidos `WEB`.
- El tope de pares por teléfono vale para todo origen salvo `STAFF`: `pairLimit: command.source === 'STAFF' ? null : this.settings.maxPairsPerCustomer`.
- `createdBy` de un pedido web es nulo, como el del agente.

Por qué un origen nuevo: la vista pública solo muestra pedidos `WEB`, y el tope global (D4) cuenta solo esos.

Alternativa descartada: reutilizar `AGENT` para la tienda; mezclaría los pedidos del bot con los de la tienda en la vista pública y en el tope global. Alternativa descartada: una constante `PAIR_CAPPED_SOURCES` con su función `isPairCapped`; para una sola condición basta comparar con `STAFF`.

### D3. El pedido web delega en el pedido del personal

`PlaceWebOrderUseCase` recibe `PlaceWebOrderCommand` (`customer { phone, name }`, `lines [{ sku, units }]`, `deliveryMode`, `ref`, `idempotencyKey`) y sigue cinco pasos, cada uno en una función privada:

1. **Nombre.** Limpia el nombre: quita los caracteres de control y los de dirección del texto (los que invierten la escritura), junta los saltos de línea y los espacios seguidos en un espacio, y recorta. Vacío o de más de 80 caracteres da 422 en `customer.name` («Escribe tu nombre (hasta 80 caracteres)»). Va primero para que un pedido sin nombre no registre a nadie.
2. **SKU.** Un SKU repetido, sin importar mayúsculas, da 422 en la segunda línea (`lines[i].sku`, «Ese producto está repetido»). Después resuelve los SKU con `CatalogPricingPort.variantIdsBySku`, que devuelve el id de **toda variante que exista**, activa o no, publicada o no. Un SKU que no existe da 422 en `lines[i].sku` («Ese producto ya no existe»).
3. **Delegar.** Llama a `PlaceOrderUseCase.execute` con origen `WEB`, las líneas con su `variantId`, el nombre limpio como nombre de la clienta y como nombre de quien recibe, el `ref`, la clave y `createdBy` nulo.
4. **Renombrar el campo.** Si el delegado lanza `FieldValidationError`, cada campo `lines[i].variantId` pasa a `lines[i].sku` con «Ese producto no está disponible». Como el paso 2 ya rechazó los repetidos, ese campo solo puede venir de una variante inactiva o no publicada. Los demás campos y los demás errores salen tal cual.
5. **Vista pública.** Arma la vista del pedido (D5) y devuelve `{ order, replayed }`.

Por qué se resuelve la existencia y no la publicación: `PlaceOrderUseCase` repite por clave antes de leer precios. Si el paso 2 rechazara un SKU no publicado, el reintento de un pedido ya creado cuyo producto se despublicó daría 422 en lugar del pedido original. Un SKU que existe siempre da la misma variante, así que la huella de la clave es la misma con cualquier mayúscula.

Por qué ampliar `CatalogPricingPort`: la lectura es de las mismas tablas y con el mismo adaptador (`SqlCatalogPricing`); un puerto aparte duplicaría fake, contrato y cableado.

Alternativa descartada: que `PlaceOrderCommand` acepte SKU; mezcla dos formas de nombrar la variante en el comando común y cambia la huella de los pedidos existentes. Alternativa descartada: distinguir «repetido» de «no disponible» por el texto del mensaje del delegado; se rompe si alguien cambia ese texto. Alternativa descartada: que el catálogo público exponga el id de cada variante para no resolver por SKU; el catálogo público no expone ids internos y cambiarlo abre sus specs.

### D4. Tope global de pares apartados desde la web

Regla nueva, propuesta tras la revisión y aceptada por el dueño el 2026-12-08. El valor de 200 es inicial: se ajusta con el volumen que muestre el panel. Como máximo `WEB_HOLD_PAIRS_LIMIT` pares (200 por defecto, entero de 1 a 10000) apartados sin pago por pedidos web a la vez. Cuentan los pares de los pedidos `WEB` en `RESERVING` y `RESERVED`.

- `CreateGuard` suma `webHoldLimit: number | null`. `PlaceOrderUseCase` lo llena solo para el origen `WEB`.
- `OrdersRepository.create` lo revisa dentro de su transacción, **después** de buscar la clave y antes de insertar: si los pares contados más los del pedido nuevo superan el tope, lanza `WebHoldLimitReachedError` (409 `WEB_HOLD_LIMIT_REACHED`) y no crea nada. Así un reintento con la misma clave devuelve su pedido aunque el tope esté lleno.
- La tienda responde a ese 409 con «Hay muchos pedidos en este momento. Intenta en unos minutos o escríbenos por WhatsApp» y el enlace al chat de la tienda.
- `OrderDeskReader.webHold()` cuenta los mismos pares y pedidos. `GET /orders` los entrega a Atención y Gerente, y el panel muestra «Apartados sin pago desde la web: X de N pares, en Y pedidos».

Es un tope blando: la cuenta no bloquea a los demás pedidos, así que dos pedidos simultáneos pueden pasarlo por pocos pares (Risks).

Por qué: el tope por teléfono no frena a quien inventa teléfonos, y el límite por IP no frena a quien cambia de IP. El tope global protege el stock sin depender de ninguno de los dos.

Alternativa descartada: revisar el tope en `PlaceWebOrderUseCase` antes de delegar; rechazaría el reintento de un pedido ya creado. Alternativa descartada: un candado que serialice todos los pedidos web para que el tope sea exacto; frena las ventas de un Live por unos pocos pares. Alternativa descartada: un tope por SKU; obliga a una regla por producto que el dueño no pidió.

### D5. Vista pública del pedido

La vista pública lleva solo estas claves, copiadas una por una:

```json
{
  "id": "3f6c…",
  "code": "A-0012",
  "status": "RESERVED",
  "deliveryMode": "PICKUP",
  "totalCents": 28000,
  "expiresAt": "2026-12-08T19:40:00.000Z",
  "createdAt": "2026-12-08T19:10:00.000Z",
  "lines": [
    {
      "lineNo": 1, "productName": "Sandalia Mia", "slug": "sandalia-mia", "size": "37",
      "color": "Beige", "sku": "SAN-37-BEI", "units": 1, "priceCents": 28000, "status": "ACTIVE",
      "photo": { "alt": "Sandalia Mia beige", "thumb": "/m/<id>/thumb-3.webp", "card": "/m/<id>/card-3.webp" }
    }
  ]
}
```

- `expiresAt` es el menor vencimiento de las reservas `ACTIVE` del pedido, o null.
- `GetPublicOrderUseCase` lee el pedido; si el id no es uuid, no existe o no es `WEB`, responde 404 `ORDER_NOT_FOUND` **sin leer reservas ni descripciones**. Solo para un pedido web lee sus reservas y sus descripciones.
- `GET /public/orders/:id` responde con `Cache-Control: no-store` y tiene su propio límite por IP (D7).
- El controlador devuelve la vista tal cual; no hay una función aparte para la respuesta HTTP.

Por qué el id es el enlace secreto: es un uuid v4 (122 bits al azar, imposible de adivinar) que ya existe y no se muestra en ningún otro lugar público. El código no sirve de enlace: es correlativo. Solo los pedidos web son públicos porque los demás nunca se entregaron a la clienta por un enlace. El enlace no se puede revocar (Risks).

Por qué la foto tiene otra forma que en el panel: la tienda sirve las fotos en `/m/…` y el panel en `/api/public/media/…`. La vista pública ya trae la URL de la tienda; el panel recibe el id y la revisión y arma la suya con `variantUrl`.

Alternativa descartada: un token aparte guardado en el pedido; obliga a una columna, a su índice y a guardarlo en la tienda igual que el id. Alternativa descartada: una sola forma de foto (`{ id, revision, alt }`) para los dos; la tienda tendría que conocer el formato de sus URL en dos lugares.

### D6. Reglas de compra

`GetCheckoutRulesUseCase` devuelve `{ maxPairs, maxLines, holdSeconds }` desde `OrderSettings`, que suma `holdSeconds` (de `RESERVATION_TTL_SECONDS`). `GET /public/checkout-rules` lo responde con la misma caché pública de 15 s que el catálogo.

`maxLines` va porque la tienda necesita `CART_MAX_LINES` para limitar el carrito y solo la API lo conoce. Los pares se limitan con `maxPairs`, el tope por teléfono, que en la web siempre manda porque además cuenta los pares que la clienta ya tiene apartados.

Por qué una ruta y no copiar los valores en la tienda: si el dueño cambia el tope o la duración, la tienda lo dice sin desplegarse otra vez.

Alternativa descartada: un controlador que lea `OrderSettings` sin caso de uso; la API pasa siempre por un caso de uso (`services/api/ARCHITECTURE.md` §11). Alternativa descartada: sumar los tres valores a `GET /store-settings`; ese es el contexto `settings` y tendría que leer la configuración de `orders`.

### D7. Límites por IP de la API

Tres throttlers nuevos en `throttling.module.ts`. La fábrica de la lista se extrae a una función exportada `throttlerOptions(config)` para poder probarla.

| Throttler | Cuenta | Valor | Guard |
|---|---|---|---|
| `web-order` | `POST /public/orders` con IP de la clienta, por IP | `WEB_ORDER_LIMIT` (20) en `WEB_ORDER_WINDOW_SECONDS` (600) | `WebOrderThrottlerGuard` |
| `web-order-no-ip` | `POST /public/orders` sin IP de la clienta, todas juntas | constante 200 en `WEB_ORDER_WINDOW_SECONDS` | `WebOrderThrottlerGuard` |
| `web-order-read` | `GET /public/orders/:id` con IP de la clienta, por IP | constante 120 en 60 s | `PublicOrderReadThrottlerGuard` |

- **Con o sin IP.** La tienda manda `X-Forwarded-For` solo cuando conoce la IP de la clienta (D8), y la API la toma solo si llega de una dirección de `TRUST_PROXY`. Si la petición no trae `X-Forwarded-For`, el guard la cuenta en `web-order-no-ip` y escribe un aviso en el registro («Pedido web sin IP de la clienta: revisa el proxy y TRUST_PROXY»), sin datos de la clienta. Sin IP la lectura no se limita.
- **Todo envío cuenta,** también los que terminan en 422 o 409: frena a quien prueba SKU o teléfonos.
- **El límite por IP es solo para quien compra sin cuenta.** Es decisión del dueño (2026-12-08, `review/ronda-1/contexto_revisores.md`, «Reglas del dueño»). Hoy no hay cuentas de clienta, así que todo pedido web cuenta. `customer-accounts` le dará a la clienta con sesión un cupo por cuenta. Esta regla se escribe solo aquí; el resto del plan remite a D7.

Por qué sin IP no se rechaza: un proxy mal configurado no puede frenar todas las ventas, y el tope global (D4) ya protege el stock.

Alternativa descartada: rechazar el pedido sin IP con un mensaje; un error de configuración pararía la tienda. Alternativa descartada: contar los pedidos sin IP en el cupo de la IP de la tienda; 20 pedidos en 10 minutos frenarían toda la tienda. Alternativa descartada: frenar solo con el tope por teléfono, que no frena a quien inventa teléfonos. Alternativa descartada: hacer configurables los valores de `web-order-no-ip` y `web-order-read`; son redes de seguridad y no hace falta tocarlas.

### D8. La IP de la clienta en la tienda

- La tienda está detrás de un solo proxy, que agrega al final de `X-Forwarded-For` la IP desde la que recibió la petición. La tienda toma ese **último** valor. Sin la cabecera, toma la dirección del socket, que es el caso del desarrollo. Si no puede leer ninguna, la IP es nula.
- La tienda manda a la API `X-Forwarded-For` con solo esa IP, al crear y al leer un pedido.
- `astro.config.mjs` declara `security: { checkOrigin: true, allowedDomains }`. `allowedDomains` se arma al construir desde `SITE_URL`: con una URL válida, `[{ protocol: 'https', hostname }]`; sin `SITE_URL`, `[]`; con una inválida, la construcción falla. Nunca lleva `localhost`. El `Dockerfile` recibe `ARG SITE_URL` antes de `pnpm build`.
- La tienda y la API no publican ningún puerto fuera del proxy (Migration Plan).

Por qué el último valor: el primero lo escribe la clienta y lo puede inventar. El último lo escribe el proxy.

Por qué `allowedDomains`: sin él, detrás del proxy, el `Origin` del sitio no coincide con la URL que arma Astro, y un navegador que manda `Origin` sin `Sec-Fetch-Site` recibe 403 en todo formulario.

Alternativa descartada: usar `Astro.clientAddress`; toma el primer valor, que la clienta puede inventar para agotar el cupo de otra persona o esquivar el suyo. Alternativa descartada: sumar `localhost` a `allowedDomains`; una petición con `Host: localhost` que llegara directo al contenedor se aceptaría. Alternativa descartada: leer `NODE_ENV` para decidir; no está comprobado que valga `production` cuando Astro carga su configuración al construir.

### D9. Descripción de las líneas

`LineDescriptionsPort.describe(variantIds)` devuelve, en una sola consulta para todo el lote, el nombre del producto, su `slug`, la talla, el color y la foto principal (`{ id, revision, alt } | null`) de cada variante. Un id desconocido o que no es uuid no está en el resultado. Describe también variantes y productos inactivos, porque un pedido viejo sigue mostrándose.

`DescribeOrderLinesUseCase` junta las variantes de uno o varios pedidos, llama una sola vez al puerto y devuelve un mapa por variante. Una variante sin descripción sale con su SKU como nombre y el resto nulo. Lo usan las respuestas del personal (D11), el pedido web, la vista pública y la lista.

Por qué una lectura SQL propia: el catálogo público lee por `slug`, solo lo publicado y en dos pasos; aquí se lee por id de variante, también lo inactivo, y en una consulta. Sigue el precedente de `SqlCatalogPricing`: SQL de solo lectura sobre tablas de otros contextos desde un adaptador de `orders`.

Por qué un puerto aparte de la lista (D10): la descripción la usan cuatro lecturas y la lista solo una. Si la lista trajera las líneas ya descritas, el SQL de la foto principal viviría en dos adaptadores.

Alternativa descartada: `PublicCatalogReader` con `MediaReferencesPort`; no lee lo inactivo y hace dos consultas. Alternativa descartada: un solo puerto con `list` y `describe`; mezcla una búsqueda de pedidos con una lectura del catálogo, y cada fake tendría que simular las dos.

### D10. Lista y búsqueda del personal

`GET /orders` responde `{ items, total, page, pageSize, webHold }`, 20 por página, del más nuevo al más viejo.

- **Grupos.** `awaiting` son los pedidos `RESERVING`, `RESERVED` y `CONFIRMING`; `attention` los que tienen motivo de atención, en cualquier estado; `paid` los `PAID`; `all` no filtra. Sin `group` y sin `q` el grupo es `awaiting`; sin `group` y con `q`, `all`.
- **Despacho.** Recibe solo pedidos `PAID`, pida el grupo que pida: con `onlyPaid`, el grupo se ignora y el único filtro de estado es `PAID`. `webHold` es null para Despacho.
- **Búsqueda.** `q` de 1 a 60 caracteres tras recortar. Hay tres formas: un **código** (lo que `OrderCode` acepta) trae ese pedido; **5 o más dígitos** (sin espacios, guiones ni `+`) traen los pedidos cuyo teléfono los contiene; **cualquier otro texto**, también un número de 1 a 4 dígitos, se busca sin distinguir mayúsculas en el nombre de la clienta, el de quien recibe, el nombre del producto y el SKU de sus líneas. `%` y `_` se buscan como texto.
- **Cada ítem** lleva `id`, `number`, `code`, `status`, `source`, `totalCents`, `deliveryMode`, `createdAt`, `expiresAt`, `attentionReason`, `paymentClaimedAt`, `contact` (`{ phone, name, recipientName }`) y sus líneas descritas. Es el resultado de una ruta del personal: lleva el contacto a propósito, como `GET /orders/:id`.
- **`webHold`** es `{ pairs, orders, limit }` (D4).

`OrderDeskReader` es un puerto de lectura del dominio, como `PublicCatalogReader`. Su adaptador hace dos consultas fijas (los ids de la página con el total, y esos pedidos con su clienta y sus líneas), más una para `webHold`. `ListOrdersUseCase` valida, clasifica la búsqueda, llama al lector y describe todas las líneas de la página con una sola llamada.

Por qué dos consultas y no una vista materializada ni un índice de texto: el volumen de pedidos de la tienda es de miles, no de millones; una búsqueda secuencial alcanza, y la prueba de consultas fijas asegura que el número de consultas no crece con la página.

Alternativa descartada: buscar un número de 1 a 4 dígitos como la posición en todas las series (`12` trae `A-0012` y `B-0012`); `a12` ya encuentra el código y la búsqueda por posición sumaba una rama a cada pieza (decisión del dueño, 2026-12-08). Alternativa descartada: ordenar «Esperando pago» por el que vence antes; Atención trabaja desde el chat, donde la clienta da su código o su nombre, y cada fila ya dice cuánto le queda. Alternativa descartada: no dar el contacto a Despacho; lo necesita para coordinar la entrega (decisión del dueño, 2026-12-08).

### D11. Respuestas del personal con código y líneas descritas

`OrderResponseDto` pasa a `OrderResult & { contact; lines: DescribedLine[] }`. Cada línea descrita suma `productName`, `slug`, `size`, `color` y `photo` (`{ id, revision } | null`). El controlador llama a `DescribeOrderLinesUseCase` después del caso de uso, igual que hoy llama a `GetOrderContactUseCase`. Así `PlaceOrderUseCase`, `GetOrderUseCase`, `ConfirmPaymentUseCase` y `CancelOrderUseCase` no cambian y sus resultados siguen sin datos personales.

`createStatusCode` pasa a recibir `{ order: { status }, replayed }`, para servir al pedido del personal y al pedido web.

Alternativa descartada: describir las líneas dentro de cada caso de uso; cambiaría los cuatro y sus pruebas para algo que solo necesita la respuesta HTTP.

### D12. Tienda

#### Carrito

- La cookie `carrito` guarda solo la lista de líneas `{ slug, sku, units }`, hasta 50, con `httpOnly`, `sameSite=lax`, `secure` en `https` y 7 días. Una cookie ilegible o de otra forma es un carrito vacío.
- Agregar, cambiar y quitar son formularios `POST /carrito` que funcionan sin JavaScript y responden 303 a `/carrito`. El aviso de lo que pasó viaja en la cookie `carrito_aviso` (`httpOnly`, `sameSite=lax`, `secure` en `https`, 60 s), que se borra al leerla.
- Los límites salen de las reglas de compra: `maxPairs` pares y `maxLines` líneas. Si las reglas no se pueden leer, agregar no cambia el carrito.
- `/carrito` pinta cada línea con el catálogo de ahora (precio y disponibilidad), quita con un aviso las que ya no están publicadas y responde con `noindex` y `Cache-Control: no-store`.

Alternativa descartada: guardar el carrito en la API; obliga a una tabla y a una sesión anónima para algo que cabe en una cookie. Alternativa descartada: agregar con `fetch` desde JavaScript; la tienda debe funcionar sin JavaScript.

#### Confirmar

`/carrito` pide nombre, WhatsApp y modalidad. Normaliza el teléfono a E.164 y llama a `POST /public/orders` con la clave del campo oculto `clave` (creada al pintar el formulario) y la IP de la clienta. Lo que pasa según la respuesta:

| Respuesta de la API | Cookie `ultimo_pedido` | Carrito | Clave | La clienta ve |
|---|---|---|---|---|
| 201 o 200 con el pedido `RESERVED` | se guarda | se vacía | — | 303 a `/pedido/<id>` |
| 202 con el pedido `RESERVING` | se guarda | se vacía | — | 303 a `/pedido/<id>` |
| 201 o 200 con el pedido `REJECTED` | se guarda | se conserva | — | 303 a `/pedido/<id>`, que dice que no se pudo apartar |
| 422 | no | se conserva | la misma | `/carrito` con el error junto al campo o la línea |
| 409 `PAIR_LIMIT_EXCEEDED` | no | se conserva | la misma | el mensaje del tope por teléfono |
| 409 `WEB_HOLD_LIMIT_REACHED` | no | se conserva | la misma | «Hay muchos pedidos en este momento…» con el enlace al chat |
| 409 `ORDER_IDEMPOTENCY_CONFLICT` | no | se conserva | nueva | `/carrito` pide revisar y confirmar otra vez |
| 429 | no | se conserva | la misma | «Hiciste varios pedidos seguidos…» |
| otro 4xx o 5xx, o sin respuesta | no | se conserva | la misma | un mensaje y «Reintentar» |

Con la misma clave, un doble toque o un reintento crean un solo pedido.

`ultimo_pedido` guarda el id del último pedido de ese navegador (`httpOnly`, `sameSite=lax`, `secure` en `https`, 7 días). Se queda porque `/carrito` vacío ofrece «Ver tu pedido» con ella: la clienta que cerró la pestaña vuelve a su pedido desde la tienda sin buscar el enlace en su historial. `customer-accounts` la usa además para reclamar ese pedido.

Alternativa descartada: no guardar el último pedido y confiar en el chat; una clienta mayor que cierra la pestaña no sabe volver a su pedido.

#### Página del pedido

- `/pedido/<id>` muestra el código en grande, las líneas con foto, el total, la modalidad, «Apartado hasta las HH:MM» en la hora de Bolivia y el estado en palabras. En `RESERVED` la acción principal es «Pagar por WhatsApp», que abre el chat de la tienda con el mensaje: `Pedido A-0012`, una línea por cada línea del pedido, `Total: Bs 280,00` y `Quiero pagar.`.
- Los precios llegan en centavos; la tienda los pasa a decimal antes de `formatBs`.
- Responde con `noindex`, `Cache-Control: no-store` y `Referrer-Policy: no-referrer`; sus enlaces externos llevan `rel="noreferrer"`.
- Con JavaScript y la pestaña visible, la página se vuelve a pedir cada 10 s mientras el pedido esté `RESERVING`, `RESERVED` o `CONFIRMING`, y deja de pedirse con `PAID`, `CANCELLED`, `REJECTED` o `EXPIRED`. Sin JavaScript, el enlace «Actualizar estado» la vuelve a pedir.

Por qué el refresco: con un 202 la clienta llega a un pedido `RESERVING`, sin botón de pago; el refresco se lo muestra apenas queda apartado, y le muestra «Pagado» cuando Atención confirma. Alternativa descartada: solo el enlace «Actualizar estado»; muchas clientas mayores no lo tocarían y creerían que el pedido no avanzó.

#### Detalle del producto, navegación, pie y `robots.txt`

- En el detalle, «Agregar al carrito» es la acción principal; «Consultar por WhatsApp» queda como enlace secundario. Sin talla, la acción principal es «Elige tu talla» y el enlace de consulta no se muestra. Con todo agotado, la acción principal es «Preguntar cuándo vuelve».
- La cabecera y la barra inferior suman «Carrito» con su insignia; el nombre accesible es «Carrito, 1 par» o «Carrito, N pares». La barra inferior queda con 5 pestañas; en una pantalla de 360 px cada una mide 72 px de ancho.
- El pie dice «Usamos tu nombre y tu WhatsApp para atender tu pedido». Solo promete lo que se cumple: el plazo de borrado de los datos llega con `privacy-retention`.
- `robots.txt` excluye `/carrito` y `/pedido/`.

#### Comprobación detrás del proxy

Las pruebas de páginas usan el contenedor de pruebas de Astro, que no corre el middleware ni la protección de origen. Por eso las pruebas pasan los `locals` a mano (`testLocals`) y leen las cookies de la respuesta con `setCookies`. Lo que el contenedor no cubre lo prueba `pnpm --dir apps/shop check:proxy` contra el servidor construido, con una API de mentira:

1. el middleware está cableado (la insignia del carrito);
2. un envío con el `Host` del sitio y sin `Sec-Fetch-Site` se acepta, y con `X-Forwarded-For: 198.51.100.9, 203.0.113.7` la API recibe `203.0.113.7`;
3. un envío de otro sitio responde 403, no llega a la API y no cambia la cookie del carrito.

Que el contenedor no corre el middleware ni pone `Set-Cookie` es un supuesto que no está comprobado en el repositorio. Lo confirma la tarea que crea `testLocals` y `setCookies`; si no se cumple, esa tarea se detiene.

Por qué se mantiene: es la única prueba automática de la IP, del origen y de las cookies detrás del proxy, y `customer-accounts` le suma comprobaciones. Alternativa descartada: comprobarlo a mano al desplegar (paso 5 del Migration Plan); un error del cableado aparecería recién en producción.

#### UX

Toda pantalla nueva sigue `.ux/config.yaml` y `.ux/standard/`, se escribe con la skill `modern-web-guidance` y se revisa con `ux-check`. Cada vista tiene una sola acción principal: «Agregar al carrito» en el detalle, «Confirmar pedido» en `/carrito` y «Pagar por WhatsApp» en `/pedido/<id>`.

### D13. Panel

- **Permisos.** `Permission` suma `orders:write` (Gerente y Atención). «Pedidos» aparece en el menú para los tres roles. `readOnly` de `AdminLayout.astro` pasa a ser verdadero solo si el rol no tiene `catalog:write`, `stock:write` ni `orders:write`.
- **Proxy.** `ALLOWED`, `isSettings`, `isMedia` y `allowed` pasan a `apps/admin/src/lib/proxy-paths.ts`, con su prueba; `allowed` acepta `orders` exacto y `orders/…`, no `orders-algo`.
- **Lista.** `/pedidos` con la isla `OrdersBoard.tsx`: pestañas en `?grupo=`, búsqueda en `?q=`, paginación, la línea «Apartados sin pago desde la web: X de N pares, en Y pedidos» para Atención y Gerente, y el detalle en una hoja que se abre con `?pedido=<id>`. Al buscar sin elegir pestaña, el panel no manda `group` y marca «Todos» (Despacho sigue en «Pagados»).
- **Refresco.** La isla pide la lista cada 15 s solo si `document.visibilityState` es `visible`. Al ocultarse la pestaña deja de pedir; al volver a verse pide una vez y retoma. Anuncia los pedidos nuevos en una región `aria-live`.
- **Confirmar pago y cancelar.** Aparecen solo en `RESERVING`, `RESERVED` y `EXPIRED`, con un diálogo `<dialog>` nuevo (`ConfirmDialog.tsx`) que muestra el código y el total. El botón se desactiva mientras se envía, porque esas rutas no leen `Idempotency-Key`. Con 200 pinta el pedido. Con 202 muestra «Confirmando…», vuelve a leer el pedido cada 2 s mientras esté `RESERVING` o `CONFIRMING` y, si a los 30 s sigue así, dice «Sigue confirmando; revisa en un momento». Con 409 vuelve a leer el pedido y explica que ya no admite esa acción.
- **Pago tardío.** Confirmar un pedido `EXPIRED` vuelve a apartar el par si sigue libre: el pedido vuelve a `RESERVED` con «Pago anotado: falta confirmarlo» y la persona de Atención vuelve a tocar «Confirmar pago». Sin stock, sigue `EXPIRED` con «El pago quedó anotado, pero ya no hay stock de ese par».
- **Aviso destacado.** Un pedido `EXPIRED` con el pago anotado (`paymentClaimedAt` no nulo) lleva en la fila y en el detalle el aviso: «Venció con el pago anotado. Toca “Confirmar pago”: si el par sigue libre, vuelve a apartarse. Si no hay stock, ofrece otro par o devuelve el dinero y cancela el pedido».
- **Abrir chat.** Abre `wa.me` al teléfono de la clienta con «Hola <nombre>, te escribimos por tu pedido <código>», con el texto pasado por `encodeURIComponent`. El nombre es el de la clienta, o el de quien recibe si falta; sin ninguno, «Hola, te escribimos por tu pedido <código>». Junto al botón: «Escríbele solo si ella te escribió primero».
- **Motivos de atención.** Los nueve de `ATTENTION_REASONS` llevan su texto en `apps/admin/src/lib/orders.ts`: `PAYMENT_TO_CONFIRM` «Pago anotado: falta confirmarlo»; `LATE_PAYMENT_NO_STOCK` «El pago quedó anotado, pero ya no hay stock de ese par»; `SALE_NOT_APPLIED` «La venta no se pudo aplicar al stock»; `STOCK_PROCESSING_FAILED` «El stock no pudo procesar el pedido»; `RESERVING_TIMEOUT` «No se pudo apartar a tiempo»; `EXPIRED_WITH_PAYMENT` «Venció con el pago anotado»; `SALE_AFTER_CLOSE` «Se vendió después de cerrar el pedido»; `CANCELLED_WITH_PAYMENT` «Se canceló con el pago anotado»; `PAYMENT_ON_CLOSED_ORDER` «Pago anotado en un pedido cerrado».
- **Despacho.** Ve solo «Pagados», con el nombre, el teléfono y «Abrir chat». No ve «Confirmar pago» ni «Cancelar pedido». La API filtra igual (D10): esconder las pestañas no es la seguridad.
- El icono `receipt` del menú es nuevo en `apps/admin/src/lib/icons.ts`.

Por qué sondear: el panel no tiene canal de eventos y 15 s alcanzan para el ritmo de un chat. Alternativa descartada: eventos del servidor (SSE); obliga a un canal nuevo en la API y en el proxy del panel.

Por qué mover la regla del proxy: el archivo de la ruta importa el cliente de la API y el entorno del servidor; un módulo puro se prueba sin eso. Alternativa descartada: probar `allowed` en su archivo actual o solo con Playwright. Alternativa descartada: un permiso `orders:read`; los tres roles lo tendrían y no restringiría nada.

### D14. Datos, configuración y registros

- Migración `1795000000001-AddWebOrderSource` (D2). Sin tablas nuevas.
- Variables nuevas de la API, en `env.schema.ts`, sus pruebas y `services/api/.env.example`: `WEB_ORDER_LIMIT` (1 a 1000, 20), `WEB_ORDER_WINDOW_SECONDS` (1 a 86400, 600) y `WEB_HOLD_PAIRS_LIMIT` (1 a 10000, 200). `.env.example` explica que `TRUST_PROXY` debe ser la dirección o la subred del contenedor de la tienda en producción.
- `docs/database.dbml`: la nota de `orders.source` suma `WEB`; la de `orders.number` dice que de él sale el código; `products` suma `slug`.
- **Registros.** Ningún registro que agrega este plan escribe el nombre, el teléfono, el id de un pedido ni la ruta `/pedido/<id>`. El aviso de «sin IP» (D7) no lleva datos de la clienta.

## Risks / Trade-offs

- **[Pedido con el pago anotado que vence]** Es una excepción explícita y temporal a la regla del dueño («un pedido pagado no vence nunca y su par no se vuelve a vender»). Si Atención anota el pago y la venta no llega a aplicarse al stock antes de que venza la reserva, el pedido pasa a `EXPIRED` y el par puede venderse a otra clienta. Mitigación en este plan: el aviso destacado y su procedimiento en «Pedidos» (D13), y la página de la clienta le pide escribir con su código si ya pagó. La cierra `paid-order-hold`, que va justo después de este plan; la tienda no se abre al público hasta que esté aplicado (Migration Plan).
- **[La persona tarda más que la reserva en cobrar]** La reserva vence mientras se cobra. Alargarla al tomar el pedido queda en `admin-orders-crm`; hoy el pago tardío vuelve a apartar si el par sigue libre.
- **[Tope global blando]** Dos pedidos a la vez pueden pasar el tope de la web por unos pocos pares, porque la cuenta no bloquea a los demás. Se acepta: el tope frena el abuso, no una venta exacta.
- **[Tope global lleno en un Live]** Con 200 pares apartados sin pago, las clientas nuevas leen «Hay muchos pedidos…» hasta que alguien pague o venza su reserva. Mitigación: el panel muestra el volumen, y el dueño sube `WEB_HOLD_PAIRS_LIMIT` sin tocar código.
- **[Teléfono ajeno]** El número no está verificado. Cualquiera puede apartar 2 pares con el número de otra persona y dejarla sin cupo hasta que venzan. Mitigación: el mensaje del tope no dice de quién son los pares; Atención escribe solo cuando la clienta inició el chat (lo recuerda el panel); el tope global limita el daño. No hay cupo por hora.
- **[El 409 del tope delata números]** Quien prueba números puede saber cuáles tienen 2 pares apartados. Lo frena el límite por IP, y el mensaje no dice nada más.
- **[IP inventada]** El primer valor de `X-Forwarded-For` lo escribe la clienta; la tienda toma el último, que pone el proxy (D8). Si algún día se pone otro proxy delante (una CDN), el último valor sería el de ese proxy y la regla de D8 tiene que cambiar.
- **[Clientas que comparten IP]** Las redes móviles entregan la misma IP pública a muchas clientas; en un Live, varias pueden chocar con el límite y leer «Hiciste varios pedidos seguidos». Mitigación: el dueño sube `WEB_ORDER_LIMIT` sin tocar código.
- **[El proxy no reenvía la IP o el dominio]** Si la tienda se construye sin `SITE_URL`, los formularios con `Origin` reciben 403. Si la tienda no conoce la IP, todos los pedidos cuentan en el cupo «sin IP» y el registro lo avisa en cada envío. Mitigación: `check:proxy` y el paso 5 del Migration Plan.
- **[`TRUST_PROXY` de la API no incluye la tienda]** La API cuenta la IP de la tienda para todas. Mitigación: `.env.example` lo explica y `configureHttp` ya avisa si llega `X-Forwarded-For` de un origen no confiable.
- **[El enlace secreto se comparte o se filtra]** Quien tenga el enlace ve lo que se pidió, nunca quién lo pidió, y no se puede revocar. La página no se indexa ni manda `Referer`. El enlace queda en los registros de acceso del proxy si están encendidos. Adivinar un id es imposible (122 bits al azar) y la lectura tiene su límite por IP.
- **[El código deja ver el volumen de ventas]** El código es correlativo: quien recibe `A-0040` y después `A-0090` sabe cuántos pedidos hubo entre medio. Se acepta: el dueño pidió ese formato.
- **[Pago tardío que vuelve a «Pagar»]** Si un pedido vencido vuelve a `RESERVED` por un pago tardío, la página de la clienta muestra otra vez «Pagar por WhatsApp», porque la vista pública no expone el motivo de atención. Se acepta: Atención ya está en el chat con ella.
- **[Datos personales sin plazo de borrado]** Se guardan el nombre y el teléfono de quien nunca pagó. El pie no promete un plazo. El borrado llega con `privacy-retention`.
- **[Una sola instancia]** Los límites por IP viven en memoria: se reinician al reiniciar la API y no se comparten entre instancias. Hay un solo proceso de API y uno de tienda.
- **[Búsqueda sin índices]** El texto se busca recorriendo la tabla. Si Atención nota la búsqueda lenta, se agrega un índice de texto en un plan aparte.
- **[El carrito se vacía en un pedido que termina sin stock]** Con 202 el carrito se vacía; si el pedido termina `REJECTED`, la clienta lo ve en su página y vuelve a armarlo desde el catálogo. Pasa solo si la cola tarda más de 5 s.
- **[Descripciones de líneas]** Leen tablas de `catalog` y `media` desde `orders`. Si esas tablas cambian de forma, la descripción falla; lo detecta su prueba de contrato contra Postgres.

## Migration Plan

1. Desplegar la API: la migración `1795000000001` amplía `CK_orders_source` y no toca filas.
2. Fijar en la API `WEB_ORDER_LIMIT`, `WEB_ORDER_WINDOW_SECONDS` y `WEB_HOLD_PAIRS_LIMIT` (o dejar sus valores por defecto). `TRUST_PROXY` lleva solo la dirección o la subred del contenedor de la tienda. La API no tiene dominio público: solo la tienda y el panel la alcanzan por la red interna.
3. Construir la tienda con `SITE_URL` como argumento de construcción y desplegarla. La tienda no publica ningún puerto fuera del proxy. El proxy entrega a la tienda el `Host` del sitio, `X-Forwarded-Proto` y `X-Forwarded-For`. El registro de accesos del proxy queda apagado; si se enciende, guarda las URL `/pedido/<id>`.
4. Desplegar el panel.
5. **Criterio de aceptación**, en producción y antes de anunciar la tienda: un pedido desde un teléfono, su código en el panel, confirmar el pago y «Pagado» en la página de la clienta; dos pedidos desde dos redes distintas no comparten el límite; y el registro de la API no muestra el aviso de «sin IP».
6. **La tienda no se abre al público hasta que `paid-order-hold` esté aplicado.** Hasta entonces solo la prueban el equipo y clientas de confianza.

Vuelta atrás: el panel y la tienda vuelven a su versión anterior sin efecto en los datos. La API anterior no conoce `WEB`: la vuelta atrás de la migración se niega a correr si hay pedidos `WEB`. Si ya los hay, se vuelve atrás solo la tienda (deja de crear pedidos) y la API se queda.

## Open Questions

Ninguna. Las preguntas de la ronda 1 que eran del dueño las respondió él el 2026-12-08 (pedido pagado, abuso del stock, privacidad, Despacho y búsqueda por posición). Las técnicas (cookie `ultimo_pedido`, `check:proxy`, SKU y pedido sin IP) se resolvieron en la corrección y cada una tiene su razón en su decisión.

## Para los changes siguientes

- **`paid-order-hold`** (justo después de este plan): un pedido con el pago anotado retiene su par y no vence; si la venta no llega a aplicarse, avisa a una persona. Cierra la excepción de Risks.
- **`customer-accounts`:** las cuentas de clienta. El correo es el identificador de la cuenta; se entra con correo y contraseña o con Google. El WhatsApp es un dato del perfil que el equipo valida a mano; al validarlo, la cuenta recibe los pedidos web hechos con ese número. Guarda además los pedidos hechos con la sesión abierta y reclama el de `ultimo_pedido`. El pedido con sesión no cuenta para el límite por IP (D7). Trae la página de privacidad. Hereda abiertos estos riesgos: el teléfono ajeno, la IP que depende de un solo proxy y los datos personales sin plazo de borrado.
- **`privacy-retention`:** el plazo y el borrado del nombre y el teléfono de quien nunca pagó.
- **`order-delivery`** (paso 7): estados de despacho y entrega sobre los pedidos `PAID`, dirección de entrega y pantalla de Despacho. La pestaña «Pagados» es su entrada.
- **`admin-orders-crm`:** «en cobro» (alargar la reserva al tomar el pedido), tablero de casos y pantalla de clientas; reutiliza `OrderDeskReader`.
- **`sales-agent`:** las herramientas del bot llaman a los mismos casos de uso: `ListOrdersUseCase` para buscar, `ConfirmPaymentUseCase` y `CancelOrderUseCase`. El origen `AGENT` ya tiene el tope por teléfono.

## Anexo A. Ubicación de cada pieza

| Pieza | Capa | Archivo | Crea o modifica |
|---|---|---|---|
| `OrderCode` | domain | `services/api/src/orders/domain/value-objects/order-code.vo.ts` | crea |
| `InvalidOrderNumberError`, `InvalidDeskQueryError`, `WebHoldLimitReachedError` | domain | `services/api/src/orders/domain/errors/order.errors.ts` | modifica |
| `ORDER_SOURCES` con `WEB` | domain | `services/api/src/orders/domain/value-objects/order-values.ts` | modifica |
| `CreateGuard.webHoldLimit` | domain | `services/api/src/orders/domain/orders.repository.port.ts` | modifica |
| `classifyDeskQuery`, `DeskSearch` | domain | `services/api/src/orders/domain/desk-query.ts` | crea |
| `OrderDeskReader` | domain | `services/api/src/orders/domain/order-desk.reader.port.ts` | crea |
| `LineDescriptionsPort` | application | `services/api/src/orders/application/ports/line-descriptions.port.ts` | crea |
| `CatalogPricingPort.variantIdsBySku` | application | `services/api/src/orders/application/ports/catalog-pricing.port.ts` | modifica |
| `OrderSettings.holdSeconds`, `OrderSettings.webHoldPairsLimit` | application | `services/api/src/orders/application/ports/order-settings.ts` | modifica |
| `PlaceWebOrderCommand`, `CheckoutRulesResult` | application | `services/api/src/orders/application/dtos/web-order.dtos.ts` | crea |
| `PublicOrderResult` | application | `services/api/src/orders/application/dtos/public-order.dtos.ts` | crea |
| `ListOrdersQuery`, `ListOrdersResult` | application | `services/api/src/orders/application/dtos/desk.dtos.ts` | crea |
| `OrderResult.code`, `DescribedLine` | application | `services/api/src/orders/application/dtos/order.dtos.ts` | modifica |
| `toPublicOrder`, `earliestActiveExpiry`, `publicPhoto` | application | `services/api/src/orders/application/support/public-order.ts`, `public-photo.ts` | crea |
| `PlaceWebOrderUseCase`, `GetPublicOrderUseCase`, `GetCheckoutRulesUseCase`, `ListOrdersUseCase`, `DescribeOrderLinesUseCase` | application | `services/api/src/orders/application/use-cases/*.use-case.ts` | crea |
| `PlaceOrderUseCase` (tope por teléfono y tope global) | application | `services/api/src/orders/application/use-cases/place-order.use-case.ts` | modifica |
| `TypeOrmOrdersRepository` (tope global) | infrastructure | `services/api/src/orders/infrastructure/persistence/typeorm-orders.repository.ts` | modifica |
| `SqlCatalogPricing.variantIdsBySku` | infrastructure | `services/api/src/orders/infrastructure/persistence/sql-catalog-pricing.ts` | modifica |
| `SqlLineDescriptions` | infrastructure | `services/api/src/orders/infrastructure/persistence/sql-line-descriptions.ts` | crea |
| `SqlOrderDeskReader` | infrastructure | `services/api/src/orders/infrastructure/persistence/sql-order-desk.reader.ts` | crea |
| `PublicOrdersController`, `createWebOrderSchema`, `toPlaceWebOrderCommand` | infrastructure | `services/api/src/orders/infrastructure/http/public-orders.controller.ts`, `web-orders.dto.ts` | crea |
| `PublicCheckoutRulesController` | infrastructure | `services/api/src/orders/infrastructure/http/public-checkout-rules.controller.ts` | crea |
| `GET /orders`, `listOrdersQuerySchema`, `toOrderResponse`, `createStatusCode` | infrastructure | `services/api/src/orders/infrastructure/http/orders.controller.ts`, `orders.dto.ts` | modifica |
| `WebOrderThrottlerGuard`, `PublicOrderReadThrottlerGuard` | infrastructure | `services/api/src/orders/infrastructure/http/web-order-throttler.guard.ts`, `public-order-read-throttler.guard.ts` | crea |
| Throttlers nuevos y `throttlerOptions` | shared | `services/api/src/shared/infrastructure/http/throttling.module.ts` | modifica |
| Variables nuevas | shared | `services/api/src/shared/infrastructure/config/env.schema.ts` | modifica |
| Migración del origen | shared | `services/api/src/shared/infrastructure/database/migrations/1795000000001-AddWebOrderSource.ts` | crea |
| Fakes y contratos | testing | `services/api/src/orders/testing/` | crea y modifica |
| Cableado | infrastructure | `services/api/src/orders/orders.module.ts` | modifica |

La tienda y el panel listan sus archivos en cada tarea de `tasks.md`.

## Anexo B. Pruebas de contrato por puerto

| Puerto | Implementación | Fake | Contrato |
|---|---|---|---|
| `LineDescriptionsPort` (nuevo) | `SqlLineDescriptions` | `FakeLineDescriptions` | `lineDescriptionsContract` |
| `OrderDeskReader` (nuevo) | `SqlOrderDeskReader` | `InMemoryOrderDeskReader` | `orderDeskReaderContract` |
| `CatalogPricingPort` (ampliado) | `SqlCatalogPricing` | `FakeCatalogPricing` | `catalogPricingContract`, con casos de `variantIdsBySku` |
| `OrdersRepository` (ampliado) | `TypeOrmOrdersRepository` | `InMemoryOrdersRepository` | el contrato de `orders-repository.contract.ts`, con casos del tope global |

Cada contrato corre contra el fake en un `*.spec.ts` y contra Postgres en un `services/api/test/orders/*.e2e-spec.ts`.
