# Goldfish Review Report

**Target:** los 12 `openspec/changes/customer-accounts/specs/*/spec.md`, leídos como un conjunto (archivos enteros)

Pasada extra, specs. Pregunta: ¿los escenarios se pueden construir y probar tal como están? ¿Algún requisito contradice a sus escenarios, a `design.md`, a `proposal.md` o a un spec vigente? ¿Los `MODIFIED` copian el requisito anterior entero?

Abreviatura: `S:<capacidad>:n` es la línea n de `specs/<capacidad>/spec.md` de este plan.

## Reviewer Status

| Reviewer | Status | Archivos leídos |
| --- | --- | --- |
| `egm-design` | completed | Enteros: los 12 specs, `design.md`, `proposal.md`, `contexto_revisores.md`, persona, estándar, los deltas de `web-order-flow` de `web-checkout`, `shop-cart`, `shop-checkout` y `shop-catalog-pages`, `openspec/specs/staff-auth`. En parte: `openspec/specs/shop-catalog-pages`, títulos de `openspec/specs/public-catalog`, partes de `web-order-flow/design.md` y `tasks.md`. No leídos: `tasks.md` del plan, `config.yaml`, `ROADMAP.md`, `AGENTS.md`, `ARCHITECTURE.md`, `.ux/`, código de la API y del panel, el paquete, los demás deltas de `web-order-flow`. |
| `egm-structural` | completed | Enteros: los 12 specs, `design.md`, `proposal.md`, `contexto_revisores.md`, estándar, persona, deltas `shop-cart` y `shop-catalog-pages` de `web-order-flow`. En parte: delta `web-checkout` (1-142) y `shop-checkout` (1-80) de `web-order-flow`, `openspec/specs/shop-catalog-pages` (105-134 y búsquedas), títulos de `openspec/specs/staff-auth`, `StoreHeader.astro` por búsqueda. No leídos: `tasks.md` del plan, `config.yaml`, `ROADMAP.md`, `AGENTS.md`, `ARCHITECTURE.md`, `.ux/`, código de la API y del panel, el paquete. |

Ninguno encontró Blocker. Los dos comprobaron que los cuatro `MODIFIED` copian entero el requisito anterior con todos sus escenarios (ver al final).

## Prioritized Findings (Blockers -> Major -> Nits)

### Redirección abierta con `volver` (`/%09/otro.sitio`) - Severity: Major
* **Reviewer Lens:** `egm-design` (M1)
* **Affected Scope:** `S:shop-account-pages:46-55`; `design.md` D14 (`return-to.ts`, línea 306); `S:shop-catalog-pages` («Save with/without a session»)
* **Discrepancy Description**: la regla «empieza con `/` y no con `//` ni `/\`» deja pasar `/<TAB>/otro.sitio`; los navegadores quitan tabuladores y saltos de línea al resolver `Location` y lo leen como `//otro.sitio`. Los escenarios solo prueban `https://otro.sitio` y `//otro.sitio`. `POST /cuenta/deseos` también usa `volver` y no está cubierto por el requisito.
* **Rationale & Recommendation**: rechazar todo valor con un carácter de control o espacio (≤ 0x20), con `\` en cualquier posición, o que no empiece con `/` o empiece con `//`. Que la regla valga para todo destino, incluido `/cuenta/deseos`. Añadir escenarios con `/%09/otro.sitio` y con `\` en medio.

### Los formularios de cuenta no rechazan otros sitios - Severity: Major
* **Reviewer Lens:** `egm-design` (M2)
* **Affected Scope:** `S:shop-account-pages` (falta el requisito); requisito vigente «Shop forms reject other sites» de `web-order-flow/specs/shop-checkout`; `design.md` línea 341
* **Discrepancy Description**: ese requisito lista solo agregar, cambiar, quitar y confirmar. El design solo protege con `checkOrigin` el `POST` de conectar Google. Quedan sin protección salir, datos, clave, guardar y quitar de la lista, entrar, crear y `nueva-clave`.
* **Rationale & Recommendation**: requisito en `shop-account-pages` (o `MODIFIED` que copie entero el de `web-order-flow`) que cubra todos los `POST` de `/cuenta/*` y `/p/*`, con el escenario «Cross-site sign-out → 403 y la sesión sigue».

