# agent-texts-editing Specification

## Purpose

La edición de los textos del negocio que usa el agente: envíos, pagos, cambios, tallas, horarios y dirección.

## Requirements

### Requirement: The manager edits the agent texts
`PUT /agent/texts/:key` SHALL guardar el texto de una de las seis claves, de 1 a 4000 caracteres, y `DELETE /agent/texts/:key` MUST volver al texto genérico. Solo el Gerente; Atención y Despacho reciben 403. La siguiente respuesta del agente ya usa el texto nuevo.

#### Scenario: Save the payment text
- **WHEN** el Gerente guarda el texto de pagos con los datos de la cuenta del negocio
- **THEN** `GET /agent/texts` lo devuelve con `isDefault: false` y la siguiente llamada al modelo lo lleva en sus instrucciones

#### Scenario: Back to generic
- **WHEN** el Gerente vuelve al genérico el texto de horarios
- **THEN** `GET /agent/texts` devuelve el genérico con `isDefault: true`

#### Scenario: Attention cannot edit
- **WHEN** Atención pide `PUT /agent/texts/PAGOS`
- **THEN** recibe 403

#### Scenario: Text too long
- **WHEN** el Gerente guarda 4001 caracteres
- **THEN** recibe 422 en `body` y el texto anterior sigue

### Requirement: The agent texts screen
La pantalla «Agente» SHALL mostrar los seis textos con su nombre, si son genéricos o del negocio, un contador de caracteres, «Guardar» y «Volver al genérico» con confirmación. Solo el Gerente la ve en el menú; quien no tiene permiso MUST volver al inicio.

#### Scenario: Edit from the screen
- **WHEN** el Gerente cambia «Horarios» y toca «Guardar»
- **THEN** el botón se desactiva mientras guarda, se anuncia «Guardado» y el texto dice «Texto del negocio»

#### Scenario: Attention opens the screen
- **WHEN** Atención abre `/agente`
- **THEN** el panel la lleva al inicio
