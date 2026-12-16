# Resolución de la ronda 1

Corrección de los hallazgos de `consolidated_review_report.md` en los tres planes, con fecha 2026-12-15. Cada línea dice qué cambió y dónde. Abreviaturas de archivo: `pd/` = `openspec/changes/production-deploy/`, `pr/` = `openspec/changes/privacy-retention/` y `ss/` = `openspec/changes/shop-storefront-v2/`.

Validación: `openspec validate <nombre> --strict` da «is valid» en los tres. `privacy-retention` imprime además un aviso INFO: «Archive would refuse this delta: shop-account-pages: target spec does not exist». Es esperado: `shop-account-pages` llega con `customer-accounts` y `order-delivery`, que se archivan antes (Migration Plan de `pr/design.md`). El MODIFIED de `pd/specs/shop-catalog-pages` y el de `ss/specs/shop-catalog-pages` apuntan a una capability que ya existe en `openspec/specs/`.

## Conteo

| Plan | Bloqueantes y mayores | Menores | Resueltos | Descartados con prueba | Declinados (opcionales) |
|---|---|---|---|---|---|
| production-deploy | 15 | 22 | 37 (el menor 19 en parte; el resto, declinado) | 0 | 0 enteros |
| privacy-retention | 8 | 18 | 25 | 0 | 1 (menor 15) |
| shop-storefront-v2 | 11 | 22 | 30 (el menor 17 en parte; el resto, declinado) | 0 | 3 (menores 18, 19 y 20) |

Cada fila suma su total: 15 + 22 = 37; 8 + 18 = 25 + 1; 11 + 22 = 30 + 3. Los declinados y las partes declinadas tienen su motivo en «Declinados, con su motivo»; ninguno queda abierto.

Un hallazgo declinado es una simplificación que el informe marca como opcional: no tiene defecto y se deja con su motivo abajo. Ningún hallazgo se resolvió bajando su severidad.

## production-deploy

