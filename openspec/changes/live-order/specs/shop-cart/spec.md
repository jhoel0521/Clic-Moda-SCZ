# Spec Delta

## MODIFIED Requirements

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
