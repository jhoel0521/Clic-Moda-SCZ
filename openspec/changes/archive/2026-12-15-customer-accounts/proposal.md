# Proposal

## Why

El 2026-12-08 el dueño pidió las cuentas de clienta: «para tener mi cuenta, historial de compra, lista de deseo y guardar mi carrito». El mismo día decidió que el límite por IP de los pedidos web vale solo para quien compra sin cuenta, y fijó el modelo:

- el correo identifica la cuenta;
- se entra con correo y contraseña, o con Google, y las dos formas llevan a la misma cuenta;
- el WhatsApp va en el perfil y lo valida a mano el equipo, porque validarlo por mensaje necesita el canal oficial, que todavía no existe.

Comprar sin cuenta sigue permitido (decisión del 2026-12-02), y la cuenta creada después de comprar conserva ese pedido.

Este change se aplica **después** de `web-order-flow`, cuando ese change ya esté aplicado y archivado y sus specs estén en `openspec/specs/`. Usa sus piezas tal como las describe su design; la lista está en el Anexo A del design.

## What Changes

- **Cuenta de clienta.** Contexto nuevo `accounts` en la API, separado del personal (`identity`) y del registro por teléfono que usan los pedidos (`customers`).
  - Registro en dos pasos: correo y contraseña (o Google) crean la cuenta; después «Completa tu perfil» pide nombre y WhatsApp. Comprar no lo exige.
  - Correo repetido al registrarse: «Ese correo ya tiene cuenta. Entra con tu contraseña o con Google».
  - Google trae el correo verificado. Si ese correo era de una cuenta creada con contraseña, Google gana: la cuenta queda con Google, sin contraseña ni WhatsApp, y conserva carrito, lista y pedidos.
  - La sesión va en una cookie del lado del servidor, dura 30 días y se cierra al salir.
- **WhatsApp validado a mano.** En el panel, Gerente y Atención validan el número cuando la clienta les escribe desde él. Un número validado es de una sola cuenta, y al validarlo la cuenta recibe los pedidos web sin cuenta hechos con ese número.
- **Google apagado por configuración.** Mientras el dueño no cargue las credenciales, su ruta responde 404 y la tienda no muestra el botón. En las pruebas, un emisor de prueba local ocupa su lugar.
- **Separación del personal.** Una sesión de clienta no abre ninguna ruta del personal, tampoco `GET /auth/me`, y un token del personal no sirve en las rutas de clienta.
- **Enlace de contraseña desde el panel.** Quien olvida su contraseña escribe a la tienda. El equipo crea un enlace de un solo uso, de 60 minutos, y lo manda al WhatsApp de la cuenta. Usarlo pone la contraseña y cierra las sesiones; no quita el Google.
- **Historial de compras.** El pedido hecho con la sesión abierta nace en la cuenta. Al entrar, la tienda reclama el último pedido de ese navegador (`ultimo_pedido`). Los pedidos del número validado llegan al validar.
- **Límites.** El pedido con sesión no cuenta por IP: cuenta por cuenta. Una cuenta aparta como máximo los mismos pares que un teléfono. Entrar con contraseña se limita por correo y por IP.
- **Lista de deseos** (hasta 100 productos publicados) y **carrito guardado**, que sigue a la clienta entre navegadores.
- **Privacidad.** Página `/privacidad`, enlazada desde el pie, desde crear la cuenta y desde la pantalla de permiso de Google. El Gerente borra una cuenta cuando ella lo pide.
- **Tienda.** Icono «Cuenta» en la cabecera; páginas `/cuenta/entrar`, `/cuenta/crear`, `/cuenta/perfil`, `/cuenta`, `/cuenta/datos`, `/cuenta/pedidos`, `/cuenta/deseos` y `/cuenta/nueva-clave`; invitación «Crea tu cuenta y guarda tus pedidos» en `/carrito` y `/pedido/<id>`; todo sin JavaScript.
- **Panel.** Pantalla «Cuentas» (`/cuentas`) para Gerente y Atención: buscar por correo o WhatsApp, validar el WhatsApp, crear el enlace y, solo el Gerente, borrar la cuenta. Muestra cuántas cuentas se crean.

## Capabilities

### New Capabilities
- `customer-accounts`: la cuenta y su sesión.
  - Registro con correo y contraseña, entrada con contraseña o con Google, y cómo Google encuentra la cuenta.
  - Perfil, contraseña, sesión de 30 días, límites y configuración.
  - Las rutas del personal para buscar, validar el WhatsApp y borrar.
- `customer-password-recovery`: el enlace de un solo uso que crea el personal y lo que hace usarlo.
- `customer-order-history`: los pedidos de la cuenta: con sesión, el reclamo del último pedido, los del número validado y la lista sin datos personales.
- `customer-wishlist`: guardar, quitar, consultar y listar productos de la lista.
- `customer-saved-cart`: el carrito de la cuenta y su forma.
- `shop-account-pages`: las páginas de cuenta de la tienda, el perfil, la vuelta a `volver`, la cookie de sesión, la IP de la clienta, la protección de origen, los errores, las reglas táctiles y `/privacidad`.
- `admin-customer-accounts`: la pantalla «Cuentas» del panel, su lugar en el menú, sus permisos y el proxy.

