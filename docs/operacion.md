# Guía de operación

Cómo instalar, actualizar, copiar y restaurar la tienda en producción: una sola máquina con `docker compose`, detrás de Caddy, que obtiene y renueva los certificados solo. 

Los comandos corren en `bash`, desde la raíz del repositorio (en el servidor, `/opt/clic-moda`). `COMPOSE` abrevia el comando de compose de producción; defínelo en cada sesión:

```bash
COMPOSE() { docker compose -f docker-compose.prod.yml --env-file deploy/.env "$@"; }
set -a; . deploy/.env; set +a      # para usar $BACKUP_DIR, $DB_USER, etc. en los comandos de abajo
```

Los pasos marcados **comprobar al ejecutar** dependen de pantallas de terceros que cambian: si no coinciden, se corrige esta guía en el mismo momento.

## 1. Requisitos mínimos del servidor

- Linux de 64 bits (x86_64) con soporte largo, por ejemplo Ubuntu Server 24.04 LTS o Debian 12, con acceso `sudo` por SSH con llave.
- 2 vCPU, 4 GB de RAM y 40 GB de disco SSD. Las imágenes se construyen en el propio servidor; con menos de 4 GB de RAM la construcción puede fallar.
- Una IPv4 pública fija. Puertos 80 y 443 abiertos a todos y 22 para SSH. **Sin registro `AAAA`:** si el servidor recibiera IPv6 sin IPv6 en Docker, todas las clientas llegarían con la misma IP y compartirían el límite por IP.
- Docker Engine 27 o más con el complemento `compose` v2.30 o más (el paso 3 trae el comando de instalación oficial).
- Ubicación a menos de 150 ms de Santa Cruz de la Sierra (por ejemplo, Sudamérica o el este de Estados Unidos).
- Un dominio con acceso a su DNS.
- Opcional: un equipo con SSH y `rsync` como destino de la copia fuera del servidor (paso 9).

## 2. DNS

Crea tres registros `A` con la IPv4 del servidor y un TTL de 300 s: `@` (la tienda), `www` y `panel` (el panel). **No crees ningún registro `AAAA`.**

```bash
dig +short <dominio>
dig +short www.<dominio>
dig +short panel.<dominio>
dig +short AAAA <dominio>      # no debe dar nada
```

Las tres primeras dan la IP del servidor. Si el panel va en otro subdominio, cambia `ADMIN_DOMAIN` en `deploy/.env` y el registro.

## 3. Preparar el servidor

Con un usuario con `sudo` y llave SSH (entrada por contraseña apagada en `sshd`):

```bash
sudo ufw allow 22,80,443/tcp
sudo ufw enable
sudo ufw status                # solo 22, 80 y 443
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"   # cierra la sesión y vuelve a entrar
docker compose version            # v2.30 o más
```

## 4. Clonar el repositorio

El repositorio es privado: se clona con una llave de despliegue de solo lectura.

```bash
ssh-keygen -t ed25519 -N "" -f ~/.ssh/clic_moda_deploy
cat ~/.ssh/clic_moda_deploy.pub      # agrégala como llave de despliegue (solo lectura) del repositorio
sudo install -d -o "$USER" /opt/clic-moda
GIT_SSH_COMMAND="ssh -i ~/.ssh/clic_moda_deploy" git clone <url del repositorio> /opt/clic-moda
cd /opt/clic-moda
git config core.sshCommand "ssh -i ~/.ssh/clic_moda_deploy"
```

## 5. `deploy/.env`

```bash
cp deploy/.env.example deploy/.env
chmod 600 deploy/.env
```

Completa cada valor (el archivo explica cada uno, sin comillas ni espacios). Cada clave se genera así:

```bash
openssl rand -base64 48 | tr '+/' '-_' | tr -d '='
```

Genera `DB_PASSWORD`, `INITIAL_MANAGER_PASSWORD` y, si hay copia externa, `BACKUP_PASSPHRASE`. Deja `CADDY_LOCAL_CERTS` vacía y `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` vacías hasta el paso 15.

**Borrado por plazo.** `RETENTION_PURGE` viene en `simulate`: la API solo cuenta lo que borraría. Encenderlo (`on`) **borra datos de forma definitiva**: lo decide el dueño después de leer una simulación (`COMPOSE exec api node dist/privacy/infrastructure/cli/retention.js` sin opciones simula) y con el visto bueno del Gerente. `off` lo apaga.

**Guarda `deploy/.env` en el gestor de contraseñas del dueño.** Las claves no van en las copias: sin este archivo, una copia no se puede restaurar en otro servidor. `deploy/.env` y `deploy/offsite_key` no se agregan nunca a git.

## 6. Instalar

```bash
sudo deploy/install.sh
```

