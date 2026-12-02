# Roadmap — Clic Moda SCZ

> Versión del 2026-12-01. Reemplaza la del 2026-11-11. Este documento dice qué se construye, en qué orden y cómo se mide. Cada change de OpenSpec dice cómo.

## Problema

El negocio solo vende mientras dura un Live y mientras alguien alcanza a contestar el WhatsApp. No tiene un catálogo al día, anota los pedidos en un cuaderno y puede prometer el mismo par a dos clientas mientras se confirma un pago manual.

## Objetivo

- Una tienda con el catálogo al día, donde la clienta arma su pedido y lo envía por WhatsApp.
- Un agente que responde en 10 segundos o menos con precio y stock reales, aparta el par y deja el cierre a una persona.
- Un panel que muestra quién atiende cada caso y la lista de pedidos, en lugar del cuaderno.
- Todo sin que el negocio pierda sus contactos ni sus llamadas de WhatsApp. Una de las dos formas de conexión desactiva las listas de difusión de la app; está explicado en «Conexión de WhatsApp».

## Fuera de alcance

Cuentas con Google o TikTok, reseñas, favoritos, consola del Live, banners administrables, pasarela de pago, modo oscuro y varias tiendas en una sola instalación.

Quedan para después del lanzamiento, sin fecha: Analytics con la compra enviada desde el servidor, Search Console, perfil de negocio en Google, datos estructurados de lista y de negocio, visibilidad en asistentes de IA (rastreadores, feed de productos, servidor MCP y solicitudes de listado), cupones por Live e importación del historial de chats. Todo eso es el change `growth-seo-analytics`.

## Avance

Actualizado el 2026-12-02.

| Bloque | Estado |
|---|---|
| 0. Orden y specs | Hecho el 2026-12-01 (PR 7) |
| 1. Reservas, pedidos, clientes y código del carrito | Change `orders-reservations` aplicado el 2026-12-02; puerta de salida pasada. Archivado el 2026-12-02 |
| 2. Canal, agente y casos de prueba | Sin empezar |
| 3. Tienda | Sin empezar |
| 4. Panel y evaluación del agente | Sin empezar |
| 5. Ensayo de la demo | Sin empezar |

## Cómo se trabaja este plan

- El único punto fijo es la **reunión de socios del domingo 2026-12-06 por la tarde**. Ningún bloque tiene fecha ni hora.
- El trabajo es continuo, también el sábado y el domingo. Los bloques van en orden y cada uno se cierra cuando pasa su puerta de salida.
- Ningún bloque de construcción (1 a 4) empieza sin su change de OpenSpec propuesto, con su design, sus archivos y sus casos de prueba. Ese detalle vive en el change, no aquí. El bloque 5 es la excepción: solo ensaya y no construye.
- Si el tiempo no alcanza, se recorta en el orden de «Orden de recorte». La demo mínima no se recorta.
- En la reunión todavía no se ha comprado número, dominio ni servidor: todo corre en una máquina local. El único servicio externo es el modelo de IA, con el saldo de la cuenta de DeepSeek. Si esa cuenta no existe, la demo usa el modelo guionado y se dice así a los socios.

## La reunión del domingo 6

### Guion

1. La tienda en un celular: portada, catálogo, detalle y carrito.
2. «Pedir por WhatsApp» abre el simulador de chat con el pedido y su código. El agente responde con precio y stock reales y aparta el par.
3. El caso aparece en el tablero, una persona lo toma, confirma el pago y el pedido queda en la lista.
4. Costos mensuales estimados y la decisión de cómo conectar el WhatsApp real.

### Demo mínima

Esto no se recorta:

- Una reserva que nunca vende dos veces el mismo par.
- El carrito con su código, validado por la API.
- El simulador de chat y el agente que responde con datos reales y aparta.
- El tablero con el caso, tomarlo y confirmar el pago.

Si el inventario real no llegó, la demo usa los datos de prueba.

### Orden de recorte

Lo primero de la lista es lo primero que se suelta. Los bloques se refieren a estos puntos por su número.

1. Portada en bento y catálogo en masonry con carga al bajar (bloque 3). Queda el catálogo paginado que ya existe, con el carrito.
2. Pantalla de clientes con historial (bloque 4). Quedan el tablero y la lista de pedidos.
3. Edición de los textos del agente en el panel (bloque 4). Los textos se quedan en su archivo.
4. Cola de aprobación del modo copiloto (bloque 4). Si se recorta, pasa a ser la primera tarea del piloto y el piloto no empieza sin ella.
5. Del bloque 2 pasan al piloto el tope de gasto con alerta, el límite diario de mensajes por chat y la evaluación con chats reales. Para la reunión quedan el validador, el tope de pasos, la pausa por chat y el interruptor global.

## El negocio hoy

- Vende zapatos en Santa Cruz (Bolivia). Solo vende durante los Lives de TikTok e Instagram y cierra todo por WhatsApp, muchas veces con una llamada.
- El pago es manual. Trabajan 3 personas y anotan los pedidos en un cuaderno. Venden menos de 5 mil Bs al mes.
- El almacén funciona también como showroom, y ahí se recogen los pedidos.
- El catálogo que comparten tiene 8 meses de atraso.
- El desarrollador es socio del negocio. Por eso la evaluación del agente la revisa también otra persona.

## Qué se construye

### Cómo compra una clienta

1. Llega desde el enlace del Live o del perfil y abre la tienda en su celular.
2. Recorre el catálogo, elige modelo, color y talla y arma un carrito, que vive en su navegador y no le pide ningún dato personal.
3. Toca «Pedir por WhatsApp»: se abre el chat del negocio con el pedido escrito y un código.
4. El agente lee el pedido con ese código, confirma talla y stock, aparta el par y pregunta si la entrega es a domicilio o con recojo en el showroom. En ese momento nace el pedido, en estado apartado, con la modalidad de entrega.
5. La clienta paga fuera del sistema, por ejemplo con una transferencia o un QR, y envía el comprobante por el chat.
6. Una persona del equipo revisa el comprobante, confirma el pago en el panel y pide la dirección si la entrega es a domicilio. También puede llamar.

