# Design

## Resumen

La tienda, el panel, la API y PostgreSQL corren en una sola máquina con `docker compose`, detrás de Caddy, que obtiene y renueva los certificados solo. Las imágenes van a disco, en un volumen. Un script instala o actualiza, otro copia cada día la base y las imágenes y otro las restaura sin tocar la base viva hasta que la copia cargó bien. La guía `docs/operacion.md` lleva todo a comandos. La tienda pone el precio en el título que leen WhatsApp y las redes, y el panel reconoce su dominio detrás del proxy. Todo lo que no necesita el servidor se ensaya en Docker Desktop de la máquina de desarrollo; lo que necesita el servidor, el dominio y la cuenta de Google queda en el último grupo de tareas. El motivo está en `proposal.md`.

Los encabezados `## Context`, `## Goals / Non-Goals`, `## Decisions`, `## Risks / Trade-offs`, `## Migration Plan` y `## Open Questions` son los del formato de OpenSpec y quedan en inglés.

## Context

Verificado en el código el 2026-12-15:

- **Imágenes de contenedor propias.** `services/api/Dockerfile`, `apps/shop/Dockerfile` y `apps/admin/Dockerfile` construyen en etapas sobre `node:26-alpine` con `pnpm@12.18.0`, trabajan en `/app` y corren como el usuario `node`. La tienda y el panel fijan `HOST=0.0.0.0` y sus puertos (10012 y 10011). La tienda recibe `ARG SITE_URL` para `security.allowedDomains` (`web-order-flow` D8). El `Dockerfile` de la API documenta en un comentario cómo correr las migraciones y los comandos sin pnpm.
- **`SITE_URL` se lee dos veces en la tienda.** Al construir, para `allowedDomains` (`apps/shop/astro.config.mjs`), y al ejecutar, en `siteOrigin()` (`apps/shop/src/lib/seo.ts`), para `canonical`, `og:url`, `og:image`, `robots.txt` y `sitemap.xml`.
- **El panel no tiene `security`.** `apps/admin/astro.config.mjs` usa los valores por defecto de Astro, con `checkOrigin` encendido; la subida de imágenes (`MediaBoard.tsx`) manda `multipart/form-data` al proxy del panel. Detrás de un proxy con HTTPS, Astro arma la URL de la petición con `http` salvo que `allowedDomains` reconozca el dominio, y el `Origin` del navegador no coincide: es el caso que `web-order-flow` D8 resolvió en la tienda.
- **Configuración de la API** (`services/api/src/shared/infrastructure/config/env.schema.ts`): valores por defecto de desarrollo (`DB_HOST=localhost`, `DB_PORT=10001`, `DB_USER=clic_moda`, `DB_NAME=clic_moda`, `MEDIA_STORAGE=disk`, `MEDIA_DISK_DIR=.media`); `SHOP_PUBLIC_URL` real obligatoria con `NODE_ENV=production`; `TRUST_PROXY` acepta una lista de IP (`parseTrustProxy`). `configureHttp` escribe «Llegó X-Forwarded-For desde una dirección en la que no se confía (TRUST_PROXY)» y `WebOrderThrottlerGuard` escribe «Pedido web sin IP de la clienta: revisa el proxy y TRUST_PROXY». `GET /health` responde sin sesión. Comandos compilados: `dist/identity/infrastructure/cli/seed-manager.js` y `dist/seed/seed-catalog.js` (el que corre `seed:catalog`).
- **Imágenes guardadas.** `DiskMediaStorage` (`services/api/src/media/infrastructure/storage/disk-media-storage.ts`) guarda cada archivo bajo `MEDIA_DISK_DIR`; `S3MediaStorage` usa SeaweedFS. Cada revisión de una imagen es una clave nueva que no se sobrescribe. `services/api/ARCHITECTURE.md` (sección de medios) y la fila «Imágenes» de «Puertos y adaptadores» en `openspec/ROADMAP.md` dicen que producción usa SeaweedFS.
- **Desarrollo.** `docker-compose.dev.yml` levanta Postgres y SeaweedFS con puertos en `127.0.0.1`; no cambia con este plan.
- **Vista previa.** `buildSeo` emite `og:title` igual al título de la página y no emite `twitter:title`. La imagen es el formato `link` (1200×630, JPEG, hasta 300 KB, spec `media-share-formats`).
- **`check:proxy`** (`apps/shop/scripts/check-proxy.mjs`) prueba, contra la tienda construida, la IP que recibe la API y el 403 de un formulario de otro sitio, con una API de mentira.
- **`customer-accounts`**, Migration Plan, paso 4.3, nombra «Coolify» como lugar de las claves en producción; este plan lo reemplaza por `deploy/.env`.
- **Semilla.** `db:seed:catalog` carga 9 productos (`services/api/src/seed/demo-catalog.data.ts`). `scripts/seed-photos.mjs` sube fotos por la API: recibe una carpeta, `PHOTOS_EMAIL`, `PHOTOS_PASSWORD` y `API_URL`, y solo usa módulos de Node.
- **Entrada al panel.** El límite de intentos de entrar va por correo (`login-throttler.guard.ts`): desde internet, alguien puede bloquear un rato la entrada del Gerente.

### Términos