Revisa `deploy/.env` (si falta una variable, la nombra y se detiene antes de llamar a Docker. Se corre con `sudo` porque crea `BACKUP_DIR` (`/var/backups/clic-moda`)), construye las imágenes, aplica las migraciones, levanta todo y crea el primer Gerente. Termina con `Listo en <m> min <s> s`. Para entrar al panel: `https://panel.<dominio>/login` con `INITIAL_MANAGER_EMAIL` y `INITIAL_MANAGER_PASSWORD`.

## 7. Cargar el catálogo

Con la instalación hecha, la semilla trae 9 productos de demostración:

```bash
COMPOSE exec api node dist/seed/seed-catalog.js
```

Las fotos de desarrollo (carpeta que no está en git, ver el README) se cargan con `scripts/seed-photos.mjs`.

**Antes del inventario real**, desactiva en el panel cada uno de los 9 productos de la semilla (los de `services/api/src/seed/demo-catalog.data.ts`) para que no se vendan.

Para comprobar la instalación (puntos de `scripts/check-deploy.mjs`):

```bash
deploy/check.sh --tienda https://<dominio> --panel https://panel.<dominio>
# o desde cualquier equipo con Node: pnpm check:deploy --tienda ... --panel ...
```

Imprime `ok` en cada uno de los siete puntos o la falla de cada uno, y avisa si el dominio tiene un registro `AAAA`. `--enlaces <n>` cambia cuántos productos del sitemap se prueban (10 por omisión; hacen falta al menos `n` productos publicados con foto).

## 8. Copias y cron

`deploy/backup.sh` copia la base (`base.dump`) y las imágenes (`imagenes.tar.gz`) en `$BACKUP_DIR/<AAAA-MM-DD>/`, comprueba que se pueden leer y borra las copias que ya cumplieron `BACKUP_KEEP_DAYS` días (con una corrida diaria, la de hace `BACKUP_KEEP_DAYS` días ya no está). Si una corrida falla, escribe en archivos `.parcial` y no pisa la copia buena del mismo día. Córrelo a mano para probar y programa el cron:

```bash
sudo deploy/backup.sh
sudo cp deploy/cron/clic-moda /etc/cron.d/clic-moda
```

El cron corre cada día a las 03:15 (hora de La Paz) y escribe en `/var/log/clic-moda-backup.log`. La carpeta de copias es `700` y los archivos `600`: tienen datos personales.

**Toda copia, en el servidor o fuera de él, dura como máximo `BACKUP_KEEP_DAYS` días**, también la que alguien baje a mano: bórrala a los `BACKUP_KEEP_DAYS` días. Así es cierto lo que publica `/privacidad`.

## 9. Copia fuera del servidor

Un solo disco que falla se lleva todo: con `BACKUP_OFFSITE` vacía, `install.sh` y `backup.sh` avisan en cada corrida. El destino es un equipo con SSH por llave y `rsync`.

1. En el servidor, crea una llave dedicada para el destino: `ssh-keygen -t ed25519 -N "" -f deploy/offsite_key`.
2. En el destino, en `~/.ssh/authorized_keys` del usuario de las copias, agrega el contenido de `deploy/offsite_key.pub`, con restricciones: `restrict <contenido de offsite_key.pub>`. Crea la carpeta de destino.
3. En `deploy/.env`: `BACKUP_OFFSITE=usuario@equipo:/ruta/de/copias` y `BACKUP_PASSPHRASE` (clave nueva; guárdala en el gestor de contraseñas: sin ella la copia externa no se lee).
4. `sudo deploy/backup.sh`. El destino recibe `clic-moda-<fecha>.tar.enc`, cifrado con `BACKUP_PASSPHRASE`. La copia sube dentro del contenedor `herramientas`, y el destino se poda solo por antigüedad (nunca en espejo): si la carpeta local queda vacía, no se envía ni se borra nada.

El destino **no debe guardar versiones ni papelera** más allá de `BACKUP_KEEP_DAYS` días.

## 10. Restaurar

En un servidor nuevo, la restauración va después de `sudo deploy/install.sh` (con el `deploy/.env` guardado).

```bash
sudo deploy/restore.sh 2026-12-14          # dice qué reemplaza y no cambia nada
sudo deploy/restore.sh 2026-12-14 --si     # restaura
```

Con `--si` (el registro de cuentas borradas, `cuentas-borradas.log`, va en cada copia y se lee sin la API): guarda el estado actual en `$BACKUP_DIR/antes-de-restaurar-<fecha y hora>`, carga la copia en una base aparte, y solo si cargó completa para la tienda, el panel y la API, agrega las imágenes de la copia, cambia de base, aplica las migraciones y vuelve a levantar todo. Si algo falla, el script se detiene diciendo en qué paso, vuelve a levantar las apps y la tienda sigue con los datos de antes. Las imágenes que la copia no nombra siguen guardadas pero ningún producto las usa. Antes de levantar, une el registro de cuentas borradas de la copia con el del servidor (sin repetir líneas; una copia anterior a ese registro no lo trae y no es un error) y, después de levantar, vuelve a aplicar los borrados de cuentas posteriores a la fecha de la copia. Si ese último paso falla, la restauración ya está hecha: el script lo dice, imprime el comando para repetirlo (`COMPOSE exec -T api node dist/accounts/infrastructure/cli/reapply-erasures.js --desde <fecha>`) y sale con 1. Una restauración tarda 30 minutos o menos.