### Modified Capabilities
- `staff-auth`: una credencial de clienta no abre rutas del personal, y una del personal no abre rutas de clienta.
- `web-checkout`: `POST /public/orders` acepta una sesión de clienta opcional. El límite por IP y el cupo «sin IP» valen solo sin sesión, hay un límite por cuenta, un tope de pares por cuenta y el pedido con sesión nace en la cuenta.
- `shop-cart`: con sesión, el carrito vive en la cuenta y la cookie es una copia; al entrar se juntan.
- `shop-checkout`: con sesión, el formulario llega con los datos de la cuenta; sin sesión, la tienda invita a crear la cuenta; el tope por cuenta tiene su texto.
- `shop-catalog-pages`: `robots.txt` excluye `/cuenta` y el detalle suma «Guardar en mi lista».

## Impact

- **API (`services/api`):** contexto nuevo `accounts`.
  - Tablas `customer_accounts`, `customer_sessions`, `customer_oidc_logins`, `customer_password_resets`, `customer_wishlist_items` y `customer_carts`, y la columna `orders.account_id`, en una migración.
  - Almacenes `sessions` y `oidcStates` del paquete `@nestjs/authentication`, con su suite de contrato.
  - La configuración raíz del paquete pasa a un módulo de composición.
  - `orders`: sesión opcional en `POST /public/orders`, tope de pares por cuenta, reclamo, enlace por número validado y lista de pedidos de la cuenta.
  - `catalog`: `PublishedProduct` suma `id`, el lector suma `listByIds` y dos casos de uso para la lista.
  - Throttlers `customer-auth`, `customer-login` y `web-order-account`.
- **Tienda (`apps/shop`):** cliente de servidor para `/customer/*`, páginas `/cuenta/*` y `/privacidad`, icono «Cuenta», carrito con sesión, formulario con datos de la cuenta, invitación, la lista en el detalle, `robots.txt` y `check:proxy` ampliado.
- **Panel (`apps/admin`):** página `/cuentas`, permisos `accounts:manage` y `accounts:delete`, menú y rutas del proxy.
- **Datos:** `docs/database.dbml` suma las tablas nuevas y `orders.account_id`.
- **Configuración:** variables nuevas de la API (design, D15). Las credenciales de Google las registra el dueño y van solo en `.env`.
- **Fase del roadmap:** tercer change de «Etapa 1. La línea de venta con personas», después de `web-order-flow` y `paid-order-hold` y antes de `order-delivery`. La última tarea solo marca el avance de este plan.
- **Change estacionado:** reemplaza al `customer-accounts` de la rama `parked/customer-accounts` (2026-12-01). Se conserva Google por el paquete, la sesión en cookie del lado del servidor, la separación del personal probada recorriendo las rutas y la tienda como único punto que alcanza el navegador. Ya no vale su contexto `customers` (hoy es el registro por teléfono de los pedidos) ni el perfil con apodo, TikTok y la regla de «poco stock».

## Supuestos

| Supuesto | Alternativa |
|---|---|
| El correo identifica la cuenta y no se verifica con un mensaje; solo Google lo verifica. | El WhatsApp como identificador: sin verificarlo, quien registra primero un número ajeno bloquea a su dueña. |
| El WhatsApp lo valida a mano el equipo cuando la clienta le escribe. | Validarlo con un código por WhatsApp: necesita el canal oficial (etapa 2). |
| Quien olvida la contraseña escribe a la tienda, y el equipo crea el enlace en el panel. | Recuperar por correo: la tienda no manda correos. |
| Google queda apagado hasta que el dueño cargue las credenciales. | Activarlo con credenciales de prueba a nombre de otra persona. |
| La lista guarda productos, hasta 100 publicados, y se marca desde el detalle. | Guardar tallas, o marcar desde las tarjetas del catálogo, que tienen un solo objetivo táctil. |
| Con sesión, el pedido cuenta por cuenta y la cuenta aparta como máximo los pares de un teléfono. | Sin límite para la cuenta: crear cuentas sería una forma de saltarse el de IP. |
| La sesión dura 30 días desde que se abre. | Una sesión que se alarga con el uso, que en un teléfono prestado quedaría abierta. |

## Out of scope

- Registrarse por WhatsApp y validar el número sin una persona: etapa 2 de las cuentas, con `whatsapp-channel`.
- Verificar el correo con un mensaje, TikTok, enlaces mágicos y segundo factor.
- Sumar Google a una cuenta desde «Mis datos», crear una contraseña desde la tienda en una cuenta de Google y cambiar el correo.
- Unir dos cuentas en una.
- Borrar la cuenta desde la tienda: la clienta lo pide por WhatsApp.
- Borrar las cuentas sin uso y los datos de los pedidos que nunca se pagaron: `privacy-retention`.
- Direcciones guardadas, avisos de precio o de reposición, reseñas y puntos.
- El corazón en las tarjetas del catálogo.
- La regla «con poco stock hace falta cuenta» del change estacionado.
