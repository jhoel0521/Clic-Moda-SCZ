# Proposal

## Why

Al 2026-12-15, todo corre en la máquina de desarrollo. Para abrir la tienda al público hacen falta un servidor con HTTPS, el dominio apuntado a la tienda, copias de la base y de las imágenes que se puedan restaurar y una guía para que una sola persona técnica lo opere. Además, los enlaces de producto que se comparten por WhatsApp tienen que mostrar foto, nombre y precio, y entrar con Google necesita su pantalla de permiso publicada con el enlace a `/privacidad`.

Este change pertenece a la **etapa 2 de `openspec/ROADMAP.md`, «Abrir la tienda al público»**. Su puerta de salida es una de las condiciones de la puerta «Abrir la tienda al público».

## What Changes

- **Producción en una sola máquina con `docker compose`:** un archivo `docker-compose.prod.yml` con la tienda, el panel, la API, PostgreSQL y un proxy con HTTPS automático. Solo el proxy publica puertos (80 y 443) y la base solo la ve la API. Las versiones de las imágenes de terceros quedan fijas.
- **Imágenes en disco:** en producción la API guarda las imágenes en un volumen (`MEDIA_STORAGE=disk`); SeaweedFS queda solo para desarrollo.
- **Proxy y dominios:** la tienda en el dominio y el panel en un subdominio, con certificados que se renuevan solos, redirección de HTTP a HTTPS y de `www` al dominio. El proxy reenvía la IP de la clienta y no guarda registro de accesos.
- **La IP de la clienta llega a la API:** la red interna tiene una subred fija y la API confía solo en la IP de la tienda.
- **Panel detrás del proxy:** el panel reconoce su dominio público, como ya lo hace la tienda, para que sus formularios y subidas no reciban 403.
- **Copias:** una copia diaria de la base y de las imágenes, guardada `BACKUP_KEEP_DAYS` días (14), con un destino opcional fuera del servidor por `rsync` sobre SSH, cifrado y con la misma retención. Un script de restauración guarda antes el estado actual y reemplaza la base viva solo si la copia cargó bien.
- **Instalación desde cero** con un script que comprueba lo que falta, construye, levanta, migra y crea el primer Gerente, y mide el tiempo.
- **Guía de operación** (`docs/operacion.md`): requisitos mínimos del servidor, DNS, instalación, actualización, copias, restauración, registros, Google y el criterio de aceptación de `web-order-flow`.
- **Vista previa de los enlaces de producto:** el título que leen WhatsApp, Facebook y X lleva el nombre y el precio. Un script comprueba 10 enlaces de producto.
- **Pantalla de permiso de Google** publicada con el enlace a `/privacidad`, con los pasos exactos en la guía.
- **Variante de demo en Coolify (2026-12-16):** `docker-compose.coolify.yml` para publicar una demo con productos de ejemplo en un servidor de Coolify compartido, con la cabecera `X-Robots-Tag: noindex, nofollow` en la tienda y el panel (`SITE_NOINDEX=1`), una variable opcional `SEED_WHATSAPP` para el número de la configuración inicial y la carga de fotos por el panel. No es producción: producción sigue con Caddy (D1).

## Puerta de salida (copiada de `openspec/ROADMAP.md`)

- instalación desde cero en 15 min o menos; restauración de una copia en 30 min o menos;
- 10 de 10 enlaces de producto muestran foto, nombre y precio;
- criterio de aceptación de `web-order-flow`, en producción: un pedido desde un teléfono, su código en el panel, confirmar el pago y «Pagado» en la página de la clienta; dos pedidos desde dos redes distintas no comparten el límite por IP; el registro de la API no muestra el aviso de «sin IP»;
- la pantalla de permiso de Google está publicada y enlaza `/privacidad`.

## Capabilities

### New Capabilities

- `production-deployment`: cómo corre la tienda en producción (servicios, red, proxy, HTTPS, IP de la clienta, dominios públicos de la tienda y del panel), las copias y su restauración, la instalación desde cero, la guía de operación y la pantalla de permiso de Google.

### Modified Capabilities

- `shop-catalog-pages`: las etiquetas de compartir de un producto suman `og:title` y `twitter:title` con el nombre y el precio.

## Impact

- **Raíz:** `docker-compose.prod.yml`, carpeta `deploy/` (`Caddyfile`, `.env.example`, `lib.sh`, `install.sh`, `backup.sh`, `restore.sh`, `check.sh`, `cron`), `scripts/check-deploy.mjs` y `docs/operacion.md`.
- **Tienda (`apps/shop`):** `seo.ts`, `StoreLayout.astro` y la página de producto, para el título con precio.
- **Panel (`apps/admin`):** `astro.config.mjs` con `security.allowedDomains` desde `SITE_URL`, y su `Dockerfile` con `ARG SITE_URL`.
- **API (`services/api`):** sin código nuevo. Su `Dockerfile` crea la carpeta de imágenes del volumen; `ARCHITECTURE.md` dice que producción guarda en disco. Se configura por `deploy/.env`.
- **Hoja de ruta:** la fila «Imágenes» de «Puertos y adaptadores».
- **Datos:** sin migraciones.
- **Antes del grupo que espera al servidor:** `paid-order-hold` archivado, porque el criterio de aceptación confirma un pago real.
- **Pedidos externos (hoja de ruta):** dominio, servidor y DNS (socios y desarrollador), cuenta de Google (dueño), y la decisión abierta «a nombre de quién se registra la app de Google y con qué dominio».

## Out of scope

- Elegir o contratar el proveedor del servidor, del dominio o del destino de las copias fuera del servidor: la guía da los requisitos mínimos.
- Más de una máquina, balanceo de carga, réplicas de la base, CDN y monitoreo con alertas.
- Integración continua que despliegue sola al hacer push.
- Analytics, Search Console y datos estructurados adicionales: `growth-seo-analytics`.
- El adaptador real de WhatsApp: etapa 4.
- Cambios de comportamiento de la API.