**Desde un archivo de la copia externa.** Baja el archivo a `$BACKUP_DIR`, ábrelo y restaura:

```bash
scp usuario@equipo:/ruta/de/copias/clic-moda-2026-12-14.tar.enc "$BACKUP_DIR"/
COMPOSE run --rm -T herramientas sh -c \
  'openssl enc -d -aes-256-cbc -pbkdf2 -pass env:BACKUP_PASSPHRASE -in /copias/clic-moda-2026-12-14.tar.enc | tar -x -C /copias'
sudo deploy/restore.sh 2026-12-14 --si
```

Borra el `.tar.enc` bajado a los `BACKUP_KEEP_DAYS` días como cualquier otra copia.

## 11. Actualizar

Antes de actualizar, haz una copia: una migración nueva no se deshace sola. Si sale mal, la vuelta atrás está al final de este paso; la copia es el último recurso.

```bash
sudo deploy/backup.sh
git pull
sudo deploy/install.sh
deploy/check.sh --tienda https://<dominio> --panel https://panel.<dominio>
```

`install.sh` reconstruye y aplica las migraciones nuevas; las imágenes del volumen `media` no se tocan.

**La pantalla «Despacho».** Antes de publicarla, `live-order` y `long-sessions` deben estar probados y archivados. El orden es el de siempre, y `install.sh` lo cumple solo:

1. Corre la migración y levanta la API. La tienda y el panel esperan a que la API esté sana.
2. Levanta la tienda y el panel nuevos, juntos. Hasta que estén los dos, nadie puede crear un envío por terminal ni un pedido «En camino»: solo el panel nuevo los ofrece.
3. **Recarga el panel** en cada dispositivo del equipo que lo tenía abierto. Una pestaña abierta desde antes no conoce «Salió»: al entregar un pedido por Yango recibe un error 409 y no avanza. Al recargarla, ofrece «Salió».

Los pedidos a domicilio de antes aparecen como Yango, en el mismo paso. Los que ya se entregaron en la realidad y siguen «Por preparar» se marcan una vez a mano.

**Las devoluciones.** Se publican con «Despacho», con el mismo orden: no se publican sin él, porque sus cierres con devolución quedarían sin devolución. La tienda y el panel salen juntos, después de la API. Si «Despacho» ya estuviera publicado, el orden es el mismo; una pestaña vieja del panel sigue funcionando sin mostrar las devoluciones, y el equipo la recarga.

Justo después de publicar, el equipo revisa «Por devolver», porque ahí aparecen los pedidos cancelados y rechazados con pago de antes. Hasta que se revisa, la clienta de uno que ya se le devolvió lee «te lo devolvemos»:

- Los que aún se deben se registran cuando se devuelvan.
- De los que ya se devolvieron, los **rechazados** se registran, con el monto, el medio y la nota «Devuelto antes del cambio, el <fecha>», y los **cancelados** se quitan, con la nota «Ya devuelto antes del cambio».
- Un rechazado se quita solo si el pago no era de ella.
- En los rechazados registrados así, la clienta lee «Te devolvimos Bs X el <día>» con el día del registro, no con el día en que se le devolvió. La nota guarda la fecha real.

**Vuelta atrás.** Si la versión anterior no trae alguna de las migraciones que ya corrieron, no puede trabajar con sus tablas, y ningún script las deshace. Antes de volver el código hay que deshacer, con la versión nueva, **cada migración que la anterior no trae**. `migration:revert` deshace una por vez, empezando por la última.

| Se vuelve a una versión que… | Cuántas | Cuáles |
| --- | --- | --- |
| ya tenía `live-order` | 2 | `1795600000002`, `1795600000001` |
| no tenía `live-order` (si los dos se publicaron juntos) | 4 | además `1795500000002` y `1795500000001` |

El cuadro cuenta desde `live-order` hacia atrás. Si «Despacho» y «Devoluciones» ya están publicados, se deshacen antes, en este orden: `1795800000001` y `1795700000001`; el siguiente párrafo dice cómo.

En el segundo caso se pierden los enlaces cortos de pedidos ya enviados; los enlaces largos siguen sirviendo. Dejar esas dos migraciones puestas no es opción: `orders.link_code` es obligatoria y el código anterior no la llena, así que nadie podría pedir.

**Si ya se publicó «Devoluciones».** Se publica junto con «Despacho» y va encima de él: su migración, `1795800000001`, es la última, así que se deshace primero. La versión anterior no conoce sus dos tablas (`order_refunds` y `order_refund_lines`). Antes de deshacerla:

