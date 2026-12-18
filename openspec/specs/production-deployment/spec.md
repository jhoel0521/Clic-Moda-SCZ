# production-deployment Specification

## Purpose

Definir cómo corre la tienda en producción en una sola máquina: qué queda expuesto, cómo llega la clienta por HTTPS, dónde viven las imágenes, cómo se instala, cómo se copian y restauran los datos y qué dice la guía de operación.

## Requirements

### Requirement: Only the proxy is reachable from outside
En producción SHALL publicar puertos solo el proxy, el 80 y el 443. La API, la base de datos, la tienda y el panel MUST NOT publicar ningún puerto en la máquina, y la base MUST ser alcanzable solo por la API.

#### Scenario: Published ports
- **WHEN** se listan los puertos publicados de la instalación de producción
- **THEN** son solo el 80 y el 443 del proxy

#### Scenario: API from outside
- **WHEN** alguien abre desde otra máquina el puerto 10010 o el 5432 de la IP del servidor
- **THEN** la conexión se rechaza o no responde

#### Scenario: Database from the shop
- **WHEN** el contenedor de la tienda intenta conectarse a `postgres:5432`
- **THEN** el nombre no resuelve o la conexión no se establece

### Requirement: Every page is served over HTTPS
El proxy SHALL servir la tienda en el dominio y el panel en su subdominio con un certificado válido que obtiene y renueva solo. Una petición por HTTP MUST recibir una redirección permanente a HTTPS y `www.<dominio>` MUST redirigir al dominio.

#### Scenario: Plain HTTP
- **WHEN** se pide `http://<dominio>/catalogo`
- **THEN** la respuesta es una redirección 308 a `https://<dominio>/catalogo`

#### Scenario: www
- **WHEN** se pide `https://www.<dominio>/p/sandalia-mia`
- **THEN** la respuesta redirige a `https://<dominio>/p/sandalia-mia`

#### Scenario: HSTS
- **WHEN** se pide cualquier página por HTTPS
- **THEN** la respuesta trae `Strict-Transport-Security` con `max-age` de al menos un año, sin `includeSubDomains` ni `preload`

### Requirement: The customer's IP reaches the API
El proxy SHALL reemplazar `X-Forwarded-For` por la IP desde la que recibe la petición y entregar el `Host` y `X-Forwarded-Proto`. La API MUST confiar solo en la IP fija de la tienda dentro de la red interna, y el dominio MUST NOT tener registro `AAAA`.

#### Scenario: Forged header
- **WHEN** una clienta envía un pedido con `X-Forwarded-For: 1.2.3.4` inventado
- **THEN** la API cuenta el pedido en el cupo de la IP real de la clienta, y su log no tiene «Pedido web sin IP de la clienta» ni «Llegó X-Forwarded-For desde una dirección en la que no se confía»

#### Scenario: IPv6 record
- **WHEN** el dominio de la tienda resuelve a una IPv6
- **THEN** la comprobación de la instalación lo avisa

### Requirement: The proxy keeps no access log
El proxy MUST NOT guardar registro de accesos, porque las URL `/pedido/<id>` son enlaces secretos.

#### Scenario: After an order
- **WHEN** una clienta abre `/pedido/<id>` en producción
- **THEN** ningún log del proxy contiene esa URL

### Requirement: Shop and admin accept their own forms behind the proxy
La tienda y el panel SHALL reconocer su dominio público, que reciben al construir y al ejecutar como `SITE_URL`. Un formulario o una subida enviados desde su propio dominio por HTTPS MUST NOT recibir 403, y uno de otro sitio MUST recibirlo.

#### Scenario: Image upload in the admin
- **WHEN** el Gerente sube una foto desde `https://panel.<dominio>/imagenes`
- **THEN** la subida responde con éxito y la foto aparece en la lista

#### Scenario: Cart form in the shop
- **WHEN** una clienta agrega un par al carrito desde `https://<dominio>/p/<slug>`
- **THEN** la tienda responde con una redirección, no con 403

#### Scenario: Form from another site
- **WHEN** llega un `POST` a `https://<dominio>/carrito` con `Origin: https://otro.example`
- **THEN** la tienda responde 403

### Requirement: Images are kept on disk in a volume
En producción la API SHALL guardar las imágenes en disco, en un volumen propio que sobrevive a reconstruir y reiniciar los contenedores.

