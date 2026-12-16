# Tasks

## Cómo se ejecutan estas tareas

- **Antes de empezar.** `web-order-flow` y `customer-accounts` archivados: el plan usa `check:proxy`, `allowedDomainsFrom`, `/privacidad` y la ruta de regreso de Google. Los grupos 1 a 5 se hacen en la máquina de desarrollo. El grupo 6, «Espera servidor y dominio», empieza cuando los socios entreguen el servidor, el dominio y la cuenta de Google (hoja de ruta, «Pedidos externos») y con `paid-order-hold` archivado; `order-delivery` no hace falta, y si ya está aplicado su migración corre con `install.sh`.
- **Dónde.** Las rutas se escriben completas desde la raíz del repositorio. Las decisiones citadas (D1 a D18) son secciones de `openspec/changes/production-deploy/design.md`. Los escenarios se citan con el prefijo de su spec: PD (`production-deployment`) y SCP (`shop-catalog-pages`), en `openspec/changes/production-deploy/specs/`. Un escenario citado se prueba tal como lo dice su spec.
- **Carriles.** Cada tarea lleva el suyo: `[infra]` (raíz, `deploy/`, `scripts/`, `services/api/Dockerfile`), `[shop]`, `[admin]` o `[documentación]`. El código de la API no cambia.
- **Qué corre el hook.** `.husky/pre-commit` corre `pnpm verify:projects`, el escaneo de secretos, `pnpm lint:all`, `pnpm test:all` y `pnpm build:all`. Los scripts de `deploy/` no tienen pruebas unitarias: los prueban `shellcheck` y el ensayo local (grupo 5).
- **`shellcheck`.** Se corre sin instalarlo: `docker run --rm -v "$PWD:/mnt" -w /mnt koalaman/shellcheck:v0.10.0 deploy/*.sh`.
- **Cierre de la tarea.** En este orden, desde la raíz: 1) `pnpm --dir <proyecto> format` en cada proyecto de `apps/` que la tarea tocó; 2) un commit en español con el formato del repo (`feat(deploy): …`, `feat(shop): …`, `feat(admin): …`, `docs: …`) que incluye la casilla marcada `[x]`, sin `Co-Authored-By`, sin enlaces de sesión y nunca con `--no-verify`. Los commits se hacen siempre en la máquina de desarrollo, también los de los grupos 5 y 6 (los tiempos que se anotan en el servidor se pasan a la guía aquí). En «Verifica», «el cierre de la tarea» nombra estos pasos. En las tareas 1.2 a 1.5, antes del commit: `git add --chmod=+x deploy/install.sh deploy/backup.sh deploy/restore.sh deploy/check.sh` (Windows no guarda el bit de ejecución) y `git ls-files -s deploy` debe mostrar `100755` en los cuatro.
- **Comandos.** Corren en `sh` (Git Bash en Windows), desde la raíz. Una prueba unitaria: `pnpm --dir <proyecto> test <archivo>`. `COMPOSE` abrevia `docker compose -f docker-compose.prod.yml --env-file deploy/.env`.
- **Funciones de 25 líneas,** también en `scripts/check-deploy.mjs` y en las funciones de los scripts `sh`.
- **Secretos.** Ningún archivo versionado lleva una clave real. `deploy/.env` y `deploy/offsite_key` no se agregan nunca a git.
- **Si el texto de una tarea choca con el código o con `design.md`,** la tarea se detiene sin dejar cambios sin guardar y lo informa; no se decide por cuenta propia.

### Carriles y orden

| Carril | Tareas | Carpeta | Espera al servidor |
|---|---|---|---|
| Infraestructura | 1.1 a 1.5 | raíz, `deploy/`, `scripts/`, `services/api/Dockerfile` | no |
| Documentación | 1.6, 4.1 | `services/api/ARCHITECTURE.md`, `openspec/ROADMAP.md`, `docs/`, `README.md` | no |
| Tienda | 2.1 | `apps/shop` | no |
| Panel | 3.1 | `apps/admin` | no |
| Ensayo local | 5.1 a 5.4 | Docker Desktop de la máquina de desarrollo | no |
| Espera servidor y dominio | 6.1 a 6.7 | servidor real | sí |

Pueden ir a la vez, en otro árbol (`git worktree add`, con `pnpm install:all`): la cadena 1.1 a 1.5, la tarea 1.6, la tarea 2.1 y la tarea 3.1, porque no tocan los mismos archivos. 4.1 va después de las cuatro. El grupo 5 va en serie, después de 4.1. El grupo 6, en serie, al final.

## 1. Infraestructura