También se puede escribir directo al chat desde el Live, sin pasar por la tienda. El agente atiende las dos entradas.

La clienta queda registrada con su teléfono cuando llega su primer mensaje.

### Código del carrito

- Al tocar «Pedir por WhatsApp», la tienda envía a la API las variantes y cantidades del carrito. La API guarda ese carrito y devuelve un código corto, que no se puede adivinar y vale 24 horas.
- El mensaje de WhatsApp lleva el código y el agente lo lee con su herramienta «leer pedido por código». Leerlo varias veces en la misma conversación no lo gasta: el código se consume al crear el pedido, aunque luego el pedido quede `REJECTED`.
- Precio y disponibilidad se recalculan siempre en el servidor al leerlo. Nada de lo que llega del navegador se da por bueno.
- La emisión tiene un límite por dirección IP y un tamaño máximo de carrito, y los carritos vencidos se purgan: hasta 100 al emitir cada carrito, sin temporizador propio.
- Es distinto del `ref`. El `ref` identifica el enlace del Live para medir qué enlace vende; se guarda junto al carrito y pasa al pedido.
- Si el código no existe, venció o ya se usó, el agente lo dice y ofrece armar el pedido en el chat.
- En la demo, el botón abre el simulador del panel con el mismo mensaje que abriría WhatsApp. El botón queda fuera del change `orders-reservations`: llega con la tienda (bloque 3) y el simulador con el canal (bloque 2).

### Reservas

- Una reserva es un par apartado para un pedido. Cada reserva se guarda con su vencimiento según el reloj del servidor.
- Una reserva dura 30 minutos. Es un valor inicial y se cambia por configuración.
- Solo una persona congela el vencimiento, al tomar el caso o al marcar «comprobante recibido». El congelamiento dura hasta que esa persona confirme o cancele, con un tope de 24 horas. Al cumplirse el tope, la reserva vence y el caso sigue abierto. Congelar a mano pasa a `admin-orders-crm` (bloque 4); `orders-reservations` solo congela por dentro, al confirmar el pago: «Confirmar pago» congela las reservas del pedido 15 minutos mientras se aplica la venta, para poner un límite corto al estado `CONFIRMING`.
- Un adjunto en un chat con un par apartado da una sola prórroga de 30 minutos y avisa al equipo. La prórroga también pasa a `admin-orders-crm` (bloque 4).
- Un mismo teléfono puede tener 2 pares apartados como máximo. Un carrito se aparta entero o no se aparta, y un pedido con más pares pasa a una persona. El tope de 2 pares vale solo para pedidos del agente: el personal no tiene tope, porque una persona tiene que poder apartar más.
- Un pago sobre una reserva ya vencida abre un caso visible y nunca deja el disponible en negativo: si el par sigue libre el pedido vuelve a apartado y, si no, la persona ofrece una alternativa. El pago tardío aparta solo las líneas no vendidas y deja el aviso `PAYMENT_TO_CONFIRM`, para que una persona confirme el pago otra vez.
- Reservar es un comando de la cola de stock, en el carril de la variante, con el mismo orden de llegada que los ingresos, salidas y ajustes. Quien llama recibe la respuesta en la misma petición: crear un pedido y confirmar el pago esperan hasta 5 segundos y, si la espera se agota, responden 202 con el pedido en tránsito.
- Un barrido periódico vence las reservas. Corre con un periodo menor que 60 segundos y sigue el patrón del procesador de la cola de stock.
- El pedido tiene siete estados: `RESERVING`, `RESERVED`, `CONFIRMING`, `PAID`, `CANCELLED`, `EXPIRED` y `REJECTED`. Los cuatro del roadmap (apartado, pago confirmado, cancelado y vencido) son los estables, junto con `REJECTED` (no se pudo apartar); `RESERVING` y `CONFIRMING` son de tránsito, porque reservar y vender pasan por la cola y el pedido espera la respuesta del stock. Las transiciones son: de apartado a pago confirmado, a cancelado o a vencido, y de vencido a apartado por un pago tardío con el par libre. Se puede cancelar también un pedido `RESERVING` o `EXPIRED`. Un pedido `EXPIRED` puede llegar a `PAID` si todas sus líneas quedan vendidas, pero eso no ocurre por las rutas. Confirmar y cancelar se pueden repetir sin efecto. Confirmar el pago descuenta la existencia y libera la reserva una sola vez. «Preparado» y «entregado» llegan en el piloto.
- Límite conocido del bloque 1: si la venta de un pedido con el pago ya anotado no llega a aplicarse, porque se pierde el aviso a inventario o porque el descuento agota sus reintentos, el pedido pasa a `EXPIRED` con el caso abierto y el par vuelve a la venta. El dueño decidió el 2026-12-02 que un pedido pagado no vence y que su par no se revende. Lo corrige el change `paid-order-hold` antes del piloto: el pedido retiene sus pares y avisa a una persona.

### Reglas del agente

