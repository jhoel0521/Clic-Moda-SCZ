# Roadmap — Clic Moda SCZ

> Versión del 2026-12-08. Reemplaza la del 2026-12-01. Este documento dice qué se construye, en qué orden y cómo se mide. Cada change de OpenSpec dice cómo.

## Qué cambió respecto de la versión anterior

- El plan ya no cuelga de la reunión de socios del 2026-12-06: son etapas en orden, sin fechas, y cada change se cierra cuando pasa su puerta.
- El pedido nace en la tienda cuando la clienta lo confirma. WhatsApp es donde se paga, no donde se crea el pedido (decisión del dueño, 2026-12-02).
- Primero se construye todo lo que funciona sin el canal de WhatsApp. El canal, el agente y el tablero de casos pasan a la etapa 4.
- Las cuentas de clienta vuelven al plan, con el correo como identificador (decisión del dueño, 2026-12-08), y van antes de abrir la tienda al público (adoptado por defecto).
- Entran tres changes nuevos: `order-delivery`, `privacy-retention` y la segunda fase de las cuentas. `paid-order-hold` pasa a ir justo después de `web-order-flow`.

## Lo que sigue: pedidos, chat y cobro

Anotado el 2026-12-16, después de que el dueño respondió el cuestionario. Son ideas y decisiones para no olvidarlas, **sin profundizar**: nada de esto está propuesto ni construido. El detalle se define en la propuesta de cada parte. Si algo de aquí contradice el resto del documento, vale lo de aquí.

### Las nueve partes, en orden

Una a la vez. Cada una sale terminada y en uso, y su propuesta se archiva en el mismo PR que la construye. El dueño aceptó el orden; la parte 7 se agregó después, a partir de sus respuestas.

| # | Parte | Qué deja funcionando |
|---|---|---|
| 1 | Pedido en vivo | El estado cambia solo hasta «Entregado», sin recargar. Enlace corto que no se puede adivinar en el mensaje. Todos los pedidos del navegador entran a la cuenta. La foto cambia con el color |
| 2 | Almacén y despacho | Una pantalla con columnas y un toque por paso, sin ventana encima. Tres grupos: recojo con cita, Yango y terminal de mañana |
| 3 | Bandeja y chat de la tienda | Hablar con la clienta desde el panel, con mensajes como los de WhatsApp, visto y no visto |
| 4 | Pedido y cobro por el chat | Armar el pedido en el chat, mandar el QR, recibir el comprobante, confirmarlo o rechazarlo con motivo |
| 5 | Verificación con el banco | El aviso del banco junto al comprobante. Si los dos coinciden, el pago se confirma solo |
| 6 | Equipo y perfiles | Una cuenta por persona. Equipo y clientas corrigen su nombre, correo y contraseña |
| 7 | Medidas y promociones | Centímetros por talla, horma y foto con cinta métrica en cada producto. Promociones con su precio |
| 8 | Bot | Contesta solo las 24 horas, con stock real. Entiende audios y capturas |
| 9 | WhatsApp y redes | Todo en la misma bandeja: primero WhatsApp, después Instagram y Facebook, y TikTok al final |

### Lo que decidió el dueño (2026-12-16)

- El pedido nace cuando la clienta aparta el par, antes de pagar. Aceptó el recorrido, con los cambios que siguen.
- El pago se confirma solo cuando hay doble señal: el aviso del banco y la foto del comprobante que lee la IA. Sin las dos, confirma cualquiera de las tres personas.
- Se paga con un QR propio, por la tienda o por WhatsApp. Reemplaza «se paga por WhatsApp, por ahora y siempre».
- No se aceptan pagos en partes. Una persona puede acordar una excepción por el chat.
- Cualquiera del equipo puede bajar un precio y queda registrado. Lo ideal es que exista antes una promoción.
- WhatsApp es el canal principal y llegan muchos audios y capturas. Se usa un número nuevo y el antiguo sigue funcionando, porque entre 30 y 40 % llama.
- La conversación sigue aunque la clienta pase de la tienda a WhatsApp.
- En la ciudad se envía por Yango, y ella lo paga al recibir. Si lo pide, se cotiza en inDrive o Uber.
- A otros departamentos se junta lo del día y se deposita en la terminal a la mañana siguiente, con el envío por cobrar. El calzado se paga antes.
- Si hay dudas con la talla, se mandan las medidas o una foto con cinta métrica, y el equipo recibe un aviso.
- Se atiende todos los días de 8:00 a 22:00; el bot, las 24 horas. Al showroom solo se va con cita previa.
- El bot contesta todo solo. Si no está seguro, entra una persona. Trata a la clienta como ella trata, siempre con respeto. Lee sin dejar «visto». Reemplaza el modo copiloto como punto de partida.
- Todavía no hay impresora de etiquetas; se quiere a futuro.

### Lo que se propone (puede cambiar en cada propuesta)

- La confirmación automática la decide una regla del sistema, no el modelo: monto, hora y número de operación. Cada número de operación sirve una sola vez.
- La entrada de avisos de pago lleva clave y sirve para dos fuentes: el correo del banco, con un script de Google, o un proveedor de QR que avise por webhook.
- «Visto» aparece cuando una persona contesta. Quien contesta primero se queda el chat y otra persona puede tomarlo.
- La clienta escribe sin registrarse; da su nombre y su WhatsApp al apartar.
- Un botón «Seguir por WhatsApp» lleva el código de la conversación. Sin código, se la reconoce por el número del pedido.
- El bot pasa al número antiguo a quien quiere llamar.
- Se mantiene «solo la API oficial»: ni Evolution API ni OpenWA.

### Sesión larga y avisos (2026-12-17)

- La sesión larga está propuesta en `openspec/changes/long-sessions`: el panel y la tienda dejan la sesión abierta hasta 90 y 365 días sin uso, y se puede cerrar en todos los dispositivos. Falta construirla y archivarla.
- El dueño quiere avisos por navegador (nuevo pedido, nuevo mensaje). Se proponen con la parte 3. Salir los apaga en ese dispositivo y no llevan nombre ni teléfono.

### Parte 2: almacén y despacho (2026-12-17)

- **Estado:** propuesta en `openspec/changes/dispatch-board`. El código se está escribiendo en la rama local `dev`; todavía no se probó ni se publicó, y el cambio no se archivó.
- Se publica junto con el cambio de devoluciones, para que un cierre con devolución no quede sin su devolución.
- Las devoluciones son siempre en dinero, de un pedido entero o de un par: no hay saldo, crédito ni nota a favor (el dueño, 2026-12-17). Van en `openspec/changes/order-refunds`, propuesto y sin archivar. El borrado de datos a pedido va en su propio cambio, aún sin crear.
- La ficha de la clienta y el detalle del caso pasan a página con la parte 3.

### Ideas para más adelante

- Recibir llamadas por la API de WhatsApp. Meta pide un límite diario de al menos 2.000 destinatarios.
- Etiquetas de 80 mm cuando haya impresora.
- Un QR distinto por pedido, con el monto puesto.
- Cambios de talla con su propia pantalla; por ahora los ve una persona.

### Qué falta averiguar

| Qué | Quién | Para la parte |
|---|---|---|
| Con qué banco se trabaja, si avisa cada cobro por correo y si ofrece QR con aviso automático | Socios | 5 |
| Si Instagram, Facebook y TikTok son cuentas de empresa | Socios | 9 |
| Un chip que nunca haya tenido WhatsApp | Socios | 9 |
| Centímetros reales de cada talla | Socios | 7 |
| Chats reales, con audios y capturas, para probar el bot | Socios | 8 |
| Qué servicio transcribe los audios y si la IA lee bien los comprobantes de aquí | Desarrollo | 5 y 8 |
| Cuánto cobra Meta por mensaje en Bolivia después de los 1.000 gratis al mes, y si TikTok permite conectar mensajes aquí | Desarrollo | 9 |
| Decir en `/privacidad` que fotos, audios y textos van a un proveedor de fuera del país | Socios y desarrollo | 5 y 8 |

## Problema

El negocio solo vende mientras dura un Live y mientras alguien alcanza a contestar el WhatsApp. No tiene un catálogo al día, anota los pedidos en un cuaderno y puede prometer el mismo par a dos clientas mientras se confirma un pago manual.

## Objetivo

