# Spec Delta

## MODIFIED Requirements

### Requirement: The order is confirmed from the cart
`/carrito` SHALL pedir nombre, WhatsApp y modalidad (a domicilio o recojo en el showroom) y decir, con las reglas de compra, que al confirmar los pares quedan apartados por ese tiempo y que el pago se hace por WhatsApp. Con sesión, nombre y WhatsApp MUST llegar con los de la cuenta, editables. Al confirmar, la tienda MUST crear el pedido en la API desde su servidor con las líneas por SKU, el `ref` de la visita y la sesión si la hay.

#### Scenario: Confirm a cart
- **WHEN** la clienta con 1 par en el carrito escribe «Ana», `7123 4567`, elige recojo y toca «Confirmar pedido»
- **THEN** la API recibe un pedido con `customer.phone` `+59171234567`, `customer.name` «Ana», `PICKUP`, la línea por SKU y el `ref` de la visita

#### Scenario: What she reads before confirming
- **WHEN** las reglas dicen `holdSeconds` 1800
- **THEN** el formulario dice que sus pares quedan apartados 30 minutos y que paga por WhatsApp

#### Scenario: Form with the account data
- **WHEN** una clienta con sesión, cuenta «Ana» y WhatsApp `+59171234567` abre `/carrito`
- **THEN** el formulario llega con «Ana» y `7123 4567` y la API recibe el pedido con la cookie de sesión

## ADDED Requirements

### Requirement: The first order fills a missing WhatsApp
Si la clienta con sesión confirma un pedido y su cuenta no tenía WhatsApp, la tienda SHALL guardar en la cuenta el número de ese pedido. Un fallo al guardarlo MUST NOT afectar al pedido.

#### Scenario: Google account without WhatsApp
- **WHEN** una cuenta creada con Google, sin WhatsApp, confirma un pedido con `7123 4567`
- **THEN** la cuenta queda con `+59171234567`

### Requirement: The shop invites to create an account without requiring it
Sin sesión, `/carrito` y `/pedido/<id>` SHALL mostrar un bloque secundario que invita a crear la cuenta y dice qué gana: ver sus pedidos, guardar su lista y su carrito, y no compartir el límite de pedidos con otras personas de su red. MUST NOT impedir confirmar ni competir con la acción principal. Con sesión MUST NOT mostrarse.

#### Scenario: Invitation on the order page
- **WHEN** una visita sin sesión abre `/pedido/<id>`
- **THEN** ve «Crea tu cuenta y guarda este pedido» con un enlace a `/cuenta/crear?volver=/pedido/<id>`

#### Scenario: Signed in
- **WHEN** una clienta con sesión abre `/carrito`
- **THEN** no ve la invitación
