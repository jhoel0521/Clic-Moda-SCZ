# Spec Delta

## ADDED Requirements

### Requirement: The privacy page names the refund data
`/privacidad` SHALL decir, en «Qué guardamos», que si la tienda devuelve dinero guarda cuánto, cuándo, por qué medio y una nota del equipo, y que ese registro queda con el pedido. MUST decir también que una cuenta sin uso no se borra mientras haya dinero por devolver, y que el enlace del pedido muestra cuánto se le devolvió y cuándo.

#### Scenario: Refund data in the privacy page
- **WHEN** una visita abre `/privacidad`
- **THEN** lee en «Qué guardamos» qué se guarda de una devolución; en el plazo de la cuenta, que una cuenta con dinero por devolver no se borra; y donde dice qué ve quien tiene el enlace, que muestra cuánto se devolvió y cuándo
