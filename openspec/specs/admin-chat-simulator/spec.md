# admin-chat-simulator Specification

## Purpose

La pantalla «Simulador» del panel: el adaptador local del canal, donde se escribe como clienta o como persona, se adjunta un archivo, se pausa y se devuelve el chat y se apaga el agente.

## Requirements

### Requirement: Only the manager sees the simulator
El menú SHALL mostrar «Simulador» solo al Gerente. Atención y Despacho que abren `/simulador` MUST volver al inicio. En el teléfono, «Simulador» va dentro de «Más» y los 4 enlaces visibles del Gerente no cambian.

#### Scenario: Manager menu on a phone
- **WHEN** el Gerente abre el panel a 360 px
- **THEN** los 4 enlaces visibles y «Más» son los mismos que sin «Simulador», y «Simulador» está dentro de «Más»

#### Scenario: Attention opens the simulator
- **WHEN** Atención abre `/simulador`
- **THEN** el panel la lleva al inicio

#### Scenario: Simulator off
- **WHEN** la API no usa el simulador
- **THEN** la pantalla dice «El simulador está apagado en esta instalación» y no muestra formularios

### Requirement: The manager chats as a customer or as a person
La pantalla SHALL permitir crear un chat con un WhatsApp y un nombre, escribir como clienta con un archivo opcional, repetir el último envío con el mismo id y escribir como persona. Cada mensaje MUST mostrar su autor y, si no salió, su estado en palabras.

#### Scenario: Customer writes and the system answers
- **WHEN** el Gerente crea el chat de «Ana», `71234567`, y escribe «Hola» como clienta
- **THEN** en 5 s o menos ve «Hola» de «Clienta» y la respuesta del sistema

#### Scenario: Repeat the last message
- **WHEN** el Gerente toca «Reenviar el último»
- **THEN** el chat no suma un mensaje ni una respuesta

#### Scenario: Attach a receipt
- **WHEN** el Gerente adjunta una foto como clienta
- **THEN** el chat muestra «Ver adjunto», el estado pasa a «Espera a una persona: Mandó un adjunto» y llega la respuesta fija

#### Scenario: File too large
- **WHEN** el Gerente adjunta un PDF de 6 MB como clienta
- **THEN** ve «Solo fotos JPG, PNG o WebP, o PDF, de hasta 5 MB» bajo el campo, no se envía nada y su texto sigue escrito

#### Scenario: Write as a person
- **WHEN** el Gerente escribe «Hola Ana, te ayudo yo» como persona
- **THEN** el mensaje aparece de «Persona» y el estado pasa a «Persona atendiendo»

### Requirement: The simulator pauses, returns and switches off the agent
La pantalla SHALL mostrar el estado del chat en texto con «Devolver al agente» y «Cerrar chat» (con confirmación), y el interruptor «Agente automático» con su estado en texto. Apagar MUST pedir confirmación con «¿Apagar el agente? Los chats que esperan respuesta pasan a personas ahora; los demás, cuando la clienta escriba»; encender no.

#### Scenario: Return the chat
- **WHEN** el Gerente toca «Devolver al agente» en un chat «Persona atendiendo»
- **THEN** el estado pasa a «Agente atendiendo» y el siguiente mensaje como clienta recibe respuesta del sistema

#### Scenario: Close the chat
- **WHEN** el Gerente toca «Cerrar chat» y acepta «¿Cerrar el chat? Si la clienta vuelve a escribir, la atiende el agente»
- **THEN** el estado pasa a «Cerrado»

#### Scenario: Switch the agent off
- **WHEN** el Gerente apaga el interruptor y acepta el diálogo
- **THEN** el interruptor dice «Apagado» y el chat simulado cuyo último mensaje es de la clienta pasa a «Espera a una persona: Agente apagado»

### Requirement: The simulator works on a phone
A 360 px la pantalla SHALL no desplazarse en horizontal y cada control MUST medir 44 × 44 px o más. Cada campo tiene etiqueta visible; un error de validación va bajo su campo con `aria-invalid` y conserva lo escrito; los mensajes nuevos se anuncian en una región `aria-live="polite"`.

#### Scenario: Simulator at 360 px
- **WHEN** el Gerente abre un chat a 360 px
- **THEN** no hay desplazamiento horizontal y ningún control mide menos de 44 × 44 px

#### Scenario: Invalid WhatsApp
- **WHEN** el Gerente crea un chat con el WhatsApp `123`
- **THEN** ve el error bajo el campo, el campo tiene `aria-invalid` y conserva `123`