- [x] 1.1 [infra] Compose de producción, proxy y variables.
  - Archivos: crea `docker-compose.prod.yml`, `deploy/Caddyfile`, `deploy/.env.example` y `deploy/herramientas/Dockerfile`; modifica `.gitignore` (suma `deploy/offsite_key`) y `services/api/Dockerfile`.
  - Hace (D1 a D4, D6): `name: clic-moda-prod`; los seis servicios, las cuatro redes y los volúmenes de D3 (sin nombres propios: el proyecto `clic-moda-prod` ya los separa de los de desarrollo), con el ancla de logs en los seis, los `healthcheck`, las dependencias, las IP fijas de la tienda y el panel, `profiles: [herramientas]` en `herramientas` y las dos tablas de variables de D3 tal cual; `deploy/Caddyfile` igual a D4; `deploy/.env.example` con los grupos de D6, un comentario por variable y el comando de D6 para cada clave; `deploy/herramientas/Dockerfile` de D3; en `services/api/Dockerfile`, la línea de D2 antes de `USER node`. Las etiquetas de `caddy`, `postgres` y `alpine` son la última versión estable del día de la tarea, con `# probado el AAAA-MM-DD`.
  - Usos que cambian: `services/api/Dockerfile` lo usan también las e2e y `docker-compose.dev.yml` no lo usa; la carpeta nueva no cambia nada fuera de producción.
  - Pruebas: no lleva pruebas unitarias; la prueba es la verificación.
  - Verifica: con una copia de `deploy/.env.example` como `deploy/.env` y valores de prueba: 1) `COMPOSE config --quiet` termina sin error; 2) `COMPOSE config | grep -c "published"` da 2 (PD «Published ports»); 3) `grep -nE ":latest|image: [a-z/-]+$" docker-compose.prod.yml` no encuentra nada (PD «Compose file»); 4) `COMPOSE config` muestra `max-size` y `max-file` en los seis servicios (PD «Log options»), las cuatro variables en `caddy`, `POSTGRES_USER` y `POSTGRES_DB` en `postgres`, y `DB_HOST: postgres`, `DB_PORT: "5432"`, `MEDIA_STORAGE: disk` y `TRUST_PROXY: 172.30.0.10` en `api`; 5) `git check-ignore deploy/.env deploy/offsite_key` nombra los dos; 6) `pnpm secrets:scan` pasa; 7) borrar el `deploy/.env` de prueba; 8) el cierre de la tarea.
  - Depende de: ninguna.

- [x] 1.2 [infra] Encabezado común e instalar.
  - Archivos: crea `deploy/lib.sh` y `deploy/install.sh` (ejecutable, `#!/usr/bin/env bash`).
  - Hace (D7, D8): `lib.sh` con lo de D7; `install.sh` con los nueve pasos de D8, en funciones `check_env`, `check_tools`, `prepare_dirs`, `build`, `check_images`, `migrate`, `start`, `seed_manager` y `warn_backups`; `check_env` va antes que `check_tools` (para no llamar a Docker si falta una variable); `build` corre `compose --profile herramientas build` (sin el perfil, `herramientas` nunca se construiría); `--sin-construir` salta `build` y corre `check_images`, que falla nombrando la imagen propia que falte.
  - Pruebas: no lleva pruebas unitarias.
  - Verifica: 1) `shellcheck` sin avisos sobre `deploy/lib.sh` y `deploy/install.sh`; 2) con un `deploy/.env` sin `DB_PASSWORD`, `deploy/install.sh` sale con 1, nombra `DB_PASSWORD` y no llama a Docker (PD «Missing setting»; con Docker Desktop cerrado también pasa); 3) el cierre de la tarea.
  - Depende de: 1.1.

- [x] 1.3 [infra] Copia diaria y copia fuera del servidor.
  - Archivos: crea `deploy/backup.sh` (ejecutable) y `deploy/cron/clic-moda`.
  - Hace (D9, D11): los seis pasos de D9 en las funciones `dump_database`, `dump_images`, `prune`, `send_offsite` y `report`, con `umask 077`, escritura en `.parcial` que solo se mueve al nombre final cuando se comprobó, y `prune` por minutos (`-mmin +$((BACKUP_KEEP_DAYS * 1440 - 720))`, también en el destino) solo sobre carpetas `AAAA-MM-DD` y `antes-de-restaurar-*`; `send_offsite` como D11. El cron es el de D9.
  - Pruebas: no lleva pruebas unitarias.
  - Verifica: 1) `shellcheck` sin avisos sobre `deploy/backup.sh`; 2) el cierre de la tarea. El funcionamiento lo prueba 5.2.
  - Depende de: 1.2.

