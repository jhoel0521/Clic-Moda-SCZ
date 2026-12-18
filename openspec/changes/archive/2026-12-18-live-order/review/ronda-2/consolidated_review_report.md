# Revisión EGM consolidada: `live-order`, ronda 2

**Plan revisado:** `openspec/changes/live-order/` en el commit `e6de71d` (`proposal.md`, `design.md`, `tasks.md` y los 13 deltas de `specs/*/spec.md`).
**Fecha:** 2026-12-16. Fueron 9 revisores en Sonnet, lanzados a la vez, y un consolidador.
**Regla:** antes de aceptar un bloqueante o un mayor, lo comprobé yo en el código o en el texto. Lo que solo se sabe corriendo algo dice «no comprobado». No corrí pruebas, builds, Caddy ni el navegador.

## Estado de los revisores

| # | Revisor | Foco | Estado | Qué leyó |
|---|---|---|---|---|
| 1 | `egm-codebase-details` | El plan contra el código | completado | Los 16 archivos del change enteros. Mucho código: Nest (`sse-stream.js`, `router-response-controller.js`), Astro (`node.js`, `serve-app.js`), el guard, el filtro y las pruebas citadas |
| 2 | `egm-codebase-details` | Cierre de la ronda 1 y contradicciones nuevas | completado | Los 16 archivos enteros, el informe de la ronda 1 y `resolucion.md`. Partes del código para comprobar |
| 3 | `egm-design` | Arquitectura, seguridad, privacidad y concurrencia | completado | Los 16 archivos enteros. Código de Nest, Astro, Caddy, la cookie y el reclamo |
| 4 | `egm-implementation-readiness` | Si se puede construir en orden | completado | Los 16 archivos enteros. Código por partes, sobre todo pruebas y ayudas de e2e |
| 5 | `egm-comprehension` | Lectura ingenua | completado | Los 16 archivos enteros. Sin código |
| 6 | `egm-structural` | Estructura de requisitos y escenarios | completado | Los 16 archivos enteros. Los specs vigentes que se modifican, por partes. Sin código |
| 7 | `egm-style` | Redacción | completado | Los 16 archivos enteros. Sin código |
| 8 | `egm-zoom-out` | Alcance y simplicidad | completado | Los 16 archivos enteros y `ROADMAP.md`. Casi nada de código (dos búsquedas) |
| 9 | `egm-inventive-catalyst` | Contradicciones y alternativas | completado | Los 16 archivos enteros. Poco código |

Ningún revisor falló. Esta vez los 9 leyeron enteros `proposal.md`, `design.md`, `tasks.md` y los 13 specs. Los revisores 5, 6 y 7 no abrieron código, y el 8 casi nada; sus hallazgos sobre el código los comprobé yo.

## Conteo (sin duplicados ni descartados)

| Severidad | Cantidad |
|---|---|
| Bloqueante | 0 |
| Mayor | 5 |
| Menor | 16 |
| Descartados | 10 |

De dónde viene cada hallazgo (cada uno está en un solo grupo):
- **De la ronda 1, que siguen abiertos:**
  - LO2-02 (LO-15). La vida de 30 minutos que agregó la corrección de LO-09 choca con los 5 s.
  - LO2-03 (LO-28).
  - LO2-04 (LO-25).
  - LO2-10 (LO-17).
  - LO2-11 (LO-24).
  - LO2-13 (LO-33).
- **De la corrección de la ronda 1:**
  - LO2-05. La 4.6 salió de partir la antigua 4.4. La 2.7 y la 4.2 crecieron con lo que sumaron LO-03, LO-11 y LO-12.
  - LO2-06 (el `cancel()` de D6).
  - LO2-08 (`addRecent` de D10).
- **Que la ronda 1 no vio:** LO2-01, LO2-07, LO2-09, LO2-12, LO2-14 a LO2-21.

## Respuestas a las 8 dudas

1. **¿El navegador entrega un evento con `data` vacío tal como lo escribe Nest 12.4.2?** Solo si `data` es el texto vacío `''`.
   - `formatMessage` (`services/api/node_modules/@nestjs/core/router/sse-stream.js:22-30`) escribe la línea `data:` solo si `!isNil(message.data)`.
   - Con `''`, `serializeSseLines` devuelve `data: \n`. El buffer del navegador queda en `"\n"`, que no está vacío, y el evento se dispara con `data === ''`.
   - Con `data` omitido o `undefined`, Nest no escribe la línea. El estándar HTML descarta el evento sin dispararlo.
   - El tipo no lo impide: `MessageEvent.data` es opcional (`@nestjs/common/interfaces/http/message-event.interface.d.ts:2`). Un `ping` escrito como comentario tampoco llega a `EventSource`.
   - Por eso «con `data` vacío» no alcanza: hay que escribir `data: ''` y probarlo con los bytes reales (LO2-01). El navegador no lo comprobé corriendo nada; me baso en el estándar.