- **Ensayo local:** seguir la guía en Docker Desktop de la máquina de desarrollo (Windows), sin máquina virtual, con `docker compose`, los dominios `tienda.localhost` y `panel.localhost` y certificados de la CA local de Caddy. Los scripts corren en Git Bash.
- **Servidor real:** la máquina que compren los socios, con el dominio apuntado.
- **Instalación cronometrada** (una sola definición, la de la puerta): el cronómetro empieza en el primer comando de la guía sobre un servidor limpio, con Docker sin instalar, y termina al entrar al panel por HTTPS como Gerente. Cuenta instalar Docker, clonar, completar `deploy/.env` con los valores ya preparados y `deploy/install.sh`. Quedan fuera cargar el catálogo y `deploy/check.sh`. Se mide solo en el servidor real (grupo 6).
- **IP:** la dirección de red. **URL:** la dirección de una página. **Dirección de entrega:** la de un pedido a domicilio.
- **Log de contenedor:** lo que cada servicio escribe en su salida. **Registro de accesos:** el log por petición de un proxy (este plan no lo tiene).

## Goals / Non-Goals

**Goals:**
- Una instalación que una sola persona técnica levanta, actualiza, copia y restaura con comandos escritos.
- Que nada salvo el proxy quede expuesto, que la base solo la vea la API y que la IP de la clienta llegue a la API.
- Que toda copia, en el servidor o fuera, dure como máximo `BACKUP_KEEP_DAYS` días.
- Que todo lo que no necesita el servidor real quede hecho y probado antes de comprarlo.

**Non-Goals:** alta disponibilidad, despliegue automático, monitoreo con alertas, CDN, cambiar el comportamiento de la API.

## Decisions

### D1. Una máquina con `docker compose` y Caddy

Producción es `docker-compose.prod.yml`, en la raíz, con `name: clic-moda-prod` y una sola `deploy/.env`. El nombre es distinto del `clic-moda` de `docker-compose.dev.yml`: así levantar producción en la máquina de desarrollo (el ensayo) no reemplaza los contenedores de Postgres y SeaweedFS de desarrollo ni comparte sus volúmenes; los volúmenes de producción son `clic-moda-prod_pgdata`, `_media`, `_caddy_data` y `_caddy_config`. Caddy hace de proxy y obtiene los certificados de Let's Encrypt.

**Por qué Caddy:** HTTPS automático con renovación, redirección de HTTP a HTTPS (308) por defecto y un `Caddyfile` de menos de 30 líneas. Por defecto reemplaza `X-Forwarded-For` con la IP que le llega cuando la petición no viene de un proxy de confianza, y no escribe registro de accesos si no se le pide.

**Alternativas descartadas:** Coolify **para producción**, que nombraba `customer-accounts`: suma un panel, una base y un agente propios para administrar cinco contenedores (la demo sí corre en un Coolify que ya existe, D19). nginx con certbot: dos piezas y un cron de renovación para lo mismo. Una plataforma administrada por servicio: cobra por servicio, separa la base de la API y obliga a elegir proveedor.

### D2. Imágenes en disco

Decisión de este diseño: en producción la API guarda las imágenes con `DiskMediaStorage` (`MEDIA_STORAGE=disk`, `MEDIA_DISK_DIR=/data/media`) en el volumen `media`. Salen de producción SeaweedFS, rclone y las claves S3. Desarrollo sigue con SeaweedFS.

- `services/api/Dockerfile` suma, antes de `USER node`, `RUN mkdir -p /data/media && chown node:node /data/media`: un volumen nuevo toma el dueño de la carpeta de la imagen y la API puede escribir.
- **Por qué disco:** una máquina, un catálogo chico (menos de 200 modelos) y un solo cliente del almacenamiento. Las claves de imagen nunca se sobrescriben, así que copiar la carpeta en caliente da un estado coherente, y restaurarla es extraer un archivo.
- **Alternativa descartada:** SeaweedFS como en desarrollo. Suma un servicio sin autenticación en la red interna, claves S3, rclone y un paso de copia por S3, sin ganar nada con una sola máquina.
- La tarea 1.6 actualiza `services/api/ARCHITECTURE.md` y la fila «Imágenes» de «Puertos y adaptadores» en `openspec/ROADMAP.md`.

### D3. Servicios, redes y variables

| Servicio | Imagen | Redes | Volúmenes |
|---|---|---|---|
| `caddy` | `caddy:<versión fija>-alpine` | `edge` | `caddy_data`, `caddy_config`, `deploy/Caddyfile` (solo lectura); publica `80:80` y `443:443` |
| `shop` | `clic-moda-shop:prod`, de `apps/shop/Dockerfile` | `edge`, `app` (172.30.0.10) | ninguno |
| `admin` | `clic-moda-admin:prod`, de `apps/admin/Dockerfile` | `edge`, `app` (172.30.0.11) | ninguno |
| `api` | `clic-moda-api:prod`, de `services/api/Dockerfile` | `app`, `data` | `media:/data/media` |
| `postgres` | `postgres:<versión fija>-alpine` | `data` | `pgdata` |
| `herramientas` | `clic-moda-herramientas:prod`, de `deploy/herramientas/Dockerfile`; perfil `herramientas` | `salida` | `media:/datos/imagenes`, `registro:/datos/registro` (solo lectura, de `privacy-retention`), `${BACKUP_DIR}:/copias`, `deploy/offsite_key:/llave` (solo lectura) |

- **Redes:** `edge` (Caddy, tienda y panel); `app`, con `ipam` fijo `172.30.0.0/24` (tienda, panel y API; no es `internal`, porque la API sale a Google); `data`, `internal: true` (API y Postgres); `salida` (solo `herramientas`, para el envío fuera del servidor). La tienda y el panel no alcanzan Postgres; Postgres no sale a internet.
- **`herramientas`:** `alpine:<versión fija>` con `rsync`, `openssh-client`, `openssl` y `tar` (`apk add --no-cache`). Hace todo el trabajo de archivos de las copias, así el equipo anfitrión solo necesita `bash` y Docker, en Linux y en Git Bash. `docker compose build` omite los servicios con perfil: `install.sh` la construye con `--profile herramientas` y, con `--sin-construir`, comprueba que las cuatro imágenes propias existen.
- **`TRUST_PROXY=172.30.0.10`:** solo la tienda reenvía la IP de la clienta. El panel no manda `X-Forwarded-For`.
- **Variables por servicio,** con `environment` y valores de `deploy/.env` interpolados por `--env-file`. Ningún servicio usa `env_file`, así cada uno ve solo lo suyo:

