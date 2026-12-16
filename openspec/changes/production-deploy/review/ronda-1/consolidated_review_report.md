# Revisión EGM, ronda 1: production-deploy, privacy-retention y shop-storefront-v2

Fecha: 2026-12-15. Una sola ronda, 9 revisores en Sonnet, uno por etapa; cada uno leyó los tres planes. Consolidó un solo agente. Nadie modificó planes ni código, y nadie corrió pruebas ni git.

Planes revisados (en `openspec/changes/`): `production-deploy/`, `privacy-retention/` y `shop-storefront-v2/`, cada uno con `proposal.md`, `design.md`, `tasks.md` y `specs/`.

## Estado de los revisores

| # | Etapa | Tipo | Estado |
|---|---|---|---|
| 1 | Afirmaciones contra el código | `egm-codebase-details` | completed |
| 2 | Coherencia entre specs | `egm-codebase-details` | completed |
| 3 | Arquitectura, seguridad y pérdida de datos | `egm-design` | completed |
| 4 | Ejecutabilidad de las tareas | `egm-implementation-readiness` | completed |
| 5 | Comprensión | `egm-comprehension` | completed |
| 6 | Estructura | `egm-structural` | completed |
| 7 | Estilo | `egm-style` | completed |
| 8 | Alcance y simplicidad | `egm-zoom-out` | completed |
| 9 | Contradicciones e inventiva | `egm-inventive-catalyst` | completed |

## Conteo

| Plan | Bloqueantes | Mayores | Menores |
|---|---|---|---|
| production-deploy | 1 | 14 | 22 |
| privacy-retention | 1 | 7 | 18 |
| shop-storefront-v2 | 0 | 11 | 22 |
| **Total** | **2** | **32** | **62** |

Criterio de severidad, igual en los tres planes:
- **Bloqueante:** una tarea, tal como está escrita, no puede terminar, o se borra más de lo que permite la regla.
- **Mayor:** contradicción, dato falso sobre el código, riesgo de seguridad o de pérdida de datos, o un hueco que obliga al implementador a decidir por su cuenta.
- **Menor:** claridad, estilo o simplificación sin defecto.

Comprobé cada bloqueante y cada mayor:
- Los que afirman algo sobre el código, en el código, con la evidencia `archivo:línea` de cada uno.
- Los que señalan un hueco o una contradicción del plan (PD-04, PD-05, PD-10, PD-11, PD-14, PD-15, PR-07, SS-03 a SS-06, SS-10 y SS-11), en el texto del plan.
- Tres mayores (PD-08, PD-09 y PD-13) dependen de cómo se comporta Docker al correr y no se pueden comprobar leyendo código. Van marcados «no comprobado en código» y se comprueban en el ensayo local (5.1 y 5.3).

## Respuestas a las preguntas de la etapa 3

- **¿`privacy-retention` puede borrar algo que debía quedar?**
  - Pedidos pagados, con pago anotado o con un caso abierto: no. D1 los excluye por `paid_at`, `payment_claimed_at` (que nunca se borra, `docs/database.dbml:319`) y `attention_reason`.
  - Las líneas de pedido se borran antes que el pedido, así que la clave `RESTRICT` no falla.
  - Las reservas y los comandos de stock apuntan al pedido sin clave foránea. Un pedido cancelado o vencido cuya reserva quedó `REQUESTED` o `ACTIVE` sí puede borrarse (PR-02).
  - Los movimientos de stock son inmutables y no se tocan.
- **¿Restaurar una copia trae de vuelta datos ya borrados?** Sí. Lo borrado por plazo se vuelve a borrar en la pasada siguiente. Las cuentas borradas a pedido vuelven y nada las borra (PD-15). Las copias manuales guardan más días de los que dice `/privacidad` (PD-14).
- **¿El panel o la base quedan expuestos?** Desde afuera, no: solo se publican 80 y 443. Por dentro la red es plana, y la tienda y el panel alcanzan SeaweedFS sin autenticación (PD-12). El panel queda en internet con su inicio de sesión (menor 8 de production-deploy).
- **¿La IP de la clienta se puede falsificar?** No: Caddy reemplaza `X-Forwarded-For`, la tienda toma el último valor (`apps/shop/src/lib/client-ip.ts`) y la API solo confía en 172.30.0.10. El riesgo está en IPv6: el proxy de Docker puede darles la misma IP a todas (PD-13).

---

## production-deploy

### Bloqueante

#### PD-01. Ningún servicio tiene fijado su entorno, y `deploy/.env` hereda valores de desarrollo
- **Revisores:** 1 (P1, P2), 4 (5, 6), 5 (PD-1, PD-2, PD-3), 3 (m6).
- **Dónde:** `design.md` D2 (tabla de servicios), D3, D5, D7 y D8; `tasks.md` 1.1, 1.3 y 1.4.
- **Qué está mal:** D5 dice que `deploy/.env` lleva «las de `services/api/.env.example` con los valores de producción». D2 fija desde el compose solo `DB_HOST`, `S3_ENDPOINT`, `TRUST_PROXY` y `SHOP_PUBLIC_URL`. Con eso:
  - La API y las migraciones del paso 4 de `install.sh` se conectan a `postgres:10001`. El valor por defecto es `DB_PORT=10001` (`services/api/src/shared/infrastructure/config/env.schema.ts:27`, `services/api/.env.example:11`), y Postgres escucha en 5432 dentro de la red.
  - D2 solo nombra `POSTGRES_PASSWORD` para `postgres`. Sin `POSTGRES_USER` ni `POSTGRES_DB`, la imagen crea el rol y la base `postgres`, pero la API usa `clic_moda`/`clic_moda` (`env.schema.ts:28,30`). Desarrollo sí los fija (`docker-compose.dev.yml:28-30`).
  - `caddy` no tiene `environment`, y el `Caddyfile` de D3 lee `{$SHOP_DOMAIN}`, `{$ADMIN_DOMAIN}`, `{$ACME_EMAIL}` y `{$CADDY_LOCAL_CERTS}`. `--env-file` solo sirve para interpolar el compose; no pasa nada al contenedor. Caddy arranca sin dominios.
  - `backup.sh` usa `pg_dump -U "$DB_USER"` y `seaweed:$S3_BUCKET` después de `. deploy/.env`. Ninguna de las dos variables está en D5; sus valores por defecto viven solo en `env.schema.ts:28,35`.
  - D7 y D8 escriben `docker compose exec …` sin `-p clic-moda -f docker-compose.prod.yml --env-file deploy/.env`, y el cron corre desde otro directorio. La abreviatura `COMPOSE` solo existe en `tasks.md`.
  - D8 dice «copia de vuelta al bucket `imagenes/`»: `imagenes/` es la carpeta de la copia, y el bucket es `$S3_BUCKET` (`clic-moda-media`).
