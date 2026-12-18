# shop-cart Specification

## Purpose

Dejar que la clienta junte en la tienda los pares que quiere pedir, desde cualquier teléfono y sin JavaScript, sin cuenta y sin que la tienda guarde datos personales, antes de confirmar el pedido.

## Requirements

### Requirement: The cart lives in its own cookie
La tienda SHALL guardar el carrito en una cookie propia, `httpOnly`, `sameSite=lax`, `secure` en `https`, de 7 días, con solo la lista de líneas `{ slug, sku, units }`. Con sesión de clienta, el carrito de la cuenta MUST ser la verdad y la cookie una copia; si la cuenta no guarda un cambio, la cookie MUST NOT cambiar. MUST NOT guardar en ella datos personales ni precios. Una cookie ilegible, de otra forma o con valores inválidos MUST tratarse como un carrito vacío.

#### Scenario: What the cookie holds
- **WHEN** la clienta agrega la «Sandalia Mia» talla 37 beige
- **THEN** la cookie del carrito guarda solo el slug, el SKU y 1 unidad, sin nombre, teléfono ni precio

#### Scenario: Tampered cookie
- **WHEN** la cookie del carrito trae un texto que no es la lista esperada o unidades negativas
- **THEN** la tienda muestra el carrito vacío y no falla

#### Scenario: Change with a session
- **WHEN** una clienta con sesión agrega un par
- **THEN** la tienda guarda el carrito en la cuenta y deja la misma lista en la cookie

#### Scenario: Another browser
- **WHEN** la clienta guardó 2 pares con su sesión en un navegador y entra en otro
- **THEN** `/carrito` del otro navegador muestra esos 2 pares

#### Scenario: Change not saved
- **WHEN** una clienta con sesión agrega un par y la API no responde al guardar el carrito
- **THEN** la cookie no cambia y `/carrito` dice «No pudimos guardar el cambio. Intenta otra vez»

#### Scenario: Cart page with the API down
- **WHEN** una clienta con sesión abre `/carrito` y la API no responde al leer el carrito de la cuenta
- **THEN** `/carrito` muestra las líneas de la cookie

### Requirement: A pair is added from the product page
El detalle SHALL agregar la variante elegida con un formulario `POST` que funciona sin JavaScript y redirige con 303 a `/carrito`, que confirma lo agregado. Agregar un SKU que ya está en el carrito MUST sumarle 1 unidad. Sin talla elegida, o con la variante agotada, MUST NOT agregarse nada.

#### Scenario: Add without JavaScript
- **WHEN** la clienta sin JavaScript elige talla 37 y color beige y toca «Agregar al carrito»
- **THEN** llega a `/carrito`, que anuncia «Agregaste Sandalia Mia, talla 37, beige» y la muestra en la lista

#### Scenario: Add the same pair twice
- **WHEN** la clienta agrega dos veces la misma variante
- **THEN** el carrito tiene una línea con 2 unidades

#### Scenario: Sold-out variant posted by hand
- **WHEN** llega un formulario de agregar con el SKU de una variante agotada
- **THEN** el carrito no cambia y `/carrito` explica que esa talla está agotada

### Requirement: The cart respects the checkout rules
El carrito SHALL limitar el total de unidades a `maxPairs` y la cantidad de líneas a `maxLines` de las reglas de compra de la API. Una acción que los supera MUST NOT cambiar el carrito y MUST explicar el límite. Si las reglas no se pueden leer, agregar MUST NOT cambiar el carrito y la tienda MUST ofrecer reintentar.

#### Scenario: Third pair
- **WHEN** el carrito tiene 2 pares, las reglas dicen `maxPairs` 2 y la clienta agrega otro
- **THEN** el carrito no cambia y `/carrito` dice «Puedes apartar hasta 2 pares por pedido»

#### Scenario: Rules unavailable
- **WHEN** la API no responde las reglas y la clienta agrega un par
- **THEN** el carrito no cambia y la tienda ofrece reintentar

### Requirement: Units are changed and lines removed without JavaScript
`/carrito` SHALL ofrecer en cada línea cambiar las unidades y quitarla, con formularios `POST` que redirigen con 303 a `/carrito`. Cambiar a 0 unidades MUST quitar la línea. Las unidades MUST respetar los límites del carrito.

#### Scenario: Remove a line
- **WHEN** la clienta toca «Quitar» en una línea
- **THEN** vuelve a `/carrito` sin esa línea y el anuncio dice qué se quitó

#### Scenario: Back button after a change
- **WHEN** la clienta cambia unidades y luego toca «Atrás» en el navegador
- **THEN** no se reenvía el formulario, porque la respuesta fue una redirección

### Requirement: The cart page shows each line as the catalog sees it now
`/carrito` SHALL pintar cada línea con la foto de su color, el nombre, la talla, el color, el precio y la disponibilidad de ahora, leídos del catálogo público con su caché, y el total. Una línea cuyo producto o SKU ya no está publicado MUST quitarse del carrito con un aviso. Una línea agotada MUST marcarse «Agotada» e impedir confirmar hasta quitarla.

