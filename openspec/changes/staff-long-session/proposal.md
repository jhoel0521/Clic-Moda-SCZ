# Proposal

## Why

El panel saca a las personas a los 15 minutos, aunque estén trabajando. El permiso de entrada vence a ese plazo y nada lo renueva. El dueño pidió (2026-12-17) que la sesión «se mantenga en cookies», que sea extensa «a menos que alguien le dé cerrar», porque hoy es «muy incómodo».

Una sesión larga también hace falta para los avisos por navegador que quiere después: sin ella, tocar un aviso llevaría casi siempre a escribir la contraseña.

## What Changes

- **La sesión del panel dura hasta que la persona toca «Salir».** Se renueva sola con el uso. Si pasa 90 días sin usarse, se cierra.
- **«Salir» cierra de verdad.** Hoy solo borra la cookie y el permiso sigue vivo hasta 15 minutos.
- **«Salir» pregunta antes** y ofrece «Salir de este equipo» o «Salir de todos mis equipos». La segunda opción sirve si se pierde un celular.
- **Cambiar la contraseña cierra todas las sesiones de esa persona.** Hoy no las toca.
- **El panel comprueba la sesión en cada pantalla** y muestra el nombre y los permisos actuales. Hoy usa una copia guardada al entrar, que con una sesión de meses quedaría vieja.
- **Si la API no responde, el panel no saca a nadie.**
- **BREAKING (interno):** el token del personal deja de ser un JWT de 15 minutos. `POST /auth/login` conserva `accessToken` y `expiresInSeconds` y deja de devolver `refreshToken`, que nadie usa.
- **BREAKING (operación):** se retiran las variables `AUTH_JWT_KEY`, `AUTH_JWT_ISSUER` y `AUTH_JWT_AUDIENCE`. Si siguen definidas, no estorban.
- Al publicar, cada persona del equipo entra una vez más.

Fuera de alcance:

- Avisos por navegador: van en otro change, con el chat (parte 3 de la hoja de ruta).
- Lista de equipos conectados, cambio de contraseña desde el panel y cuentas por persona: parte 6, «Equipo y perfiles».
- La sesión de las clientas en la tienda, que ya dura 30 días.
- Bloqueo con PIN o segundo factor.

Pertenece a «Lo que sigue: pedidos, chat y cobro» de `openspec/ROADMAP.md`. No es una de las nueve partes: es un arreglo previo a la parte 2, y prepara la 3 y la 6.

## Capabilities

### New Capabilities

- `admin-session`: cómo se comporta el panel con la sesión: cuándo la comprueba, qué hace si venció o si la API no responde, y cómo se sale.

### Modified Capabilities

- `staff-auth`: la sesión del personal deja de tener un techo de 8 horas; dura hasta cerrarla o 90 días sin uso, se cierra en el servidor, y cambiar la contraseña las cierra todas.

## Impact

- **API:** contexto `identity` (entrar, salir, cambiar contraseña, leer la sesión), `authentication-root.module.ts`, esquema del entorno y dos rutas nuevas: `POST /auth/logout` y `POST /auth/logout/all`.
- **Base de datos:** tabla nueva `staff_sessions`; se borran `refresh_tokens` y `revoked_refresh_families`, que el panel nunca usó.
- **Panel:** middleware, rutas `/api/login` y `/api/logout`, y el botón «Salir».
- **Despliegue y documentos:** archivos de Docker Compose, ejemplos de variables, `deploy/install.sh`, `docs/operacion.md`, `docs/database.dbml`, `README.md` y `services/api/ARCHITECTURE.md`.
- **Sin cambios:** la tienda, los scripts de carga de fotos y la carga del catálogo, que siguen usando `accessToken` o la cookie del panel. Sin dependencias nuevas.