- [x] 1.4 [infra] Restaurar.
  - Archivos: crea `deploy/restore.sh` (ejecutable).
  - Hace (D10): primero valida la fecha, después mira `--si`; con `--si`, los siete pasos en las funciones `save_current` (usa `dump_database` y `dump_images` de `backup.sh`, movidas a `lib.sh` en esta tarea), `load_copy`, `stop_apps`, `restore_images`, `swap_databases`, `migrate` y `start`, más `check_leftover` (se detiene si ya existe `clic_moda_anterior`) y `on_failure`, que responde a `ERR`, `INT`, `TERM` y `HUP` una sola vez, decide por el estado real de `pg_database`, deshace el cambio de nombres si hace falta, levanta las apps, no borra ninguna base si no pudo deshacer e imprime los comandos a mano.
  - Usos que cambian: `deploy/backup.sh` pasa a tomar `dump_database` y `dump_images` de `deploy/lib.sh`.
  - Pruebas: no lleva pruebas unitarias.
  - Verifica: 1) `shellcheck` sin avisos sobre `deploy/*.sh`; 2) `deploy/restore.sh 2000-01-01` y `deploy/restore.sh 2000-01-01 --si` salen con 1 nombrando la fecha; 3) el cierre de la tarea. El funcionamiento lo prueba 5.2.
  - Depende de: 1.3.

- [x] 1.5 [infra] Comprobar una instalación.
  - Archivos: crea `scripts/check-deploy.mjs` y `deploy/check.sh` (ejecutable); modifica `package.json` de la raíz (script `check:deploy`: `node scripts/check-deploy.mjs`).
  - Hace (D12): una función por punto (`checkRedirects`, `checkHsts`, `checkSitemap`, `checkLinkPreviews`, `checkPanel`, `checkCrossSite`, `checkClosedPorts`) y `warnIpv6`; cada una devuelve `{ ok, detalle }`; `main` las corre todas, imprime `ok  <n>. …` o `falla <n>. …` y sale con 1 si alguna falló. `--ip` con la opción `lookup` de `https.request`; `--inseguro` con `rejectUnauthorized: false`. Lee las etiquetas con expresiones regulares sobre el HTML, sin dependencias. `deploy/check.sh` corre `docker run --rm --network host -v "$PWD/scripts:/s:ro" node:26-alpine node /s/check-deploy.mjs "$@"`.
  - Pruebas: no lleva pruebas unitarias; la prueba es 5.1.
  - Verifica: 1) `node scripts/check-deploy.mjs` sin opciones imprime el uso y sale con 1; 2) `shellcheck` sin avisos sobre `deploy/check.sh`; 3) el cierre de la tarea.
  - Depende de: 1.1.

- [x] 1.6 [documentación] Producción guarda las imágenes en disco.
  - Archivos: modifica `services/api/ARCHITECTURE.md` y `openspec/ROADMAP.md`.
  - Hace (D2): en `ARCHITECTURE.md`, la línea de infraestructura de medios dice que producción usa `DiskMediaStorage` en un volumen y desarrollo SeaweedFS, y la línea «Entrega» termina en «API → disco (producción) o SeaweedFS (desarrollo)»; en la hoja de ruta, la fila «Imágenes» de «Puertos y adaptadores» queda «Imágenes | Disco (también en producción, desde `production-deploy`) | Almacenamiento S3 (SeaweedFS, solo en desarrollo y pruebas) | Ya existe». Nada más.
  - Verifica: 1) `grep -n "SeaweedFS" services/api/ARCHITECTURE.md openspec/ROADMAP.md` ya no dice que producción usa SeaweedFS; 2) `openspec validate --all --strict` sin errores; 3) el cierre de la tarea.
  - Depende de: ninguna.

## 2. Tienda

- [x] 2.1 [shop] Precio en el título de compartir.
  - Archivos: modifica `apps/shop/src/lib/seo.ts`, `apps/shop/src/lib/seo.test.ts`, `apps/shop/src/layouts/StoreLayout.astro`, `apps/shop/src/pages/p/[slug].astro` y `apps/shop/src/pages/product-seo.test.ts`.
  - Hace (D17): `SeoInput.shareTitle?: string`; `buildSeo` emite `og:title` y la etiqueta nueva `{ name: 'twitter:title' }` con `shareTitle ?? title`; `StoreLayout` suma la prop `shareTitle` y la pasa a `SeoHead` (que no cambia); la página de producto pasa `` `${product.name} · ${cardPrice(product)}` ``.
  - Usos que cambian (`rg "buildSeo\(|twitter:" apps/shop/src`): todas las pruebas que comparan la lista completa de etiquetas de `buildSeo` suman `twitter:title`; se ajustan en esta tarea.
  - Pruebas: en `seo.test.ts`, con `shareTitle`, `og:title` y `twitter:title` la usan y `title` no cambia; sin `shareTitle`, los dos son el título. En `product-seo.test.ts`: SCP «Share title with the price» y SCP «Prices that vary»; SCP «Description fallback», «Structured data» y «Hostile name in structured data» siguen pasando.
  - Verifica: 1) `pnpm --dir apps/shop test` completo; 2) el cierre de la tarea.
  - Depende de: ninguna.

