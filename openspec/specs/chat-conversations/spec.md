# chat-conversations Specification

## Purpose

La conversación con una clienta: el registro de sus mensajes, el orden en que se procesan, sus estados, la derivación a una persona con su respuesta fija, la pausa por chat, devolver el caso al agente y el interruptor global.

## Requirements

### Requirement: Every conversation is recorded
La API SHALL guardar una conversación por canal y número, con cada mensaje entrante y saliente, su autor (clienta, agente, persona o sistema), su hora y su estado. Gerente y Atención MUST poder listar las conversaciones y leer sus mensajes en orden; Despacho no.

#### Scenario: Chat in order
- **WHEN** la clienta escribe «Hola» y después «¿Tienen la talla 37?», y el chat recibe la respuesta fija
- **THEN** `GET /conversations/:id/messages` devuelve los tres mensajes en ese orden, con su autor y su estado

#### Scenario: Dispatch does not read chats
- **WHEN** Despacho pide `GET /conversations`
- **THEN** recibe 403

### Requirement: Messages of a conversation are processed one at a time in order
Cada mensaje entrante SHALL procesarse una sola vez y en orden de llegada dentro de su conversación: un mensaje no empieza mientras el anterior de su chat sigue en proceso. Dos conversaciones distintas MUST poder procesarse a la vez.

#### Scenario: Two messages of the same chat
- **WHEN** llegan dos mensajes del mismo chat y el que responde tarda 2 s con el primero
- **THEN** el segundo empieza después de que el primero termina, y las respuestas salen en el orden de los mensajes

#### Scenario: Two chats at once
- **WHEN** llegan a la vez un mensaje de un chat y otro de un segundo chat, con dos trabajadores
- **THEN** los dos se procesan al mismo tiempo

#### Scenario: Worker lost its claim
- **WHEN** un trabajador toma un mensaje y no termina antes de que venza su plazo
- **THEN** otro trabajador lo retoma, y el primero ya no puede marcarlo como terminado

#### Scenario: Message that keeps failing
- **WHEN** un mensaje se reclama por cuarta vez
- **THEN** no se llama al que responde, el mensaje queda terminado y el chat espera a una persona con `PROCESSING_FAILED`

### Requirement: Every attachment goes to a person
Un mensaje con adjunto SHALL pasar el chat a una persona con el motivo `ATTACHMENT` sin llamar al que responde, también con el agente encendido y el chat en manos del agente.

#### Scenario: Payment receipt
- **WHEN** la clienta manda una foto en un chat que atiende el agente
- **THEN** el que responde no recibe ninguna llamada, el chat espera a una persona con `ATTACHMENT` y recibe la respuesta fija

#### Scenario: All attachments of the suite
- **WHEN** la prueba manda 10 adjuntos en 10 chats distintos
- **THEN** los 10 chats esperan a una persona y el que responde no recibió ninguna llamada

### Requirement: Handing off sends a fixed reply once
Al pasar un chat a una persona, el sistema SHALL enviar el texto fijo «Te atiende una persona del equipo en unos minutos», que no escribe el modelo. Si el chat ya espera a una persona o una persona lo atiende, MUST NOT enviarlo otra vez.

#### Scenario: First handoff
- **WHEN** un chat que atiende el agente pasa a una persona por un adjunto
- **THEN** la clienta recibe «Te atiende una persona del equipo en unos minutos»

#### Scenario: Second attachment while waiting
- **WHEN** la clienta manda otro adjunto mientras el chat espera a una persona
- **THEN** no recibe otra respuesta fija

### Requirement: A message written as a person pauses the agent
Un mensaje escrito como persona en un chat SHALL dejar el chat «persona atendiendo» al guardarse. Desde que la ruta responde, ninguna respuesta del agente de ese chat MUST salir: la que se estaba escribiendo queda descartada. Los mensajes que la clienta escribe en pausa no se responden después.

#### Scenario: Person writes while the agent is answering
- **WHEN** el que responde tarda 2 s y, 1 s después del mensaje de la clienta, Atención escribe en ese chat
- **THEN** el mensaje de Atención sale, la respuesta del agente queda descartada y la clienta no la recibe

#### Scenario: Paused within 5 seconds
- **WHEN** Atención escribe en un chat y 5 s después la clienta escribe otra vez
- **THEN** el que responde no recibe ninguna llamada por ese mensaje

### Requirement: Returning the case resumes the agent
«Devolver al agente» SHALL dejar el chat «agente atendiendo» y el siguiente mensaje de la clienta MUST llegar al que responde. Devolver un chat cerrado MUST responder 409 `CONVERSATION_STATE_CONFLICT`. Cerrar un chat lo deja «cerrado» y el siguiente mensaje de la clienta lo reabre para el agente.

#### Scenario: Return and the agent answers
- **WHEN** Atención devuelve un chat pausado y la clienta escribe «Gracias»
- **THEN** el que responde recibe ese mensaje y su respuesta sale

#### Scenario: Closed chat reopens
- **WHEN** la clienta escribe en un chat cerrado
- **THEN** el chat pasa a «agente atendiendo» y su mensaje llega al que responde

### Requirement: A global switch turns the agent off
Gerente y Atención SHALL poder apagar y encender el agente. Al apagar, los chats del agente que esperan una respuesta (un mensaje sin procesar, o el último de la clienta con menos de 24 horas) MUST pasar a una persona con `AGENT_OFF`, sin mensajes masivos; los demás pasan cuando la clienta escribe, sin respuesta automática. Encender no cambia ningún chat.

#### Scenario: Switch off
- **WHEN** el Gerente apaga el agente con un chat del agente cuyo último mensaje es de la clienta hace 10 minutos y otro respondido hace 3 días
- **THEN** el primero espera a una persona con `AGENT_OFF`, el segundo sigue con el agente y ninguna clienta recibe un mensaje

#### Scenario: Old chat writes after the switch
- **WHEN** con el agente apagado escribe la clienta del chat respondido hace 3 días
- **THEN** su chat espera a una persona con `AGENT_OFF`, recibe la respuesta fija y el que responde no recibe ninguna llamada

#### Scenario: New message with the agent off
- **WHEN** con el agente apagado escribe una clienta nueva
- **THEN** su chat espera a una persona con `AGENT_OFF`, recibe la respuesta fija y el que responde no recibe ninguna llamada

#### Scenario: Dispatch cannot switch
- **WHEN** Despacho pide `PUT /channel/agent-switch`
- **THEN** recibe 403