2. **¿`@SseSignal` se aborta en todos los finales de D4, y el lugar se suelta siempre?** Sí, en la API.
   - La señal se crea antes del handler (`router-execution-context.js:74-80`). Nest no espera al handler `async`: llama a `sse()` con la promesa (`:90`), y `sse()` registra el `close` enseguida.
   - `finalize()` (`router-response-controller.js:208`) aborta la señal en el corte (`onClose`), el error (`fail`), el fin del flujo (`complete`, que incluye la vida de 30 minutos), el rechazo del handler (404 o 503) y la respuesta ya cerrada.
   - Si la clienta corta mientras se busca el pedido, la señal llega abortada. `.then` ve `settled` y no se suscribe. Como D4 revisa `signal.aborted` antes de `watch`, no se toma lugar.
   - Si corta entre `watch` y la suscripción, el lugar se suelta solo si `liveStream` escucha el `abort` al llamarla, que es lo que dicen D5 y la tarea 1.2.
   - En la tienda queda un hueco: ver la duda 3 y LO2-06.

3. **¿El adaptador de Node de Astro llama a `cancel()` al cerrar la pestaña? ¿Conoce la IP?**
   - Sí, una vez que la respuesta ya empezó. `writeResponse` (`apps/shop/node_modules/astro/dist/core/app/node.js:198-205`, astro 7.4.8, que usa `@astrojs/node` 11.1.11 en `serve-app.js:114`) registra `destination.on('close', () => reader.cancel())`.
   - Ese registro ocurre después de que la ruta devuelve su `Response`. Si la clienta corta mientras la tienda espera las cabeceras de la API (hasta 8 s), `close` ya pasó y `cancel()` no se llama nunca. El `fetch` sigue y el lugar queda ocupado hasta 30 minutos (LO2-06).
   - Astro sí aborta `request.signal` al cerrarse el socket (`wireAbortController`, `node.js:119-153`). La tienda puede usarlo.
   - La IP sí la conoce: `middleware.ts:21` pone `locals.clientIp` en toda ruta, también en un endpoint `.ts`, con el último valor de `X-Forwarded-For`.

4. **¿Afecta el límite de 6 conexiones por dominio de HTTP/1.1?** No, en producción ni en la demo.
   - Caddy sirve HTTPS con HTTP/2 y HTTP/3 por defecto, y el `Caddyfile` no lo desactiva. Cada pestaña es un flujo dentro de una sola conexión.
   - El tramo de Caddy a la tienda va en HTTP/1.1, pero ahí no rige el límite del navegador.
   - Además, D7 cierra la conexión de toda pestaña oculta.
   - Solo en desarrollo, por `http://` directo, con 6 ventanas visibles al mismo tiempo, la séptima esperaría. No es un hallazgo.

5. **¿La regla de Caddy de D6 funciona en el `(comun)` real?** Sí, según la sintaxis; `caddy validate` no lo corrí.
   - `(comun)` (`deploy/Caddyfile:6-12`) lo importan la tienda (línea 15) y el panel (línea 24).
   - Un matcher con nombre dentro de un snippet se define de nuevo en cada sitio que lo importa, sin choque de nombres.
   - El panel no tiene la ruta `/pedido/…/vivo`, así que sigue comprimiendo todo como hoy.
   - `encode @comprimible zstd gzip` acepta el matcher.

6. **¿La tabla de D7 cubre todos los casos sin contradecir `shop-checkout`?** Sí cubre los casos, con una contradicción de plazo.
   - Un 404, 429 o 503 de la ruta de avisos cae en «Error de la conexión», porque `EventSource` no da el código. Eso coincide con «Live connection unavailable».
   - Un 404 de avisos con la lectura en 200 no puede pasar, porque las dos usan la regla «`WEB` y existe».
   - El 404 de la lectura coincide con «Order erased meanwhile» y con el requisito del texto: `pedido/[id].astro:29` da 404 solo si la API dice 404, y cualquier otra falla cae en «La lectura falla».
   - La contradicción: `shop-checkout/spec.md:52` promete 5 s «con JavaScript», pero la fila «Error de la conexión» también se aplica al cierre normal de los 30 minutos y deja de 30 a 35 s leyendo cada 10 s (LO2-02).
   - Falta además decir cómo arma el guion la URL de `/vivo` (LO2-17).