- Precio, tallas y stock salen siempre de una consulta en vivo a la API, nunca de la memoria del modelo.
- Envíos, formas de pago, cambios, guía de tallas, horarios y dirección salen de textos que escribe el equipo. Son pocas páginas y van completas en las instrucciones del agente.
- El agente no puede cambiar precios, inventar descuentos, confirmar pagos ni ofrecer un par sin stock. Solo aparta a través de la API, y es el servidor, no el modelo, quien pone el teléfono y el chat en cada llamada a una herramienta.
- Un validador revisa cada respuesta antes de enviarla. Bloquea toda respuesta que mencione un precio, una disponibilidad o una talla que no haya salido de una herramienta en esa conversación, y el caso pasa a una persona. Su mecanismo es la primera decisión del design de `sales-agent`; una opción es que el modelo escriba marcadores que el servidor sustituye con datos vivos.
- El agente pasa el caso a una persona cuando hay un reclamo, piden hablar con alguien, piden una llamada, la pregunta está fuera de sus reglas o alguien intenta que se salte una regla.
- Todo adjunto, imagen o documento, pasa a una persona sin que el modelo lo interprete. Así se reciben los comprobantes de pago.
- Al derivar, el sistema envía una respuesta fija que no escribe el modelo: «Te atiende una persona del equipo en unos minutos».
- Cuando una persona escribe en un chat, el agente deja de responder en ese chat. Vuelve a responder cuando la persona devuelve el caso al agente o lo cierra.
- El primer mensaje del agente avisa que es un asistente automático.
- Un interruptor en el panel apaga el agente y pasa todos los chats a personas.

### Seguridad y datos

- Al modelo van el texto de la conversación y los resultados de las herramientas. No van el teléfono ni el nombre del contacto. La dirección de entrega la pide una persona, así que no pasa por el modelo salvo que la clienta la escriba por su cuenta.
- El proveedor del modelo es un tercero fuera del país. Por eso se le envía lo mínimo.
- Los chats reales que se usan para evaluar los anonimiza el desarrollador antes de usarlos (teléfonos, nombres y direcciones) y no se suben al repositorio.
- Los adjuntos se guardan en almacenamiento privado, separado de las imágenes del catálogo, y los ven quienes confirman pagos.
- Límites iniciales: 2 pares apartados por teléfono, 40 mensajes del agente por chat al día, 6 pasos de herramienta por respuesta y un límite global de llamadas al modelo por minuto.
- Tope de gasto del modelo: US$10 al mes, con alerta al 80 % y corte. Al cortar, todos los chats pasan a personas.
- El texto de la clienta se trata como datos, no como instrucciones. El agente no tiene herramientas para cambiar precios, descuentos ni reglas.
- Cada mensaje entrante se procesa una sola vez, con una clave única por mensaje. El procesamiento va en orden por conversación. La respuesta se guarda como pendiente antes de enviarse y, si no se sabe si salió, el caso pasa a una persona. La pausa del agente se comprueba justo antes de enviar.
- Si el modelo falla o tarda demasiado, el caso pasa a una persona.

### Tablero de casos

- Muestra cada conversación en una columna: agente atendiendo, espera a una persona, persona atendiendo, apartado en espera de pago y cerrado.
- Un caso es una conversación que necesita seguimiento. El tablero ordena conversaciones; el pedido tiene su propio estado.
- Si a una conversación le corresponden dos columnas, gana la que pide que una persona actúe: primero «espera a una persona», después «persona atendiendo» y después «apartado en espera de pago».
- Una conversación pasa a «cerrado» cuando el pago se confirma, el pedido se cancela o vence, o una persona la cierra sin pedido. Un pago tardío la reabre en «espera a una persona».
- Cada tarjeta muestra el motivo de la derivación, quién la tomó y cuánto lleva esperando.
- Desde el caso, la persona responde a la clienta con una caja de respuesta del panel. Con el mismo número en la app y en la API, también puede responder desde la app si el proveedor entrega esos mensajes al sistema; eso se confirma al elegir proveedor.
- Si nadie toma un caso en 5 minutos, la tarjeta se marca y el panel emite un aviso sonoro y visual. Para la reunión basta ese aviso con el panel abierto.
- Propuesta de permisos: Atención y Gerente toman casos, confirman pagos y cancelan pedidos; Despacho ve los pedidos con pago confirmado.

### Modo copiloto

En modo copiloto el agente no envía nada por su cuenta: escribe un borrador y una persona lo aprueba, lo corrige o lo rechaza desde el tablero. El agente produce borradores siempre; el modo solo decide si el servidor los envía o los deja pendientes. El modo se cambia por configuración. En el simulador y en la demo el agente envía directo; en el piloto corre en copiloto.

### Tienda

- Primero el carrito y «Pedir por WhatsApp», sobre el catálogo paginado que ya existe.
- Después, la portada en bento (un mosaico de bloques de distinto tamaño) y el catálogo en masonry (columnas con tarjetas de distinta altura) que sigue cargando al bajar. Es lo que les gustó a los socios en la demo.
- La técnica del masonry es la primera decisión del design de `shop-storefront-v2`, y la paginación por enlaces se conserva como respaldo sin JavaScript.

## Estado de lo construido al 2026-12-02

- **API (NestJS, hexagonal):** inicio de sesión del personal con roles (Gerente, Despacho, Atención); categorías, modelos con variantes de color y talla, precio por variante y fotos; inventario con cola de comandos atómica (ingreso, salida y ajuste), tipos de movimiento y eventos de dominio con entregas y reintentos; imágenes con formatos para compartir; configuración de marca y contacto. Desde el bloque 1: reservas como comandos de la misma cola, con una fila por reserva y un barrido que las vence; pedidos con sus siete estados, confirmación de pago y pago tardío; registro de la clienta por su teléfono; y código del carrito con emisión, lectura y consumo.
- **Panel (Astro con islas React):** inventario en matriz color por talla, productos, categorías, imágenes, configuración y tipos de movimiento.
- **Tienda (Astro):** portada, catálogo paginado con filtros, detalle con consulta por WhatsApp, contacto, `sitemap.xml`, `robots.txt`, datos estructurados de producto y código `ref` del enlace en una cookie.
- **Despliegue:** hay un Dockerfile por proyecto, pero no hay despliegue de producción.
- **No existe todavía:** canal de WhatsApp, agente, tablero, lista de pedidos en el panel ni carrito en la tienda.

