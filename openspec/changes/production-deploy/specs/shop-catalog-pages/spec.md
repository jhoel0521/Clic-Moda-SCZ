# Spec Delta

## MODIFIED Requirements

### Requirement: Each product has its own search and share tags
La tienda SHALL emitir para cada producto, en el HTML del servidor, titulo, descripcion, URL canonica (siempre `/p/<slug>`, sin `talla`, `color` ni `ref`), `og:image` con el formato `link` de su foto principal (o la imagen de compartir de la tienda si no tiene fotos), `og:title` y `twitter:title` con el nombre y el precio, y datos estructurados `Product` con nombre, imagenes, descripcion, SKU, precio en BOB y disponibilidad. MUST NOT emitir `noindex` en paginas publicadas.

#### Scenario: Structured data
- **WHEN** un rastreador pide la pagina de un producto
- **THEN** el HTML trae un bloque JSON-LD `Product` con la oferta y la disponibilidad

#### Scenario: Hostile name in structured data
- **WHEN** el nombre del producto contiene `</script>` u otro HTML
- **THEN** el bloque JSON-LD sigue siendo valido y no se sale de su etiqueta

#### Scenario: Description fallback
- **WHEN** el producto no tiene descripcion
- **THEN** la descripcion de busqueda se arma con su nombre, categoria y precio

#### Scenario: Share title with the price
- **WHEN** WhatsApp pide `/p/sandalia-mia` de un producto «Sandalia Mia» con descripcion propia y todas sus variantes a Bs 280
- **THEN** `og:title` y `twitter:title` son «Sandalia Mia · Bs 280,00», y `<title>` sigue siendo «Sandalia Mia · <marca>»

#### Scenario: Prices that vary
- **WHEN** las variantes de un producto cuestan distinto y su precio mas bajo es Bs 305
- **THEN** `og:title` es «<nombre> · Desde Bs 305,00»
