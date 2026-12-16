# Goldfish Review Report

**Target:** `openspec/changes/customer-accounts/design.md` (archivo entero, 483 líneas)

Etapa 7, crítica. Pregunta: huecos de diseño, modos de fallo, seguridad, datos personales, dinero, estructura del documento y redacción.

## Reviewer Status

| Reviewer | Status | Archivos leídos |
| --- | --- | --- |
| `egm-design` | completed | Enteros: `design.md`, `proposal.md`, `contexto_revisores.md`, estándar, persona. No leídos: `tasks.md`, specs, `config.yaml`, `ROADMAP.md`, `AGENTS.md`, `ARCHITECTURE.md`, `.ux/`, código, `web-order-flow`, el paquete. |
| `egm-structural` | completed | Enteros: `design.md`, estándar, persona. No leídos: ninguno de los archivos de contexto (ni `contexto_revisores.md`, ni `proposal.md`, ni `tasks.md`, ni specs, ni código, ni `web-order-flow`, ni el paquete). |
| `egm-style` | completed | Enteros: persona, `design.md`, `contexto_revisores.md`, `proposal.md`. En parte: `tasks.md` (1-439). No leídos: `config.yaml`, `ROADMAP.md`, `AGENTS.md`, `ARCHITECTURE.md`, `.ux/`, specs, `openspec/specs`, `web-order-flow`, código, el paquete. |

Ninguno encontró Blocker. Ninguno verificó las afirmaciones sobre el código ni el paquete (eso lo hizo la pasada extra `code_claims_report.md`).

## Prioritized Findings (Blockers -> Major -> Nits)

### Cuentas gratis multiplican el tope de pedidos por IP: acaparar stock - Severity: Major
* **Reviewer Lens:** `egm-design` (M1), `egm-structural` (9), `egm-style` (M2)
* **Affected Scope:** `design.md` líneas 243, 431-435 (D10, Riesgos)
* **Discrepancy Description**: una IP crea 20 cuentas cada 10 minutos y cada cuenta hace 10 pedidos cada 10 minutos: hasta 200 pedidos por IP cada 10 minutos. El tope de 2 pares por teléfono no frena, porque el teléfono del formulario es libre. Cada pedido aparta pares. No hay forma de suspender una cuenta abusiva. El riesgo cita los límites sueltos sin hacer la cuenta.
* **Rationale & Recommendation**: escribir el tope efectivo en Riesgos y elegir: un techo por IP más alto que cuente también los pedidos con sesión; o un tope de pares apartados activos por cuenta; o que una cuenta de menos de N horas cuente por IP. Opcional: `disabled_at` en la cuenta con `validate` devolviendo `null`.

### La entrada solo cuenta por número: probar una contraseña en muchos números - Severity: Major
* **Reviewer Lens:** `egm-design` (M2), `egm-structural` (7), `egm-style` (M3)
* **Affected Scope:** `design.md` líneas 141, 148-153, 241, 447 (D6, D10)
* **Discrepancy Description**: `customer-login` cuenta por número y por IP solo sin número. Una IP prueba una contraseña común contra miles de números (8 dígitos en Bolivia) sin tocar ningún tope, y cada intento corre scrypt (CPU). Un texto que no es E.164 da 401 y no se sabe con qué clave cuenta. La tabla dice «intentos» y la línea 447 «intentos fallidos». Mínimo de 8 caracteres sin lista de contraseñas comunes.
* **Rationale & Recommendation**: sumar un contador por IP al login (por ejemplo 60-100 en 10 minutos); un número no E.164 cuenta por IP; normalizar el número en el guard igual que en el caso de uso; decir si cuentan todos los intentos o solo los fallidos. Opcional: rechazar contraseñas comunes y no guardar el número en claro en la clave de Dragonfly.