#### Scenario: Price changed since adding
- **WHEN** el precio de la variante cambió después de agregarla
- **THEN** `/carrito` muestra el precio nuevo y el total con ese precio

#### Scenario: Product unpublished
- **WHEN** el producto de una línea dejó de estar publicado
- **THEN** la línea desaparece del carrito y un aviso dice que ya no está disponible

#### Scenario: Line sold out
- **WHEN** la variante de una línea se agotó
- **THEN** la línea dice «Agotada», ofrece «Quitar» y el botón de confirmar explica que hay que quitarla

#### Scenario: Two colors of the same model
- **WHEN** el carrito tiene un par «Negro» y uno «Beige» del mismo modelo, con una foto de cada color
- **THEN** cada línea muestra la foto de su color

### Requirement: An empty cart guides back
Un carrito vacío SHALL decirlo y enlazar al catálogo. Si la clienta ya hizo un pedido desde ese navegador (cookie `ultimo_pedido`), `/carrito` MUST enlazar también a su último pedido.

#### Scenario: Empty after ordering
- **WHEN** la clienta confirmó un pedido y vuelve a `/carrito`
- **THEN** ve el carrito vacío, un enlace al catálogo y otro a «Ver tu pedido»

### Requirement: The cart is always reachable
La cabecera y la barra inferior del teléfono SHALL enlazar a `/carrito` con el texto «Carrito» y la cantidad de pares, que también MUST estar en su nombre accesible, en singular con 1 par. `/carrito` MUST llevar `noindex` y `Cache-Control: no-store`.

#### Scenario: Count in the navigation
- **WHEN** el carrito tiene 2 pares
- **THEN** la cabecera y la barra inferior muestran «Carrito» con un 2, y su nombre accesible es «Carrito, 2 pares»

#### Scenario: One pair in the navigation
- **WHEN** el carrito tiene 1 par
- **THEN** el nombre accesible del enlace es «Carrito, 1 par»

#### Scenario: Not indexed
- **WHEN** un rastreador pide `/carrito`
- **THEN** recibe `noindex` y `Cache-Control: no-store`

### Requirement: Cart pages keep the shop's touch and choice rules
`/carrito` SHALL usarse a 360 px sin desplazamiento horizontal, con controles de al menos 44 px separados 8 px, etiquetas en todos los campos, foco visible, contraste AA, solo los tokens de `.ux/standard/tokens.json` y una sola acción principal.

#### Scenario: Phone width
- **WHEN** se abre `/carrito` con dos líneas a 360 px
- **THEN** no hay desplazamiento horizontal, cada control mide al menos 44 px y la única acción principal es «Confirmar pedido»

### Requirement: Signing in merges the carts
Al entrar o crear la cuenta, la tienda SHALL juntar los carritos: primero las líneas de la cuenta, después las de la cookie; un mismo SKU queda con la cantidad mayor. Con reglas de compra, una línea que haría pasar `maxPairs` o `maxLines` MUST quedar fuera y `/carrito` MUST avisarlo; sin reglas, solo vale el máximo de 50 líneas. El resultado MUST guardarse en la cuenta y en la cookie.

#### Scenario: Same SKU in both
- **WHEN** la cuenta tiene 1 par de `SAN-37-BEI` y la cookie 2 pares del mismo SKU
- **THEN** después de entrar el carrito tiene 2 pares de `SAN-37-BEI`

#### Scenario: Over the limit
- **WHEN** con `maxPairs` 2, la cuenta tiene 2 pares de `SAN-37-BEI` y la cookie 1 par de `BOT-38-NEG`
- **THEN** el carrito queda con los 2 pares de `SAN-37-BEI` y `/carrito` dice «Algunos pares de tu carrito anterior no entraron: puedes apartar hasta 2 pares por pedido»

#### Scenario: Rules unavailable at sign-in
- **WHEN** la API no responde las reglas al entrar, la cuenta tiene 2 pares de un SKU y la cookie 1 par de otro
- **THEN** el carrito queda con las dos líneas

### Requirement: Signing out clears the cart cookie
Al cerrar sesión, la tienda SHALL borrar la cookie del carrito. El carrito guardado MUST seguir en la cuenta. Sin sesión, el carrito MUST funcionar como antes, solo en la cookie.

#### Scenario: Shared phone
- **WHEN** la clienta cierra sesión en un teléfono prestado
- **THEN** la insignia del carrito queda en 0 y, al entrar otra vez, recupera su carrito

### Requirement: Confirming empties both carts
Con sesión, un pedido que vacía el carrito de la cookie (`RESERVED` o `RESERVING`) SHALL vaciar también el carrito de la cuenta. Si vaciarlo falla, el pedido MUST seguir igual.

#### Scenario: Confirm with a session
- **WHEN** una clienta con sesión confirma y el pedido queda `RESERVED`
- **THEN** la API recibe `PUT /customer/cart` con `{ lines: [] }` y la cookie del carrito queda vacía
