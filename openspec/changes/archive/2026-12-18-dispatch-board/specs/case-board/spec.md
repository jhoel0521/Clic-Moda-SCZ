# Spec Delta

## MODIFIED Requirements

### Requirement: The board works on a phone
A 360 px el tablero SHALL mostrar las columnas como pestañas con su número, sin desplazamiento horizontal, con controles de 44 × 44 px o más separados 8 px. En el teléfono, Atención y el Gerente MUST ver «Casos», «Pedidos», «Despacho», «Inventario» y «Más»; Despacho ve sus 5 enlaces sin «Más».

#### Scenario: Board at 360 px
- **WHEN** Atención abre «Casos» a 360 px
- **THEN** no hay desplazamiento horizontal y ningún control mide menos de 44 × 44 px

#### Scenario: Menu by role
- **WHEN** Atención, el Gerente y Despacho abren el panel a 360 px
- **THEN** Atención y el Gerente ven «Casos», «Pedidos», «Despacho», «Inventario» y «Más», con «Clientas» dentro de «Más», y Despacho ve «Inicio», «Despacho», «Pedidos», «Inventario» y «Categorías», sin «Casos» ni «Más»
