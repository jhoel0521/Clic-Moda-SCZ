# Spec Delta

## MODIFIED Requirements

### Requirement: The order page explains each state
La página SHALL nombrar el estado con texto, no solo con color: `RESERVING` «Estamos apartando tus pares», `RESERVED` «Apartado», `CONFIRMING` «Pago recibido, lo estamos confirmando», `PAID` «Pagado», `EXPIRED` «Venció el apartado», `REJECTED` «No pudimos apartar tus pares» y `CANCELLED` «Cancelado», cada uno con su paso siguiente. Un `PAID` que ya avanzó en su entrega MUST nombrar ese paso en lugar de «Pagado»; sin el paso en la respuesta, se lee como por preparar.

#### Scenario: Paid order
- **WHEN** el pedido está `PAID` y por preparar
- **THEN** la página dice «Pagado» y que el equipo le escribe por WhatsApp para coordinar la entrega o el recojo

#### Scenario: Ready for pickup
- **WHEN** el pedido de recojo está `PAID` y preparado
- **THEN** la página dice «Listo para recoger» y «Te esperamos en el showroom a la hora acordada. Muestra tu código al llegar. Si no tienes cita, escríbenos por WhatsApp.»

#### Scenario: Ready to send
- **WHEN** el pedido a domicilio está `PAID` y preparado
- **THEN** la página dice «Listo para enviar» y «Ya lo preparamos para ti. Te escribimos por WhatsApp cuando salga.»

#### Scenario: Ready for the terminal
- **WHEN** el pedido de terminal está `PAID` y preparado
- **THEN** la página dice «Listo para enviar» y «Ya lo preparamos para ti. Lo llevamos a la terminal y te escribimos por WhatsApp.»

#### Scenario: On the way
- **WHEN** el pedido está `PAID` y `SENT`, uno a domicilio y otro de terminal
- **THEN** la página dice «En camino» y, en el primero, «Tu pedido va hacia ti. Ten tu celular a mano por si te llaman. El viaje lo pagas al recibirlo.»; en el segundo, «Tu pedido va rumbo a tu ciudad. Te escribimos por WhatsApp con los datos para recogerlo. El envío lo pagas ahí.»

#### Scenario: Closed with a return
- **WHEN** el pedido está `PAID` y `RETURNED`
- **THEN** la página dice «Pedido con devolución» y «Tu dinero está seguro y tú eliges: te lo devolvemos o queda a tu favor para tu próximo par. Te escribimos por WhatsApp para coordinarlo; si prefieres, escríbenos tú con tu código.», y «Mis pedidos» lo nombra igual

#### Scenario: Delivered
- **WHEN** el pedido está `PAID` y entregado
- **THEN** la página dice «Entregado» y «Gracias por elegirnos. ¡Que disfrutes cada paso! Si algo no está bien, escríbenos por WhatsApp con tu código.», también si fue a domicilio

#### Scenario: Paid order without the step
- **WHEN** la API responde un pedido `PAID` sin `deliveryStatus`
- **THEN** la página dice «Pagado», igual que por preparar

#### Scenario: Step the shop does not know
- **WHEN** la API responde un pedido `PAID` con un paso o una modalidad que esta tienda no conoce
- **THEN** la página dice «Pagado», no falla y no inventa cómo se entrega

#### Scenario: Expired order
- **WHEN** el pedido está `EXPIRED`
- **THEN** la página dice «Venció el apartado», invita a armar el pedido otra vez y, si ya pagó, a escribir por WhatsApp con su código

#### Scenario: Rejected order
- **WHEN** el pedido está `REJECTED`
- **THEN** la página dice «No pudimos apartar tus pares», que no se le cobró nada y enlaza al catálogo