| Servicio | Fijas en el compose | De `deploy/.env` |
|---|---|---|
| `caddy` | — | `SHOP_DOMAIN`, `ADMIN_DOMAIN`, `ACME_EMAIL`, `CADDY_LOCAL_CERTS` |
| `postgres` | — | `POSTGRES_USER: ${DB_USER}`, `POSTGRES_DB: ${DB_NAME}`, `POSTGRES_PASSWORD: ${DB_PASSWORD}` |
| `api` | `NODE_ENV=production`, `PORT=10010`, `DB_HOST=postgres`, `DB_PORT=5432`, `MEDIA_STORAGE=disk`, `MEDIA_DISK_DIR=/data/media`, `TRUST_PROXY=172.30.0.10`, `SHOP_PUBLIC_URL=https://${SHOP_DOMAIN}` | `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `AUTH_JWT_KEY`, `INITIAL_MANAGER_EMAIL`, `INITIAL_MANAGER_PASSWORD`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `WEB_ORDER_LIMIT: ${WEB_ORDER_LIMIT:-20}` |
| `shop` | `API_URL=http://api:10010`, `SITE_URL=https://${SHOP_DOMAIN}`; `build.args.SITE_URL` igual | — |
| `herramientas` | — | `BACKUP_KEEP_DAYS`, `BACKUP_OFFSITE`, `BACKUP_PASSPHRASE` |
| `admin` | `API_URL=http://api:10010`, `SITE_URL=https://${ADMIN_DOMAIN}`, `SHOP_URL=https://${SHOP_DOMAIN}`; `build.args.SITE_URL` igual | — |

- **Salud y orden:** `postgres` con `pg_isready`; `api` con `wget -qO- http://127.0.0.1:10010/health`; `shop` y `admin` dependen de `api` sano; `caddy` de `shop` y `admin`.
- **Reinicio:** `restart: unless-stopped` en los cinco servicios largos; `herramientas` no lo lleva.
- **Logs de contenedor:** `logging: { driver: json-file, options: { max-size: 10m, max-file: '5' } }` con un ancla YAML en los seis servicios, `herramientas` incluido.
- **Versiones fijas:** la tarea 1.1 fija cada etiqueta de terceros en la última versión estable del día de la tarea, con un comentario `# probado el AAAA-MM-DD`; el ensayo (5.1) anota las versiones que probó.

### D4. `deploy/Caddyfile`

```caddyfile
{
	email {$ACME_EMAIL}
	{$CADDY_LOCAL_CERTS}
}

(comun) {
	encode zstd gzip
	header {
		Strict-Transport-Security "max-age=31536000"
		-Server
	}
}

{$SHOP_DOMAIN} {
	import comun
	reverse_proxy shop:10012
}

www.{$SHOP_DOMAIN} {
	redir https://{$SHOP_DOMAIN}{uri} permanent
}

{$ADMIN_DOMAIN} {
	import comun
	reverse_proxy admin:10011
}
```

- Sin directiva `log`: no hay registro de accesos (`web-order-flow`, Migration Plan paso 3).
- HSTS sin `includeSubDomains` ni `preload` (decisión de este diseño): otros subdominios del dominio, si algún día existen, no quedan obligados a HTTPS.
- `CADDY_LOCAL_CERTS` vale `local_certs` en el ensayo local y queda vacía en el servidor real.
- `reverse_proxy` entrega el `Host` original y `X-Forwarded-Proto: https`, y reemplaza `X-Forwarded-For` por la IP que le llega. La tienda toma el último valor (`web-order-flow` D8).

### D5. Dominios públicos de la tienda y el panel

- `SITE_URL` llega a la tienda y al panel como argumento de construcción **y** como variable al ejecutar (D3).
- `apps/admin/src/lib/allowed-domains.ts` copia `allowedDomainsFrom` de la tienda (cada proyecto es independiente) y `apps/admin/astro.config.mjs` declara `security: { checkOrigin: true, allowedDomains: allowedDomainsFrom(process.env.SITE_URL) }`. `apps/admin/Dockerfile` suma `ARG SITE_URL` antes de `pnpm build`.

**Por qué:** detrás de HTTPS, toda subida y todo formulario del panel recibiría 403 (Context). El ensayo lo comprueba subiendo una foto (5.3).

### D6. `deploy/.env`

`deploy/.env.example` (versionado) es la lista completa y no copia `services/api/.env.example`: lo que el compose fija (D3) no va en el archivo. `deploy/.env` (ya ignorada por la regla `.env*` de `.gitignore`, permisos 600) la completa. `.gitignore` suma `deploy/offsite_key`, la llave SSH del destino externo. Grupos:

- **Dominios y certificados:** `SHOP_DOMAIN`, `ADMIN_DOMAIN`, `ACME_EMAIL`, `CADDY_LOCAL_CERTS`.
- **Base:** `DB_USER=clic_moda`, `DB_NAME=clic_moda`, `DB_PASSWORD`.
- **API:** `AUTH_JWT_KEY`, `INITIAL_MANAGER_EMAIL`, `INITIAL_MANAGER_PASSWORD`, `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` (vacías hasta el grupo 6), `WEB_ORDER_LIMIT=20`.
- **Copias:** `BACKUP_DIR=/var/backups/clic-moda`, `BACKUP_KEEP_DAYS=14`, `BACKUP_OFFSITE` (vacía, o `usuario@equipo:/ruta`) y `BACKUP_PASSPHRASE` (obligatoria si `BACKUP_OFFSITE` no está vacía).