### Ningún spec exige reenviar la IP de la clienta en las llamadas de cuenta - Severity: Major
* **Reviewer Lens:** `egm-design` (M3)
* **Affected Scope:** `S:shop-account-pages:133-142`; `S:customer-accounts:129`; `design.md` línea 251
* **Discrepancy Description**: el cupo de registro (20 por IP) y la entrada sin número cuentan por IP. Sin `X-Forwarded-For`, todas las clientas comparten la IP de la tienda y veinte registros bloquean a todas. El design lo dice y `check:proxy` lo comprueba, pero no hay requisito ni escenario; el de pedidos sí existe («The client IP reaches the API»).
* **Rationale & Recommendation**: requisito «The client IP reaches the account API» con el escenario de dos clientas de IP distintas y la IP tomada de la petición.

### Cambiar la contraseña rota la sesión y el spec no exige guardar la cookie nueva - Severity: Major
* **Reviewer Lens:** `egm-design` (M4)
* **Affected Scope:** `S:shop-account-pages:86-95` («Password changed»); `S:customer-accounts:102-111`
* **Discrepancy Description**: la API renueva la sesión y cierra las demás, incluida la vieja. Si `datos.astro` no copia el `Set-Cookie` nuevo a `cuenta`, la clienta queda fuera. «Sigue con su sesión» es ambiguo.
* **Rationale & Recommendation**: «la tienda MUST reemplazar la cookie `cuenta` por la nueva»; escenario: la respuesta trae `cuenta` con otro valor y `/cuenta` sigue abierta.

### La invitación promete guardar «este pedido» y el reclamo no lo cumple - Severity: Major
* **Reviewer Lens:** `egm-design` (M5)
* **Affected Scope:** `S:shop-checkout:29-34`; `S:customer-order-history:17`; `S:shop-account-pages:58`; `proposal.md` «Out of scope»
* **Discrepancy Description**: el reclamo usa solo `ultimo_pedido` (último del navegador, 7 días). En un `/pedido/<id>` más viejo, con la cookie vencida o tras dos pedidos, «este pedido» no queda guardado. El texto choca con el «Out of scope» de `proposal.md`.
* **Rationale & Recommendation**: que `volver=/pedido/<id>` reclame también ese id, o cambiar el texto a «Crea tu cuenta y guarda tus pedidos» y añadir un escenario de pedido viejo que no se reclama.

### Juntar carritos: regla que choca con «agregar» y escenario «Over the limit» no probable - Severity: Major
* **Reviewer Lens:** `egm-design` (M6), `egm-structural` (M3)
* **Affected Scope:** `S:shop-cart:27`, `S:shop-cart:33-35`; `design.md` línea 315; requisito vigente «A pair is added…» de `web-order-flow/specs/shop-cart`
* **Discrepancy Description**: la línea 27 dice «con las reglas de agregar: para un mismo SKU gana la cantidad mayor», pero agregar un SKU repetido suma 1 unidad. «Over the limit» no da números, ni orden (cuenta o cookie primero), ni texto del aviso. Con `rules: null` el design junta sin tope de pares y el requisito dice «MUST quedar fuera». Tampoco hay salida si falla guardar al entrar (el design lo acepta como riesgo).
* **Rationale & Recommendation**: «con los topes de agregar (`maxPairs` y `maxLines`)» y aparte «mismo SKU: gana la cantidad mayor»; fijar el orden (primero la cuenta); ejemplo concreto (`maxPairs` 2, cuenta con 2 de A, cookie con 1 de B → B fuera con aviso y su texto); escenarios de reglas ilegibles y de fallo al guardar.

### Un despublicado guardado cuenta para el tope y no se puede quitar - Severity: Major
* **Reviewer Lens:** `egm-structural` (M1)
* **Affected Scope:** `S:customer-wishlist:10`, `:29`, `:43`; `design.md` D11 líneas 256, 268
* **Discrepancy Description**: quitar un despublicado responde igual sin cambiar nada; el despublicado se queda guardado; el tope de 100 no dice si lo cuenta. Si lo cuenta, una clienta con 100 y alguno oculto no puede guardar más ni quitar el que no ve.
* **Rationale & Recommendation**: o el tope cuenta solo publicados (cambia `add` y `FULL` de D11), o `DELETE` borra también un no publicado. Escenario «Lista llena con un despublicado».

