# Proposal

## Why

El 2026-12-08 el dueño decidió que el límite por IP de los pedidos web vale solo para quien compra sin cuenta y que la tienda tiene que animar a crear una. El mismo día pidió las cuentas ya: «para tener mi cuenta, historial de compra, lista de deseo y guardar mi carrito». Eligió dos formas de entrar, número de WhatsApp con contraseña y Google. No eligió el código por WhatsApp, porque necesita el canal oficial, que todavía no está construido. Comprar sin cuenta sigue permitido (decisión del 2026-12-02), y la cuenta creada después de comprar conserva ese pedido.

Este change se aplica **después** de `web-order-flow`, cuando ese change ya esté aplicado y archivado y sus specs estén en `openspec/specs/`. Usa sus piezas tal como las describe su design: el carrito en cookie, `/carrito`, `/pedido/<id>`, `POST /public/orders`, `WebOrderThrottlerGuard`, la cookie `ultimo_pedido`, `testLocals`, `setCookies` y `check:proxy`.

## What Changes

- **Cuenta de clienta.** Contexto nuevo `accounts` en la API, separado del personal (`identity`) y del registro por teléfono que usan los pedidos (`customers`).
  - Se entra con número de WhatsApp y contraseña, o con Google.
  - La sesión va en una cookie del lado del servidor, dura 30 días y se cierra al salir.
  - El número **no se verifica**, porque no hay canal de WhatsApp. Por eso la cuenta no se enlaza a los pedidos de ese número.
- **Google apagado por configuración.** Mientras el dueño no cargue las credenciales, su ruta responde 404 y la tienda no muestra el botón. En las pruebas, un emisor de prueba local ocupa su lugar.
- **Separación del personal.** Una sesión de clienta no abre ninguna ruta del personal, tampoco `GET /auth/me`, y un token del personal no sirve en las rutas de clienta. Una e2e lo comprueba recorriendo la tabla de rutas.
- **Mis datos.** Nombre y WhatsApp, cambiar o crear la contraseña, conectar Google y cerrar sesión.
- **Recuperar la contraseña desde el panel.** Quien la olvida escribe a la tienda. El equipo crea en el panel un enlace de un solo uso, que dura 60 minutos, y se lo manda por WhatsApp. Usarlo:
  - pone la contraseña nueva,
  - quita los Google enlazados,
  - cierra todas las sesiones.
- **Historial de compras.** El pedido hecho con la sesión abierta queda en la cuenta. Al entrar o registrarse, la tienda también reclama el último pedido de ese navegador (`ultimo_pedido`). La clienta ve sus pedidos, del más nuevo al más viejo, con la misma vista pública del pedido, sin datos personales.
- **Límite del pedido con sesión.** El pedido con sesión no cuenta para el límite por IP. Tiene un límite propio por cuenta: 10 en 10 minutos.
- **Lista de deseos.** Guarda productos, no tallas, hasta 100 por cuenta. Se marca desde el detalle con «Guardar en mi lista», que no compite con «Agregar al carrito». Se ve en `/cuenta/deseos` con las tarjetas del catálogo, y un producto despublicado no sale, pero tampoco se borra.
- **Carrito guardado.** Con sesión, la verdad es el carrito de la cuenta y la cookie queda como copia para la insignia. Al entrar se juntan los dos carritos con las reglas de siempre, y al cerrar sesión se borra la cookie.
- **Tienda.**
  - **Acceso en la cabecera:** un icono «Cuenta» de 44 px. En el teléfono, la cabecera queda con logo, lupa y cuenta.
  - **Páginas privadas:** `/cuenta/entrar`, `/cuenta/crear`, `/cuenta`, `/cuenta/datos`, `/cuenta/pedidos`, `/cuenta/deseos` y `/cuenta/nueva-clave`.
  - **Invitación sin exigir:** `/carrito` y `/pedido/<id>` invitan a crear la cuenta.
  - **Formulario con datos de la cuenta:** con sesión, el formulario de confirmar llega con el nombre y el WhatsApp de la cuenta.
  - **Sin JavaScript:** todo funciona igual.
- **Panel.** Pantalla mínima «Cuentas» (`/cuentas`) para Gerente y Atención: número, «Crear enlace», «Copiar» y «Enviar por WhatsApp».

## Capabilities

### New Capabilities
- `customer-accounts`: cubre la cuenta de clienta y su sesión.
  - Registro con número y contraseña, y entrada con número o con Google.
  - Sesión de 30 días.
  - «Mis datos», contraseña y conectar Google.
  - Límites de entrada y de registro, y lo que se guarda del proveedor.
- `customer-password-recovery`: el enlace de un solo uso que crea el personal y lo que hace usarlo.
- `customer-order-history`: cubre los pedidos de la cuenta.
  - El enlace del pedido hecho con sesión.
  - El reclamo del último pedido del navegador.
  - La lista paginada sin datos personales.
- `customer-wishlist`: guardar, quitar, consultar y listar productos de la lista.
- `customer-saved-cart`: el carrito de la cuenta, su forma y sus límites.
- `shop-account-pages`: cubre las páginas de cuenta de la tienda.
  - Entrar, crear la cuenta, Google, inicio de la cuenta, datos, pedidos, lista y contraseña nueva.
  - El regreso a `volver` y lo que pasa al terminar de entrar.
  - Privacidad y reglas táctiles.
- `admin-customer-accounts`: la pantalla «Cuentas» del panel, su lugar en el menú y sus permisos.

