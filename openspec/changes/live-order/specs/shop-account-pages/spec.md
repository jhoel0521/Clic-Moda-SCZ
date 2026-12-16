# Spec Delta

## MODIFIED Requirements

### Requirement: Finishing sign-in keeps what she had
Al entrar con contraseña, al crear la cuenta o al volver de Google, la tienda SHALL, en este orden: guardar la sesión en su cookie, juntar el carrito, reclamar todos los pedidos de `ultimo_pedido` y redirigir a `volver`, o a `/cuenta/perfil?volver=<volver>` si el perfil está incompleto. Un paso que falla MUST NOT impedir los siguientes ni la entrada.

#### Scenario: Order made before creating the account
- **WHEN** la clienta hizo un pedido sin cuenta y crea su cuenta en ese navegador
- **THEN** la API recibe el reclamo de ese pedido y el pedido aparece en `/cuenta/pedidos`

#### Scenario: Claim fails
- **WHEN** la API responde 404 al reclamar uno de los pedidos de `ultimo_pedido`
- **THEN** los demás se reclaman, la clienta entra igual y llega a su destino

#### Scenario: Two orders made before creating the account
- **WHEN** la clienta hizo dos pedidos sin cuenta en el mismo navegador y después crea su cuenta ahí
- **THEN** los dos aparecen en `/cuenta/pedidos`

#### Scenario: Orders made before signing in to an existing account
- **WHEN** la clienta, sin sesión, hace dos pedidos y después entra en ese navegador a una cuenta que ya tenía
- **THEN** los dos aparecen en `/cuenta/pedidos`

### Requirement: My orders lists her orders with their links
`/cuenta/pedidos` SHALL listar los pedidos de la cuenta con código, fecha, estado en palabras y total, cada uno enlazado a `/pedido/<código de enlace>`, 20 por página con `?pagina=`. El estado de un pedido pagado MUST nombrar su paso de entrega, con los textos de la página del pedido. Sin pedidos MUST decirlo y enlazar al catálogo.

#### Scenario: Order in the list
- **WHEN** la cuenta tiene el pedido `A-0012` apartado
- **THEN** `/cuenta/pedidos` lo muestra con «Apartado» y enlaza a su `/pedido/<código de enlace>`

#### Scenario: Delivered order in the list
- **WHEN** la cuenta tiene el pedido `A-0013` pagado y entregado
- **THEN** `/cuenta/pedidos` lo muestra con «Entregado»

#### Scenario: No orders
- **WHEN** la cuenta no tiene pedidos
- **THEN** la página dice que todavía no hay pedidos y enlaza al catálogo

#### Scenario: Next page of orders
- **WHEN** la cuenta tiene 25 pedidos y abre `/cuenta/pedidos?pagina=2`
- **THEN** la API recibe `page=2` y la página muestra 5 pedidos

## ADDED Requirements

### Requirement: The privacy page names the orders kept in the browser
`/privacidad` SHALL decir que la tienda recuerda en el navegador cada pedido hecho ahí durante 30 días, hasta 20; que los suma a la cuenta con la que se entre en ese navegador; que «Cerrar sesión» los olvida; y que quien tiene el enlace de un pedido puede ver qué se pidió y en qué estado está, sin nombre, teléfono ni dirección.

#### Scenario: Orders in the browser
- **WHEN** una visita abre `/privacidad`
- **THEN** lee que cada pedido se recuerda 30 días en ese navegador, que entra a la cuenta que se abra ahí, cómo olvidarlo y qué ve quien tiene el enlace