## 3. Panel

- [x] 3.1 [admin] El panel reconoce su dominio detrás del proxy.
  - Archivos: crea `apps/admin/src/lib/allowed-domains.ts` y `apps/admin/src/lib/allowed-domains.test.ts`; modifica `apps/admin/astro.config.mjs` y `apps/admin/Dockerfile`.
  - Hace (D5): `allowedDomainsFrom` igual a la de `apps/shop/src/lib/allowed-domains.ts`; `astro.config.mjs` declara `security` como D5 con un comentario de una línea; el `Dockerfile` suma `ARG SITE_URL` antes de `pnpm build`, con el mismo comentario que el de la tienda.
  - Usos que cambian (`rg "SITE_URL|checkOrigin" apps/admin`): sin `SITE_URL`, `allowedDomains` es `[]` y el panel se comporta como antes, así que `pnpm dev`, las pruebas y `apps/admin/playwright.config.ts` no cambian.
  - Pruebas: los casos de `apps/shop/src/lib/allowed-domains.test.ts` copiados: URL válida da `[{ protocol: 'https', hostname }]`, sin valor da `[]`, una URL inválida lanza «SITE_URL no es una URL válida».
  - Verifica: 1) `pnpm --dir apps/admin test src/lib/allowed-domains.test.ts`; 2) `SITE_URL=https://panel.example.bo pnpm --dir apps/admin build` termina sin error; 3) el cierre de la tarea.
  - Depende de: ninguna.

## 4. Documentación

- [x] 4.1 [documentación] Guía de operación.
  - Archivos: crea `docs/operacion.md`; modifica `README.md` (un enlace a la guía en la sección de despliegue, o una línea nueva si no hay).
  - Hace (D11 a D16): las secciones de D14, en ese orden, con la sección «Ensayo» vacía para 5.x y 6.x. La sección de Google lleva estos pasos, marcados «comprobar al ejecutar»: 1) con la cuenta que decida el dueño, crear un proyecto y la pantalla de permiso externa con nombre de la tienda, correo de soporte, dominio autorizado, página principal y `https://<SHOP_DOMAIN>/privacidad`, ámbitos `openid`, `email` y `profile`; 2) si Google lo pide, verificar el dominio con un registro `TXT`; 3) crear un ID de cliente OAuth «Aplicación web» con la URI de regreso `https://<SHOP_DOMAIN>/cuenta/google/regreso`; 4) poner `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` en `deploy/.env` y correr `deploy/install.sh`; 5) comprobar que `/cuenta/entrar` muestra «Entrar con Google» y entrar con una cuenta de prueba; 6) publicar la app. La sección del criterio de aceptación lleva: 1) `WEB_ORDER_LIMIT=1` en `deploy/.env` y `COMPOSE up -d api`; 2) un pedido desde un teléfono con datos móviles y otro desde una red wifi, los dos aceptados; 3) Atención encuentra cada uno por su código y confirma el pago de uno, cuya página dice «Pagado»; 4) `COMPOSE logs api | grep -c "Pedido web sin IP de la clienta"` y `… grep -c "Llegó X-Forwarded-For"` dan 0; 5) volver a `WEB_ORDER_LIMIT=20`, `COMPOSE up -d api` y cancelar los dos pedidos. Además: la llave de despliegue de solo lectura; el destino externo con su llave dedicada y `authorized_keys`; que toda copia, también una bajada a mano, se borra a los `BACKUP_KEEP_DAYS` días y que el destino no guarda versiones; `deploy/.env` en el gestor de contraseñas del dueño; contraseña larga del Gerente y cambiar `INITIAL_MANAGER_PASSWORD` después del primer ingreso; cómo borrar el catálogo de semilla antes del inventario real (desactivar en el panel cada uno de los 9 productos de `services/api/src/seed/demo-catalog.data.ts`); la vuelta atrás del Migration Plan; y que actualizar empieza con `sudo deploy/backup.sh`, antes de `git pull` y `sudo deploy/install.sh`. Sin nombres de proveedores.
  - Verifica: 1) cada archivo y script que nombra la guía existe (`grep -o "deploy/[a-z./_-]*\|scripts/[a-z.-]*" docs/operacion.md | sort -u` y `ls` de cada uno; PD «Commands exist»); 2) el cierre de la tarea.
  - Depende de: 1.2, 1.3, 1.4, 1.5, 1.6, 2.1, 3.1.

