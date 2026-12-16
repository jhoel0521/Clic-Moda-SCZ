# copilot-approval Specification

## Purpose

La cola de aprobación del modo copiloto: dónde esperan los borradores del agente y cómo una persona los aprueba, los corrige o los rechaza.

## Requirements

### Requirement: Drafts wait in the board
Un chat con un borrador del agente SHALL estar en «Espera a una persona» con el motivo «Borrador por aprobar». `GET /drafts` MUST devolver a Gerente y Atención los borradores pendientes de todos los chats, el más viejo primero.

#### Scenario: Copilot draft
- **WHEN** con `AGENT_MODE=copilot` la clienta pregunta por su pedido
- **THEN** su tarjeta está en «Espera a una persona» con «Borrador por aprobar» y la clienta no recibió nada

### Requirement: A person approves or corrects a draft
«Aprobar y enviar» SHALL enviar el borrador tal cual; «Corregir» MUST enviar el texto corregido y guardar el original. Los dos guardan quién lo revisó y salen aunque el chat ya no esté en manos del agente. Un borrador ya revisado responde 409 `DRAFT_ALREADY_REVIEWED`.

#### Scenario: Approve
- **WHEN** Atención aprueba un borrador
- **THEN** la clienta lo recibe y el mensaje queda aprobado por Atención

#### Scenario: Correct
- **WHEN** Atención cambia «llega mañana» por «llega el lunes» y envía
- **THEN** la clienta recibe «llega el lunes» y el mensaje guarda el texto original

#### Scenario: Approve twice
- **WHEN** dos personas aprueban el mismo borrador, una después de la otra
- **THEN** la segunda recibe 409 `DRAFT_ALREADY_REVIEWED`, el panel le dice «Otra persona ya revisó este borrador» y la clienta recibió un solo mensaje

### Requirement: A person rejects a draft with a reason
«Rechazar» SHALL pedir un motivo (dato equivocado, tono, no hacía falta responder u otro, este con una nota) y dejar el borrador descartado sin enviarlo. Sin motivo, o con «otro» sin nota, MUST responder 422.

#### Scenario: Reject for wrong data
- **WHEN** Atención rechaza un borrador con «Dato equivocado»
- **THEN** la clienta no recibe nada y el borrador queda rechazado con ese motivo

#### Scenario: Other without a note
- **WHEN** Atención rechaza con «Otro» sin nota
- **THEN** recibe 422 en `note` y el borrador sigue pendiente