### Registro abierto sin borrado, retención, limpieza ni aviso de privacidad - Severity: Major
* **Reviewer Lens:** `egm-design` (M3, Nit 17), `egm-structural` (11, 12), `egm-style` (M8)
* **Affected Scope:** `design.md` líneas 58-60, 99, 454-462, 468, 472
* **Discrepancy Description**: se guardan nombre, teléfono sin verificar (puede ser de un tercero), `subject` de Google y `user-agent`. «Borrado de cuenta» es una pregunta abierta «antes de producción», pero el Migration Plan despliega sin condición. Nadie borra sesiones vencidas, enlaces usados o vencidos ni carritos de cuentas inactivas. No hay aviso de privacidad, y Google probablemente pide una política al publicar la app.
* **Rationale & Recommendation**: condición escrita en el Migration Plan (o registro apagado por variable) hasta que el dueño decida, con responsable y fecha; decir quién borra una cuenta a mano y cómo; definir la limpieza de filas o confirmar que el paquete la hace; sumar el aviso de privacidad a Open Questions.

### Enlazar el pedido a la cuenta no es atómico y no se dice qué pasa si `link` lanza - Severity: Major
* **Reviewer Lens:** `egm-design` (M4), `egm-style` (M7)
* **Affected Scope:** `design.md` líneas 221-224 (D9); `tasks.md` 8.5
* **Discrepancy Description**: el pedido se crea y después se escribe `link`. Si `link` lanza, el pedido existe con stock apartado y la clienta recibe 500. La línea 223 solo cubre el `false`. 8.5 prueba el error del delegado, no el de `link`.
* **Rationale & Recommendation**: elegir y escribir: (a) atrapar, registrar sin datos personales y responder el pedido, o (b) dejar el 500 y decir que la repetición idempotente vuelve a enlazar. Prueba en 8.5.

### Un enlace de contraseña sobrevive a un cambio de teléfono; el teléfono se cambia sin contraseña - Severity: Major
* **Reviewer Lens:** `egm-style` (M1), `egm-structural` (15, Nit), `egm-design` (Nit 5)
* **Affected Scope:** `design.md` líneas 155, 191-215 (D6, D8)
* **Discrepancy Description**: el enlace va contra `account_id`. Quien registró el número ajeno entra y cambia el teléfono antes de que la dueña use el enlace; ella pone su contraseña y no puede entrar con su número. `PATCH` del teléfono no pide `currentPassword`, así que una sesión robada mueve el número de entrada.
* **Rationale & Recommendation**: borrar los enlaces sin usar al cambiar el teléfono, o guardar el teléfono en `customer_password_resets` y exigir que coincida en `consume`. Pedir `currentPassword` para cambiar el teléfono en una cuenta con contraseña. Agregar el caso a PR y a 2.8/2.9.

### Sesión robada: crear contraseña sin reautenticar y `PUT password` sin límite - Severity: Major
* **Reviewer Lens:** `egm-style` (M4)
* **Affected Scope:** `design.md` líneas 155-158, 436-441 (D6, Riesgos)
* **Discrepancy Description**: en una cuenta de Google, quien tenga la sesión de 30 días pone contraseña y teléfono propios y cierra las demás sesiones, la de la dueña incluida. En una cuenta con contraseña, `PUT /customer/me/password` deja probar `currentPassword` sin freno; D10 no lo incluye.
* **Rationale & Recommendation**: poner `PUT password` bajo un límite por cuenta; para Google, pedir volver a pasar por Google al crear la contraseña, o aceptarlo en Riesgos con su razón.

### Origen de la IP de la clienta sin definir - Severity: Major
* **Reviewer Lens:** `egm-style` (M5), `egm-design` (M2), `egm-structural` (17, Nit)
* **Affected Scope:** `design.md` líneas 251, 312 (D10, D14)
* **Discrepancy Description**: los límites por IP dependen de `X-Forwarded-For`. Si falta, toda la tienda comparte una IP y cualquiera agota el cupo de registro. Si la tienda reenvía el valor del navegador, el cliente inventa su IP. No se dice qué hace la API sin IP ni que `trust proxy` esté acotado.
* **Rationale & Recommendation**: escribir de dónde sale `clientIp` (lo que ve el proxy confiable) y qué pasa sin IP; citar `web-order-flow` si ya lo define.

