# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
