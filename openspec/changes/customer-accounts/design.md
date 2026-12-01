# Design

## Context

Estado verificado en el codigo y en la documentacion:

- `identity` (API) solo conoce al **personal**: la tabla `users` exige `email` unico y no nulo, los roles viven en `user_roles` y `StaffJwtAuth` rechaza al usuario que no tenga roles. El diseno de `platform-foundation` (D5, D12) dejo `users` preparado para varias identidades y anuncio que las 6 tablas restantes del almacen de `@nestjs/authentication` (`sessions`, `oidc_logins`, entre otras) llegarian con este change.
- `@nestjs/authentication` ya trae `OidcService` (rutas `login` y `callback` propias), el preset `google()`, proveedores `oauth2` genericos (con `profile()` para armar el perfil), sesion por cookie (`SessionCookieProvider`), `@Authenticate({ providers })` para limitar una ruta a ciertos proveedores y `OidcAccountResolver`, que la aplicacion implementa para decir a que usuario local corresponde una identidad externa. Con `allowInMemoryStorage: false`, el estado de OIDC y las sesiones exigen un almacen persistente.
- TikTok Login Kit es OAuth 2.0 (no OIDC): la autorizacion es `https://www.tiktok.com/v2/auth/authorize/` con `client_key` (no `client_id`) y exige una `redirect_uri` HTTPS registrada. TikTok no entrega correo ni telefono (`platform-foundation` D12). **No se leyeron** sus endpoints de token y de usuario ni su proceso de revision.
- La tienda (Astro SSR) es el unico punto que el navegador alcanza: llama a la API desde el servidor (`api-server.ts`) y no pone cabeceras de cache publicas en las paginas del catalogo. Su `middleware.ts` ya maneja una cookie de sesion (`ref`).
- La configuracion de la tienda ya valida el WhatsApp (`^[1-9]\d{9,14}$`) y lo formatea (`displayWhatsapp`).
- `.ux/` ya declara Hick y Fitts como reglas bloqueantes; la cabecera de la tienda tiene logo y, desde `md`, un boton de WhatsApp, sin menu.

## Goals / Non-Goals

**Goals:** una cuenta de cliente creada al entrar con Google o TikTok, con un perfil minimo (apodo y WhatsApp) y un si/no de "perfil completo" que otros contextos puedan consultar.

**Non-Goals:** reservas y la regla de poco stock (`reservations-cart`), favoritos, historial de pedidos, correo con contrasena, enlaces magicos, unir identidades, verificar el WhatsApp y la direccion de entrega.

## Decisions

**D1. Contexto nuevo `customers`, separado de `identity`.** Ubicacion segun `ARCHITECTURE.md`:
- **domain**: entidad `Customer` (id, apodo, WhatsApp opcional, fechas) y entidad `ExternalIdentity` (cliente, proveedor, id del proveedor, nombre publico); objetos de valor `CustomerId`, `Nickname` (2 a 40), `WhatsappNumber` (normaliza espacios, guiones, parentesis y `+`; mismo formato que `settings`), `ProviderName` y `ProviderSubject`; puertos de repositorio `CustomersRepository` y `ExternalIdentitiesRepository`; errores de dominio de valor invalido.
- **application**: casos de uso `SignInCustomer` (busca o crea por proveedor e id), `GetCustomerProfile`, `UpdateCustomerProfile`, `IsProfileComplete` (la consulta publica entre contextos, que devuelve solo si/no) y `SignOutCustomer`; DTOs por capa con mappers; puertos de servicio `CustomerSessionPort` (emite y revoca la sesion) y `ClockPort`.
- **infrastructure**: entidades ORM y repositorios TypeORM, el adaptador `OidcAccountResolver` (traduce el perfil del proveedor al caso de uso `SignInCustomer`), la configuracion de proveedores, el controlador HTTP `/customer/*` y las migraciones.
*Alternativa descartada:* meter clientes en `users` con roles vacios. Rompe `StaffJwtAuth` (rechaza a quien no tiene roles), obliga a inventar un correo para TikTok y mezcla dos poblaciones con permisos opuestos.

**D2. Identidad por (proveedor, id), nunca por correo.** La tabla `customer_identities` tiene clave unica `(provider, subject)`. No se guarda correo, foto ni tokens del proveedor (spec `customer-accounts`). Esto evita el secuestro previo de cuentas que advierte el paquete y hace que TikTok y Google se traten igual.

**D3. Google con el preset del paquete; TikTok apagado por configuracion.** Google usa `google({ clientId, clientSecret })`. TikTok se declara detras de un puerto `SignInProvider` y de una variable `TIKTOK_ENABLED`; sin credenciales su ruta responde 404 y la pantalla no lo ofrece. **Primera tarea de TikTok = un spike** que lea sus endpoints y compruebe si el paquete (`kind: 'oauth2'` con `profile()`) puede enviar `client_key` en vez de `client_id`; si no puede, se escribe un adaptador propio detras del mismo puerto. No se promete TikTok funcionando hasta tener la app aprobada y un dominio con HTTPS.

**D4. Separar las credenciales: ruta de cliente con proveedor propio y rechazo por omision.** El cliente usa sesion por cookie (proveedor `customer-session`) y el personal sigue con el token `Bearer`. Las rutas de cliente llevan `@Authenticate({ providers: ['customer-session'] })`. El punto delicado es el inverso: el guard global acepta **cualquier proveedor registrado**, de modo que una sesion de cliente podria pasar una ruta de personal que solo exija estar autenticado. Se resuelve con un guard global que, despues de autenticar, rechaza cualquier `request.user` que sea un `Customer` en rutas que no estan marcadas como de cliente, y se **prueba con una e2e que recorre la tabla de rutas** con una sesion de cliente y exige 401 o 403 en todas las de personal (spec `staff-auth`). Primera tarea de la API = comprobar en el paquete la forma mas simple de dejar al personal como valor por omision.

