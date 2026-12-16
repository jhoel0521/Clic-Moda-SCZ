# Spec Delta

## ADDED Requirements

### Requirement: Public photos carry their color
Cada foto del detalle y la foto de cada tarjeta SHALL traer `color`: el color de la foto tal como está en las variantes, o null si vale para todos.

#### Scenario: Detail with colors
- **WHEN** se pide un producto con una foto «Negro» y otra sin color
- **THEN** la primera trae `color` «Negro» y la segunda `color` null

### Requirement: A color filter shows the photo of that color
En un listado filtrado por color, la foto de cada producto SHALL ser la primera publicada cuyo color es de una de las familias pedidas. Si no hay ninguna, MUST ser la principal. Sin filtro de color MUST ser la principal.

#### Scenario: Filter by black
- **WHEN** un modelo tiene la foto principal «Vino» y otra «Negro», y se listan los productos negros
- **THEN** su tarjeta trae la foto «Negro»

#### Scenario: No photo of the filtered color
- **WHEN** un modelo tiene variantes negras pero solo una foto «Vino», y se listan los productos negros
- **THEN** su tarjeta trae la foto «Vino»
