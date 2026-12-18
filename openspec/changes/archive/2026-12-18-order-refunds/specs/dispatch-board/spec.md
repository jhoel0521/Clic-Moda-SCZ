# Spec Delta

## ADDED Requirements

### Requirement: The board shows only the pairs that leave
Cada ítem del tablero SHALL traer en sus líneas solo los pares que salen: sin los apartados en una devolución que no es `VOID`, y sin las líneas que se quedaron sin pares.

#### Scenario: One of two pairs was taken out
- **WHEN** de un pedido por preparar con dos pares se aparta el de la línea 2
- **THEN** su tarjeta muestra solo el par de la línea 1, sin «+1 par»

#### Scenario: One of two equal pairs
- **WHEN** de una línea de 2 pares se aparta 1
- **THEN** la línea del tablero trae `units` 1

#### Scenario: Package to be opened again
- **WHEN** se aparta un par de un pedido que estaba en «Listos»
- **THEN** en la siguiente lectura su tarjeta está en «Por preparar» con el par que queda
