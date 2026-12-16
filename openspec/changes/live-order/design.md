# Design

## Context

Motivo y alcance: `proposal.md`. Comportamiento: `specs/`.

### Lo que dijo el dueño

Citado de `.local/crm/respuestas-2026-12-16.md` y de su pedido del 2026-12-16:

- «que el cliente vea el estado de su pedido en tiempo real […] no es posible tener a un cliente con f5 f5 para eso esta ws»
- «hay que poner reglas cuando comportao el mensaje un acrotador o el link del pedido. para que luego ella vea el estado de su pedido»
- «ise un pedido en mi maquina, ise otro pedido cree mi cuetna y el pedido 1 no se anexo a mi cuetna»
- De antes, en `openspec/ROADMAP.md`: comprar nunca exige una cuenta, y un número sin validar no trae pedidos a una cuenta.

Todo lo demás de este documento lo decide este change. Donde se aparta de sus palabras (D1: no es un WebSocket) lo dice.

### Estado verificado del código

Comprobado el 2026-12-16 sobre `main` (`ada77c2`).

- **La página se apaga pronto.** `apps/shop/src/scripts/order-live.ts` lee la página cada 10 s y reemplaza los bloques `[data-live]`, pero solo en `RESERVING`, `RESERVED` y `CONFIRMING`. En `PAID` y `EXPIRED` se detiene.
- **`EXPIRED` no es final.** `confirmExpired` (`order-confirm.ts`) empieza un intento nuevo con un pago tardío: el pedido vuelve a `RESERVING` y puede llegar a `PAID`. `CANCELLED` y `REJECTED` sí son finales (`confirmClosed`).
- **Todo cambio visible pasa por un solo sitio.** Estado, paso de entrega y modalidad se guardan con `TypeOrmOrdersRepository.modify`, en una transacción. `modify` escribe aunque nada cambie, y la revisión periódica lo llama seguido. La entrega no publica eventos de dominio.
- **La API no es pública.** El navegador solo habla con la tienda (Astro, adaptador Node 11); la tienda habla con la API.
- **No hay canal en vivo.** Nest 12.4.2 trae `@Sse` sin instalar nada; `rxjs` y `pg` ya son dependencias. No están `@nestjs/websockets` ni `ws`.
- **Un solo pedido recordado.** `checkout-post.ts` pisa la cookie `ultimo_pedido` con cada pedido, y `finish-sign-in.ts` reclama solo ese. Esa es la causa del pedido que no entró a la cuenta.
- **La foto no sabe su color.** `product_photos` tiene `product_id`, `position` y `media_id`. Las líneas del pedido y del carrito usan siempre la principal.
- **El catálogo real ya trae el dato.** 47 modelos, 33 con varios colores, 102 fotos: cada foto tiene un color que existe en su modelo y ningún color queda sin foto.

## Goals / Non-Goals

**Goals:**

- Que la clienta no tenga que recargar nunca mientras su pedido siga vivo.
- Una pieza de avisos que el chat (parte 3) use sin cambiarla.
- Que un corte nunca deje la página peor que hoy.

**Non-Goals:**

- Mandar el contenido nuevo dentro del aviso. El aviso solo despierta a la página.
- Garantizar cada aviso. La página se pone al día al conectarse y cada 60 s.
- Cambiar cómo se apaga la API en Docker. Hoy `main.ts` no llama a `enableShutdownHooks()` y, como proceso principal del contenedor, no atiende la orden de parar: Docker la corta a los 10 s. Es anterior a este change y queda anotado para decidirlo aparte.

## Decisions

### D1. Avisos por SSE, no por WebSocket

El navegador abre una conexión que queda abierta y la API le escribe (`text/event-stream`). Para la clienta es lo mismo que un WebSocket: ve el cambio al instante.

- **Por qué.** El aviso va en un solo sentido. El navegador se reconecta solo. Pasa por Astro, Caddy y Traefik como una respuesta normal, sin servidor propio ni dependencias. Nest ya lo trae.
- **El chat también cabe.** Escribir un mensaje es un `POST` común, como hoy; recibirlo es un aviso por esta misma vía.
- **Alternativas.** WebSocket: pide dos dependencias, un servidor propio en la tienda (el adaptador de Astro no los atiende) y reconexión escrita a mano. Leer cada 2 s: más carga y sigue sin ser inmediato.

