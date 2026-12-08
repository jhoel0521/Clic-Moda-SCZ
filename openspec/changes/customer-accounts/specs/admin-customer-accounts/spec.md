# Spec Delta

## Purpose

Que el equipo ayude desde el panel a una clienta que olvidó su contraseña, creando un enlace de un solo uso y mandándoselo por WhatsApp.

## ADDED Requirements

### Requirement: The Accounts screen creates a password link
La pantalla «Cuentas» (`/cuentas`) SHALL tener un campo de WhatsApp y una acción principal, «Crear enlace». Con el enlace creado MUST mostrar el nombre de la cuenta, el vencimiento y la dirección, con «Copiar» y «Enviar por WhatsApp», que abre `wa.me` al número de la cuenta con el enlace en el mensaje, y MUST decir «Mándalo solo al WhatsApp de la cuenta. Quien tenga el enlace puede entrar».

#### Scenario: Link for a customer
- **WHEN** Atención escribe `7123 4567` y toca «Crear enlace»
- **THEN** ve el nombre, «Vence a las HH:MM», la dirección y los botones «Copiar» y «Enviar por WhatsApp»

#### Scenario: Who gets the link
- **WHEN** Atención crea un enlace
- **THEN** el texto «Mándalo solo al WhatsApp de la cuenta. Quien tenga el enlace puede entrar» está junto a los botones

#### Scenario: Send by WhatsApp
- **WHEN** Atención toca «Enviar por WhatsApp»
- **THEN** se abre `https://wa.me/59171234567` con un mensaje cuya última línea es la dirección del enlace, sin nada después

#### Scenario: Number without a password account
- **WHEN** la API responde 404
- **THEN** la pantalla dice «Ese número no tiene una cuenta con contraseña» junto al campo

### Requirement: Accounts is in the menu for Manager and Attention
El menú del panel SHALL mostrar «Cuentas» al Gerente y a Atención, y MUST NOT mostrarlo a Despacho. Abrir `/cuentas` sin ese permiso MUST llevar al inicio del panel, y el proxy del panel MUST reenviar solo `customer-accounts/reset-links` de esa familia de rutas.

#### Scenario: Dispatch does not see Accounts
- **WHEN** una persona de Despacho entra al panel
- **THEN** el menú no tiene «Cuentas» y abrir `/cuentas` la lleva al inicio

### Requirement: The Accounts screen keeps the panel's touch and accessibility rules
La pantalla «Cuentas» SHALL cumplir las reglas del panel: controles de al menos 44 px, etiqueta visible en el campo, error junto al campo, resultado anunciado a lectores de pantalla y sin desplazamiento horizontal a 360 px.

#### Scenario: Result announced
- **WHEN** se crea un enlace
- **THEN** el bloque del resultado está en una región que los lectores de pantalla anuncian
