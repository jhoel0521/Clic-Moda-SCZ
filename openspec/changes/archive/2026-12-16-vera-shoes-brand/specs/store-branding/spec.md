## MODIFIED Requirements

### Requirement: The brand name is configurable and bounded
El sistema SHALL mostrar el nombre configurado en todo lugar donde la tienda se identifica (cabecera, pie, titulos de pagina, mensajes de WhatsApp) y MUST aceptar nombres de 2 a 24 caracteres y un eslogan opcional de hasta 60. Sin configuracion, el sistema MUST usar la semilla "Vera Shoes".

#### Scenario: Default name
- **WHEN** no se ha configurado un nombre
- **THEN** la tienda muestra "Vera Shoes"

#### Scenario: Name too long
- **WHEN** el Gerente intenta guardar un nombre de 25 caracteres o de 1
- **THEN** el sistema lo rechaza indicando el rango y no guarda nada

#### Scenario: Long name on a phone
- **WHEN** el nombre tiene 24 caracteres y la pantalla mide 360 px
- **THEN** la cabecera no genera desplazamiento horizontal y el nombre se recorta con puntos suspensivos o pasa a una segunda linea sin tapar los botones

## ADDED Requirements

### Requirement: The default identity is the Vera Shoes icon beside the name
Sin logo subido, la cabecera de la tienda SHALL mostrar el icono de la marca (un tacon de perfil con un cursor de clic) junto al nombre configurado; el icono MUST ser decorativo para los lectores de pantalla, MUST tomar el color de la paleta de marca vigente y MUST NOT cambiar el alto de la cabecera ni provocar saltos de diseno. El logo subido por el Gerente SHALL seguir reemplazando al icono y al nombre en texto.

#### Scenario: No logo uploaded
- **WHEN** el Gerente no ha subido un logo
- **THEN** la cabecera muestra el icono y el nombre configurado, y el nombre se anuncia una sola vez

#### Scenario: Logo uploaded
- **WHEN** el Gerente sube un logo
- **THEN** la cabecera muestra el logo subido y no el icono por defecto

#### Scenario: Phone and large text
- **WHEN** la pantalla mide 360 px o la letra esta al 200 %
- **THEN** la cabecera no genera desplazamiento horizontal y el alto de la cabecera no cambia

#### Scenario: Preview in settings
- **WHEN** el Gerente edita el nombre sin logo en Configuracion
- **THEN** la vista previa muestra el icono junto al nombre

### Requirement: The site has its own favicon and home-screen icon
La tienda y el panel SHALL servir un favicon propio (SVG e ICO) y un icono de pantalla de inicio de 180 x 180 px, y MUST NOT usar el icono por defecto de Astro.

#### Scenario: Favicon requested
- **WHEN** el navegador pide `/favicon.svg` o `/favicon.ico`
- **THEN** recibe el icono de Vera Shoes, tambien en las pantallas del panel que piden iniciar sesion
