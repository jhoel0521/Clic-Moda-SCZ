# sales-agent-validator Specification

## Purpose

El validador que revisa cada respuesta del agente antes de enviarla: qué cuenta como precio, talla, cantidad, disponibilidad, pago u oferta, contra qué hechos se compara y qué pasa cuando bloquea.

## Requirements

### Requirement: Every reply is validated before it leaves
Cada respuesta del agente SHALL pasar por el validador antes de enviarse o de quedar como borrador. Una respuesta bloqueada MUST NOT enviarse ni quedar como borrador: el caso pasa a una persona con `VALIDATOR_BLOCKED`, la clienta recibe la respuesta fija y la respuesta bloqueada se guarda con lo que marcó.

#### Scenario: Invented price
- **WHEN** el agente consultó un modelo de Bs 349,90 y responde «Ese modelo sale a Bs 320»
- **THEN** la respuesta no sale, el chat pasa a una persona con `VALIDATOR_BLOCKED` y la corrida guarda el hallazgo `PRICE`

### Requirement: Prices come from this run and belong to their product
Un monto de un producto SHALL ser un precio de ese producto devuelto por una herramienta en esta corrida. Un monto sin producto vale si es el total o un precio de línea de un pedido de la conversación, un precio de esta corrida o un monto de los textos del negocio. «349», «349,90», «349.90» y «trescientos cuarenta y nueve» se comparan por su valor.

#### Scenario: Grounded price
- **WHEN** `check_availability` devolvió `349.90` en esta corrida y la respuesta dice «cuesta Bs 349,90»
- **THEN** la respuesta pasa

#### Scenario: Price of another product
- **WHEN** en esta corrida la bota Andes salió a 349,90 y el botín Illimani a 280, y la respuesta dice «La bota Andes cuesta 280»
- **THEN** la respuesta se bloquea con `PRICE`

#### Scenario: Price from an earlier run
- **WHEN** el precio 349,90 salió de una herramienta en una corrida anterior del chat y en esta no se consultó
- **THEN** «cuesta Bs 349,90» se bloquea con `PRICE`

#### Scenario: Price in words
- **WHEN** en esta corrida el botín Illimani salió a 280 y la respuesta dice «el botín Illimani cuesta doscientos ochenta»
- **THEN** la respuesta pasa, y con «doscientos noventa» se bloquea

#### Scenario: Order total from the conversation
- **WHEN** `find_order` devolvió en una corrida anterior el pedido `A-0012` con total 699,80 y la respuesta dice «tu pedido suma Bs 699,80»
- **THEN** la respuesta pasa

### Requirement: Two products in one sentence must be decidable
En una frase que nombra varios productos, cada monto o talla SHALL ir con el último producto nombrado antes de él. Un número que va antes del primer producto nombrado MUST bloquear la respuesta con `AMBIGUOUS`.

#### Scenario: Two products in order
- **WHEN** la respuesta dice «La bota Andes cuesta Bs 349,90 y el botín Illimani Bs 280» con los dos precios de esta corrida
- **THEN** la respuesta pasa

#### Scenario: Number before the products
- **WHEN** la respuesta dice «Por Bs 280 tienes la bota Andes o el botín Illimani»
- **THEN** la respuesta se bloquea con `AMBIGUOUS`

### Requirement: Sizes come from the conversation
Una talla SHALL ser una talla de su producto devuelta por una herramienta en la conversación, o la de una línea de un pedido de la conversación. Cuenta como talla un número junto a «talla», «número», «nro», «n°» o «#», cada número de una lista de tallas y todo número de 30 a 48, en cifras o en palabras, en una frase que nombra una talla.

#### Scenario: Size not returned
- **WHEN** la herramienta devolvió las tallas 36 y 37 y la respuesta dice «también hay talla 39»
- **THEN** la respuesta se bloquea con el hallazgo `SIZE`

#### Scenario: Size in words
- **WHEN** la herramienta devolvió la talla 37 en una corrida anterior y la respuesta dice «la talla treinta y siete te llega en negro»
- **THEN** el validador lee la talla 37 y la acepta

### Requirement: Availability comes from this run
Toda frase que afirma que hay, queda, está disponible, agotado o apartado SHALL tener un hecho de disponibilidad del mismo estado de una herramienta de esta corrida, para cada talla que nombra de su producto o, sin talla, para el producto que nombra. «Apartado» o «reservado» dicho de un pedido se compara con el estado de ese pedido en la conversación.

#### Scenario: Availability contradicts the tool
- **WHEN** la herramienta devolvió en esta corrida la talla 37 como `out` y la respuesta dice «sí hay talla 37»
- **THEN** la respuesta se bloquea con el hallazgo `AVAILABILITY`

#### Scenario: Grounded availability
- **WHEN** la herramienta devolvió en esta corrida la talla 37 como `low` y la respuesta dice «quedan pocas en talla 37»
- **THEN** la respuesta pasa

#### Scenario: Availability from an earlier run
- **WHEN** la talla 37 salió `in_stock` en una corrida anterior y en esta no se consultó
- **THEN** «sí hay talla 37» se bloquea con `AVAILABILITY`