### Requirement: The order page refreshes itself
Con JavaScript, la pestaña visible y la conexión en vivo abierta, la página SHALL mostrar un cambio de estado, de paso de entrega o de modalidad en 5 segundos o menos, y la hora del apartado o el estado de una línea en 60, sin recargar ni mover el foco, hasta que el pedido esté entregado, cerrado con devolución, `CANCELLED` o `REJECTED`. Al volver a la pestaña MUST leerlo enseguida; oculta, MUST NOT leerlo. Sin JavaScript, MUST ofrecer «Actualizar estado».

#### Scenario: Reserving becomes reserved
- **WHEN** la clienta llega con el pedido `RESERVING` y a los pocos segundos queda `RESERVED`
- **THEN** la página muestra «Apartado» y el botón «Pagar por WhatsApp» sin recargar

#### Scenario: From paid to delivered without reloading
- **WHEN** la clienta deja abierta la página de un pedido `PAID` de recojo y el equipo lo marca «preparado» y después «entregado»
- **THEN** la página muestra «Listo para recoger» y después «Entregado», cada uno en 5 segundos o menos y sin recargar

#### Scenario: Delivery mode changed by the team
- **WHEN** el equipo cambia el pedido de recojo a domicilio, y después a terminal, con la página abierta
- **THEN** la página dice «Entrega a domicilio» y después «Envío por terminal», sin recargar

#### Scenario: A step is undone
- **WHEN** el equipo marca «preparado» y lo deshace con la página abierta
- **THEN** la página vuelve a «Pagado» sin recargar

#### Scenario: Delivered by mistake
- **WHEN** el equipo marca «entregado», la página lo muestra y el equipo lo deshace
- **THEN** esa página sigue en «Entregado» hasta que la clienta la abre o la actualiza

#### Scenario: Refresh stops on a final state
- **WHEN** la página lee el pedido y está entregado, cerrado con devolución, `CANCELLED` o `REJECTED`
- **THEN** muestra ese estado, cierra la conexión y no vuelve a leerlo

#### Scenario: Hidden tab
- **WHEN** la clienta cambia de pestaña
- **THEN** la página cierra la conexión y no lee el pedido hasta que vuelve

#### Scenario: Hold extended by the team
- **WHEN** el equipo alarga el apartado con la página abierta
- **THEN** la hora nueva aparece en 60 segundos o menos

#### Scenario: Late payment revives the order
- **WHEN** la página muestra «Venció el apartado» y el equipo confirma un pago tardío con los pares disponibles
- **THEN** la página pasa sola a «Pagado»

#### Scenario: Late payment without pairs
- **WHEN** el equipo confirma un pago tardío y los pares ya no están
- **THEN** la página vuelve sola a «Venció el apartado», que pide escribir por WhatsApp con su código si ya pagó

#### Scenario: Order erased meanwhile
- **WHEN** la página lee el pedido y recibe 404
- **THEN** conserva lo que muestra, deja de leer y ofrece «Actualizar estado», sin decir que sigue intentando

#### Scenario: Back to the tab
- **WHEN** el pedido cambió con la pestaña oculta y la clienta vuelve a ella
- **THEN** ve el estado nuevo en 5 segundos o menos

#### Scenario: Focus is kept
- **WHEN** llega un cambio con el foco en el enlace al catálogo
- **THEN** el foco sigue en ese enlace y la pantalla no salta

#### Scenario: Without JavaScript
- **WHEN** la clienta no tiene JavaScript
- **THEN** ve el enlace «Actualizar estado», que vuelve a pedir la misma página

## ADDED Requirements

### Requirement: The order page says how the order is delivered
La página del pedido SHALL decir cómo se entrega: «Recojo en el showroom», «Entrega a domicilio» o «Envío por terminal». MUST NOT mostrar la cita, la ciudad, la dirección, la guía, quién recibe ni las notas del equipo.

#### Scenario: Terminal order
- **WHEN** el equipo pone un pedido por terminal a «Cochabamba» con guía
- **THEN** la página dice «Envío por terminal», sin la ciudad ni la guía