- **Efecto:** 5.1 no termina: `install.sh` falla en las migraciones y Caddy no sirve los dominios.
- **Cambio propuesto:**
  1. En D2, una tabla de `environment` por servicio:
     - `caddy`: los cuatro de D3.
     - `postgres`: `POSTGRES_USER: ${DB_USER}`, `POSTGRES_DB: clic_moda` y `POSTGRES_PASSWORD`.
     - `api`: `DB_HOST=postgres`, `DB_PORT=5432`, `S3_ENDPOINT`, `TRUST_PROXY` y `SHOP_PUBLIC_URL`.
     - `shop` y `admin`: sus variables y sus `build.args`.
     - `backup`: las `RCLONE_CONFIG_SEAWEED_*` exactas (`TYPE=s3`, `PROVIDER=SeaweedFS`, `ENDPOINT`, `ACCESS_KEY_ID`, `SECRET_ACCESS_KEY`) y `S3_BUCKET`.
  2. En D5, decir qué va en `deploy/.env` (con `DB_USER=clic_moda` y `S3_BUCKET=clic-moda-media` explícitos) y qué fija el compose, que no se copia del `.env.example` de desarrollo.
  3. En D6, definir `COMPOSE` dentro de los scripts, con `cd` a la raíz. Agregar `name: clic-moda` al compose.
  4. Corregir D8 a `$S3_BUCKET`.
  5. En la verificación de 1.1, que `COMPOSE config` muestre esas variables en `caddy`, `postgres` y `api`.

### Mayores

#### PD-02. 5.1: el comando de las fotos de semilla no se puede ejecutar
- **Revisores:** 1 (P3), 4 (1).
- **Dónde:** `tasks.md` 5.1.
- **Evidencia:**
  - `scripts/seed-photos.mjs:15-24` exige una carpeta como argumento, más `PHOTOS_EMAIL` y `PHOTOS_PASSWORD`.
  - Importa `./ports.mjs` y `./lib/seed-photos.mjs`, así que necesita el repositorio montado.
  - `node:26-alpine` no trae pnpm.
  - La carpeta de fotos está en `.gitignore` y no llega al clon.
- **Cambio propuesto:** dar el comando completo: `docker run --rm --network clic-moda_backend -v /opt/clic-moda:/r -v <fotos>:/fotos:ro -w /r -e API_URL=http://api:10010 -e PHOTOS_EMAIL=… -e PHOTOS_PASSWORD=… node:26-alpine node scripts/seed-photos.mjs /fotos`. Decir de dónde se copia la carpeta a la máquina virtual y que el Gerente es `INITIAL_MANAGER_*`.

#### PD-03. 4.1 depende de menos tareas de las que usa
- **Revisores:** 4 (3), 6 (P2).
- **Dónde:** `tasks.md` 4.1, «Depende de: 1.5, 2.1, 3.1».
- **Qué está mal:** la verificación de 4.1 exige que existan `install.sh`, `backup.sh`, `restore.sh` y `cron/clic-moda`, que crean 1.2 a 1.4. 1.5 depende solo de 1.1.
- **Cambio propuesto:** «Depende de: 1.2, 1.3, 1.4, 1.5, 2.1, 3.1».

#### PD-04. No se dice de dónde se clona ni cómo vuelven los commits de la máquina virtual
- **Revisores:** 4 (2), 5 (PD-9).
- **Dónde:** `tasks.md` 5.1, 5.2 y 6.3; `design.md` D12.
- **Qué está mal:**
  - Los commits de 1.x a 4.1 son locales, y una máquina virtual que clona el remoto no los tiene.
  - En el servidor real, un remoto privado necesita una llave de despliegue.
  - 5.1 y 5.2 piden anotar tiempos en `docs/operacion.md` y hacer el cierre de la tarea, pero el encabezado del grupo 5 dice que desde la máquina virtual no se commitea nada.
- **Cambio propuesto:**
  - En 5.1: clonar desde el equipo anfitrión (`git clone <ruta o bundle>`) o empujar antes una rama.
  - En D12 y 4.1: el remoto y una llave de solo lectura.
  - Los tiempos se anotan y se commitean en el equipo de desarrollo.

#### PD-05. No se declara que `paid-order-hold` debe estar aplicado antes del grupo 6
- **Revisores:** 4 (4), 1 (P10), 2 (nota en m6).
- **Dónde:** `tasks.md`, «Antes de empezar»; D14.
- **Evidencia:** `openspec/ROADMAP.md:144` pide `paid-order-hold` cerrado para abrir la tienda, y D14 hace «Confirmar pago» con una persona real. En todo el change no aparece `paid-order-hold`.
- **Cambio propuesto:** en el encabezado del grupo 6 (y en 6.8), «`paid-order-hold` archivado». Decir que `order-delivery` no es necesario, pero si ya está aplicado su migración corre con `install.sh`.

#### PD-06. La puerta «10 de 10 enlaces» no tiene requisito ni escenario
- **Revisor:** 6 (P1).
- **Dónde:** `specs/production-deployment/spec.md`; `tasks.md` 1.5 y 6.6.
- **Evidencia:** el spec no menciona `og:image`, las vistas previas ni WhatsApp; lo comprobé con grep. Las condiciones de la imagen (200, `image/jpeg`, 300 KB o menos, ancho 1200) solo están en D9. 6.6 verifica «10 de 10» sin citar ningún escenario.
- **Cambio propuesto:** requisito «Product links preview with photo, name and price» con el escenario «Ten product links» (los criterios de D9, punto 4). Citarlo en 1.5 y 6.6.

#### PD-07. La medición de «instalación en 15 minutos» se puede leer de tres formas
- **Revisores:** 5 (PD-4, PD-8), 7 (M3).
- **Dónde:** `specs/production-deployment/spec.md:75-79`; `tasks.md` 5.1; D11.
- **Evidencia:** las tres fuentes miden cosas distintas:
  - El requisito mide «hasta ver la tienda por HTTPS y entrar al panel como Gerente».
  - El escenario «Timed install» mide el tiempo que imprime `install.sh` más la instalación de Docker.
  - 5.1 cronometra desde el primer comando de la guía, con el clon y la edición de `deploy/.env`.
  - Además, D11 acepta 2 GB con swap «si el ensayo cabe», pero el ensayo usa 4 GB y nunca prueba esa opción.
