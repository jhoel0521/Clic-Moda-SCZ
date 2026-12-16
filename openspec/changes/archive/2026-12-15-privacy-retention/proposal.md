# Proposal

## Why

La tienda guarda el nombre y el WhatsApp de toda clienta que confirma un pedido, también de la que nunca paga, y guarda las cuentas aunque nadie vuelva a usarlas. Al 2026-12-15, esos datos no tienen plazo: se borran solo a pedido, como dice `/privacidad`. El dueño pidió una política de privacidad clara y básica (2026-12-08), y la hoja de ruta fija el plazo de borrado en 90 días como valor inicial («Decisiones adoptadas por defecto»).

Este change pertenece a la **etapa 2 de `openspec/ROADMAP.md`, «Abrir la tienda al público»**. Va después de `production-deploy` y no frena la apertura.

## What Changes

- **Borrado por plazo de lo que nunca se pagó.** Un pedido cancelado, vencido o rechazado, sin pago ni pago anotado, sin un caso abierto y sin stock vivo (reservas o comandos de stock a su nombre), se borra entero (sus líneas y la dirección de entrega incluidas) cuando pasan `RETENTION_NEVER_PAID_DAYS` días (90) desde que se cerró. La clienta (`customers`, con su nombre y su teléfono) se borra cuando ya no le queda ningún pedido y no se registró en el mismo plazo.
- **Borrado de cuentas sin uso.** Una cuenta en la que nadie entra en `RETENTION_IDLE_ACCOUNT_DAYS` días (365) y sin un pedido en curso se borra igual que cuando la clienta lo pide: sus pedidos quedan, sin la cuenta. La API anota cuándo se entró por última vez.
- **Nunca se borra un pedido pagado o con el pago anotado**, ni sus datos de contacto.
- **Simulación primero.** Un comando dice cuántas filas tocaría el borrado, sin tocar nada; una simulación no puede borrar con ninguna configuración. La pasada diaria corre solo en el servidor HTTP, arranca simulando y borra solo cuando quien opera el servidor la enciende en la configuración, con el visto bueno del Gerente.
- **Un borrado de cuenta no vuelve con una copia.** Cada borrado de cuenta anota la fecha y el id, sin otro dato, en un archivo fuera de la base que va en cada copia; restaurar una copia vuelve a aplicar los borrados posteriores a su fecha.
- **Registro de cada pasada.** Cada pasada, simulada o real, deja una fila con la fecha, el modo, los plazos y cuántos pedidos, clientas y cuentas tocó y cuántos pedidos retuvo, sin ningún dato de una persona.
- **Plazos en un solo lugar.** Los plazos y los días que las copias de seguridad guardan lo borrado son variables de la API. Una ruta pública los entrega y `/privacidad` los dice con esos números.

## Puerta de salida (copiada de `openspec/ROADMAP.md`)

Los datos de contacto de un pedido nunca pagado se borran al cumplirse el plazo, y la página de privacidad dice ese plazo.

## Capabilities

### New Capabilities

- `data-retention`: qué se borra, cuándo y cómo (los pedidos nunca pagados, las clientas sin pedidos y las cuentas sin uso), qué nunca se borra, la simulación, el registro de cada pasada, la configuración, la ruta pública de los plazos y lo que `/privacidad` dice de ellos.

### Modified Capabilities

- `customer-registry`: registrar una clienta anota cuándo se registró por última vez, para que el borrado nunca quite a una clienta que está pidiendo.
- `shop-account-pages`: la política de privacidad dice que lo no pagado se borra por plazo (requisito «The privacy policy is public and linked», en la versión de `order-delivery`).

## Impact

- **API (`services/api`):** contexto nuevo `privacy` con su caso de uso, su repositorio, su adaptador hacia `accounts`, su pasada diaria (arrancada desde `main.ts`), su comando y la ruta `GET /public/privacy-terms`. Una migración suma `customers.seen_at`, `customer_accounts.last_sign_in_at` (las dos con valor por defecto) y la tabla `retention_runs`. `customers` refresca `seen_at` al registrar y el almacén de sesiones de clientas anota `last_sign_in_at` en una transacción. `accounts` suma la anotación de borrados y su comando de volver a aplicarlos. Variables nuevas: `RETENTION_NEVER_PAID_DAYS`, `RETENTION_IDLE_ACCOUNT_DAYS`, `RETENTION_PURGE`, `BACKUP_KEEP_DAYS` y `ERASURE_LOG_PATH`.
- **Tienda (`apps/shop`):** cliente de la ruta de plazos y una sección nueva en `/privacidad`.
- **Panel (`apps/admin`):** sin cambios.
- **Datos:** `docs/database.dbml` suma las dos columnas y la tabla.
- **Infraestructura:** `docker-compose.prod.yml` (variables y volumen `registro` de la API), `services/api/Dockerfile` (carpeta `/data/registro`), `deploy/backup.sh` (la anotación de borrados en cada copia), `deploy/restore.sh` (volver a aplicar los borrados) y `deploy/.env.example`.
- **Operación:** la guía `docs/operacion.md` de `production-deploy` suma cómo simular, encender y revisar el borrado.
- **Depende de:** `customer-accounts` archivado (borra cuentas con su `DeleteAccountUseCase` y toca su almacén de sesiones), `paid-order-hold` archivado (la regla del pago anotado), `order-delivery` archivado (`orders.delivery_address` y su mención en `/privacidad`) y los grupos 1 a 5 de `production-deploy` aplicados (el compose, los scripts de copia, la guía y `BACKUP_KEEP_DAYS`), sin esperar a su grupo del servidor.

## Out of scope

- Borrar datos de pedidos pagados o con el pago anotado: son registro de venta.
- Borrar la cuenta desde la tienda, avisar a la clienta antes de borrar y exportar sus datos.
- Una pantalla del panel para ver las pasadas: se leen en la base o en el log de la API.
- Borrar chats y comprobantes de WhatsApp: llegan en la etapa 4 con su propio plazo.
- Cambiar el plazo desde el panel: se cambia por configuración.