7. **¿Algún escenario citado que ninguna tarea construye de verdad?** Sí, cinco (LO2-04):
   - LK «Lowercase link» y «Readable code is not a link»: la 2.1 solo prueba `parse`, y el resultado HTTP lo construye la 2.5, que no los cita.
   - WC «Line photo»: la 3.5 lo cita, pero ninguna prueba suya lee la vista pública.
   - SK «Order added from another site»: `order-page.test.ts:40` usa `AstroContainer.renderToResponse`, que no pasa por `checkOrigin`.
   - LU «Connection reaches its age limit»: nadie prueba la mitad de la página.
   - LK «Same order repeated»: la prueba queda sin definir.

   Además, las e2e de la tienda dejarían de sembrar fotos sin dar error (LO2-03).

8. **¿La cookie con fechas puede perder o revivir un pedido?** Casi no. Solo usa el reloj del servidor de la tienda. «Cerrar sesión» la borra (`cuenta/salir.astro:18`), y el reclamo es un `UPDATE` condicional atómico (`sql-order-account-links.ts:8-10`). Quedan tres casos menores (LO2-08 y LO2-09):
   - Un reintento con la misma `Idempotency-Key` duplica la entrada si `addRecent` no deduplica. La clave vive solo en el borrador de la página (`checkout-post.ts:70` y `:155`), así que la fecha se corre segundos y no días: no revive el pedido.
   - Dos pedidos confirmados a la vez desde dos pestañas se pisan la cookie, como hoy.
   - La unidad de `<segundos>` no está escrita.

## Cierre de la ronda 1

| LO | Estado | Nota |
|---|---|---|
| LO-01 | resuelto | Ya no se usa `pg`. |
| LO-02 | resuelto | Comprobado en el código de Nest (duda 2). |
| LO-03 | resuelto | Contadores separados; `normalizeIp` exportado en throttler 6.7.1. |
| LO-04 | resuelto | Ya no hay conexión que escucha. |
| LO-05 | resuelto | `randomBytes(7)`, `varchar(10)` y CHECK fijados. |
| LO-06 | resuelto | `EventSource` y reintento de 30 a 35 s. |
| LO-07 | resuelto | La parte declinada se sostiene: la API solo enlaza pedidos sin cuenta. |
| LO-08 | resuelto | Pasó a Open Questions. |
| LO-09 | resuelto | Su vida de 30 minutos produce LO2-02. |
| LO-10 | resuelto | Las 8 inserciones contadas; `$23` es correcto. |
| LO-11 | resuelto | |
| LO-12 | resuelto | |
| LO-13 | resuelto | Las cinco tareas nombradas se partieron, pero de ahí salieron otras grandes (LO2-05). |
| LO-14 | resuelto | Quedan nombres sueltos menores (LO2-17). |
| LO-15 | a medias | Los 5 s se escribieron, pero chocan con el modo sin conexión y con el cierre de los 30 minutos (LO2-02). |
| LO-16 | resuelto | |
| LO-17 | a medias | La regla completa (espacios, tildes) está solo en D12; los specs dicen menos (LO2-10). |
| LO-18 | resuelto | El `cancel()` tiene un hueco nuevo (LO2-06). |
| LO-19 | resuelto | |
| LO-20 | resuelto | |
| LO-21 | declinado | El motivo se sostiene: es decisión del dueño. |
| LO-22 | resuelto | Faltan términos (LO2-19). |
| LO-23 | resuelto | |
| LO-24 | a medias | Quedan `/pedido/<id>` en `shop-checkout/spec.md:111` y `production-deployment/spec.md:6` (LO2-11). El motivo para dejar «Older order page» se sostiene. |
| LO-25 | a medias | Cinco escenarios citados sin una prueba que los demuestre (LO2-04). |
| LO-26 | resuelto | |
| LO-27 | resuelto | |
| LO-28 | a medias | «Old request shape» existe, pero D12 y el proposal dicen mal quién usa la forma vieja (LO2-03). |
| LO-29 | resuelto | |
| LO-30 | resuelto | |
| LO-31 | resuelto | |
| LO-32 | resuelto | |
| LO-33 | a medias | La demo queda para después del PR, y `production-deployment` la exige (LO2-13). |
| LO-34 | resuelto | |
| LO-35 | resuelto | |
| LO-36 | a medias, aceptable | El texto vigente copiado en los MODIFIED no se reescribió, como dice `resolucion.md`. |

Los tres declinados de `resolucion.md` (LO-21; mover «Older order page» de LO-24; quitar los reclamados de la cookie, de LO-07) se sostienen.

## Hallazgos

### Mayores