- **Cambio propuesto:**
  - Una sola definición en los tres lugares: el cronómetro empieza en el primer comando de la guía y termina al entrar al panel por HTTPS. Cuenta la edición de `deploy/.env` con los valores ya preparados, y quedan fuera la semilla y `check.sh`.
  - Quitar la opción de 2 GB de D11, o agregar a 5.1 una corrida con 2 GB.

#### PD-08. `deploy/check.sh` en Alpine probablemente no resuelve `*.localhost` (no comprobado en código)
- **Revisor:** 1 (P4).
- **Dónde:** D9; `tasks.md` 1.5 y 5.1.
- **Qué está mal:** musl no trata `*.localhost` como local, y 5.1 llama al script con `https://tienda.localhost`. Lo más probable es que falle con ENOTFOUND.
- **Cambio propuesto:** en `check.sh`, `--add-host tienda.localhost:127.0.0.1 --add-host panel.localhost:127.0.0.1` cuando la URL termina en `.localhost`, o usar `node:26-slim`. Comprobarlo en 5.1.

#### PD-09. Montar `deploy/rclone.conf` cuando no existe crea una carpeta (no comprobado en código)
- **Revisor:** 1 (P5).
- **Dónde:** D2 y D7; `tasks.md` 1.1.
- **Qué está mal:** sin destino fuera del servidor no hay `rclone.conf`. Con la sintaxis corta, Docker crea en el host una carpeta con ese nombre, y después `rclone config` falla.
- **Cambio propuesto:** que `install.sh` haga `touch deploy/rclone.conf && chmod 600 deploy/rclone.conf`, o montar la carpeta `deploy/` en solo lectura.

#### PD-10. `restore.sh --si` borra la base sin guardar antes el estado actual
- **Revisor:** 3 (M3).
- **Dónde:** D8.
- **Qué está mal:**
  - Una fecha equivocada, o un `pg_restore` que falla a medias, deja la base vacía o vieja sin vuelta atrás.
  - Al levantar, si `RETENTION_PURGE=on`, la API corre enseguida una pasada real sobre los datos restaurados.
- **Cambio propuesto:**
  - Antes del `DROP`, guardar `pg_dump -Fc` en `$BACKUP_DIR/antes-de-restaurar-<fecha y hora>/`, fuera de la rotación.
  - Si `pg_restore` falla, salir con 1 sin pasar a `up`.
  - La guía dice que se revisa la base antes de volver a poner `on`. Ver también PD-15.

#### PD-11. `rclone sync` hacia el destino externo copia también los borrados
- **Revisores:** 3 (M6), 8 (PD-2).
- **Dónde:** D7, paso 5.
- **Qué está mal:** `sync` es un espejo. Si `BACKUP_DIR` queda vacía o mal montada, la siguiente corrida borra la única copia fuera del servidor.
- **Cambio propuesto:** `rclone copy` y, aparte, `rclone delete --min-age ${BACKUP_KEEP_DAYS}d`. `send_offsite` no corre si el volcado del día no existe o pesa 0. Hacer obligatorio el destino `crypt`, porque la copia lleva nombres y teléfonos.

#### PD-12. La red `backend` es plana: la tienda y el panel alcanzan SeaweedFS sin autenticación
- **Revisor:** 3 (M4).
- **Dónde:** D2.
- **Evidencia:** SeaweedFS corre con `server … -s3` (`docker-compose.dev.yml:55`). En ese modo levanta el master, el volume y el filer, sin autenticación en la red de los contenedores. D2 pone `shop` y `admin` en `backend` junto a `seaweedfs` y `postgres`. Separar los secretos («nunca ven `DB_PASSWORD`») no alcanza si un SSR comprometido puede borrar las imágenes por el filer.
- **Cambio propuesto:**
  - Dos redes. `app` (172.30.0.0/24, fija): `shop`, `admin` y `api`.
  - `data`: `api`, `postgres`, `seaweedfs` y `backup`.
  - `TRUST_PROXY` no cambia.
  - En la guía, cómo comprobarlo con `docker network inspect`.

#### PD-13. Con IPv6, el proxy de Docker puede dar la misma IP a todas las clientas (no comprobado en código)
- **Revisor:** 3 (M5).
- **Dónde:** D2 (puertos 80 y 443), D11, D12 y D14.
- **Qué está mal:** si el servidor recibe IPv6 y Docker no tiene IPv6, `docker-proxy` reenvía esas conexiones con la IP de su gateway. Esas clientas comparten el cupo por IP, y la puerta «dos redes no comparten el límite» puede pasar o fallar según el teléfono.
- **Cambio propuesto:** en D11 y D12, «no se crea registro `AAAA`». En `check-deploy`, avisar si el dominio resuelve a una IPv6. Comprobarlo en 6.8 con un teléfono que use IPv6.

#### PD-14. Copias guardadas más días de los que promete `/privacidad` (cruza con privacy-retention)
- **Revisores:** 9 (4), 3 (M7), 5 (PD-6).
- **Dónde:** production-deploy D7 («bajar la carpeta del día una vez por semana con `scp -r`») y Open Questions; privacy-retention D9 («Las copias de seguridad guardan lo borrado {backupDays} días más»).
- **Qué está mal:**
  - La copia semanal manual no rota ni está cifrada, y conserva nombres y teléfonos ya borrados.
  - Un destino externo con versiones o papelera también guarda más de `BACKUP_KEEP_DAYS` días.
  - La frase pública es falsa desde la primera semana.
- **Cambio propuesto:**
  - Reemplazar el `scp` por `rsync -a --delete $BACKUP_DIR <equipo>:` (un espejo que hereda la rotación) y exigir que esa copia esté cifrada.
  - La guía dice que el destino externo no guarda versiones más allá de `BACKUP_KEEP_DAYS`.
  - Si el dueño quiere copias largas, se decide abajo (preguntas) y cambia el texto de `/privacidad`.

#### PD-15. Restaurar una copia devuelve las cuentas que la clienta pidió borrar (cruza con privacy-retention)
- **Revisor:** 3 (M2), confirmado al consolidar.
- **Dónde:** production-deploy D8; privacy-retention, Risks («la pasada siguiente vuelve a borrar si siguen fuera del plazo»).
- **Qué está mal:**
  - La pasada solo vuelve a borrar lo que está fuera de plazo.
  - Una cuenta borrada a pedido (`DeleteAccountUseCase`, o el Gerente por WhatsApp) vuelve con la copia, hasta 14 días después, y nada la vuelve a borrar.
  - Un registro de borrados guardado en la misma base se pierde con el volcado viejo.