### Modified Capabilities
- `staff-auth`: una credencial de clienta no abre rutas del personal, y una del personal no abre rutas de clienta.
- `web-checkout`: `POST /public/orders` acepta una sesión de clienta opcional. El límite por IP vale solo sin sesión, hay un límite por cuenta, y el pedido con sesión queda enlazado a la cuenta.
- `shop-cart`: con sesión, el carrito vive en la cuenta y la cookie es una copia.
- `shop-checkout`: con sesión, el formulario llega con los datos de la cuenta; sin sesión, `/carrito` y `/pedido/<id>` invitan a crear la cuenta.
- `shop-catalog-pages`: `robots.txt` excluye `/cuenta` y el detalle suma «Guardar en mi lista». El acceso «Cuenta» de la cabecera está en la capacidad nueva `shop-account-pages`.

## Impact

- **API (`services/api`):** contexto nuevo `accounts` (domain, application, infrastructure).
  - Tablas `customer_accounts`, `customer_identities`, `customer_sessions`, `customer_oidc_logins`, `customer_password_resets`, `customer_wishlist_items` y `customer_carts`, y la columna `orders.account_id`.
  - Almacenes `sessions` y `oidcStates` del paquete `@nestjs/authentication`, con su suite de contrato.
  - Proveedor de sesión de clienta con una clase base en `shared`.
  - La configuración raíz del paquete pasa a un módulo de composición que junta la del personal y la de clientas.
  - `orders` acepta la sesión opcional en `POST /public/orders`, enlaza el pedido a la cuenta, lista los pedidos de la cuenta y deja reclamar uno.
  - `catalog` suma dos lecturas públicas para la lista: resolver un `slug` publicado y las tarjetas por id.
  - Throttlers nuevos `customer-login`, `customer-signup` y `web-order-account`.
- **Tienda (`apps/shop`):**
  - Cliente de servidor para `/customer/*`, páginas `/cuenta/*` e icono «Cuenta» en la cabecera.
  - Carrito con sesión, formulario de confirmar con datos de la cuenta, invitaciones y acción de la lista en el detalle.
  - `robots.txt` y `check:proxy` ampliado.
- **Panel (`apps/admin`):** página `/cuentas`, permiso `accounts:reset`, menú y ruta del proxy.
- **Datos:** `docs/database.dbml` suma las tablas nuevas y `orders.account_id`.
- **Configuración:** variables nuevas de la API (design, D13). Las credenciales de Google las registra el dueño y van solo en `.env`.
- **Fase del roadmap:** las cuentas vuelven por decisión del dueño del 2026-12-08.
  - `openspec/ROADMAP.md` las había sacado: «Qué pasó con el plan anterior», rebanada 3.
  - El roadmap también lista «Cuentas con Google o TikTok» y «favoritos» en «Fuera de alcance».
  - La última tarea de este change pone el roadmap al día.
- **Change estacionado:** reemplaza al `customer-accounts` de la rama `parked/customer-accounts` (2026-12-01). De ese change se conserva:
  - Google por el paquete y la sesión en cookie del lado del servidor.
  - La separación del personal probada recorriendo las rutas.
  - La tienda como único punto que alcanza el navegador, y las páginas privadas.

  Ya no vale:
  - Su contexto `customers`: hoy ese nombre es el registro por teléfono de los pedidos.
  - El perfil con apodo, TikTok y la regla de «poco stock».

## Supuestos

| Supuesto | Alternativa |
|---|---|
| El WhatsApp de la cuenta no se verifica. Por eso el historial trae los pedidos hechos con la sesión abierta y el último pedido de ese navegador, no todos los del número. | Verificar el número con un código por WhatsApp y traer todos sus pedidos; necesita el canal oficial. |
| Quien olvida la contraseña escribe a la tienda, y el equipo crea el enlace en el panel. | Recuperar por correo o por código de WhatsApp: no se pide correo y el canal no existe. |
| Google queda apagado hasta que el dueño cargue las credenciales. | Activarlo con credenciales de prueba del equipo, a nombre de otra persona. |
| La lista guarda productos, hasta 100, y se marca desde el detalle. | Guardar tallas, o marcar desde las tarjetas del catálogo, que hoy tienen un solo objetivo táctil. |
| Con sesión, el pedido no cuenta por IP y tiene un límite por cuenta de 10 en 10 minutos. | Sin límite para la cuenta: crear cuentas sería una forma de saltarse el de IP. |
| Entrar una vez con número y otra con Google sin haberlo conectado da dos cuentas, que no se unen. | Unir por correo o por número, que exige verificarlos. |
| La sesión dura 30 días. | Una sesión más corta, que obliga a entrar más seguido en el teléfono propio. |

## Out of scope

- Código por WhatsApp para entrar o para verificar el número, y traer todos los pedidos viejos del número. Llegan cuando exista el canal (`whatsapp-channel`).
- TikTok, correo, enlaces mágicos y segundo factor.
- Unir dos cuentas en una.
- Borrar la cuenta desde la tienda. Queda como pregunta abierta: cómo se atiende un pedido de borrado antes de abrir al público.
- Direcciones guardadas, avisos de precio o de reposición, reseñas y puntos.
- El corazón en las tarjetas del catálogo: la tarjeta tiene un solo objetivo táctil.
- La regla «con poco stock hace falta cuenta» del change estacionado.
- Reclamar pedidos más viejos que el último del navegador: no hay botón para eso.
