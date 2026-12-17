# Spec Delta

## Purpose

Define cómo el panel conserva, comprueba y cierra la sesión de cada persona del equipo, para que nadie tenga que volver a escribir su contraseña mientras trabaja y salir cierre de verdad.

## ADDED Requirements

### Requirement: The panel keeps the session in the browser
El panel SHALL guardar la sesión en una cookie que el código de la página no puede leer, y MUST renovar su duración en cada pantalla hasta 400 días, el máximo que aceptan los navegadores. Cerrar el navegador o apagar el equipo MUST NOT cerrar la sesión.

#### Scenario: Browser closed and opened again
- **WHEN** una persona entra, cierra el navegador y al día siguiente abre el panel
- **THEN** ve la pantalla pedida sin escribir su contraseña

#### Scenario: Working for hours
- **WHEN** una persona lleva más de 8 horas con el panel abierto y hace una acción
- **THEN** la acción se completa sin pedirle entrar otra vez

### Requirement: The panel checks the session on every page
Al abrir una pantalla, el panel SHALL comprobar la sesión con la API y mostrar el nombre y los permisos actuales de la persona. Si la API dice que la sesión ya no vale, MUST borrar la cookie y llevar a la entrada, y después de entrar MUST volver a la pantalla pedida.

#### Scenario: Session ended from another device
- **WHEN** una persona salió de todos sus equipos desde el celular y abre `/pedidos?q=A-0012` en la computadora
- **THEN** ve la entrada y, al entrar, llega a `/pedidos?q=A-0012`

#### Scenario: Roles changed
- **WHEN** a una persona con la sesión abierta le quitan el rol de Gerente y abre otra pantalla
- **THEN** el menú y los botones son los de sus roles actuales

#### Scenario: Tab open when the session ends
- **WHEN** la sesión se cierra en otro equipo y una pantalla que ya estaba abierta pide datos
- **THEN** esa pantalla lleva a la entrada

### Requirement: An API failure does not sign anyone out
Si la API no responde en 3 segundos o falla por un motivo distinto de una sesión inválida, el panel SHALL conservar la cookie y abrir la pantalla con los últimos datos conocidos de la persona.

#### Scenario: API restarting
- **WHEN** una persona abre una pantalla mientras la API se reinicia
- **THEN** la pantalla se abre, la cookie sigue y al volver la API todo funciona sin entrar otra vez

### Requirement: Signing out asks first
«Salir» SHALL abrir un diálogo que avisa que habrá que escribir la contraseña para volver, con tres opciones: «Salir de este equipo», «Salir de todos mis equipos» y «Volver». El foco MUST empezar en «Volver», y cerrar el diálogo MUST NOT cerrar la sesión.

#### Scenario: Touched by mistake
- **WHEN** una persona toca «Salir» y después «Volver» o la tecla Escape
- **THEN** sigue en la misma pantalla con la sesión abierta

#### Scenario: Leaving this device
- **WHEN** elige «Salir de este equipo»
- **THEN** el panel cierra esa sesión, borra la cookie y muestra la entrada

#### Scenario: Leaving this device without the API
- **WHEN** elige «Salir de este equipo» y la API no responde
- **THEN** el panel borra la cookie y muestra la entrada

### Requirement: Signing out everywhere is never assumed
Si no se puede confirmar que «Salir de todos mis equipos» cerró las sesiones, el panel MUST NOT decir que se cerraron. SHALL conservar la sesión y mostrar en el diálogo «No pudimos cerrar tus sesiones. Intenta de nuevo.»

#### Scenario: Everywhere succeeds
- **WHEN** elige «Salir de todos mis equipos» y la API lo confirma
- **THEN** el panel borra la cookie y muestra la entrada

#### Scenario: Everywhere fails
- **WHEN** elige «Salir de todos mis equipos» y la API no responde
- **THEN** el diálogo sigue abierto con ese mensaje y la persona puede volver a intentar
