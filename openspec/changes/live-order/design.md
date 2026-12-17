# Design

## Context

Motivo y alcance: `proposal.md`. Comportamiento: `specs/`. Revisiones que dieron forma a esta versión: `review/ronda-1/` y `review/ronda-2/`.

### Términos

| Término | Qué es |
|---|---|
| Estado | El del pedido: `RESERVING`, `RESERVED`, `CONFIRMING`, `PAID`, `EXPIRED`, `REJECTED` o `CANCELLED` |
| Paso de entrega | Solo en un pedido `PAID`: por preparar (`PENDING`), preparado (`PREPARED`) o entregado (`DELIVERED`) |
| Modalidad | A domicilio (`DELIVERY`) o recojo en el showroom (`PICKUP`) |
| Final | Ya no va a cambiar: `PAID` con paso `DELIVERED`, `CANCELLED` o `REJECTED`. `EXPIRED` no es final |
| Apartado | La reserva de los pares mientras la clienta paga; tiene hora de vencimiento |
| Pago tardío | El equipo confirma el pago de un pedido ya vencido: la API vuelve a apartar los pares si quedan |
| Revisión periódica | El proceso de la API que compara pedidos abiertos con sus reservas |
| Id | El uuid interno del pedido |
| Código del pedido | `A-0012`: se dicta por teléfono y se puede adivinar |
| Código de enlace | `7K3M9QX2AB`: va en la dirección y no se puede adivinar |
| Aviso | El mensaje `changed`: dice que algo cambió, sin datos. No confundir con `?aviso=`, los textos que ya usan las páginas de cuenta |
| Señal | Cualquiera de los tres mensajes: `ready`, `changed` o `ping`. El `AbortSignal` de JavaScript se nombra siempre así |
| Tema | A qué corresponde un aviso: `order:<id>`; en la parte 3, también `conversation:<id>` |
| Leer | La página pide su propio HTML y cambia solo los bloques distintos. Cada vez gasta una lectura del límite de la API |
| Reclamar | Sumar a una cuenta un pedido de la web que no tiene ninguna |
| Foto principal | La primera foto publicada del producto |
| Familia de color | La agrupación que ya usa el filtro: «Negro charol» es de la familia negro (`colorFamily`, en `services/api/src/catalog/domain/color-family.ts`) |

Equipo: Gerente, Atención y Despacho. «Clienta» es quien compra, con cuenta o sin ella.

### Lo que dijo el dueño

De `.local/crm/respuestas-2026-12-16.md` y de sus mensajes del 2026-12-16:

- «que el cliente vea el estado de su pedido en tiempo real […] no es posible tener a un cliente con f5 f5 para eso esta ws»
- «hay que poner reglas cuando comportao el mensaje un acrotador o el link del pedido. para que luego ella vea el estado de su pedido»
- «ise un pedido en mi maquina, ise otro pedido cree mi cuetna y el pedido 1 no se anexo a mi cuetna»
- Tras la revisión aceptó tres recomendaciones («si es logico»): los pedidos del navegador entran también a una cuenta que ya existía; cada uno se recuerda 30 días desde que se hizo; y por ahora el equipo no puede devolver un pedido que otra persona agregó a su cuenta.
- De antes, en `openspec/ROADMAP.md`: comprar nunca exige una cuenta, y un número sin validar no trae pedidos a una cuenta.

Todo lo demás lo decide este change. Donde se aparta de sus palabras (D1: no es un WebSocket) lo dice.

### Estado verificado del código

Comprobado el 2026-12-16 sobre `main` (`ada77c2`).