1. En el panel, abre «Pedidos» y la pestaña «Por devolver», y anota el código de cada pedido y lo que se debe. La versión anterior no las muestra.
2. Abre los pedidos «Por preparar» que tengan un par apartado («No sale: va con devolución») y anota su código y qué par es. La versión anterior los muestra enteros y el almacén prepararía todos los pares.

Deshacer la migración borra las dos tablas y las anotaciones `REFUND_*` del historial, y nada más. Al volver a subir, las devoluciones que se abrieron después del despliegue no vuelven solas: cada cierre se anota otra vez como «Otro motivo», con su monto. Una `SALE_AFTER_CLOSE` que ya se había devuelto vuelve a «Por devolver»: si el pedido está rechazado, se registra con la nota «Devuelto antes del cambio, el <fecha>», y si está cancelado, se quita con la nota «Ya devuelto antes del cambio».

**Si ya se publicó «Despacho».** La versión anterior tampoco conoce `1795700000001`: suma una migración a cada fila de la tabla y deshazla primero, porque `migration:revert` empieza por la última. Para volver solo a antes de «Despacho», es esa sola, y si «Devoluciones» ya está publicada, se deshace antes `1795800000001`. Antes de deshacerla:

1. En el panel, abre «Pedidos», filtro «Pagados» y «Entregados y cerrados», y anota el código de cada pedido «Cerrado con devolución». La versión anterior los muestra «Entregado» y nada los distingue.
2. Detén la tienda, el panel y la API, como en los comandos de abajo, y deshaz la migración con la imagen nueva de la API.
3. Levanta las tres versiones anteriores, juntas.

La reversa no pierde pedidos: «Terminal» pasa a Yango con la dirección de entrega «Terminal · <ciudad>», «En camino» pasa a «Listo» y «Cerrado con devolución» pasa a «Entregado». Se pierden el historial, las notas, las citas y los seguimientos. Los pares que ya volvieron a Inventario se quedan ahí.

```bash
COMPOSE stop shop admin api
# una vez por cada migración de la tabla
COMPOSE run --rm api node node_modules/typeorm/cli.js migration:revert -d dist/shared/infrastructure/database/data-source.js
git checkout <versión anterior>
sudo deploy/install.sh
```

La versión anterior exige la clave `AUTH_JWT_KEY` en `deploy/.env` (en Coolify, `SERVICE_PASSWORD_64_JWTKEY`): no la borres hasta dar por buena la versión nueva. Si ya no está, agrégala con el comando del paso 5 antes de volver. Cada persona del equipo entra de nuevo, y a las clientas les vuelve el plazo de 30 días. Si algo más falla, restaura la copia del día (paso 10).

Para subir la versión de una imagen de terceros (Caddy, Postgres, Alpine): cambia la etiqueta en `docker-compose.prod.yml` o `deploy/herramientas/Dockerfile`, corre `sudo deploy/install.sh` y `deploy/check.sh`. `install.sh --sin-construir` salta la construcción, para imágenes construidas en otra máquina y pasadas con `docker save | ssh … docker load`: hay que pasar las cuatro propias, `clic-moda-shop:prod`, `clic-moda-admin:prod`, `clic-moda-api:prod` y `clic-moda-herramientas:prod`. Si falta alguna, el script se detiene diciendo cuál.

## 12. Logs

Cada servicio rota su log de contenedor (10 MB, 5 archivos). Caddy no guarda registro de accesos: las URL `/pedido/<id>` son enlaces secretos.

```bash
COMPOSE logs --tail 200 api
COMPOSE logs --tail 200 shop
COMPOSE logs --tail 200 admin
COMPOSE logs --tail 200 caddy
COMPOSE ps
```

## 13. Cambiar una clave

Edita `deploy/.env` y corre `sudo deploy/install.sh --sin-construir` (recrea los contenedores cuyos valores cambiaron). Casos aparte:

- Cerrar todas las sesiones del personal: `COMPOSE exec postgres psql -U "$DB_USER" -d "$DB_NAME" -c 'TRUNCATE staff_sessions'`. Cada persona entra de nuevo; las clientas no se tocan.
- `DB_PASSWORD`: la base conserva la clave vieja. Antes de cambiarla en `deploy/.env`, corre `COMPOSE exec postgres psql -U "$DB_USER" -d "$DB_NAME" -c "ALTER USER <usuario> PASSWORD '<clave nueva>'"` con la clave nueva.
- `BACKUP_PASSPHRASE`: las copias externas viejas siguen necesitando la clave vieja hasta que caduquen.

## 14. Entrada al panel

Usa una contraseña larga para el Gerente: el límite de intentos de entrar va por correo y cualquiera, desde internet, puede bloquear un rato la entrada. Después del primer ingreso cambia la contraseña y reemplaza `INITIAL_MANAGER_PASSWORD` en `deploy/.env` por una clave nueva (ya no se usa mientras exista un Gerente). La contraseña del personal se cambia con el comando `reset-password`, no desde el panel, y cierra todas las sesiones de esa persona:

