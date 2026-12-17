# Resolución de la ronda 1

Corrección de los hallazgos de `consolidated_review_report.md`, con fecha 2026-12-17. Cada línea dice qué cambió y dónde. Solo cambió el plan; no se construyó nada.

## Decisiones del dueño

Respondió «Si. es logico. actualizar la spec con los allasgos» a corregir el plan. Antes se le dijo:

1. Que se supone una cuenta y un celular por persona en el panel, salvo que diga lo contrario. Después respondió que es posible que compartan la cuenta, o que una persona la tenga en su celular y en su computadora. El diseño ya lo permite; se agregó el aviso en el diálogo y se corrigió el supuesto.
2. Que «Salir» del panel sigue preguntando antes.

## Conteo

| Severidad | Hallazgos | Resueltos | Declinados |
|---|---|---|---|
| Bloqueante | 0 | 0 | 0 |
| Mayor | 15 | 15 | 0 |
| Menor | 26 | 25 (LS-28 en parte) | 1 (LS-25) |

Ningún hallazgo se resolvió bajando su severidad.

## Ensayo en Postgres 18

En una base temporal, ya borrada, con dos conexiones a la vez:

| Caso | Resultado |
|---|---|
| D12 como estaba: usar la sesión mientras cambia la contraseña | `deadlock detected`; Postgres cortó el cambio de contraseña |
| D12 con `SKIP LOCKED` | las dos terminan y no quedan sesiones |
| D12 con `SKIP LOCKED`, sin nadie más | anota la hora en la cuenta |
| D6, el cambio de contraseña primero | 0 sesiones |
| D6, la entrada primero | 0 sesiones |

## Mayores

| Hallazgo | Qué cambió | Dónde |
|---|---|---|
| LS-01 bloqueo entre usar la sesión y cambiar la contraseña | La parte de la cuenta no espera (`SKIP LOCKED`); prueba de 20 rondas | D12; `customer-accounts`; 3.1 |
| LS-02 roles devueltos reviven la sesión | Se cierran las sesiones al **devolver** los roles, no al quitarlos: así no queda ninguna aunque el primer comando se corte | D5; `staff-auth`; 1.6, 2.2 |
| LS-03 vuelta atrás sin pasos | Comandos para el servidor y Coolify, cuántas migraciones deshacer y ensayo | Migration Plan; 6.2, 7.2 |
| LS-04 cómo renovar y con qué reloj | Constructor, `findKey` y `authenticate`, uno por uno | D2; 2.1 |
| LS-05 armado del módulo | Listas «Salen» y «Entran», dependencias y `expiresInSeconds` | D5, D7; 1.5, 2.1, 2.2 |
| LS-06 no compila entre tareas | Regla escrita: los grupos 1 y 2 compilan al cerrar 2.3 | «Cómo se ejecutan» |
| LS-07 prueba en un archivo sin API | Pasa a `last-sign-in.e2e-spec.ts`, con una cuenta de contraste | 3.4 |
| LS-08 `check:proxy` | 400 días en el script y tres casos sobre quién gana la cookie | D13; `shop-account-pages`; 5.1 |
| LS-09 «todos» en la tienda | Formulario con `try/catch`, 401, sin cookie y los tres avisos | D14; `shop-account-pages`; 5.2 |
| LS-10 «todos» en el panel | Tabla de seis casos, textos y avisos en la entrada | D9; `admin-session`; 4.3 |
| LS-11 respuesta atrasada | Panel: `renewedAt`, la cookie se reescribe como mucho una vez al día. Tienda: riesgo aceptado por escrito | D8, Risks; 4.1, 4.2 |
| LS-12 pruebas que se rompen y tipo sin fijar | Las dos pruebas en la lista y los tres resultados escritos | D8; 4.1 |
| LS-13 prueba de navegador del panel | Tres entradas por persona, duración de la cookie, 360 px y dónde viven las personas | 4.4 |
| LS-14 prueba de navegador de la tienda | Sumada a `MOBILE`; `createAccount` devuelve el correo; `signIn`; perfil completo, que «Mis datos» exige | 5.4 |
| LS-15 búsquedas que fallan por diseño | Corregidas y, la general, en 7.1; reemplazo de cada caso de JWT | 2.3, 7.1 |