- **Cambio propuesto:**
  - Anotar cada borrado a pedido fuera de la base: una línea en `$BACKUP_DIR/borrados-a-pedido.log` con la fecha y el id de la cuenta, sin correo ni teléfono.
  - `restore.sh` imprime los borrados posteriores a la fecha restaurada, y la guía manda repetirlos con el panel.
  - Lo más simple es dejarlo como paso manual de la guía.

### Menores

1. **D9 y 1.5: cómo termina `check-deploy`** (revisores 5 y 4). D9 imprime «ok o la falla de cada punto» y 1.5 dice `process.exit(1)` «al primer error»: elegir uno. Definir:
   - qué IP prueba el punto 7 (la que resuelve `--tienda`, y desde el propio servidor no prueba el cortafuegos);
   - que `--inseguro` usa `NODE_TLS_REJECT_UNAUTHORIZED=0`.
2. **1.1 y D2: versiones fijas** (4, 5). D2 dice «la versión que prueba el ensayo» y 1.1 dice «la última estable el día de la tarea». Dejar la segunda y que 5.1 la anote.
3. **1.1: «seis servicios»** (5). `backup` es el séptimo; decir si lleva el ancla de registros.
4. **5.1: la sección «Ensayo» de `docs/operacion.md`** (4). Ni D12 ni 4.1 la crean; que la cree 4.1.
5. **6.5 y 6.6** (4). «Borrar el catálogo de semilla» no tiene comando. El inventario real falta en los insumos del grupo 6.
6. **1.4: orden de las comprobaciones de `restore.sh`** (4). Primero se valida la carpeta de la fecha y después `--si`. Hoy D8 (sin `--si` sale con 0) choca con la verificación 2. La verificación 2 de 1.2 necesita Docker instalado.
7. **D3: HSTS con `includeSubDomains`** (3). Si el dominio tiene otros subdominios sin HTTPS, quedan rotos por un año. Ver preguntas para el dueño.
8. **Límite de entrada al panel por correo** (3, m4). Desde internet se puede bloquear al Gerente (`login-throttler.guard.ts:10-14`). Aceptarlo en Risks y pedir en la guía una contraseña larga y cambiar `INITIAL_MANAGER_PASSWORD` después del primer ingreso.
9. **2.1, D10 y D15: `SeoHead.astro` no cambia** (1). Recibe `Omit<SeoInput,'origin'>` y reenvía `...rest` (`SeoHead.astro:6-9`). Quitarlo de la lista de archivos.
10. **D10: `twitter:title` es nueva** (1). Hoy `buildSeo` no la emite (`seo.ts:62-74`); decirlo.
11. **D5: `openssl rand -base64 48`** (1). Produce `+/=`, y esos valores van a JSON y a variables de rclone. Usar base64url, como el `.env.example` de la API.
12. **D5: `.gitignore`** (1). `.env*` ya ignora `deploy/.env` (`.gitignore:39-40`); solo falta `deploy/rclone.conf`.
13. **D3: bloque de código del Caddyfile sin lenguaje; 5.4 sin carril** (6, 7). Poner `caddyfile` y `[infra]`.
14. **Spec `shop-catalog-pages`: el título de compartir va como ADDED** (6). Ya existe «Each product has its own search and share tags». Pasarlo a MODIFIED con los tres escenarios vigentes más los dos nuevos.
15. **Escenarios «Plain HTTP», «www» y «HSTS» sin cita en ninguna tarea** (2, 6). Citarlos en 1.5 y 5.1.
16. **D8: imágenes** (5). Decir el orden de las copias y si se vacía el bucket. No hay riesgo de versiones viejas, porque cada revisión de imagen es una clave nueva.
17. **D13 y D14 repiten los pasos de la guía** (6). Dejar en el design la decisión y el criterio, y los pasos solo en `docs/operacion.md`.
18. **Proposal, último punto de What Changes** (6). «Tareas en dos grupos» es proceso, no un cambio, y el plan tiene seis grupos.
19. **Simplificaciones sin defecto** (8). Reducir `check-deploy` a lo que pide la puerta, quitar `--sin-construir` hasta que 5.1 lo necesite y unir 6.1 con 6.2 y 6.4 con 6.5. Opcionales.
20. **Términos** (7). «Dirección» nombra la IP, la URL y la dirección de entrega: usar «IP», «URL» y «dirección de entrega». «Registro» nombra el log, el registro de contenedor y el de accesos.
21. **Frases que envejecen o no se pueden verificar** (7). «Hoy» y «hasta ahora» sin fecha, «configuración de veinte líneas» (el Caddyfile tiene 27), «lo más simple», «buena latencia a Bolivia», «Se usa con `set -euo pipefail`» (sin actor).
22. **Context** (1). El paso con «Coolify» de `customer-accounts` es el 4.3, no el 4. `grep "TrustProxy"` y «sin IP» de 5.3 deberían citar el texto exacto que escribe la API.

---

## privacy-retention

### Bloqueante

#### PR-01. Las columnas nuevas `NOT NULL` sin valor por defecto rompen el alta de cuentas y las pruebas
- **Revisor:** 3 (m1); al consolidar se subió a bloqueante con evidencia nueva.
- **Dónde:** `tasks.md` 1.1 (`last_sign_in_at … NOT NULL DEFAULT now()` y después `DROP DEFAULT`; `seen_at` queda `NOT NULL` sin valor por defecto); Migration Plan paso 1; production-deploy D6 (migraciones en el paso 4 y `up` en el paso 5) y su vuelta atrás («`git checkout` y `install.sh`», que no deshace migraciones).
- **Evidencia:**
  - `services/api/src/accounts/infrastructure/persistence/typeorm-customer-accounts.repository.ts:75,88` inserta en `customer_accounts` sin `last_sign_in_at`, y ninguna tarea del plan cambia ese INSERT: 1.4 solo toca el almacén de sesiones. Después de 1.1, registrarse falla por `NOT NULL`. La propia prueba de 1.4 llama a `signUpCustomer`, así que 1.4 no puede terminar.
  - Las ayudas de prueba insertan clientas sin `seen_at`: `services/api/test/orders/orders-sql.ts:20,100`, `test/support/harness.e2e-spec.ts:29,91` y `test/orders/order-migrations.e2e-spec.ts:27`. Las e2e de pedidos y `pnpm check:full` (6.5) fallan.
  - En producción, entre el paso 4 y el 5 de `install.sh`, y después de una vuelta atrás de código, el `REGISTER` de hoy no escribe `seen_at` y todo pedido nuevo falla.