```bash
COMPOSE exec api node dist/identity/infrastructure/cli/reset-password.js --email <correo> --password '<contraseña nueva>'
```

**Si se pierde un celular.** La sesión del panel dura hasta 90 días sin uso, así que quien lo encuentre podría usarla. Desde otro dispositivo, entra al panel, toca «Salir» y elige «Salir de todos mis dispositivos». Si no puedes entrar, corre `reset-password` con el correo de la cuenta: cierra todas sus sesiones. Si la cuenta se comparte, avisa a quienes la usan: también quedan fuera. Las clientas hacen lo mismo en «Mis datos», con «Cerrar sesión en todos mis dispositivos».

## 15. Entrar con Google

La pantalla de permiso es **externa**. Está hecha cuando la app está publicada («En producción») y una cuenta de prueba entra a la tienda con Google. El dueño decide con qué cuenta de Google se registra la app. Pasos (**comprobar al ejecutar**, la consola de Google cambia sus pantallas):

1. Con esa cuenta, crea un proyecto y configura la pantalla de permiso como **externa**: nombre de la tienda, correo de soporte, dominio autorizado (el de la tienda), página principal (`https://<SHOP_DOMAIN>`), enlace a la política de privacidad `https://<SHOP_DOMAIN>/privacidad` y los ámbitos `openid`, `email` y `profile`.
2. Si Google lo pide, verifica el dominio con un registro `TXT` en el DNS.
3. Crea un ID de cliente OAuth de tipo «Aplicación web» con la URI de regreso `https://<SHOP_DOMAIN>/cuenta/google/regreso`.
4. Pon `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` en `deploy/.env` (`GOOGLE_ISSUER` no se define) y corre `sudo deploy/install.sh --sin-construir`.
5. Comprueba que `https://<SHOP_DOMAIN>/cuenta/entrar` muestra «Entrar con Google» y entra con una cuenta de prueba.
6. Publica la app («En producción»).

Mientras no se haga, entrar con Google queda apagado y la tienda funciona sin él.

## 16. Criterio de aceptación en producción

Antes de anunciar la tienda, con el inventario cargado:

1. Pon `WEB_ORDER_LIMIT=1` en `deploy/.env` y corre `COMPOSE up -d api`.
2. Haz un pedido desde un teléfono con datos móviles y otro desde una red wifi: los dos se aceptan.
3. Atención encuentra cada pedido por su código en el panel y confirma el pago de uno: su página dice «Pagado».
4. `COMPOSE logs api | grep -c "Pedido web sin IP de la clienta"` y `COMPOSE logs api | grep -c "Llegó X-Forwarded-For"` dan 0.
5. Vuelve a `WEB_ORDER_LIMIT=20`, corre `COMPOSE up -d api` y cancela los dos pedidos de prueba.

## 17. Si algo falla

- **Disco lleno.** `df -h`, `docker system df`. Borra imágenes sin uso (`docker image prune -f`) y revisa `$BACKUP_DIR`: baja `BACKUP_KEEP_DAYS` si hace falta (no antes de tener una copia fuera del servidor). Los logs de contenedor rotan solos.
- **Certificado.** `COMPOSE logs --tail 200 caddy`. Casi siempre es el DNS (los registros `A` no apuntan al servidor, hay un `AAAA`) o los puertos 80 y 443 cerrados (`sudo ufw status`). Caddy guarda los certificados en el volumen `caddy_data`: no lo borres.
- **La base no arranca.** `COMPOSE logs --tail 200 postgres`. Si el disco está lleno, libéralo y `COMPOSE up -d postgres`. Si el volumen se dañó, `sudo deploy/install.sh` y `sudo deploy/restore.sh <fecha> --si` con la copia más reciente.
- **La tienda responde 503.** La API no responde: `COMPOSE ps` y `COMPOSE logs --tail 200 api`.
- **Un formulario o una subida dan 403.** El dominio de `SHOP_DOMAIN` o `ADMIN_DOMAIN` no coincide con el que se usó al construir: corrige `deploy/.env` y corre `sudo deploy/install.sh` (reconstruye).

## 18. Ensayo

Tiempos y versiones probadas. Se llena al hacer el ensayo local y la instalación en el servidor real.

| Qué | Resultado |
|---|---|
| Versiones de Caddy, Postgres y Alpine (ensayo, 2026-12-15) | `caddy:2.11.9-alpine`, `postgres:18.7-alpine`, `alpine:3.25.0`; Docker Desktop (Docker 29.8.1, compose 5.5.1) |
| Construcción de las imágenes en el ensayo local | 97 s |
| `deploy/install.sh` en el ensayo local (con las imágenes ya construidas) | 45 s; una segunda corrida sin error |
| `deploy/backup.sh` en el ensayo local (base de 136 KB, imágenes de 8,5 MB, con envío cifrado al destino externo) | 5,5 s |
| Restauración cronometrada en el ensayo local (`restore.sh --si`, con el catálogo de semilla y sus fotos) | 29,6 s; con unión de registros y reaplicación de borrados, 29,1 s |
| Instalación cronometrada en el servidor real (15 minutos o menos) | |
| Restauración cronometrada en el servidor real (30 minutos o menos) | |

