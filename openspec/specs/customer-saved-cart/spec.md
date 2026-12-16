# customer-saved-cart Specification

## Purpose

Que el carrito de la clienta con cuenta se guarde en su cuenta y la siga entre navegadores, con la misma forma que la cookie del carrito de la tienda.

## Requirements

### Requirement: The account keeps one cart
Con sesión, `GET /customer/cart` SHALL devolver el carrito de la cuenta como `{ lines: [{ slug, sku, units }] }`, vacío si nunca se guardó. `PUT /customer/cart` SHALL reemplazarlo entero, también por uno vacío, y responder 200 con el carrito guardado. Cada cuenta MUST tener un solo carrito.

#### Scenario: Empty at first
- **WHEN** una cuenta nueva pide su carrito
- **THEN** recibe `{ lines: [] }`

#### Scenario: Replace the cart
- **WHEN** la clienta guarda un carrito de 2 líneas y después uno de 1 línea
- **THEN** el carrito de la cuenta tiene solo esa línea

#### Scenario: Empty the cart
- **WHEN** la clienta guarda `{ lines: [] }`
- **THEN** recibe 200 con `{ lines: [] }`

### Requirement: The saved cart has the cart cookie's shape
El carrito guardado MUST tener la forma de la cookie del carrito: hasta 50 líneas, cada una con `slug` y `sku` de texto no vacío de hasta 120 caracteres, `units` entero de 1 a 50 y sin SKU repetido sin distinguir mayúsculas. Un carrito que no cumple MUST responder 422 en el campo que falla y no guardarse. Una clave que no es `slug`, `sku` ni `units` MUST ignorarse. MUST NOT guardar precios ni datos personales.

#### Scenario: Zero units
- **WHEN** la clienta guarda una línea con 0 unidades
- **THEN** recibe 422 en `lines[0].units` y el carrito no cambia

#### Scenario: Repeated SKU
- **WHEN** la clienta guarda las líneas `SAN-37-BEI` y `san-37-bei`
- **THEN** recibe 422 en `lines[1].sku`

#### Scenario: Too many lines
- **WHEN** la clienta guarda 51 líneas
- **THEN** recibe 422 en `lines` y el carrito no cambia

#### Scenario: Extra key
- **WHEN** la clienta guarda una línea con `price: 1`
- **THEN** recibe 200 y el carrito guardado no tiene `price`

### Requirement: Only the account reads its cart
Las rutas del carrito guardado SHALL exigir sesión de clienta y MUST leer y escribir solo el carrito de esa cuenta.

#### Scenario: Without a session
- **WHEN** se pide `GET /customer/cart` sin sesión
- **THEN** responde 401

#### Scenario: Another account's cart
- **WHEN** dos cuentas guardan carritos distintos
- **THEN** cada una lee solo el suyo
