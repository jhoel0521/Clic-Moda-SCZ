# Spec Delta

## Purpose

Que la clienta entre, cree su cuenta y use «Mi cuenta» desde la tienda, que es el único punto que alcanza su navegador, con páginas privadas que funcionan sin JavaScript.

## ADDED Requirements

### Requirement: The account entry sits in the header
La cabecera SHALL mostrar a todas las visitas el mismo icono «Cuenta», de 44 px, que lleva a `/cuenta`. En el teléfono la cabecera MUST quedar con logo, lupa y cuenta (3 controles), y la barra inferior MUST NOT cambiar. Sin sesión, `/cuenta` MUST llevar a `/cuenta/entrar`.

#### Scenario: Header on a phone
- **WHEN** se abre cualquier página a 390 px
- **THEN** la cabecera tiene logo, lupa y «Cuenta», cada uno de al menos 44 px, y la barra inferior conserva sus 5 pestañas

#### Scenario: Account without a session
- **WHEN** una visita sin sesión toca «Cuenta»
- **THEN** llega a `/cuenta/entrar?volver=/cuenta`

### Requirement: The sign-in page explains the account and keeps buying open
`/cuenta/entrar` SHALL pedir WhatsApp y contraseña con una sola acción principal, «Entrar», ofrecer «Entrar con Google» solo si está activo y enlazar a `/cuenta/crear`. MUST decir para qué sirve la cuenta (pedidos, lista y carrito guardados) y que se puede comprar sin cuenta, y cómo recuperar la contraseña: escribir a la tienda.

#### Scenario: Google not active
- **WHEN** la API dice `google: false`
- **THEN** la página no muestra «Entrar con Google»

#### Scenario: Wrong number or password
- **WHEN** la clienta entra con una contraseña errada
- **THEN** ve «El número o la contraseña no coinciden» junto al formulario y conserva el número escrito

#### Scenario: Buying without an account
- **WHEN** una visita abre `/cuenta/entrar`
- **THEN** lee que puede seguir comprando sin cuenta y tiene un enlace al catálogo

### Requirement: The create page registers with name, WhatsApp and password
`/cuenta/crear` SHALL pedir nombre, WhatsApp y contraseña, normalizar el número como el formulario de confirmar y crear la cuenta. Un error MUST aparecer junto a su campo y conservar lo escrito, salvo la contraseña. Si el número ya tiene cuenta, MUST ofrecer «Entrar» y escribir a la tienda.

#### Scenario: Bolivian number without code
- **WHEN** la clienta escribe `7123 4567` al crear su cuenta
- **THEN** la API recibe `+59171234567`

#### Scenario: Number already registered
- **WHEN** la API responde 422 en `phone` porque el número ya tiene cuenta
- **THEN** la página muestra el mensaje junto al WhatsApp con un enlace a entrar

### Requirement: Signing in returns to where she was
Las páginas de entrar y crear SHALL aceptar `volver` y, al terminar, redirigir con 303 a ese destino. `volver` MUST ser una ruta de la propia tienda: empieza con `/` y no con `//` ni `/\`. Cualquier otro valor, o ninguno, MUST llevar a `/cuenta`.

#### Scenario: Back to the product
- **WHEN** la clienta llega a entrar desde `/p/sandalia-mia` y entra
- **THEN** vuelve a `/p/sandalia-mia`

#### Scenario: Foreign destination
- **WHEN** la entrada trae `volver=https://otro.sitio` o `volver=//otro.sitio`
- **THEN** al entrar termina en `/cuenta`

### Requirement: Finishing sign-in keeps what she had
Al terminar de entrar con contraseña, al crear la cuenta o al volver de Google, la tienda SHALL, en este orden: guardar la sesión en su cookie, juntar el carrito, reclamar el pedido de `ultimo_pedido`, guardar el producto pendiente de la lista y redirigir a `volver`. Un paso que falla MUST NOT impedir los siguientes ni la entrada.

#### Scenario: Order made before creating the account
- **WHEN** la clienta hizo un pedido sin cuenta y crea su cuenta en ese navegador
- **THEN** el pedido aparece en `/cuenta/pedidos`

#### Scenario: Claim fails
- **WHEN** la API responde 404 al reclamar `ultimo_pedido`
- **THEN** la clienta entra igual y llega a `volver`

### Requirement: Google sign-in goes through the shop
«Entrar con Google» SHALL llevar a `/cuenta/entrar/google`, que pide la dirección de Google a la API y redirige. El regreso de Google SHALL llegar a `/cuenta/entrar/google/regreso`, que termina la entrada en la API. Si la clienta cancela o algo falla, MUST volver a `/cuenta/entrar` con un aviso, reintentar y seguir sin cuenta.

#### Scenario: Cancelled at Google
- **WHEN** la clienta cancela en Google
- **THEN** llega a `/cuenta/entrar` con «No se pudo entrar con Google», el formulario y el enlace al catálogo

#### Scenario: Google unavailable
- **WHEN** la API responde 502 al terminar la entrada
- **THEN** la clienta ve el mismo aviso y puede reintentar