## 19. Borrado por plazo

La API borra lo de quien nunca pagó y las cuentas sin uso: pedidos cerrados sin pago (cancelados, vencidos o rechazados) tras `RETENTION_NEVER_PAID_DAYS` días, las clientas que se quedan sin pedidos, los chats de quien no compró y las cuentas que no entran hace `RETENTION_IDLE_ACCOUNT_DAYS` días. Nunca borra un pedido pagado, con el pago anotado, con un caso abierto ni con stock retenido o vendido.

1. **Simular (por defecto).** Con `RETENTION_PURGE=simulate` la API corre una pasada al arrancar y cada 24 horas, solo cuenta y guarda su fila en `retention_runs`. Para una simulación a mano: `COMPOSE exec api node dist/privacy/infrastructure/cli/retention.js`.
2. **Leer las pasadas.** `COMPOSE exec postgres psql -U "$DB_USER" -d "$DB_NAME" -c 'SELECT * FROM retention_runs ORDER BY started_at DESC LIMIT 10'`. Solo hay conteos, ningún dato de personas.
3. **Encender.** `on` **borra de forma definitiva**. Lo decide el dueño después de leer una simulación y lo ejecuta quien opera el servidor con el visto bueno del Gerente: cambia `RETENTION_PURGE=on` en `deploy/.env` y corre `sudo deploy/install.sh --sin-construir`. Una pasada real a mano: `COMPOSE exec api node dist/privacy/infrastructure/cli/retention.js --aplicar`.
4. **Apagar.** `RETENTION_PURGE=off` y el mismo comando de instalación; no corre ninguna pasada.
5. **Las copias.** Lo borrado sigue en las copias hasta `BACKUP_KEEP_DAYS` días. Al restaurar, `deploy/restore.sh` vuelve a aplicar los borrados de cuentas posteriores a la copia (sección 10); a mano: `COMPOSE exec -T api node dist/accounts/infrastructure/cli/reapply-erasures.js --desde AAAA-MM-DD`.

## 20. Agente de ventas

El agente responde los mensajes del chat con un modelo de lenguaje. Por defecto está **apagado** (`AGENT_MODEL=off`): todo mensaje pasa a una persona del equipo.

1. **Antes de encender.** Publica en `/privacidad` el texto sobre el proveedor del modelo (DeepSeek recibe el texto de los mensajes, sin teléfono ni nombre) y carga los textos del negocio en el panel, en especial el de cambios y devoluciones: sin él, el agente usa uno genérico que no promete nada.
2. **Encender.** En `deploy/.env` pon `AGENT_MODEL=deepseek` y tu `DEEPSEEK_API_KEY`, y corre `sudo deploy/install.sh --sin-construir`. Con `AGENT_MODE` vacío, el agente responde solo con el simulador y deja borrador con otro canal; `AGENT_MODE=copilot` deja siempre borrador para que una persona lo apruebe.
3. **Apagar.** `AGENT_MODEL=off` y el mismo comando: todo mensaje pasa a una persona. Para apagar solo el envío sin reiniciar, usa el interruptor del agente del panel.
4. **Gasto.** `AGENT_MONTHLY_BUDGET_USD` (10 por defecto) es el tope del mes: al `AGENT_BUDGET_ALERT_PERCENT` % el panel avisa y al 100 % todos los chats pasan a personas. El estado se ve en `GET /agent/status` y en el panel.
5. **Registros.** El cuerpo de cada llamada al modelo se vacía a los `RETENTION_AGENT_LOG_DAYS` días (90) dentro del borrado por plazo (sección 19); quedan tokens, costo y tiempo.

## 21. Demo en Coolify

Una demo pública con productos de ejemplo, en un servidor de Coolify compartido con otras aplicaciones. Es solo para la demo: producción sigue siendo `docker-compose.prod.yml` con Caddy (secciones 1 a 17). El archivo es `docker-compose.coolify.yml`; no tiene proxy, copias ni imágenes con nombre fijo, para no chocar con lo que ya corre en el servidor.

**Crear la aplicación.** En Coolify: proyecto `clic-moda-demo` → recurso del repositorio con el tipo **Docker Compose**, rama de la demo, carpeta base `/` y archivo `/docker-compose.coolify.yml`. En «Domains» de cada servicio pon la dirección con `https://`: `shop` → la tienda y `admin` → el panel (el puerto sale de `expose`; no hace falta escribirlo). Sin copias: los datos de la demo viven en volúmenes del servidor y no se respaldan.