Cada clave se genera con `openssl rand -base64 48 | tr '+/' '-_' | tr -d '='` (base64url, sin `+`, `/` ni `=`), y el ejemplo trae ese comando.

### D7. Los scripts comparten un encabezado

`deploy/lib.sh`, que cargan los demás con `. "$(dirname "$0")/lib.sh"`:

- `set -euo pipefail`; `export MSYS_NO_PATHCONV=1` (en Git Bash, evita que las rutas de los contenedores se conviertan en rutas de Windows; en Linux no hace nada);
- `cd` a la raíz del repositorio desde la ruta del script;
- lee `deploy/.env` con `set -a; . deploy/.env; set +a`;
- `compose() { docker compose -f docker-compose.prod.yml --env-file deploy/.env "$@"; }` (el nombre del proyecto sale de `name:`);
- `tools() { compose run --rm -T herramientas "$@"; }`;
- `step "<texto>"` imprime `==> <texto>` y lo guarda en `STEP` para los mensajes de error.

### D8. Instalar y actualizar

`deploy/install.sh` sirve para la primera vez y para cada actualización:

1. Comprueba primero `deploy/.env`: que existe y que no están vacías `SHOP_DOMAIN`, `ADMIN_DOMAIN`, `ACME_EMAIL`, `DB_USER`, `DB_NAME`, `DB_PASSWORD`, `AUTH_JWT_KEY`, `INITIAL_MANAGER_EMAIL`, `INITIAL_MANAGER_PASSWORD` y `BACKUP_DIR`, y `BACKUP_PASSPHRASE` si hay `BACKUP_OFFSITE`. Si falta una, la nombra y sale con 1 antes de llamar a Docker. Después comprueba `docker` y `docker compose version` (v2.30 o más).
2. Crea `$BACKUP_DIR` con permisos 700 (`mkdir -p` y `chmod`; el script se corre con `sudo` porque `/var/backups/` es de root); si no existe `deploy/offsite_key`, la crea vacía con permisos 600 (montar un archivo que no existe crearía una carpeta).
3. `compose --profile herramientas build` (se salta con `--sin-construir`, que en su lugar falla diciendo cuál de `clic-moda-shop`, `clic-moda-admin`, `clic-moda-api` o `clic-moda-herramientas` falta con la etiqueta `:prod`).
4. `compose up -d --wait postgres`.
5. Migraciones: `compose run --rm api node node_modules/typeorm/cli.js migration:run -d dist/shared/infrastructure/database/data-source.js`.
6. `compose up -d --wait`.
7. Primer Gerente: `compose run --rm api node dist/identity/infrastructure/cli/seed-manager.js` (si ya existe, no hace nada).
8. Avisa si falta `/etc/cron.d/clic-moda` (solo en Linux) o si `BACKUP_OFFSITE` está vacía.
9. Imprime `Listo en <m> min <s> s` con `$SECONDS`.

**Construir en el servidor:** no necesita un registro de imágenes; por eso el mínimo es 4 GB de RAM (D13). `--sin-construir` es la salida si la instalación cronometrada pasa de 15 minutos: construir en otra máquina y pasar las imágenes con `docker save … | ssh <servidor> docker load`. **Alternativa descartada:** un registro de imágenes; es una cuenta más que mantener.

### D9. Copia diaria

`deploy/backup.sh`, que corre el cron `deploy/cron/clic-moda` (`CRON_TZ=America/La_Paz`, `PATH` completo, `15 3 * * * root /opt/clic-moda/deploy/backup.sh >> /var/log/clic-moda-backup.log 2>&1`). En el ensayo se corre a mano. Una función por paso:

1. `D="$BACKUP_DIR/$(date +%F)"`; `umask 077`; crea la carpeta (si ya existe, la segunda copia del día reemplaza sus archivos solo cuando la nueva quedó completa, ver abajo).
2. **Base** (`dump_database`): borra un `base.dump.parcial` que haya quedado de antes; `compose exec -T postgres pg_dump -U "$DB_USER" -Fc "$DB_NAME" > "$D/base.dump.parcial"`; después `compose exec -T postgres pg_restore --list < "$D/base.dump.parcial" > /dev/null` y, solo entonces, `mv` a `base.dump`. Si falla, borra el `.parcial` y sale con 1: un `base.dump` bueno del mismo día no se pisa.
3. **Imágenes** (`dump_images`): lo mismo con `imagenes.tar.gz`: `tools sh -c` escribe `imagenes.tar.gz.parcial` con `tar -cz -C /datos/imagenes .`, lo comprueba con `gzip -t` y recién entonces lo mueve (`tar` sale con 1 si un archivo cambió mientras lo leía: no es un error). Si falla, borra el `.parcial` y sale con 1.
4. **Limpieza** (`prune`): borra en `$BACKUP_DIR` las carpetas de primer nivel llamadas `AAAA-MM-DD` o `antes-de-restaurar-*` que ya cumplieron `BACKUP_KEEP_DAYS` días: `find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d \( -name '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' -o -name 'antes-de-restaurar-*' \) -mmin +$((BACKUP_KEEP_DAYS * 1440 - 720)) -exec rm -rf {} +`. Con `-mtime +14` una copia viviría 16 días con una corrida diaria; con el umbral de `BACKUP_KEEP_DAYS * 1440 - 720` minutos, la de hace 14 días (20160 min) se borra, la de hace 13 (18720) sigue, y con `BACKUP_KEEP_DAYS=1` la recién hecha no se borra. `BACKUP_DIR` se valida en `lib.sh` (no vacío, absoluto, sin `..`, ni `/` ni una carpeta del sistema) antes de cualquier `rm -rf`; otras carpetas de `BACKUP_DIR` no se tocan.
5. **Fuera del servidor** (`send_offsite`, D11), si `BACKUP_OFFSITE` no está vacía.
6. **Resumen** (`report`): la fecha, el tamaño de `base.dump` y de `imagenes.tar.gz`, y «La copia no salió del servidor» si no hay destino.