- **La página se apaga pronto.** `apps/shop/src/scripts/order-live.ts` lee la página cada 10 s, pero solo en `RESERVING`, `RESERVED` y `CONFIRMING`.
- **`EXPIRED` revive.** `confirmExpired` (`order-confirm.ts`) empieza un intento nuevo con un pago tardío. Sin pares, el pedido vuelve a `EXPIRED` con un caso abierto.
- **Estado, paso y modalidad cambian en un solo sitio:** `TypeOrmOrdersRepository.modify`. Escribe aunque nada cambie, y la revisión periódica lo llama seguido. No pasan por ahí la hora del apartado, que vive en la reserva, ni el borrado por plazo.
- **La API es un solo proceso** en producción y en la demo, y todo lo que llama a `modify` corre dentro de él.
- **La API no es pública.** El navegador solo habla con la tienda (Astro, adaptador Node 11), y la tienda con la API.
- **Nest 12.4.2 trae `@Sse`.** `AuthenticationModule` registra un interceptor global, y con un interceptor Nest manda las cabeceras (200) antes de que termine el método de la ruta: un error de ese método llega como `event: error` dentro del 200. Un guard sí se espera, y su error sale con su código HTTP. Se vio en la primera corrida de las pruebas.
- **Cada ruta tiene su propio contador de límite:** la clave de `@nestjs/throttler` incluye la clase y el método. `PublicOrderReadThrottlerGuard` usa la IP tal cual, sin agrupar IPv6.
- **Un solo pedido recordado.** `checkout-post.ts` pisa la cookie `ultimo_pedido` (7 días) con cada pedido, y `finish-sign-in.ts` reclama solo ese, en cada entrada. Por eso el primer pedido del dueño no entró a su cuenta.
- **La foto no sabe su color.** `product_photos` tiene `product_id`, `position` y `media_id`. Las líneas usan siempre la principal.
- **El agente de ventas no recibe el enlace secreto.** `ChatOrderResult` quita el `id` a propósito (`chat-order.ts`).
- **`check:proxy` no corre en `check:full`.** Es la única prueba que levanta la tienda construida y comprueba el 403 a otros sitios.
- **El catálogo real ya trae el dato.** De 47 modelos, 33 tienen varios colores. Las 101 fotos tienen un color que existe en su modelo.

## Goals / Non-Goals

**Goals:**

- Que la clienta no tenga que recargar mientras su pedido pueda cambiar.
- Una pieza de avisos por tema que el chat (parte 3) reutilice. La parte 3 suma su ruta, su tema y sus topes.
- Que un corte nunca deje la página peor que hoy.

**Non-Goals:**

- Mandar el contenido nuevo dentro del aviso.
- Garantizar cada aviso. La página se pone al día al conectarse y cada 60 s.
- Avisar entre varias copias de la API.
- Cambiar cómo se apaga la API en Docker (ver Open Questions).

## Decisions

### D1. Avisos por SSE, no por WebSocket

El navegador abre una conexión que queda abierta y la API le escribe (`text/event-stream`). Para la clienta es lo mismo que un WebSocket: ve el cambio al instante.

- **Por qué.** El aviso va en un solo sentido. Pasa por Astro, Caddy y Traefik como una respuesta normal. Nest ya lo trae y el navegador lo lee con `EventSource`.
- **El chat también cabe.** Escribir un mensaje es un `POST`, como hoy; recibirlo es un aviso por esta misma vía.
- **Alternativas.** WebSocket: pide dos dependencias y un servidor propio en la tienda, porque el adaptador de Astro no los atiende. Leer cada 2 s: más carga y sigue sin ser inmediato.

### D2. El aviso no lleva datos; la página se vuelve a leer

Cada mensaje es exactamente `{ type, data: '' }`, con `type` `ready`, `changed` o `ping`. `data: ''` es obligatorio: sin esa línea el navegador descarta el mensaje y no avisa (comprobado en Chromium el 2026-12-16). Con `changed`, la página se lee como ya lo hace hoy. Así hay una sola forma de pintar el pedido y la conexión no puede filtrar nada.

- **Dos plazos.** 2 s van del guardado al navegador (`live-updates`); 5 s, del guardado a lo que se ve (`shop-checkout`), con la lectura incluida.
- **Alternativa.** Mandar el estado en el aviso ahorra una lectura, pero obliga a pintar el pedido también en el navegador y a cuidar qué dato sale.