### Redirección abierta en `safeReturn` - Severity: Major
* **Reviewer Lens:** `egm-structural` (6)
* **Affected Scope:** `design.md` línea 306 (D14)
* **Discrepancy Description**: `/<TAB>/evil.com` pasa la regla y el navegador lo lee como `//evil.com`.
* **Rationale & Recommendation**: rechazar caracteres de control y `\`, o resolver con `new URL(raw, base)` y exigir el mismo origen; añadir los casos a la prueba; decir si `/cuenta/salir` es destino válido.

### Falta una regla de origen para toda escritura de la tienda - Severity: Major
* **Reviewer Lens:** `egm-structural` (10)
* **Affected Scope:** `design.md` líneas 31, 341 (D14)
* **Discrepancy Description**: el `fetch` del servidor no manda `Sec-Fetch-Site` ni `Origin`, así que la protección del paquete no actúa en las llamadas de la tienda. Solo `POST entrar/google` lleva `checkOrigin`; `entrar`, `crear`, `datos`, `deseos`, `salir`, `nueva-clave`, el reclamo y el `PATCH` posterior al pedido no dicen nada.
* **Rationale & Recommendation**: declarar que todo `POST` de `/cuenta/*` y `/carrito` pasa por `checkOrigin`, con una prueba que lo recorra; aclarar si es la protección de Astro o una pieza propia.

### El registro revela qué números tienen cuenta - Severity: Major
* **Reviewer Lens:** `egm-structural` (8), `egm-style` (M6), `egm-design` (Nit 4)
* **Affected Scope:** `design.md` líneas 146, 153, 155-156, 195, 429
* **Discrepancy Description**: el 422 «Ese número ya tiene cuenta» (y el de `PATCH` y `ChangePassword`) confirma que un número es clienta; con 20 registros por IP cada 10 minutos se puede recorrer una lista. Contradice el cuidado del 401 uniforme en la entrada y no está en Riesgos.
* **Rationale & Recommendation**: aceptarlo en Riesgos con su razón (la dueña necesita saber por qué falla) y su mitigación, o cambiar el mensaje.

### Modos de fallo de la tienda con la API caída sin especificar - Severity: Major
* **Reviewer Lens:** `egm-structural` (13), `egm-design` (Nit 11)
* **Affected Scope:** `design.md` líneas 280-283, 355-360, 443-445
* **Discrepancy Description**: solo se cubre el 401 en `/carrito`. No se dice qué pasa con una escritura que la cookie aceptó y el `PUT` no, ni qué muestran las páginas de cuenta con `AccountUnavailableError`. Dos dispositivos que escriben el carrito quedan en «último gana» sin decirlo.
* **Rationale & Recommendation**: tabla «falla → comportamiento» para `/cuenta/*`, carrito, lista y pedido; declarar la política de doble escritura y aceptar por escrito el «último gana» o usar `updated_at` como condición.

### Falta el planteamiento del problema - Severity: Major
* **Reviewer Lens:** `egm-structural` (1)
* **Affected Scope:** `design.md` líneas 3-45
* **Discrepancy Description**: `Context` lista hechos del código y `Goals` empieza en la solución. Sin `proposal.md` no se sabe por qué hacen falta cuentas ni por qué se revierte el roadmap.
* **Rationale & Recommendation**: 3 a 5 líneas de problema al inicio de `Context`, o enlace a `proposal.md`.

### Alternativas no evaluadas en decisiones con costo - Severity: Major
* **Reviewer Lens:** `egm-structural` (2), `egm-design` (cumplimiento del estándar)
* **Affected Scope:** `design.md` D2, D4, D7, D8, D12
* **Discrepancy Description**: solo D1, D3, D5 y dos riesgos tienen alternativa descartada. Faltan: verificar el número por otro canal (D2), sesión en servidor frente a JWT (D4), JSON frente a redirección (D7), enlace del equipo frente a correo o SMS (D8), `jsonb` frente a filas (D12), 30 días (D4), y un límite por IP también con cuenta.
* **Rationale & Recommendation**: «Alternativa descartada» con su motivo en cada una.

### Cupo global de 100 entradas de Google pendientes y entrada por `GET` - Severity: Major
* **Reviewer Lens:** `egm-design` (M5, «Major o Nit según criterio del dueño»)
* **Affected Scope:** `design.md` líneas 59, 173-176, 242, 340
* **Discrepancy Description**: `GET /customer/auth/:provider/login` escribe una fila sin sesión y el almacén saca las más viejas al llegar a 100. Cinco IPs con 20 intentos bastan para que fallen las entradas legítimas. Al ser `GET`, una imagen en otra página puede pisar `cuenta_google`.
* **Rationale & Recommendation**: tope por IP además del global, o un global más alto; limpiar las vencidas; pasar `entrar/google.astro` a `POST` con `checkOrigin`, o aceptar el riesgo por escrito.

### Firma distinta de `buildCustomerAuthenticationOptions` - Severity: Nit
* **Reviewer Lens:** `egm-design` (Nit 1), `egm-style` (N2)
* **Affected Scope:** `design.md` líneas 84 y 93
* **Discrepancy Description**: `(settings, clock)` en D3 y `(settings)` en D4.
* **Rationale & Recommendation**: unificar en dos argumentos.

### «Una sola lectura» contradice el puerto de la lista - Severity: Nit
* **Reviewer Lens:** `egm-structural` (5), `egm-style` (N3), `egm-design` (Nit 15)
* **Affected Scope:** `design.md` línea 272 frente a 260 y 268
* **Discrepancy Description**: el puerto tiene dos métodos y la frase repite la línea 268.
* **Rationale & Recommendation**: quitarla o decir «`publishedIdBySlug` sirve para guardar, consultar y quitar».

### Redacción: frases largas, relleno, referencias frágiles y ambigüedades - Severity: Nit
* **Reviewer Lens:** `egm-structural` (3, 5), `egm-style` (N1, N5, N6)
* **Affected Scope:** `design.md` líneas 5, 59, 133, 137, 160, 320, 382, 418, 483
* **Discrepancy Description**:
  - línea 5: «hechos comprobados en el código» incluye piezas de `web-order-flow`, que hoy no están;
  - línea 59 (`maxPending + 2`) y línea 382 (mensaje de WhatsApp) cuestan de seguir;
  - línea 133: «Dos e2e» y describe una;
  - línea 160: «lo usa sin problema» es relleno;
  - líneas 160 y 418 remiten a tareas por número;
  - línea 320: «guardar `deseo_pendiente` y borrarlo» es ambiguo;
  - líneas 137 y 483: «change estacionado» y «decisión del dueño» sin enlace.
* **Rationale & Recommendation**: dividir el encabezado de `Context` en «código actual», «paquete 0.1.5» y «según `web-order-flow`»; partir las frases largas y mover el mensaje a un bloque; «una e2e con dos comprobaciones»; quitar el relleno; nombrar pruebas por archivo; «guardar el producto en la lista y borrar la cookie»; enlazar el change estacionado y la decisión.

### Estructura: anexos bajo `Decisions` y D14 demasiado largo - Severity: Nit
* **Reviewer Lens:** `egm-structural` (4, 5), `egm-design` (Nit 20)
* **Affected Scope:** `design.md` líneas 302-374, 386-425, 475-483; D11
* **Discrepancy Description**: «Ubicación de cada pieza» y «Pruebas de contrato por puerto» parecen decisiones; «Para los changes siguientes» y «Diferencias con el roadmap» son secciones fuera de plantilla. D14 mezcla en ~75 líneas piezas, cookies, páginas, carrito, detalle y `check:proxy`. D11 no lista las rutas de la lista de deseos ni la tabla de ubicación nombra los controladores de lista y carrito.
* **Rationale & Recommendation**: un H2 «Anexos»; partir D14 (piezas, páginas, carrito); listar rutas y controladores.

### `google: boolean` con dos sentidos - Severity: Nit
* **Reviewer Lens:** `egm-style` (N4)
* **Affected Scope:** `design.md` línea 169
* **Discrepancy Description**: en la cuenta es «tiene Google»; en `/public/account-options` es «Google está activo».
* **Rationale & Recommendation**: `hasGoogle` en la cuenta.

### Respuesta de `reset-links` sin `no-store` y hora sin zona - Severity: Nit
* **Reviewer Lens:** `egm-style` (N7)
* **Affected Scope:** `design.md` D8 (línea 198) y D15 (línea 382)
* **Discrepancy Description**: la respuesta lleva el token y no dice `no-store`; «Vence a las HH:MM» sin zona.
* **Rationale & Recommendation**: `Cache-Control: no-store`; hora de Bolivia.

### Cualquiera con el id reclama un pedido sin cuenta; `ultimo_pedido` en teléfono compartido - Severity: Nit
* **Reviewer Lens:** `egm-structural` (16), `egm-style` (N8), `egm-design` (Nit 8)
* **Affected Scope:** `design.md` líneas 225, 319, 362
* **Discrepancy Description**: el id va en `/pedido/<id>`, que se comparte; el primero que reclama gana para siempre. En un teléfono compartido, quien entra después se queda con el último pedido de otra. Lo expuesto es la vista pública, sin datos personales.
* **Rationale & Recommendation**: nombrarlo en Riesgos (el id es una capacidad) o limitar el reclamo al navegador que lo creó, o por edad o estado.

### Carrera al fijar contraseña o teléfono - Severity: Nit
* **Reviewer Lens:** `egm-structural` (14)
* **Affected Scope:** `design.md` líneas 56, 155-156
* **Discrepancy Description**: solo el registro traduce la violación del índice único.
* **Rationale & Recommendation**: el repositorio la traduce a `PhoneTakenError` también en `update` y al fijar contraseña.

### Configuración insegura en producción: `SHOP_PUBLIC_URL` y `GOOGLE_ISSUER` - Severity: Nit
* **Reviewer Lens:** `egm-design` (Nit 2, Nit 3)
* **Affected Scope:** `design.md` líneas 103, 292-293
* **Discrepancy Description**: olvidar `SHOP_PUBLIC_URL` da enlaces a `localhost`. `GOOGLE_ISSUER` libre en producción, con `customer_identities` sin emisor, puede hacer chocar `sub`.
* **Rationale & Recommendation**: exigir `SHOP_PUBLIC_URL` con `NODE_ENV=production`; rechazar en producción un emisor distinto de `https://accounts.google.com`.

### Procedimiento del equipo y efectos del enlace sin escribir - Severity: Nit
* **Reviewer Lens:** `egm-design` (Nit 6, Nit 7)
* **Affected Scope:** `design.md` líneas 79, 193, 207-213, 446
* **Discrepancy Description**: no se dice qué verifica el equipo antes de crear el enlace; un número prepago reciclado pediría el enlace y vería el historial anterior; Atención puede entrar a cualquier cuenta con contraseña (queda `created_by`, sin lista ni revocación); el reset borra los Google sin avisar a la clienta.
* **Rationale & Recommendation**: añadirlo a Riesgos con un texto corto para el equipo, y avisar en la tienda que el enlace quita Google.

### Otros modos de fallo y detalles - Severity: Nit
* **Reviewer Lens:** `egm-design` (Nit 9, 10, 12, 13, 14, 16, 18, 19), `egm-structural` (17)
* **Affected Scope:** `design.md` líneas 97-98, 143-154, 156-158, 223, 226, 310-312, 345, 360, 365-367, 443, 454
* **Discrepancy Description**:
  - si `open(accountId)` falla tras crear la cuenta, el segundo intento dice «ya tiene cuenta»;
  - la tienda debe copiar el `Set-Cookie` de todas las llamadas de cuenta (rotación al cambiar la contraseña), no solo al entrar;
  - `page` sin validar (entero ≥ 1 y máximo);
  - confirmar que la llave idempotente no es adivinable;
  - el teléfono del pedido se guarda en la cuenta sin decirlo en pantalla;
  - «la tienda manda la cookie solo si la tiene» no mitiga la caída del almacén;
  - el detalle varía por cookie: decir si una caché compartida respeta `Vary`;
  - «no hace falta parar nada» sin medir el índice sobre `orders`;
  - sin límite en `PUT /customer/cart`, `claim` ni `PATCH /customer/me`;
  - `idleTtl` igual a `absoluteTtl` es un vencimiento fijo: decirlo si es lo buscado;
  - no se dice si `cuenta_volver` y `cuenta_google` se borran en los errores 400, 401, 403 y 502.
* **Rationale & Recommendation**: escribir cada caso en su decisión o en Riesgos.