- **Cambio propuesto:** dejar `DEFAULT now()` en las dos columnas y quitar el `DROP DEFAULT` de 1.1. El relleno de `seen_at` sigue siendo un `UPDATE` aparte. Agregar una prueba en 1.1: un `INSERT` sin las columnas nuevas funciona.

### Mayores

#### PR-02. Todo comando de la API arranca también la pasada diaria
- **Revisor:** 1 (R1); al consolidar se amplió el alcance.
- **Dónde:** D5, D6; `tasks.md` 3.4 y 3.5.
- **Evidencia:**
  - Los comandos crean el contexto con `NestFactory.createApplicationContext(AppModule)` (`services/api/src/identity/infrastructure/cli/reset-password.ts:26`). Eso corre `onApplicationBootstrap` en todos los providers.
  - `ReservationSweeper` arranca su bucle en ese gancho (`reservation-sweeper.ts:31-35`), y `RetentionSweeper` copia esa forma.
  - `app.close()` espera a que termine la pasada en curso (`reservation-sweeper.ts:38-41`).
- **Efecto:**
  - Con `RETENTION_PURGE=on`, el comando sin `--aplicar`, que debería solo simular, corre además una pasada `APPLY`, y eso contradice DR «Command without flags».
  - Lo mismo pasa con `seed-manager.js` en cada `install.sh` y con `reset-password.js`.
  - Con `simulate`, cada comando suma una fila de más en `retention_runs`.
  - No borra más de lo que permite la regla (por eso es mayor y no bloqueante).
  - La verificación de 3.5 no lo detecta: el logger está en `['error']` y en desarrollo el valor es `simulate`.
- **Cambio propuesto:** que `RetentionSweeper` no arranque fuera del servidor HTTP. Por ejemplo, una variable `PROCESS_ROLE=cli` que ponen todos los comandos antes de `NestFactory`, o que `main.ts` llame al barrido de forma explícita. Agregar la prueba en 3.4.
  - Alternativa que además asegura que la copia del día exista antes de borrar (hoy el paso 4 del Migration Plan lo deja a mano): quitar el barrido y correr el comando desde `deploy/backup.sh`, después de verificar la copia del día.

#### PR-03. D1 puede borrar un pedido que todavía tiene una reserva pedida o activa
- **Revisor:** 3 (M1); al consolidar se acotó a REQUESTED y ACTIVE.
- **Dónde:** D1 y D3; spec `data-retention`, «A never-paid order is deleted».
- **Evidencia:**
  - `stock_reservations.holder_ref` y `stock_commands.holder_ref` apuntan al pedido sin clave foránea (`docs/database.dbml:129,278`).
  - D1 depende de `attention_reason` para no tocar los casos de stock. Cancelar un pedido `EXPIRED` sin pago limpia ese motivo sin mirar las reservas (`services/api/src/orders/domain/entities/order-cancel.ts:16,25`). Una liberación que falló puede dejar así la reserva `ACTIVE` en un pedido seleccionable.
  - Una reserva sin pedido retiene unidades para siempre.
  - Una venta (`SOLD`) siempre tiene `payment_claimed_at`, así que D1 ya la excluye.
  - `order_lines.reservation_status` ya existe (`dbml:426`).
- **Cambio propuesto:**
  - Sumar a D1 (en `purgeOrders` y en `count`): `NOT EXISTS (SELECT 1 FROM order_lines l WHERE l.order_id = o.id AND l.reservation_status IN ('REQUESTED','ACTIVE'))`.
  - Contar esos pedidos aparte en el informe.
  - Agregar el escenario «Order with a live reservation» y su caso en el contrato de 2.2.

#### PR-04. `ordersHeldByCase` nunca se llena en una pasada real
- **Revisores:** 6 (R1), 5 (PR-5).
- **Dónde:** D5, D10 y D11 (sin `countHeldByCase`); `tasks.md` 2.1 (lo define) y 2.4 (lo usa solo en `SIMULATE`).
- **Qué está mal:** DR «Case still open» pide que una pasada real cuente 1 pedido retenido. En `APPLY`, el informe y `retention_runs.orders_held_by_case` quedan sin ese número.
- **Cambio propuesto:** agregar `countHeldByCase` a D5, D10 y D11. En 2.4, `APPLY` también lo llama y lo pone en el informe, con su prueba.

#### PR-05. `createSession` no tiene transacción
- **Revisor:** 1 (R2).
- **Dónde:** D4; `tasks.md` 1.4 («en la misma transacción que inserta la sesión»).
- **Evidencia:** `services/api/src/accounts/infrastructure/persistence/typeorm-customer-session.store.ts:40-58` hace dos `dataSource.query` sueltos (DELETE e INSERT).
- **Cambio propuesto:** «envolver el DELETE, el INSERT y el UPDATE en `dataSource.transaction(...)`». También decir qué pasa si el UPDATE falla (la sesión no se crea).

#### PR-06. Depende de que `production-deploy` esté archivado, y eso exige el servidor real
- **Revisor:** 2 (M2).
- **Dónde:** `tasks.md:5`; `proposal.md`, «Depende de».
- **Qué está mal:** production-deploy se archiva después de 6.9, que necesita servidor, dominio y Google. Este plan solo usa lo que crean sus grupos 1 a 5 (`deploy/.env.example`, `docs/operacion.md` y `backup.sh`).
- **Cambio propuesto:** «grupos 1 a 5 de `production-deploy` aplicados». Los pasos 3 a 5 del Migration Plan pasan a un bloque «En el servidor», fuera del apply.

#### PR-07. El requisito nuevo de `customer-registry` contradice uno vigente
- **Revisor:** 2 (M3).
- **Dónde:** `specs/customer-registry/spec.md:6` («sin cambiar su teléfono ni su nombre») y el escenario «Registering again»; `tasks.md` 1.3.
- **Evidencia:** `openspec/specs/customer-registry/spec.md:21,27-29`: si la clienta no tenía nombre, registrar guarda el nuevo («Missing name completed»).
- **Cambio propuesto:** «sin cambiar su teléfono ni el nombre que ya tenía». En 1.3, la prueba registra dos veces un teléfono que ya tiene nombre.

#### PR-08. La puerta 4.1 usa rutas de otros planes sin nombrarlas
- **Revisor:** 4 (12).
- **Dónde:** `tasks.md` 4.1.
- **Qué está mal:**
  - «Ponerle una dirección por la ruta del personal de `order-delivery`» y «crear y pagar otro pedido» no dicen el método, la ruta ni el cuerpo.
  - «Con un `Logger` espiado» no dice qué se espía.
