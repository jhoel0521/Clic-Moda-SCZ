## ADDED Requirements

### Requirement: The account entry sits in the header
La tienda SHALL ofrecer un solo acceso a la cuenta en la cabecera: "Entrar" sin sesion y el acceso al perfil con sesion. La barra inferior del telefono MUST conservar sus 4 pestanas, sin una quinta.

#### Scenario: Visitor without session
- **WHEN** un visitante abre cualquier pagina de la tienda
- **THEN** la cabecera muestra el acceso "Entrar"

#### Scenario: Customer with session
- **WHEN** un cliente con sesion abre cualquier pagina
- **THEN** la cabecera muestra el acceso a su perfil en el mismo lugar

### Requirement: The sign-in screen offers few options and explains why
La pantalla de entrada SHALL mostrar como maximo una accion por proveedor activo (Google y, si esta activa, TikTok) y un texto breve que diga para que sirve la cuenta (reservar cuando quedan pocos pares y que el equipo pueda contactar) y que no se publica nada. Cada accion MUST medir al menos 44 por 44 px con 8 px de separacion.

#### Scenario: Only Google active
- **WHEN** TikTok no esta activo
- **THEN** la pantalla muestra una sola accion de entrada

#### Scenario: Why an account
- **WHEN** el visitante abre la pantalla de entrada
- **THEN** lee para que se usa la cuenta y que la compra anonima sigue siendo posible

### Requirement: The visitor returns to where they were
La tienda SHALL devolver al cliente a la pagina desde la que pidio entrar, y MUST aceptar solo direcciones de la propia tienda como destino de regreso, ignorando cualquier otra.

#### Scenario: Return to the product
- **WHEN** el visitante pide entrar desde el detalle de un producto y entra
- **THEN** vuelve a ese producto

#### Scenario: Foreign destination
- **WHEN** la peticion de entrada trae un destino fuera de la tienda
- **THEN** el cliente termina en la portada

### Requirement: The profile screen has one primary action
La pantalla de perfil SHALL mostrar el apodo y el WhatsApp con una sola accion principal ("Guardar") y una accion secundaria para cerrar sesion. Si el perfil esta incompleto MUST decir que falta y por que importa. Tras guardar MUST confirmar el resultado y llevar al cliente a donde estaba.

#### Scenario: Incomplete profile
- **WHEN** el cliente abre su perfil sin WhatsApp
- **THEN** ve que falta el numero y el motivo, con el campo listo para escribir

#### Scenario: Saved
- **WHEN** el cliente guarda un apodo y un numero validos
- **THEN** ve la confirmacion y vuelve a la pagina desde la que llego

#### Scenario: Bolivian mobile without country code
- **WHEN** el cliente escribe un celular de 8 digitos que empieza en 6 o 7, por ejemplo `71234567`
- **THEN** la tienda lo guarda como `59171234567` sin pedirle que escriba el codigo de pais

#### Scenario: Field error
- **WHEN** el numero es invalido
- **THEN** el mensaje aparece junto al campo, explica como corregirlo y conserva lo que el cliente escribio

### Requirement: Failures have a way out
Si el proveedor no responde o el cliente cancela, la tienda SHALL mostrar un mensaje claro y ofrecer volver a intentar y seguir sin cuenta (catalogo y consulta por WhatsApp). MUST NOT dejar al cliente en una pagina en blanco o con un error tecnico.

#### Scenario: Provider unavailable
- **WHEN** el proveedor no responde durante la entrada
- **THEN** la tienda muestra el aviso con las opciones de reintentar y de volver al catalogo

### Requirement: Account pages are private
La tienda MUST NOT indexar las paginas de cuenta, MUST responderlas con cache privada y MUST NOT variar ni invalidar el HTML publico del catalogo segun la sesion.

#### Scenario: Search engines
- **WHEN** un buscador pide una pagina de cuenta
- **THEN** la respuesta indica que no se indexe y no se comparte en cache publica

#### Scenario: Catalog pages
- **WHEN** un cliente con sesion y un visitante piden el mismo producto
- **THEN** el contenido del producto es el mismo y solo cambia el acceso de la cabecera, resuelto en el servidor de la tienda

### Requirement: Account screens meet the team's touch and choice rules
Cada control de las pantallas de cuenta SHALL medir al menos 44 por 44 px con 8 px de separacion, y la cabecera MUST NOT superar 3 controles en el telefono.

#### Scenario: Header count
- **WHEN** se abre cualquier pagina a 390 px de ancho
- **THEN** la cabecera tiene como maximo 3 controles y todos miden al menos 44 px
