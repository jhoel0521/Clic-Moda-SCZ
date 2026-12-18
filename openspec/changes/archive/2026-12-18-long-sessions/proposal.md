# Proposal

## Why

El panel saca a las personas a los 15 minutos, aunque estén trabajando: el permiso de entrada vence a ese plazo y nada lo renueva. En la tienda, la clienta entra otra vez cada 30 días, aunque la use a diario. El dueño pidió (2026-12-17) que la sesión «se mantenga en cookies», que sea extensa «a menos que alguien le dé cerrar», y que valga «para ambas apps».

Una sesión larga también hace falta para los avisos por navegador que quiere después: sin ella, tocar un aviso llevaría muchas veces a escribir la contraseña.

## What Changes

**En las dos apps**

- **La sesión dura hasta que la persona la cierra.** Se renueva sola con el uso. Sin uso, se cierra a los 90 días en el panel y a los 365 días en la tienda.
- **Se puede cerrar en todos los celulares y computadoras a la vez,** por si se pierde uno. En pantalla se llaman «dispositivos»: en el panel, «equipo» es el personal.

**Panel**

- **«Salir» cierra de verdad.** Hoy solo borra la cookie y el permiso sigue vivo hasta 15 minutos.
- **«Salir» pregunta antes** y ofrece «Salir de este dispositivo» o «Salir de todos mis dispositivos».
- **Después de salir, «Atrás» no muestra nada.** Hoy puede mostrar pedidos y teléfonos guardados por el navegador.
- **Cambiar la contraseña cierra todas las sesiones de esa persona.** Hoy no las toca.
- **Quitarle los roles a alguien y devolvérselos no reabre sus sesiones viejas.** Tiene que volver a entrar.
- **El panel comprueba la sesión en cada pantalla** y muestra el nombre y los permisos actuales. Hoy usa una copia guardada al entrar, que con una sesión de meses quedaría vieja.
- **Si la API no responde, el panel no saca a nadie.**

**Tienda**

- **«Cerrar sesión en todos mis dispositivos»** en «Mis datos», con un mensaje que confirma que funcionó. «Cerrar sesión» sigue igual.
- **Una clienta que usa su cuenta no la pierde.** El borrado de cuentas sin uso cuenta desde la última vez que entró. Con sesiones largas, borraría a quien compra seguido sin volver a escribir su contraseña. Pasa a contar desde el último uso.
- **`/privacidad` lo explica:** la sesión queda abierta en ese navegador y cómo cerrarla.

**Cambios que rompen algo**

- **BREAKING (interno):** el token del personal deja de ser un JWT de 15 minutos. `POST /auth/login` conserva `accessToken`, que pasa a llevar la clave de la sesión, y `expiresInSeconds`, que pasa a ser el plazo sin uso (90 días) y no una fecha de vencimiento. Deja de devolver `refreshToken`, que nadie usa.
- **BREAKING (operación):** se retiran las variables `AUTH_JWT_KEY`, `AUTH_JWT_ISSUER` y `AUTH_JWT_AUDIENCE`. Si siguen definidas, no estorban.
- **BREAKING (operación):** volver a la versión anterior exige deshacer antes las migraciones nuevas. Los pasos quedan escritos y ensayados.
- Al publicar, cada persona del equipo entra una vez más. Las clientas con la sesión abierta siguen dentro.

Fuera de alcance:

- Avisos por navegador, para el equipo y para las clientas: van en otro change, con el chat (parte 3 de la hoja de ruta).
- Lista de dispositivos conectados, cambio de contraseña desde el panel y cuentas por persona: parte 6, «Equipo y perfiles».
- Bloqueo con PIN o segundo factor.

Pertenece a «Lo que sigue: pedidos, chat y cobro» de `openspec/ROADMAP.md`. No es una de las nueve partes: es un arreglo previo a la parte 2, y prepara la 3 y la 6.

## Capabilities

### New Capabilities

- `admin-session`: cómo se comporta el panel con la sesión: cuándo la comprueba, qué hace si venció o si la API no responde, cómo se sale y qué queda en el navegador después.

### Modified Capabilities

- `staff-auth`: la sesión del personal deja de tener un techo de 8 horas; dura hasta cerrarla o 90 días sin uso, se cierra en el servidor, cambiar la contraseña las cierra todas y devolver los roles no las reabre.
- `customer-accounts`: la sesión de la clienta pasa de 30 días fijos a durar hasta cerrarla o 365 días sin uso, y se puede cerrar en todos los dispositivos.
- `data-retention`: una cuenta se considera sin uso desde su último uso, no desde su último ingreso.
- `shop-account-pages`: la cookie de la tienda se renueva con el uso, «Mis datos» permite cerrar la sesión en todos los dispositivos y `/privacidad` lo explica.

## Impact

- **API:** contextos `identity` (entrar, salir, cambiar contraseña, devolver roles, leer la sesión) y `accounts` (plazos, último uso, salir de todos), `authentication-root.module.ts` y el esquema del entorno. Rutas nuevas: `POST /auth/logout`, `POST /auth/logout/all` y `POST /customer/auth/logout/all`.
- **Base de datos:** tabla nueva `staff_sessions`; se borran `refresh_tokens` y `revoked_refresh_families`, que el panel nunca usó; se alarga el plazo de las sesiones de clienta que siguen abiertas, con un índice nuevo por último uso.
- **Panel:** middleware, rutas `/api/login` y `/api/logout`, la pantalla de entrada y el botón «Salir».
- **Tienda:** middleware, cookie de sesión, `/cuenta/salir`, `/cuenta/datos`, `/cuenta/entrar` (dos avisos) y `/privacidad`, y el control `check:proxy`.
- **Scripts:** la carga de fotos (`pnpm db:seed:photos`) sale al terminar, para no dejar abierta una sesión de Gerente.
- **Despliegue y documentos:** archivos de Docker Compose, ejemplos de variables, `deploy/install.sh`, `docs/operacion.md`, `docs/database.dbml`, `README.md` y `services/api/ARCHITECTURE.md`.
- **Estándar de UX:** el glosario gana el término «Dispositivo».
- **Sin cambios:** la forma de entrar de los scripts, que siguen usando `accessToken` o la cookie del panel. Sin dependencias nuevas.
- **Orden:** `live-order` se archiva antes; los dos cambian `shop-account-pages`, en requisitos distintos.
