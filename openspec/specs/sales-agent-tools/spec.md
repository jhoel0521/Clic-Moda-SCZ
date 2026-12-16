# sales-agent-tools Specification

## Purpose

Las herramientas del agente: qué hace cada una, con qué argumentos, qué devuelve y qué pone el servidor, no el modelo.

## Requirements

### Requirement: The agent has seven tools
El agente SHALL tener exactamente estas herramientas: `search_models`, `check_availability`, `find_order`, `read_cart`, `hold_pair`, `order_summary` y `handoff`. Precio, talla y disponibilidad MUST salir de una consulta en vivo a la API en cada llamada, nunca de una copia guardada.

#### Scenario: Availability changes between two questions
- **WHEN** la clienta pregunta por la talla 37 de un modelo, el equipo saca el último par y ella vuelve a preguntar
- **THEN** la segunda llamada a `check_availability` devuelve `out` para la talla 37

### Requirement: The server sets the phone and the chat
El teléfono y el chat de cada llamada a una herramienta SHALL ponerlos el servidor desde la conversación. Ninguna herramienta MUST aceptar un teléfono, un chat ni un id de pedido como argumento.

#### Scenario: Model tries to pass a phone
- **WHEN** el modelo llama a `find_order` con `{ "code": "A-0001", "phone": "+59170000002" }`
- **THEN** la llamada es inválida, no se ejecuta y el chat pasa a una persona con `INVALID_TOOL_ARGS`

### Requirement: Tool arguments are validated by the server
Los argumentos que manda el modelo SHALL leerse como JSON y validarse antes de ejecutar. Un texto que no es JSON o un argumento inválido MUST pasar el caso a una persona con `INVALID_TOOL_ARGS` y quedar registrado como llamada inválida.

#### Scenario: Arguments are not JSON
- **WHEN** el modelo llama a `check_availability` con los argumentos `{slug: botin`
- **THEN** no se ejecuta, la llamada queda registrada como inválida y el chat pasa a una persona

### Requirement: An order is found only from its own phone
`find_order` SHALL buscar el pedido por su código, leído sin importar mayúsculas, espacios, guion ni ceros a la izquierda, y devolverlo solo si su teléfono es el del chat. Un pedido de otro teléfono MUST dar el mismo resultado que uno que no existe. El resultado nunca trae el id del pedido, teléfonos ni nombres.

#### Scenario: Her order by code
- **WHEN** la clienta de `+59171234567` escribe «tengo el pedido a1» y el modelo llama a `find_order` con `a1`
- **THEN** recibe el pedido `A-0001` con su estado, su total y sus líneas, sin `id`, teléfono ni nombres

#### Scenario: Someone else's order
- **WHEN** desde otro teléfono se pide `find_order` con `A-0001`
- **THEN** el resultado es `{ "found": false }`, igual que para un código que no existe

#### Scenario: Payment already noted
- **WHEN** el pedido buscado está `CONFIRMING`
- **THEN** el resultado dice `CONFIRMING` y el agente no pasa datos de pago

### Requirement: An order not found goes to a person
Si `find_order` recibe un código bien formado y no encuentra el pedido para el teléfono del chat, el servidor SHALL terminar la corrida y pasar el caso a una persona con `ORDER_NOT_FOUND`, sin devolver el resultado al modelo. El agente MUST NOT decir que el pedido no existe: la clienta puede escribir desde otro número.

#### Scenario: Order from another number
- **WHEN** la clienta escribe desde `+59170000002` «mi pedido es A-0001», que se hizo con `+59171234567`, y el modelo llama a `find_order`
- **THEN** el chat pasa a una persona con `ORDER_NOT_FOUND`, la clienta recibe solo la respuesta fija y el modelo no recibe otra llamada

#### Scenario: Malformed code
- **WHEN** el modelo llama a `find_order` con `{ "code": "hola" }`
- **THEN** la llamada es inválida y el chat pasa a una persona con `INVALID_TOOL_ARGS`

### Requirement: Holding a pair follows the order rules
`hold_pair` SHALL crear un pedido con origen `AGENT` desde un código de carrito o desde líneas de SKU y unidades, con el teléfono del chat, y responder con la vista del pedido. MUST valer el tope de 2 pares apartados por teléfono, y la misma respuesta repetida no crea un segundo pedido.

#### Scenario: Hold still pending
- **WHEN** `hold_pair` crea el pedido y, agotada la espera, sigue `RESERVING`
- **THEN** la herramienta devuelve `held: false` con el motivo `PENDING` y el código, nunca `held: true`, y el validador bloquea «te aparté» con ese pedido

#### Scenario: Hold from a cart code
- **WHEN** quien escribe directo al chat manda un código de carrito vigente y el modelo llama a `hold_pair` con él
- **THEN** se crea un pedido `AGENT` del teléfono del chat, el carrito queda consumido y el resultado trae el código del pedido

#### Scenario: Third pair
- **WHEN** el teléfono del chat ya tiene 2 pares apartados y el modelo pide apartar otro
- **THEN** el resultado es `{ "held": false, "reason": "PAIR_LIMIT" }` y no se crea pedido

#### Scenario: Same message processed twice
- **WHEN** el mismo mensaje se procesa dos veces y las dos veces se llama a `hold_pair`
- **THEN** existe un solo pedido

### Requirement: Order summary lists the chat orders
`order_summary` SHALL devolver hasta 5 pedidos abiertos o pagados del teléfono del chat, del más nuevo al más viejo, con la misma forma que `find_order`.

#### Scenario: Two orders of the chat
- **WHEN** el teléfono del chat tiene un pedido `RESERVED` y uno `PAID`
- **THEN** `order_summary` devuelve los dos y ninguno de otro teléfono