## Arquitectura objetivo

```text
 TikTok Live / Instagram
          |
          v
 +------------------+   "Pedir por WhatsApp"   +-------------------------+
 | Tienda (Astro)   |---- carrito + código --->| Número de WhatsApp      |
 | catálogo, carrito|                          |  app del celular        |
 +--------+---------+                          |  API oficial de Meta    |
          |                                    +------------+------------+
          v                                                 v
 +-----------------------------------------------------------------------+
 | API NestJS, única fuente de verdad                                    |
 | existe: identidad, catálogo, inventario, medios, configuración        |
 | nuevo:  pedidos y reservas, clientes, conversaciones, agente          |
 +-----------------------------------------------------------------------+
          ^                                   |
          |                                   v
 +------------------+               modelo de lenguaje con herramientas:
 | Panel (Astro)    |               buscar modelos, ver disponibilidad,
 | tablero, pedidos |               leer pedido por código, apartar par,
 | simulador, reglas|               resumen del pedido, pasar a una persona
 +------------------+
```

Tienda y panel llaman a la API para las reglas de negocio, salvo las copias acotadas que documenta `services/api/ARCHITECTURE.md`. El navegador solo habla con la tienda o con el panel.

## Reglas transversales

- **Arquitectura hexagonal en la API** (`services/api/ARCHITECTURE.md`): `src/<contexto>/{domain,application,infrastructure}`, dependencias hacia adentro, puertos con interfaz y token, prueba de contrato por puerto.
- **Todo proveedor externo entra por un puerto con dos adaptadores:** uno local sin costo y el real. La misma prueba de contrato corre contra el local y, cuando el proveedor ya está contratado, contra el real. El adaptador se elige por configuración. Así el sistema corre sin contratar nada y la elección de proveedor se aplaza hasta que los socios compren el servicio. No se crea un puerto para un proveedor que todavía no se integra.
- **El servidor es el único árbitro de las reservas:** orden por reloj del servidor, escritura atómica en base de datos y vencimientos guardados en base de datos.
- **Calidad:** el hook de commit corre el contrato de proyectos, el escáner de secretos sobre lo que se va a commitear, lint, pruebas y build de los tres proyectos; funciones de 25 líneas como máximo; nunca `--no-verify`.
- **Interfaz:** estándar de `.ux/`, `ux-plan-review` antes de aprobar un plan de interfaz, `modern-web-guidance` antes de escribir HTML, CSS o JavaScript de cliente y `ux-check` al terminar. Vale también para las pantallas del panel.
- **Solo la API oficial de WhatsApp.** No se usan herramientas no oficiales que se conectan por código QR.

## Puertos y adaptadores

| Dependencia externa | Adaptador local, sin costo | Adaptador real | Cuándo se construye el real |
|---|---|---|---|
| Canal de WhatsApp | Simulador de chat en el panel | Cloud API directo con Meta, o un proveedor con coexistencia | En el piloto, después de que los socios elijan la conexión |
| Modelo de IA | Modelo guionado para pruebas | DeepSeek Flash | En el bloque 2 |
| Imágenes | Disco | Almacenamiento S3 | Ya existe |

En este plan se construyen dos puertos nuevos: canal y modelo. El aviso al equipo es el propio tablero. Analytics, un sistema contable o un CRM de terceros, si algún día hacen falta, se conectan como suscriptores de los eventos que la API publica hoy (los de stock) o publicará.

## Conexión de WhatsApp: las dos opciones

Los socios eligen entre estas dos en la reunión. Las dos usan la API oficial de WhatsApp.

Coexistencia quiere decir que el mismo número queda a la vez en la app WhatsApp Business del celular y en la API. El agente responde por la API y el equipo sigue viendo y usando la app.

| | A. El mismo número (coexistencia) | B. Un número nuevo para el agente |
|---|---|---|
| Qué ve la clienta | El número de siempre | Un número nuevo |
| App, contactos y llamadas del negocio | Siguen en la app; los chats 1 a 1 se ven en los dos lados | No se tocan |
| Dónde responde el equipo | En la app o en el panel | En el panel; ese número no tiene app |
| Qué se pierde | Las listas de difusión de la app | Nada |
| Costo fijo | Un proveedor autorizado por Meta: desde US$59 al mes (precio público de 360dialog, consultado el 2026-12-01; el equivalente en Bs se calcula para la reunión) | Ninguno |
| Pendiente | No está confirmado que acepte números de Bolivia (+591) | Comprar un chip que no esté registrado en WhatsApp |

En las dos, Meta cobra los mensajes que envía el agente. Según la documentación de precios de Meta consultada el 2026-12-01, desde el 2026-10-01 son gratis los primeros 1.000 mensajes de servicio al mes por número y después se cobran; para que sigan saliendo hace falta un método de pago en Meta. La tarifa por mensaje para Bolivia no está verificada y es un pedido externo.

Después del último mensaje de la clienta, el negocio puede escribirle con libertad durante 24 horas. Pasado ese plazo necesita una plantilla aprobada por Meta. Los avisos que el sistema envía fuera de ese plazo, como «tu reserva venció», usan plantillas y se preparan en el piloto.

## Alternativas descartadas