- Una tienda con el catálogo al día, donde la clienta arma su pedido, lo confirma y el sistema aparta sus pares.
- Un pedido con un código corto que el equipo encuentra en el panel, aunque la clienta no lo sepa.
- El pago con un QR propio, por la tienda o por WhatsApp. Lo confirma una persona, o el sistema cuando hay doble señal (dueño, 2026-12-16; ver «Lo que sigue: pedidos, chat y cobro»).
- Cuentas de clienta opcionales, con historial, lista de deseos y carrito guardado. Comprar nunca exige una cuenta.
- Después, un agente por WhatsApp que automatiza los pasos 4 a 6 de la línea de venta y un tablero que muestra quién atiende cada caso.
- Todo sin que el negocio pierda sus contactos ni sus llamadas de WhatsApp. Una de las dos formas de conexión desactiva las listas de difusión de la app; está explicado en «Conexión de WhatsApp».

Sigue fuera del plan: TikTok como forma de entrar, reseñas, consola del Live, banners administrables, pasarela de pago, modo oscuro y varias tiendas en una sola instalación.

## La línea de venta

Son los siete pasos que fijó el dueño el 2026-12-02.

| Paso | Qué pasa | Quién lo hace hoy | Qué automatiza después la etapa 4 |
|---|---|---|---|
| 1 | La clienta explora la tienda y arma el pedido | La clienta, en la tienda | — |
| 2 | Entra al carrito y confirma el pedido; eso valida el stock y aparta | La clienta; la API aparta | — |
| 3 | La tienda le muestra cómo pagar: por WhatsApp. Ella manda «tengo este pedido, con este código, quiero pagar» | La clienta, con el mensaje listo | — |
| 4 | Una persona busca el pedido, revisa el precio y le pasa los datos para pagar | Una persona, en «Pedidos» del panel | El agente busca el pedido por su código y pasa los datos de pago |
| 5 | La clienta paga | La clienta, fuera del sistema | El agente recibe el comprobante y lo deja a una persona |
| 6 | La persona confirma el pago en la plataforma | Una persona, en el panel | El agente alarga la espera mientras una persona valida; por ejemplo, el equipo confirma desde un bot de Telegram o de WhatsApp |
| 7 | Se coordina la entrega o el despacho | Una persona, por el chat; después con `order-delivery` | — |

También se puede escribir directo al chat sin pasar por la tienda. Hasta la etapa 4 lo atiende una persona; desde la etapa 4, el agente arma el pedido en el chat con el código del carrito (spec `cart-codes`).

## Avance

Actualizado el 2026-12-16.

«Construido y probado en local» quiere decir: el código y sus pruebas están escritos y pasaron en la máquina de desarrollo. No hay changes abiertos: los últimos cinco se archivaron el 2026-12-16 por decisión del dueño, tres de ellos con tareas sin hacer, que están en «Pendientes al archivar». La demo está publicada en Coolify con el catálogo real; no hay producción.

| Etapa | Change | Qué entrega | Estado |
|---|---|---|---|
| Hecho | `roadmap-realignment` | Orden y specs | Archivado el 2026-12-01 |
| Hecho | `orders-reservations` | Reservas, pedidos, clientas por teléfono y código del carrito | Archivado el 2026-12-02 |
| 1. La línea de venta con personas | `web-order-flow` | Pasos 1 a 6: carrito, confirmar, código del pedido, pagar por WhatsApp, «Pedidos» en el panel | Archivado el 2026-12-15. Construido y probado en local (2026-12-15). Falta la corrida final de `pnpm check:full` y las medidas en navegador de `/pedido/<id>` y del detalle del producto. Su criterio de aceptación en producción espera a `production-deploy` |
| 1 | `paid-order-hold` | Un pedido con el pago anotado retiene su par y no vence | Archivado el 2026-12-15. Construido y probado en local (2026-12-15). Falta la corrida final de `pnpm check:full` |
| 1 | `customer-accounts` | Cuentas de clienta con correo o Google, perfil con WhatsApp validado a mano, historial, lista de deseos, carrito guardado, página de privacidad | Archivado el 2026-12-15. Construido y probado en local (2026-12-15), con un emisor de Google de prueba. Falta la corrida final de `pnpm check:full` y las medidas en navegador de las páginas de cuenta. Entrar con Google de verdad espera la cuenta de Google |
| 1 | `order-delivery` | Paso 7: preparar, despachar y entregar; dirección de entrega; pantalla de Despacho | Archivado el 2026-12-15. Construido y probado en local (2026-12-15). Falta la corrida final de `pnpm check:full` |
| 2. Abrir la tienda al público | `production-deploy` | Servidor, dominio, HTTPS, copias, guía de operación, pantalla de permiso de Google | Archivado el 2026-12-16 con 8 tareas sin hacer. Construido y ensayado en local (2026-12-15), en Docker Desktop, y demo publicada en Coolify (2026-12-16). No hay servidor de producción: falta el servidor y el dominio de los socios y la cuenta de Google. Todo el grupo 6 (instalación, copias, enlaces, Google y criterio de aceptación en producción) espera eso |
| 2 | `privacy-retention` | Plazo y borrado de los datos de quien nunca pagó y de las cuentas sin uso | Archivado el 2026-12-15. Construido y probado en local (2026-12-15). El borrado viene en simulación. Falta la corrida final de `pnpm check:full` y que los socios confirmen el plazo (valor inicial 90 días) |
| 3. La tienda como la demo | `shop-storefront-v2` | Portada en bento y catálogo en masonry | Archivado el 2026-12-15. Construido y probado en local (2026-12-15). Lighthouse móvil en la máquina de desarrollo: rendimiento 100, accesibilidad 98 o 100, SEO 100, LCP de 1,45 a 1,6 s y CLS 0 en `/catalogo`, `/p/stiletto-luna` y `/`. Falta la corrida final de `pnpm check:full` |
| 4. Automatizar con WhatsApp | `whatsapp-channel` | Puerto del canal, simulador, conversaciones, pausa | Archivado el 2026-12-15. Construido y probado en local con el simulador (2026-12-15). Falta elegir la conexión de WhatsApp y construir el adaptador real, y la corrida final de `pnpm check:full` |
| 4 | `sales-agent` | Agente que automatiza los pasos 4 a 6, validador, límites, evaluación | Archivado el 2026-12-16 con 4 tareas sin hacer, sin la medición con DeepSeek: construido y probado en local con el modelo guionado (2026-12-15). Validador: la primera medida a ciegas, con 20 casos escritos por otra persona, frenó 19 de 20 respuestas falsas y dejó pasar 19 de 20 correctas; después de corregir dio 40 de 40 y 40 de 40, ya sin ser a ciegas. Falta la clave de DeepSeek, los textos del negocio, definir autónomo o copiloto y la corrida final de `pnpm check:full` |
| 4 | `admin-orders-crm` | Tablero de casos, «en cobro», pantalla de clientas, cola de aprobación | Archivado el 2026-12-15. Construido y probado en local con el simulador (2026-12-15). Falta la corrida final de `pnpm check:full`. Congelamiento de la reserva: queda el valor inicial en uso hasta que los socios decidan |
| Marca y demo | `vera-shoes-brand`, `shop-hero-and-controls`, `catalog-dynamic-filters` | Marca Vera Shoes, banner y controles de la tienda, filtros con casillas y conteos dinámicos | Archivados el 2026-12-16. Publicados en la demo |
| Marca y demo | `panel-ui-kit` | Componentes propios del panel y contraseña visible | Archivado el 2026-12-16 con 2 tareas sin hacer. Publicado en la demo |
| 4 | Segunda fase de las cuentas (sin nombre de change todavía) | Registrarse por WhatsApp y validar el número de forma automática | Sin proponer |
| Después | `growth-seo-analytics` | Analytics, SEO adicional y asistentes de IA | Sin proponer |

## Pendientes al archivar

El 2026-12-16 el dueño pidió no dejar propuestas abiertas. Estas tareas quedaron **sin hacer** al archivar; el detalle y la forma de comprobarlas están en el `tasks.md` de cada change, en `openspec/changes/archive/`.