- **Por qué la base primero:** toda imagen que la base nombra ya estaba guardada al hacer el volcado; las claves nunca se sobrescriben, así que la copia de imágenes de después la incluye.
- **Por qué un archivo entero por día:** con un catálogo chico pesa poco (14 copias de 500 MB son 7 GB de los 40 del mínimo), y restaurar una fecha no depende de otras.
- **Las claves no van en la copia:** `deploy/.env` se guarda aparte, en el gestor de contraseñas del dueño. Sin ella, una copia no se puede restaurar en otro servidor.
- **`privacy-retention` suma** `dump_erasures` (en `lib.sh`, también en `save_current`): copia el registro de cuentas borradas del volumen `registro` a `cuentas-borradas.log` en la carpeta del día, leyéndolo desde `herramientas` (volumen en solo lectura) para que la copia no dependa de que la API corra; con el mismo `.parcial` y `mv`, y un archivo vacío si el registro aún no existe. `restore.sh` une ese registro con el del servidor antes de levantar y vuelve a aplicar los borrados después (D10, `privacy-retention` D11).

### D10. Restaurar sin tocar la base viva hasta el final

`deploy/restore.sh <AAAA-MM-DD> [--si]`:

1. Valida que existen `$BACKUP_DIR/<fecha>/base.dump` y `imagenes.tar.gz`; si no, sale con 1 nombrando la fecha. Esta validación va antes de mirar `--si`.
2. Sin `--si`: dice qué reemplaza (la base y las imágenes que no estén en la copia siguen; ver abajo) y sale con 0 sin tocar nada.
3. Con `--si`, en funciones de una tarea cada una; cualquier error detiene el script (`set -e`, una trampa `ERR` que dice en qué paso se detuvo y las señales `INT`, `TERM` y `HUP`, que pasan por el mismo camino de error, una sola vez). Antes de tocar nada, `check_leftover` comprueba que no exista `clic_moda_anterior`, la base viva de una restauración anterior que no terminó de limpiarse: si existe, el script se detiene, explica de dónde viene y da los comandos para conservarla con otro nombre o borrarla.
   1. **Guarda el estado actual** (`save_current`): `dump_database` y `dump_images` de D9 en `$BACKUP_DIR/antes-de-restaurar-<AAAA-MM-DDTHHMM>/`. Esa carpeta rota como las demás.
   2. **Carga la copia en una base aparte** (`load_copy`): `DROP DATABASE IF EXISTS clic_moda_restaurando`, `CREATE DATABASE clic_moda_restaurando OWNER "$DB_USER"` y `pg_restore --no-owner --exit-on-error -d clic_moda_restaurando < base.dump`. Si falla, borra `clic_moda_restaurando` y sale con 1: la base viva no cambió.
   3. **Para la tienda, el panel y la API** (`compose stop shop admin api`). Desde aquí, si algo falla o llega una señal antes del cambio, vuelven a levantarse.
   4. **Imágenes** (`restore_images`): `tools tar -xzp -C /datos/imagenes -f /copias/<fecha>/imagenes.tar.gz`. Agrega las que falten; las de más no las nombra ninguna fila y no se ven. Nada se borra.
   5. **Cambia de base** (`swap_databases`): en una sola llamada a `psql` y una transacción, corta las conexiones a las bases (`pg_terminate_backend(pid, 5000)` espera a que cada sesión termine), `ALTER DATABASE "$DB_NAME" RENAME TO clic_moda_anterior` y `ALTER DATABASE clic_moda_restaurando RENAME TO "$DB_NAME"`.
   6. **Migraciones** sobre la base restaurada (una copia vieja con código nuevo). Si fallan, deshace el cambio de nombres, levanta las apps y sale con 1. Al terminar bien, la copia queda confirmada y ya no se vuelve atrás.
   7. `compose up -d --wait`, `DROP DATABASE clic_moda_anterior` (su estado ya está en el paso 1) e imprime `Restaurada la copia del <fecha> en <m> min <s> s`.
   8. **Si algo falla o llega una señal**, `on_failure` decide por el estado real, consultando `pg_database` (no por variables, que no ven una conexión cortada justo tras confirmar el cambio): sin `clic_moda_anterior`, borra `clic_moda_restaurando`, levanta las apps y dice que la tienda quedó con los datos de antes; con `clic_moda_anterior`, deshace el cambio de nombres, vuelve a consultar y dice lo que de verdad quedó. Si no pudo deshacerlo (o no pudo consultar), no borra ninguna base, deja las apps detenidas e imprime los comandos exactos para volver a mano. Si falla después de confirmar las migraciones, dice que la copia ya quedó restaurada, que los servicios no levantaron (si es el caso) y que la base anterior sigue en `clic_moda_anterior`.
- En un servidor nuevo, la restauración va después de `install.sh`.
- `privacy-retention` suma después del paso 7 volver a aplicar los borrados de cuentas pedidos después de la fecha de la copia.

### D11. Copia fuera del servidor

