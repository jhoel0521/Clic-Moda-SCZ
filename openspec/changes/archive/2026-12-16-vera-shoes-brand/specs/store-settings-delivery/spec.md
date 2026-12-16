## MODIFIED Requirements

### Requirement: Defaults are used when settings are unavailable
El sistema SHALL usar los ultimos valores validos y, si no hay, la semilla ("Vera Shoes" y la paleta predeterminada) cuando la API no responda, sin mostrar un error al visitante.

#### Scenario: API down
- **WHEN** la API falla despues de haber servido un valor valido
- **THEN** la tienda sigue mostrando ese valor