#### LO2-01. No está fijado que cada mensaje lleve `data: ''`, y si falta el navegador descarta todos los avisos
- **Revisores:** 1, 2 y 3, y comprobación mía.
- **Dónde:** `design.md:84` (D2), `tasks.md:21-23` (1.2) y `tasks.md:56-59` (2.7).
- **Evidencia:** duda 1. `sse-stream.js:29` escribe la línea `data:` solo si `data` no es nulo, y `MessageEvent.data` es opcional.
- **Consecuencia:** `{ type: 'ready' }` compila. Pasa el contrato, pasa «Content of the notice» y pasa la prueba del guion con un `EventSource` falso. Pero en el navegador no llega ni `ready`, ni `changed`, ni `ping`. La página cae en «60 s sin señales» y lee cada 10 s, que es justo lo que el change quiere evitar. Solo lo descubre la 8.1, al final.
- **Corrección:**
  - En D2, cambiar «con `data` vacío» por: «Cada mensaje es exactamente `{ type, data: '' }`, también `ping`; nunca un comentario ni un mensaje sin `data`: el navegador descarta un evento sin línea `data:`».
  - En 1.2, sumar a «Comprueba»: «`live-stream.spec.ts` comprueba que cada mensaje emitido tiene `data === ''`».
  - En 2.7, sumar: «el texto que llega por la conexión real cumple `/^event: (ready|changed|ping)\nid: \d+\ndata: \n\n/m` en cada mensaje».

#### LO2-02. El cierre normal de los 30 minutos se trata como una falla y rompe la promesa de 5 s
- **Revisores:** 9, 3 y 7.
- **Viene de:** la corrección de la ronda 1. LO-09 agregó la vida de 30 minutos y LO-15 escribió los 5 s.
- **Dónde:** `design.md:171` (D7, fila «Error de la conexión»), `specs/shop-checkout/spec.md:52` y `specs/live-updates/spec.md:65-67`.
- **Evidencia:**
  - La API cierra el flujo a los 30 minutos (`complete`). `EventSource` lo ve como un error.
  - D7 no distingue ese cierre de una caída: lee cada 10 s y reabre a los 30 a 35 s.
  - Cada media hora, cada página pasa de 30 a 35 s en el modo de respaldo, donde un cambio tarda hasta 10 s más la lectura.
  - `shop-checkout/spec.md:52` promete 5 s «con JavaScript y la pestaña visible», sin excepción. Esa misma línea pide leer cada 10 s sin conexión, que tampoco cumple los 5 s.
- **Consecuencia:** el requisito no se cumple y es contradictorio. Una prueba de la 8.1 que mida 5 s puede fallar de vez en cuando.
- **Corrección:** las dos partes.
  - **(a) Obligatoria.** Reescribir `shop-checkout/spec.md:52`: «Con JavaScript y la pestaña visible, mientras la conexión en vivo esté abierta, la página SHALL mostrar un cambio de estado, de paso de entrega o de modalidad en 5 segundos o menos, y la hora del apartado o el estado de una línea en 60, sin recargar ni mover el foco, hasta que el pedido esté entregado, `CANCELLED` o `REJECTED`. Sin conexión en vivo MUST leerlo cada 10 segundos.» El resto de la línea queda igual.
  - **(b) Recomendada.** Agregar a la tabla de D7 la fila «La conexión se cierra después de haber recibido `ready` y de durar al menos 60 s → abre otra a los 0 a 5 s al azar, sin pasar por la lectura cada 10 s». Sumar el caso a la 4.6 y citar ahí LU «Connection reaches its age limit», que también cierra una parte de LO2-04.

#### LO2-03. Hay usuarios de la forma vieja de fotos que el plan no nombra, y las e2e de la tienda dejarían de sembrar fotos sin dar error
- **Revisor:** 4, y comprobación mía.
- **Dónde:** `design.md:232` (D12, «solo la usan el panel, `scripts/lib/seed-photos.mjs` y el script privado») y `proposal.md:19`. Tareas 3.3, 3.4 y 8.3.
- **Evidencia:** un `grep` de `mediaIds` fuera de `node_modules` y `dist` encuentra, además de lo que nombra el plan:
  - `apps/shop/e2e/support/catalog.ts:94`: `await api.put(..., { data: { mediaIds: [mediaId] } })` y no revisa la respuesta.
  - `services/api/test/catalog/public-catalog.e2e-spec.ts:364` y `:407`.

  Además, `createProduct` (`catalog.ts:85`) crea una sola variante «Negro» y la sesión sube un solo `mediaId`. La 8.3 pide «un producto de dos colores y una foto de cada uno», y ninguna tarea dice cómo sembrarlo.