Decisión de este diseño: un destino opcional por `rsync` sobre SSH, con la misma retención.

- `send_offsite` corre solo si `base.dump` e `imagenes.tar.gz` del día existen y no están vacíos. Todo pasa dentro de `herramientas` (`tools sh -c …`), con la llave `/llave` y `-o StrictHostKeyChecking=accept-new -o UserKnownHostsFile=/copias/.known_hosts`.
- Empaqueta la carpeta del día en un archivo cifrado con fecha: `tar -C /copias -cf - <fecha> | openssl enc -aes-256-cbc -pbkdf2 -salt -pass env:BACKUP_PASSPHRASE -out /copias/clic-moda-<fecha>.tar.enc`; lo sube con `rsync -a` a `$BACKUP_OFFSITE/` y borra el archivo local.
- Poda en el destino por antigüedad, nunca en espejo: `ssh <equipo> find <ruta> -maxdepth 1 -name 'clic-moda-*.tar.enc' -mmin +$((BACKUP_KEEP_DAYS * 1440 - 720)) -delete` (misma cuenta que `prune`; `-mmin` existe en GNU find, en BSD y en el `find` de busybox de Alpine). La ruta del destino nunca puede ser `/`, `.` ni `..`. El archivo cifrado no incluye ningún `.parcial`.
- **Volver a traer una copia:** la guía baja el archivo a `$BACKUP_DIR` y lo abre con `tools sh -c 'openssl enc -d -aes-256-cbc -pbkdf2 -pass env:BACKUP_PASSPHRASE -in /copias/clic-moda-<fecha>.tar.enc | tar -x -C /copias'`; después, `restore.sh <fecha>`.
- Si el envío o la poda fallan, sale con 1.
- **Toda copia dura como máximo `BACKUP_KEEP_DAYS` días,** también una bajada a mano: la guía lo dice, y que el destino no guarde versiones ni papelera más allá de ese plazo. Así es cierto lo que publica `/privacidad` (`privacy-retention`).
- **Requisito del destino:** un equipo con SSH por llave y `rsync`. La guía da la llave dedicada y el `authorized_keys`.
- **Por qué no rclone ni un servicio de archivos:** con imágenes en disco alcanzan `rsync`, `ssh` y `openssl`, dentro de una imagen propia; no hay cuenta nueva.

### D12. Comprobar una instalación

`scripts/check-deploy.mjs --tienda <url> --panel <url> [--enlaces 10] [--ip <IP>] [--inseguro]`, sin dependencias. Corre en cualquier equipo con Node; en el servidor, `deploy/check.sh` lo lanza en `node:26-alpine` con `--network host`.

- `--ip` hace que toda conexión vaya a esa IP con el nombre de la URL (opción `lookup` de `https.request`): sirve para `*.localhost` en el ensayo, que Node no resuelve solo, y para probar un servidor antes del DNS.
- `--inseguro` acepta la CA local de Caddy (`rejectUnauthorized: false`; solo el ensayo).
- Revisa los siete puntos y al final imprime `ok` o la falla de cada uno; sale con 1 si alguno falló:
  1. `http://<tienda>/catalogo` responde 308 a `https://<tienda>/catalogo`; `https://www.<tienda>/` redirige a la tienda.
  2. La portada trae `Strict-Transport-Security` con `max-age` de 31536000 o más.
  3. `robots.txt` y `sitemap.xml` nombran solo URL `https://<tienda>/…`.
  4. **Enlaces de producto:** las primeras `--enlaces` URL `/p/` del sitemap, pedidas con `User-Agent: WhatsApp/2.24.0` y con `facebookexternalhit/1.1`. En cada una, `og:title` contiene el `<h1>` y `Bs`; `og:image` es una URL `https://<tienda>/m/…` que responde 200 con `image/jpeg` y 300 KB o menos; `og:image:width` es 1200. Falla si hay menos URL que `--enlaces`.
  5. `https://<panel>/login` responde 200.
  6. Un `POST` a `https://<tienda>/carrito` con `Origin: https://otro.example` responde 403.
  7. Nada escucha en los puertos 5432, 10010, 10011 y 10012 de la IP de la tienda (la de `--ip` o la que resuelve el DNS): la conexión no se establece en 3 s. El cortafuegos lo prueba `ufw status` (6.1).
- Avisa, sin fallar, si el dominio de la tienda resuelve a una IPv6 (D13).
- El `package.json` de la raíz suma `check:deploy`.

### D13. Requisitos mínimos del servidor

- Linux de 64 bits (x86_64) con soporte largo, por ejemplo Ubuntu Server 24.04 LTS o Debian 12, con acceso `sudo` por SSH con llave.
- 2 vCPU, 4 GB de RAM y 40 GB de disco SSD.
- Una IPv4 pública fija; puertos 80 y 443 abiertos a todos y 22 para SSH. **Sin registro `AAAA`:** si el servidor recibiera IPv6 sin IPv6 en Docker, todas esas clientas llegarían con la misma IP y compartirían el límite por IP.
- Docker Engine 27 o más con el complemento `compose` v2.30 o más (la guía trae el comando de instalación oficial).
- Ubicación a menos de 150 ms de Santa Cruz de la Sierra (por ejemplo, Sudamérica o el este de Estados Unidos).
- Un dominio con acceso a su DNS para crear registros `A` de `@`, `www` y `panel`.
- Opcional: un equipo con SSH y `rsync` como destino de la copia fuera del servidor (D11).

### D14. Guía de operación

