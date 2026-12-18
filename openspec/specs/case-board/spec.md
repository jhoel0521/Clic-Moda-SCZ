# case-board Specification

## Purpose

El tablero de casos: qué es un caso, sus columnas, lo que muestra cada tarjeta, tomar, devolver y cerrar, responder desde el panel, confirmar el pago desde la tarjeta y el aviso de casos sin tomar.

## Requirements

### Requirement: A case is a conversation in one column
Cada conversación SHALL aparecer en una sola columna: espera a una persona (también con un borrador por aprobar o una venta retenida de su teléfono), persona atendiendo, cerrado (últimos 7 días), apartado en espera de pago (su teléfono tiene un pedido `RESERVED`) o agente atendiendo. Si le corresponden dos, MUST ganar la primera de esa lista.

#### Scenario: Retained sale
- **WHEN** el teléfono de un chat del agente tiene un pedido `CONFIRMING` con `SALE_NOT_APPLIED`
- **THEN** su tarjeta está en «Espera a una persona» con «La venta de un pago no se aplicó» y «Revisar en Pedidos», sin «Confirmar pago» para ese pedido

#### Scenario: Waiting beats held
- **WHEN** un chat con un pedido `RESERVED` pasa a una persona por un adjunto
- **THEN** su tarjeta está en «Espera a una persona», no en «Apartado en espera de pago»

#### Scenario: Agent chat with a held order
- **WHEN** el agente atiende un chat cuyo teléfono tiene un pedido `RESERVED`
- **THEN** su tarjeta está en «Apartado en espera de pago» con el código, el total y la hora de vencimiento

### Requirement: Each card shows reason, owner and waiting time
Cada tarjeta SHALL mostrar el nombre o el WhatsApp de la clienta, el motivo en palabras, quién tomó el caso o «Sin tomar», y cuánto lleva esperando a una persona. Solo Gerente y Atención MUST ver el tablero; Despacho recibe 403 en `GET /cases` y no ve «Casos».

#### Scenario: Handed-off card
- **WHEN** un chat pasa a una persona porque la clienta pidió una
- **THEN** su tarjeta dice «Pidió hablar con una persona», «Sin tomar» y «Esperando hace 1 min» al minuto

#### Scenario: Dispatch has no board
- **WHEN** Despacho pide `GET /cases`
- **THEN** recibe 403

### Requirement: A derived case shows up within 5 seconds
El tablero SHALL pedir los casos cada 3 s mientras la pestaña está visible. Un caso derivado MUST aparecer, con su motivo, en 5 s o menos desde que se deriva.

#### Scenario: Attachment in the simulator
- **WHEN** con «Casos» abierto, el Gerente manda un adjunto como clienta en el simulador
- **THEN** en 5 s o menos aparece la tarjeta en «Espera a una persona» con «Mandó un adjunto»

### Requirement: Unclaimed cases are flagged and sound at 5 minutes
Un caso en «Espera a una persona» sin tomar durante 5 minutos, medidos con la hora del servidor, SHALL marcarse con texto e icono («Sin tomar hace 5 min») y anunciarse en una región viva en cualquier pantalla del panel abierto, para Gerente y Atención. Con «Activar sonido» tocado, el panel MUST sonar una vez por caso, también al cambiar de pantalla.

#### Scenario: Five minutes without taking
- **WHEN** con «Casos» abierto y el sonido activado, un caso lleva 5 minutos sin tomar
- **THEN** la tarjeta dice «Sin tomar hace 5 min», arriba se lee «Hay 1 caso sin tomar hace más de 5 minutos» y suena una vez

#### Scenario: Alert on another screen
- **WHEN** Atención tiene abierto «Pedidos», con el sonido activado y un toque en la página, y un caso cumple 5 minutos sin tomar
- **THEN** ve «Hay 1 caso sin tomar hace más de 5 minutos» con «Ver casos» y suena una vez; al pasar a «Casos» no vuelve a sonar

#### Scenario: Taken before 5 minutes
- **WHEN** Atención toma el caso a los 4 minutos
- **THEN** a los 5 minutos no se marca ni suena

#### Scenario: Sound not enabled
- **WHEN** nadie tocó «Activar sonido» y un caso cumple 5 minutos
- **THEN** la tarjeta se marca y no suena

### Requirement: A person takes, returns and closes a case
«Tomar» SHALL dejar el caso «persona atendiendo» a nombre de quien lo toma; tomar uno de otra persona lo pasa a quien toma, y uno cerrado da 409. «Devolver al agente» y «Cerrar chat» MUST dejar el caso sin dueño.