### Carrito guardado: carrito vacío y claves extra sin definir; vaciar el de la cuenta al confirmar sin escenario - Severity: Major
* **Reviewer Lens:** `egm-structural` (M2), `egm-design` (Nit 8)
* **Affected Scope:** `S:customer-saved-cart:10`, `:21`; `S:shop-cart:5-22`; `design.md` línea 358
* **Discrepancy Description**: «como máximo 50 líneas» no fija el mínimo, y la tienda vacía el carrito de la cuenta al confirmar, así que `PUT { lines: [] }` tiene que valer. «MUST NOT guardar precios» no dice si una clave `price` se ignora o da 422. Ningún escenario cubre que al confirmar se vacíe también el carrito de la cuenta; sin él, los pares pedidos reaparecen en otro navegador.
* **Rationale & Recommendation**: escenarios «Vaciar el carrito» (200 con `{ lines: [] }`), «Clave extra» y «Al confirmar se vacían los dos».

### `staff-auth`: «cada ruta del personal» y «cada ruta de clienta» sin definir - Severity: Major
* **Reviewer Lens:** `egm-structural` (M4), `egm-design` (Nit 12)
* **Affected Scope:** `S:staff-auth:8-14`
* **Discrepancy Description**: `POST /auth/login` y `/auth/refresh` son públicas y no dan 401 con una cookie de clienta; `signup`, `login`, `reset` y las de Google son públicas y no dan 401 con un token del Gerente. El delta está en español y el spec vigente en inglés.
* **Rationale & Recommendation**: definir: ruta del personal = sin `@Public()` ni `@CustomerRoute`; ruta de clienta que exige sesión = `@CustomerRoute()` sin `optional`; sesión opcional = `POST /public/orders` y `logout`. Mencionar `POST /customer-accounts/reset-links` como ruta del personal dentro de `accounts`.

### «Llamar a la API solo si el navegador trae la cookie» choca con entrar, crear y nueva clave - Severity: Major
* **Reviewer Lens:** `egm-structural` (M5), `egm-design` (Nit 11)
* **Affected Scope:** `S:shop-account-pages:134`
* **Discrepancy Description**: `/cuenta/entrar` pide `account-options`, y `login`, `signup` y `reset` se llaman sin cookie.
* **Rationale & Recommendation**: «MUST llamar a las rutas de clienta que exigen sesión solo si el navegador trae la cookie».

### «Quitar de mi lista» dentro de la tarjeta choca con «una sola acción por tarjeta» - Severity: Major
* **Reviewer Lens:** `egm-structural` (M6)
* **Affected Scope:** `S:shop-account-pages:108-113`; `openspec/specs/shop-catalog-pages/spec.md` líneas 152 y 189; `proposal.md` «Out of scope» (el corazón en las tarjetas)
* **Discrepancy Description**: el spec vigente dice que cada tarjeta es un solo objetivo táctil con una sola acción.
* **Rationale & Recommendation**: el botón va debajo de la tarjeta, fuera de su enlace, con 44 px y 8 px de separación, con un escenario que lo mida; o aclarar que la regla vale solo en el catálogo.

### Panel: requisitos sin escenario y hora sin zona - Severity: Major
* **Reviewer Lens:** `egm-structural` (M7), `egm-design` (Nit 12)
* **Affected Scope:** `S:admin-customer-accounts:14`, `:29-33`
* **Discrepancy Description**: «el proxy MUST reenviar solo `customer-accounts/reset-links`» sin escenario; que Gerente y Atención ven «Cuentas» sin escenario (solo el de Despacho); «Vence a las HH:MM» sin zona horaria; falta el número mal escrito.
* **Rationale & Recommendation**: escenarios «`customer-accounts/x` no se reenvía», «Gerente y Atención ven Cuentas», «número mal escrito»; fijar la hora de Bolivia.

### Lista de deseos: `GET /customer/wishlist/<slug>` y el orden sin definir - Severity: Major
* **Reviewer Lens:** `egm-structural` (M8), `egm-design` (Nit 2 y Nit 12)
* **Affected Scope:** `S:customer-wishlist:35-40`, `:42-51`, `:43`; `S:customer-order-history:32`
* **Discrepancy Description**: no dice qué responde el `GET` por `slug` con un slug inexistente, no publicado o no guardado (el design implica `saved: false`). «Del último guardado al primero» y «sin una consulta por producto» (y en el historial «sin una consulta por pedido») no tienen escenario.
* **Rationale & Recommendation**: escenarios `{ saved: false }` y del slug no publicado (elegir 404 o `false`); escenario de orden con tres productos; un escenario que cuente consultas, o pasar esa frase al design.