#### Scenario: Photo after an update
- **WHEN** el Gerente sube una foto y después se corre `deploy/install.sh` otra vez
- **THEN** la foto sigue apareciendo en la tienda

### Requirement: Product links preview with photo, name and price
Cada URL de producto SHALL entregar a WhatsApp y a Facebook `og:title` con el nombre y el precio en `Bs`, y `og:image` con una URL `https://` del dominio de la tienda que responde 200 con una imagen JPEG de 1200 de ancho y 300 KB o menos.

#### Scenario: Ten product links
- **WHEN** se piden 10 URL de producto del sitemap con el `User-Agent` de WhatsApp y con el de Facebook
- **THEN** las 10 cumplen el título y la imagen, y en un chat de WhatsApp las 10 vistas previas muestran foto, nombre y precio

### Requirement: Third-party images have fixed versions
`docker-compose.prod.yml` SHALL nombrar cada imagen de terceros con una etiqueta de versión fija. MUST NOT usar `latest`.

#### Scenario: Compose file
- **WHEN** se busca `:latest` o una imagen sin etiqueta en `docker-compose.prod.yml`
- **THEN** no hay ninguna

### Requirement: Container logs are bounded
Cada servicio de producción SHALL rotar su log de contenedor con un tamaño y un número de archivos máximos, para que el disco no se llene.

#### Scenario: Log options
- **WHEN** se inspecciona la configuración de logs de cualquier servicio de producción
- **THEN** tiene `max-size` y `max-file`

### Requirement: A fresh install takes 15 minutes or less
Siguiendo solo `docs/operacion.md` en un servidor limpio con los requisitos mínimos, el tiempo desde el primer comando de la guía, con Docker sin instalar, hasta entrar al panel por HTTPS como Gerente SHALL ser de 15 minutos o menos. Cuenta completar `deploy/.env` con valores preparados; no cuentan cargar el catálogo ni comprobar.

#### Scenario: Timed install
- **WHEN** se sigue la guía en un servidor limpio con un cronómetro
- **THEN** el cronómetro marca 15 minutos o menos al entrar al panel por HTTPS como Gerente

#### Scenario: Images missing without a build
- **WHEN** se corre `deploy/install.sh --sin-construir` y falta alguna de las cuatro imágenes propias (tienda, panel, API o herramientas)
- **THEN** el script se detiene y nombra la imagen que falta

#### Scenario: Missing setting
- **WHEN** se corre `deploy/install.sh` sin `DB_PASSWORD` en `deploy/.env`
- **THEN** el script se detiene antes de llamar a Docker y nombra la variable que falta

### Requirement: The database and images are copied every day
Una tarea diaria SHALL copiar la base y las imágenes en una carpeta con la fecha, comprobar que las dos se pueden leer y borrar las carpetas de más de `BACKUP_KEEP_DAYS` días. Toda copia MUST durar como máximo `BACKUP_KEEP_DAYS` días, también fuera del servidor.

#### Scenario: Daily copy
- **WHEN** corre `deploy/backup.sh`
- **THEN** existe la carpeta del día con `base.dump` e `imagenes.tar.gz`, `pg_restore --list` lee el volcado y `gzip -t` acepta el archivo de imágenes

#### Scenario: Old copies
- **WHEN** corre `deploy/backup.sh` con una carpeta de copia (`AAAA-MM-DD` o `antes-de-restaurar-*`) de hace 14 días, otra de hace 13 días y `BACKUP_KEEP_DAYS=14`
- **THEN** la de 14 días ya no existe y la de 13 sigue

#### Scenario: Failed second copy
- **WHEN** ya hay una copia completa del día y una segunda corrida de `deploy/backup.sh` falla a mitad
- **THEN** el script termina con error, no queda ningún archivo `.parcial` y `base.dump` e `imagenes.tar.gz` del día siguen siendo los de la primera corrida y se pueden leer

### Requirement: The off-site copy is encrypted and never mirrors a deletion
Con un destino configurado, la copia del día SHALL llegar a él como un archivo cifrado con la fecha en el nombre, y el destino MUST podarse solo por antigüedad. Una copia del día vacía o ausente MUST NOT enviarse.

#### Scenario: Off-site copy
- **WHEN** corre `deploy/backup.sh` con `BACKUP_OFFSITE` configurado
- **THEN** el destino tiene `clic-moda-<fecha>.tar.enc`, que no se lee sin `BACKUP_PASSPHRASE`, y los de más de `BACKUP_KEEP_DAYS` días ya no están