`docs/operacion.md`, en este orden: requisitos (D13); DNS; preparar el servidor (usuario, llave SSH, `ufw` con 22, 80 y 443, Docker); clonar (el repositorio privado se clona con una llave de despliegue de solo lectura en `/opt/clic-moda`); `deploy/.env`; instalar; cargar el catálogo; copias y cron; copia fuera del servidor; restaurar (también desde un archivo bajado del destino); actualizar (primero `sudo deploy/backup.sh`, porque una migración no se deshace sola; después `git pull` y `sudo deploy/install.sh`); logs de contenedor (`docker compose … logs --tail 200 <servicio>`); cambiar una clave; entrada al panel (contraseña larga y cambiar `INITIAL_MANAGER_PASSWORD` después del primer ingreso); Google; criterio de aceptación; qué hacer si algo falla (disco lleno, certificado, base que no arranca); «Ensayo» (tiempos y versiones probadas). Los pasos de Google y del criterio de aceptación viven solo en la guía; el diseño fija la decisión y el criterio (D15, D16). La guía no nombra proveedores.

### D15. Pantalla de permiso de Google

La pantalla de permiso es **externa**, con el dominio de la tienda autorizado, la página principal y la política de privacidad (`https://<SHOP_DOMAIN>/privacidad`), los ámbitos `openid`, `email` y `profile` y la URI de regreso `https://<SHOP_DOMAIN>/cuenta/google/regreso`. Las claves van en `deploy/.env`, con `GOOGLE_ISSUER` vacía. La guía da los pasos, que parten de `customer-accounts`, Migration Plan paso 4, marcados «comprobar al ejecutar», porque la consola de Google cambia sus pantallas. Está hecha cuando la app está publicada («En producción») y una cuenta de prueba entra a la tienda con Google.

### D16. Criterio de aceptación en producción

El de `web-order-flow`, Migration Plan paso 5. Para que «dos redes no comparten el límite» se pueda ver con dos pedidos, la prueba baja `WEB_ORDER_LIMIT` a 1 mientras dura y lo vuelve a 20 al final; los pedidos de prueba se cancelan. «Sin aviso de sin IP» es que `logs api` no tenga «Pedido web sin IP de la clienta» ni «Llegó X-Forwarded-For desde una dirección en la que no se confía».

### D17. Título de compartir con precio

- `SeoInput` suma `shareTitle?: string`. `buildSeo` emite `og:title` con `shareTitle ?? title` y una etiqueta nueva `twitter:title` con el mismo valor; `<title>` no cambia.
- `StoreLayout.astro` suma la prop `shareTitle` y la pasa a `SeoHead`, que no cambia: reenvía todo `SeoInput` salvo `origin`.
- `apps/shop/src/pages/p/[slug].astro` pasa `shareTitle={`${product.name} · ${cardPrice(product)}`}`.

**Por qué el título:** WhatsApp muestra el título entero y recorta la descripción a pocas líneas. **Alternativa descartada:** anteponer el precio a la descripción; cambiaría también la descripción de búsqueda.

### D18. Ubicación de cada pieza

| Pieza | Carril | Archivo |
|---|---|---|
| Compose de producción | infraestructura | `docker-compose.prod.yml` |
| Proxy | infraestructura | `deploy/Caddyfile` |
| Variables | infraestructura | `deploy/.env.example` |
| Imágenes en disco | infraestructura | `services/api/Dockerfile` (solo la carpeta `/data/media`) |
| Encabezado común | infraestructura | `deploy/lib.sh` |
| Instalar y actualizar | infraestructura | `deploy/install.sh` |
| Copia, copia fuera y cron | infraestructura | `deploy/backup.sh`, `deploy/cron/clic-moda`, `deploy/herramientas/Dockerfile` |
| Restaurar | infraestructura | `deploy/restore.sh` |
| Comprobar | infraestructura | `scripts/check-deploy.mjs`, `deploy/check.sh`, `package.json` |
| Título de compartir | tienda | `apps/shop/src/lib/seo.ts`, `apps/shop/src/layouts/StoreLayout.astro`, `apps/shop/src/pages/p/[slug].astro` |
| Dominio del panel | panel | `apps/admin/src/lib/allowed-domains.ts`, `apps/admin/astro.config.mjs`, `apps/admin/Dockerfile` |
| Guía y documentos | documentación | `docs/operacion.md`, `README.md`, `services/api/ARCHITECTURE.md`, `openspec/ROADMAP.md` |

El código de la API no cambia para producción: no hay puertos nuevos ni pruebas de contrato nuevas. La demo (D19) suma `SEED_WHATSAPP` al script de semilla, la cabecera `noindex` en la tienda y el panel y un modo `PANEL_URL` en el script de fotos.

## Risks / Trade-offs