- **Cambio propuesto:** citar la ruta y el cuerpo de `order-delivery`, o sembrar `delivery_mode` y `delivery_address` con SQL, como hace 3.1. Espiar con `jest.spyOn(Logger.prototype, 'log' | 'warn' | 'error')`.

### Menores

1. **Spec «Each pass is recorded» frente a D7** (2, 5). D7 dice que una pasada que falla no guarda fila. Escribir «cada pasada que termina». La línea de error debería escribir la clase y el código del error, no el mensaje. Los valores de fila de Postgres suelen ir en `detail` y no en `message`, así que hoy no se ve un dato personal, pero conviene fijarlo.
2. **`/privacidad` sin bloque MODIFIED** (2). El requisito «The privacy policy is public and linked» (versión de `order-delivery`) no se modifica, y su escenario dice que los pedidos «quedan sin la cuenta» sin matiz. Agregar el bloque copiando ese requisito.
3. **D4: se borra una cuenta sin uso con un pedido abierto** (3). Excluir de `idleAccounts` las cuentas con pedidos `RESERVING`, `RESERVED` o `CONFIRMING`, o con `attention_reason`.
4. **6.1: §19 de ARCHITECTURE.md ya existe** (1). Es «cuentas de clienta» (`ARCHITECTURE.md:265`). Escribir «la siguiente sección libre» y verificar con `grep "^## "`.
5. **1.1: nombres de las ayudas de prueba** (1). `legacy-migrations.ts` exporta `newDataSource`, `undoUntil` y `restoreMigrations`. `undoLastMigration` y `runMigrations` son métodos de `DataSource`. Usar `undoUntil(db, '<nombre>')`.
6. **D9: «misma forma que `checkoutRules()`»** (1). Ese cliente tiene caché de 15 s y reintento (`checkout-rules.ts:24-59`). Decir «sin caché», o agregarla.
7. **3.2: cómo se obtiene el adaptador antes de que exista `PrivacyModule`** (4). Escribir `new AccountsEraserAdapter(app.get(DeleteAccountUseCase))`.
8. **4.2: 20 vueltas desde la misma IP** (4). Pueden chocar con `WEB_ORDER_LIMIT=20`. Usar `startApp({ env: { WEB_ORDER_LIMIT: '1000' } })`.
9. **1.3: «adelantar el reloj del fake»** (4). El fake de clientas no recibe un reloj; decir cómo se inyecta.
10. **3.5** (4, 2, 6):
    - correr las migraciones antes de la verificación 2;
    - DR «Command with the apply flag» no lo cita ninguna tarea;
    - aclarar si `--aplicar` ignora `RETENTION_PURGE=off`.
11. **Términos** (5).
    - «Pedido nunca pagado» no incluye `attention_reason` nulo, y D1 sí lo exige.
    - Agregar las equivalencias: pago anotado = `payment_claimed_at`, caso abierto = `attention_reason` no nulo.
    - El texto de `/privacidad` dice «se cancela o vence» y omite `REJECTED`: escribir «se cierra».
12. **Quién enciende el borrado** (5). «El Gerente pone `RETENTION_PURGE=on`», pero eso se hace por SSH. Escribir «quien opera el servidor, con el visto bueno del Gerente».
13. **D3 y 2.1: qué método borra qué clientas** (5). `purgeOrders` borra las de su lote y `purgeCustomers` las que ya estaban sin pedidos; decirlo en D3. `idleAccounts(cutoffs, 10000)` cuenta de menos en silencio: usar un `count`.
14. **D3: candados de 200 clientas por lote** (3). Retienen los pedidos nuevos de esas clientas mientras dura el lote. Bajar el lote a 50 o dejarlo en una constante.
15. **Simplificación** (8, 9). Bastaría un solo comando programado, sin barrido en proceso, sin tercer valor de `RETENTION_PURGE` y sin `retention_runs` (la línea del log alcanza). Los plazos podrían llegar a la tienda por `environment` en lugar de una ruta pública, y la concurrencia podría usar una transacción por pasada. Simular con el mismo SQL y `ROLLBACK` evita dos implementaciones de D1. Ninguna es un defecto; ver PR-02 para la que sí corrige uno.
16. **Vocabulario** (7). «Borrador de cuentas» se lee como *draft*: usar «eliminador» o el nombre del puerto. Elegir entre «pasada» y «barrido» y usar uno. «Se la vio» debería ser «se registró por última vez».
17. **Frases de relleno y números configurables escritos como fijos** (7). «Es mucho cambio…», «no cambia nada que importe», «Es lo que dice la regla», «90 días», «365 días».
18. **6.5 sin carril** (6, 7).

---

## shop-storefront-v2

### Mayores

#### SS-01. La tarjeta alta o baja pierde una de las dos líneas que exige el spec vigente
- **Revisor:** 2 (M1).
- **Dónde:** D3 («una línea de detalle: `scope`, si no `summary`, si no el precio»).
- **Evidencia:** `openspec/specs/shop-catalog-pages/spec.md:154-156`, «Card content», exige a la vez «Rojo · Talla 36» y «2 colores · Tallas 36, 37». El plan no modifica ese requisito.
- **Cambio propuesto:** reservar dos líneas fijas de detalle (`scope` y `summary`) y recalcular la franja. Si no, agregar el bloque MODIFIED de «Each card is a single touch target». En los dos casos, probar «Card content» con `tall` y `short` en 2.2.

#### SS-02. La puerta mide la página de producto, pero ninguna tarea la puede corregir
- **Revisores:** 8 (SS-4), 5 (SSV-6).
- **Dónde:** spec «The storefront meets its performance budget»; `tasks.md` 1.1 y 5.1; proposal («Cambiar el detalle del producto» está fuera).
- **Evidencia:** `apps/shop/src` no tiene `srcset` ni `sizes`, y la tarjeta usa la imagen `card` de 800×1000 en columnas de unos 170 px. Si `/p/<slug>` o el catálogo fallan en la línea base, 5.1 no tiene salida. Tampoco se dice qué `<slug>` medir.
- **Cambio propuesto:**
  - Agregar al final de 1.1 una decisión con la línea base: si `/p/` no cumple, una tarea de corrección dentro del change (`sizes` y `srcset` en `ProductCard` y en el detalle), o la pregunta al dueño (abajo).
  - Fijar el slug.
  - Decir que `--puerta` evalúa solo `/catalogo` y `/p/<slug>`, aunque 5.1 también pase `/`.

