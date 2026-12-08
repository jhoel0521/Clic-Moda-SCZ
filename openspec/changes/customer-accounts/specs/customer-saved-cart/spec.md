# Spec Delta

## Purpose

Que el carrito de la clienta con cuenta se guarde en su cuenta y la siga entre navegadores, con la misma forma y los mismos límites que el carrito de la tienda.

## ADDED Requirements

### Requirement: The account keeps one cart
Con sesión, `GET /customer/cart` SHALL devolver el carrito de la cuenta como `{ lines: [{ slug, sku, units }] }`, vacío si nunca se guardó. `PUT /customer/cart` SHALL reemplazarlo entero y devolverlo. Cada cuenta MUST tener un solo carrito.

#### Scenario: Empty at first
- **WHEN** una cuenta nueva pide su carrito
- **THEN** recibe `{ lines: [] }`

#### Scenario: Replace the cart
- **WHEN** la clienta guarda un carrito de 2 líneas y después uno de 1 línea
- **THEN** el carrito de la cuenta tiene solo esa línea

### Requirement: The saved cart has the cart's shape and limits
El carrito guardado MUST tener como máximo 50 líneas, cada una con `slug` y `sku` de texto no vacío de hasta 120 caracteres, `units` entero de 1 a 50 y sin SKU repetido sin distinguir mayúsculas. Un carrito que no cumple MUST responder 422 en el campo que falla y no guardarse. MUST NOT guardar precios ni datos personales.

#### Scenario: Zero units
- **WHEN** la clienta guarda una línea con 0 unidades
- **THEN** recibe 422 en `lines[0].units` y el carrito no cambia

#### Scenario: Repeated SKU
- **WHEN** la clienta guarda las líneas `SAN-37-BEI` y `san-37-bei`
- **THEN** recibe 422 en `lines[1].sku`

#### Scenario: Too many lines
- **WHEN** la clienta guarda 51 líneas
- **THEN** recibe 422 en `lines` y el carrito no cambia

### Requirement: Only the account reads its cart
Las rutas del carrito guardado SHALL exigir sesión de clienta y MUST leer y escribir solo el carrito de esa cuenta.

#### Scenario: Without a session
- **WHEN** se pide `GET /customer/cart` sin sesión
- **THEN** responde 401
