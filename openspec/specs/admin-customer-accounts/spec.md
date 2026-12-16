# admin-customer-accounts Specification

## Purpose

Que el equipo atienda las cuentas de clienta desde el panel: buscarlas, validar su WhatsApp cuando ella escribe, crearle un enlace de contraseña, borrar una cuenta cuando ella lo pide y ver cuántas cuentas se crean.

## Requirements

### Requirement: The Accounts screen finds accounts
La pantalla «Cuentas» (`/cuentas`) SHALL buscar por correo o por WhatsApp con «Buscar» como acción principal y mostrar cada cuenta encontrada con su correo, su nombre y su WhatsApp con «Validado» o «Sin validar». El WhatsApp escrito MUST normalizarse como en la tienda. MUST mostrar «Cuentas nuevas: X hoy, Y en los últimos 7 días».

#### Scenario: Search by WhatsApp
- **WHEN** Atención escribe `7123 4567` y toca «Buscar»
- **THEN** el panel pide `customer-accounts?q=+59171234567` y muestra cada cuenta con ese número

#### Scenario: No account found
- **WHEN** la búsqueda no encuentra cuentas
- **THEN** la pantalla dice «No hay cuentas con ese correo o WhatsApp»

#### Scenario: Account volume on the screen
- **WHEN** la API dice `newAccounts` con `today` 3 y `last7Days` 7
- **THEN** la pantalla dice «Cuentas nuevas: 3 hoy, 7 en los últimos 7 días»

### Requirement: Staff validate a WhatsApp from the screen
Cada cuenta con WhatsApp sin validar SHALL ofrecer «Validar WhatsApp» junto al texto «Valídalo solo si esta persona te escribió desde ese número». Validado, MUST decir cuántos pedidos pasaron a su historial. Un 409 MUST mostrar el mensaje de la API, que nombra el correo de la otra cuenta.

#### Scenario: Validate from the chat
- **WHEN** Atención toca «Validar WhatsApp» y la API responde 200 con 2 pedidos enlazados
- **THEN** la cuenta muestra «Validado» y la pantalla dice «WhatsApp validado. 2 pedidos pasaron a su historial»

#### Scenario: Number validated elsewhere
- **WHEN** la API responde 409 `PHONE_ALREADY_VALIDATED`
- **THEN** la pantalla muestra el mensaje con el correo de la otra cuenta y la cuenta sigue «Sin validar»

### Requirement: The Accounts screen creates a password link
Cada cuenta con WhatsApp SHALL ofrecer «Crear enlace». Creado, MUST mostrar el vencimiento en la hora de Bolivia (`America/La_Paz`), la dirección, «Copiar» y «Enviar por WhatsApp», que abre `wa.me` al WhatsApp de la cuenta con un mensaje cuya última línea es la dirección, y MUST decir «Mándalo solo al WhatsApp de la cuenta. Quien tenga el enlace puede entrar».

#### Scenario: Link for a customer
- **WHEN** Atención toca «Crear enlace» en una cuenta
- **THEN** ve «Vence a las HH:MM» en la hora de Bolivia, la dirección y los botones «Copiar» y «Enviar por WhatsApp»

#### Scenario: Who gets the link
- **WHEN** Atención crea un enlace
- **THEN** el texto «Mándalo solo al WhatsApp de la cuenta. Quien tenga el enlace puede entrar» está junto a los botones

#### Scenario: Send by WhatsApp
- **WHEN** Atención toca «Enviar por WhatsApp» para la cuenta de «Ana» con `+59171234567`
- **THEN** se abre `https://wa.me/59171234567` con «Hola Ana, con este enlace creas tu contraseña nueva. Vence a las HH:MM.» y, en la última línea, la dirección sin nada después

#### Scenario: Account without a name
- **WHEN** la cuenta no tiene nombre
- **THEN** el mensaje empieza con «Hola, con este enlace»

### Requirement: Only the manager deletes an account
Solo el Gerente SHALL ver «Borrar cuenta», que pide confirmar en un diálogo con el correo de la cuenta y dice que sus pedidos quedan sin cuenta. Borrada, la cuenta MUST desaparecer de la lista.

#### Scenario: Manager deletes
- **WHEN** el Gerente toca «Borrar cuenta» y confirma
- **THEN** el panel llama a `DELETE customer-accounts/<id>` y la cuenta ya no está en la lista

#### Scenario: Attention does not see Delete
- **WHEN** Atención busca una cuenta
- **THEN** no ve «Borrar cuenta»

### Requirement: Accounts is in the menu for Manager and Attention
El menú SHALL mostrar «Cuentas» al Gerente y a Atención y MUST NOT mostrarlo a Despacho; abrir `/cuentas` sin permiso MUST llevar al inicio. El proxy del panel MUST reenviar de esa familia solo `customer-accounts` y `customer-accounts/<id>`, `customer-accounts/<id>/reset-links` y `customer-accounts/<id>/whatsapp-validation`, con `<id>` en forma de uuid.

#### Scenario: Dispatch does not see Accounts
- **WHEN** una persona de Despacho entra al panel
- **THEN** el menú no tiene «Cuentas» y abrir `/cuentas` la lleva al inicio

#### Scenario: Manager and Attention see Accounts
- **WHEN** el Gerente o Atención entra al panel
- **THEN** el menú tiene «Cuentas»

#### Scenario: Other account routes are not forwarded
- **WHEN** el proxy recibe `customer-accounts/abc/reset-links` o `customer/me`
- **THEN** no lo reenvía a la API

### Requirement: The Accounts screen keeps the panel's touch and accessibility rules
La pantalla «Cuentas» SHALL cumplir las reglas del panel: controles de al menos 44 px, etiqueta visible en el campo, error junto al campo, resultado anunciado a lectores de pantalla y sin desplazamiento horizontal a 360 px.

#### Scenario: Result announced
- **WHEN** se crea un enlace o se valida un WhatsApp
- **THEN** el resultado está en una región que los lectores de pantalla anuncian

#### Scenario: Accounts at 360 px
- **WHEN** se abre `/cuentas` con un resultado a 360 px
- **THEN** no hay desplazamiento horizontal