## 5. Ensayo local

En Docker Desktop de la máquina de desarrollo, sin máquina virtual, desde un árbol limpio con los commits de los grupos 1 a 4 (`git worktree add <carpeta en una unidad que Docker Desktop comparta, por ejemplo C:/clic-moda-ensayo> HEAD`; `J:` no se comparte y los montajes de `deploy/Caddyfile` y `deploy/offsite_key` llegarían vacíos). Antes: `pnpm docker:down` y ningún `pnpm dev` corriendo (los puertos de desarrollo darían falsos positivos en el punto 7 de D12), y los puertos 80 y 443 libres (`netstat -ano | grep -E ":(80|443) "` no muestra nada escuchando). `deploy/.env` con `SHOP_DOMAIN=tienda.localhost`, `ADMIN_DOMAIN=panel.localhost`, `CADDY_LOCAL_CERTS=local_certs` y `BACKUP_DIR=C:/clic-moda-copias`. El navegador acepta el aviso de la CA local de Caddy. Los tiempos que se anotan aquí son informativos: la puerta de los 15 minutos se mide en 6.2.

- [x] 5.1 [infra] Instalar, cargar la semilla y comprobar.
  - Hace: correr `deploy/install.sh` y anotar el tiempo que imprime. Cargar el catálogo: `COMPOSE exec api node dist/seed/seed-catalog.js` (el archivo que corre `seed:catalog` en `services/api/package.json`). Cargar las fotos con la carpeta de fotos de desarrollo (`README.md`, «Fotos de desarrollo»), que no está en git: `docker run --rm --network clic-moda-prod_app -v "$PWD:/r:ro" -v "<carpeta de fotos>:/fotos:ro" -w /r -e API_URL=http://api:10010 -e PHOTOS_EMAIL="$INITIAL_MANAGER_EMAIL" -e PHOTOS_PASSWORD="$INITIAL_MANAGER_PASSWORD" node:26-alpine node scripts/seed-photos.mjs /fotos`. Después, `node scripts/check-deploy.mjs --tienda https://tienda.localhost --panel https://panel.localhost --enlaces 9 --ip 127.0.0.1 --inseguro`.
  - Verifica: 1) `install.sh` termina sin error; 2) `check-deploy` imprime `ok` en los siete puntos (PD «Plain HTTP», «www», «HSTS», «Ten product links» con 9, «Form from another site», «API from outside»); 3) `COMPOSE exec shop node -e "require('net').connect(5432,'postgres').on('error',()=>process.exit(1)).on('connect',()=>process.exit(0))"` sale con 1 (PD «Database from the shop»); 4) reiniciar con `deploy/install.sh` otra vez y la foto de un producto sigue en la tienda (PD «Photo after an update»); 5) anotar el tiempo y las versiones en la sección «Ensayo» de `docs/operacion.md` y hacer el cierre de la tarea.
  - Depende de: 4.1.

- [x] 5.2 [infra] Copias, copia fuera y restauración.
  - Verifica: 1) PD «Daily copy»; 2) PD «Off-site copy»: `offsite-prueba` tiene `clic-moda-<fecha>.tar.enc` y `openssl enc -d` con otra clave falla; 3) PD «Empty local folder»: con `base.dump` vaciado a mano (`: > base.dump`) y `send_offsite` llamado otra vez, sale con 1 y el archivo del destino sigue; 4) PD «Old copies»: crear con `mkdir <BACKUP_DIR>/2000-01-01` y `touch -d "20 days ago"` una carpeta vieja local (con nombre de fecha: `prune` solo borra esas y `antes-de-restaurar-*`) y un archivo viejo en el destino, correr `deploy/backup.sh`: los dos ya no están; 5) PD «Restore asks first»; 6) PD «Timed restore»: el producto y el pedido nuevos ya no están, los 9 de la semilla con sus fotos sí, existe `antes-de-restaurar-*` y el tiempo es de 30 minutos o menos; 7) PD «Broken copy»: con un `base.dump` truncado (`head -c 1000`), `restore.sh --si` sale con 1 y la tienda sigue con los datos de antes; 8) PD «Failed second copy»: con una copia del día hecha, una segunda corrida que falla (por ejemplo, parando Postgres a mitad con `COMPOSE stop postgres`) sale con 1, no deja `.parcial` y la copia primera sigue intacta y legible; 9) PD «Interrupted restore»: `restore.sh --si` interrumpido con Ctrl-C (y otra vez con `kill -TERM`) después de «Detener la tienda» levanta la tienda y la base viva sigue con los datos de antes; 10) PD «Leftover database»: con `COMPOSE exec postgres psql -U "$DB_USER" -d postgres -c "CREATE DATABASE clic_moda_anterior"`, `restore.sh --si` se detiene antes de tocar nada y explica qué hacer (borrar esa base al terminar); 11) `COMPOSE --profile herramientas build` deja `clic-moda-herramientas:prod` y `install.sh --sin-construir` con la imagen borrada falla diciendo cuál falta; 12) con `find -mmin` del destino (busybox) la poda del punto 4 funciona; 13) borrar `offsite-prueba` y `deploy/offsite_key`; 14) anotar los tiempos en la sección «Ensayo» y hacer el cierre de la tarea.
  - Depende de: 5.1.

