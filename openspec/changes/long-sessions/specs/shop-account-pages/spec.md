# Spec Delta

## MODIFIED Requirements

### Requirement: The shop forwards the session with its own cookie
La tienda SHALL guardar la sesión de la API en una cookie propia `httpOnly`, `sameSite=lax`, ruta `/` y `secure` en `https`, con 400 días de duración, el máximo que aceptan los navegadores, y copiar cada cookie de sesión que reciba en cualquier llamada de cuenta. El navegador MUST NOT hablar con la API. Las rutas que exigen sesión MUST llamarse solo si el navegador trae la cookie.

#### Scenario: Cookie attributes behind the proxy
- **WHEN** la clienta entra en el sitio `https` detrás del proxy
- **THEN** la cookie de sesión de la tienda es `HttpOnly`, `SameSite=Lax`, `Secure`, `Path=/` y dura 400 días

#### Scenario: Catalog without a cookie
- **WHEN** una visita sin cookie de sesión abre el catálogo y el detalle
- **THEN** la tienda no llama a ninguna ruta `/customer/` de la API

## ADDED Requirements

### Requirement: Using the shop renews the session cookie
Con la cookie de sesión presente, cada visita a `/cuenta/*`, `/carrito`, `/pedido/*` y `/p/<slug>` SHALL renovar sus 400 días. Cuándo vence la sesión lo decide la API. Una respuesta que borra o cambia la cookie MUST NOT renovar la anterior. El catálogo y la portada MUST NOT renovarla, porque su respuesta no varía según la sesión.

#### Scenario: Cookie renewed by a visit
- **WHEN** la clienta con sesión abre `/cuenta/pedidos` 5 meses después de entrar
- **THEN** ve sus pedidos y su cookie vuelve a durar 400 días

#### Scenario: Cookie removed by the same visit
- **WHEN** la clienta cierra sesión, o la API responde 401 al abrir `/cuenta`
- **THEN** la respuesta borra la cookie y no la renueva

#### Scenario: Catalog with a session
- **WHEN** la clienta con sesión abre `/catalogo`
- **THEN** la respuesta no trae ninguna cookie de sesión

### Requirement: My data can sign out every device
`/cuenta/datos` SHALL ofrecer «Cerrar sesión en todos mis equipos» como acción secundaria, también a quien entra con Google. Al confirmarlo la API, la tienda MUST borrar las mismas cookies que «Cerrar sesión» y llevar a la portada. Si no puede confirmarse, MUST conservar las cookies y decir «No pudimos cerrar tus sesiones. Intenta de nuevo.»

#### Scenario: Signed out of two phones
- **WHEN** la clienta con sesión en dos teléfonos toca «Cerrar sesión en todos mis equipos» en uno
- **THEN** llega a `/` sin sesión y, en el otro, `/cuenta` la lleva a entrar

#### Scenario: API down while signing out everywhere
- **WHEN** toca ese botón y la API no responde
- **THEN** vuelve a `/cuenta/datos` con ese mensaje y su sesión sigue abierta

#### Scenario: Cross-site sign-out everywhere
- **WHEN** otro sitio envía ese formulario con `Sec-Fetch-Site: cross-site`
- **THEN** recibe 403 y ninguna sesión se cierra

### Requirement: The privacy page says the session stays open
`/privacidad` SHALL decir que la sesión queda abierta en ese navegador hasta que la clienta la cierre, que en un teléfono prestado debe tocar «Cerrar sesión» y dónde cerrarla en todos sus equipos. El plazo para borrar una cuenta MUST contarse ahí desde que se dejó de usar.

#### Scenario: Reading about the session
- **WHEN** una visita abre `/privacidad`
- **THEN** lee cuánto queda abierta la sesión, qué hacer en un teléfono prestado y cómo cerrarla en todos sus equipos