**Direcciones.** Tienda `https://<tienda-demo>` y panel `https://<panel-demo>`: los dominios que se asignen a la demo (el dueño del servidor los conoce).

**Variables que se escriben** (pestaña «Environment Variables»):

| Variable | Valor |
| --- | --- |
| `SHOP_DOMAIN` | `<tienda-demo>` (solo el dominio, sin `https://`; el mismo de «Domains») |
| `ADMIN_DOMAIN` | `<panel-demo>` (igual) |
| `INITIAL_MANAGER_EMAIL` | `gerente@verashoes.local` |
| `SEED_WHATSAPP` | opcional: el WhatsApp que muestra la tienda, de 10 a 15 dígitos con código de país (`59171234567`). Solo cuenta al crearse la configuración inicial; después se cambia en el panel. Vacío: queda el número de ejemplo del código |

**Variables que genera Coolify** (nadie las escribe; persisten entre despliegues y se ven en la misma pestaña, y también se pueden editar ahí): `SERVICE_PASSWORD_DBPASSWORD` (clave de la base) y `SERVICE_PASSWORD_MANAGERPASSWORD` (la contraseña del Gerente). Coolify las crea al guardar el recurso por primera vez.

**Entrar al panel.** Correo `INITIAL_MANAGER_EMAIL`; la contraseña es el valor de `SERVICE_PASSWORD_MANAGERPASSWORD` en Coolify. Solo se usa al crear al primer Gerente: cambiarla en Coolify después no la cambia en el sistema. Para cambiarla, en la terminal del contenedor `api`: `node dist/identity/infrastructure/cli/reset-password.js --email … --password …`.

**Lo que fija el archivo.** `AGENT_MODEL=off`, `CHANNEL_ADAPTER=simulator` (el chat es el simulador), `RETENTION_PURGE=simulate` (no borra datos), `SITE_NOINDEX=1`. Memoria: API 512 MB, base, tienda y panel 256 MB cada uno. Registros de contenedor rotados (5 archivos de 10 MB).

**Que los buscadores no la muestren.** Con `SITE_NOINDEX=1` la tienda y el panel agregan `X-Robots-Tag: noindex, nofollow` a cada respuesta que genera el servidor. `robots.txt` no bloquea nada a propósito: si el buscador no puede entrar, no ve el `noindex`. Los archivos estáticos del build (`/_astro/...`, el favicon) no llevan la cabecera; no son páginas.

**Cada arranque de la API** corre, en orden y con parada si algo falla: migraciones, primer Gerente y catálogo de ejemplo (9 productos). Los tres pasos son idempotentes: reiniciar no duplica nada. La API y la base nunca salen del servidor.

**La IP de la clienta.** El límite de pedidos por IP necesita la IP real. Sin IP fija en la red de Coolify, la API confía en las redes privadas (`TRUST_PROXY=uniquelocal`): solo la tienda y el panel comparten red con ella, y la tienda toma la IP que el proxy de Coolify (Traefik con su configuración por defecto) escribe en `X-Forwarded-For`, que descarta la que trae la clienta. Si algún día se pone una CDN delante, esto hay que rehacerlo.

**Cargar las fotos.** Las fotos de `.demo-fotos/` no están en el repositorio y la API no se abre a internet: se suben por el panel, que ya reenvía las imágenes y las fotos de producto. Desde un equipo con Node y la carpeta de fotos (nombres `<slug>-<n>.jpg`):

```bash
PANEL_URL=https://<panel-demo> \
PHOTOS_EMAIL=gerente@verashoes.local PHOTOS_PASSWORD='<contraseña del Gerente>' \
pnpm db:seed:photos -- .demo-fotos
```

No reemplaza fotos que ya existen (agrega `--force` para hacerlo; `--dry` solo muestra el plan).

**Rama y despliegue.** La aplicación sigue la rama `feat/demo-coolify` con despliegue manual. Al fusionar esa rama en `main`, cambia la rama a `main` en Coolify antes de volver a desplegar; si no, el servidor se queda en la rama vieja.

**Actualizar.** Sube los cambios a la rama y pulsa «Redeploy» en Coolify (o activa el webhook del repositorio). Se reconstruyen las imágenes y los datos se conservan. Si cambias `SHOP_DOMAIN` o `ADMIN_DOMAIN`, cambia también «Domains» y vuelve a desplegar: el dominio queda dentro de la imagen.

**Borrar la demo.** En Coolify, «Delete» del recurso con la casilla de borrar volúmenes marcada (así se van la base y las fotos); después, si el proyecto `clic-moda-demo` queda vacío, bórralo.

**Si algo falla.** Estado y registros de cada servicio en la pestaña «Logs» del recurso. Si la API no arranca, el motivo está en las últimas líneas de su registro (migración, `INITIAL_MANAGER_PASSWORD` de menos de 12 caracteres o `SEED_WHATSAPP` inválido).