| Change | Tarea | Qué falta | Qué espera |
|---|---|---|---|
| `production-deploy` | 6.1 a 6.4 | Servidor y DNS, instalación cronometrada, copias y restauración, 10 enlaces de producto | Servidor y dominio de los socios |
| `production-deploy` | 6.5 | Pantalla de permiso de Google | Cuenta de Google y dominio |
| `production-deploy` | 6.6 y 6.7 | Criterio de aceptación en producción y su registro aquí | Las anteriores |
| `production-deploy` | 7.7 | En la demo: un pedido completo y la IP real desde dos redes. Las fotos y la entrada del Gerente ya se comprobaron | Nada |
| `sales-agent` | 9.1 | Decir en `/privacidad` que el texto de los chats va a DeepSeek. La spec `shop-account-pages` no lo incluye: el texto está en `no-aplicado-privacidad-deepseek.md` del change archivado. Obligatorio antes de encender el agente | Decisión de los socios |
| `sales-agent` | 9.2 a 9.4 | Contrato y medición con DeepSeek, y su resultado | Clave de DeepSeek |
| `panel-ui-kit` | 6.2 y 6.3 | Peso de JavaScript por pantalla y revisión con `web-design-guidelines` | Nada |

La spec `production-deployment` describe también lo que se comprueba en el servidor real (tiempos de instalación y de restauración): hasta hacer el grupo 6, eso no está demostrado.

## Cómo se trabaja este plan

- Las etapas van en orden y no tienen fecha. Las fechas de este documento son de hechos: cuándo se decidió algo o cuándo se archivó un change.
- Ningún change empieza sin su propuesta de OpenSpec, con su design, sus archivos y sus casos de prueba. Ese detalle vive en el change, no aquí.
- Cada entregable tiene un solo change dueño: el de la tabla de «Avance».
- Cada paso de OpenSpec (proponer, corregir, aplicar, archivar) lo pide el dueño.
- Las puertas deciden: un change se cierra cuando pasa su puerta de salida, no cuando se acaba un plazo.
- Hasta `production-deploy` todo corre en una máquina local, con los adaptadores locales.

## Etapas

### Etapa 1 — La línea de venta con personas

Al cerrar esta etapa, los pasos 1 a 7 funcionan sin el canal de WhatsApp: la clienta compra en la tienda, paga por el chat y el equipo trabaja desde el panel.

#### `web-order-flow`

- **Antes de empezar:** `orders-reservations` archivado (hecho).
- **Se construye:**
  - código del pedido, pedido creado por la tienda (origen `WEB`) y vista pública por enlace secreto;
  - carrito que funciona sin JavaScript, `/carrito` para confirmar con nombre y WhatsApp, y `/pedido/<id>` con «Pagar por WhatsApp»;
  - «Pedidos» en el panel: lista, búsqueda por código, teléfono, nombre o producto, confirmar pago, cancelar y abrir el chat;
  - tope de 2 pares por teléfono también para la web, tope global de la web y límites por IP.
- **Puerta de salida** (sale de sus tareas de verificación):
  - dos pedidos web a la vez por el último par: uno queda `RESERVED`, el otro `REJECTED`, y hay una sola reserva activa;
  - tres pedidos web a la vez del mismo teléfono, un par cada uno: dos se aceptan y el tercero se rechaza por el tope;
  - recorrido completo en la API: la clienta crea el pedido; Atención lo encuentra por su código, por el producto y por los dígitos del teléfono y confirma el pago; Despacho lo ve; la vista pública dice `PAID`;
  - `check:proxy` pasa contra la tienda construida: la API recibe la IP que puso el proxy y un formulario de otro sitio responde 403;
  - `ux-check` sin bloqueantes en la tienda y en el panel; a 360 px no hay desplazamiento horizontal;
  - `pnpm check:full` pasa.
- Su criterio de aceptación en producción se comprueba con `production-deploy`.

#### `paid-order-hold`

- **Antes de empezar:** `web-order-flow` archivado. Va justo después: es pequeño y cierra la única excepción a la regla del pedido pagado. Ninguna clienta real paga antes de que esté aplicado.
- **Se construye:** un pedido con el pago anotado retiene sus pares sin vencer y, si la venta no llega a aplicarse, avisa a una persona en «Pedidos».
- **Puerta de salida:**
  - con el pago anotado y la venta sin aplicarse (aviso perdido o reintentos agotados, sembrados en una prueba), el pedido no pasa a `EXPIRED`, sus pares siguen apartados sin límite de tiempo y «Pedidos» avisa a una persona;
  - 0 pares de un pedido con el pago anotado vendidos a otro pedido en la prueba de concurrencia;
  - un pedido con el pago anotado solo sale por la venta aplicada o porque una persona lo cancela.

#### `customer-accounts`

- **Antes de empezar:** `web-order-flow` archivado, porque este change modifica capacidades que ese crea. Su plan sigue el modelo de «Cuentas de clienta».
- **Se construye:** registro y entrada con correo y contraseña o con Google; perfil con el WhatsApp, que el equipo valida a mano en el panel; historial de compras, lista de deseos y carrito guardado; la página `/privacidad`; la invitación a crear la cuenta, sin exigirla.
- **Puerta de salida** (sale del modelo de «Cuentas de clienta»):
  - una clienta entra con correo y contraseña, y con Google; dos cuentas no pueden tener el mismo correo;
  - su WhatsApp queda sin validar hasta que una persona lo valida, y dos cuentas no pueden tener el mismo número validado;
  - un pedido hecho con la sesión abierta aparece en su historial; la lista de deseos y el carrito siguen ahí al volver a entrar;
  - un pedido con sesión no cuenta para el límite por IP, y comprar sin cuenta sigue funcionando;
  - si Google prueba un correo registrado solo con contraseña, la cuenta pasa a quien entra con Google, sin la contraseña ni el WhatsApp registrados;
  - `/privacidad` existe, `ux-check` sin bloqueantes y `pnpm check:full` pasa.

#### `order-delivery`

- **Antes de empezar:** `web-order-flow` archivado.
- **Se construye:** el paso 7. Los estados «preparado» y «entregado» del pedido pagado, la dirección de entrega de un pedido a domicilio y la pantalla de Despacho, que entra por la pestaña «Pagados» de «Pedidos».
- **Puerta de salida:** Despacho marca «preparado» y «entregado» desde el teléfono; un pedido a domicilio guarda su dirección; la página de la clienta muestra el estado.

### Etapa 2 — Abrir la tienda al público

#### `production-deploy`

- **Antes de empezar:** dominio y servidor comprados, y la cuenta de Google para la pantalla de permiso (ver «Pedidos externos»).
- **Se construye:** contenedores, HTTPS, copias de la base y de las imágenes, guía de operación, dominio apuntado a la tienda, vista previa de los enlaces de producto y la pantalla de permiso de Google con el enlace a `/privacidad`.
- **Puerta de salida:**
  - instalación desde cero en 15 min o menos; restauración de una copia en 30 min o menos;
  - 10 de 10 enlaces de producto muestran foto, nombre y precio;
  - criterio de aceptación de `web-order-flow`, en producción: un pedido desde un teléfono, su código en el panel, confirmar el pago y «Pagado» en la página de la clienta; dos pedidos desde dos redes distintas no comparten el límite por IP; el registro de la API no muestra el aviso de «sin IP»;
  - la pantalla de permiso de Google está publicada y enlaza `/privacidad`.

#### `privacy-retention`

- **Antes de empezar:** el plazo de borrado, confirmado o no por los socios (valor inicial 90 días).
- **Se construye:** el plazo y el borrado de los datos de contacto de quien nunca pagó y de las cuentas sin uso.
- **Puerta de salida:** los datos de contacto de un pedido nunca pagado se borran al cumplirse el plazo, y la página de privacidad dice ese plazo.

#### Puerta «Abrir la tienda al público»

- Cerrados `web-order-flow`, `paid-order-hold`, `customer-accounts` y `production-deploy`.
- El inventario real cargado.
- Un pedido real de punta a punta hecho por el equipo en producción.

`order-delivery` y `privacy-retention` van en ese orden, pero no frenan la apertura. Mientras no estén, la entrega se coordina por el chat y el borrado de datos se hace a pedido, como dice la página de privacidad.

### Etapa 3 — La tienda como la demo (`shop-storefront-v2`)

No frena la apertura. Si los socios quieren abrir con el aspecto de la demo, se adelanta.

- **Antes de empezar:** `web-order-flow` archivado; el change propuesto, con un design que fije la técnica del masonry; la medición elegida y anotada: Lighthouse de Chrome en perfil móvil, 3 corridas por página con su mediana, sobre catálogo y producto, con el catálogo de semilla y sus fotos (`db:seed:catalog` y `db:seed:photos`), y la línea base de la tienda actual.
- **Se construye:** la portada en bento y el catálogo en masonry que sigue cargando al bajar, con la paginación por enlaces como respaldo sin JavaScript.
- **Puerta de salida:**
  - Lighthouse móvil con rendimiento 90 o más, accesibilidad 95 o más y SEO 95 o más;
  - LCP de 2,5 s o menos y CLS de 0,1 o menos;
  - el catálogo se recorre completo sin JavaScript;
  - `ux-check` sin bloqueantes.