**D5. El navegador solo habla con la tienda: la tienda reenvia.** La `redirect_uri` registrada en Google (y en TikTok) es de la tienda (`/cuenta/entrar/<proveedor>/regreso`). La tienda, desde su servidor, llama a `/customer/auth/<proveedor>/login` y `/customer/auth/<proveedor>/callback` de la API, y **reenvia las cookies** (`Set-Cookie`) al navegador con los atributos `HttpOnly`, `SameSite=Lax`, `Secure` en HTTPS y la ruta `/`. La API sigue sin ser alcanzable desde fuera. *Alternativa descartada:* exponer la API en el dominio de la tienda (rompe el principio de API interna).

**D6. Sesion de 30 dias, almacen persistente.** Se registran los almacenes `sessions` y `oidc_logins` del paquete (`TypeOrmAuthenticationStore`) con sus migraciones. La sesion dura 30 dias como maximo, se rota segun el paquete y se revoca al cerrar sesion. El personal conserva su techo de 8 horas: el limite se configura por tipo de credencial y se verifica que el de 8 horas del refresh del personal siga igual.

**D7. Perfil: dos campos, validados en la API.** `GET` y `PUT /customer/profile`; errores por campo con 422 (mismo estilo que `store-settings`). El `WhatsappNumber` se normaliza en el dominio; la tienda solo ayuda a escribirlo: si el cliente escribe exactamente 8 digitos que empiezan en 6 o 7 (celular boliviano), antepone `591` antes de enviarlo. El numero no se verifica con codigo.

**D8. La tienda: sesion sin tocar el catalogo.** El middleware lee la cookie de sesion y, solo si existe, pide `/customer/me` a la API para saber el apodo y si el perfil esta completo (`Astro.locals.customer`). Un visitante sin cookie no genera ninguna llamada. El acceso de la cabecera se resuelve en el servidor de la tienda: no hay JavaScript para mostrarlo ni variacion del HTML del catalogo. Las paginas `/cuenta/*` llevan `Cache-Control: private, no-store` y `noindex`.

**D9. UX declarada (ux-laws).**
- **Hick:** cabecera con logo, WhatsApp (`md+`) y **un** acceso a la cuenta (maximo 3 controles); entrada con 1 o 2 acciones; perfil con 2 campos y 1 accion principal. La barra inferior mantiene 4 pestanas.
- **Fitts:** todos los controles de 44 por 44 px minimo con 8 px de separacion; la accion de entrar y la de guardar en el tercio inferior en el telefono cuando la pantalla es corta.
- **Final del flujo (apogeo y final):** tras entrar o guardar, el cliente vuelve a donde estaba con un mensaje de que quedo listo; el aviso de perfil incompleto explica el motivo en una frase.
- **Jakob:** el boton de Google sigue las convenciones de marca de Google; el de TikTok las de TikTok.

**D10. Configuracion y secretos.** Variables nuevas en `.env.example` (sin valores): `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `TIKTOK_ENABLED`, `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` y la direccion publica de la tienda para construir las `redirect_uri`. Los valores reales solo en `.env` (nunca en el repositorio ni en el historial). Las pruebas e2e usan un proveedor falso de OIDC de prueba: no dependen de una app real de Google.

**D11. Limites de uso.** El inicio de la entrada y el regreso del proveedor llevan un limite por direccion IP con `@nestjs/throttler` (como el login del personal) para que nadie llene el almacen con intentos pendientes; el paquete ya acota los intentos pendientes por tipo.

## Risks / Trade-offs

- **[Sesion de cliente aceptada en rutas de personal]** → guard global de rechazo (D4) y una e2e que recorre todas las rutas.
- **[Cookie `__Host-` del paquete en `http://localhost`]** → los navegadores la tratan bien en `localhost`, pero se comprueba en desarrollo; si falla, la prueba e2e lo detecta y se ajusta el atributo solo para desarrollo.
- **[TikTok sin app aprobada ni HTTPS]** → apagado por configuracion; el spike dice si el paquete alcanza antes de comprometer el plazo.
- **[WhatsApp falso o ajeno]** → no se verifica (decision del usuario). El control es operativo: el equipo contacta y, si no responde, anula la reserva (se implementa en `reservations-cart`).
- **[Perder la cuenta social = perder el perfil]** → aceptado; se vuelve a crear el perfil en un minuto.
- **[Dos cuentas para la misma persona (Google y TikTok)]** → aceptado y especificado; no se unen.
- **[Borrado de cuenta y retencion de datos]** → este change no incluye pedir el borrado. Antes de salir a produccion hay que decidir como se atiende esa peticion (ver Open Questions).

## Migration Plan

1. Migracion: tablas `customers` y `customer_identities` y las tablas `sessions` y `oidc_logins` del almacen del paquete.
2. Desplegar la API con Google activo y TikTok apagado; cargar las credenciales en `.env`.
3. Desplegar la tienda con el acceso de la cabecera.
4. Reversion: apagar el acceso en la tienda (la cabecera vuelve a no mostrar "Entrar"); las tablas nuevas pueden quedar sin uso sin afectar el resto.

## Open Questions

- Credenciales de Google: a nombre de quien se registra la app y con que dominio de produccion (la tarea 1.1 las pide al usuario).
- Como se atiende un pedido de borrado de cuenta y cuanto se conservan los datos del perfil si el cliente deja de entrar. No cambia el codigo de este change, pero hay que fijarlo antes de produccion.
