# shop-account-pages Specification

## Purpose

Que la clienta entre, cree su cuenta, complete su perfil y use «Mi cuenta» desde la tienda, que es el único punto que alcanza su navegador, con páginas privadas que funcionan sin JavaScript y una política de privacidad a la vista.

## Requirements

### Requirement: The account entry sits in the header
La cabecera SHALL mostrar a todas las visitas el mismo icono «Cuenta», de 44 px, que lleva a `/cuenta`. En el teléfono la cabecera MUST quedar con logo, lupa y cuenta (3 controles), y la barra inferior MUST NOT cambiar. Sin sesión, `/cuenta` MUST llevar a `/cuenta/entrar?volver=/cuenta`.

#### Scenario: Header on a phone
- **WHEN** se abre cualquier página a 390 px
- **THEN** la cabecera tiene logo, lupa y un enlace a `/cuenta` con nombre accesible «Cuenta», cada uno de al menos 44 px, y la barra inferior tiene los mismos enlaces que antes

#### Scenario: Account without a session
- **WHEN** una visita sin sesión abre `/cuenta`
- **THEN** recibe 303 a `/cuenta/entrar?volver=/cuenta`

### Requirement: The sign-in page explains the account and keeps buying open
`/cuenta/entrar` SHALL pedir correo y contraseña con una sola acción principal, «Entrar», ofrecer «Entrar con Google» solo si está activo y enlazar a `/cuenta/crear`. MUST decir para qué sirve la cuenta (pedidos, lista y carrito guardados), que se puede comprar sin cuenta y que quien olvidó su contraseña escribe a la tienda por WhatsApp.

#### Scenario: Google not active
- **WHEN** la API dice `google: false`
- **THEN** la página no muestra «Entrar con Google»

#### Scenario: Google active
- **WHEN** la API dice `google: true`
- **THEN** la página muestra «Entrar con Google» como formulario `POST` a `/cuenta/google`

#### Scenario: Wrong email or password
- **WHEN** la clienta entra con una contraseña errada
- **THEN** ve «El correo o la contraseña no coinciden» junto al formulario y conserva el correo escrito

#### Scenario: Buying without an account
- **WHEN** una visita abre `/cuenta/entrar`
- **THEN** lee que puede seguir comprando sin cuenta y tiene un enlace al catálogo

#### Scenario: How to recover the password
- **WHEN** una visita abre `/cuenta/entrar`
- **THEN** lee que si olvidó su contraseña escribe a la tienda, con un enlace al chat de la tienda

#### Scenario: One primary action
- **WHEN** se cuentan los botones principales de `/cuenta/entrar`
- **THEN** hay uno, «Entrar»; «Entrar con Google» y «Crear cuenta» son secundarios

### Requirement: The create page registers with email and password
`/cuenta/crear` SHALL pedir correo y contraseña, decir «Al crear tu cuenta aceptas la política de privacidad» con un enlace a `/privacidad`, y crear la cuenta. Un error MUST aparecer junto a su campo y conservar el correo. Si el correo ya tiene cuenta, MUST mostrar el mensaje de la API junto al correo con un enlace a entrar.

#### Scenario: Account created goes to the profile
- **WHEN** la clienta crea su cuenta desde `/cuenta/crear?volver=/carrito`
- **THEN** recibe 303 a `/cuenta/perfil?volver=/carrito` con la cookie de sesión

#### Scenario: Email already registered
- **WHEN** la API responde 422 en `email` porque el correo ya tiene cuenta
- **THEN** la página muestra el mensaje junto al correo con un enlace a entrar

#### Scenario: Privacy notice
- **WHEN** una visita abre `/cuenta/crear`
- **THEN** lee «Al crear tu cuenta aceptas la política de privacidad» con un enlace a `/privacidad`

### Requirement: The profile asks for a name and a WhatsApp
`/cuenta/perfil` SHALL pedir nombre y WhatsApp, normalizar el número como el formulario de confirmar, guardar con «Guardar» y ofrecer «Ahora no» como enlace secundario a `volver`. Mientras falte el nombre o el WhatsApp, `/cuenta`, `/cuenta/datos`, `/cuenta/pedidos` y `/cuenta/deseos` MUST llevar a `/cuenta/perfil?volver=<página>`. Comprar MUST NOT exigirlo.

#### Scenario: Bolivian number without code
- **WHEN** la clienta escribe «Ana» y `7123 4567` en su perfil
- **THEN** la API recibe `+59171234567` y la clienta llega a `volver`

#### Scenario: Incomplete profile on an account page
- **WHEN** una clienta sin WhatsApp abre `/cuenta/pedidos`
- **THEN** recibe 303 a `/cuenta/perfil?volver=/cuenta/pedidos`

