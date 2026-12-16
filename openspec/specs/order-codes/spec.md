# order-codes Specification

## Purpose

Dar a cada pedido un código corto que una persona puede dictar, escribir y buscar sin errores, sacado del número que el pedido ya tiene, para seguir y controlar los pedidos en la tienda, en el panel y por WhatsApp.

## Requirements

### Requirement: Every order has a readable code from its number
Cada pedido SHALL tener un código que sale de su número, sin guardarlo aparte: series de 9999 pedidos, cada una con una letra (`A-0001` a `A-9999`, luego `B-0001`). Las letras MUST ser las 24 del alfabeto sin `I` ni `O`; después de `Z` sigue `AA`, luego `AB`, hasta `ZZ`, y después de `ZZ-9999` sigue `AAA-0001`. La posición MUST escribirse con 4 dígitos.

#### Scenario: First orders of the first series
- **WHEN** se forma el código de los números 1, 12 y 9999
- **THEN** los códigos son `A-0001`, `A-0012` y `A-9999`

#### Scenario: Next series
- **WHEN** se forma el código de los números 10000 y 19998
- **THEN** los códigos son `B-0001` y `B-9999`

#### Scenario: Letters skip I and O
- **WHEN** se forma el código de los números 79992 y 79993
- **THEN** los códigos son `H-9999` y `J-0001`

#### Scenario: After Z comes AA
- **WHEN** se forma el código de los números 239976, 239977 y 249976
- **THEN** los códigos son `Z-9999`, `AA-0001` y `AB-0001`

#### Scenario: After ZZ comes three letters
- **WHEN** se forma el código de los números 5999400 y 5999401
- **THEN** los códigos son `ZZ-9999` y `AAA-0001`, y `AAA-0001` no se lee como código

#### Scenario: A gap in the numbers
- **WHEN** la base salta del número 41 al 43
- **THEN** existen `A-0041` y `A-0043` y ningún pedido tiene `A-0042`

### Requirement: A code is read leniently
El sistema SHALL leer un código sin importar mayúsculas, espacios ni el guion, y con menos ceros a la izquierda. MUST aceptar solo 1 o 2 letras sin `I` ni `O` seguidas de 1 a 4 dígitos, con una posición de 1 a 9999; cualquier otro texto no es un código y la búsqueda lo trata como texto.

#### Scenario: Different ways to write the same code
- **WHEN** se leen `a12`, `A 12`, `a-0012`, ` A-0012 ` y `A0012`
- **THEN** los cinco son el código `A-0012`

#### Scenario: Two-letter series
- **WHEN** se lee `ab-7`
- **THEN** es el código `AB-0007`

#### Scenario: Not a code
- **WHEN** se leen `A-0000`, `A12345`, `I-0001`, `O7`, `ABC-12`, `BOT-38` y `12`
- **THEN** ninguno es un código

### Requirement: Every order response carries the code
Toda respuesta de un pedido SHALL llevar su código en `code`: las del personal (crear, consultar, cada pedido de la lista, confirmar el pago y cancelar) junto al `number`, y las públicas (crear desde la tienda y la vista pública) en lugar del `number`.

#### Scenario: Staff response
- **WHEN** Atención consulta por `GET /orders/:id` el pedido con número 12
- **THEN** la respuesta trae `number` 12 y `code` `A-0012`

#### Scenario: Public response
- **WHEN** la tienda crea un pedido que recibe el número 10000
- **THEN** la respuesta trae `code` `B-0001` y no trae `number`
