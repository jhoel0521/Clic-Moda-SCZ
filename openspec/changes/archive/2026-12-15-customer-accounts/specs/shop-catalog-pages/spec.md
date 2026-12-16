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
El detalle SHALL ofrecer «Guardar en mi lista», o «Quitar de mi lista» si ya está guardado, como formulario `POST` con el mismo estilo secundario que «Consultar por WhatsApp». Sin sesión, MUST llevar a `/cuenta/entrar?volver=/p/<slug>` sin guardar nada. El detalle MUST preguntar a la API solo con la cookie de sesión y, con ella, responder `Cache-Control: private, no-store`.

#### Scenario: Save with a session
- **WHEN** una clienta con sesión toca «Guardar en mi lista» en `/p/sandalia-mia`
- **THEN** vuelve al mismo producto con «Quitar de mi lista» y el producto está en `/cuenta/deseos`

#### Scenario: Save without a session
- **WHEN** una visita sin sesión toca «Guardar en mi lista» en `/p/sandalia-mia`
- **THEN** llega a `/cuenta/entrar?volver=/p/sandalia-mia` y, después de entrar, vuelve al producto con «Guardar en mi lista»

#### Scenario: Secondary action
- **WHEN** el detalle muestra «Agregar al carrito» y «Guardar en mi lista»
- **THEN** «Agregar al carrito» es el botón principal y «Guardar en mi lista» usa el estilo de «Consultar por WhatsApp»

#### Scenario: Product page with a session
- **WHEN** se pide `/p/sandalia-mia` con la cookie de sesión
- **THEN** la respuesta trae `Cache-Control: private, no-store`; sin la cookie, la cabecera es la de siempre

#### Scenario: List full on the product page
- **WHEN** la API responde 422 al guardar
- **THEN** el detalle muestra «Tu lista llegó a 100 productos. Quita alguno para guardar otro» junto al botón