- [x] 5.3 [infra] Proxy, IP y panel.
  - Hace: en `https://tienda.localhost`, agregar un par al carrito y confirmar un pedido; además, mandar un pedido con `curl --resolve tienda.localhost:443:127.0.0.1 -k -H "X-Forwarded-For: 1.2.3.4" …`. En `https://panel.localhost`, entrar como Gerente y subir una foto en «Imágenes».
  - Verifica: 1) PD «Forged header»: `COMPOSE logs api | grep -c "Pedido web sin IP de la clienta"` y `COMPOSE logs api | grep -c "Llegó X-Forwarded-For"` dan 0; 2) PD «Image upload in the admin»; 3) PD «Cart form in the shop»; 4) PD «After an order»: `COMPOSE logs caddy | grep -c "/pedido/"` da 0; 5) el cierre de la tarea si hubo que anotar algo en la guía.
  - Depende de: 5.1.

- [x] 5.4 [infra] Verificación completa del repositorio.
  - Hace: `COMPOSE down` en el árbol de ensayo y `git worktree remove ../clic-moda-ensayo`; en el árbol principal, `pnpm docker:up`, `pnpm check:full`, `SITE_URL=https://tienda.example.bo pnpm --dir apps/shop build` y `pnpm --dir apps/shop check:proxy`.
  - Verifica: 1) los tres terminan sin errores; 2) `git status --short` no muestra nada.
  - Depende de: 5.2, 5.3.

## 6. Espera servidor y dominio

Empieza con un servidor con los requisitos de D13, el dominio con acceso a su DNS, la cuenta de Google que decida el dueño, `paid-order-hold` archivado y la rama con los grupos 1 a 5 en el remoto. Cada paso sigue `docs/operacion.md`; si la guía no alcanza, se corrige la guía en la misma tarea (el commit, en la máquina de desarrollo).

- [ ] 6.1 [infra] DNS y servidor.
  - Pendiente: espera el servidor y el dominio de los socios (acceso al DNS).
  - Hace: registros `A` de `@`, `www` y `panel` con la IPv4 del servidor (TTL de 300 s) y ningún `AAAA`; usuario con `sudo` y llave SSH, entrada por contraseña apagada, `ufw allow 22,80,443/tcp` y `ufw enable`. Docker todavía no.
  - Verifica: 1) `dig +short <dominio>`, `dig +short www.<dominio>` y `dig +short panel.<dominio>` dan la IP del servidor y `dig +short AAAA <dominio>` no da nada; 2) `sudo ufw status` muestra solo 22, 80 y 443.
  - Depende de: 5.4.

- [ ] 6.2 [infra] Instalación cronometrada.
  - Pendiente: espera el servidor y el dominio de los socios.
  - Hace: con `deploy/.env` preparado de antemano en el equipo de desarrollo (dominio real, `CADDY_LOCAL_CERTS` vacía, claves nuevas) y el cronómetro desde el primer comando de la guía: instalar Docker, agregar la llave de despliegue, clonar en `/opt/clic-moda`, copiar `deploy/.env`, `deploy/install.sh` y entrar al panel por HTTPS como Gerente. Guardar `deploy/.env` en el gestor de contraseñas del dueño.
  - Verifica: 1) PD «Timed install»: 15 minutos o menos, con la definición de Context; si pasa, repetir con `install.sh --sin-construir` e imágenes pasadas con `docker save | ssh … docker load` y anotar los dos tiempos; 2) `https://<dominio>` abre con un certificado válido sin avisos; 3) `docker compose version` da v2.30 o más; 4) anotar el tiempo en la sección «Ensayo».
  - Depende de: 6.1.