#### Scenario: Take a case
- **WHEN** Atención toca «Tomar» en un caso sin tomar
- **THEN** la tarjeta pasa a «Persona atendiendo» con «Tomado por» y su nombre, y el agente deja de responder en ese chat

#### Scenario: Take someone else's case
- **WHEN** Atención toma un caso que tenía «Ana»
- **THEN** la tarjeta dice «Tomado por» y el nombre de Atención, y se anuncia «Ahora lo atiendes tú (lo tenía Ana)»

#### Scenario: Return a taken case
- **WHEN** Atención devuelve al agente un caso que tomó
- **THEN** la tarjeta pasa a «Agente atendiendo», sin dueño

### Requirement: The reply box writes as a person
Desde el detalle del caso, la caja «Responder» SHALL enviar el texto a la clienta como mensaje de una persona y pausar al agente en ese chat. Con más de 24 horas desde el último mensaje de la clienta, MUST decir que se le escriba desde la app de WhatsApp y conservar el texto.

#### Scenario: Reply reaches the simulator
- **WHEN** Atención escribe «Hola Ana, ya vi tu comprobante» en la caja de un chat del simulador
- **THEN** el simulador muestra el mensaje con el autor «Persona» y el caso queda «Persona atendiendo»

#### Scenario: Reply takes an unowned case
- **WHEN** Atención responde en un caso que nadie tenía
- **THEN** el caso queda «Tomado por» Atención y su reserva se alarga como al tomarlo

#### Scenario: Window closed
- **WHEN** Atención responde en un chat cuyo último mensaje de la clienta tiene 25 horas
- **THEN** ve «Pasaron más de 24 horas desde su último mensaje: escríbele desde la app de WhatsApp» y su texto sigue en la caja

### Requirement: Payment is confirmed from the card in two taps
Una tarjeta con un pedido `RESERVED` SHALL ofrecer «Confirmar pago» a Gerente y Atención, con la hora en que se leyó. Desde el tablero a 360 px, MUST bastar el toque en el botón y el de «Confirmar pago» del diálogo. La API confirma solo ese pedido y solo si sigue `RESERVED`; si no, responde 409 `ORDER_STATUS_CHANGED` sin anotar nada.

#### Scenario: Two taps at 360 px
- **WHEN** Atención, con el tablero a 360 px y la tarjeta a la vista, toca «Confirmar pago» y acepta el diálogo
- **THEN** la API recibe la confirmación de ese pedido, se anuncia «Pago confirmado» con su código, el foco vuelve a la tarjeta y no hubo otro toque

#### Scenario: Expired between the poll and the tap
- **WHEN** el pedido de la tarjeta, leído a las 10:42 como `RESERVED`, vence a las 10:43 y Atención confirma a las 10:44
- **THEN** la API responde 409 `ORDER_STATUS_CHANGED` con `EXPIRED`, el pedido sigue sin pago anotado y el diálogo dice que venció y que no se confirmó nada

#### Scenario: Cancelled between the poll and the tap
- **WHEN** otra persona cancela el pedido de la tarjeta antes de que Atención acepte el diálogo
- **THEN** la API responde 409 `ORDER_STATUS_CHANGED` con `CANCELLED`, no se abre ningún caso y el diálogo dice que no se confirmó nada

#### Scenario: Another order of the same customer
- **WHEN** la clienta tiene dos pedidos `RESERVED`, la tarjeta muestra `A-0012`, y `A-0012` venció antes del toque
- **THEN** el otro pedido no cambia y ningún pago queda anotado

#### Scenario: Board survives a failed refresh
- **WHEN** un sondeo del tablero falla
- **THEN** las tarjetas siguen a la vista con «Sin conexión: datos de las» y la hora, y el siguiente sondeo exitoso quita el aviso

### Requirement: The board works on a phone
A 360 px el tablero SHALL mostrar las columnas como pestañas con su número, sin desplazamiento horizontal, con controles de 44 × 44 px o más separados 8 px. En el teléfono, Atención y el Gerente MUST ver «Casos», «Pedidos», «Despacho», «Inventario» y «Más»; Despacho ve sus 5 enlaces sin «Más».

#### Scenario: Board at 360 px
- **WHEN** Atención abre «Casos» a 360 px
- **THEN** no hay desplazamiento horizontal y ningún control mide menos de 44 × 44 px

#### Scenario: Menu by role
- **WHEN** Atención, el Gerente y Despacho abren el panel a 360 px
- **THEN** Atención y el Gerente ven «Casos», «Pedidos», «Despacho», «Inventario» y «Más», con «Clientas» dentro de «Más», y Despacho ve «Inicio», «Despacho», «Pedidos», «Inventario» y «Categorías», sin «Casos» ni «Más»