- **Consecuencia:** con la forma nueva, la API responde 400. Los productos de `seedCatalog` quedan sin foto sin ningún aviso, y las e2e de la tienda que ya existen fallan en 8.4 por una causa que no se ve. Quien haga la 8.3 tendría que inventar el sembrado.
- **Corrección:**
  - En D12 y en `proposal.md:19`, nombrar a todos los usuarios: «el panel, `scripts/lib/seed-photos.mjs`, el script privado, `apps/shop/e2e/support/catalog.ts` y `services/api/test/catalog/public-catalog.e2e-spec.ts`».
  - En 3.4, sumar: «cambia los dos cuerpos `mediaIds` de `test/catalog/public-catalog.e2e-spec.ts` a `photos`».
  - Agregar al carril de la tienda una tarea 5.3, que no depende de la API porque usa la forma del contrato: «Modifica `apps/shop/e2e/support/catalog.ts`. `createProduct` manda `{ photos: [{ mediaId, color }] }` y falla si la respuesta no es 2xx. Suma una opción para crear un producto con variantes de dos colores y una foto de cada uno, que usa la 8.3».

#### LO2-04. Cinco escenarios se citan pero ninguna prueba los demuestra
- **Revisores:** 4 y 2, y comprobación mía.
- **Viene de:** LO-25, que quedó a medias.
- **Dónde y corrección:**
  - LK «Lowercase link» y «Readable code is not a link» (`tasks.md:30`). La 2.1 solo prueba `OrderLinkCode.parse`, y el spec pide el resultado HTTP. **Corrección:** sumarlos al «Comprueba» de la 2.5, en `public-orders-api.e2e-spec.ts`: el código en minúsculas devuelve el mismo pedido, y `A-0012` y `A0012` dan 404 `ORDER_NOT_FOUND`.
  - WC «Line photo» (`tasks.md:90`). Lo cita la 3.5, pero sus pruebas no leen `GET /public/orders/:id`. **Corrección:** sumar `test/orders/public-orders-api.e2e-spec.ts` a la 3.5, con un pedido de color «Beige» y una foto «Beige» que no es la principal.
  - SK «Order added from another site» (`tasks.md:126`). `order-page.test.ts:40` usa `AstroContainer.renderToResponse`, que no pasa por `security.checkOrigin` (`astro.config.mjs:13`), así que el 403 no puede ocurrir ahí. **Corrección:** quitarlo de la lista de `order-page.test.ts` en la 4.8. En su lugar: «suma a `apps/shop/scripts/check-proxy.mjs` un `POST` a `/pedido/<id>` con `Sec-Fetch-Site: cross-site` y la cookie de sesión, que espera 403 y ninguna llamada de reclamo a la API, como `checkAccountCrossSite`».
  - LU «Connection reaches its age limit» (`tasks.md:23`). La 1.2 prueba la parte de la API; nadie prueba que «la página abre otra sola». **Corrección:** citarlo en la 4.6 junto con la fila nueva de LO2-02 (b).
  - LK «Same order repeated» (`tasks.md:40`). Se cita junto al contrato, sin decir la prueba. **Corrección:** «en `public-orders-api.e2e-spec.ts`, dos `POST /public/orders` con la misma `Idempotency-Key` traen el mismo `linkCode`».

#### LO2-05. Tres tareas siguen pasando de 2 horas
- **Revisores:** 4 y 6. La regla está en `openspec/config.yaml:67`.
- **Viene de:** la corrección de la ronda 1. La 4.6 salió de partir la antigua 4.4 (LO-13). La 2.7 (antes la 2.5) y la 4.2 crecieron con IPv6, el guard y los datos de prueba (LO-03, LO-11 y LO-12).
- **Dónde:**
  - `tasks.md:116-118`, la 4.6: reescribe todo el guion, con 12 escenarios, «nunca dos conexiones», reloj, azar y conexión falsos.
  - `tasks.md:98-102`, la 4.2: cuatro archivos de `lib`, `carrito.astro`, datos de 9 pruebas y la reescritura de una prueba, con 9 escenarios.
  - `tasks.md:56-59`, la 2.7: ruta, guard, e2e con conexiones reales y 8 escenarios, más IPv6 y la separación de rutas.
- **Consecuencia:** un subagente barato no las cierra en una sesión, o las cierra a medias. Es el tipo de retrabajo que la regla quiere evitar.
- **Corrección:**
  - 4.6 → **4.6a**: conexión y reintentos (`ready`, `changed`, `ping`, error, silencio, fin de vida y nunca dos conexiones). **4.6b**: pestaña y lectura (oculta, vuelta, lectura que falla, 404, estado final, texto de estado y foco).
  - 4.2 → **4.2a**: `orders.ts`, `checkout-post.ts`, `carrito.astro` y los `linkCode` de los datos de prueba, con SK «Reserved order», «Order without stock» y «Second order…». **4.2b**: `finish-sign-in.ts`, los uuid de las cookies de prueba y la reescritura de «Older order page», con los 4 escenarios SAP.
  - 2.7 → **2.7a**: el guard con `super.getTracker`, WC «IPv6 addresses of one network» y `route-separation`. **2.7b**: la ruta `@Sse` y `public-orders-live-api.e2e-spec.ts`.
  - La 3.5 la marcó un solo revisor; no la incluyo.