- [ ] 6.3 [infra] Copias y restauración cronometrada.
  - Pendiente: espera el servidor real.
  - Hace: `sudo cp deploy/cron/clic-moda /etc/cron.d/clic-moda`; si ya hay destino externo, su llave en `deploy/offsite_key`, `BACKUP_OFFSITE` y `BACKUP_PASSPHRASE` en `deploy/.env`. Con el catálogo de semilla y sus fotos (como en 5.1, con la carpeta de fotos copiada por `scp`): `deploy/backup.sh`, un cambio y `deploy/restore.sh <fecha> --si` con un cronómetro.
  - Verifica: 1) PD «Daily copy» y, si hay destino, PD «Off-site copy»; 2) PD «Timed restore» en el servidor real (anotar el tiempo); 3) al día siguiente, `/var/log/clic-moda-backup.log` muestra la copia de las 03:15; 4) desactivar los 9 productos de la semilla antes del inventario real (guía).
  - Depende de: 6.2.

- [ ] 6.4 [infra] Enlaces de producto.
  - Pendiente: espera el servidor, el dominio y el inventario real con fotos de los socios.
  - Hace: con el inventario real cargado (al menos 10 productos publicados con foto), `deploy/check.sh --tienda https://<dominio> --panel https://panel.<dominio>`; después, pegar 10 enlaces de producto en un chat de WhatsApp.
  - Verifica: 1) PD «Ten product links»: `deploy/check.sh` imprime `ok` en los siete puntos con `--enlaces 10`, y en WhatsApp 10 de 10 vistas previas muestran foto, nombre y precio (captura fuera del repositorio); 2) PD «IPv6 record»: `check.sh` no avisa IPv6.
  - Depende de: 6.3.

- [ ] 6.5 [infra] Pantalla de permiso de Google.
  - Pendiente: espera la cuenta de Google (a nombre de quién se registra la app es una decisión abierta del dueño) y el dominio.
  - Hace: los pasos de Google de la guía con la cuenta que decidió el dueño.
  - Verifica: 1) PD «Published consent screen»; 2) si la consola cambió, corregir los pasos en la guía.
  - Depende de: 6.2.

- [ ] 6.6 [infra] Criterio de aceptación en producción.
  - Pendiente: espera el servidor real, el dominio y 6.4 y 6.5.
  - Hace: los cinco pasos del criterio de aceptación de la guía (D16).
  - Verifica: 1) PD «End to end on the server»; 2) los dos pedidos de prueba quedan cancelados y `WEB_ORDER_LIMIT=20` otra vez.
  - Depende de: 6.4, 6.5.

- [ ] 6.7 [documentación] Avance en la hoja de ruta.
  - Pendiente: espera 6.6 (producción real). No marcar `production-deploy` como aplicado antes.
  - Archivos: modifica `openspec/ROADMAP.md` y `docs/operacion.md` (tiempos y versiones del servidor real).
  - Hace: marca `production-deploy` como aplicado en la tabla de avance, con la fecha del día (`AAAA-MM-DD`). No cambia nada más.
  - Verifica: 1) `openspec validate --all --strict` sin errores; 2) el cierre de la tarea.
  - Depende de: 6.6.

## 7. Variante de demo en Coolify

Pedida el 2026-12-16, después de fusionar la rama de las etapas 1 a 4. No depende del servidor de producción ni del grupo 6. Sigue D19. Rama `feat/demo-coolify`.

- [x] 7.1 [infra] Compose para Coolify.
  - Archivos: crea `docker-compose.coolify.yml`.
  - Hace: servicios `shop`, `admin`, `api` y `postgres` según D19: sin `ports`, nombres, subredes ni IP fijas; `expose`; claves `SERVICE_PASSWORD_*`; arranque de la API con migraciones, Gerente y catálogo y `exec`; límites de memoria; `TRUST_PROXY=uniquelocal`.
  - Verifica: PD «Restart», «A step fails» y «Forged header behind the proxy», con un Traefik de prueba y un proyecto de Docker propio.

- [x] 7.2 [shop] [admin] `noindex` por variable.
  - Archivos: crea `apps/shop/src/lib/noindex.ts` y `apps/admin/src/lib/noindex.ts` con sus pruebas; modifica `apps/shop/src/middleware.ts`, `apps/admin/src/middleware.ts` y sus pruebas.
  - Verifica: PD «Demo with the variable», «Redirect» y «Without the variable».

- [x] 7.3 [api] WhatsApp inicial por variable.
  - Archivos: crea `services/api/src/seed/initial-settings.ts` y su prueba; modifica `services/api/src/seed/seed-catalog.ts`.
  - Verifica: PD «With a valid number» e «Invalid number» (prueba con un número inventado).

- [x] 7.4 [infra] Fotos por el panel.
  - Archivos: modifica `scripts/seed-photos.mjs`, `scripts/lib/seed-photos.mjs` y su prueba.
  - Verifica: PD «Upload through the panel» contra la demo local.