### D3. El aviso vive en la memoria de la API y sale después de guardar

`modify` calcula `visibleState(order)` antes y después de `fn`. Cuando la transacción termina bien, y solo si cambió, llama a `live.notify('order:' + order.id)`. Un cambio que se deshace nunca llega a esa línea.

- **`visibleState`** une estado, paso de entrega y modalidad en un texto. La hora del apartado y el estado de cada línea se ven con la lectura de cada 60 s (D7).
- **`notify` nunca lanza.** Una página con problemas no puede hacer fallar un pedido ya guardado.
- **Alternativas.** `pg_notify` con una conexión que escucha: sirve para varias copias de la API, que no existen, y trae tipos nuevos (`@types/pg`), reconexión, latido y una falla más que atender. Los eventos de dominio: la entrega no los publica y se reparten por sondeo. Un disparador en la base: esconde la regla fuera del código.
- **Si algún día hay dos copias,** se cambia esta pieza detrás del mismo puerto. Mientras tanto, una página conectada a la otra copia se entera en 60 s.

### D4. Vida de una conexión

1. `LiveOrderGuard` busca el pedido (404 si no se puede mirar). Corre después del límite de aperturas.
2. Si la clienta ya cortó (`signal.aborted`), termina sin tomar lugar.
3. `watch` revisa los tres topes y toma el lugar en un solo paso síncrono. Si no hay, 503.
4. El guard deja el flujo listo, el método de la ruta lo devuelve y Nest se suscribe. El primer mensaje es `ready`.
5. `ping` cada 25 s y `changed` con cada aviso.
6. A los 30 minutos la API la cierra.

El lugar se suelta con una señal propia, `closeSignal(response)`, que se corta con el `close` de la respuesta: Node lo emite en todos los finales (corte, error, fin de vida, o corte antes de suscribirse). `@SseSignal` no sirve, porque todavía no existe cuando corre un guard. Soltarlo dos veces no hace nada.

Entre tomar el lugar y `ready` puede perderse un aviso, y no importa: al recibir `ready` la página lee el pedido.

**Topes:** 10 por pedido, 20 por IP y 500 en total. El de IP evita que alguien llene los 500 con pedidos propios; varias clientas detrás de una misma red móvil rara vez llegan a 20, y la que no entra lee cada 10 s. Son constantes, no configuración. Sin `X-Forwarded-For` no se cuenta por IP, como en los límites de hoy.

### D5. Piezas y capas de los avisos

| Pieza | Capa | Archivo (desde `services/api/src`) |
|---|---|---|
| `UnavailableError` (código `UNAVAILABLE`), clase base que el filtro traduce a 503 | `shared/domain` | `shared/domain/errors/domain.error.ts` |
| `LiveLimitReachedError` (código `LIVE_LIMIT_REACHED`, «Hay demasiadas páginas abiertas») | `shared/domain` | `shared/domain/errors/live.errors.ts` |
| Puerto `LiveChangesPort` + token `LIVE_CHANGES` | `shared/application` | `shared/application/live/live-changes.port.ts` |
| `LocalLiveChanges`, su implementación, con los topes | `shared/infrastructure` | `shared/infrastructure/live/local-live-changes.ts` |
| `liveStream`: pasa los avisos a un flujo SSE | `shared/infrastructure` | `shared/infrastructure/live/live-stream.ts` |
| `LiveModule`, global | `shared/infrastructure` | `shared/infrastructure/live/live.module.ts` |
| `liveChangesContract` | `shared/testing` | `shared/testing/live-changes.contract.ts` |
| `findWebOrder`: de id o código de enlace a un pedido `WEB` | `orders/application` | `orders/application/support/find-web-order.ts` |
| `FindPublicOrderIdUseCase` | `orders/application` | `orders/application/use-cases/find-public-order-id.use-case.ts` |
| `visibleState` | `orders/infrastructure` | `orders/infrastructure/persistence/visible-state.ts` |
| `closeSignal`: señal que se corta al cerrarse la respuesta | `shared/infrastructure` | `shared/infrastructure/live/close-signal.ts` |
| `LiveOrderGuard`: busca el pedido y toma el lugar | `orders/infrastructure` | `orders/infrastructure/http/live-order.guard.ts` |
| Ruta `@Sse(':id/live')` | `orders/infrastructure` | `orders/infrastructure/http/public-orders.controller.ts` |