| Hallazgo | Qué cambió | Dónde |
|---|---|---|
| PD-01 entorno de cada servicio | Tabla de variables fijas y de `deploy/.env` por servicio, sin `env_file`; `DB_HOST=postgres`, `DB_PORT=5432`, `$DB_NAME` en los scripts; `deploy/lib.sh` con `compose()` y `tools()` | `pd/design.md` D3, D7; `pd/tasks.md` 1.1, 1.2 |
| PD-02 fotos de semilla | Comando completo con `docker run --network clic-moda_app … node scripts/seed-photos.mjs /fotos` (el script solo importa módulos de Node) | `pd/tasks.md` 5.1, 6.3 |
| PD-03 dependencias de 4.1 | 4.1 depende de 1.2 a 1.6, 2.1 y 3.1 | `pd/tasks.md` 4.1 |
| PD-04 de dónde se clona | Sin máquina virtual: el ensayo corre en Docker Desktop con `git worktree add ../clic-moda-ensayo HEAD`; los commits se hacen en la máquina de desarrollo; el servidor clona con una llave de despliegue de solo lectura | `pd/design.md` Términos, D14; `pd/tasks.md` grupo 5, 4.1 |
| PD-05 `paid-order-hold` | Debe estar archivado antes del grupo 6 | `pd/proposal.md` Impact; `pd/design.md` Migration Plan; `pd/tasks.md` encabezado |
| PD-06 «10 de 10 enlaces» | Requisito «Product links preview with photo, name and price» con «Ten product links»; `check-deploy --enlaces` | `pd/specs/production-deployment/spec.md`; `pd/tasks.md` 1.5, 5.1, 6.4 |
| PD-07 «15 minutos» | Una sola definición, «Instalación cronometrada»: desde el primer comando de la guía en un servidor limpio sin Docker hasta entrar al panel por HTTPS como Gerente; sin semilla ni comprobación; solo en el servidor real; servidor de 4 GB | `pd/design.md` Términos, D13; spec «Timed install»; `pd/tasks.md` 6.2 |
| PD-08 `*.localhost` en Alpine | `check-deploy` corre con Node en la máquina y acepta `--ip`, que fija la IP con la opción `lookup` de `https.request` | `pd/design.md` D12; `pd/tasks.md` 1.5, 5.1 |
| PD-09 `rclone.conf` como carpeta | Sale rclone; `install.sh` crea `deploy/offsite_key` vacío con modo 600 antes de montarlo | `pd/design.md` D8, D11 |
| PD-10 restaurar sin guardar | `restore.sh` guarda `antes-de-restaurar-*`, restaura con `--exit-on-error` en `clic_moda_restaurando` y solo la cambia por la viva si terminó bien; trampa `ERR`; escenario «Broken copy» | `pd/design.md` D10; spec; `pd/tasks.md` 1.4, 5.2 |
| PD-11 `rclone sync` | `rsync` por SSH de un archivo cifrado con fecha, poda remota por antigüedad, guarda contra una copia vacía; requisito «The off-site copy is encrypted and never mirrors a deletion» | `pd/design.md` D11; spec; `pd/tasks.md` 1.3, 5.2 |
| PD-12 red plana y SeaweedFS | Imágenes en disco (`MEDIA_STORAGE=disk`, volumen `media`); sale SeaweedFS; red `data` interna con solo `api` y `postgres` | `pd/design.md` D2, D3; `pd/proposal.md`; `pd/tasks.md` 1.1, 1.6 |
| PD-13 IPv6 | Sin registro AAAA; `check-deploy` avisa si el dominio tiene AAAA; escenario «IPv6 record» | `pd/design.md` D12, D13; spec |
| PD-14 copias más largas | Toda copia, también la bajada a mano o la del destino, dura como máximo `BACKUP_KEEP_DAYS`; sale el `scp` manual | `pd/design.md` D9, D11; `pd/tasks.md` 4.1 |
| PD-15 cuentas borradas que vuelven | Anotación de cuentas borradas que `restore.sh` vuelve a aplicar con `DeleteAccountUseCase`; vive en `privacy-retention` | `pr/design.md` D11; `pr/specs/data-retention` «Account deletions are reapplied after a restore»; `pr/tasks.md` 1.5, 3.5, 6.1 |
| Menor 1 fin de `check-deploy` | Corre todos los puntos y sale con 1 al final; el punto 7 usa la IP de `--ip` o la del dominio; `--inseguro` pone `rejectUnauthorized: false` | `pd/design.md` D12 |
| Menor 2 versiones | La última estable el día de la tarea, con `# probado el AAAA-MM-DD`; 5.1 la anota en «Ensayo» | `pd/tasks.md` 1.1, 5.1 |
| Menor 3 servicios | Seis servicios (`herramientas` reemplaza a `backup`), con el ancla de logs en los seis | `pd/design.md` D3; `pd/tasks.md` 1.1 |
| Menor 4 sección «Ensayo» | La crea 4.1, vacía | `pd/design.md` D14; `pd/tasks.md` 4.1 |
| Menor 5 semilla e inventario | Desactivar los 9 productos de `demo-catalog.data.ts` desde el panel (guía y 6.3); el inventario real es insumo de 6.4 | `pd/tasks.md` 4.1, 6.3, 6.4 |
| Menor 6 orden de `restore.sh` | Primero valida la carpeta de la fecha y después `--si` | `pd/design.md` D10; `pd/tasks.md` 1.4 |
| Menor 7 HSTS | `max-age=31536000` sin `includeSubDomains` ni `preload` | `pd/design.md` D4; spec «HSTS» |
| Menor 8 límite por correo | En Context y Risks; la guía pide contraseña larga y cambiar `INITIAL_MANAGER_PASSWORD` | `pd/design.md`; `pd/tasks.md` 4.1 |
| Menor 9 `SeoHead.astro` | Fuera de la lista de archivos; no cambia | `pd/design.md` D17; `pd/proposal.md` Impact; `pd/tasks.md` 2.1 |
| Menor 10 `twitter:title` | Dicho como etiqueta nueva | `pd/design.md` D17 |
| Menor 11 claves | `openssl rand -base64 48 \| tr '+/' '-_' \| tr -d '='` | `pd/design.md` D6 |
| Menor 12 `.gitignore` | Solo suma `deploy/offsite_key` | `pd/design.md` D6; `pd/tasks.md` 1.1 |
| Menor 13 lenguaje y carril | Bloque `caddyfile`; 5.4 con `[infra]` | `pd/design.md` D4; `pd/tasks.md` 5.4 |
| Menor 14 MODIFIED | «Each product has its own search and share tags» como MODIFIED, con los tres escenarios vigentes y dos nuevos | `pd/specs/shop-catalog-pages/spec.md` |
| Menor 15 escenarios sin cita | «Plain HTTP», «www» y «HSTS» citados en 1.5 y 5.1 | `pd/tasks.md` |
| Menor 16 orden de las copias | Base y después imágenes; no hay bucket que vaciar (disco) | `pd/design.md` D9, D10 |
| Menor 17 pasos repetidos | El diseño fija decisión y criterio; los pasos viven en la guía (4.1) | `pd/design.md` D15, D16; `pd/tasks.md` 4.1 |
| Menor 18 «Tareas en dos grupos» | Quitado de What Changes | `pd/proposal.md` |
| Menor 19 simplificaciones | El DNS y la preparación del servidor quedan en una tarea (6.1), y los enlaces con su comprobación en otra (6.4); ver «Declinados» | `pd/tasks.md` grupo 6 |
| Menor 20 términos | «IP», «URL», «dirección de entrega», «log de contenedor», «registro de accesos» | `pd/design.md` Términos |
| Menor 21 frases | Fechas en «hoy», sin «configuración de veinte líneas», «lo más simple» ni «buena latencia»: latencia menor a 150 ms; `set -euo pipefail` con actor (`lib.sh`) | `pd/design.md`, `pd/proposal.md` |
| Menor 22 Context | Coolify es el paso 4.3; textos exactos de los logs de la API | `pd/design.md` Context; `pd/tasks.md` 4.1, 5.3 |