## Menores

| Hallazgo | Qué cambió | Dónde |
|---|---|---|
| LS-16 | Se nombra `client-api.ts` para una pantalla ya abierta | D8 |
| LS-17 | «Working for hours» con cookies de 9 y 25 horas | 4.2 |
| LS-18 | «Hasta 1 hora antes, nunca después» | `staff-auth`, `customer-accounts`; Decisions |
| LS-19 | Requisito renombrado, y el uso de una sesión abierta separado como requisito nuevo | `staff-auth`, `data-retention` |
| LS-20 | Las tres cookies, por su nombre, y por qué no la de Google | D13 |
| LS-21 | `accessToken` es la clave; `expiresInSeconds`, un plazo sin uso | `proposal.md`; D7 |
| LS-22 | Lista de palabras | Context |
| LS-23 | Todos los textos escritos | D9, D14 |
| LS-24 | «Dispositivo» en las dos apps y en el glosario; 48 px en el panel; foco de vuelta y `role="alert"` | D9; 4.3 |
| LS-26 | `private, no-store` en las pantallas y prueba de «Atrás» | D8; `admin-session`; 4.2, 4.4 |
| LS-27 | Frase corregida y aviso `salio-sin-confirmar` | D9 |
| LS-28 | La carga de fotos sale al terminar | D10; 6.3 |
| LS-29 | `replacePassword` toca solo la contraseña | D6; 1.4 |
| LS-30 | Qué queda en los demás navegadores | D14; `shop-account-pages` |
| LS-31 | Solo se promete que la hora nunca se atrasa | D3 |
| LS-32 | Índice en la migración 0002; contrato del paquete y salto de reloj anotados | D11, Risks; 3.2 |
| LS-33 | Los dos plazos son independientes | Decisions; 5.3, 6.2 |
| LS-34 | La cookie vieja vence a los 30 días de entrar | `customer-accounts`; Migration Plan |
| LS-35 | Orden 0; comprobado en el paquete que dos iguales no arrancan | D2 |
| LS-36 | `saveSession` reúne las opciones | 4.1 |
| LS-37 | Funciones, barra final, `secure` y rutas que quedan fuera | D13; 5.1 |
| LS-38 | Tres comandos, probados con salida 0. El que proponía el informe falla: el ejemplo de variables está vacío | 6.1 |
| LS-39 | Escenarios nombrados | 4.3, 5.1, 5.2 |
| LS-40 | Archivos por su nombre, `::text` explicado y `/auth/me` comprobado: devuelve nombre y roles | D7, D12; 2.1 |
| LS-41 | La cookie se renueva al abrir una pantalla si pasó 1 día o más | `admin-session` |

## Declinados

- **LS-25 (usar la copia solo ante corte, demora o 5xx; franja «Sin conexión»).** La copia solo decide qué botones se ven. Los datos los entrega la API, que los niega sin una sesión buena. `/auth/me` solo responde 200 o 401; otro 4xx sería un error de instalación, y sacar a la gente por eso es lo contrario de lo pedido. La franja no hace falta: cada pantalla ya muestra su propio error. La prueba 4.1 cubre un 404.
- **LS-28, en parte (prueba de carga y pruebas de navegador).** Usan bases propias con datos inventados, que se borran.

## Cambios míos que nadie pidió

- **`createSession` de la clienta** anota la cuenta antes de borrar las sesiones viejas y salta las ocupadas. Con el orden de hoy podía chocar igual que LS-01.
- **`open` del personal** inserta antes de borrar las vencidas, por la misma razón.
- **Publicar junto con `live-order`** obliga a deshacer cuatro migraciones para volver atrás, no dos: la columna nueva de los pedidos es obligatoria y el código anterior no la llena.
- **`/api/logout` es pública en el panel**, para que salir sin cookie también responda con su aviso.

## Después de estos cambios

Los comprobé uno por uno contra el código. No hace falta otra ronda de revisores: ningún arreglo cambia el diseño de fondo, y los dos que dependían de Postgres ya se ensayaron.
