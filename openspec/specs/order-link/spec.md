# order-link Specification

## Purpose

Dar a cada pedido un enlace corto que nadie puede adivinar, para mandarlo por WhatsApp y seguir el pedido sin cuenta, separado del código del pedido (`A-0012`), que sí se puede adivinar.

## Requirements

### Requirement: Every order has an unguessable link code
Cada pedido SHALL tener un código de enlace único de 10 caracteres al azar (50 bits), con las cifras y las letras mayúsculas sin `I`, `L`, `O` ni `U`. MUST NOT salir del número, la fecha ni los datos del pedido, y MUST NOT cambiar nunca. Los pedidos que ya existían MUST recibir el suyo.

#### Scenario: Two orders in a row
- **WHEN** se crean dos pedidos seguidos
- **THEN** cada uno tiene un código de 10 caracteres permitidos y los dos son distintos

#### Scenario: Code after paying
- **WHEN** un pedido se paga, se prepara y se entrega
- **THEN** su código de enlace es el mismo que al crearlo

#### Scenario: Orders created before this change
- **WHEN** se actualiza una base que ya tiene pedidos
- **THEN** todos quedan con un código de enlace distinto y válido

#### Scenario: Same order repeated
- **WHEN** la tienda repite un pedido con la misma `Idempotency-Key`
- **THEN** recibe el pedido original con su mismo código de enlace

### Requirement: The link code stays out of other views
El código de enlace SHALL aparecer solo en la vista pública del pedido y en la lista de pedidos de la cuenta. MUST NOT aparecer en las respuestas del personal ni en lo que lee el agente de ventas.

#### Scenario: Order read by the agent
- **WHEN** el agente de ventas busca un pedido por su código o lista los de un teléfono
- **THEN** la respuesta no trae el código de enlace ni el id

#### Scenario: Order read by the team
- **WHEN** Atención lee un pedido `WEB` en la API
- **THEN** la respuesta no trae el código de enlace

### Requirement: A link code is read leniently
El sistema SHALL leer un código de enlace sin distinguir mayúsculas, con `O` como `0` e `I` o `L` como `1`. Un texto que no tiene esa forma MUST tratarse como un pedido que no existe.

#### Scenario: Lowercase link
- **WHEN** se lee el pedido con su código en minúsculas
- **THEN** se obtiene el mismo pedido

#### Scenario: Readable code is not a link
- **WHEN** se pide un pedido con `A-0012` o `A0012`
- **THEN** la respuesta es 404 `ORDER_NOT_FOUND`