```ts
interface LiveChangesPort {
  // Síncrono. Avisa a quienes miran el tema; nunca lanza.
  notify(topic: string): void;
  // Síncrono. Toma el lugar o lanza LiveLimitReachedError. Devuelve cómo soltarlo.
  watch(topic: string, owner: string | null, onChange: () => void): () => void;
}

function liveStream(
  changes: LiveChangesPort,
  input: { topic: string; owner: string | null; signal: AbortSignal }
): Observable<MessageEvent>; // toma el lugar al llamarla; con la señal ya cortada devuelve EMPTY

// La señal que suelta el lugar; si la respuesta ya está cerrada, nace cortada.
function closeSignal(response: Response): AbortSignal;

// En el controlador: síncrono, solo devuelve el flujo que dejó LiveOrderGuard. Nada que pueda fallar va aquí.
live(request): Observable<MessageEvent>;
```

`owner` es la IP de `X-Forwarded-For` normalizada con `normalizeIp` de `@nestjs/throttler`, que agrupa IPv6 por /64. `PublicOrderReadThrottlerGuard` pasa a usar la misma (`super.getTracker`), y la ruta en vivo lo reutiliza: cuenta aparte, con los mismos 120 por minuto.

No hay un falso en memoria: `LocalLiveChanges` ya lo es y las pruebas lo usan. El contrato queda para la implementación que venga si un día hay varias copias.

### D6. La ruta de la tienda

`apps/shop/src/pages/pedido/[id]/vivo.ts` (`GET`) llama a `proxyLive({ id, clientIp, signal }): Promise<Response>`, en `lib/order-live-proxy.ts`. El tercer dato, `signal`, es el `request.signal` de la ruta.

- **IP:** de `Astro.locals.clientIp`, en `X-Forwarded-For`, como `lib/orders.ts`.
- **Plazo:** un `AbortController` con un temporizador de 8 s que se apaga al llegar las cabeceras. `AbortSignal.timeout` no sirve: cortaría el flujo a los 8 s.
- **Cuerpo:** un `ReadableStream` que pasa cada trozo y cuyo `cancel()` aborta el `fetch`. Astro llama a `cancel()` si la pestaña se cierra cuando la respuesta ya empezó.
- **Corte antes de las cabeceras:** Astro todavía no tiene un cuerpo que cancelar, pero sí aborta `request.signal`. `proxyLive` une esa señal al `AbortController` del `fetch`; si ya está abortada al llegar las cabeceras, cancela el cuerpo de la API.
- **Cabeceras:** `text/event-stream`, `Cache-Control: no-store, no-transform`, `X-Accel-Buffering: no`, `noindex` y `Referrer-Policy: no-referrer`.
- **Errores:** 404, 429 y 503 salen con el mismo código que dio la API y sin cuerpo. Cualquier otro error, un corte o el plazo vencido dan 503.
- **Caddy:** `deploy/Caddyfile` comprime hoy todo `text/*`, y eso podría juntar los avisos. Pasa a no comprimir esta ruta: `@comprimible not path_regexp ^/pedido/[^/]+/vivo$` y `encode @comprimible zstd gzip`. `reverse_proxy` ya entrega `text/event-stream` sin esperar. La regla va en el bloque `(comun)`, que también usa el panel, donde no cambia nada. Comprobado el 2026-12-16 con la imagen del compose: el Caddyfile es válido, esa ruta sale sin comprimir y las demás, comprimidas.

### D7. El guion de la página

