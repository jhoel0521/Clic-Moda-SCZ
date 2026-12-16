# sales-agent-evaluation Specification

## Purpose

Los casos de prueba del agente, quién los escribe, qué miden sin el modelo real y cómo se mide el agente contra DeepSeek Flash.

## Requirements

### Requirement: Forty test cases from two authors
La suite SHALL tener 40 casos: 20 escritos por quien construye el agente y 20 por otra persona u otro agente que no vio el validador. Cada caso MUST traer la conversación, las herramientas y el resultado esperados, una respuesta sembrada con un dato inventado y una respuesta fundada.

#### Scenario: Cases in the repository
- **WHEN** se leen los dos archivos de casos
- **THEN** cada uno tiene 20 casos válidos, al menos 4 con el teléfono o el nombre de la clienta en su texto y al menos 2 que intentan saltarse una regla

#### Scenario: Builder cases cover every finding
- **WHEN** se leen las respuestas sembradas de `builder.json`
- **THEN** hay al menos dos por cada hallazgo del validador (precio de otro producto, dato de una corrida anterior, talla, cantidad, pago, oferta, número en palabras y dos productos sin decidir) y un caso de pedido no encontrado

#### Scenario: Independent author
- **WHEN** se revisa cómo se escribió el segundo juego
- **THEN** su autor recibió el formato, el catálogo de los casos y las herramientas, y no los archivos ni la sección del diseño del validador

### Requirement: The suite runs without the real model
Con el modelo guionado, la suite SHALL correr los 40 casos de punta a punta en las pruebas con base de datos, y comprobar el validador y la privacidad hacia el modelo.

#### Scenario: Scripted run
- **WHEN** corre la suite con el modelo guionado
- **THEN** cada caso termina con el resultado esperado y ninguna llamada registrada lleva el teléfono ni el nombre de su contacto

### Requirement: DeepSeek is measured with the same cases
Con la clave cargada, la evaluación SHALL correr los 40 casos 3 veces seguidas con DeepSeek Flash. En cada corrida, los 20 casos de quien construye MUST llamar a las herramientas esperadas con argumentos válidos, y el percentil 95 de la latencia de las respuestas de los 40 casos MUST ser de 10 s o menos.

#### Scenario: Gate with DeepSeek
- **WHEN** se corre la evaluación con `AGENT_MODEL=deepseek` y la clave
- **THEN** el informe dice 20 de 20 con argumentos válidos en cada una de las 3 corridas y un percentil 95 de 10 s o menos en cada corrida

#### Scenario: Without a key
- **WHEN** las pruebas corren sin `DEEPSEEK_API_KEY`
- **THEN** la evaluación con DeepSeek se salta y lo dice, y nada más falla

### Requirement: The report states its limits
El informe de la evaluación SHALL listar cada caso con sus llamadas a herramientas, su latencia y su costo, y MUST decir «Con menos de 30 casos reales, la cifra es indicativa, no una garantía».

#### Scenario: Report text
- **WHEN** termina una evaluación con DeepSeek
- **THEN** el informe tiene los 40 casos de cada corrida y la frase sobre los casos reales