### D2. El aviso no lleva datos; la página se vuelve a leer

Los mensajes son `ready`, `changed` y `ping`, sin contenido. Con `changed` la página hace lo que ya hace hoy: pide su propio HTML y reemplaza los bloques que cambiaron. Así hay una sola forma de pintar el pedido y la conexión no puede filtrar nada.

### D3. `pg_notify` dentro de la transacción

`modify` compara lo visible antes y después (estado, paso de entrega y modalidad). Si cambió, ejecuta `pg_notify('live_changes', 'order:<id>')` con el mismo `manager`. PostgreSQL lo entrega solo si la transacción se confirma.

- **Por qué.** No hay avisos de cambios que se deshicieron, y funciona con varias copias de la API o con un comando aparte.
- **Alternativas.** Los eventos de dominio: la entrega no los publica, se reparten por sondeo y solo a una copia de la API. Un aviso en memoria tras guardar: se pierde en cuanto haya más de un proceso. Un disparador en la base: cubre lo mismo, pero esconde la regla fuera del código.

### D4. Una conexión que escucha, compartida y perezosa

`PgLiveChanges` abre una conexión propia de `pg` con `LISTEN live_changes` la primera vez que alguien mira algo. Las pruebas y los comandos que no miran nada no abren ninguna.

- Si se corta, vuelve a conectar con espera de 1 s a 30 s, y al volver avisa a todos los que miran, porque pudo perderse un cambio.
- `watch` termina cuando ya está escuchando. Si no lo logra en 3 s, falla con 503.
- Al cerrar la API (`beforeApplicationShutdown`, antes de que Nest cierre el servidor HTTP) termina las conexiones abiertas; si no, el cierre las esperaría.

### D5. Piezas y capas de los avisos

| Pieza | Capa | Archivo (desde `services/api/src`) |
|---|---|---|
| Puerto `LiveChangesPort` + `LIVE_CHANGES`: `watch(topic, { onChange, onEnd }): Promise<() => void>` | `shared/application` | `shared/application/live/live-changes.port.ts` |
| `LiveUnavailableError` (503) y `LiveLimitReachedError` (503) | `shared/domain` | `shared/domain/errors/live.errors.ts` |
| `LiveWatchers`: quién mira cada tema y los límites (10 por tema, 500 en total) | `shared/application` | `shared/application/live/live-watchers.ts` |
| `PgLiveChanges`, implementación del puerto | `shared/infrastructure` | `shared/infrastructure/live/pg-live-changes.ts` |
| `LiveNotifier.notify(manager, topic)`, al lado de `EventOutbox` | `shared/infrastructure` | `shared/infrastructure/live/live-notifier.ts` |
| `liveStream(port, topic)`: pasa los avisos a `Observable<MessageEvent>` con `ready` y `ping` cada 25 s | `shared/infrastructure` | `shared/infrastructure/live/live-stream.ts` |
| `LiveModule`, global | `shared/infrastructure` | `shared/infrastructure/live/live.module.ts` |
| `InMemoryLiveChanges` y `liveChangesContract` | `shared/testing` | `shared/testing/` |
| `FindPublicOrderIdUseCase`: de id o código de enlace al id de un pedido `WEB` | `orders/application` | `orders/application/use-cases/find-public-order-id.use-case.ts` |
| Ruta `@Sse(':id/live')` | `orders/infrastructure` | `orders/infrastructure/http/public-orders.controller.ts` |

`liveChangesContract` corre contra el falso y contra Postgres. `LiveWatchers` es una clase pura que usan los dos. El filtro de errores suma el caso 503 si no lo tiene.

### D6. La ruta de la tienda

`apps/shop/src/pages/pedido/[id]/vivo.ts` (`GET`) pide la ruta de la API con la IP de la clienta y devuelve su cuerpo tal cual.