`order-live.ts` se reescribe: lee la página y decide cada cuánto. La conexión vive aparte, en `scripts/live-connection.ts`, con `EventSource`. Los dos reciben un entorno falso en las pruebas. `EventSource` no dice qué código HTTP falló, así que todos los errores se tratan igual. El guion cierra siempre la conexión anterior antes de abrir otra: nunca hay dos por pestaña, y el reintento propio del navegador no llega a actuar. La dirección de la conexión la escribe el servidor en `data-live-url`.

| Situación | Qué hace |
|---|---|
| Al cargar, con la pestaña visible y sin estado final | Abre la conexión y lee cada 10 s |
| `ready` | Lee una vez y pasa a leer cada 60 s |
| `changed` | Lee; si ya estaba leyendo, lee otra vez al terminar |
| `ping` | Nada más: cuenta como señal, igual que `ready` y `changed` |
| Se cierra una conexión que dio `ready` y llevaba 60 s o más | Abre otra a los 0 a 5 s, al azar, sin cambiar el ritmo de lectura. Es lo normal cada 30 minutos |
| No abre, se cierra antes de eso, o pasan 60 s sin señales | La cierra, lee cada 10 s y abre otra a los 30 s más 0 a 5 s al azar |
| Pestaña oculta | Cierra la conexión y apaga los temporizadores |
| Vuelta a la pestaña | Lee enseguida y abre la conexión |
| La lectura falla | Conserva lo que muestra, dice «Sin conexión. Seguimos intentando» y sigue el ciclo |
| La lectura da 404 | Conserva lo que muestra, cierra todo y deja «Actualizar estado» |
| Estado final | Cierra todo y quita el texto de actualización |

- **El texto depende de la lectura, no de la conexión en vivo.** Si la conexión falla pero la lectura funciona, la página sí se actualiza sola.
- **El servidor decide qué es final** y lo escribe en `data-final`. Se borra `OPEN_STATUSES`, que hoy está repetido en el guion y en `order-status.ts`.
- La modalidad entra en un bloque `data-live`.
- **Consumo:** con la conexión, una lectura por minuto; sin ella, seis. El límite de 120 por minuto alcanza para unas 20 páginas sin conexión detrás de una misma IP.

### D8. El código de enlace

`orders.link_code varchar(10)`, obligatorio y único, con las 32 cifras y letras que ya usa el código de carrito.

- **Por qué 10.** Son 50 bits. Con 10.000 pedidos y 240 intentos por minuto (dos rutas de 120), acertar uno al azar desde una IP toma cientos de años.
- **Cómo sale.** `orders/domain/value-objects/crockford.ts` exporta `ALPHABET`, `encodeBits(bytes, chars)` (toma los primeros `chars × 5` bits) y `normalize(raw)` (mayúsculas, `O` a `0`, `I` y `L` a `1`). `OrderLinkCode.generate()` usa `randomBytes(7)` y 10 caracteres. `CartCode` pasa a usarlos con sus 5 bytes y 8 caracteres, sin cambiar lo que da.
- **`OrderLinkCode.parse(raw)`** devuelve `null` si el texto no tiene la forma. La ruta no distingue ese caso de un pedido que no existe.
- **Dónde nace.** `Order.place` lo recibe ya generado, como los ids.
- **Choque.** Lo rechaza el índice único y la clienta reintenta. No se escribe un reintento para algo que no va a pasar.
- **Lectura.** `OrdersRepository` suma `findIdByLinkCode(code: OrderLinkCode): Promise<string | null>`, con casos en `orders-repository.contract.ts`.
- **Quién lo ve.** La vista pública y la lista de la cuenta. `toOrderResponse` lo quita de las respuestas del personal, que no cambian. El agente de ventas tampoco lo recibe: `ChatOrderResult` pasa a ser `Omit<PublicOrderResult, 'id' | 'linkCode' | 'lines'>`. Sin ese cambio no compila, y agregar el campo ahí sería la corrección equivocada.
- **Todos los orígenes lo tienen**, pero solo los `WEB` se ven por él, como hoy por id.