### Etapa 4 — Automatizar con WhatsApp

Conserva lo que el plan anterior decía del canal, el agente y el tablero, con un cambio de fondo: el pedido nace en la tienda cuando la clienta confirma. El agente no crea el pedido al leer un código de carrito en el recorrido principal. Busca el pedido por su código cuando ella escribe, pasa los datos de pago, recibe el comprobante y lo deja a una persona, o alarga la espera. El código del carrito queda para quien escribe directo al chat sin pasar por la tienda.

#### `whatsapp-channel` y `sales-agent`

- **Antes de empezar:** etapa 1 cerrada; los dos changes propuestos (el design de `sales-agent` fija el mecanismo del validador; el de `whatsapp-channel`, cómo se serializa por conversación); cuenta de DeepSeek con saldo.
- **Se construye:**
  - puerto del canal y su adaptador local: el simulador de chat del panel, donde se escribe como clienta o como persona y se adjunta un archivo;
  - registro de cada conversación, pausa del agente por chat e interruptor global;
  - puerto del modelo con dos adaptadores: uno guionado para pruebas y DeepSeek Flash;
  - herramientas del agente: buscar modelos, ver disponibilidad, buscar un pedido por su código, leer un carrito por su código, apartar par, resumen del pedido y pasar a una persona;
  - el archivo con los textos del negocio, con textos genéricos hasta que los socios entreguen los suyos;
  - borradores que el servidor envía o deja pendientes según el modo, respuesta fija al derivar y aviso de asistente automático;
  - validador, tope de pasos, tope de gasto con alerta, límite diario de mensajes por chat, límite global y paso a persona cuando el modelo falla;
  - casos de prueba: 20 escritos por quien construye y 20 por otra persona u otro agente que no vio el validador.
- **Puerta de salida:**
  - la prueba de contrato del canal pasa con el simulador;
  - un mensaje entrante repetido no produce una segunda respuesta, y una falla inyectada entre enviar y marcar no produce un segundo envío;
  - un mensaje escrito como persona pausa al agente en 5 s o menos, y devolver el caso lo reanuda;
  - en ninguna llamada registrada al modelo aparecen el teléfono ni el nombre del contacto;
  - el validador bloquea 40 de 40 respuestas sembradas con un precio, una disponibilidad o una talla que no vino de una herramienta;
  - DeepSeek Flash llama a las herramientas con argumentos válidos en 20 de 20 casos, en 3 corridas seguidas;
  - respuesta del agente en 10 s o menos en el percentil 95, medida con DeepSeek sobre los 40 casos;
  - un bucle sembrado se corta al sexto paso de herramienta, y 100 % de los adjuntos pasan a una persona.

#### `admin-orders-crm`

- **Antes de empezar:** `whatsapp-channel` y `sales-agent` cerrados. Reutiliza la lista de «Pedidos» de `web-order-flow`.
- **Se construye:** tablero de casos, tomar un caso, caja de respuesta y devolver el caso al agente; «en cobro» (tomar el pedido alarga su reserva); aviso sonoro y visual de casos sin tomar; pantalla de clientas con historial, edición de los textos del agente y cola de aprobación del modo copiloto.
- **Puerta de salida:**
  - confirmar un pago en 2 toques o menos a 360 px de ancho;
  - un caso derivado aparece en el tablero en 5 s o menos, con su motivo;
  - un caso sin tomar se marca y suena a los 5 minutos, con el panel abierto;
  - tomar un caso congela su reserva, y un adjunto da 1 sola prórroga de 30 minutos;
  - la respuesta escrita en el panel llega al simulador como mensaje de una persona;
  - flujos de Playwright en verde.

**Evaluación del agente** (`sales-agent`). Con los chats que entreguen los socios, un tercio se usa para ajustar los textos y el resto se retiene para medir. Si llegan menos de 20, se mide con los 20 casos escritos por otra persona. Con menos de 30 casos la cifra es indicativa, no una garantía, y así se dice.

#### Segunda fase de las cuentas

El dueño la llamó «etapa 2 de las cuentas». Registrarse por WhatsApp y validar el número de forma automática. Necesita `whatsapp-channel`. Su puerta la fija su propuesta.

#### Piloto y lanzamiento del agente

- **Antes de empezar:** la conexión de WhatsApp elegida, el número dado de alta y el adaptador real del canal construido. Su puerta: la prueba de contrato del canal pasa contra el número real.
- **Se hace:** siete días de medición con clientas reales, con el agente en modo copiloto, sobre los borradores (bloqueos del validador, rechazos y ediciones, cada uno con su motivo); plantillas para los avisos fuera de las 24 horas; lo que decidan los socios sobre horario y avisos; la evaluación con chats reales, si no se hizo antes.
- **Puerta para lanzar:**
  - al menos 30 conversaciones y 5 pedidos; si no se alcanzan, el piloto se extiende hasta el tope que fijen los socios;
  - 0 borradores con un precio, una disponibilidad o una talla inventados, contados sobre todos los borradores del piloto;
  - 90 % o más de los borradores aprobados sin editar en los últimos 3 días. Esta cifra mide el trabajo del equipo con el agente; la evaluación mide las respuestas contra una pauta;
  - 0 pares vendidos dos veces, contados sobre todos los pedidos del piloto;
  - evaluación: 0 datos inventados y 90 % o más de respuestas correctas, con una muestra de 10 revisada por una persona distinta del desarrollador.

Una respuesta es correcta cuando no contradice los datos de la API ni los textos del negocio y cumple las reglas del agente. Si la puerta pasa, el agente se lanza en modo autónomo hasta la reserva y la persona sigue confirmando el pago. Si no pasa, sigue en copiloto.

### Después — `growth-seo-analytics`

Analytics con la compra enviada desde el servidor, Search Console, perfil de negocio en Google, datos estructurados de lista y de negocio, visibilidad en asistentes de IA (rastreadores, feed de productos, servidor MCP y solicitudes de listado), cupones por Live e importación del historial de chats. Se ordena con los datos del piloto.

## Reglas del negocio

### Pedido y reservas

- Una reserva es un par apartado para un pedido, con su vencimiento según el reloj del servidor. Dura 30 minutos; es un valor inicial y se cambia por configuración. Un pedido se aparta entero o no se aparta.
- Reservar es un comando de la cola de stock, en el carril de la variante, con el mismo orden de llegada que los ingresos, salidas y ajustes. Crear un pedido y confirmar el pago esperan hasta 5 segundos y, si la espera se agota, responden 202 con el pedido en tránsito.
- Un barrido periódico vence las reservas, con un periodo menor que 60 segundos.
- El pedido tiene siete estados: `RESERVING`, `RESERVED`, `CONFIRMING`, `PAID`, `CANCELLED`, `EXPIRED` y `REJECTED`. `RESERVING` y `CONFIRMING` son de tránsito. Confirmar y cancelar se pueden repetir sin efecto, y confirmar descuenta la existencia una sola vez. «Preparado» y «entregado» llegan con `order-delivery`.
- Un pago sobre una reserva vencida nunca deja el disponible en negativo: si el par sigue libre el pedido vuelve a apartado con el aviso de confirmar otra vez y, si no, una persona ofrece otro par o devuelve el dinero.
- Solo una persona congela el vencimiento, al tomar el caso o al marcar «comprobante recibido», con un tope de 24 horas. Un adjunto en un chat con un par apartado da una sola prórroga de 30 minutos. Las dos cosas llegan con `admin-orders-crm`.
- **Un pedido pagado no vence y su par no se revende** (dueño, 2026-12-02). Lo que se registró como pagado se entrega o se devuelve el dinero (dueño, 2026-12-08).
- **Excepción temporal.** `paid-order-hold` está construido y probado en local desde el 2026-12-15, archivado el 2026-12-15, pero no publicado. Hasta que se publique, si la venta de un pedido con el pago anotado no llega a aplicarse (aviso perdido o reintentos agotados), el pedido pasa a `EXPIRED` y el par vuelve a la venta. «Pedidos» lo marca con un aviso destacado y su procedimiento. Ninguna clienta real paga antes de `paid-order-hold`.

### Código del pedido

- El código es `A-0001` a `A-9999`, después `B-0001`, y sale del número del pedido.
- Se lee sin importar mayúsculas, espacios, guion ni ceros a la izquierda: `a12` es `A-0012`.
- La clienta puede no saberlo: el equipo busca también por teléfono, nombre o producto.