#### Scenario: Buying with an incomplete profile
- **WHEN** una clienta sin nombre ni WhatsApp abre `/carrito` y confirma
- **THEN** el formulario llega vacío y el pedido se crea con lo que ella escribe

#### Scenario: Not now
- **WHEN** la clienta toca «Ahora no» en `/cuenta/perfil?volver=/p/sandalia-mia`
- **THEN** llega a `/p/sandalia-mia` sin guardar nada

### Requirement: Signing in returns to where she was
Las páginas de entrar, crear, perfil, Google y la lista SHALL aceptar `volver` y terminar con 303 a ese destino. `volver` MUST empezar con una sola `/`, y MUST NOT tener `\` ni caracteres de control o espacios en ninguna posición; cualquier otro valor, o ninguno, MUST llevar a `/cuenta`.

#### Scenario: Back to the product
- **WHEN** la clienta llega a entrar desde `/p/sandalia-mia` y entra
- **THEN** vuelve a `/p/sandalia-mia`

#### Scenario: Foreign destination
- **WHEN** la entrada trae `volver=https://otro.sitio` o `volver=//otro.sitio`
- **THEN** al entrar termina en `/cuenta`

#### Scenario: Hidden characters in the destination
- **WHEN** la entrada trae `volver=/%09/otro.sitio` o `volver=/p\otro`
- **THEN** al entrar termina en `/cuenta`

### Requirement: Finishing sign-in keeps what she had
Al entrar con contraseña, al crear la cuenta o al volver de Google, la tienda SHALL, en este orden: guardar la sesión en su cookie, juntar el carrito, reclamar el pedido de `ultimo_pedido` y redirigir a `volver`, o a `/cuenta/perfil?volver=<volver>` si el perfil está incompleto. Un paso que falla MUST NOT impedir los siguientes ni la entrada.

#### Scenario: Order made before creating the account
- **WHEN** la clienta hizo un pedido sin cuenta y crea su cuenta en ese navegador
- **THEN** la API recibe el reclamo con el id de `ultimo_pedido` y el pedido aparece en `/cuenta/pedidos`

#### Scenario: Claim fails
- **WHEN** la API responde 404 al reclamar `ultimo_pedido`
- **THEN** la clienta entra igual y llega a su destino

### Requirement: Google sign-in goes through the shop
«Entrar con Google» SHALL ser un formulario `POST` a `/cuenta/google`, que pide la dirección a la API y redirige con 303. El regreso SHALL llegar a `/cuenta/google/regreso`, que termina la entrada en la API. Si la clienta cancela o algo falla, MUST volver a `/cuenta/entrar` con un aviso y borrar las cookies de la entrada con Google. Con un correo sin verificar, el aviso MUST pedir entrar con correo y contraseña.

#### Scenario: Start with Google
- **WHEN** la clienta envía el formulario «Entrar con Google»
- **THEN** recibe 303 a la dirección que dio la API y la cookie `cuenta_google`

#### Scenario: Back from Google
- **WHEN** el regreso de Google llega y la API responde 200
- **THEN** la tienda guarda `cuenta`, borra `cuenta_google` y `cuenta_volver`, y la lleva a su destino

#### Scenario: Cancelled at Google
- **WHEN** la clienta cancela en Google y la API responde 400
- **THEN** llega a `/cuenta/entrar` con «No se pudo entrar con Google» y sin las cookies `cuenta_google` ni `cuenta_volver`

#### Scenario: Google unavailable
- **WHEN** la API responde 502 al terminar la entrada
- **THEN** la clienta ve el mismo aviso y puede reintentar

#### Scenario: Google email not verified on the shop
- **WHEN** la API responde 403 al terminar la entrada
- **THEN** llega a `/cuenta/entrar` con «Tu Google no confirmó tu correo. Entra con tu correo y contraseña»

### Requirement: The account home has one way to each part
`/cuenta` SHALL saludar por el nombre y llevar a «Mis pedidos», «Mi lista» y «Mis datos», con «Cerrar sesión» como acción secundaria por `POST` a `/cuenta/salir`. Cerrar sesión MUST borrar las cookies de sesión, del carrito y `ultimo_pedido`, y dejar a la clienta en la portada.

#### Scenario: Sign out from the account
- **WHEN** la clienta toca «Cerrar sesión»
- **THEN** su sesión termina, las cookies `cuenta`, `carrito` y `ultimo_pedido` se borran y llega a `/`

### Requirement: My data edits the profile and the password
`/cuenta/datos` SHALL mostrar el correo sin poder cambiarlo, editar nombre y WhatsApp con «Guardar» y, si la cuenta tiene contraseña, cambiarla con la actual. Cada formulario MUST mostrar su resultado y sus errores junto al campo. Tras cambiar la contraseña, la tienda MUST reemplazar su cookie de sesión por la nueva. Junto al WhatsApp validado MUST decir que cambiarlo quita la validación.

