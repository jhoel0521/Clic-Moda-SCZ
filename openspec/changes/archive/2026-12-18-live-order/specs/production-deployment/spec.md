# Spec Delta

## ADDED Requirements

### Requirement: Live updates pass through the proxy without delay
En producción, los avisos en vivo de `/pedido/<código de enlace o id>` SHALL llegar al navegador por el dominio de la tienda en 2 segundos o menos, sin que el proxy los junte, los comprima ni los guarde, y la API MUST seguir sin ser alcanzable desde fuera.

#### Scenario: Notice through the production proxy
- **WHEN** con el stack de producción levantado una página mira un pedido por HTTPS y el equipo lo marca «preparado»
- **THEN** el aviso llega en 2 segundos o menos y la página muestra «Listo para recoger»

#### Scenario: Quiet connection through the proxy
- **WHEN** la conexión pasa 5 minutos sin cambios
- **THEN** sigue abierta y recibiendo señales de vida

#### Scenario: Page closed behind the proxy
- **WHEN** hay 10 páginas mirando un pedido por HTTPS, se cierra una pestaña y se abre otra
- **THEN** la nueva recibe los avisos en vivo
