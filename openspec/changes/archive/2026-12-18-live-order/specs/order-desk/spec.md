# Spec Delta

## MODIFIED Requirements

### Requirement: Order lines are described
La descripción de una línea SHALL traer, por su variante, el nombre del producto, su `slug`, la talla, el color y una foto con su id y su revisión, o null. La foto MUST ser la primera publicada de ese color, sin distinguir mayúsculas ni espacios al borde (las tildes cuentan); si no hay, la primera sin color; si tampoco, la primera publicada. MUST describir también variantes y productos inactivos, porque un pedido viejo sigue mostrándose.

#### Scenario: First photo was deleted
- **WHEN** el producto tiene fotos sin color en las posiciones 0 y 1 y la imagen de la posición 0 se borró
- **THEN** la foto de la línea es la de la posición 1

#### Scenario: Product without photos
- **WHEN** el producto no tiene fotos publicadas
- **THEN** la foto de la línea es null y el resto de la descripción está completa

#### Scenario: Inactive product
- **WHEN** el pedido es de un producto que el Gerente desactivó después
- **THEN** la línea sigue descrita con su nombre, talla y color

#### Scenario: Photo of the ordered color
- **WHEN** el producto tiene una foto «Negro» en la posición 0 y una «Beige» en la 1, y la línea es de la variante «beige»
- **THEN** la foto de la línea es la de la posición 1

#### Scenario: Color without its own photo
- **WHEN** el producto tiene una foto «Negro» en la posición 0 y una sin color en la 1, y la línea es de la variante «Rojo»
- **THEN** la foto de la línea es la de la posición 1
