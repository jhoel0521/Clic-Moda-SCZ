## ADDED Requirements

### Requirement: A customer signs in with Google
El sistema SHALL permitir a un cliente entrar con su cuenta de Google. La primera vez MUST crear su cuenta de cliente; las siguientes veces MUST devolver la misma cuenta. El cliente MUST NOT necesitar correo propio, contrasena ni ningun paso extra para entrar.

#### Scenario: First sign-in
- **WHEN** un visitante entra con Google por primera vez
- **THEN** el sistema crea su cuenta de cliente y abre su sesion

#### Scenario: Returning customer
- **WHEN** el mismo cliente vuelve a entrar con la misma cuenta de Google
- **THEN** el sistema abre la sesion de la cuenta que ya existe y no crea otra

#### Scenario: Customer cancels at the provider
- **WHEN** el cliente rechaza el permiso o cierra la ventana de Google
- **THEN** el sistema no crea ninguna cuenta ni sesion y devuelve al cliente a la tienda con un aviso de que no se entro

### Requirement: TikTok sign-in can be turned on by configuration
El sistema SHALL ofrecer la entrada con TikTok solo cuando este configurada (credenciales de la app presentes y activada). Mientras no lo este, MUST NOT mostrarla ni aceptar su ruta, y la entrada con Google MUST seguir funcionando sin cambios. Cuando esta activada, MUST funcionar igual que la de Google, sin pedir correo ni telefono.

#### Scenario: TikTok not configured
- **WHEN** no hay credenciales de TikTok configuradas
- **THEN** la pantalla de entrada ofrece solo Google y la ruta de TikTok responde 404

#### Scenario: TikTok configured
- **WHEN** TikTok esta configurado y un visitante entra con TikTok por primera vez
- **THEN** el sistema crea su cuenta de cliente sin pedirle correo y abre su sesion

### Requirement: An identity is linked by provider and provider id, never by email
El sistema SHALL identificar a un cliente por el par (proveedor, identificador estable del proveedor). MUST NOT unir ni buscar cuentas por correo, y MUST NOT unir automaticamente las identidades de Google y de TikTok de la misma persona.

#### Scenario: Same person, two providers
- **WHEN** la misma persona entra una vez con Google y otra con TikTok
- **THEN** el sistema tiene dos cuentas de cliente distintas

#### Scenario: Same email, different provider ids
- **WHEN** dos cuentas de Google distintas declaran el mismo correo
- **THEN** son dos cuentas de cliente distintas

### Requirement: Only the minimum provider data is kept
El sistema SHALL guardar de cada identidad solo el proveedor, el identificador del proveedor y el nombre publico, que sirve para sugerir el apodo. MUST NOT guardar correo, foto, telefono ni los tokens de acceso del proveedor.

#### Scenario: What is stored
- **WHEN** un cliente entra con Google
- **THEN** la cuenta guarda el proveedor, el identificador y el nombre publico, y ningun correo ni foto

### Requirement: The sign-in is bound to the browser that started it
El sistema SHALL aceptar el regreso del proveedor solo desde el mismo navegador que inicio la entrada y MUST rechazar un regreso con estado ausente, desconocido, repetido o vencido, sin crear cuenta ni sesion.

#### Scenario: Forged return
- **WHEN** llega un regreso del proveedor con un estado que no se inicio desde ese navegador
- **THEN** el sistema lo rechaza y no crea cuenta ni sesion

#### Scenario: Reused return
- **WHEN** el mismo regreso del proveedor se presenta por segunda vez
- **THEN** el sistema lo rechaza

### Requirement: Customer sessions are short, private and revocable
La sesion del cliente SHALL durar como maximo 30 dias, viajar solo en una cookie que el navegador no puede leer desde JavaScript, y terminar de inmediato al cerrar sesion. MUST NOT exponerse a terceros ni ir en la URL.

#### Scenario: Sign out
- **WHEN** el cliente cierra sesion
- **THEN** su sesion deja de ser valida de inmediato, tambien si alguien guardo la cookie

#### Scenario: Expired session
- **WHEN** pasan mas de 30 dias desde que se abrio la sesion
- **THEN** el sistema la trata como no iniciada y pide entrar de nuevo

### Requirement: The customer account is separate from staff accounts
El sistema SHALL mantener las cuentas de cliente separadas de las del personal: sin roles, sin acceso al panel y en tablas distintas. Una persona que sea cliente y personal MUST tener dos cuentas independientes.

#### Scenario: A customer has no roles
- **WHEN** se consulta una cuenta de cliente
- **THEN** no tiene roles ni permisos de personal