### Requirement: The account home has one way to each part
`/cuenta` SHALL saludar por el nombre y llevar a «Mis pedidos», «Mi lista» y «Mis datos», con «Cerrar sesión» como acción secundaria. Cerrar sesión MUST hacerse por `POST` y dejar a la clienta en la portada sin sesión.

#### Scenario: Sign out from the account
- **WHEN** la clienta toca «Cerrar sesión»
- **THEN** su sesión termina, la cookie de sesión se borra y llega a la portada

### Requirement: My data edits name, WhatsApp, password and Google
`/cuenta/datos` SHALL editar nombre y WhatsApp con «Guardar» como acción principal, cambiar la contraseña con la actual (o crearla si no tiene), y ofrecer «Conectar Google» por `POST` si Google está activo y la cuenta no lo tiene. Cada formulario MUST mostrar su resultado y sus errores junto al campo.

#### Scenario: Password changed
- **WHEN** la clienta cambia su contraseña con la actual correcta
- **THEN** ve «Contraseña cambiada» y sigue con su sesión

#### Scenario: Google of another account
- **WHEN** la clienta conecta un Google que ya es de otra cuenta
- **THEN** vuelve a `/cuenta/datos` con «Ese Google ya está en otra cuenta»

### Requirement: My orders lists her orders with their links
`/cuenta/pedidos` SHALL listar los pedidos de la cuenta con código, fecha, estado en palabras y total, cada uno enlazado a `/pedido/<id>`, con paginación de 20. Sin pedidos MUST decirlo y enlazar al catálogo.

#### Scenario: Order in the list
- **WHEN** la cuenta tiene el pedido `A-0012` apartado
- **THEN** `/cuenta/pedidos` lo muestra con «Apartado» y enlaza a su `/pedido/<id>`

#### Scenario: No orders
- **WHEN** la cuenta no tiene pedidos
- **THEN** la página dice que todavía no hay pedidos y enlaza al catálogo

### Requirement: My list shows saved products
`/cuenta/deseos` SHALL mostrar los productos guardados como tarjetas del catálogo, cada una con «Quitar de mi lista» por `POST`. Sin productos MUST decir cómo guardar uno desde el detalle.

#### Scenario: Remove from the list page
- **WHEN** la clienta toca «Quitar de mi lista» en una tarjeta
- **THEN** vuelve a `/cuenta/deseos` sin ese producto

### Requirement: The new password page uses the link once
`/cuenta/nueva-clave?t=` SHALL mostrar el formulario de la contraseña nueva sin llamar a la API. Al enviarlo, MUST usar el enlace y llevar a `/cuenta/entrar` con «Listo, entra con tu contraseña nueva». Con un enlace vencido o usado MUST decir que se pida otro por WhatsApp.

#### Scenario: Link used
- **WHEN** la clienta envía una contraseña nueva con un enlace vigente
- **THEN** llega a `/cuenta/entrar` con el aviso y entra con esa contraseña

#### Scenario: Expired link
- **WHEN** la API responde 404 al usar el enlace
- **THEN** la página dice «El enlace venció o ya se usó» y ofrece escribir a la tienda

### Requirement: Account pages are private
Toda página `/cuenta/*` SHALL responder con `Cache-Control: private, no-store` y `noindex`, y `/cuenta/nueva-clave` además con `Referrer-Policy: no-referrer`. Las páginas del catálogo MUST NOT variar según la sesión, salvo lo que este change suma al detalle y a `/carrito`.

#### Scenario: Headers of an account page
- **WHEN** se pide `/cuenta/pedidos` con sesión
- **THEN** la respuesta trae `Cache-Control: private, no-store` y `noindex`

### Requirement: The shop forwards the session with its own cookie
La tienda SHALL guardar la sesión de la API en una cookie propia `httpOnly`, `sameSite=lax`, ruta `/`, `secure` en `https`, con la duración que da la API, y reenviarla a la API en cada llamada de cuenta. El navegador MUST NOT hablar con la API. La tienda MUST llamar a la API de cuentas solo en las páginas que la necesitan y solo si el navegador trae la cookie.

#### Scenario: Cookie attributes behind the proxy
- **WHEN** la clienta entra en el sitio `https` detrás del proxy
- **THEN** la cookie de sesión de la tienda es `HttpOnly`, `SameSite=Lax`, `Secure`, `Path=/` y dura 30 días

#### Scenario: Catalog without a cookie
- **WHEN** una visita sin cookie de sesión abre el catálogo
- **THEN** la tienda no llama a ninguna ruta de cuenta de la API

### Requirement: Account pages keep the shop's touch and choice rules
Las páginas de cuenta SHALL funcionar sin JavaScript (formularios y redirección 303), tener una acción principal por pantalla y cumplir las reglas táctiles de la tienda: controles de al menos 44 px con 8 px de separación, sin desplazamiento horizontal a 360 px.

#### Scenario: Without JavaScript
- **WHEN** la clienta entra con JavaScript desactivado
- **THEN** el formulario se envía, recibe 303 y llega a `volver` con su sesión

#### Scenario: Phone width
- **WHEN** se mide `/cuenta/entrar`, `/cuenta/crear` y `/cuenta/datos` a 360 px
- **THEN** no hay desplazamiento horizontal y ningún control mide menos de 44 px
