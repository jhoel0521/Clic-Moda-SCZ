# Spec Delta

## MODIFIED Requirements

### Requirement: Staff order responses carry the code and described lines
Las respuestas del personal de un pedido (crear, consultar, confirmar el pago y cancelar) SHALL llevar además `code` y, en cada línea, `productName`, `slug`, `size`, `color` y `photo` (el id y la revisión de la foto publicada del color pedido, o null). Esa descripción MUST NOT traer datos de la clienta.

#### Scenario: Read a described order
- **WHEN** Atención consulta por `GET /orders/:id` el pedido 12, de 1 par de «Sandalia Mia», talla 37, beige
- **THEN** la respuesta trae `code` `A-0012` y la línea con `productName` «Sandalia Mia», su `slug`, `size` 37, `color` beige y `photo` con `id` y `revision`

#### Scenario: Confirming returns the described order
- **WHEN** Atención confirma el pago de ese pedido
- **THEN** la respuesta trae el mismo `code` y las mismas líneas descritas