#### SS-03. No se define la disposición del bento
- **Revisor:** 5 (SSV-1).
- **Dónde:** D6, «Disposición»; `BentoTile` (`size: 'hero' | 'wide' | 'square'`).
- **Qué está mal:**
  - Faltan el `grid-template-areas` de `md` y `lg` y qué tamaño usa cada recuadro.
  - «Orden del documento = orden visual» en tres anchos, con recuadros que ocupan varias filas, no se puede probar como está.
- **Cambio propuesto:** una tabla de áreas por ancho (360, `md` y `lg`) con el tamaño de cada recuadro. Definir el orden visual por la esquina superior izquierda.

#### SS-04. «Cada recuadro es un solo enlace» choca con los grupos y con el botón de la marca
- **Revisor:** 5 (SSV-2).
- **Dónde:** proposal:12; spec `shop-storefront`:10; D6; 4.2 («un `a` por recuadro»).
- **Qué está mal:**
  - Las novedades y las categorías son grupos de hasta 4 enlaces cada uno.
  - El recuadro de marca es un enlace en toda su área y a la vez tiene el botón «Ver el catálogo».
- **Cambio propuesto:**
  - Definir «recuadro» como cada tarjeta. La marca, «Cómo comprar», el recojo y WhatsApp son recuadros, y las novedades y las categorías son grupos con encabezado.
  - «Ver el catálogo» es un `<span>` con estilo de botón dentro del enlace de la marca.
  - Reescribir el spec y la prueba de 4.2.

#### SS-05. El ancho de D2 no coincide con «un bloque en tableta»
- **Revisor:** 5 (SSV-4).
- **Dónde:** D2, «Ancho».
- **Qué está mal:** `repeat(auto-fill, minmax(min(100%, 22rem), 1fr))` no depende de puntos de corte. En una tableta de 768 px caben dos bloques (2 × 352 + 12 = 716 px), y el texto dice uno. `lg` no tiene valor.
- **Cambio propuesto:** columnas por punto de corte (1 bloque hasta `lg`, 2 desde `lg` = 1024 px) o quedarse con `auto-fill` y corregir el texto y el escenario «Wide screen».

#### SS-06. «Ves X de Y» necesita un total que el fragmento no trae
- **Revisor:** 5 (SSV-5).
- **Dónde:** D4 y D5 («Anuncio» y «Final»).
- **Cambio propuesto:** `CatalogChunk` lleva `data-total` (y la página también). `statusText` y `endText` lo leen de ahí. Probarlo en 2.2 y 3.1.

#### SS-07. El color `action` no existe en la tienda
- **Revisor:** 1 (S2).
- **Dónde:** D6 («único botón con el color de acción (`action`)») y D7.
- **Evidencia:** `apps/shop/src/styles/global.css:15-28` define `brand`, `brand-dark`, `brand-light`, `brand-soft`, `on-brand` y otros, pero no `action`. El botón de hoy es `bg-brand text-on-brand` (`index.astro:32`). D7 prohíbe tokens nuevos.
- **Cambio propuesto:** el principal es `bg-brand text-on-brand` y el secundario `border-2 border-brand-dark text-brand-dark` (`catalogo.astro:87`). Quitar `action`.

#### SS-08. Playwright en la tienda rompe el lint si no se tocan tres archivos más
- **Revisor:** 1 (S1).
- **Dónde:** `tasks.md` 1.1 y 1.2.
- **Evidencia:**
  - `apps/admin/eslint.config.mjs:7,10` ignora `test-results/**` y `playwright-report/**` y da globales a `e2e/**`; la tienda no lo hace.
  - `apps/admin/tsconfig.json` excluye esas carpetas; el de la tienda no.
  - `prettier --check .` revisaría los informes y `lighthouse/*.json`.
- **Cambio propuesto:** agregar a 1.2 los cambios de `apps/shop/eslint.config.mjs`, `apps/shop/tsconfig.json` y `apps/shop/.prettierignore`, copiando los del panel. En 1.1, ignorar `lighthouse/` en `.prettierignore`, o formatear los JSON.

#### SS-09. 1.1 no se puede ejecutar como está escrita
- **Revisor:** 4 (17); al consolidar se sumó el uso de `--`.
- **Dónde:** `tasks.md` 1.1.
- **Qué está mal:**
  - Lighthouse necesita Chrome, y el único Chromium que el plan instala llega en 1.2.
  - «Versión fija» no tiene número.
  - `scripts/lighthouse.test.mjs` aparece en «Pruebas» y no en «Archivos».
  - `node --test` no corre en el hook (`vitest.config.ts` solo toma `src/**/*.test.ts`).
  - `pnpm … lighthouse -- --base …` pasa un `--` que `parseArgs` toma como fin de las opciones. Otros planes del repo ya piden «sin `--`».
- **Cambio propuesto:**
  - Usar `CHROME_PATH` con el Chrome del equipo, o hacer 1.2 antes de 1.1.
  - Fijar la versión, listar el archivo de prueba y decir que se corre a mano.
  - Escribir el comando sin `--`.

#### SS-10. `ux-check` (5.2) corre después de medir la puerta (5.1)
- **Revisor:** 4 (18).
- **Qué está mal:** una corrección de 5.2 deja vieja la medición. «Se corrige en la tarea del grupo que lo causó» no tiene tope de intentos.
- **Cambio propuesto:** 5.2 antes de 5.1, o que 5.2 repita 5.1 si cambia algo visual. Tope de tres intentos; después se informa al dueño.

#### SS-11. La proposal y el spec dicen que la demo tiene bento y masonry; el design dice que no
- **Revisores:** 7 (M2), 5 (SSV-3).
- **Dónde:** proposal, «Why» («A los socios les gustaron la portada en bento y el catálogo en masonry de la demo»); spec `shop-storefront`, Purpose; design, Context (la rama `origin/demo/movil-first` «no tiene bento ni masonry»).
- **Cambio propuesto:** alinear el texto: la hoja de ruta pide bento y masonry, y de la demo aprobada se toma el aspecto. La pregunta de fondo es del dueño (abajo). No pude comprobar la rama: el consolidador no corre git.

### Menores

