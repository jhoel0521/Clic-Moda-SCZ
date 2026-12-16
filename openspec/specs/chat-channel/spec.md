# chat-channel Specification

## Purpose

El canal de chat: el puerto que envía mensajes a la clienta, su adaptador local (el simulador), la entrada sin duplicados, la salida como mucho una vez, la ventana de 24 horas y los adjuntos privados.

## Requirements

### Requirement: The channel sits behind a port with a shared contract
El envío de mensajes SHALL pasar por un puerto del canal. El adaptador se elige por configuración y hoy el único es el simulador. Una misma suite de contrato MUST correr contra el fake en memoria y contra el simulador con Postgres, y servirá después para el adaptador real.

#### Scenario: Contract with the simulator
- **WHEN** corre la suite de contrato del canal contra el simulador
- **THEN** pasa: el destino recibe el texto una vez, con el id que devolvió el envío, el cuerpo llega igual y un destino inválido da el error de rechazo

#### Scenario: Unknown adapter
- **WHEN** la API arranca con `CHANNEL_ADAPTER=whatsapp`
- **THEN** no arranca y el error nombra la variable

### Requirement: An inbound message is stored once
Un mensaje entrante SHALL guardarse una sola vez por canal y por su id externo. Si el mismo id llega otra vez, la API MUST responder con el mensaje ya guardado, marcado como repetido, sin guardar otro ni producir otra respuesta.

#### Scenario: Repeated inbound message
- **WHEN** el simulador entrega dos veces el mensaje «Hola» con el mismo id externo
- **THEN** la conversación tiene un solo mensaje entrante, la segunda respuesta de la ruta dice `duplicate: true` y el chat recibe una sola respuesta

#### Scenario: Two at the same time
- **WHEN** llegan a la vez dos entregas con el mismo id externo
- **THEN** se guarda un solo mensaje

### Requirement: A reply is sent at most once
Una respuesta SHALL guardarse pendiente antes de enviarse y pasar a «enviando», ya confirmado, antes de llamar al canal. Un mensaje que quedó «enviando» sin marcarse MUST NOT volver a enviarse: pasa a «no se sabe si salió» y la conversación pasa a una persona con el motivo `SEND_UNKNOWN`.

#### Scenario: Failure between sending and marking
- **WHEN** el canal envía la respuesta y el guardado de «enviada» falla una vez, y después vence el plazo de reclamo
- **THEN** el canal recibió una sola llamada para esa respuesta, la respuesta queda «no se sabe si salió» y el chat espera a una persona con `SEND_UNKNOWN`

#### Scenario: The channel refuses
- **WHEN** el canal rechaza el envío de una respuesta
- **THEN** la respuesta queda «no salió» y el chat espera a una persona con `SEND_FAILED`

### Requirement: Free messages only inside 24 hours
Un mensaje de una persona o del agente SHALL salir solo si la clienta escribió en las últimas 24 horas. Fuera de ese plazo, un mensaje de una persona MUST responder 409 `CHAT_WINDOW_CLOSED` sin guardarse, y una respuesta del agente que se intente enviar fuera del plazo MUST quedar «no salió» y pasar el chat a una persona con `SEND_FAILED`.

#### Scenario: Window closed
- **WHEN** Atención escribe en un chat cuyo último mensaje de la clienta tiene 25 horas
- **THEN** recibe 409 `CHAT_WINDOW_CLOSED` y el chat no suma mensajes

#### Scenario: Agent reply outside the window
- **WHEN** el agente responde a un mensaje de la clienta de hace 25 horas
- **THEN** la respuesta queda «no salió» con `WINDOW_CLOSED`, no sale ningún mensaje y el chat espera a una persona con `SEND_FAILED`

#### Scenario: Window open
- **WHEN** Atención escribe en un chat cuyo último mensaje de la clienta tiene 23 horas
- **THEN** el mensaje sale y queda «enviado»

### Requirement: Attachments are private
Un adjunto SHALL aceptarse solo si es JPEG, PNG, WebP o PDF, reconocido por sus bytes, y hasta el tamaño máximo configurado (5 MB por defecto). MUST guardarse fuera de las imágenes del catálogo y verse solo por una ruta del personal para Gerente y Atención, con `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff` y una `Content-Security-Policy` que no deja ejecutar nada, también a través del panel.

#### Scenario: Receipt photo
- **WHEN** la clienta manda una foto JPEG de 300 KB
- **THEN** el mensaje se guarda con su adjunto y Atención lo descarga con su tipo, `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff` y `Content-Security-Policy: default-src 'none'; sandbox`

#### Scenario: Other file type
- **WHEN** llega un adjunto `.exe` renombrado como `.jpg`
- **THEN** la ruta responde 422 con el campo `file` y no se guarda nada

#### Scenario: Dispatch cannot see it
- **WHEN** Despacho pide la ruta de un adjunto
- **THEN** recibe 403

#### Scenario: Attachment of another chat
- **WHEN** Atención pide un adjunto con el id de otra conversación
- **THEN** recibe 404