## privacy-retention

| Hallazgo | Qué cambió | Dónde |
|---|---|---|
| PR-01 `NOT NULL` sin valor por defecto | `seen_at` y `last_sign_in_at` con `DEFAULT now()` que queda; relleno aparte; escenario «Older code still inserts»; la tarea lista los siete lugares que insertan sin esas columnas | `pr/design.md` D2, D4; `pr/specs/data-retention`; `pr/tasks.md` 1.1 |
| PR-02 la pasada en todo comando | Sin `onApplicationBootstrap`: `main.ts` llama a `RetentionSweeper.start()` después de `listen`; `SIMULATE` solo llama a los `count*`; prueba con dobles que lanzan si se borra; e2e de que `createApplicationContext` no corre la pasada | `pr/design.md` D5, D6; spec «A simulation never deletes», «The daily pass runs only in the HTTP server»; `pr/tasks.md` 2.4, 3.4 |
| PR-03 reservas vivas | Pedido borrable: ninguna línea `REQUESTED`/`ACTIVE`/`SOLD`, ninguna reserva `ACTIVE`/`FROZEN`/`SOLD`, ningún comando `PENDING`, sin pago anotado, sin caso abierto; `orders_held_by_stock` | `pr/design.md` Términos, D1, D7; spec «An order with live stock waits»; `pr/tasks.md` 1.1, 2.2, 3.1 |
| PR-04 `ordersHeldByCase` | `countHeldByCase` y `countHeldByStock` se llaman en las dos modalidades | `pr/design.md` D5; `pr/tasks.md` 2.4 |
| PR-05 `createSession` | `DELETE`, `INSERT` y `UPDATE` en `dataSource.transaction` | `pr/design.md` D4; `pr/tasks.md` 1.4 |
| PR-06 dependencia del servidor | Depende solo de los grupos 1 a 5 de `production-deploy` | `pr/proposal.md`; `pr/tasks.md` encabezado |
| PR-07 `customer-registry` | «Sin cambiar su teléfono ni el nombre que ya tenía»; el escenario registra otra vez con otro nombre | `pr/specs/customer-registry/spec.md`; `pr/tasks.md` 1.3 |
| PR-08 rutas de otros planes | 4.1 nombra `POST /public/orders`, `PUT /orders/:id/delivery` con su cuerpo, `POST /orders/:id/cancel`, `POST /orders/:id/confirm-payment` y los espías de `Logger.prototype` | `pr/tasks.md` 4.1 |
| Menor 1 pasada que falla | «Cada pasada que termina»; la línea de error lleva clase y código | spec; `pr/design.md` D6; `pr/tasks.md` 3.4 |
| Menor 2 `/privacidad` | MODIFIED de «The privacy policy is public and linked» sobre la versión de `order-delivery` | `pr/specs/shop-account-pages/spec.md` |
| Menor 3 cuenta con pedido abierto | `idleAccounts` y `countIdleAccounts` excluyen cuentas con pedidos abiertos; escenario «Account with an open order» | `pr/design.md` D4; spec; `pr/tasks.md` 2.2, 3.1 |
| Menor 4 sección 19 | «La siguiente sección libre» con `grep "^## "` (hoy la 20) | `pr/tasks.md` 7.1 |
| Menor 5 ayudas de prueba | `newDataSource`, `undoUntil(db, '<nombre>')`, `restoreMigrations`; `undoLastMigration` y `runMigrations` como métodos de `DataSource` | `pr/tasks.md` 1.1 |
| Menor 6 cliente sin caché | Sin caché ni reintento | `pr/design.md` D9; `pr/tasks.md` 5.1 |
| Menor 7 adaptador | `new AccountsEraserAdapter(app.get(DeleteAccountUseCase), app.get(ACCOUNT_ERASURE_LOG))` | `pr/tasks.md` 3.2 |
| Menor 8 límite por IP | `startApp({ env: { WEB_ORDER_LIMIT: '1000' } })` | `pr/tasks.md` 4.2 |
| Menor 9 reloj del fake | Parámetro opcional `now` en el constructor de `InMemoryCustomersRepository` | `pr/tasks.md` 1.3 |
| Menor 10 comando | Migraciones antes de la verificación 2; «Command with the apply flag» citado; `--aplicar` ignora `RETENTION_PURGE` | `pr/design.md` D5; `pr/tasks.md` 3.5 |
| Menor 11 términos | Equivalencias de pago anotado y caso abierto; «se cierra» en `/privacidad` | `pr/design.md` Términos, D9; spec |
| Menor 12 quién enciende | «Quien opera el servidor, con el visto bueno del Gerente» | `pr/proposal.md`; `pr/design.md` Migration Plan; `pr/tasks.md` 7.3 |
| Menor 13 qué borra cada método | `purgeOrders` borra las clientas de su lote y `purgeCustomers` las que ya no tenían pedidos; `countIdleAccounts` en lugar de un límite alto | `pr/design.md` D3, D4; `pr/tasks.md` 2.1 |
| Menor 14 lote | `RETENTION_BATCH = 50` | `pr/design.md` D3; `pr/tasks.md` 3.1 |
| Menor 15 simplificación | Declinado; ver abajo | — |
| Menor 16 vocabulario | «Pasada» (sin «barrido»), `AccountEraserPort` por nombre, «se registró por última vez» | `pr/design.md` Términos |
| Menor 17 relleno y números | Frases quitadas; los plazos se escriben como variables con su valor por omisión | `pr/proposal.md`, `pr/design.md` |
| Menor 18 carril de 6.5 | Toda tarea lleva carril; tabla de carriles | `pr/tasks.md` |

