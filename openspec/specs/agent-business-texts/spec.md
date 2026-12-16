# agent-business-texts Specification

## Purpose

Los textos del negocio que el agente lleva completos en sus instrucciones: envíos, pagos, cambios, guía de tallas, horarios y dirección.

## Requirements

### Requirement: Six business texts with generic defaults
El agente SHALL tener seis textos del negocio: envíos, pagos, cambios, tallas, horarios y dirección. Mientras el equipo no guarde el suyo, cada uno MUST tomar su texto genérico del código, que no inventa montos, datos de pago, horarios ni direcciones.

#### Scenario: Before the partners deliver theirs
- **WHEN** nadie guardó textos
- **THEN** `GET /agent/texts` devuelve los seis genéricos con `isDefault: true` y ninguno tiene un número

#### Scenario: Generic payment text
- **WHEN** la clienta pregunta cómo pagar y el texto de pagos es el genérico
- **THEN** las instrucciones del agente dicen que los datos para pagar los pasa una persona del equipo

### Requirement: The texts go complete in the instructions
Los seis textos SHALL ir completos en las instrucciones del agente en cada llamada al modelo, y los montos que contienen MUST contar como fundados para el validador.

#### Scenario: Shipping cost in the texts
- **WHEN** el texto de envíos dice «El envío en la ciudad cuesta Bs 15» y la respuesta dice «el envío cuesta Bs 15»
- **THEN** la respuesta pasa el validador

### Requirement: Staff can read the texts
Gerente y Atención SHALL poder leer los seis textos con `GET /agent/texts`; Despacho MUST recibir 403.

#### Scenario: Dispatch reads texts
- **WHEN** Despacho pide `GET /agent/texts`
- **THEN** recibe 403
