## MODIFIED Requirements

### Requirement: The brand palette derives from one primary color
El sistema SHALL permitir elegir un color primario y MUST derivar de el las variantes oscura, clara y suave; todo color de marca de la tienda SHALL venir de esa paleta y no de valores literales en componentes. El bronce de acento y el beige del banner y de la pagina MUST ser tokens de la tienda, no valores escritos en las paginas.

#### Scenario: Primary color changed
- **WHEN** el Gerente guarda un nuevo color primario
- **THEN** botones, enlaces, foco, insignias y degradados usan la nueva paleta

#### Scenario: Default palette
- **WHEN** no hay color configurado
- **THEN** se usa el azul noche `#1f2a3c` de la marca Vera Shoes, que cumple el contraste (14,4:1 con texto blanco), y su paleta derivada es azul oscuro, azul pizarra y un gris azulado muy claro