| Decisión tomada | Alternativa | Por qué se descartó |
|---|---|---|
| Construir el CRM en casa | Odoo Community | No trae WhatsApp ni agente, obliga a migrar el catálogo y el stock ya construidos y su panel no está pensado para el celular |
| Construir el CRM en casa | Un CRM comprado (Kommo y similares) | Mensualidad por usuario y funciones que no se pidieron |
| Construir el CRM en casa | Chatwoot | Duplica la app del celular, no maneja llamadas y pide un servidor más grande |
| API oficial de WhatsApp | Herramientas no oficiales por código QR | Van contra las condiciones de WhatsApp y el número puede ser bloqueado |
| DeepSeek Flash | Otros modelos | Lo eligió el socio por costo. Queda detrás de un puerto y sigue solo si pasa las pruebas del bloque 2 y la evaluación |
| Bucle del agente dentro de la API | Un servicio de agentes gestionado por un proveedor | Ataría el agente a un proveedor de modelos. A cambio, el agente comparte proceso con la API |
| Textos del negocio en las instrucciones | Un buscador vectorial | Son pocas páginas y caben completas; un buscador añade una pieza que mantener |
| Carrito con código | Mensaje con modelos y cantidades escritos | El código permite recalcular precio y stock en el servidor y guardar el `ref`; un mensaje escrito se puede alterar |
| Una fila por reserva, con vencimiento | Solo el contador `reserved` | El contador no dice de quién es cada reserva ni cuándo vence |
| Vencimiento por barrido | Vencer al consultar | Al consultar, un par vencido sigue apartado hasta que alguien lo mira |
| Piloto en copiloto | Lanzar en autónomo | Un error del agente con una clienta real cuesta una venta; el copiloto permite medirlo antes |

## Frentes y changes

Cada entregable tiene un solo change dueño. La puerta de cada frente está en su bloque.

| Frente | Change dueño | Bloque |
|---|---|---|
| Pedidos, reservas, clientes, código del carrito y `ref` | `orders-reservations` | 1 |
| Puerto del canal, simulador, conversaciones y pausa | `whatsapp-channel` | 2 |
| Agente, herramientas, validador, límites, textos y evaluación | `sales-agent` | 2 y 4 |
| Carrito, «Pedir por WhatsApp», portada y catálogo | `shop-storefront-v2` | 3 |
| Tablero, pedidos, respuesta de la persona y cola de aprobación | `admin-orders-crm` | 4 |
| Ensayo de la demo | Sin change: no construye | 5 |
| Pedido pagado que retiene su par si la venta falla | `paid-order-hold` | Piloto |
| Producción, adaptador real del canal y vista previa de enlaces | `production-deploy` | Piloto |
| Analytics, SEO adicional y asistentes de IA | `growth-seo-analytics` | Después del lanzamiento |

## Decisiones

### Cerradas

- Se construye en casa. No se adopta Odoo ni un CRM comprado.
- Solo la API oficial de WhatsApp.
- El modelo es DeepSeek Flash, elegido por el socio por costo, detrás de un puerto. Sigue si llama bien a las herramientas en el bloque 2 y pasa la evaluación. Si no, se cambia el adaptador por otro modelo que pase las mismas pruebas.
- El bucle del agente corre dentro de la API.
- El plan no tiene horarios: bloques en orden y un solo punto fijo.
- Se conserva el código del carrito.

### Adoptadas por defecto

Valen mientras nadie las cambie.

- El agente atiende las dos entradas: el carrito de la tienda y el chat directo.
- El piloto corre en modo copiloto.
- En la reunión el agente responde con DeepSeek.

### Abiertas

| Decisión | Opciones | Valor inicial | Quién y cuándo |
|---|---|---|---|
| Conexión de WhatsApp | A (coexistencia) o B (número nuevo) | Ninguno; se construye contra el simulador | Socios, en la reunión |
| Cómo paga la clienta | Transferencia o QR con comprobante por chat; pago al recoger; pago contra entrega | Transferencia o QR con comprobante por chat | Socios, antes del piloto |
| Qué congela una reserva | Solo una persona; una persona y además prórroga por adjunto; cualquier adjunto | Una persona, y prórroga única de 30 minutos por adjunto | Socios, antes del piloto |
| Duración de la reserva y tope del congelamiento | Los que fijen los socios | 30 minutos y 24 horas | Socios, antes del piloto |
| Límites del agente | Los que fijen los socios | 2 pares por teléfono, 40 mensajes por chat al día, US$10 al mes | Socios, antes del piloto |
| Quién toma casos, confirma pagos y cancela | Por rol | Atención y Gerente | Socios, antes del piloto |
| Horario de atención, mensaje fuera de horario y aviso de casos sin tomar | Sonido en el panel abierto; aviso al celular; mensaje al número del equipo | Sonido en el panel abierto | Socios, antes del piloto |
| Si se elige B, ¿el equipo responde desde el panel? | Sí, o se descarta B | Sí | Socios, en la reunión |
| Costo mensual máximo | Modelo y servidor (opción B), o además el proveedor (opción A) | Sin fijar | Socios, en la reunión |
| Cuánto se guardan chats y comprobantes | 30 días, 90 días, o hasta cerrar el pedido más un plazo | 90 días | Socios, antes del piloto |
| Extensión del piloto si no hay volumen | Tope de 14 días, bajar la meta, o sin tope | Tope de 14 días | Socios, al empezar el piloto |
| Modo del lanzamiento | Autónomo hasta la reserva, o copiloto | Lo decide la puerta del piloto | Al cerrar el piloto |

## Riesgos y plan B