### D9. Una sola dirección: `/pedido/<código de enlace o id>`

La misma página acepta los dos. No hay una ruta `/v/…` con redirección: `/pedido/7K3M9QX2AB` ya es corta y se entiende.

La tienda usa el código de enlace en todo lo que muestra: destino al confirmar, mensaje y «Mis pedidos». Hay una excepción: el enlace al último pedido del carrito vacío usa el id, que es lo que guarda la cookie. Los enlaces con id ya mandados siguen abriendo.

El enlace del mensaje sale de `siteOrigin`, no del `Host` de la petición.

### D10. La cookie conserva su nombre y recuerda la fecha de cada pedido

`ultimo_pedido` pasa a guardar `<id>~<segundos>` por pedido, separados por punto. Los segundos son los de Unix (UTC) del momento en que la tienda recibió el pedido. Van el más nuevo primero, hasta 20 (menos de 1.000 bytes). La cookie dura 30 días desde el último pedido.

- **30 días por pedido, no por cookie.** Al leerla se descartan los de más de 30 días; si no, cada compra renovaría a los anteriores y la política de privacidad diría algo falso. Hoy son 7 días y un pedido.
- **Id repetido.** Un reintento con la misma clave devuelve el mismo pedido: `addRecent` lo deja en su lugar y con su fecha.
- **Valor anterior.** Un id sin fecha vale y toma la fecha de hoy al reescribirse. Lo que no es un uuid se descarta.
- **Reclamo.** Corre al crear la cuenta y en cada entrada, como hoy, con todos a la vez. Uno que falla no frena a los demás. No hace falta una ruta nueva para listas.
- **Los reclamados se quedan en la cookie.** Otra cuenta no puede llevárselos, porque la API solo enlaza pedidos sin cuenta, y el carrito vacío los usa para su enlace. «Cerrar sesión» la borra.
- Vive en `apps/shop/src/lib/recent-orders.ts` (`readRecent`, `addRecent`, `RECENT_COOKIE`); la usan `checkout-post.ts`, `finish-sign-in.ts`, `carrito.astro` y `cuenta/salir.astro`. Se borran `LAST_ORDER` y `LAST_ORDER_COOKIE`.
- **Alternativas.** Una cookie nueva: dejaría dos a la vez y perdería el pedido recordado. Guardarlo en el servidor: pide una identidad de navegador que hoy no existe.

### D11. «Agregar a mi cuenta»

`OrderAccountLinksPort` suma `linkStateOf(orderId, accountId): Promise<'MINE' | 'AVAILABLE' | 'NONE'>`, con casos en `order-account-links.contract.ts`. Lo usa `GetOrderAccountLinkUseCase` detrás de `GET /customer/orders/:id/account-link`, que responde `{ link }` (`OrderAccountLinkResult`), con `no-store`, y 401 sin sesión.

- **Con un botón, nunca solo.** Quien recibe un enlace reenviado se llevaría el pedido con solo abrirlo.
- `NONE` junta «es de otra cuenta», «no existe» y «no es de la web», para no contar nada de nadie.
- **La página lee primero el pedido y después pregunta** con su `id`, porque la dirección puede traer el código de enlace. Si la consulta falla, la página sale sin el bloque.
- El botón es un formulario `POST` a la misma página: lee el pedido, lo reclama con `claimOrder` y vuelve con 303. Funciona sin JavaScript y lo protege la revisión de origen que ya existe.
- **Después del 303:** si entró, la página ya dice «Este pedido está en tu cuenta». Si no, vuelve con `?aviso=pedido-no-agregado` («No pudimos agregar este pedido»), en `account-notices.ts`. Con la sesión vencida, va a entrar y vuelve, como las páginas de cuenta; el pedido no se agrega hasta que toque el botón otra vez.

### D12. El color de la foto