### Menores

#### LO2-06. Si la clienta corta antes de que lleguen las cabeceras, la tienda no corta su conexión con la API
- **Revisores:** 1 y 3, y comprobación mía (duda 3).
- **Viene de:** la corrección (D6).
- **Dónde:** `design.md:155-156` y `tasks.md:108-110`.
- **Consecuencia:** el lugar en los topes de 10 y 20 queda ocupado hasta 30 minutos. La ventana dura solo hasta que la API manda cabeceras (milisegundos normalmente, 8 s como máximo), por eso es menor. D6 afirma «Al cerrarse la pestaña, el adaptador de Astro llama a `cancel()`», y eso solo es cierto después de devolver la respuesta.
- **Corrección:**
  - En D6: «`proxyLive` recibe también `signal` (`Astro.request.signal`, que Astro aborta al cerrarse el socket) y la une al `AbortController` del fetch. Si la señal ya está abortada cuando llegan las cabeceras, cancela el cuerpo y responde sin él».
  - En 4.4, sumar el caso «señal abortada antes de las cabeceras → el servidor de prueba ve el corte».

#### LO2-07. La ruta de `docs/database.dbml` está mal, y su prueba no cubre `product_photos`
- **Revisores:** 1 y 7, y comprobación mía.
- **Dónde:** `tasks.md:5`, `:33` y `:76-77`.
- **Evidencia:** el archivo está en la raíz (`docs/database.dbml`), no en `services/api/docs/`. La prueba lo lee con `join(process.cwd(), '..', '..', 'docs', 'database.dbml')` (`test/docs/dbml.e2e-spec.ts:32`). Su lista `TABLES` (`:8-31`) no incluye `product_photos`, así que en la 3.2 no comprueba nada.
- **Corrección:**
  - En 2.2 y 3.2: «Modifica `docs/database.dbml` de la raíz del repositorio (`../../docs/database.dbml`)».
  - En 3.2: «suma `product_photos` a `TABLES` de `test/docs/dbml.e2e-spec.ts`».

#### LO2-08. `addRecent` no dice qué hace con un id repetido, y dos pestañas se pisan la cookie
- **Revisor:** 3, y comprobación mía.
- **Dónde:** `design.md:204-213` y `tasks.md:94-96`.
- **Evidencia:** «Reintentar» usa la misma clave (`checkout-post.ts:21` y `:70`), y la API devuelve el mismo pedido.
- **Corrección:**
  - En D10: «Si el id ya está, `addRecent` lo deja donde está y con su fecha». Sumar el caso a 4.1.
  - En Risks: «Dos pedidos confirmados a la vez en dos pestañas pueden pisarse la cookie; el que se pierde se recupera con “Agregar a mi cuenta”».

#### LO2-09. La unidad de `<segundos>` en la cookie no está escrita
- **Revisores:** 5 y 7.
- **Dónde:** `design.md:206`.
- **Corrección:** «`<id>~<segundos Unix, UTC, de cuando la tienda recibió el pedido>`».

#### LO2-10. La regla de «mismo color» está completa solo en D12
- **Revisores:** 2, 5 y 7.
- **Viene de:** LO-17, que quedó a medias.
- **Dónde:** `design.md:230`, frente a `specs/product-photos/spec.md:6` y `specs/order-desk/spec.md:6`.
- **Corrección:**
  - En los dos specs: «sin distinguir mayúsculas ni espacios al borde; las tildes cuentan».
  - En la tabla de D12, sumar la fila `Negro, Beige ` | `beige` | `2.ª`.

#### LO2-11. Quedan dos `/pedido/<id>` que deberían decir el código de enlace
- **Revisores:** 2 y 7.
- **Viene de:** LO-24, que quedó a medias.
- **Dónde:** `specs/shop-checkout/spec.md:111` y `specs/production-deployment/spec.md:6`.
- **Corrección:** `/pedido/<código de enlace o id>`, en las dos líneas.

#### LO2-12. La tarea 4.5 se puede leer como «el texto “se actualiza sola” es visible sin JavaScript»
- **Revisor:** 7.
- **Dónde:** `tasks.md:113`.
- **Corrección:** «el texto de actualización, que solo pone el guion, y el enlace “Actualizar estado”, que va en el HTML y se ve sin JavaScript».