| Riesgo | Cómo se nota | Plan B |
|---|---|---|
| El tiempo no alcanza antes de la reunión | Un bloque no cierra su puerta | Se recorta en el orden de «Orden de recorte»; la demo mínima se mantiene |
| El bloque 1 o el 2 no cierra antes de la reunión | Su puerta no pasa el domingo | Se presenta lo que sí tiene su puerta pasada, se dice qué falta y se acuerda una segunda reunión para el agente |
| Trabajo de corrido sin descanso | Errores que antes no aparecían | La puerta de cada bloque decide si está cerrado, no la hora |
| La coexistencia no acepta números +591 | Respuesta del proveedor | Opción B |
| El costo fijo del proveedor no se justifica | Desde US$59 al mes frente a ventas de menos de 5 mil Bs al mes | Otro proveedor, o la opción B |
| El alta del número real tarda | Meta pide verificar el negocio o aprobar el nombre visible, sin plazo garantizado | La medición del piloto no empieza hasta que el número esté conectado |
| El agente inventa datos | Falla la evaluación o la puerta del piloto | No se lanza en autónomo; sigue en copiloto |
| DeepSeek Flash no alcanza | No llama bien a las herramientas o falla la evaluación | Cambiar el adaptador del modelo. Las pruebas de herramientas corren en el bloque 2 para saberlo temprano |
| Los chats reales no llegan | No hay chats al empezar el bloque 4 | Se mide con casos escritos por otra persona y la evaluación real es la primera tarea del piloto |
| El inventario real no llega | No hay datos al empezar el ensayo | La demo usa datos de prueba y el lanzamiento se mueve |
| Un teléfono no identifica a una sola persona | Número compartido o clienta que cambia de número | El pedido guarda el nombre de quien recibe y la persona que confirma lo verifica |
| Datos personales hacia el proveedor del modelo | Mensajes con datos de la clienta | Las reglas de «Seguridad y datos» |
| Alguien aparta pares sin intención de comprar | Reservas que vencen sin pago desde un mismo teléfono | Límite por teléfono, vencimiento y congelamiento solo por una persona |
| Nadie atiende un caso derivado | Casos en «espera a una persona» fuera de horario o durante un Live | Horario y mensaje fuera de horario, que deciden los socios antes del piloto |
| Límites de escala sin medir | Una ráfaga de mensajes durante un Live | Límite global de llamadas al modelo y paso a personas; en el piloto se miden conversaciones por día y costo por conversación |

## Qué pasó con el plan anterior

| Del plan del 2026-11-11 | Destino |
|---|---|
| Rebanada 3. Identidad de cuentas | Fuera. El change `customer-accounts` se estaciona en la rama `parked/customer-accounts`: WhatsApp ya identifica a la clienta por su teléfono |
| Rebanadas 4 y 5. Carrito, checkout y pedidos | Dentro: bloques 1, 3 y 4 |
| Rebanada 6. Promociones | Fuera por ahora; los cupones se evalúan después del lanzamiento |
| Rebanada 7. Reseñas | Fuera |
| Rebanada 8. Reservas y Live | Las reservas entran en el bloque 1; la consola del Live queda fuera |
| Change previsto `reservations-whatsapp-checkout` | Nunca se propuso; lo reemplazan `orders-reservations` y `whatsapp-channel` |
| «Compartir el carrito por un enlace» | Lo resuelve el código del carrito |
| Change `shop-catalog` | Archivado; `shop-storefront-v2` modifica sus specs |

## Prototipos de referencia

| Qué | Dónde |
|---|---|
| Tienda Next.js que aprobaron los socios | tag `demo-aprobada` |
| Demo móvil con pedidos por WhatsApp, la que vieron los socios | rama `origin/demo/movil-first`, publicada desde `origin/gh-pages` |
| Auditoría del prototipo | `docs/prototipo/auditoria.md` |

## Plan de implementación por bloques

Los bloques van en este orden. Los bloques 1 a 4 dicen qué necesitan antes de empezar; todos dicen qué se hace y cuál es su puerta de salida.

### Bloque 0 — Orden y specs (`roadmap-realignment`)

**Se hace**

- Archivar `stock-movements-events` y sincronizar sus specs.
- Mover `customer-accounts` a la rama `parked/customer-accounts`.
- Instalar este roadmap; actualizar el contexto de `openspec/config.yaml`; corregir `AGENTS.md`; alinear `README.md` y `docs/database.dbml`.
- Completar el propósito de los 13 specs que lista `tasks.md` y versionar la skill `modern-web-guidance`.

**Puerta de salida**

- `openspec list --specs` muestra 20 capacidades y 0 tienen un propósito provisional.
- La rama `parked/customer-accounts` está publicada y `openspec list` muestra 1 solo change abierto.
- `openspec validate --all`, `pnpm skills:check` y `pnpm check` pasan.

### Bloque 1 — Reservas, pedidos, clientes y código del carrito (`orders-reservations`)

**Antes de empezar**

- Bloque 0 cerrado.
- Change propuesto, con un design que fije el mecanismo de reserva, la respuesta que recibe quien llama, el periodo del barrido y la tabla de transiciones del pedido.

**Se construye**

- El caso de uso de registrar a la clienta por su teléfono, probado directamente. Desde el bloque 2 lo invoca el canal.
- Reservar, liberar y vencer, con una fila por reserva, y el barrido que las vence.
- Pedido con sus cuatro estados y sus transiciones.
- Código del carrito: emisión con límite por IP y tamaño máximo, validación, consumo al apartar, 24 horas, purga de vencidos y recálculo de precio y disponibilidad en el servidor.
- El `ref` guardado junto al carrito y en el pedido.

**Puerta de salida**

- 50 reservas simultáneas del último par: 1 aceptada, 49 rechazadas y el disponible nunca baja de 0.
- Una reserva vencida devuelve el par en 60 s o menos, medido con el barrido activo.
- El tercer par simultáneo de un mismo teléfono se rechaza, y un carrito de varias variantes se aparta entero o no se aparta.
- Un código ya consumido se rechaza, leerlo 2 veces antes de apartar funciona y un precio alterado en el carrito se ignora.
- Confirmar 2 veces el mismo pedido deja 1 solo pago confirmado, y la existencia se descuenta 1 sola vez.
- Un pago sobre una reserva vencida vuelve a apartar si el par está libre y, si no, abre un caso.
- 100 % de los pedidos creados desde un carrito con `ref` lo conservan.
- Una prueba de contrato por cada puerto nuevo, y `pnpm check:full` pasa.