## 22. Despacho

La pantalla «Despacho» (en el celular, en el menú de abajo) ordena el trabajo del almacén en tres columnas: «Por preparar», «Listos» y «En camino». Cada pedido pagado es una tarjeta, con la foto, la talla, el color y el estante.

- **Un toque, un paso.** El botón de la tarjeta dice «Listo», después «Salió» y por último «Entregado». El recojo pasa directo de «Listo» a «Entregado». Un mensaje abajo ofrece «Deshacer» durante unos segundos; después, desde la página del pedido, «Volver a…».
- **Terminal.** Los pedidos de terminal salen juntos: marca los que van y toca «Llevar los N». El que no va se desmarca y queda para mañana.
- **Atención.** Lo que necesita atención sale arriba: una cita que pasó, un envío que nadie confirmó o un par que no aparece. Toca «ver» para llegar a ese pedido.
- **Un problema.** En la página del pedido, «Tengo un problema» lo detiene hasta que alguien lo resuelve.
- **Cerrar con devolución.** Es lo último de la página, y solo lo hacen Atención y el Gerente. Se marcan los pares que están en buen estado y vuelven solos a Inventario, sin contar los que ya se apartaron. El cierre deja el dinero «Por devolver» (ver abajo). El cierre no se deshace: si fue un error, se quita la devolución con una nota y se hace un pedido nuevo con el mismo pago; en Inventario el par tiene que quedar una vez (si al cerrar se marcó «Vuelve a la venta», no se toca; si no, se suma antes de hacer el pedido nuevo).
- **Si no hay señal.** La tarjeta queda con «Reintentar». Repetir un toque no duplica nada.

**Los pares que vuelven.** Si un par no entra al inventario, la página del pedido dice «No volvió a Inventario» y una persona lo registra como «Devolución de cliente». Para no sumarlo dos veces:

- Antes de registrar a mano un par que no volvió, mira en Inventario si ya está.
- Antes de reintentar una entrega `order.returned`, mira en Inventario si el par ya se registró a mano.
- No cuentes un modelo mientras su par diga «Registrándose…».

Un par que no volvió sigue diciéndolo aunque ya lo hayas registrado a mano: la página no lee esos movimientos.

**Devolver dinero y apartar un par.** Solo Atención y el Gerente; Despacho lo ve. En el sistema no se mueve dinero: lo devuelve una persona, por QR, transferencia o efectivo, y después lo registra.

- **Dónde se ve.** En «Pedidos», la pestaña «Por devolver» trae el número de pedidos que deben dinero, el más viejo primero, y cada fila dice cuánto y desde cuándo. En la página del pedido, el bloque «Devolución». Se avisa por la fecha que se debe, pero no hay plazo prometido a la clienta.
- **Cuándo nace sola.** Al cerrar con devolución, al cancelar un pedido con pago anotado y al confirmar un pago en un pedido cancelado o rechazado. Un pedido vencido con pago sigue en «Atención»: todavía se puede revivir.
- **Registrar.** Primero devuelve el dinero y después toca «Registrar devolución»: pone el monto, el medio y, si es menos de lo que se debía, una nota (la rebaja acordada en el chat). Para pedirle su QR, el bloque abre el chat. Si dos personas la registran, la segunda lee que ya estaba registrada y avisa al Gerente si también devolvió el dinero.
- **Un registro equivocado.** «Corregir» (o el «Deshacer» del mensaje) lo vuelve a «Por devolver». Si no había nada que devolver, «No hay nada que devolver» lo quita, con el motivo. Todo queda en el historial.
- **Apartar un par.** Si pagó dos pares y aparece uno, o si devuelve uno que ya recibió, toca «Anotar dinero por devolver», elige los pares y, si el par está en buen estado, «Vuelve a la venta»: sube solo a Inventario. El pedido sin entregar sale con los pares que quedan; si el almacén ya lo está empacando, avísale. Un pedido entregado sigue «Entregado». Un par apartado no se puede volver a poner en el pedido: se quita la devolución, y si ya se había devuelto, se abre otra.
- **Otro motivo.** Pagó dos veces, una rebaja por un detalle, o el resto de una devolución enviada en dos partes: se anota con «Otro motivo», el monto y una nota, también en un pedido cancelado o rechazado con pago.
- **Quitar una devolución de un par no descuenta el stock.** Si ese par ya volvió a la venta, la ventana lo dice y enlaza a Inventario: si se vendió, el equipo lo descuenta; si no, queda uno de más.
- **Sin saldo.** Toda devolución es en dinero: no hay saldo, crédito ni nota a favor. Si quiere otro par, hace un pedido nuevo.
- **Una cuenta con dinero por devolver no se borra** por falta de uso.
- **Las notas** no llevan cuentas ni teléfonos: no salen de las pantallas del equipo, pero se guardan con el pedido.