- **[La instalación pasa de 15 minutos]** → Se mide en el servidor real (6.2). Si no alcanza, construir afuera e `install.sh --sin-construir` (D8).
- **[Una sola máquina]** → Si se cae, la tienda se cae. La copia fuera del servidor y la restauración en 30 minutos acotan la pérdida a un día de datos.
- **[El disco del servidor falla sin copia fuera]** → Se pierde todo. `install.sh` y `backup.sh` lo avisan en cada corrida mientras `BACKUP_OFFSITE` esté vacía.
- **[Copias con datos personales]** → Carpeta 700, archivos 600, destino externo cifrado y toda copia con un máximo de `BACKUP_KEEP_DAYS` días.
- **[Una restauración equivocada]** → El estado anterior queda en `antes-de-restaurar-*` y la base viva no cambia hasta que la copia cargó (D10).
- **[Let's Encrypt limita los pedidos de certificado]** → El ensayo usa certificados locales; en el servidor real Caddy guarda cada certificado en `caddy_data`.
- **[Otro proxy delante, como una CDN]** → La IP que ve Caddy sería la de la CDN y la regla de `web-order-flow` D8 tendría que cambiar. Este plan no usa CDN.
- **[Versión fija sin parches]** → La guía dice cómo subir una versión: cambiar la etiqueta, `install.sh` y `check:deploy`.
- **[Alguien bloquea la entrada del Gerente desde internet]** → El límite va por correo y dura su ventana; la guía pide una contraseña larga. Restringir el panel por IP queda fuera: el equipo trabaja desde el teléfono.

## Migration Plan

1. **En la máquina de desarrollo:** grupos 1 a 5, con el ensayo en Docker Desktop.
2. **Cuando lleguen el servidor, el dominio y la cuenta de Google, y con `paid-order-hold` archivado:** grupo 6.
3. **Vuelta atrás de una actualización:** `git checkout <versión anterior>` y `deploy/install.sh`. Si una migración nueva ya corrió y la versión anterior no la soporta, restaurar la copia del día (`deploy/restore.sh`).

## Open Questions

- **A nombre de quién se registra la app de Google y con qué dominio** (hoja de ruta, «Decisiones abiertas»). Opciones: la cuenta de Google del dueño o una cuenta del negocio creada para eso. Valor inicial: ninguno; entrar con Google queda apagado hasta que el dueño lo decida, y la tienda funciona sin él. Decide el dueño.
- **Destino de la copia fuera del servidor.** Opciones: un segundo servidor chico, o un equipo del negocio siempre encendido con SSH. Valor inicial: ninguno; `backup.sh` avisa en cada corrida. Deciden los socios.
- **Nombre del subdominio del panel.** Valor inicial: `panel`. Cambiarlo es cambiar `ADMIN_DOMAIN` y un registro DNS. Decide el dueño.

### D19. Variante de demo en Coolify

Una demo pública con los 9 productos de ejemplo, en un servidor de Coolify que ya existe y que comparten unas 40 aplicaciones de otros proyectos. **No cambia D1:** producción sigue siendo `docker-compose.prod.yml` con Caddy; la demo es otro archivo, `docker-compose.coolify.yml`, solo para ese servidor.

- **Convivir con otras aplicaciones.** Sin `name`, `container_name`, `ports`, nombres fijos de imagen, subredes ni IP fijas. La tienda y el panel declaran `expose` (10012 y 10011) y `SERVICE_FQDN_<SERVICIO>_<puerto>`: Coolify les pone el dominio y el HTTPS con su Traefik. La API y PostgreSQL no se publican. Límites de memoria por servicio (API 512 MB; base, tienda y panel 256 MB) y la misma rotación de registros.
- **Dominios.** `SHOP_DOMAIN` y `ADMIN_DOMAIN` por variable (solo el dominio); alimentan `SITE_URL`, también como argumento de construcción (D5, D18). El mismo dominio se escribe en «Domains» de cada servicio: la guía lo dice.
- **Claves generadas por Coolify**, sin que nadie las escriba: `SERVICE_PASSWORD_DBPASSWORD` (clave de la base, 32 caracteres sin símbolos), `SERVICE_PASSWORD_64_JWTKEY` (64 caracteres; `AUTH_JWT_KEY` exige 32 o más) y `SERVICE_PASSWORD_MANAGERPASSWORD` (32; la contraseña inicial del Gerente exige 12 o más). Se escriben solo `INITIAL_MANAGER_EMAIL`, los dos dominios y, si se quiere, `SEED_WHATSAPP`.
- **IP de la clienta.** Sin IP fija, `TRUST_PROXY=uniquelocal` (redes privadas). Es seguro porque solo la tienda y el panel comparten red con la API, y la tienda toma el último valor de `X-Forwarded-For`, el que escribe el Traefik de Coolify (con su configuración por defecto reemplaza el que trae la clienta). Una CDN delante lo cambiaría (misma salvedad que en Riesgos).
- **Arranque de la API.** Un solo contenedor corre, con `sh -e`, las migraciones, el primer Gerente y el catálogo de ejemplo, y termina con `exec node dist/main.js` para recibir las señales. Los tres pasos son idempotentes y, si uno falla, el contenedor falla. No hay un servicio aparte de una sola vez: Coolify lo marcaría como caído.
- **Qué queda apagado:** `AGENT_MODEL=off`, `CHANNEL_ADAPTER=simulator`, `RETENTION_PURGE=simulate`. Sin copias ni copia fuera: es una demo.
- **Que los buscadores no la muestren.** `SITE_NOINDEX=1`, leído al responder (no al construir), hace que la tienda y el panel agreguen `X-Robots-Tag: noindex, nofollow` a todas las respuestas que genera el servidor, también las redirecciones y los errores. `robots.txt` no bloquea nada: un buscador que no puede entrar no ve el `noindex`. Los archivos estáticos del build no pasan por el servidor de la aplicación y no la llevan. Sin la variable, nada cambia.
- **WhatsApp de ejemplo.** `StoreSettings.seed()` trae un marcador. `SEED_WHATSAPP` (opcional, validada con `WhatsAppNumber`) lo reemplaza **solo al crear** la configuración inicial: el número real nunca entra al repositorio, que es público. Inválida, la API no arranca. La marca de la tienda no se toca aquí.
- **Fotos.** `.demo-fotos/` no está en git y la API no se abre a internet: `scripts/seed-photos.mjs` con `PANEL_URL` entra por `/api/login` del panel y sube por el panel, que ya reenvía `media` y `catalog/` con la cookie de sesión y exige el `Origin` del panel.

**Alternativa descartada:** abrir la API a internet con un dominio propio, o un contenedor de una sola vez para las fotos: lo primero amplía la superficie pública y lo segundo Coolify lo marcaría como caído.
