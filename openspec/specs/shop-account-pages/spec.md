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
Al entrar con contraseña, al crear la cuenta o al volver de Google, la tienda SHALL, en este orden: guardar la sesión en su cookie, juntar el carrito, reclamar todos los pedidos de `ultimo_pedido` y redirigir a `volver`, o a `/cuenta/perfil?volver=<volver>` si el perfil está incompleto. Un paso que falla MUST NOT impedir los siguientes ni la entrada.

#### Scenario: Order made before creating the account
- **WHEN** la clienta hizo un pedido sin cuenta y crea su cuenta en ese navegador
- **THEN** la API recibe el reclamo de ese pedido y el pedido aparece en `/cuenta/pedidos`

#### Scenario: Claim fails
- **WHEN** la API responde 404 al reclamar uno de los pedidos de `ultimo_pedido`
- **THEN** los demás se reclaman, la clienta entra igual y llega a su destino

#### Scenario: Two orders made before creating the account
- **WHEN** la clienta hizo dos pedidos sin cuenta en el mismo navegador y después crea su cuenta ahí
- **THEN** los dos aparecen en `/cuenta/pedidos`

#### Scenario: Orders made before signing in to an existing account
- **WHEN** la clienta, sin sesión, hace dos pedidos y después entra en ese navegador a una cuenta que ya tenía
- **THEN** los dos aparecen en `/cuenta/pedidos`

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
`/cuenta/pedidos` SHALL listar los pedidos de la cuenta con código, fecha, estado en palabras y total, cada uno enlazado a `/pedido/<código de enlace>`, 20 por página con `?pagina=`. El estado de un pedido pagado MUST nombrar su paso de entrega, con los textos de la página del pedido. Sin pedidos MUST decirlo y enlazar al catálogo.

#### Scenario: Order in the list
- **WHEN** la cuenta tiene el pedido `A-0012` apartado
- **THEN** `/cuenta/pedidos` lo muestra con «Apartado» y enlaza a su `/pedido/<código de enlace>`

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
La tienda SHALL guardar la sesión de la API en una cookie propia `httpOnly`, `sameSite=lax`, ruta `/` y `secure` en `https`, con 400 días de duración, el máximo que aceptan los navegadores, y copiar cada cookie de sesión que reciba en cualquier llamada de cuenta. El navegador MUST NOT hablar con la API. Las rutas que exigen sesión MUST llamarse solo si el navegador trae la cookie.

#### Scenario: Cookie attributes behind the proxy
- **WHEN** la clienta entra en el sitio `https` detrás del proxy
- **THEN** la cookie de sesión de la tienda es `HttpOnly`, `SameSite=Lax`, `Secure`, `Path=/` y dura 400 días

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
La tienda SHALL publicar `/privacidad` con qué guarda (correo, nombre, WhatsApp, lo de Google, pedidos, dirección, carrito, lista y chats con la tienda), para qué, quién lo ve (el equipo), que no se vende ni se comparte, salvo con quien lleva el paquete, cómo pedir el borrado (por WhatsApp; la cuenta se borra en 7 días), qué queda (los pedidos pagados, sin la cuenta) y que lo no pagado y los chats de quien no compró se borran por plazo. El pie de toda página MUST enlazar a ella.

#### Scenario: Privacy page content
- **WHEN** una visita abre `/privacidad`
- **THEN** lee qué se guarda, también la dirección de entrega y los chats con la tienda, para qué, quién lo ve, que no se vende, que solo se comparte con quien lleva el paquete, cómo pedir el borrado en 7 días, que los pedidos pagados quedan sin la cuenta, con el nombre, el WhatsApp y los datos de entrega, y que los pedidos que nunca se pagaron y los chats de quien no compró se borran por plazo

#### Scenario: Footer link
- **WHEN** una visita mira el pie de cualquier página
- **THEN** encuentra un enlace «Privacidad» a `/privacidad`

### Requirement: The privacy page names the orders kept in the browser
`/privacidad` SHALL decir que la tienda recuerda en el navegador cada pedido hecho ahí durante 30 días, hasta 20; que los suma a la cuenta con la que se entre en ese navegador; que «Cerrar sesión» los olvida; y que quien tiene el enlace de un pedido puede ver qué se pidió y en qué estado está, sin nombre, teléfono ni dirección.

#### Scenario: Orders in the browser
- **WHEN** una visita abre `/privacidad`
- **THEN** lee que cada pedido se recuerda 30 días en ese navegador, que entra a la cuenta que se abra ahí, cómo olvidarlo y qué ve quien tiene el enlace

