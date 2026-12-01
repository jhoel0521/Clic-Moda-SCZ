# Proposal

## Why

Comprar y reservar con mucho stock sigue siendo anónimo, pero cuando quedan pocos pares el cliente debe tener cuenta: así el equipo puede contactarlo y, si no responde, anular el pedido y devolver el stock. Sin cuentas, cualquiera puede agotar las prendas escasas reservando de forma anónima. Este change entrega solo la cuenta: entrar con Google o con TikTok y completar un perfil mínimo (apodo y WhatsApp). La regla de «poco stock» y las reservas van en un change aparte.

## What Changes

- Una **cuenta de cliente** separada del personal, creada al entrar con Google o con TikTok. La identidad se enlaza por (proveedor, id del proveedor), nunca por correo (TikTok no entrega correo y no se pide uno).
- **Perfil mínimo**: apodo y número de WhatsApp (sin verificar con código). La dirección de entrega se pide después, al coordinar un envío, y no es parte de este change.
- Un indicador público para otros contextos: «esta cuenta tiene el perfil completo, sí o no» (lo usará el change de reservas).
- En la tienda: pantalla de entrada («Entrar con Google», «Entrar con TikTok»), pantalla de perfil y un acceso a la cuenta en la cabecera. Las páginas del catálogo no cambian ni varían por sesión.
- **Google primero.** TikTok queda **apagado por configuración** hasta que exista la app aprobada de TikTok for Developers; el código queda listo detrás de un puerto.
- La sesión del cliente **no sirve** en ninguna ruta del personal, y la del personal no sirve como cliente.
- Corregir la rebanada 3 del `ROADMAP.md` (ya no depende del correo ni del issue #1) como tarea del change.

## Capabilities

### New Capabilities
- `customer-accounts`: entrar con Google o TikTok, sesión de cliente, enlace por (proveedor, id), separación total del personal.
- `customer-profile`: apodo y WhatsApp de la cuenta, perfil completo o incompleto, y lectura de ese estado desde otros contextos.
- `shop-account-pages`: pantallas de la tienda para entrar, completar el perfil y salir, con su lugar en la navegación.

### Modified Capabilities
- `staff-auth`: una credencial de cliente MUST NOT ser aceptada por ninguna ruta del personal, incluidas las que solo exigen estar autenticado.

## Impact

- **API (`services/api`)**: contexto nuevo `customers` (domain, application, infrastructure) con tablas de clientes e identidades externas y el almacén persistente que el paquete `@nestjs/authentication` exige en producción (estado de OIDC y sesiones). Migraciones. El contexto `identity` (personal) solo cambia para rechazar credenciales de cliente.
- **Tienda (`apps/shop`)**: rutas de entrada, callback, perfil y cierre de sesión; middleware con la sesión; el navegador solo habla con la tienda, que reenvía a la API.
- **Admin**: sin cambios.
- **Configuración y secretos**: credenciales de Google (y luego TikTok) solo en `.env`, nunca en el repositorio.
- **Dependencias externas**: una app de Google (OAuth) registrada, a nombre de quien decida el usuario y con el dominio de la tienda; TikTok exige redirección HTTPS y revisión de la app.
- **Fase del roadmap**: Rebanada 3 (identidad de cuentas), recortada a login social y perfil mínimo; el correo con contraseña, los enlaces mágicos y la unión de cuentas por correo salen del alcance.

## Out of scope

- Reservas, carrito, regla de «poco stock», topes por cuenta y bloqueo por no responder (change `reservations-cart`).
- Favoritos y su unión al iniciar sesión, historial de pedidos, avisos y notificaciones.
- Correo con contraseña, recuperación de cuenta, enlaces mágicos y verificación de correo (issue #1).
- Unir en una sola cuenta las identidades de Google y de TikTok de la misma persona.
- Verificar el WhatsApp con un código.
- Dirección de entrega y notas de venta.