## shop-storefront-v2

| Hallazgo | Qué cambió | Dónde |
|---|---|---|
| SS-01 líneas de la tarjeta | La franja reserva dos líneas de detalle (`scope` y `summary`) en las dos formas; escenario «Card content in both shapes» | `ss/design.md` D3; `ss/specs/shop-storefront` |
| SS-02 la página del producto | Entra en el change solo para los ajustes de la puerta; `srcset` y `sizes` sobre `card` y `thumb`, sin formatos nuevos; slug fijo `stiletto-luna`; `--puerta` mide `/catalogo` y `/p/stiletto-luna` | `ss/proposal.md`; `ss/design.md` Context, D1, D3, D9; spec «The storefront meets its performance budget»; `ss/tasks.md` 1.1, 5.2 |
| SS-03 disposición del bento | Tabla de posiciones por ancho | `ss/design.md` D6 |
| SS-04 un solo enlace | Recuadros y grupos definidos; «Ver el catálogo» es un `span` dentro del enlace de la marca; escenario «One link per tile» | `ss/design.md` D6; spec |
| SS-05 ancho | Un bloque por fila hasta `lg` y dos desde `lg`; escenario «Wide screen» a 768 y 1280 px | `ss/design.md` D2; spec; `ss/tasks.md` 2.3 |
| SS-06 total | `data-total` en `CatalogChunk` | `ss/design.md` D4, D5; `ss/tasks.md` 2.2, 3.1 |
| SS-07 color `action` | La tienda lleva el token `semantic.color.action` a la variable de marca: `bg-brand text-on-brand`. El color de marca llega de la configuración (`GET /store-settings`); el respaldo de `global.css` es `#c7305a`, el valor del token. Sin clase `action` | `ss/design.md` Context, D6, D7 |
| SS-08 lint con Playwright | 1.2 toca `eslint.config.mjs`, `tsconfig.json`, `.prettierignore` y `.gitignore`; 1.1 toca `.prettierignore` (`lighthouse/`) | `ss/tasks.md` 1.1, 1.2 |
| SS-09 1.1 sin ejecutar | Chrome instalado como requisito previo (Lighthouse corre antes que Playwright); versiones exactas; `lighthouse.test.mjs` listado; `node --test` a mano; sin `--` | `ss/design.md` D1; `ss/tasks.md` encabezado, 1.1 |
| SS-10 orden de cierre | `ux-check` (5.1) y después la medición (5.2), con hasta 3 rondas de ajuste y el número real si no se llega | `ss/design.md` D9; `ss/tasks.md` 5.1, 5.2 |
| SS-11 la demo | Proposal, spec y design dicen lo mismo: la demo da el estilo visual y la disposición es de este change; los socios la confirman en Open Questions | `ss/proposal.md` Why; spec Purpose; `ss/design.md` Resumen, Context, Open Questions |
| Menor 1 `Cache-Control` | Decisión nueva: el catálogo y el fragmento no fijan `Cache-Control` | `ss/design.md` Context, D4 |
| Menor 2 `robots.txt` | Escenario «Robots excludes the fragment», citado en 2.2 | spec; `ss/tasks.md` 2.2 |
| Menor 3 filtros y página anterior | Los filtros inválidos se ignoran como en `/catalogo`; escenarios «Page past the end» y «Earlier models» | `ss/design.md` D4; spec; `ss/tasks.md` 2.2, 3.1 |
| Menor 4 Resumen | Sección `## Resumen` | `ss/design.md` |
| Menor 5 Open Questions | En viñetas | `ss/design.md` |
| Menor 6 carril de 5.3 | `[documentación]` y tabla de carriles | `ss/tasks.md` |
| Menor 7 D6 repite el spec | Sin umbrales de 48 y 12 px ni nombres de leyes en D6 | `ss/design.md` D6 |
| Menor 8 desempate | Alfabético | `ss/design.md` D6; `ss/tasks.md` 4.1 |
| Menor 9 recojo sin datos | «Escríbenos para coordinar el recojo»; escenario «Pickup without address» | `ss/design.md` D6; spec; `ss/tasks.md` 4.2 |
| Menor 10 mediana | De cada métrica por separado, con prueba | `ss/design.md` D1; `ss/tasks.md` 1.1 |
| Menor 11 puertos | 1.2 anota 10016 a 10019 en el `$comment` de `ports.json` (ver «Decisiones») | `ss/tasks.md` 1.2 |
| Menor 12 `png.ts` | Copiado a `apps/shop/e2e/support/png.ts` | `ss/tasks.md` 1.2 |
| Menor 13 alto de la franja | `--card-text: 9rem`, que 2.1 o 2.3 ajusta solo si el encaje lo pide | `ss/design.md` D3; `ss/tasks.md` 2.1, 2.3 |
| Menor 14 `pageSize` | Después de `page`, solo si no es 12 | `ss/design.md` D4; `ss/tasks.md` 2.2 |
| Menor 15 precio | En texto solo sin `view` | `ss/design.md` Context, D3 |
| Menor 16 bloque de 3 | Dicho en D2 y excluido de la prueba de bordes | `ss/design.md` D2; `ss/tasks.md` 2.3 |
| Menor 17 Playwright | «Walk every page» pasa a una prueba sobre el HTML (3.1); la geometría, el tabulador y la carga continua siguen en el navegador | `ss/tasks.md` 3.1, 3.2 |
| Menor 18 ramas de la carga | Declinado; ver abajo | — |
| Menor 19 fotos de categorías | Declinado; ver abajo | — |
| Menor 20 un solo Chromium | Declinado; ver abajo | — |
| Menor 21 `minmax` | Alternativa por probar en 2.3 antes de adoptarla | `ss/design.md` D2; `ss/tasks.md` 2.3 |
| Menor 22 estilo | Tildes y comillas en `shop-catalog-pages`; sin «cansa la memoria», «más que el catálogo esperado», «las fotos ya llevan el zapato al centro» ni «script pequeño» | `ss/specs/shop-catalog-pages/spec.md`; `ss/design.md`; `ss/proposal.md` |

