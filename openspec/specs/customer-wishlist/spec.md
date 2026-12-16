# customer-wishlist Specification

## Purpose

Que la clienta con cuenta guarde los productos que le gustan para volver a ellos, desde el detalle del producto, sin tallas ni avisos.

## Requirements

### Requirement: A published product is saved to the list by its slug
Con sesión, `PUT /customer/wishlist/<slug>` SHALL guardar el producto publicado de ese `slug` y responder 200; guardarlo otra vez MUST responder igual sin duplicarlo. Un `slug` que no es de un producto publicado MUST responder 404. La lista MUST admitir hasta 100 productos publicados, sin contar los despublicados, y pasado ese tope responder 422 en `slug` con «Tu lista llegó a 100 productos. Quita alguno para guardar otro».

#### Scenario: Save a product
- **WHEN** la clienta guarda `sandalia-mia`
- **THEN** recibe 200 y el producto queda en su lista

#### Scenario: Save twice
- **WHEN** la clienta guarda `sandalia-mia` dos veces
- **THEN** la lista tiene ese producto una sola vez

#### Scenario: Unpublished product
- **WHEN** la clienta guarda el `slug` de un producto inactivo
- **THEN** recibe 404 y la lista no cambia

#### Scenario: Full list
- **WHEN** la lista tiene 100 productos publicados y la clienta guarda otro
- **THEN** recibe 422 en `slug` con «Tu lista llegó a 100 productos. Quita alguno para guardar otro»

#### Scenario: Full list with an unpublished product
- **WHEN** la lista tiene 100 productos guardados, uno de ellos ya despublicado, y la clienta guarda otro
- **THEN** recibe 200 y el producto queda en su lista

### Requirement: A product is removed from the list
Con sesión, `DELETE /customer/wishlist/<slug>` SHALL quitar el producto de la lista y responder 204; quitar uno que no está, que no existe o que no está publicado MUST responder igual, sin cambiar la lista.

#### Scenario: Remove twice
- **WHEN** la clienta quita `sandalia-mia` dos veces
- **THEN** las dos respuestas son 204 y el producto no está en su lista

### Requirement: The shop asks whether a product is saved
Con sesión, `GET /customer/wishlist/<slug>` SHALL responder 200 con `{ saved: true }` si ese producto publicado está en la lista, y `{ saved: false }` si no está, si el `slug` no existe o si el producto no está publicado.

#### Scenario: Saved product
- **WHEN** la clienta guardó `sandalia-mia` y la tienda pregunta por él
- **THEN** recibe `{ saved: true }`

#### Scenario: Not saved or unknown
- **WHEN** la tienda pregunta por un producto que la clienta no guardó y por `no-existe`
- **THEN** las dos respuestas son `{ saved: false }`

### Requirement: The list shows catalog cards of published products
Con sesión, `GET /customer/wishlist` SHALL devolver los productos de la lista, del último guardado al primero, como tarjetas con la misma forma que el catálogo público. Un producto despublicado MUST NOT salir, pero MUST quedarse guardado y volver a salir si se publica otra vez.

#### Scenario: Newest first
- **WHEN** la clienta guarda `a`, después `b` y después `c`
- **THEN** la lista trae `c`, `b` y `a`, en ese orden

#### Scenario: Product unpublished after saving
- **WHEN** la clienta guardó un producto que después se desactivó
- **THEN** la lista no lo muestra y, al activarlo otra vez, vuelve a aparecer

#### Scenario: Card shape
- **WHEN** la clienta tiene 3 productos guardados
- **THEN** cada tarjeta tiene exactamente las claves de una tarjeta de `GET /public/catalog/products`