### Bloque 2 — Canal, agente y casos de prueba (`whatsapp-channel`, `sales-agent`)

**Antes de empezar**

- Bloque 1 cerrado.
- Los dos changes propuestos. El design de `sales-agent` fija el mecanismo del validador; el de `whatsapp-channel`, cómo se serializa por conversación.
- Cuenta de DeepSeek con saldo.

**Se construye**

- Puerto del canal y su adaptador local: el simulador de chat del panel, que permite escribir como clienta, escribir como persona y adjuntar un archivo. Son pantallas del panel y siguen la regla de interfaz.
- Registro de cada conversación, pausa del agente por chat e interruptor global.
- Puerto del modelo con dos adaptadores: uno guionado para pruebas y DeepSeek Flash.
- Herramientas del agente: buscar modelos, ver disponibilidad, leer pedido por código, apartar par, resumen del pedido (lo apartado y lo que falta para cerrar) y pasar a una persona.
- El archivo con los textos del negocio, con textos genéricos que escribe el desarrollador hasta que los socios entreguen los suyos.
- Borradores que el servidor envía o deja pendientes según el modo; respuesta fija al derivar; aviso de asistente automático en el primer mensaje.
- Validador, tope de pasos, límite global y paso a persona cuando el modelo falla.
- Recortables, punto 5 del orden de recorte: tope de gasto con alerta y límite diario de mensajes por chat.
- Casos de prueba: 20 escritos por quien construye y 20 escritos por otra persona u otro agente que no vio el validador.

**Puerta de salida**

- La prueba de contrato del canal pasa con el simulador.
- Un mensaje entrante repetido no produce una segunda respuesta, y una falla inyectada entre enviar y marcar no produce un segundo envío.
- Un mensaje escrito como persona pausa al agente en 5 s o menos, y devolver el caso lo reanuda.
- En ninguna llamada registrada al modelo aparecen el teléfono ni el nombre del contacto.
- El validador bloquea 40 de 40 respuestas sembradas con un precio, una disponibilidad o una talla que no vino de una herramienta.
- DeepSeek Flash llama a las herramientas con argumentos válidos en 20 de 20 casos, en 3 corridas seguidas.
- Respuesta del agente en 10 s o menos en el percentil 95, medida con DeepSeek sobre los 40 casos.
- Un bucle sembrado se corta al sexto paso de herramienta, y 100 % de los adjuntos pasan a una persona.

### Bloque 3 — Tienda (`shop-storefront-v2`)

**Antes de empezar**

- Bloque 1 cerrado y el simulador del bloque 2 funcionando.
- Change propuesto, con un design que fije la técnica del masonry.
- Medición elegida y anotada: Lighthouse de Chrome en perfil móvil, 3 corridas por página con su mediana, sobre catálogo y producto, con el catálogo de semilla y sus fotos (`db:seed:catalog` y `db:seed:photos`), y la línea base de la tienda actual.

**Se construye**

- Carrito en el navegador.
- «Pedir por WhatsApp» con el código del carrito. En la demo abre el simulador.
- Recortable, punto 1 del orden de recorte: portada en bento y catálogo en masonry con carga al bajar.

**Puerta de salida**

- El flujo carrito, código y mensaje en el simulador funciona a 360 px de ancho.
- Lighthouse móvil con rendimiento 90 o más, accesibilidad 95 o más y SEO 95 o más.
- LCP de 2,5 s o menos y CLS de 0,1 o menos.
- El catálogo se recorre completo sin JavaScript.
- `ux-check` sin bloqueantes.

### Bloque 4 — Panel (`admin-orders-crm`) y evaluación del agente (`sales-agent`)

**Antes de empezar**

- Bloques 1 y 2 cerrados.
- Change `admin-orders-crm` propuesto.

**Se construye**

- Tablero de casos, tomar un caso, caja de respuesta, devolver el caso al agente, confirmar el pago y cancelar.
- Lista de pedidos.
- Aviso sonoro y visual de casos sin tomar.
- Recortables, puntos 2, 3 y 4 del orden de recorte: clientes con historial, edición de los textos del agente y cola de aprobación del modo copiloto.

**Evaluación del agente.** Se corre aquí y su resultado se presenta en la reunión, pero no es parte de la puerta de este bloque. Con los chats que entreguen los socios, un tercio se usa para ajustar los textos y el resto se retiene para medir. Si llegan menos de 20, se mide con los 20 casos escritos por otra persona. Con menos de 30 casos la cifra es indicativa, no una garantía, y así se dice.

**Puerta de salida**

- Confirmar un pago en 2 toques o menos a 360 px de ancho.
- Un caso derivado aparece en el tablero en 5 s o menos, con su motivo.
- Un caso sin tomar se marca y suena a los 5 minutos, con el panel abierto.
- Tomar un caso congela su reserva, y un adjunto da 1 sola prórroga de 30 minutos.
- La respuesta escrita en el panel llega al simulador como mensaje de una persona.
- Flujos de Playwright en verde.

### Bloque 5 — Ensayo de la demo

**Antes de empezar:** bloques 1 a 4 cerrados. Solo pueden faltar los puntos del orden de recorte.

**Se hace**

- Arrancar todo en la máquina local con `pnpm dev` y los adaptadores locales.
- Cargar los datos de la demo: el inventario real si llegó, o los de prueba.
- Ensayar el guion y preparar la hoja de costos mensuales del paso 4, con el equivalente en Bs.

**Puerta de salida**

- El guion completo corre 3 veces seguidas sin pasos manuales fuera del guion.
- No se usa ningún servicio contratado salvo el modelo de IA.
- `pnpm check:full`, con Docker levantado, y el escáner de secretos pasan.

## Después de la reunión

### Piloto

Tiene dos pasos.

**Paso 1. Despliegue y conexión** (`production-deploy`)