### Topes y abuso

| Tope | Valor | A quién vale |
|---|---|---|
| Pares apartados por teléfono | 2 | Pedidos de la tienda y del agente; el personal no tiene tope |
| Pedidos por IP | 20 en 10 minutos | Solo a quien compra sin cuenta (dueño, 2026-12-08) |
| Pedidos por cuenta | 20 en 10 minutos | Quien compra con la sesión abierta; no cuenta en el cupo de la IP |
| Pares apartados por cuenta | 2, igual que por teléfono | Los pedidos hechos con la sesión abierta |
| Intentos de entrar a una cuenta | 10 por correo y 30 por IP en 10 minutos | Cuentas de clienta |
| Pares apartados sin pago desde la web | 200, configurable | Todos los pedidos de la tienda juntos |

- El panel muestra a Atención y al Gerente cuántos pares están apartados sin pago desde la web, de cuántos permitidos y en cuántos pedidos.
- Al llenarse el tope global, la tienda no crea el pedido y ofrece escribir por WhatsApp.

### Cuentas de clienta

- Comprar nunca exige una cuenta (dueño, 2026-12-02), pero hay que incentivar que las clientas se creen una (dueño, 2026-12-08).
- La cuenta da historial de compras, lista de deseos y carrito guardado.
- El correo es el identificador único de la cuenta. Se entra con correo y contraseña o con Google.
- Después de registrarse, la clienta completa su perfil y da su WhatsApp. El equipo lo valida a mano, no con un mensaje automático, porque validar un WhatsApp de forma automática es caro.
- Un número es único solo cuando está validado.
- Al validar el número, la cuenta recibe los pedidos de la tienda hechos antes con ese número.
- Quien olvida su contraseña escribe a la tienda: el equipo crea un enlace de un solo uso y lo manda a su WhatsApp.
- Si Google prueba un correo que alguien registró solo con contraseña, la cuenta pasa a quien entra con Google: pierde la contraseña y el WhatsApp registrado.
- La segunda fase (registrarse por WhatsApp y validar el número de forma automática) va en la etapa 4.

### Privacidad

- Una política de privacidad clara y básica, en `/privacidad`. Google la pide para entrar con Google.
- El pie de la tienda dice para qué se usan el nombre y el WhatsApp. Solo promete lo que se cumple.
- Mientras no esté `privacy-retention`, el borrado de datos se hace a pedido. Después, los datos de contacto de quien nunca pagó se borran al cumplirse el plazo.
- El Gerente borra una cuenta cuando la clienta lo pide por WhatsApp, en 7 días como máximo. Sus pedidos quedan, sin la cuenta.

### Código del carrito (para el agente)

- Es la entrada de quien escribe directo al chat sin pasar por la tienda. Ya está construido (spec `cart-codes`) y lo usa el agente desde la etapa 4.
- La API guarda las variantes y cantidades y devuelve un código corto, que no se puede adivinar, vale 24 horas y se consume al crear el pedido. Precio y disponibilidad se recalculan siempre en el servidor.
- La emisión tiene un límite por IP y un tamaño máximo, y los carritos vencidos se purgan al emitir.
- Es distinto del `ref`, que identifica el enlace del Live y pasa al pedido.

### Reglas del agente

- Precio, tallas y stock salen siempre de una consulta en vivo a la API, nunca de la memoria del modelo.
- Envíos, formas de pago, cambios, guía de tallas, horarios y dirección salen de textos que escribe el equipo. Son pocas páginas y van completas en las instrucciones del agente.
- El agente no puede cambiar precios, inventar descuentos, confirmar pagos ni ofrecer un par sin stock. Solo aparta a través de la API, y es el servidor, no el modelo, quien pone el teléfono y el chat en cada llamada a una herramienta.
- Un validador revisa cada respuesta antes de enviarla. Bloquea toda respuesta que mencione un precio, una disponibilidad o una talla que no haya salido de una herramienta en esa conversación, y el caso pasa a una persona.
- El agente pasa el caso a una persona cuando hay un reclamo, piden hablar con alguien, piden una llamada, la pregunta está fuera de sus reglas o alguien intenta que se salte una regla. Al derivar, el sistema envía una respuesta fija que no escribe el modelo: «Te atiende una persona del equipo en unos minutos».
- Todo adjunto pasa a una persona sin que el modelo lo interprete. Así se reciben los comprobantes de pago. Cambia con las partes 5 y 8 de «Lo que sigue»; hasta entonces vale esta regla.
- Cuando una persona escribe en un chat, el agente deja de responder en ese chat hasta que la persona devuelve el caso o lo cierra.
- El primer mensaje del agente avisa que es un asistente automático.
- Un interruptor en el panel apaga el agente y pasa todos los chats a personas.

### Seguridad y datos

- Al modelo van el texto de la conversación y los resultados de las herramientas. No van el teléfono ni el nombre del contacto. El proveedor del modelo es un tercero fuera del país. El texto de la clienta se trata como datos, no como instrucciones.
- Ninguna ruta pública muestra el teléfono ni el nombre de la clienta.
- Los chats reales que se usan para evaluar los anonimiza el desarrollador antes de usarlos y no se suben al repositorio.
- Los adjuntos se guardan en almacenamiento privado, separado de las imágenes del catálogo, y los ven quienes confirman pagos.
- Límites iniciales del agente: 40 mensajes por chat al día, 6 pasos de herramienta por respuesta y un límite global de llamadas al modelo por minuto.
- Tope de gasto del modelo: US$10 al mes, con alerta al 80 % y corte. Al cortar, todos los chats pasan a personas.
- Cada mensaje entrante se procesa una sola vez y en orden por conversación. La respuesta se guarda como pendiente antes de enviarse y, si no se sabe si salió, el caso pasa a una persona. Si el modelo falla o tarda demasiado, también.

### Tablero de casos

- Un caso es una conversación que necesita seguimiento. El tablero ordena conversaciones; el pedido tiene su propio estado.
- Columnas: agente atendiendo, espera a una persona, persona atendiendo, apartado en espera de pago y cerrado. Si le corresponden dos, gana la que pide que una persona actúe.
- Cada tarjeta muestra el motivo de la derivación, quién la tomó y cuánto lleva esperando.
- Desde el caso, la persona responde con una caja de respuesta del panel.
- Si nadie toma un caso en 5 minutos, la tarjeta se marca y el panel emite un aviso sonoro y visual.
- El equipo son 3 personas, no áreas. Atención y Gerente confirman pagos y cancelan; Despacho ve los pedidos pagados con el teléfono de la clienta y abre el chat.

### Modo copiloto

En modo copiloto el agente no envía nada por su cuenta: escribe un borrador y una persona lo aprueba, lo corrige o lo rechaza desde el tablero. El modo se cambia por configuración. En el simulador el agente envía directo; en el piloto corre en copiloto.

### Tienda

- Primero el carrito, confirmar el pedido y «Pagar por WhatsApp» sobre el catálogo paginado que ya existe (`web-order-flow`); después, la portada en bento y el catálogo en masonry que les gustó a los socios en la demo (`shop-storefront-v2`). Todo funciona sin JavaScript.

## El negocio hoy

- Vende zapatos en Santa Cruz (Bolivia). Solo vende durante los Lives de TikTok e Instagram y cierra todo por WhatsApp, muchas veces con una llamada.
- El pago es manual. Trabajan 3 personas y anotan los pedidos en un cuaderno. Venden menos de 5 mil Bs al mes.
- El almacén funciona también como showroom, y ahí se recogen los pedidos.
- El catálogo que comparten tiene 8 meses de atraso.
- El desarrollador es socio del negocio. Por eso la evaluación del agente la revisa también otra persona.

## Estado de lo construido al 2026-12-15