#### LO2-13. `production-deployment` exige la demo, pero ninguna tarea la prueba antes del PR
- **Revisores:** 6 y 9.
- **Viene de:** LO-33, que quedó a medias.
- **Dónde:** `specs/production-deployment/spec.md:6` y `tasks.md:205`.
- **Corrección:** limitar el requisito a «en producción» y dejar la demo como comprobación del seguimiento, como ya dice `tasks.md:205`.

#### LO2-14. `live-updates` tiene un requisito que es de la página, y una promesa sin escenario
- **Revisor:** 6.
- **Dónde:** `specs/live-updates/spec.md:58-67` y `:36-37`.
- **Consecuencia:** «La página MUST volver a conectarse… y leer al recibir `ready`» es de la tienda y repite `shop-checkout`. Además, «sin dejar una conexión abierta» no tiene un THEN que lo compruebe.
- **Corrección:**
  - En `live-updates`, dejar «dura como máximo 30 minutos y `ready` llega primero». Mover la frase de la página a `shop-checkout`.
  - En «Order that cannot be watched», sumar el THEN «y la API no tiene ninguna conexión abierta de ese pedido».

#### LO2-15. Comportamientos decididos y probados que no tienen escenario
- **Revisor:** 6.
- **Dónde:**
  - D14 (`tasks.md:136`, el color de la foto cuesta más).
  - «Negro» y «negro» en un mismo producto (`tasks.md:73`).
  - La IP de la clienta reenviada en `X-Forwarded-For` (`tasks.md:110`).
  - La sesión vencida al agregar (`tasks.md:121`).
- **Consecuencia:** al archivar, `openspec/specs/` no registra esas reglas.
- **Corrección:** un escenario por caso: en `shop-catalog-pages`, `product-photos`, el requisito «The shop relays live notices» y «An order without an account is added from its page».

#### LO2-16. El requisito vigente de la lista sigue diciendo «foto principal»
- **Revisor:** 6, y comprobación mía.
- **Dónde:** `openspec/specs/shop-catalog-pages/spec.md:7-8` («The shop lists products with filters»). No está entre los MODIFIED, y `public-catalog` ahora cambia la foto con el filtro de color.
- **Corrección:** sumarlo a MODIFIED con «foto principal, o la del color filtrado». Otra opción: anotarlo en el Workflow follow-up.

#### LO2-17. Nombres y piezas que quedan sin fijar
- **Revisores:** 4 y 2.
- **Puntos y corrección:**
  - La constante de la cookie. Hoy hay `LAST_ORDER` (`finish-sign-in.ts:8`), `LAST_ORDER_COOKIE` (`checkout-post.ts:13`) y el texto suelto en `carrito.astro:85` y `salir.astro:18`. **Corrección:** en 4.2, «se borran las dos constantes y todos usan `RECENT_COOKIE`».
  - El resultado de `addOrder` en la 4.7. **Corrección:** `'ADDED' | 'NOT_ADDED' | 'SESSION_EXPIRED'`.
  - La función de `same-color.ts` en la 3.1. **Corrección:** `sameColor(a, b): boolean`.
  - La URL de la conexión en el guion. **Corrección:** en D7, «el guion abre `<location.pathname>/vivo`», o la ruta en un `data-` de la página.

#### LO2-18. Pasos de producción que un subagente no puede hacer
- **Revisor:** 4.
- **Dónde:** `tasks.md:161` y `:185-193`.
- **Evidencia:** la 7.1 manda correr `caddy validate`, pero `tasks.md:7` prohíbe correr cosas en las tareas. La 8.5 pide «el pedido de prueba del dueño», que solo existe en el stack local.
- **Corrección:**
  - 7.1: «`caddy validate` se corre en 8.5».
  - 8.5 y 8.6: «las hace el coordinador». En la 8.5, el pedido del dueño se busca con él, o se crea uno nuevo sin cuenta.

#### LO2-19. Términos con dos sentidos
- **Revisores:** 7 y 5.
- **Dónde:** `design.md:21-23` y `tasks.md:23`.
- **Evidencia y corrección:**
  - «Aviso» es el mensaje en vivo y también `?aviso=`. «Señal» es `ready`/`ping` y también el `AbortSignal`. «Leer» es el HTML de la página y también la lectura de la API. **Corrección:** en Términos: «Mensaje: `ready`, `changed` o `ping`, sin datos. Aviso: el `changed`. Señal: cualquiera de los tres». En la 1.2, «el `AbortSignal` ya cortado». En «Leer», agregar «cada lectura de la página gasta una lectura de la API».
  - `colorFirst` puede mover la primera foto del color o todas. **Corrección:** «todas las de ese color van primero, cada grupo en su orden».
  - `/64` solo se dice para la lectura. **Corrección:** en `live-updates/spec.md:70`, agregar «(IPv6 /64 cuenta como una IP)».
  - `photos.0.color` empieza en 0. **Corrección:** en la 6.1, «se muestra como “Foto 1”».
  - En D6:158, «salen iguales» se puede leer como «los tres iguales entre sí». **Corrección:** «salen con el mismo código que dio la API».