- Contenedores, HTTPS, copias de la base y de las imágenes y guía de operación.
- Adaptador real del canal para la conexión que eligieron los socios, con la misma prueba de contrato que el simulador.
- Cola de aprobación del modo copiloto, si se recortó.
- Corrección del límite conocido del bloque 1 (`paid-order-hold`, ver «Reservas»): un pedido con el pago anotado retiene sus pares y avisa a una persona. El piloto no empieza sin ella.
- Vista previa de los enlaces de producto comprobada con la URL pública.

Puerta del paso 1: instalación desde cero en 15 min o menos; restauración de una copia en 30 min o menos; la prueba de contrato del canal pasa contra el número real; 10 de 10 enlaces de producto muestran foto, nombre y precio.

**Paso 2. Siete días de medición con clientas reales**

- Agente en modo copiloto. Se mide sobre los borradores: bloqueos del validador, rechazos y ediciones, cada uno con su motivo.
- Estados «preparado» y «entregado» del pedido, plantillas para los avisos fuera de las 24 horas y lo que decidan los socios sobre horario y avisos.
- Evaluación del agente con chats reales, si no se hizo antes.

**Puerta para lanzar**

- Al menos 30 conversaciones y 5 pedidos. Si no se alcanzan, el piloto se extiende hasta el tope que fijen los socios.
- 0 borradores con un precio, una disponibilidad o una talla inventados, contados sobre todos los borradores del piloto.
- 90 % o más de los borradores aprobados sin editar en los últimos 3 días. Esta cifra mide el trabajo del equipo con el agente; la evaluación mide las respuestas contra una pauta.
- 0 pares vendidos dos veces, contados sobre todos los pedidos del piloto.
- Evaluación: 0 datos inventados y 90 % o más de respuestas correctas, con una muestra de 10 revisada por una persona distinta del desarrollador.

Una respuesta es correcta cuando no contradice los datos de la API ni los textos del negocio y cumple las reglas del agente.

Si la puerta pasa, el agente se lanza en modo autónomo hasta la reserva y la persona sigue confirmando el pago. Si no pasa, sigue en copiloto.

### Después del lanzamiento

El change `growth-seo-analytics` reúne lo que quedó para después. Se ordena con los datos del piloto.

## Pedidos externos

| Pedido | A quién | Se necesita antes de | Si no llega |
|---|---|---|---|
| Cuenta de DeepSeek con saldo y clave | Desarrollador | Bloque 2 | La demo usa el modelo guionado y se dice así |
| Textos del negocio: envíos, pagos, cambios, tallas, horarios y dirección | Socios | La reunión | Se usan los textos genéricos |
| Chats reales de venta exportados (mínimo 20) | Socios | Bloque 4 | Se mide con los casos escritos por otra persona |
| Inventario real con fotos | Socios | Bloque 5 | Datos de prueba |
| Nombre, logo y color definitivos | Socios | Bloque 5 | Marca de semilla «Clic Moda SC» |
| Respuesta de un proveedor: ¿la coexistencia acepta +591? | Desarrollador | La reunión | Se presenta la opción B como la única que no depende de esa respuesta |
| Tarifa por mensaje de Meta para Bolivia | Desarrollador | La reunión | La hoja de costos la marca como no verificada |
| Decisión de conexión y compra de número, dominio y servidor | Socios | El piloto | No hay piloto |
| Acceso a la cuenta de Meta del negocio y método de pago en Meta | Socios | El piloto | El agente no puede enviar mensajes reales |
| DNS apuntado y alta del número real | Desarrollador y Meta | El paso 2 del piloto | La medición no empieza |

## Glosario

| Término | Significado |
|---|---|
| Bloque | Una etapa del plan, con su puerta de salida. Van en orden y no tienen fecha |
| Puerta de salida | La lista de comprobaciones medibles que cierra un bloque |
| Change | Una unidad de trabajo de OpenSpec, con su propuesta, su design y sus tareas, en `openspec/changes/` |
| Spec | La descripción de lo que el sistema debe hacer, en `openspec/specs/` |
| Design | El documento de un change que fija cómo se construye |
| Adaptador local | La implementación sin costo de un puerto, que permite correr todo sin el proveedor real |
| Simulador | El adaptador local del canal: una pantalla del panel donde se chatea como clienta o como persona |
| Modelo guionado | El adaptador local del modelo: responde con un guion fijo y solo sirve para pruebas |
| Caso | Una conversación que necesita seguimiento; es lo que muestra el tablero |
| Casos sembrados | Conversaciones de prueba escritas a propósito, con un error conocido |
| Semilla | Los datos de prueba que cargan los scripts `db:seed` |
| Piloto | El periodo con clientas reales y el agente supervisado, antes del lanzamiento |
| Copiloto | Modo en que el agente propone y una persona aprueba |
| Coexistencia | El mismo número de WhatsApp en la app del celular y en la API |
| Showroom | El almacén del negocio, donde se recogen los pedidos |
| `ref` | Código del enlace del Live; sirve para saber qué enlace vende |
| Bento | Portada hecha con un mosaico de bloques de distinto tamaño |
| Masonry | Catálogo en columnas, con tarjetas de distinta altura |
| `pnpm check` | Contrato de proyectos, secretos de todo el repositorio, lint, pruebas unitarias y build |
| `pnpm check:full` | Lo anterior más las pruebas con base de datos real y los flujos del panel |
| Hook de commit | El control que corre el contrato de proyectos, los secretos de lo que se va a commitear, lint, pruebas y build antes de aceptar un commit |
| `.ux/`, `ux-plan-review`, `ux-check` | El estándar de interfaz del proyecto y las dos revisiones que lo aplican, antes y después de construir |
| `modern-web-guidance` | Guía de prácticas web actuales que se consulta antes de escribir interfaz |