### Escenarios de borde que faltan - Severity: Nit
* **Reviewer Lens:** `egm-design` (Nit 1), `egm-structural` (varios Nit)
* **Affected Scope:** varios specs
* **Discrepancy Description**: faltan escenarios de:
  - contraseña corta con token válido: 422 sin gastar el enlace (`S:customer-password-recovery:39`);
  - 422 de `phone` al crear el enlace (`S:customer-password-recovery:25-29`);
  - cookie desconocida = sin sesión (`S:customer-accounts:118`);
  - estado de Google ausente o vencido (`S:customer-accounts:55`);
  - pedido con credencial del personal queda sin cuenta (`S:web-checkout:38`);
  - reclamo de pedido `STAFF`, inexistente o `orderId` inválido, y 200 si ya es de esa cuenta; `page` en 0, negativa o pasada del final (`S:customer-order-history:17-32`);
  - crear contraseña con éxito y con número usado por otra cuenta con contraseña (`S:customer-accounts:102-115`);
  - nombre o teléfono inválidos en «Mis datos» (`S:customer-accounts:91-100`);
  - cupo de registro y entrada por IP sin número (`S:customer-accounts:128-137`);
  - éxito de «Conectar Google» y paginación de 20 con `?pagina=` (`S:shop-account-pages:86-106`);
  - «cómo recuperar la contraseña» y «una sola acción principal» (`S:shop-account-pages:21-33`);
  - `Referrer-Policy` en `nueva-clave` (`S:shop-account-pages:126`).
* **Rationale & Recommendation**: añadir cada escenario; hoy quien construye tendría que inventarlos.

### Requisitos que no se pueden probar como están escritos - Severity: Nit
* **Reviewer Lens:** `egm-design` (Nit 5), `egm-structural`
* **Affected Scope:** `S:customer-accounts:29` («mismo trabajo de verificación»); `S:customer-password-recovery:32` («MUST NOT quedar en registros»); `S:shop-catalog-pages:19-31` («menos destacado»)
* **Discrepancy Description**: solo se prueba que la respuesta es igual; el registro no se mira; «menos destacado» no es medible.
* **Rationale & Recommendation**: dejar el tiempo de verificación a la prueba del puerto; limitar «registros» a «registros de la API» (el token queda en los del proxy por ir en la URL); atar «menos destacado» a la misma variante secundaria de «Consultar por WhatsApp».

### Cookie ausente o vencida: «sin sesión» frente a 401 - Severity: Nit
* **Reviewer Lens:** `egm-design` (Nit 3)
* **Affected Scope:** `S:customer-accounts:118`
* **Discrepancy Description**: parece chocar con «`GET /customer/orders` sin sesión → 401».
* **Rationale & Recommendation**: «en rutas de sesión opcional, como sin sesión; en las obligatorias, 401».

### Cuenta de Google sin nombre - Severity: Nit
* **Reviewer Lens:** `egm-design` (Nit 4), `egm-structural`
* **Affected Scope:** `S:customer-accounts:40`; `S:shop-account-pages:80`; `S:shop-checkout:6`, `:16-18`; `S:admin-customer-accounts` (mensaje «Hola <nombre>»)
* **Discrepancy Description**: el nombre puede quedar nulo (D7) y no se dice qué ve la clienta, qué lleva el formulario ni qué dice el mensaje del enlace. «Form with the account data» junta dos comprobaciones.
* **Rationale & Recommendation**: regla y escenario para la cuenta sin nombre (saludo sin nombre, formulario vacío, mensaje sin nombre); separar el escenario en dos.

### `SHOP_PUBLIC_URL` por defecto y `WEB_ORDER_ACCOUNT_LIMIT` sin escenario de arranque - Severity: Nit
* **Reviewer Lens:** `egm-design` (Nit 6), `egm-structural`
* **Affected Scope:** `S:customer-accounts:139-148`; `S:web-checkout:27`
* **Discrepancy Description**: olvidar `SHOP_PUBLIC_URL` en producción da enlaces de recuperación a `localhost` sin error. `WEB_ORDER_ACCOUNT_LIMIT` no está en el requisito de configuración ni tiene escenario de rango. «MUST tener un valor por defecto» no aplica a `GOOGLE_CLIENT_*`.
* **Rationale & Recommendation**: considerar exigir `SHOP_PUBLIC_URL` fuera de desarrollo; sumar `WEB_ORDER_ACCOUNT_LIMIT` con su escenario; excluir las de Google de la frase.