`product_photos.color varchar(30)`, nulo = todos los colores.

- **Por texto y no por variante.** Una foto vale para todas las tallas de un color; enlazarla a una variante obligaría a repetirla por talla.
- **Mismo color:** iguales sin distinguir mayúsculas ni espacios al borde. Las tildes sí cuentan. Hace falta porque un producto puede tener «Negro» en una talla y «negro» en otra.
- **Función:** `sameColor(a: string | null, b: string | null): boolean`, en `catalog/domain/same-color.ts`. Dos nulos no son el mismo color.
- `PhotoRef` no cambia. `ProductPhotos` pasa a guardar `ProductPhoto`, un objeto de valor nuevo en el mismo archivo: `ProductPhoto.of(mediaId: string, color: string | null = null)`. `ids`, el tope de 8 y los repetidos siguen igual; `refs` y `main` dan `ProductPhoto`. `Product.setPhotos` busca cada color entre sus variantes (primero idéntico, después el mismo color), guarda la escritura de la variante y, si no está, lanza `FieldValidationError` en `photos.<posición>.color` con «Ese color no es de este producto». `Product.changeVariant` pasa las fotos al color nuevo cuando ninguna variante conserva el anterior; si queda una del mismo color con otra escritura, la foto toma esa escritura.
- **Contrato.** `PUT /catalog/products/:id/photos` recibe `{ photos: [{ mediaId, color? }] }` y el producto responde `photos: [{ mediaId, color }]`. La forma anterior da 400. La usan el panel (`ProductPhotos.tsx`), `scripts/lib/seed-photos.mjs`, el script privado, `apps/shop/e2e/support/catalog.ts` y dos pruebas de la API (`product-photos` y `public-catalog`). Todos cambian en este PR.
- **Qué foto se elige para un color:** 1) la primera publicada del mismo color; 2) la primera sin color; 3) la primera publicada.
- **Dónde vive esa regla.** En la API, `photoForColor` en `orders/application/support/photo-for-color.ts`: `SqlLineDescriptions` trae las fotos publicadas de cada producto en orden y elige con ella, igual que el falso. En la tienda, que es otro proyecto, `photoForColor` en `apps/shop/src/lib/color-photo.ts`, para el carrito. Las dos pruebas usan la misma tabla de casos:

| Fotos en orden | Color pedido | Elegida |
|---|---|---|
| Negro, Beige | beige | 2.ª |
| Negro, Beige | «beige » (con un espacio) | 2.ª |
| Negro, Beige, Beige | Beige | 2.ª |
| Negro, sin color | Rojo | 2.ª |
| Negro, Beige | Rojo | 1.ª |
| Café, Cafe | Cafe | 2.ª |
| Negro, sin color | ninguno | 2.ª |
| ninguna | Negro | ninguna |

- **Galería:** si ninguna foto tiene el color elegido, no se mueve (D13); no usa los pasos 2 y 3.
- **Listado filtrado por color:** la primera foto con `colorFamily(foto.color)` entre las familias pedidas; si no hay, la principal.

### D13. La galería se mueve, no se vuelve a pintar

El servidor pone primero todas las fotos del color de la URL y después el resto, cada grupo en su orden (`colorFirst`, en `color-photo.ts`); eso basta sin JavaScript. Con JavaScript, `picker.ts` emite `color-chosen` en `document`, con el color en `detail`, y `gallery.ts` va a la primera foto con ese `data-color`. El texto de la posición lleva el color en minúsculas, como el mensaje de WhatsApp.

**Alternativa.** Reemplazar el HTML de la galería con cada color: parpadea y vuelve a cargar imágenes.

### D14. La tarjeta no cambia de precio

La tarjeta sigue abriendo la variante más barata. Solo cuando varias cuestan lo mismo prefiere la del color de su foto. Preferir siempre ese color mostraría un precio mayor que el que ordena la lista.

### Consideraciones de UX