## Declinados, con su motivo

- **production-deploy, menor 19 (parte):** `--sin-construir` se queda porque 6.2 lo usa como respaldo si la instalación cronometrada pasa de 15 minutos por compilar en el servidor. `check-deploy` se queda entero: cada punto es un escenario del spec que la puerta pide.
- **privacy-retention, menor 15:** la pasada en el proceso HTTP es la corrección de PR-02. Simular con el mismo SQL y `ROLLBACK` ejecuta los `DELETE` dentro de la transacción, y el spec «A simulation never deletes» pide que la simulación no llame a ningún método que borra. `retention_runs` es lo que consulta quien opera antes de encender el borrado (Migration Plan «En el servidor»); la línea del log se rota. La ruta pública de los plazos evita copiar la misma variable en la tienda y en la API.
- **shop-storefront-v2, menor 17 (parte):** la geometría del masonry, el orden del tabulador, la carga continua y volver atrás solo se pueden medir en un navegador; por eso la segunda base y las pruebas de Playwright se quedan. Lo que se puede probar sobre el HTML («Walk every page») pasó a Vitest.
- **shop-storefront-v2, menor 18:** el tope, el botón, el reintento, el foco y `replaceState` son cada uno un escenario que pide la accesibilidad o la puerta (el pie al alcance, el anuncio, el error y volver atrás). Bajar el tope a 1 o dejar solo el botón es una decisión de uso: quedó en Open Questions («Cuántas cargas automáticas antes de pedir un toque»), con 3 como valor inicial.
- **shop-storefront-v2, menor 19:** la demo aprobada muestra las categorías con foto (`ss/design.md` Context), y el caso sin foto ya tiene escenario («Category without a photo»), así que quitar las fotos alejaría la portada de la demo sin quitar un caso.
- **shop-storefront-v2, menor 20:** la puerta dice «Lighthouse de Chrome», y 1.1 mide la línea base antes de que exista Playwright (1.2); Lighthouse usa el Chrome de la máquina y Playwright el Chromium que instala.

## Descartados

Ninguno: no hubo hallazgos falsos en esta ronda. Los descartes del propio informe («Hallazgos descartados») se mantienen.

## Decisiones tomadas al corregir

- `production-deploy`: contenedor `herramientas` (alpine con rsync, openssh-client, openssl y tar) para todo el trabajo de archivos de las copias, igual en Linux y en Git Bash; `check-deploy --ip`; copia fuera del servidor cifrada con `openssl enc`; servidor mínimo de 4 GB; sin registro AAAA.
- `privacy-retention`: la anotación de borrados vive en `accounts`, se escribe antes de borrar y se poda a los `BACKUP_KEEP_DAYS + 1` días; lote de 50; `--aplicar` no mira `RETENTION_PURGE`; las cuentas con pedido abierto no se borran; `AccountEraserPort` también poda la anotación.
- `shop-storefront-v2`: los puertos de las pruebas de navegador van en el `$comment` de `ports.json`, no en `apps`, porque `scripts/orchestrate.mjs` (`preflight`) revisa cada puerto de `apps` y bloquearía `pnpm dev` mientras corren las e2e; `--card-text: 9rem` como valor inicial; la tarjeta alta solo ofrece `card` en `srcset` porque no hay otro formato 4:5.