#### Scenario: Password changed
- **WHEN** la clienta cambia su contraseña con la actual correcta
- **THEN** ve «Contraseña cambiada», la cookie `cuenta` tiene otro valor y `/cuenta` sigue abierta

#### Scenario: Invalid data on My data
- **WHEN** la API responde 422 en `phone`
- **THEN** el mensaje aparece junto al WhatsApp y el nombre escrito se conserva

#### Scenario: Google account has no password form
- **WHEN** una cuenta sin contraseña abre `/cuenta/datos`
- **THEN** no ve el formulario de contraseña

#### Scenario: Validated WhatsApp warning
- **WHEN** una cuenta con el WhatsApp validado abre `/cuenta/datos`
- **THEN** lee junto al campo que cambiarlo quita la validación

### Requirement: My orders lists her orders with their links
`/cuenta/pedidos` SHALL listar los pedidos de la cuenta con código, fecha, estado en palabras y total, cada uno enlazado a `/pedido/<id>`, 20 por página con `?pagina=`. El estado de un pedido pagado MUST nombrar su paso de entrega, con los textos de la página del pedido. Sin pedidos MUST decirlo y enlazar al catálogo.

#### Scenario: Order in the list
- **WHEN** la cuenta tiene el pedido `A-0012` apartado
- **THEN** `/cuenta/pedidos` lo muestra con «Apartado» y enlaza a su `/pedido/<id>`

#### Scenario: Delivered order in the list
- **WHEN** la cuenta tiene el pedido `A-0013` pagado y entregado
- **THEN** `/cuenta/pedidos` lo muestra con «Entregado»

#### Scenario: No orders
- **WHEN** la cuenta no tiene pedidos
- **THEN** la página dice que todavía no hay pedidos y enlaza al catálogo

#### Scenario: Next page of orders
- **WHEN** la cuenta tiene 25 pedidos y abre `/cuenta/pedidos?pagina=2`
- **THEN** la API recibe `page=2` y la página muestra 5 pedidos

### Requirement: My list shows saved products
`/cuenta/deseos` SHALL mostrar los productos guardados como tarjetas del catálogo y, debajo de cada tarjeta y fuera de su enlace, un botón «Quitar de mi lista» por `POST`, de al menos 44 px y a 8 px de la tarjeta. Sin productos MUST decir cómo guardar uno desde el detalle.

#### Scenario: Remove from the list page
- **WHEN** la clienta toca «Quitar de mi lista» debajo de una tarjeta
- **THEN** vuelve a `/cuenta/deseos` sin ese producto

#### Scenario: Remove button outside the card
- **WHEN** se pinta `/cuenta/deseos` con un producto
- **THEN** el botón «Quitar de mi lista» no está dentro del enlace de la tarjeta

#### Scenario: Empty list
- **WHEN** la lista está vacía
- **THEN** la página explica que se guarda con «Guardar en mi lista» desde el detalle de un producto

### Requirement: The new password page uses the link once
`/cuenta/nueva-clave?t=` SHALL mostrar el formulario sin llamar a la API, porque WhatsApp abre los enlaces para la vista previa. Al enviarlo MUST usar el enlace y llevar a `/cuenta/entrar` con «Listo, entra con tu contraseña nueva», sin abrir sesión. Con un enlace vencido o usado MUST decir que se pida otro por WhatsApp. MUST responder con `Referrer-Policy: no-referrer`.

#### Scenario: Link preview
- **WHEN** WhatsApp abre el enlace para la vista previa
- **THEN** la tienda no llama a la API y la clienta todavía puede usar el enlace

#### Scenario: New password set
- **WHEN** la clienta envía una contraseña nueva con un enlace vigente
- **THEN** llega a `/cuenta/entrar` con «Listo, entra con tu contraseña nueva» y sin cookie de sesión

#### Scenario: Expired link
- **WHEN** la API responde 404 al usar el enlace
- **THEN** la página dice «El enlace venció o ya se usó» y ofrece escribir a la tienda

#### Scenario: Referrer policy
- **WHEN** se pide `/cuenta/nueva-clave?t=abc`
- **THEN** la respuesta trae `Referrer-Policy: no-referrer`

### Requirement: Account pages are private
Toda página `/cuenta/*` SHALL responder con `Cache-Control: private, no-store` y `noindex`. Las páginas del catálogo MUST NOT variar según la sesión, salvo lo que este change suma al detalle y a `/carrito`.

#### Scenario: Headers of an account page
- **WHEN** se pide `/cuenta/pedidos` con sesión
- **THEN** la respuesta trae `Cache-Control: private, no-store` y `noindex`

