# Spec Delta

## MODIFIED Requirements

### Requirement: The shop lists products with filters
La tienda SHALL mostrar en `/catalogo` los productos publicados en tarjetas con foto principal, nombre, precio (con «Desde» si las tallas o colores cuestan distinto) y aviso de disponibilidad, en masonry, con filtros por categoría, talla, solo disponibles y orden, y paginación por enlaces de 24 en 24. MUST funcionar sin JavaScript (los filtros son enlaces y un formulario GET) y conservar los filtros en la URL.

#### Scenario: Shareable filters
- **WHEN** el visitante filtra por categoría y talla
- **THEN** la URL contiene esos filtros y al abrirla otra persona ve el mismo resultado

#### Scenario: No results
- **WHEN** ningún producto cumple los filtros
- **THEN** la tienda lo dice con un mensaje claro y ofrece quitar los filtros

#### Scenario: API unavailable
- **WHEN** la API no responde
- **THEN** la tienda muestra un mensaje de reintento y no una página rota

#### Scenario: Page size
- **WHEN** se abre `/catalogo` con 30 productos publicados
- **THEN** la página muestra 24 tarjetas y un enlace «Siguiente» a `/catalogo?pagina=2`

### Requirement: Navigation reaches the catalog
La tienda SHALL enlazar el catálogo desde la cabecera, el pie y la portada, y la portada MUST mostrar los productos más nuevos dentro de su bento.

#### Scenario: Home
- **WHEN** el visitante abre la portada
- **THEN** ve los productos más nuevos y un enlace a todo el catálogo
