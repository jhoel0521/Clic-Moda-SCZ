# Spec Delta

## MODIFIED Requirements

### Requirement: The shop publishes a sitemap and robots file
La tienda SHALL publicar `/sitemap.xml` con la portada, el catalogo, contacto y cada producto publicado (con su fecha de actualizacion) y `/robots.txt` que lo referencia con la URL absoluta del sitio y MUST excluir `/carrito`, `/pedido/` y `/cuenta`. El sitemap MUST NOT incluir esas paginas.

#### Scenario: Sitemap content
- **WHEN** un rastreador pide `/sitemap.xml`
- **THEN** recibe una entrada por cada producto publicado y ninguna de uno inactivo

#### Scenario: Private pages excluded
- **WHEN** un rastreador pide `/robots.txt`
- **THEN** recibe `Disallow: /carrito`, `Disallow: /pedido/` y `Disallow: /cuenta` ademas del enlace al sitemap

## ADDED Requirements

### Requirement: The product page saves the product to the list
El detalle SHALL ofrecer «Guardar en mi lista», o «Quitar de mi lista» si ya está guardado, como formulario `POST` secundario que no compite con «Agregar al carrito». Sin sesión MUST llevar a entrar, recordar el producto en una cookie corta y guardarlo al terminar de entrar. El detalle MUST preguntar a la API solo si el navegador trae la cookie de sesión.

#### Scenario: Save with a session
- **WHEN** una clienta con sesión toca «Guardar en mi lista» en `/p/sandalia-mia`
- **THEN** vuelve al mismo producto con «Quitar de mi lista» y el producto está en `/cuenta/deseos`

#### Scenario: Save without a session
- **WHEN** una visita sin sesión toca «Guardar en mi lista» y después entra
- **THEN** vuelve a `/p/sandalia-mia` y el producto está en su lista

#### Scenario: Secondary action
- **WHEN** el detalle muestra «Agregar al carrito» y «Guardar en mi lista»
- **THEN** «Agregar al carrito» es el botón principal y «Guardar en mi lista» un botón secundario, menos destacado