- **Resumen del 2026-12-15:** los diez changes de las etapas 1 a 4 están construidos y probados en local (la API con sus pruebas contra Postgres, el panel y la tienda con sus pruebas de navegador, Lighthouse y `check:proxy`). Los ocho completos se archivaron el 2026-12-15 (`sales-agent` y `production-deploy`, el 2026-12-16); ese día ninguno estaba publicado, y `production-deploy` solo se ensayó en Docker Desktop. Faltan, y no dependen del código: el servidor y el dominio, la cuenta de Google, la clave de DeepSeek con los textos del negocio y la definición de autónomo o copiloto, y la elección de la conexión de WhatsApp. Tampoco se probó con lectores de pantalla, teléfonos ni WhatsApp reales.
- **Lo que había al 2026-12-08, antes de esas piezas.**
- **API (NestJS, hexagonal):** inicio de sesión del personal con roles (Gerente, Despacho, Atención); categorías, modelos con variantes de color y talla, precio por variante y fotos; inventario con cola de comandos atómica, tipos de movimiento y eventos de dominio con entregas y reintentos; imágenes con formatos para compartir; configuración de marca y contacto. Desde `orders-reservations`: reservas en la misma cola con un barrido que las vence, pedidos con sus siete estados y confirmación de pago, registro de la clienta por su teléfono y código del carrito.
- **Panel (Astro con islas React):** inventario en matriz color por talla, productos, categorías, imágenes, configuración y tipos de movimiento.
- **Tienda (Astro):** portada, catálogo paginado con filtros, detalle con consulta por WhatsApp, contacto, `sitemap.xml`, `robots.txt`, datos estructurados de producto y código `ref` del enlace en una cookie.
- **Despliegue:** hay un Dockerfile por proyecto, pero no hay despliegue de producción.
- **Al 2026-12-08 no existía:** carrito en la tienda, pedido desde la tienda, código del pedido, «Pedidos» en el panel, cuentas de clienta, canal de WhatsApp, agente ni tablero. Hoy existen en local, con el canal de WhatsApp solo como simulador y el agente solo con el modelo guionado.
- **No existe todavía:** un servidor y un dominio, el adaptador real del canal de WhatsApp, el modelo DeepSeek real, la pantalla de permiso de Google y la segunda fase de las cuentas.

## Arquitectura objetivo

```text
 TikTok Live / Instagram
          |
          v
 +--------------------+  1-2 confirma el pedido  +------------------------------+
 | Tienda (Astro)     |------------------------->| API NestJS, unica fuente     |
 | catalogo, carrito, |<-- pedido y su codigo ---| existe: catalogo, inventario,|
 | pedido, cuenta     |                          | reservas, pedidos, clientas  |
 +---------+----------+                          | nuevo: pedido web, cuentas,  |
           | 3 "Pagar por WhatsApp"              | entrega; etapa 4: canal,     |
           v                                     | conversaciones y agente      |
 +--------------------+  etapa 4: canal oficial  |                              |
 | Chat de WhatsApp:  |------------------------->|                              |
 | aqui se paga (5)   |                          +------------------------------+
 +--------------------+                                 ^             |
                                                        |             v etapa 4
 +----------------------------+  4 y 6: busca y confirma|    modelo de lenguaje
 | Panel (Astro): pedidos,    |-------------------------+    con herramientas
 | cuentas; etapa 4: tablero  |
 +----------------------------+
```

La tienda crea el pedido en la API. WhatsApp es donde se paga. Tienda y panel llaman a la API para las reglas de negocio, salvo las copias acotadas que documenta `services/api/ARCHITECTURE.md`. El navegador solo habla con la tienda o con el panel.

## Reglas transversales

- **Arquitectura hexagonal en la API** (`services/api/ARCHITECTURE.md`): `src/<contexto>/{domain,application,infrastructure}`, dependencias hacia adentro, puertos con interfaz y token, prueba de contrato por puerto.
- **Todo proveedor externo entra por un puerto con dos adaptadores:** uno local sin costo y el real. La misma prueba de contrato corre contra el local y, cuando el proveedor ya está contratado, contra el real. El adaptador se elige por configuración. No se crea un puerto para un proveedor que todavía no se integra.
- **El servidor es el único árbitro de las reservas:** orden por reloj del servidor, escritura atómica en base de datos y vencimientos guardados en base de datos.
- **Calidad:** el hook de commit corre el contrato de proyectos, el escáner de secretos sobre lo que se va a commitear, lint, pruebas y build de los tres proyectos; funciones de 25 líneas como máximo; nunca `--no-verify`.
- **Interfaz:** estándar de `.ux/`, `ux-plan-review` antes de aprobar un plan de interfaz, `modern-web-guidance` antes de escribir HTML, CSS o JavaScript de cliente y `ux-check` al terminar. Vale también para las pantallas del panel.
- **Solo la API oficial de WhatsApp.** No se usan herramientas no oficiales que se conectan por código QR.

## Puertos y adaptadores

| Dependencia externa | Adaptador local, sin costo | Adaptador real | Cuándo se construye el real |
|---|---|---|---|
| Imágenes | Disco (también en producción, desde `production-deploy`) | Almacenamiento S3 (SeaweedFS, solo en desarrollo y pruebas) | Ya existe |
| Canal de WhatsApp | Simulador de chat en el panel | Cloud API directo con Meta, o un proveedor con coexistencia | En la etapa 4, después de que los socios elijan la conexión |
| Modelo de IA | Modelo guionado para pruebas | DeepSeek Flash | En la etapa 4, con `sales-agent` |

Analytics, un sistema contable o un CRM de terceros, si algún día hacen falta, se conectan como suscriptores de los eventos que la API publica hoy (los de stock) o publicará.

## Conexión de WhatsApp: las dos opciones

La elección es de la etapa 4 y sigue abierta (ver «Decisiones abiertas»). Las dos usan la API oficial de WhatsApp.

Coexistencia quiere decir que el mismo número queda a la vez en la app WhatsApp Business del celular y en la API. El agente responde por la API y el equipo sigue viendo y usando la app.

| | A. El mismo número (coexistencia) | B. Un número nuevo para el agente |
|---|---|---|
| Qué ve la clienta | El número de siempre | Un número nuevo |
| App, contactos y llamadas del negocio | Siguen en la app; los chats 1 a 1 se ven en los dos lados | No se tocan |
| Dónde responde el equipo | En la app o en el panel | En el panel; ese número no tiene app |
| Qué se pierde | Las listas de difusión de la app | Nada |
| Costo fijo | Un proveedor autorizado por Meta: desde US$59 al mes (precio público de 360dialog, consultado el 2026-12-01; el equivalente en Bs no está calculado) | Ninguno |
| Pendiente | No está confirmado que acepte números de Bolivia (+591) | Comprar un chip que no esté registrado en WhatsApp |

En las dos, Meta cobra los mensajes que envía el agente. Según la documentación de precios de Meta consultada el 2026-12-01, desde el 2026-10-01 son gratis los primeros 1.000 mensajes de servicio al mes por número y después se cobran; para que sigan saliendo hace falta un método de pago en Meta. La tarifa por mensaje para Bolivia no está verificada y es un pedido externo.

Después del último mensaje de la clienta, el negocio puede escribirle con libertad durante 24 horas. Pasado ese plazo necesita una plantilla aprobada por Meta. Los avisos que el sistema envía fuera de ese plazo usan plantillas y se preparan en el piloto. El plan se apoya en eso: la clienta es quien empieza el chat (dueño, 2026-12-09).

## Alternativas descartadas

| Decisión tomada | Alternativa | Por qué se descartó |
|---|---|---|
| Construir el CRM en casa | Odoo Community | No trae WhatsApp ni agente, obliga a migrar el catálogo y el stock ya construidos y su panel no está pensado para el celular |
| Construir el CRM en casa | Un CRM comprado (Kommo y similares) | Mensualidad por usuario y funciones que no se pidieron |
| Construir el CRM en casa | Chatwoot | Duplica la app del celular, no maneja llamadas y pide un servidor más grande |
| API oficial de WhatsApp | Herramientas no oficiales por código QR | Van contra las condiciones de WhatsApp y el número puede ser bloqueado |
| DeepSeek Flash | Otros modelos | Lo eligió el socio por costo. Queda detrás de un puerto y sigue solo si pasa las pruebas de `sales-agent` y la evaluación |
| Bucle del agente dentro de la API | Un servicio de agentes gestionado por un proveedor | Ataría el agente a un proveedor de modelos. A cambio, el agente comparte proceso con la API |
| Textos del negocio en las instrucciones | Un buscador vectorial | Son pocas páginas y caben completas; un buscador añade una pieza que mantener |
| El pedido nace en la tienda al confirmar; el código del carrito queda para el chat directo | El agente crea el pedido al leer el código del carrito | La línea de venta tiene que funcionar sin el canal de WhatsApp (dueño, 2026-12-02). Así el par ya está apartado cuando la clienta escribe y el equipo busca el pedido por su código |
| Pedido con código, precio y stock recalculados en el servidor | Mensaje con modelos y cantidades escritos | Un mensaje escrito se puede alterar; el código permite guardar el `ref` |
| Una fila por reserva, con vencimiento | Solo el contador `reserved` | El contador no dice de quién es cada reserva ni cuándo vence |
| Vencimiento por barrido | Vencer al consultar | Al consultar, un par vencido sigue apartado hasta que alguien lo mira |
| Piloto en copiloto | Lanzar en autónomo | Un error del agente con una clienta real cuesta una venta; el copiloto permite medirlo antes |