### Requirement: The shop forwards the session with its own cookie
La tienda SHALL guardar la sesión de la API en una cookie propia `httpOnly`, `sameSite=lax`, ruta `/` y `secure` en `https`, con la duración que da la API, y copiar cada cookie de sesión que reciba en cualquier llamada de cuenta. El navegador MUST NOT hablar con la API. Las rutas que exigen sesión MUST llamarse solo si el navegador trae la cookie.

#### Scenario: Cookie attributes behind the proxy
- **WHEN** la clienta entra en el sitio `https` detrás del proxy
- **THEN** la cookie de sesión de la tienda es `HttpOnly`, `SameSite=Lax`, `Secure`, `Path=/` y dura 30 días

#### Scenario: Catalog without a cookie
- **WHEN** una visita sin cookie de sesión abre el catálogo y el detalle
- **THEN** la tienda no llama a ninguna ruta `/customer/` de la API

### Requirement: The client IP reaches the account API
La tienda SHALL mandar a la API la IP de la clienta en `X-Forwarded-For` en cada llamada de cuenta, con la misma regla que al crear un pedido (`web-order-flow`, «The client IP reaches the API»): el último valor que puso el proxy. Si no la conoce, MUST NOT mandar la cabecera.

#### Scenario: Two customers sign up
- **WHEN** dos clientas con IP distintas crean su cuenta
- **THEN** la API recibe en `X-Forwarded-For` la IP de cada una

#### Scenario: Unknown IP on sign-in
- **WHEN** la tienda no puede leer la IP de la clienta
- **THEN** llama a la entrada sin `X-Forwarded-For`

### Requirement: Account forms reject other sites
Los formularios `POST` de `/cuenta/*` y el de la lista en `/p/<slug>` SHALL rechazar con 403, sin llamar a la API ni cambiar nada, un envío desde otro sitio, con la misma protección de origen que los del carrito (`web-order-flow`, «Shop forms reject other sites»).

#### Scenario: Cross-site sign-out
- **WHEN** otro sitio envía un formulario `POST` a `/cuenta/salir` con `Sec-Fetch-Site: cross-site`
- **THEN** recibe 403 y la sesión sigue abierta

### Requirement: Account pages tell what failed
Si la API no responde, una página de cuenta SHALL decir «No pudimos abrir tu cuenta. Intenta en unos minutos» con «Reintentar» y conservar la cookie de sesión. Si la API responde 401, MUST borrar la cookie de sesión y llevar a `/cuenta/entrar?volver=<página>` con «Tu sesión venció. Entra otra vez».

#### Scenario: API down on an account page
- **WHEN** la API no responde al abrir `/cuenta/datos`
- **THEN** la página dice «No pudimos abrir tu cuenta. Intenta en unos minutos», ofrece «Reintentar» y la cookie `cuenta` sigue

#### Scenario: Session rejected
- **WHEN** la API responde 401 al abrir `/cuenta/pedidos`
- **THEN** la tienda borra `cuenta` y responde 303 a `/cuenta/entrar?volver=/cuenta/pedidos` con el aviso

### Requirement: Account pages keep the shop's touch and choice rules
Las páginas de cuenta SHALL funcionar sin JavaScript (formularios y redirección 303), tener una acción principal por pantalla y cumplir las reglas táctiles de la tienda: controles de al menos 44 px con 8 px de separación, sin desplazamiento horizontal a 360 px.

#### Scenario: Without JavaScript
- **WHEN** la clienta entra con JavaScript desactivado
- **THEN** el formulario se envía, recibe 303 y llega a `volver` con su sesión

#### Scenario: Phone width
- **WHEN** se mide `/cuenta/entrar`, `/cuenta/crear`, `/cuenta/perfil` y `/cuenta/datos` a 360 px
- **THEN** no hay desplazamiento horizontal y ningún control mide menos de 44 px

### Requirement: The privacy policy is public and linked
La tienda SHALL publicar `/privacidad` con qué guarda (correo, nombre, WhatsApp, lo que entrega Google, pedidos, dirección de entrega, carrito, lista y los chats con la tienda), para qué, quién lo ve (el equipo), que no se vende ni se comparte, cómo pedir el borrado (por WhatsApp; la cuenta se borra en 7 días), qué queda (los pedidos pagados, sin la cuenta) y que lo no pagado y los chats de quien no compró se borran por plazo. El pie de toda página MUST enlazar a ella.

#### Scenario: Privacy page content
- **WHEN** una visita abre `/privacidad`
- **THEN** lee qué se guarda, también la dirección de entrega y los chats con la tienda, para qué, quién lo ve, que no se vende ni se comparte, cómo pedir el borrado en 7 días, que los pedidos pagados quedan sin la cuenta y que los pedidos que nunca se pagaron y los chats de quien no compró se borran por plazo

#### Scenario: Footer link
- **WHEN** una visita mira el pie de cualquier página
- **THEN** encuentra un enlace «Privacidad» a `/privacidad`