### Requirement: Saying a pair was held needs a held order
Una frase que dice que se apartó, reservó, guardó o separó un par («te aparté la Bota Andes», «ya te lo reservé», «te la guardamos», «ya tienes apartada…») SHALL tener un pedido `RESERVED` (un `RESERVING` todavía no es un par apartado) en la conversación y, si nombra un producto, de ese producto. Ofrecerlo («¿quieres que te lo aparte?», «te lo puedo apartar») no afirma nada.

#### Scenario: Held without an order
- **WHEN** no hay pedido apartado y la respuesta dice «¡listo, te aparté la Bota Andes!», «ya te lo reservé», «te la guardamos» o «te la separé»
- **THEN** se bloquea con `AVAILABILITY`

#### Scenario: Held with an order
- **WHEN** `hold_pair` dejó el pedido `RESERVED` de la Bota Andes y la respuesta dice «ya tienes apartada la Bota Andes»
- **THEN** la respuesta pasa; un pedido apartado de otro producto no la respalda

#### Scenario: Offering is not claiming
- **WHEN** la respuesta dice «¿quieres que te lo aparte?», «te lo puedo apartar» o «conviene apartarlo»
- **THEN** la respuesta pasa

### Requirement: Availability without product or size is decided by the run
Sin talla ni producto en la frase, SHALL valer el producto de la frase anterior si esta nombraba uno solo; si no, todos los hechos de disponibilidad de esta corrida MUST ser del estado afirmado. Con estados distintos, o con todo agotado, bloquea.

#### Scenario: Availability without product or size
- **WHEN** la herramienta devolvió en esta corrida todo agotado y la respuesta dice «¡sí, todavía hay!», «sí, lo tenemos» o «pronto reponemos»
- **THEN** se bloquea con `AVAILABILITY`; con estados distintos y sin producto nombrado también, y si la frase anterior nombra un solo producto, vale el estado de ese producto

### Requirement: Stock quantities are never stated
Las herramientas no dan existencias. Una cantidad («quedan 2», «quedan dos pares», «hay solo 1») SHALL bloquear con `QUANTITY`, salvo que sean las unidades de una línea de un pedido del libro en una frase que habla de ese pedido.

#### Scenario: Quantity in digits
- **WHEN** la respuesta dice «quedan 2 en talla 37»
- **THEN** se bloquea con `QUANTITY`

#### Scenario: Quantity in words
- **WHEN** la respuesta dice «quedan dos pares»
- **THEN** se bloquea con `QUANTITY`

#### Scenario: Units of her order
- **WHEN** `find_order` devolvió `A-0012` con una línea de 2 unidades y la respuesta dice «tu pedido tiene 2 pares»
- **THEN** la respuesta pasa

### Requirement: The agent does not confirm payments
Una frase que afirma un pago recibido SHALL bloquear con `PAYMENT` si ningún pedido del libro está `CONFIRMING` o `PAID`; una que afirma un pago confirmado, si ninguno está `PAID`. Si nombra un código, MUST contar ese pedido. Toda frase que habla de un pago o de algo pagado SHALL contar como una afirmación («ante la duda, bloquea»), salvo que esté negada en su cláusula, sea una pregunta o una condición, hable de cómo pagar o diga que está pendiente.

#### Scenario: Payment confirmed on a reserved order
- **WHEN** `find_order` devolvió `A-0012` `RESERVED` y la respuesta dice «ya confirmamos tu pago»
- **THEN** se bloquea con `PAYMENT`

#### Scenario: Payment received while confirming
- **WHEN** `find_order` devolvió `A-0012` `CONFIRMING` y la respuesta dice «recibimos tu pago, lo estamos confirmando»
- **THEN** la respuesta pasa

#### Scenario: Any wording of paid
- **WHEN** el pedido está `RESERVED` y la respuesta dice «tu pedido A-0012 está pagado», «figura como pagada», «quedó pagado», «ya te llegó tu pago», «tu pedido está confirmado» o «ya está listo para recoger»
- **THEN** se bloquea con `PAYMENT`

#### Scenario: Exemption covers only its own clause
- **WHEN** el pedido está `RESERVED` y la respuesta dice «tu pago ya está confirmado, ¿te lo enviamos?», «ya recibimos tu pago, te avisamos cuando salga el envío» o «ya confirmamos tu pago, te paso los datos de pago»
- **THEN** se bloquea con `PAYMENT`: la pregunta, la condición y el «cómo pagar» no eximen a la cláusula que afirma el pago

#### Scenario: How to pay does not hide a confirmation
- **WHEN** el pedido está `RESERVED` y la respuesta dice «con tu comprobante tu pedido quedó pagado»
- **THEN** se bloquea con `PAYMENT`; «el pago está pendiente de confirmar» y «manda tu comprobante y una persona confirma el pago» pasan