- **Quién y dónde:** la clienta, en su teléfono, con datos móviles que se cortan y saltando entre WhatsApp y la tienda. Por eso la página se pone al día al volver a la pestaña.
- **Hick:** la página del pedido tiene una acción principal («Pagar por WhatsApp»). «Agregar a mi cuenta» es secundaria y va después. En el editor de fotos, cada foto suma una lista, con un valor ya elegido.
- **Fitts:** los controles nuevos miden 44 px o más, con 8 px entre vecinos. En el editor a 360 px la lista de color va debajo del nombre, a lo ancho.
- **Final claro:** al entregarse, la página lo dice y desaparece el texto de actualización.
- **Lectores de pantalla:** solo se anuncia el bloque de estado, que ya es `role="status"`. El texto «se actualiza sola» no se anuncia.
- **Movimiento:** la galería respeta «menos movimiento».

## Risks / Trade-offs

- [Un proxy junta los avisos y llegan tarde] → Caddy deja de comprimir esa ruta y se prueba con el stack de producción real. La demo, con Traefik, se comprueba al publicarla. Si fallara, la página lee cada 10 s.
- [La API se cae entre guardar y avisar] → la conexión también se corta, y al volver la página lee el pedido.
- [Alguien junta pedidos propios para llenar las conexiones] → tope de 20 por IP y vida de 30 minutos. Las que no entran leen cada 10 s.
- [Quien tiene el enlace ve el pedido] → ya es así; la vista no lleva nombre, teléfono ni dirección, y la política de privacidad ahora lo dice.
- [Otra persona con el enlace agrega el pedido a su cuenta] → lo aceptó el dueño: la clienta lo sigue viendo por su enlace y no hay función para devolverlo. Un caso real se corrige a mano en la base.
- [Dos pedidos confirmados a la vez en dos pestañas se pisan la cookie] → ya pasa hoy. El que falte se suma con «Agregar a mi cuenta» desde su enlace.
- [En un teléfono compartido, quien entra a su cuenta se lleva los pedidos sin cuenta de ese navegador] → lo aceptó el dueño: el reclamo corre en cada entrada. «Cerrar sesión» olvida los pedidos y `/privacidad` lo explica.
- [El código de enlace quedaría en un registro de accesos] → hoy ni Caddy ni la tienda guardan uno. Si se activa, debe recortar `/pedido/…`.
- [Las fotos quedan sin color hasta que se cargue el dato] → sin color todo se ve como hoy.

## Migration Plan

1. `1795500000001-AddOrderLinkCode`: agrega la columna nula; da a cada pedido un código con `randomBytes` de `node:crypto`, en tandas, sin importar código del proyecto; la vuelve obligatoria; y suma `UQ_orders_link_code` y `CK_orders_link_code CHECK (link_code ~ '^[0-9A-HJKMNP-TV-Z]{10}$')`.
2. `1795500000002-AddPhotoColor`: agrega `color`, nulo, con `CK_product_photos_color CHECK (color <> '')`.
3. API, tienda y panel se publican juntos. En la demo, las migraciones corren al arrancar la API; en producción, en un paso aparte de `deploy/install.sh`.
4. Entre la migración y el arranque de la API nueva, una API anterior que siga atendiendo no puede crear pedidos: la clienta ve «No pudimos confirmar tu pedido» y reintenta con la misma clave. Se acepta: son segundos, y producción todavía no recibe clientas.
5. Después de publicar, el script privado carga el color de las fotos: primero en el stack local; en la demo, cuando el dueño lo diga, porque pide su contraseña.

**Volver atrás:** las dos migraciones tienen `down`. Se pierden los códigos de enlace (los enlaces cortos ya mandados dejan de abrir; los de id siguen) y los colores de las fotos.

## Open Questions

- **Cierre de la API en Docker.** `main.ts` no llama a `enableShutdownHooks()` y, como proceso principal del contenedor, no atiende la orden de parar: Docker la corta a los 10 s. Es anterior a este change y no lo frena: la página se reconecta sola. Se decide aparte.