1. **D4: «`Cache-Control: public, max-age=15` (como el catálogo)» es falso** (1). El catálogo no fija `Cache-Control`; solo lo hacen `carrito`, `p/[slug]`, `pedido/[id]`, `robots.txt` y `sitemap.xml`. Presentarlo como decisión nueva.
2. **`Disallow: /catalogo/mas` sin escenario** (2). Está en otra capability y no en la del `robots.txt`. Agregar el escenario y citarlo en 2.2.
3. **D4: «Sin filtros válidos … responde 200 vacío»** (5, 2). Es ambiguo: ¿son filtros inválidos o la ausencia de filtros? Falta escenario. «Ver modelos anteriores» tampoco tiene escenario.
4. **El design no tiene `## Resumen`** (6, 7). Los otros 6 designs lo tienen.
5. **Open Questions en tabla** (6). Los otros planes usan viñetas.
6. **5.3 sin carril** (6, 7).
7. **D6 repite el spec** (6, 7). Copia los umbrales de 48 px y 12 px, y nombra «Hick» y «Fitts» sin explicarlos.
8. **`bentoCategories`** (5). Falta el desempate entre categorías con los mismos modelos (propuesta: alfabético).
9. **Recuadro de recojo** (5). No dice qué muestra si la configuración no tiene dirección u horario.
10. **1.1: «mediana de las cinco medidas»** (5). Decir que es la mediana de cada métrica por separado.
11. **Puertos 10016 y 10017** (1). Están libres y dentro del rango, pero no figuran en `ports.json`; anotarlos.
12. **1.2: `png.ts` del panel** (4). No se puede importar entre proyectos: copiarlo a `apps/shop/e2e/support/` y listarlo.
13. **D2 y D3: el alto de la franja de texto** (5). «Alto fijo en `rem`» no da el valor. Decir que lo fija 2.1 en `global.css`.
14. **D4: `pageSize` en `listQuery`** (1). Decir su lugar en el orden fijo y que no se manda con el valor por omisión.
15. **D3: el precio en la franja repite el precio flotante** (1). Aclarar que solo aparece en texto cuando no hay `view` (`ProductCard.astro:68`).
16. **Bloque incompleto de 3 tarjetas** (consolidador). La columna 2 solo tiene B y no termina a la altura de A + C, aunque D2 dice que «las dos columnas terminan a la misma altura». Decirlo en D2 y excluirlo de la prueba de bordes de 2.3.
17. **Alcance de Playwright** (8). Doce escenarios de navegador y una segunda base. La geometría sí necesita navegador; el recorrido sin JavaScript se puede probar sobre el HTML. Opcional.
18. **Ramas de la carga continua** (8). Tope, botón, reintento, foco y `replaceState`. Opcional: tope en 1 o solo botón.
19. **Fotos de las categorías tomadas de las 24 novedades** (8). Recuadros solo con texto evitan el caso «sin foto». Opcional.
20. **Un solo Chromium para Lighthouse y Playwright** (9). Opcional; confirmar que sirve para la puerta «Lighthouse de Chrome».
21. **D2: `grid-template-rows: auto minmax(0,1fr) auto`** (9). Quitaría la fórmula con `cqi`, pero no está comprobado: probarlo en 2.3 antes de adoptarlo. La fórmula actual es correcta: fila 2 = (w − 2·pad)/4 − gap.
22. **Estilo** (7). Faltan tildes en los textos de `shop-catalog-pages` que este change toca («pagina», «catalogo», «mas») y las comillas están mezcladas. Hay afirmaciones sin cifra: «más que el catálogo esperado», «cansa la memoria», «las fotos ya llevan el zapato al centro», «script pequeño».

---

## Hallazgos descartados

- **Revisor 1, S7 (copiar `start-api.mjs` del panel):** se apoyaba en que el archivo está modificado en el árbol de trabajo. Es trabajo a medio hacer fuera de estos planes.
- **Revisor 8, PR-5 (dependencias «sin proponer»):** es un desfase de la tabla de avance del ROADMAP, no de este plan.
- **Revisor 1, R6 (`/privacidad` sin la dirección de entrega):** la dependencia de `order-delivery` ya está declarada.
- **Revisor 4, 13 (el script `retention` sin escribir):** D5 da la línea exacta. Lo único válido (correr migraciones antes) va en el menor 10 de privacy-retention.
- **Revisor 4, 5 (`imagenes/` como bucket):** se fusionó en PD-01. El texto de D8 es ambiguo, no está equivocado en el fondo.
- **Revisor 5, PD-5 (una imagen sobrescrita vuelve vieja):** las revisiones de imagen son claves nuevas e inmutables; quedó como menor 16.
- **Revisor 5, PR-1 (datos personales en la línea de error):** con un error de Postgres, los valores van en `detail` y no en `message`. Quedó como menor 1.
- **Revisor 3, M1, parte de `SOLD`:** una venta siempre tiene `payment_claimed_at`, que D1 ya excluye. Quedó la parte de REQUESTED y ACTIVE (PR-03).
- **Revisor 9, límite de entrada del panel por IP:** el propio revisor lo descartó. El límite va por correo, y el riesgo que queda está en el menor 8 de production-deploy.

## Preguntas que solo el dueño puede contestar

- **Imágenes en producción: SeaweedFS o disco.** `MEDIA_STORAGE=disk` ya existe (`DiskMediaStorage`), y con él salen del plan SeaweedFS, el servicio `rclone`, las claves S3 y la mitad de D7 y D8; también desaparecen PD-09 y buena parte de PD-12. `services/api/ARCHITECTURE.md:183` declara SeaweedFS para producción. Opciones: (a) SeaweedFS como está; (b) disco, con copia por `tar` o `rsync`. Los revisores 8 y 9 recomiendan (b).
- **Cuentas sin uso.** La hoja de ruta las pone en «Se construye», pero «qué se borra y cuándo» sigue «sin fijar». Opciones: (a) construirlo ahora con 365 días; (b) separarlo y aplicar solo pedidos y clientas, que es lo que pide la puerta.
- **Copias más largas que `BACKUP_KEEP_DAYS`.** ¿Quiere guardar copias manuales o externas más de 14 días? Si sí, `/privacidad` tiene que decirlo (PD-14).
- **Otros subdominios del dominio.** ¿Va a tener correo u otros sitios bajo el mismo dominio sin HTTPS? Eso decide si HSTS lleva `includeSubDomains`.
- **Bento y masonry.** La demo aprobada no los tiene (según el design). ¿Se mantienen, como dice la hoja de ruta, o se toma la portada y el catálogo de la demo?
- **Puerta de `shop-storefront-v2` en `/p/`.** Si la línea base del detalle no cumple: (a) se corrige dentro de este change; (b) la puerta se mide solo en el catálogo; (c) un change aparte.
