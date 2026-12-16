# admin-ui-kit Specification

## Purpose

Define los componentes de interfaz propios del panel (selector, dialogo, menu, campo de contrasena y los demas) para que todas las pantallas usen los mismos controles, accesibles y con los colores de la marca, en lugar de los nativos del navegador.

## Requirements

### Requirement: The panel pieces live one per file with their variants
El panel SHALL ofrecer sus piezas de interfaz en `src/components/ui/`, un archivo por pieza, y las pantallas MUST importar cada pieza desde su archivo, sin archivo barril. Las piezas MUST usar solo los tokens de `.ux/standard/tokens.json`, MUST mostrar el foco con un anillo visible y MUST respetar «reducir movimiento».

#### Scenario: A screen that has no dropdown
- **WHEN** una pantalla no usa desplegables, menus ni pestanas
- **THEN** su JavaScript no incluye Base UI

#### Scenario: Reduced motion
- **WHEN** la persona pide reducir el movimiento
- **THEN** los desplegables, menus y mensajes aparecen sin animacion

### Requirement: Dropdowns are custom, accessible and touch friendly
Toda lista desplegable del panel SHALL ser la pieza propia (no `<select>` nativo), con etiqueta, ayuda y error asociados, valor vacio elegible, objetivo tactil de 48 px, texto de 16 px y teclado completo (flechas, escribir para buscar, Escape, foco de vuelta al disparador al cerrar). Con mas de 10 opciones SHALL ofrecer un buscador. MUST funcionar dentro de un dialogo modal y a 360 px de ancho.

#### Scenario: Choose with the keyboard
- **WHEN** la persona enfoca el desplegable, pulsa la flecha abajo, elige una opcion con Enter
- **THEN** el valor cambia, la lista se cierra y el foco vuelve al disparador

#### Scenario: Empty value
- **WHEN** el desplegable tiene un marcador («Todas») y la persona lo elige
- **THEN** la pantalla recibe el valor vacio, igual que con el `<select>` anterior

#### Scenario: Many options
- **WHEN** el desplegable tiene 11 opciones o mas
- **THEN** muestra un campo de busqueda que filtra las opciones y anuncia cuando no hay resultados

#### Scenario: Inside a dialog
- **WHEN** el desplegable se abre dentro de la hoja «Ingreso» (dialogo modal)
- **THEN** la lista se ve y se puede tocar, y Escape cierra solo la lista

### Requirement: The component showcase is available with a session
El panel SHALL ofrecer `/componentes`, accesible solo con sesion, fuera del menu principal y enlazada de forma discreta desde Configuracion, que muestre todas las piezas con sus variantes y estados (normal, foco, error, deshabilitado, cargando, vacio) y los colores, la letra, los espacios y las sombras del estandar.

#### Scenario: Without a session
- **WHEN** alguien abre `/componentes` sin sesion
- **THEN** es llevado al ingreso con el destino

#### Scenario: Not in the main menu
- **WHEN** el Gerente mira el menu principal
- **THEN** no hay un enlace a `/componentes`; si lo hay en Configuracion