### Requirement: Using the shop renews the session cookie
Con la cookie de sesión presente, cada visita a `/cuenta/*`, `/carrito`, `/pedido/*` y `/p/<slug>` SHALL renovar sus 400 días. Cuándo vence la sesión lo decide la API. Una respuesta que borra o cambia la cookie MUST NOT renovar la anterior. El catálogo y la portada MUST NOT renovarla, porque su respuesta no varía según la sesión.

#### Scenario: Cookie renewed by a visit
- **WHEN** la clienta con sesión abre `/cuenta/pedidos` 5 meses después de entrar
- **THEN** ve sus pedidos y su cookie vuelve a durar 400 días

#### Scenario: Cookie removed by the same visit
- **WHEN** la clienta cierra sesión, o la API responde 401 al abrir `/cuenta`
- **THEN** la respuesta borra la cookie y no la renueva

#### Scenario: Cookie replaced by the same visit
- **WHEN** la clienta cambia su contraseña en «Mis datos» y la API abre una sesión nueva
- **THEN** la respuesta trae una sola cookie de sesión, la nueva

#### Scenario: Catalog with a session
- **WHEN** la clienta con sesión abre `/catalogo`
- **THEN** la respuesta no trae ninguna cookie de sesión

### Requirement: My data can sign out every device
`/cuenta/datos` SHALL ofrecer «Cerrar sesión en todos mis dispositivos», también a quien entra con Google. Si la API lo confirma, la tienda MUST borrar las mismas cookies que «Cerrar sesión» y decir en la entrada «Cerraste la sesión en todos tus dispositivos.» Si la API falla, MUST conservarlas y decir «No pudimos cerrar tus sesiones. Intenta de nuevo.» Si la sesión ya estaba cerrada, MUST decir que hay que entrar y volver a pedirlo.

#### Scenario: Signed out of two phones
- **WHEN** la clienta con sesión en dos teléfonos toca «Cerrar sesión en todos mis dispositivos» en uno
- **THEN** llega a `/cuenta/entrar` con la confirmación y, en el otro, `/cuenta` la lleva a entrar

#### Scenario: API down while signing out everywhere
- **WHEN** toca ese botón y la API no responde
- **THEN** vuelve a `/cuenta/datos` con ese mensaje y su sesión sigue abierta

#### Scenario: Session already ended while signing out everywhere
- **WHEN** toca ese botón y su sesión ya se había cerrado desde otro teléfono
- **THEN** llega a `/cuenta/entrar` con «Tu sesión ya estaba cerrada. Para cerrar las demás, entra y vuelve a pedirlo.» y, al entrar, vuelve a `/cuenta/datos`

#### Scenario: Cross-site sign-out everywhere
- **WHEN** otro sitio envía ese formulario con `Sec-Fetch-Site: cross-site`
- **THEN** recibe 403 y ninguna sesión se cierra

### Requirement: The privacy page says the session stays open
`/privacidad` SHALL decir que la sesión queda abierta en ese navegador hasta que la clienta la cierre o pase un año sin uso, que en un teléfono prestado debe tocar «Cerrar sesión», dónde cerrarla en todos sus dispositivos y que eso no borra el carrito ni los pedidos que recuerdan los demás navegadores. El plazo para borrar una cuenta MUST contarse ahí desde que se dejó de usar.

#### Scenario: Reading about the session
- **WHEN** una visita abre `/privacidad`
- **THEN** lee cuánto queda abierta la sesión, qué hacer en un teléfono prestado, cómo cerrarla en todos sus dispositivos y qué queda en los demás navegadores

### Requirement: The privacy page names the shipping data
`/privacidad` SHALL decir que, para entregar un pedido, la tienda guarda la dirección o la ciudad, el nombre y el teléfono de quien recibe, la cita del recojo y notas del equipo, y que a quien lleva el paquete se le da solo el nombre, el teléfono y la dirección o la ciudad.

#### Scenario: Shipping data in the privacy page
- **WHEN** una visita abre `/privacidad`
- **THEN** lee esos datos, cuáles recibe quien lleva el paquete y que quedan con el pedido pagado

### Requirement: The privacy page names the refund data
`/privacidad` SHALL decir, en «Qué guardamos», que si la tienda devuelve dinero guarda cuánto, cuándo, por qué medio y una nota del equipo, y que ese registro queda con el pedido. MUST decir también que una cuenta sin uso no se borra mientras haya dinero por devolver, y que el enlace del pedido muestra cuánto se le devolvió y cuándo.

#### Scenario: Refund data in the privacy page
- **WHEN** una visita abre `/privacidad`
- **THEN** lee en «Qué guardamos» qué se guarda de una devolución; en el plazo de la cuenta, que una cuenta con dinero por devolver no se borra; y donde dice qué ve quien tiene el enlace, que muestra cuánto se devolvió y cuándo
