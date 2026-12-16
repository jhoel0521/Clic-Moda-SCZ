# Spec Delta

## MODIFIED Requirements

### Requirement: The privacy policy is public and linked
La tienda SHALL publicar `/privacidad` con qué guarda (correo, nombre, WhatsApp, lo que entrega Google, pedidos, la dirección de entrega de un pedido a domicilio, carrito y lista), para qué, quién lo ve (el equipo de la tienda), que no se vende ni se comparte, cómo pedir el borrado (por WhatsApp; la tienda borra la cuenta en 7 días) y qué queda (los pedidos, sin la cuenta). El pie de toda página MUST enlazar a ella.

#### Scenario: Privacy page content
- **WHEN** una visita abre `/privacidad`
- **THEN** lee qué se guarda, también la dirección de entrega, para qué, quién lo ve, que no se vende ni se comparte, cómo pedir el borrado en 7 días y que los pedidos quedan sin la cuenta

#### Scenario: Footer link
- **WHEN** una visita mira el pie de cualquier página
- **THEN** encuentra un enlace «Privacidad» a `/privacidad`

### Requirement: My orders lists her orders with their links
`/cuenta/pedidos` SHALL listar los pedidos de la cuenta con código, fecha, estado en palabras y total, cada uno enlazado a `/pedido/<id>`, 20 por página con `?pagina=`. El estado de un pedido pagado MUST nombrar su paso de entrega, con los textos de la página del pedido. Sin pedidos MUST decirlo y enlazar al catálogo.

#### Scenario: Order in the list
- **WHEN** la cuenta tiene el pedido `A-0012` apartado
- **THEN** `/cuenta/pedidos` lo muestra con «Apartado» y enlaza a su `/pedido/<id>`

#### Scenario: Delivered order in the list
- **WHEN** la cuenta tiene el pedido `A-0013` pagado y entregado
- **THEN** `/cuenta/pedidos` lo muestra con «Entregado»

#### Scenario: No orders
- **WHEN** la cuenta no tiene pedidos
- **THEN** la página dice que todavía no hay pedidos y enlaza al catálogo

#### Scenario: Next page of orders
- **WHEN** la cuenta tiene 25 pedidos y abre `/cuenta/pedidos?pagina=2`
- **THEN** la API recibe `page=2` y la página muestra 5 pedidos