#### LO2-20. «El chat la usa sin cambiarla» promete más de lo que se puede saber hoy
- **Revisor:** 8.
- **Dónde:** `design.md:62`, `proposal.md:7` y `tasks.md:66`.
- **Evidencia:** la bandeja de la parte 3 necesitará una ruta con sesión del equipo, un tema que agrupe conversaciones y sus propios topes. Con 20 por IP, tres personas del showroom con varias pestañas ya chocan.
- **Corrección:**
  - En Goals: «una pieza de avisos por tema que el chat reutilice; la parte 3 suma su ruta, su tema y sus topes».
  - En la 2.9, quitar «cómo lo usará el chat» y poner «qué tendrá que agregar el chat».

#### LO2-21. El proposal presenta como nuevo algo que ya existe
- **Revisor:** 5.
- **Dónde:** `proposal.md:15`. Hoy ya se reclama en cada entrada (`design.md:53`); lo nuevo es que se reclaman todos los pedidos.
- **Corrección:** «… y los suma todos a la cuenta al crearla y en cada entrada (hoy suma solo el último)».

## Descartados

- **R8 #1. Quitar el tope de 20 por IP y la agrupación IPv6.** Deshace LO-09, que mostró que desde una IP se llenan los 500 con pedidos propios. R8 no leyó la ronda 1.
- **R8 #3. Quitar el puerto y el contrato.** La regla de `config.yaml:48-51` habla de proveedores externos que todavía no se integran, y esto no es un proveedor externo. Aquí hay una implementación y dos contextos que la usan (`orders` hoy, el chat después). Cuesta poco y no cambia el riesgo.
- **R8 #4. Sacar el filtro del listado y D14.** Es una extensión pequeña de «la foto sigue al color», que el dueño pidió dentro de este paso (`resolucion.md`, LO-21). Quitarla no reduce el riesgo.
- **R8 #5 y R9 #5. No tocar `CartCode`.** La 2.1 ya exige que su prueba pase sin cambios. Es un gusto.
- **La pregunta de R8 al dueño sobre «Agregar a mi cuenta».** El dueño ya aceptó una consecuencia de que exista (`design.md:37`). La pregunta no tiene objeto.
- **R9 #2. Un ensayo previo y correr pruebas por carril.** Choca con la regla de `tasks.md:7`, «una sola prueba al final». La parte de la demo queda en LO2-13.
- **R9 #3. Quitar la consulta `account-link`.** Cambia lo que ve la clienta: el botón aparecería en pedidos suyos o ajenos, y el spec pide que no. No hay ahorro de riesgo que lo justifique.
- **R9 #4. Leer cada 4 a 5 s en lugar de SSE.** El mismo R9 lo descarta.
- **R4 m6. `Cache-Control` de la ruta en vivo sin fijar.** Nest ya manda `no-store, no-transform` en `SseStream.commitHeaders` (`sse-stream.js`). La prueba puede comparar eso.
- **R5 #5. `siteOrigin` y `managerApi()` sin explicar.** Existen (`apps/shop/src/lib/seo.ts` y `apps/shop/e2e/support/catalog.ts`), y quien construye los encuentra con una búsqueda.

## Preguntas para el dueño

Ninguna. Todo lo abierto es técnico y lo decide el autor del plan.

## Veredicto

Todavía no se puede construir. Hay que corregir antes los cinco mayores:
- **LO2-01:** fijar `data: ''` y probar los bytes. Sin eso, el tiempo real falla en silencio.
- **LO2-02:** sacar la contradicción de 5 s.
- **LO2-03:** nombrar a todos los usuarios de la forma vieja de fotos y la siembra de dos colores. Sin eso, las e2e se rompen en 8.4 sin una causa visible.
- **LO2-04:** dar a los cinco escenarios una prueba que los demuestre.
- **LO2-05:** partir 4.6, 4.2 y 2.7.

Los menores son correcciones de una o dos líneas. Conviene hacerlas en el mismo `opsx:update`. Con eso, la ronda 3 debería ser corta.

**No comprobado corriendo nada:**
- `caddy validate` y el paso de `text/event-stream` por Caddy y Traefik.
- El comportamiento de `EventSource` en un navegador real (me baso en el estándar HTML y en el código de Nest).
- Si `writeResponse` de Astro escribe bien sobre un socket ya cerrado.
