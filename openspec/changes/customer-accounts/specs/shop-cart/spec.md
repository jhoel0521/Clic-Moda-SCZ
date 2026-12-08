# Spec Delta

## MODIFIED Requirements

### Requirement: The cart lives in its own cookie
La tienda SHALL guardar el carrito en una cookie propia, `httpOnly`, `sameSite=lax`, `secure` en `https`, de 7 días, con solo la lista de líneas `{ slug, sku, units }`. Con sesión de clienta, el carrito de la cuenta MUST ser la verdad y la cookie una copia para la navegación. MUST NOT guardar en ella datos personales ni precios. Una cookie ilegible, de otra forma o con valores inválidos MUST tratarse como un carrito vacío.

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

## ADDED Requirements

### Requirement: Signing in merges the carts
Al entrar o crear la cuenta, la tienda SHALL juntar el carrito de la cuenta con el de la cookie con las reglas de agregar: para un mismo SKU gana la cantidad mayor, y lo que no entra por el máximo de pares o de líneas MUST quedar fuera con un aviso en `/carrito`. El resultado MUST guardarse en la cuenta y en la cookie.

#### Scenario: Same SKU in both
- **WHEN** la cuenta tiene 1 par de `SAN-37-BEI` y la cookie 2 pares del mismo SKU
- **THEN** después de entrar el carrito tiene 2 pares de `SAN-37-BEI`

#### Scenario: Over the limit
- **WHEN** juntar los dos carritos pasa el máximo de pares de las reglas de compra
- **THEN** las líneas que no entran quedan fuera y `/carrito` lo avisa

### Requirement: Signing out clears the cart cookie
Al cerrar sesión, la tienda SHALL borrar la cookie del carrito. El carrito guardado MUST seguir en la cuenta. Sin sesión, el carrito MUST funcionar como antes, solo en la cookie.

#### Scenario: Shared phone
- **WHEN** la clienta cierra sesión en un teléfono prestado
- **THEN** la insignia del carrito queda en 0 y, al entrar otra vez, recupera su carrito