#### Scenario: Empty local folder
- **WHEN** corre `deploy/backup.sh` y el volcado del día quedó vacío
- **THEN** el script termina con error, no envía nada y no borra nada en el destino

### Requirement: A copy restores in 30 minutes or less without risking the live data
`deploy/restore.sh <fecha> --si` SHALL guardar antes el estado actual, cargar la copia en una base aparte y reemplazar la base viva solo si la carga terminó bien, en 30 minutos o menos hasta que la tienda responde con los datos de la copia. Cualquier error MUST detener el script.

#### Scenario: Timed restore
- **WHEN** se restaura la copia de ayer en una instalación con pedidos y fotos de hoy
- **THEN** la tienda y el panel muestran los productos, fotos y pedidos de ayer, y el script imprime un tiempo de 30 minutos o menos

#### Scenario: Interrupted restore
- **WHEN** `deploy/restore.sh <fecha> --si` recibe Ctrl-C, `TERM` o `HUP` después de detener la tienda y antes de confirmar el cambio de base
- **THEN** el script levanta la tienda, el panel y la API una sola vez, la base viva conserva los datos de antes y dice que la tienda quedó con ellos

#### Scenario: Undo failed
- **WHEN** falla el cambio de base y no se puede deshacer el cambio de nombres
- **THEN** el script no borra ninguna base, deja las apps detenidas e imprime los comandos exactos para volver a la base de antes

#### Scenario: Leftover database
- **WHEN** existe `clic_moda_anterior` de una restauración anterior y se corre `deploy/restore.sh <fecha> --si`
- **THEN** el script se detiene antes de cambiar nada y da los comandos para conservar esa base con otro nombre o borrarla

#### Scenario: Broken copy
- **WHEN** se restaura con `--si` una copia cuyo volcado está dañado
- **THEN** el script termina con error, la tienda sigue con los datos de antes y existe la carpeta `antes-de-restaurar-<fecha y hora>`

#### Scenario: Restore asks first
- **WHEN** se corre `deploy/restore.sh` sobre una fecha que existe, sin `--si`
- **THEN** el script dice qué va a reemplazar y no cambia nada

### Requirement: The operation guide covers the whole lifecycle
`docs/operacion.md` SHALL decir los requisitos mínimos del servidor, los registros DNS, la instalación, la actualización, las copias, la copia fuera del servidor, la restauración, dónde ver los logs, cómo cambiar una clave, la pantalla de permiso de Google y el criterio de aceptación en producción, cada uno con sus comandos.

#### Scenario: Commands exist
- **WHEN** se revisa cada comando de la guía
- **THEN** cada script o archivo que nombra existe en el repositorio

### Requirement: The Google consent screen links the privacy page
La pantalla de permiso de Google de la tienda SHALL estar publicada, con el dominio de la tienda autorizado y el enlace a `https://<dominio>/privacidad`, y su URL de regreso MUST ser `https://<dominio>/cuenta/google/regreso`.

#### Scenario: Published consent screen
- **WHEN** una clienta toca «Entrar con Google» en producción
- **THEN** Google muestra el nombre de la tienda y su enlace a `/privacidad`, y al aceptar vuelve a la tienda con la sesión abierta

### Requirement: The web order flow passes in production
Antes de anunciar la tienda, el equipo SHALL pasar en producción el criterio de aceptación de `web-order-flow`: un pedido desde un teléfono, su código en el panel, confirmar el pago y «Pagado» en la página de la clienta; dos pedidos desde dos redes distintas no comparten el límite por IP; el log de la API no muestra el aviso de «sin IP».

#### Scenario: End to end on the server
- **WHEN** con `WEB_ORDER_LIMIT=1`, una persona del equipo hace un pedido desde su teléfono con datos móviles y otra desde una red wifi
- **THEN** los dos se aceptan y aparecen en «Pedidos» con su código, confirmar el pago de uno muestra «Pagado» en su página y `logs api` no contiene «Pedido web sin IP de la clienta»

### Requirement: A public demo is not indexed by search engines
Con `SITE_NOINDEX=1`, la tienda y el panel SHALL agregar `X-Robots-Tag: noindex, nofollow` a toda respuesta que genera el servidor, incluidas las redirecciones y los errores. El valor MUST leerse al responder y no al construir, `robots.txt` MUST NOT bloquear el acceso (si el buscador no puede entrar, no ve el `noindex`) y, sin la variable (o distinta de `1`), las respuestas MUST quedar sin esa cabecera.

