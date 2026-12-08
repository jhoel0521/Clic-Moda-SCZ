# Spec Delta

## MODIFIED Requirements

### Requirement: The order is confirmed from the cart
`/carrito` SHALL pedir nombre, WhatsApp y modalidad (a domicilio o recojo en el showroom) y decir, con las reglas de compra, que al confirmar los pares quedan apartados por ese tiempo y que el pago se hace por WhatsApp. Con sesión, nombre y WhatsApp MUST llegar con los de la cuenta, editables, o vacíos si la cuenta no los tiene. Al confirmar, la tienda MUST crear el pedido en la API desde su servidor con las líneas por SKU, el `ref` de la visita y la sesión si la hay.

#### Scenario: Confirm a cart
- **WHEN** la clienta con 1 par en el carrito escribe «Ana», `7123 4567`, elige recojo y toca «Confirmar pedido»
- **THEN** la API recibe un pedido con `customer.phone` `+59171234567`, `customer.name` «Ana», `PICKUP`, la línea por SKU y el `ref` de la visita

#### Scenario: What she reads before confirming
- **WHEN** las reglas dicen `holdSeconds` 1800
- **THEN** el formulario dice que sus pares quedan apartados 30 minutos y que paga por WhatsApp

#### Scenario: Form with the account data
- **WHEN** una clienta con sesión, cuenta «Ana» y WhatsApp `+59171234567` abre `/carrito`
- **THEN** el formulario llega con «Ana» y `7123 4567`

#### Scenario: Order sent with the session
- **WHEN** una clienta con sesión confirma el pedido
- **THEN** la API recibe el pedido con la cookie de sesión

## ADDED Requirements

### Requirement: The shop invites to create an account without requiring it
Sin sesión, `/carrito` y `/pedido/<id>` SHALL mostrar después de la acción principal un bloque secundario «Crea tu cuenta y guarda tus pedidos», que dice qué gana (ver sus pedidos, guardar su lista y su carrito, no volver a escribir sus datos) y enlaza a `/cuenta/crear?volver=<página>`. MUST NOT impedir confirmar. Con sesión MUST NOT mostrarse.

#### Scenario: Invitation on the order page
- **WHEN** una visita sin sesión abre `/pedido/<id>`
- **THEN** ve «Crea tu cuenta y guarda tus pedidos» con un enlace a `/cuenta/crear?volver=/pedido/<id>`, después de la acción principal

#### Scenario: Signed in
- **WHEN** una clienta con sesión abre `/carrito`
- **THEN** no ve la invitación

#### Scenario: Older order page
- **WHEN** una visita sin sesión crea su cuenta desde un `/pedido/<id>` que no es el de su `ultimo_pedido`
- **THEN** la tienda reclama solo el pedido de `ultimo_pedido`, y el otro llega a su cuenta cuando el equipo valida su WhatsApp

### Requirement: The account pair limit is explained
Un 409 `ACCOUNT_PAIR_LIMIT_EXCEEDED` SHALL mostrarse en `/carrito` con «Tu cuenta ya tiene el máximo de 2 pares apartados a la vez. Paga o espera a que venzan, o escríbenos por WhatsApp», con el tope de las reglas de compra, y MUST conservar lo escrito y el carrito.

#### Scenario: Account pair cap reached
- **WHEN** la API responde 409 `ACCOUNT_PAIR_LIMIT_EXCEEDED` con `maxPairs` 2
- **THEN** `/carrito` dice «Tu cuenta ya tiene el máximo de 2 pares apartados a la vez. Paga o espera a que venzan, o escríbenos por WhatsApp» y conserva nombre, número y carrito