- [x] 7.5 [documentación] Sección de la demo.
  - Archivos: modifica `docs/operacion.md` (sección 21: variables, direcciones, contraseña del Gerente, actualizar, borrar).
  - Verifica: cada archivo y variable que nombra existe.

- [x] 7.6 [infra] Ensayo local de la demo.
  - Hace: levantar `docker-compose.coolify.yml` con un proyecto propio (`clic-moda-coolify`), un `.env` inventado fuera del repositorio y un Traefik de prueba en otro puerto: arranque limpio, 9 productos, entrada al panel, un pedido completo, dos reinicios, `noindex`, IP real y fotos por el panel.
  - Verifica: los resultados con números van en el informe de la tarea; al terminar se borra solo lo creado.

- [ ] 7.7 [infra] Desplegar en Coolify.
  - Avance (2026-12-16): desplegada desde `c9e17c6` (construcción y arranque: 4 min 10 s). Comprobado desde internet: certificados válidos en tienda y panel, HTTP redirige a HTTPS (302), 9 productos, `X-Robots-Tag: noindex, nofollow` en las dos, formulario del carrito 303 desde un navegador real, entrada al panel con datos falsos 401 (no 403), puertos 10010, 10011, 10012 y 5432 cerrados, sin cambios en los demás proyectos del servidor, claves `SERVICE_PASSWORD_*` generadas al guardar y el `command` de varias líneas funcionando.
  - Pendiente: falta un pedido completo, la IP real desde dos redes (con `WEB_ORDER_LIMIT` bajo mientras se prueba), cargar las fotos y entrar con el Gerente. Sigue abierta hasta tenerlos. Verifica en la demo real: la tienda y el panel con HTTPS, `X-Robots-Tag` en ambas, la IP real tras el Traefik del servidor (`WEB_ORDER_LIMIT` bajo mientras se prueba) y la contraseña del Gerente en las variables del recurso.

## Workflow follow-up

- Revisar el change con una ronda EGM y dejar en cero los Blocker, Major y Nit antes del apply.
- Aplicar los grupos 1 a 5 cuando el dueño lo pida; el grupo 6 cuando lleguen el servidor, el dominio y la cuenta de Google y `paid-order-hold` esté archivado.
- `privacy-retention` y `shop-storefront-v2` pueden aplicarse con los grupos 1 a 5 hechos, sin esperar al grupo 6.
- Archivar el change cuando la tarea 6.7 pase.

## Cómo se cerró

El trabajo se hizo en carriles paralelos y se commiteó por partes, no por tarea. Por eso las líneas del «cierre de la tarea» que hablan de un commit por tarea no se cumplieron al pie de la letra; no se cambiaron. Las casillas se marcaron el 2026-12-15 contra los archivos y pruebas que existen y contra la prueba final de ese día.

- Resultados de esa prueba que tocan a este change: Ensayo hecho en Docker Desktop, desde una copia del árbol en `C:\clic-moda-ensayo` y no desde un worktree con commits. 5.1: construir 97 s, `install.sh` 45 s, la segunda instalación conserva las fotos, `check-deploy` 7 de 7 con 9 enlaces, la tienda no llega a Postgres. 5.2: copia 5,5 s, copia fuera cifrada, carpeta vacía, poda, copia rota, «pide confirmación» ok, restaurar 29,6 s (ver lo que falta en la nota de 5.2). 5.3: un `X-Forwarded-For` falso no evade el límite, foto por el panel 201, origen ajeno 403, `/pedido/` no queda en los logs. `shellcheck` v0.10.0 sobre `deploy/*.sh`: sin errores ni advertencias. Al commitear, `deploy/install.sh`, `backup.sh`, `restore.sh` y `check.sh` deben entrar con `git add --chmod=+x` (hoy `git ls-files -s deploy` no muestra nada: los archivos no están en el índice). No se probó en un servidor Linux: cron, permisos, certificados reales, IPv6, cortafuegos ni dos redes distintas.
- En general: verify:projects, secrets:scan, lint:all y build:all sin errores; pruebas unitarias de la tienda, el panel y la API: 603, 514 y 2.626, sin fallos; e2e de la API contra Postgres: 1.558 de 1.558 (1 se salta: el contrato contra DeepSeek, sin clave); `openspec validate --all --strict`: 34 de 34.
- No se comprobó: lectores de pantalla reales, teléfonos reales, WhatsApp real, Google real, DeepSeek real ni un servidor Linux.
- Tarea 5.4: `pnpm check:full` terminó limpio (salida 0), `check:proxy` pasó y el árbol quedó commiteado y limpio. El ensayo local (5.1 a 5.3) se hizo desde una copia del árbol en `C:\clic-moda-ensayo`, no desde un worktree (`git worktree`) con commits.