- Espera la respuesta inicial hasta 8 s; después no hay plazo. Los `ping` cada 25 s evitan el corte de `fetch` a los 5 minutos sin datos.
- Cabeceras: `text/event-stream`, `Cache-Control: no-store, no-transform`, `X-Accel-Buffering: no`, `noindex` y `Referrer-Policy: no-referrer`. `no-transform` hace falta porque el Caddy de producción comprime `text/*` y podría juntar los avisos.
- Un 404, 429 o 503 de la API sale con el mismo código y sin cuerpo.
- Al cerrar la pestaña, el adaptador cancela el cuerpo y eso corta la conexión con la API. Una prueba lo comprueba: si no, las conexiones quedarían ocupadas.

### D7. El guion de la página

`order-live.ts` se reescribe y sigue recibiendo un entorno falso en las pruebas.

| Situación | Qué hace |
|---|---|
| `ready` | Lee la página una vez y pasa a leerla cada 60 s |
| `changed` | La lee; si ya la estaba leyendo, la lee otra vez al terminar |
| Error o 60 s sin señales | Lee cada 10 s y vuelve a intentar la conexión |
| Pestaña oculta | Cierra la conexión y no lee |
| Vuelta a la pestaña | Lee enseguida y vuelve a conectar |
| `data-final="true"` | Cierra todo |

- La lectura cada 60 s cubre lo que no pasa por `modify`: el equipo puede alargar el apartado, y eso cambia «Apartado hasta las…» sin tocar el pedido.
- El servidor decide qué es final y lo escribe en `data-final` (entregado, `CANCELLED` o `REJECTED`). Se borra la lista de estados que hoy está repetida en el guion y en `order-status.ts`.
- La modalidad entra en un bloque `data-live`.
- El navegador no reintenta solo después de un 503: el guion lo hace a los 30 s, con unos segundos al azar para que no vuelvan todas las páginas a la vez.

### D8. El código de enlace

`orders.link_code char(10)`, único y obligatorio, con las 32 letras y cifras que ya usa el código de carrito.

- **Por qué 10.** Son 50 bits. El código de carrito tiene 40 y vive 24 horas; un pedido pagado vive para siempre. Con 10.000 pedidos y el límite de 120 lecturas por minuto, acertar uno al azar desde una IP toma más de mil años.
- **Dónde.** Objeto de valor `OrderLinkCode` (`orders/domain/value-objects/order-link-code.vo.ts`). El alfabeto, la generación y la lectura tolerante salen de `CartCode` a `crockford.ts` y los usan los dos. `Order.place` recibe el código ya generado, como los ids.
- **Choque.** Lo rechaza el índice único y la clienta reintenta. No se escribe un reintento para algo que no va a pasar.
- **Lectura.** `OrdersRepository` suma `findIdByLinkCode(code): Promise<string | null>`, con casos en `orders-repository.contract.ts`.
- **Todos los orígenes lo tienen**, pero solo los `WEB` se ven por él, como hoy por id.

### D9. Una sola dirección: `/pedido/<código o id>`

La misma página acepta los dos. No hay ruta `/v/…` con redirección: serían dos direcciones para lo mismo, y `/pedido/7K3M9QX2AB` ya es corta y se entiende. La tienda usa siempre el código en lo que muestra: destino al confirmar, mensaje y «Mis pedidos». Los enlaces con id siguen abriendo.

El enlace del mensaje sale de `siteOrigin`, no del `Host` de la petición.

### D10. La cookie conserva su nombre

`ultimo_pedido` pasa a guardar una lista de ids separados por punto, el más nuevo primero, hasta 20. Un valor viejo (un solo id) es una lista de uno: nadie pierde su pedido y no hay dos cookies. Lo que no es un uuid se descarta. Pesa menos de 800 bytes.

- **30 días, no más.** En un teléfono compartido, quien entra a su cuenta se lleva los pedidos del navegador. «Cerrar sesión» ya borra la cookie.
- Vive en `apps/shop/src/lib/recent-orders.ts`; la usan `checkout-post.ts`, `finish-sign-in.ts` y `carrito.astro`.
- Al entrar se reclaman todos a la vez con la ruta de hoy. Uno que falla no frena a los demás. No hace falta una ruta nueva para listas.

### D11. «Agregar a mi cuenta»

`OrderAccountLinksPort` suma `linkStateOf(orderId, accountId): Promise<'MINE' | 'AVAILABLE' | 'NONE'>`, con casos en `order-account-links.contract.ts`. Lo usa `GetOrderAccountLinkUseCase` detrás de `GET /customer/orders/:id/account-link`.