#### Scenario: Demo with the variable
- **WHEN** con `SITE_NOINDEX=1` se pide una página de la tienda, una que no existe y la pantalla de acceso del panel
- **THEN** las tres respuestas traen `X-Robots-Tag: noindex, nofollow`

#### Scenario: Redirect
- **WHEN** con `SITE_NOINDEX=1` se pide una página del panel sin sesión
- **THEN** la redirección a la pantalla de acceso trae `X-Robots-Tag: noindex, nofollow`

#### Scenario: Without the variable
- **WHEN** la variable no está definida
- **THEN** ninguna respuesta trae `X-Robots-Tag` por esta causa

### Requirement: The Coolify demo does not expose the API and keeps the customer's IP
`docker-compose.coolify.yml` SHALL NOT publicar puertos, fijar nombres de contenedor, de proyecto o de imagen, ni fijar subredes o direcciones IP. La API y la base MUST NOT anunciarse al proxy. Cada reinicio de la API MUST aplicar migraciones, primer Gerente y catálogo de ejemplo sin duplicar datos, y MUST fallar si uno de esos pasos falla. Un `X-Forwarded-For` que trae la clienta MUST NOT cambiar la IP con la que la API cuenta su límite de pedidos.

#### Scenario: Restart
- **WHEN** la API se reinicia dos veces con la demo cargada
- **THEN** quedan 9 productos, un Gerente y la misma configuración, sin movimientos de stock nuevos

#### Scenario: A step fails
- **WHEN** `SEED_WHATSAPP` no es un número válido o la contraseña del Gerente tiene menos de 12 caracteres, en una base nueva
- **THEN** el contenedor de la API termina con error y no queda una API respondiendo

#### Scenario: Forged header behind the proxy
- **WHEN** con `WEB_ORDER_LIMIT=1`, desde una misma máquina se hacen dos pedidos, el segundo con `X-Forwarded-For` inventado, y desde otra máquina uno más
- **THEN** el segundo se rechaza con «Hiciste varios pedidos seguidos» y el de la otra máquina se acepta

### Requirement: The initial WhatsApp number can be set without writing it in the code
`seed-catalog` SHALL leer `SEED_WHATSAPP` (opcional) al crear la configuración inicial de la tienda y validarlo con las reglas del número de WhatsApp. Sin la variable o vacía, la configuración MUST quedar igual que antes. Una vez creada la configuración, la variable MUST NOT cambiarla.

#### Scenario: With a valid number
- **WHEN** `SEED_WHATSAPP=59179990001` en una base sin configuración
- **THEN** la tienda muestra ese número y los demás valores de arranque no cambian

#### Scenario: Invalid number
- **WHEN** `SEED_WHATSAPP=12ab` en una base sin configuración
- **THEN** el script termina con error y no guarda configuración

### Requirement: Demo photos load through the panel
`scripts/seed-photos.mjs` SHALL poder subir las fotos por el panel cuando se define `PANEL_URL`: entra con `/api/login`, usa la cookie de sesión y el `Origin` del panel y no necesita acceso a la API.

#### Scenario: Upload through the panel
- **WHEN** se corre el script con `PANEL_URL` y el correo y la contraseña del Gerente sobre la demo
- **THEN** los productos quedan con sus fotos y la tienda las muestra

### Requirement: Live updates pass through the proxy without delay
En producción, los avisos en vivo de `/pedido/<código de enlace o id>` SHALL llegar al navegador por el dominio de la tienda en 2 segundos o menos, sin que el proxy los junte, los comprima ni los guarde, y la API MUST seguir sin ser alcanzable desde fuera.

#### Scenario: Notice through the production proxy
- **WHEN** con el stack de producción levantado una página mira un pedido por HTTPS y el equipo lo marca «preparado»
- **THEN** el aviso llega en 2 segundos o menos y la página muestra «Listo para recoger»

#### Scenario: Quiet connection through the proxy
- **WHEN** la conexión pasa 5 minutos sin cambios
- **THEN** sigue abierta y recibiendo señales de vida

#### Scenario: Page closed behind the proxy
- **WHEN** hay 10 páginas mirando un pedido por HTTPS, se cierra una pestaña y se abre otra
- **THEN** la nueva recibe los avisos en vivo