## Decisiones

### Cerradas

- Se construye en casa. No se adopta Odoo ni un CRM comprado.
- Solo la API oficial de WhatsApp.
- El modelo es DeepSeek Flash, elegido por el socio por costo, detrás de un puerto. Sigue si llama bien a las herramientas y pasa la evaluación. Si no, se cambia el adaptador por otro modelo que pase las mismas pruebas.
- El bucle del agente corre dentro de la API.
- El plan no tiene fechas: etapas en orden, cerradas por sus puertas.
- Se conserva el código del carrito, para quien escribe directo al chat.
- 2026-12-02: la línea de venta de siete pasos. «Se paga por WhatsApp, por ahora y siempre» se reemplazó el 2026-12-16: ver «Lo que sigue: pedidos, chat y cobro».
- 2026-12-02: primero se construye todo lo que funciona sin el canal de WhatsApp; el canal y el agente van después.
- 2026-12-02: un pedido pagado no vence y su par no se revende. Comprar nunca exige una cuenta.
- 2026-12-08: el código del pedido es `A-0001` a `A-9999`, después `B-0001`. El equipo busca también por teléfono, nombre o producto.
- 2026-12-08: el límite por IP vale solo para quien compra sin cuenta. Hay que incentivar que se creen una cuenta.
- 2026-12-08: las cuentas de clienta se quieren ya: cuenta, historial de compras, lista de deseos y carrito guardado. El correo es su identificador único; se entra con correo y contraseña o con Google.
- 2026-12-08: el WhatsApp del perfil lo valida el equipo a mano y un número es único solo cuando está validado. Registrarse por WhatsApp y validarlo de forma automática va después, en la segunda fase de las cuentas.
- 2026-12-08: lo que se registró como pagado no se revende: se entrega o se devuelve el dinero.
- 2026-12-08: el equipo son 3 personas, no áreas. Despacho también ve el teléfono de la clienta y abre el chat.
- 2026-12-08: una política de privacidad clara y básica.
- 2026-12-08: un tope global de pares apartados sin pago desde la web, configurable, con su volumen visible en el panel.
- 2026-12-09: no se fijó un máximo de gasto mensual para WhatsApp. Lo que se quiere es el CRM. El chip para un número nuevo no se compró. Se aprovecha que la clienta es quien empieza el chat.

### Adoptadas por defecto

Valen mientras el dueño no las cambie.

- `paid-order-hold` es un change propio, justo después de `web-order-flow`.
- El tope global de la web empieza en 200 pares.
- Las cuentas van antes de abrir la tienda al público.
- El paso 7 es el change `order-delivery`.
- Si Google prueba un correo que alguien registró solo con contraseña, la cuenta pasa a quien entra con Google: pierde la contraseña y el WhatsApp registrado.
- El registro avisa «Ese correo ya tiene cuenta». Deja averiguar qué correos tienen cuenta; se acepta porque ayuda a la clienta que olvidó la suya.
- Al validar un número, la cuenta recibe los pedidos de la tienda hechos antes con ese número.
- Una cuenta aparta como máximo los mismos pares que un teléfono y hace como máximo 20 pedidos en 10 minutos.
- El Gerente borra una cuenta a pedido de la clienta, en 7 días como máximo.
- El plazo de borrado empieza en 90 días.
- El agente atiende las dos entradas: el pedido hecho en la tienda, por su código, y el chat directo.
- El piloto corre en modo copiloto. Reemplazada el 2026-12-16: el dueño quiere que el bot conteste solo; ver «Lo que sigue: pedidos, chat y cobro».

### Abiertas

| Decisión | Opciones | Valor inicial | Quién y cuándo |
|---|---|---|---|
| **Resuelta el 2026-12-16: B, número nuevo.** Conexión de WhatsApp y, si se elige B, si el equipo responde desde el panel | A (coexistencia) o B (número nuevo) | Ninguno; se construye contra el simulador. Con B, el equipo responde desde el panel | Socios, antes de la etapa 4. Al 2026-12-09 no se compró el chip de la opción B |
| Qué datos de pago se pasan por WhatsApp | Transferencia, QR u otro medio, con el comprobante por el chat | Transferencia o QR con comprobante por chat | Socios, antes de abrir la tienda al público |
| Duración de la reserva | La que fijen los socios | 30 minutos | Socios, antes de abrir la tienda al público |
| Qué congela una reserva y tope del congelamiento | Solo una persona; una persona y prórroga por adjunto; cualquier adjunto | Una persona, prórroga única de 30 minutos por adjunto, tope de 24 horas | Socios, antes de `admin-orders-crm` |
| Si el pedido con cuenta tiene un límite propio | Un límite por cuenta, o ninguno | Sí: 20 pedidos en 10 minutos y 2 pares apartados por cuenta (design de `customer-accounts`, D11 y D12) | Dueño, al aprobar ese design |
| A nombre de quién se registra la app de Google y con qué dominio | La cuenta del dueño u otra | Sin fijar | Dueño, antes de `production-deploy` |
| Plazo de borrado de los datos de quien nunca pagó, y qué se borra de una cuenta sin uso y cuándo | Los que fijen los socios | 90 días; las cuentas sin uso, sin fijar | Socios, antes de `privacy-retention` |
| Si la etapa 3 se adelanta a la apertura | Abrir con la tienda actual, o con el aspecto de la demo | Abrir con la tienda actual | Socios, antes de abrir la tienda al público |
| Límites del agente | Los que fijen los socios | 40 mensajes por chat al día, US$10 al mes | Socios, antes del piloto |
| **Horario resuelto el 2026-12-16: 8:00 a 22:00, todos los días.** Horario de atención, mensaje fuera de horario y aviso de casos sin tomar | Sonido en el panel abierto; aviso al celular; mensaje al número del equipo | Sonido en el panel abierto | Socios, antes del piloto |
| Cuánto se guardan chats y comprobantes | 30 días, 90 días, o hasta cerrar el pedido más un plazo | 90 días | Socios, antes del piloto |
| Extensión del piloto si no hay volumen | Tope de 14 días, bajar la meta, o sin tope | Tope de 14 días | Socios, al empezar el piloto |
| **Resuelta el 2026-12-16: autónomo.** Modo del lanzamiento del agente | Autónomo hasta la reserva, o copiloto | Lo decide la puerta del piloto | Al cerrar el piloto |

## Riesgos y plan B

| Riesgo | Cómo se nota | Plan B |
|---|---|---|
| Un pedido con el pago anotado vence mientras no esté `paid-order-hold` | La venta no se aplica y el pedido pasa a `EXPIRED` | Aviso destacado en «Pedidos» con su procedimiento; ninguna clienta real paga antes de `paid-order-hold` |
| El tope global se llena en un Live | Clientas nuevas leen «Hay muchos pedidos en este momento» | El panel muestra el volumen y el dueño sube el tope sin tocar código |
| Teléfono ajeno | Alguien aparta 2 pares con el número de otra persona y la deja sin cupo hasta que venzan | El mensaje del tope no dice de quién son los pares; el equipo escribe solo si la clienta escribió primero; el tope global limita el daño |
| Clientas que comparten IP | En un Live, varias chocan con el límite por IP | El dueño sube el límite sin tocar código; con cuenta, el límite por IP no vale |
| Correo de la cuenta sin verificar | Alguien registra con contraseña un correo que no es suyo | Si la dueña del correo entra con Google, la cuenta pasa a ella sin la contraseña ni el WhatsApp registrados |
| Un teléfono no identifica a una sola persona | Número compartido o clienta que cambia de número | El pedido guarda el nombre de quien recibe y la persona que confirma lo verifica; el número es único solo cuando está validado |
| Datos personales sin plazo de borrado | Se guardan nombre y teléfono de quien nunca pagó | Borrado a pedido según la página de privacidad, hasta `privacy-retention` |
| La persona tarda más que la reserva en cobrar | La reserva vence mientras se cobra | El pago tardío vuelve a apartar si el par sigue libre; «en cobro» llega con `admin-orders-crm` |
| La coexistencia no acepta números +591 | Respuesta del proveedor | Opción B |
| El costo fijo del proveedor no se justifica | Desde US$59 al mes frente a ventas de menos de 5 mil Bs al mes | Otro proveedor, o la opción B |
| El alta del número real tarda | Meta pide verificar el negocio o aprobar el nombre visible, sin plazo garantizado | La medición del piloto no empieza hasta que el número esté conectado |
| El agente inventa datos | Falla la evaluación o la puerta del piloto | No se lanza en autónomo; sigue en copiloto |
| DeepSeek Flash no alcanza | No llama bien a las herramientas o falla la evaluación | Cambiar el adaptador del modelo. Las pruebas de herramientas corren en `sales-agent` para saberlo temprano |
| Los chats reales no llegan | No hay chats al empezar la evaluación | Se mide con casos escritos por otra persona y la evaluación real es la primera tarea del piloto |
| Nadie atiende un caso derivado | Casos en «espera a una persona» fuera de horario o durante un Live | Horario y mensaje fuera de horario, que deciden los socios antes del piloto |
| Datos personales hacia el proveedor del modelo | Mensajes con datos de la clienta | Las reglas de «Seguridad y datos» |
| Límites de escala sin medir | Una ráfaga de mensajes durante un Live | Límite global de llamadas al modelo y paso a personas; en el piloto se miden conversaciones por día y costo por conversación |