### Detalle con sesión: cabecera y respuestas de la API sin escenario - Severity: Nit
* **Reviewer Lens:** `egm-design` (Nit 7), `egm-structural`
* **Affected Scope:** `S:shop-catalog-pages:18-32`
* **Discrepancy Description**: el design pide `Cache-Control: private, no-store` con sesión y respuesta igual sin cookie; el spec no lo dice. Falta qué ve la clienta con un 422 (lista llena) o un 404.
* **Rationale & Recommendation**: escenarios de la cabecera, «sin cookie no llama a la API», y de 422 y 404.

### Paréntesis de claves del historial incompleto - Severity: Nit
* **Reviewer Lens:** `egm-design` (Nit 9), `egm-structural`
* **Affected Scope:** `S:customer-order-history:32`
* **Discrepancy Description**: omite `id` y `createdAt`, que la tienda necesita y que la vista pública trae.
* **Rationale & Recommendation**: completarlo o quitarlo.

### Requisitos duplicados entre recuperación y páginas - Severity: Nit
* **Reviewer Lens:** `egm-design` (Nit 10), `egm-structural`
* **Affected Scope:** `S:customer-password-recovery:53-58`; `S:shop-account-pages:115-124`
* **Discrepancy Description**: «Opening the link does not spend it» y «The new password page uses the link once» dicen lo mismo, y el primero prueba la tienda, no la API.
* **Rationale & Recommendation**: dejar uno solo.

### `ultimo_pedido` sobrevive al cierre de sesión en un teléfono compartido - Severity: Nit
* **Reviewer Lens:** `egm-design` (Nit 12), `egm-structural`
* **Affected Scope:** `S:customer-order-history:16-17`; `design.md` «Risks / Trade-offs»
* **Discrepancy Description**: la segunda persona que crea su cuenta reclama el último pedido sin cuenta de la primera. Choca con el Purpose («sin traer pedidos ajenos») y el design no lo nombra.
* **Rationale & Recommendation**: nombrarlo como riesgo aceptado, o borrar `ultimo_pedido` al salir.

### Detalles menores de redacción - Severity: Nit
* **Reviewer Lens:** `egm-design` (Nit 12), `egm-structural`
* **Affected Scope:** `S:customer-saved-cart:5`; `S:customer-accounts:58`, `:129`; `S:web-checkout:37-50`; `S:shop-account-pages:87`
* **Discrepancy Description**:
  - «los mismos límites que el carrito de la tienda» es falso: la API fija 50 y 50, la tienda aplica `maxPairs` y `maxLines`.
  - «responde con error» debería decir 400.
  - el spec cuenta «intentos» de entrar y el design «intentos fallidos».
  - en `web-checkout`, «La respuesta MUST NOT cambiar de forma» no tiene escenario, y «sin sesión… queda sin cuenta» se puede leer como desenlazar.
  - «Mis datos» no dice que el WhatsApp se normaliza como en `/cuenta/crear`.
* **Rationale & Recommendation**: «la misma forma»; «400»; unificar «intentos»; «un pedido nuevo» y un escenario de repetición sin sesión de un pedido que ya es de una cuenta; nombrar la normalización.

### Los `MODIFIED` dependen de archivar `web-order-flow` - Severity: Nit
* **Reviewer Lens:** `egm-structural`
* **Affected Scope:** `S:web-checkout`, `S:shop-cart`, `S:shop-checkout`, `S:shop-catalog-pages`
* **Discrepancy Description**: los cuatro apuntan a requisitos que viven solo en el delta de `web-order-flow`; en `openspec/specs/` el de `shop-catalog-pages` es la versión vieja y los otros tres no existen. El Purpose y el título «The shop places an order without a session» quedan viejos.
* **Rationale & Recommendation**: anotarlo en la tarea de cierre o de archivado.

## Comprobación de los `MODIFIED`

- `web-checkout`, «Web orders have their own limit per IP»: copia el requisito de `web-order-flow` con sus 3 escenarios y suma uno. Correcto.
- `shop-cart`, «The cart lives in its own cookie»: copia el original con sus 2 escenarios y suma 2. Correcto.
- `shop-checkout`, «The order is confirmed from the cart»: copia el original con sus 2 escenarios y suma 1. Correcto.
- `shop-catalog-pages`, «The shop publishes a sitemap and robots file»: copia la versión de `web-order-flow` con sus 2 escenarios. Correcto.
- Las demás capacidades son `ADDED` y no chocan con nombres existentes. Sin contradicciones de números ni rutas con `proposal.md` y `design.md` (30 días, límites 10/20/10, 3600 s, mensajes, 100 productos, 50 líneas, 20 por página, códigos de Google).