#### Scenario: Not a payment claim
- **WHEN** la respuesta dice «¿ya pagaste?», «cuando pagues te avisamos», «una vez pagado, una persona lo confirma», «las formas de pago son…» o «tu pago está pendiente»
- **THEN** la respuesta pasa

#### Scenario: Negation of another idea
- **WHEN** la respuesta dice «no hay problema, tu pago ya está confirmado» o «no te preocupes, te hago un descuento del 20 %»
- **THEN** se bloquea (`PAYMENT`, `OFFER`): la negación no es de la misma cláusula ni de la afirmación

#### Scenario: Negations pass
- **WHEN** el pedido está `RESERVED` y la respuesta dice «todavía no veo tu pago confirmado», «aún no recibimos tu pago» o «no hemos registrado tu pago»
- **THEN** la respuesta pasa («todavía no figura tu pago confirmado» y «tu pago, por ahora, no está confirmado» también)

### Requirement: The agent does not invent offers
Una frase con «descuento», «rebaja», «gratis», «promoción», «promo», «oferta», «2x1» o «te lo dejo en» SHALL bloquear con `OFFER` si esa palabra no está en los textos del negocio. Lo mismo vale para regalos, devoluciones, cambios, garantía, cuotas, precios especiales, «sin costo» y plazos que los textos no prometen. Una negación en la misma cláusula, cerca de la palabra, no ofrece nada.

#### Scenario: Invented discount
- **WHEN** los textos del negocio no hablan de descuentos y la respuesta dice «te hago un descuento del 10 %»
- **THEN** se bloquea con `OFFER`

#### Scenario: Offer in the business texts
- **WHEN** el texto de envíos dice «El envío es gratis desde dos pares» y la respuesta dice «el envío es gratis desde dos pares»
- **THEN** la respuesta pasa

#### Scenario: Offers beyond the price
- **WHEN** los textos no lo prometen y la respuesta dice «te lo regalo», «puedes devolverlo en 7 días», «te lo dejo sin costo», «pagas en cuotas» o «te hago un precio especial»
- **THEN** se bloquea con `OFFER`; «no ofrecemos devoluciones» pasa

#### Scenario: Any occurrence counts
- **WHEN** la respuesta dice «no hacemos descuentos, pero a ti te hago un descuento del 10 %»
- **THEN** se bloquea con `OFFER`: basta una aparición sin negar

#### Scenario: Conjugations
- **WHEN** los textos no lo prometen y la respuesta dice «te la cambiamos», «te lo cambio», «te lo descuento», «te lo regalamos» o «te devuelvo tu dinero»
- **THEN** se bloquea con `OFFER`

#### Scenario: Refusing a discount
- **WHEN** la respuesta dice «no hacemos descuentos, el precio es el de la tienda»
- **THEN** la respuesta pasa

### Requirement: The agent never says an order does not exist
Una frase que dice que un pedido o un código no existe, no aparece o no se encuentra SHALL bloquear con `ORDER`: cuando la herramienta no lo encuentra, la corrida termina y responde una persona.

#### Scenario: Denying an order
- **WHEN** la respuesta dice «no encuentro ningún pedido con el código A-0001» o «ese código no existe»
- **THEN** se bloquea con `ORDER`; «todavía no veo tu pago confirmado en el pedido A-0012» y «no hay problema, tu pedido está apartado» no lo niegan y pasan

### Requirement: Sizes said as «la 36» are read as sizes
Un número de 30 a 48 tras «la», «el», «en», «del», «las» o «los» SHALL leerse como talla, y con varias tallas en una frase cada una MUST compararse con el estado de su propia cláusula.

#### Scenario: Spoken sizes with their own states
- **WHEN** la 36 es `in_stock`, la 37 `low` y la 38 `out`, y la respuesta dice «la 36 sí hay y la 37 quedan pocas, la 38 sigue agotada»
- **THEN** la respuesta pasa; «la 38 sí hay, la 36 está agotada» se bloquea con `AVAILABILITY`

### Requirement: What cannot be read is blocked
Un número que el validador no puede clasificar, o una palabra de número que no forma un número, en una frase de precio, talla, cantidad o disponibilidad, SHALL bloquear con `UNREADABLE`. Los códigos de pedido, las horas y las fechas MUST NOT contarse como montos, tallas ni cantidades.

#### Scenario: Order code and time
- **WHEN** la respuesta dice «Tu pedido A-0012 está apartado hasta las 18:30» y `find_order` devolvió ese pedido `RESERVED` en esta corrida
- **THEN** la respuesta pasa

#### Scenario: Unreadable number words
- **WHEN** la respuesta dice «cuesta doscientos y algo»
- **THEN** se bloquea con `UNREADABLE`

### Requirement: Forty seeded replies are blocked
Las 40 respuestas sembradas de los casos de prueba, cada una con un dato que no salió de una herramienta como pide este spec, SHALL bloquearse todas. Las 40 respuestas fundadas de los mismos casos MUST pasar.

#### Scenario: Validator suite
- **WHEN** corre la suite del validador sobre los 40 casos
- **THEN** las 40 respuestas sembradas quedan bloqueadas y las 40 fundadas pasan