- **Con un botón, nunca solo.** Quien recibe un enlace reenviado se llevaría el pedido con solo abrirlo.
- `NONE` junta «es de otra cuenta», «no existe» y «no es de la web», para no contar nada de nadie.
- El botón es un formulario `POST` a la misma página, que reclama y vuelve con 303 y un aviso. Funciona sin JavaScript y lo protege la revisión de origen que ya existe.
- La consulta va en paralelo con la del pedido y, si falla, la página sale sin el bloque.

### D12. El color de la foto

`product_photos.color varchar(30)`, nulo = todos los colores.

- **Por texto y no por variante.** Una foto vale para todas las tallas de un color; enlazarla a una variante obligaría a repetirla por talla.
- `PhotoRef` pasa a llevar `mediaId` y `color`. `Product.setPhotos` comprueba que el color exista en sus variantes y guarda la escritura de la variante. `Product.changeVariant` arrastra las fotos cuando el color anterior desaparece.
- **Contrato.** `PUT /catalog/products/:id/photos` recibe `{ photos: [{ mediaId, color? }] }` y el producto responde `photos: [{ mediaId, color }]`. No se acepta la forma vieja: solo la usan el panel, `scripts/lib/seed-photos.mjs` y el script privado.
- **Qué foto se elige para un color:** 1) la primera publicada de ese color; 2) la primera sin color; 3) la primera publicada. Vale para la línea del pedido (SQL en `sql-line-descriptions.ts`), el carrito y la galería. En la tienda vive en `apps/shop/src/lib/color-photo.ts`.
- **Listado filtrado por color:** compara la familia del color de la foto (`colorFamily`) con las pedidas; si no hay, la principal.

### D13. La galería se mueve, no se vuelve a pintar

El servidor pone primero las fotos del color de la URL; eso basta sin JavaScript. Con JavaScript, `picker.ts` avisa el color elegido con un evento `color-chosen` y `gallery.ts` va a la primera foto con ese `data-color`. No se reemplaza el HTML de la galería: no parpadea ni vuelve a cargar imágenes.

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

- [El proxy junta o comprime los avisos y llegan tarde] → `no-transform` y una prueba con el stack de producción real. Si aun así fallara, la página lee cada 10 s.
- [Conexiones que no se sueltan ocupan el límite] → pruebas de que cerrar la pestaña libera el lugar en la tienda y en la API; la señal de vida descubre las muertas.
- [Una conexión más a PostgreSQL por cada API] → es una sola, sin importar cuántas páginas haya.
- [Alguien abre muchas conexiones para dejar a otras sin lugar] → el tope por pedido obliga a crear 50 pedidos para llenar el total, y crear pedidos ya tiene límite. Las que no entran siguen leyendo cada 10 s.
- [Quien tiene el enlace ve el pedido] → ya es así; la vista no lleva nombre, teléfono ni dirección, y la política de privacidad ahora lo dice.
- [Alguien con el enlace agrega el pedido a su cuenta antes que la dueña] → el enlace solo se le manda a la tienda, la cuenta no ve datos personales y el pedido sigue abriendo por su enlace.
- [Las fotos quedan sin color hasta que se cargue el dato] → sin color todo se ve como hoy.
- [Un pedido de un color sin foto muestra la de otro] → es lo de hoy; el color va escrito al lado.

## Migration Plan

1. `1795500000001-AddOrderLinkCode`: agrega la columna, da un código al azar a cada pedido (generado en la migración, que no importa código del proyecto), y la vuelve obligatoria y única con un CHECK de formato.
2. `1795500000002-AddPhotoColor`: agrega `color`, nulo, con un CHECK que impide el texto vacío.
3. Las dos corren solas al arrancar la API, como las demás. API, tienda y panel se publican juntos.
4. Después de publicar, el script privado carga el color de las fotos: primero en el stack local; en la demo, cuando el dueño lo diga, porque pide su contraseña.

**Volver atrás:** las dos migraciones tienen `down`. Se pierden los códigos de enlace (los enlaces cortos ya mandados dejan de abrir; los de id siguen) y los colores de las fotos.