## Qué pasó con el plan del 2026-12-01

| Del plan del 2026-12-01 | Destino |
|---|---|
| Bloques 0 y 1 (`roadmap-realignment`, `orders-reservations`) | Hechos; archivados el 2026-12-01 y el 2026-12-02 |
| Bloque 2. Canal, agente y casos de prueba | Etapa 4 (`whatsapp-channel`, `sales-agent`). El agente busca el pedido por su código en lugar de crearlo |
| Bloque 3. Tienda: carrito y «Pedir por WhatsApp» | Etapa 1 (`web-order-flow`): la clienta confirma el pedido en la tienda y después toca «Pagar por WhatsApp» |
| Bloque 3. Tienda: portada en bento y catálogo en masonry | Etapa 3 (`shop-storefront-v2`) |
| Bloque 4. Lista de pedidos | Etapa 1 (`web-order-flow`) |
| Bloque 4. Tablero, clientas, textos del agente, cola de aprobación y evaluación | Etapa 4 (`admin-orders-crm`, `sales-agent`) |
| Bloque 5. Ensayo de la demo | Sale: la reunión pasó |
| La reunión del 2026-12-06: guion, demo mínima y orden de recorte | Pasó; salen del documento. Lo que el dueño contó de ella el 2026-12-09 está en «Decisiones cerradas» |
| Piloto, paso 1 (`production-deploy`) | Etapa 2, sin el adaptador real del canal, que pasa a la etapa 4 |
| `paid-order-hold`, antes en el piloto | Etapa 1, justo después de `web-order-flow` |
| Piloto, paso 2, y puerta para lanzar | Etapa 4, «Piloto y lanzamiento del agente» |
| Estados «preparado» y «entregado», antes en el piloto | Etapa 1 (`order-delivery`) |
| Cuentas: fuera, estacionadas en la rama `parked/customer-accounts` | Dentro, con un plan nuevo (`customer-accounts`, etapa 1). Su segunda fase va en la etapa 4 |
| «Fuera de alcance» | Cuentas con Google y favoritos entran con `customer-accounts` (la lista de deseos); lo demás sigue fuera, al final de «Objetivo» y en «Después» |
| «Cómo compra una clienta», «Frentes y changes», «Qué se construye» y «Plan de implementación por bloques» | «La línea de venta», la tabla de «Avance», «Reglas del negocio» y «Etapas» |
| «Qué pasó con el plan anterior» (rebanadas del plan del 2026-11-11) | Sale del documento |

## Prototipos de referencia

| Qué | Dónde |
|---|---|
| Tienda Next.js que aprobaron los socios | tag `demo-aprobada` |
| Demo móvil con pedidos por WhatsApp, la que vieron los socios; referencia de la etapa 3 | rama `origin/demo/movil-first`, publicada desde `origin/gh-pages` |
| Auditoría del prototipo | `docs/prototipo/auditoria.md` |

## Pedidos externos

| Pedido | A quién | Se necesita antes de | Si no llega |
|---|---|---|---|
| Compra de dominio y servidor, y DNS apuntado | Socios; el DNS, el desarrollador | `production-deploy` | La tienda no se abre al público |
| Cuenta de Google para la pantalla de permiso | Dueño | `production-deploy` | Entrar con Google queda apagado |
| Inventario real con fotos | Socios | Abrir la tienda al público | La tienda no se abre al público |
| Nombre, logo y colores definitivos | El dueño los definió el 2026-12-16 (Vera Shoes; change `vera-shoes-brand`) | Abrir la tienda al público | Hecho |
| Cuenta de DeepSeek con saldo y clave | Desarrollador | `sales-agent` | Las pruebas usan el modelo guionado |
| Textos del negocio: envíos, pagos, cambios, tallas, horarios y dirección | Socios | `sales-agent` | Se usan los textos genéricos |
| Chats reales de venta exportados (mínimo 20) | Socios | La evaluación del agente | Se mide con los casos escritos por otra persona |
| Respuesta de un proveedor: ¿la coexistencia acepta +591? | Desarrollador | Elegir la conexión | Queda la opción B |
| Tarifa por mensaje de Meta para Bolivia | Desarrollador | Elegir la conexión | El costo se marca como no verificado |
| Decisión de conexión y compra del número | Socios | El piloto | No hay piloto |
| Acceso a la cuenta de Meta del negocio y método de pago en Meta | Socios | El piloto | El agente no puede enviar mensajes reales |
| Alta del número real | Desarrollador y Meta | La medición del piloto | La medición no empieza |

## Glosario

| Término | Significado |
|---|---|
| Etapa | Un tramo del plan, con uno o más changes y sus puertas de salida. Van en orden y no tienen fecha |
| Puerta de salida | La lista de comprobaciones medibles que cierra un change o una etapa |
| Change | Una unidad de trabajo de OpenSpec, con su propuesta, su design y sus tareas, en `openspec/changes/` |
| Spec | La descripción de lo que el sistema debe hacer, en `openspec/specs/` |
| Design | El documento de un change que fija cómo se construye |
| Línea de venta | Los siete pasos de una venta que fijó el dueño, desde que la clienta arma el pedido hasta la entrega |
| Código del pedido | El texto corto del pedido (`A-0012`), que sale de su número y se dicta por el chat |
| Enlace secreto | La dirección `/pedido/<id>` de la tienda, con el id del pedido, que solo conoce quien lo hizo |
| Tope global de la web | El máximo de pares apartados sin pago por pedidos de la tienda a la vez |
| WhatsApp validado | El número del perfil de una cuenta que una persona del equipo comprobó; solo entonces es único |
| Código del carrito | Código corto de un carrito guardado en la API, que lee el agente en el chat directo |
| Adaptador local | La implementación sin costo de un puerto, que permite correr todo sin el proveedor real |
| Simulador | El adaptador local del canal: una pantalla del panel donde se chatea como clienta o como persona |
| Modelo guionado | El adaptador local del modelo: responde con un guion fijo y solo sirve para pruebas |
| Caso | Una conversación que necesita seguimiento; es lo que muestra el tablero |
| Casos sembrados | Conversaciones o datos de prueba escritos a propósito, con un error conocido |
| Semilla | Los datos de prueba que cargan los scripts `db:seed` |
| Piloto | El periodo con clientas reales y el agente supervisado, antes de lanzarlo |
| Copiloto | Modo en que el agente propone y una persona aprueba |
| Coexistencia | El mismo número de WhatsApp en la app del celular y en la API |
| Showroom | El almacén del negocio, donde se recogen los pedidos |
| `ref` | Código del enlace del Live; sirve para saber qué enlace vende |
| Bento | Portada hecha con un mosaico de recuadros de distinto tamaño |
| Masonry | Catálogo en columnas, con tarjetas de distinta altura |
| `pnpm check` | Contrato de proyectos, secretos de todo el repositorio, lint, pruebas unitarias y build |
| `pnpm check:full` | Lo anterior más las pruebas con base de datos real y los flujos del panel |
| `.ux/`, `ux-plan-review`, `ux-check` | El estándar de interfaz del proyecto y las dos revisiones que lo aplican, antes y después de construir |
| `modern-web-guidance` | Guía de prácticas web actuales que se consulta antes de escribir interfaz |
