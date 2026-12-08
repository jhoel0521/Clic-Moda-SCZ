# Resolución de la revisión EGM, ronda 1

El dueño cambió el modelo el 2026-12-08: el correo identifica la cuenta, se entra con correo y contraseña o con Google, y el WhatsApp va en el perfil y lo valida a mano el equipo. Con eso respondió la sección 5 («Para el dueño») del informe consolidado. Se reescribieron `proposal.md`, `design.md`, `tasks.md` y los doce specs.

Resumen: 87 aplicados, 1 aplicado en parte (C8), 0 sin objeto, 1 descartado (C7).

D = `design.md`, T = `tasks.md`, P = `proposal.md`, S = `specs/<capacidad>/spec.md`.

Del dueño son el modelo (el correo identifica la cuenta, se entra con correo y contraseña o con Google, el WhatsApp va en el perfil y el equipo lo valida a mano), la política de privacidad y que el límite por IP vale solo sin cuenta. Lo demás que esta tabla resuelve son decisiones del diseño.

| Ítem | Severidad | Resultado | Dónde | Qué cambió |
|---|---|---|---|---|
| C1 | Blocker | aplicado | D1; T 1.2, 8.5 | Una sola migración agrega `orders.account_id`; 8.5 cambia `order.rows.ts` y el repositorio SQL, sin entidad ORM. |
| C2 | Blocker | aplicado | Anexo C; T 6.1 | Tarea nueva que crea el fake y el contrato de `PublicCatalogReader` contra el fake y Postgres. |
| C3 | Blocker | aplicado | T 10.2 | Tarea nueva que amplía `stubApi` con las rutas de cuenta, respuestas forzadas y registro de peticiones. |
| C4 | Major | aplicado | D4 (alternativa descartada); P «Out of scope» | Se quitaron conectar Google y crear contraseña desde la tienda: con el correo como identificador (modelo del dueño, 2026-12-08), Google llega a la misma cuenta por el correo. |
| C5 | Major | aplicado | S shop-checkout; D19 | Se quitó el `PATCH` del WhatsApp después del pedido: el WhatsApp se pide en «Completa tu perfil» (modelo del dueño, 2026-12-08). |
| C6 | Major | aplicado | D13; T 6.2 | `PublishedProduct` suma `id`, el lector suma `listByIds` y D13 dice por qué `FindPublishedProductIdUseCase` se queda. |
| C7 | Major | descartado | D10 (alternativa descartada) | Se mantiene la tabla de enlaces: un solo uso exige guardar estado y la tabla deja quién lo creó. Decisión del diseño; no se le preguntó al dueño. |
| C8 | Major | aplicado en parte | D12 y D15 | Tres variables de límites en vez de nueve: una sola ventana para los dos cupos de cuentas, y el cupo por cuenta usa las variables de pedidos que ya existen. Quedan dos throttlers de autenticación y no uno, porque entrar se limita por correo y por IP (C12) y son dos cuentas distintas. Las variables se quedan, con la razón en D12. |
| C9 | Major | aplicado | D11; T 8.5, 8.6 | El pedido nace con su cuenta dentro de `OrdersRepository.create`; no hay paso posterior que pueda fallar. |
| C10 | Major | aplicado | D1, D9, D10, D19 | El SQL, las cabeceras y los textos bajaron a las tareas; D quedó en decisiones y tablas. |
| C11 | Major | aplicado | D11, D12, Risks; S web-checkout | Tope de pares por cuenta igual al del teléfono, dentro del tope global; D12 hace la cuenta del techo real. |
| C12 | Major | aplicado | D12; S customer-accounts «Customer authentication is rate limited» | Entrar se limita por correo y por IP; todo intento cuenta. |
| C13 | Major | aplicado | D16, D10, Risks; Migration Plan; S shop-account-pages | `/privacidad`, borrado por el Gerente, limpieza de filas vencidas en los almacenes y en `issue`; lo demás va a `privacy-retention`. |
| C14 | Major | aplicado | D3, D10; S customer-accounts «The customer completes and edits her profile» | Cambiar el WhatsApp quita la validación y borra los enlaces sin usar; el enlace exige WhatsApp. |
| C15 | Major | aplicado | D12; T 7.2 | `PUT password` cuenta por cuenta; una cuenta sin contraseña no puede crearla con la sesión. |
| C16 | Major | aplicado | D18; S shop-account-pages «The client IP reaches the account API» | Se cita la regla de `web-order-flow` y se exige en el spec, con escenarios. |
| C17 | Major | aplicado | D17; S shop-account-pages «Signing in returns to where she was» | `safeReturn` rechaza `\` y caracteres de control en cualquier posición. |
| C18 | Major | aplicado | D18; S shop-account-pages «Account forms reject other sites»; T 11.11 | Requisito y prueba para todos los `POST` de cuenta y el de la lista. |
| C19 | Major | aplicado | D2, Risks | El 422 «Ese correo ya tiene cuenta…» se acepta y está en Riesgos con su razón y su freno. Decisión del diseño, para que el dueño la confirme. |
| C20 | Major | aplicado | D19 (tabla de fallas); S shop-account-pages «Account pages tell what failed»; S shop-cart | Qué hace la tienda con la API caída, un 401 y dos teléfonos. |
| C21 | Major | aplicado | D «Resumen» y «Context» | El design empieza por un resumen para el dueño y el problema. |
| C22 | Major | aplicado | D1 a D20 | Cada decisión tiene su alternativa descartada donde había una. |
| C23 | Major | aplicado | D12, D17, D18 | Empezar con Google es un `POST` con protección de origen; el tope de entradas pendientes es 500 y cuenta por IP. |
| C24 | Major | aplicado | D9 | El regreso responde `{ account }`; la entrada responde `{ url }`; ya no hay «si venía de conectar». |
| C25 | Major | aplicado | D15; T 1.1 | Un valor vacío cuenta como ausente. |
| C26 | Major | aplicado | D9 (tabla de errores); T 2.1 | Cada error con su clase base, HTTP, código y mensaje. |
| C27 | Major | aplicado | T «Dónde» | Tabla de prefijos con la ruta de cada spec; escenarios citados con título exacto. |
| C28 | Major | aplicado | D Anexo A; T «Antes de empezar» | Tabla de piezas heredadas con su archivo, que la tarea de inicio comprueba. |
| C29 | Major | aplicado | D10, D18 | Después de usar el enlace, la tienda lleva a `/cuenta/entrar?aviso=clave-nueva` sin sesión. |
| C30 | Major | aplicado | D «Estado verificado» | Se corrigió: el paquete exige almacenes al arrancar solo con `NODE_ENV=production`. |
| C31 | Major | aplicado | D11; T 8.2, 8.4 | La lectura trae `lineNo`, `sku` y el total sale de `publicOrderFrom`. |
| C32 | Major | aplicado | D19; S shop-cart «Signing in merges the carts» | Regla de juntar con números y escenarios. |
| C33 | Major | aplicado | P «Fase del roadmap»; T 13.2 | El plan es el tercero de la Etapa 1; la tarea solo marca el avance. |
| C34 | Major | aplicado | S shop-account-pages «My data edits…» y «The shop forwards the session…» | Tras cambiar la contraseña la tienda reemplaza su cookie; copia toda cookie de sesión que recibe. |
| C35 | Major | aplicado | S shop-checkout «The shop invites to create an account…» | El texto es «Crea tu cuenta y guarda tus pedidos»; escenario del pedido más viejo. |
| C36 | Major | aplicado | D13; S customer-wishlist | El tope cuenta solo publicados; quitar un despublicado no cambia nada; escenarios. |
| C37 | Major | aplicado | S customer-saved-cart «Empty the cart»; S shop-cart «Confirming empties both carts» | Vacío vale y se vacía al confirmar. |
| C38 | Major | aplicado | D8; S staff-auth | Ruta del personal y de clienta definidas en el requisito. |
| C39 | Major | aplicado | S shop-account-pages «The shop forwards the session…» | Escenario «Catalog without a cookie» y regla de llamar solo con cookie. |
| C40 | Major | aplicado | S shop-account-pages «My list shows saved products» | «Quitar» va debajo de la tarjeta, fuera de su enlace. |
| C41 | Major | aplicado | S admin-customer-accounts | Hora en `America/La_Paz` y escenarios para cada requisito. |
| C42 | Major | aplicado | S customer-wishlist «Newest first»; S customer-order-history | Escenarios de orden; la regla de consultas fijas pasó a T 8.3. |
| C43 | Major | aplicado | T 2.5 | La siembra usa `insertVariant` de `test/inventory/inventory-sql.ts`; sin «si no existe». |
| C44 | Major | aplicado | T 3.2 | Dice que el contrato devuelve casos y cómo recorrerlos, con `maxPending`. |
| C45 | Major | aplicado | T 5.4 | Dependencias correctas (2.6 y 3.1). |
| C46 | Major | aplicado | T 6.3 | Reutiliza `toCard` y `resolvePhotos` de `to-public.ts`, sin condicional. |
| C47 | Major | aplicado | D9; T 7.4 | `customer-google-off.e2e-spec.ts` en «Archivos»; `CustomerOidcController` en D9 y en la tarea. |
| C48 | Major | aplicado | T 9.2 | Regla para parámetros y cuerpo; falla si una ruta tiene las dos marcas, si una lista queda vacía o si una ruta de `customer-accounts` no lleva `@Roles`. |
| C49 | Major | aplicado | T 8.1, 8.2, 8.3 | `make()` de Postgres siembra la cuenta antes del pedido. |
| C50 | Major | aplicado | T 8.4, 8.7 | Rutas exactas de `public-order.ts`, su spec, la spec del guard y las e2e de `public-orders-*`. |
| C51 | Major | aplicado | T 10.3 | Lista de funciones del cliente con su firma. |
| C52 | Major | aplicado | T «UI»; T 11.13, 12.2 | La regla cambió: `ux-check` corre una vez en la tienda y una en el panel. |
| C53 | Major | aplicado | T 11.13 | Archivos limitados, informe con ruta fija, medidas con umbral y qué hacer si un hallazgo pide cambiar el diseño. |
| C54 | Major | aplicado | T «Qué corre el hook», 13.3 | `pnpm secrets:scan`. |
| C55 | Nit | aplicado | D7 | Una firma: `buildCustomerAuthenticationOptions(settings, clock)`. |
| C56 | Nit | aplicado | D12 | La columna se llama «Guard». |
| C57 | Nit | aplicado | D18; T 10.4 | `finishSignIn` tiene cuatro pasos y la misma firma en D y T; ya no guarda la lista. |
| C58 | Nit | aplicado | T 4.4 | Se quitó `SessionService.list`. |
| C59 | Nit | aplicado | D13 | Sin «una sola lectura»; dice qué llamadas hace cada caso de uso. |
| C60 | Nit | aplicado | D «Context», D8, D11 | Hechos separados por origen; frases partidas; pruebas nombradas por archivo; change estacionado y decisión del dueño citados. |
| C61 | Nit | aplicado | D «Anexos», D17 a D19, D9 | H2 «Anexos»; la tienda en tres decisiones; rutas y controladores en la tabla de D9. |
| C62 | Nit | aplicado | D9 | La cuenta usa `hasGoogle`. |
| C63 | Nit | aplicado | D10; S customer-password-recovery; S admin-customer-accounts | `Cache-Control: no-store` en `reset-links` y hora en `America/La_Paz`. |
| C64 | Nit | aplicado | Risks; S shop-account-pages «The account home…» | Riesgos del reclamo por id y del teléfono compartido; salir borra `ultimo_pedido`. |
| C65 | Nit | aplicado | T 2.3 | La unicidad que queda (número validado) se traduce en `validatePhone`; la del número con contraseña desapareció (modelo del dueño, 2026-12-08). |
| C66 | Nit | aplicado | D15; S customer-accounts «Production settings are pinned» | `SHOP_PUBLIC_URL` obligatoria y emisor fijo en producción; el cupo por cuenta usa `WEB_ORDER_LIMIT`; las credenciales no tienen valor por defecto. |
| C67 | Nit | aplicado | D10, Risks | Procedimiento del equipo, números reciclados y acceso de Atención en Riesgos; el enlace ya no quita Google. |
| C68 | Nit | aplicado | D7, D9, D18, D19, Risks; T 8.4 | Registro a medias, copiar toda cookie, `page` validada, clave repetida, sin límite en rutas pequeñas, `idleTtl` explicado, cookies de Google borradas en errores; el teléfono guardado sin aviso desapareció. |
| C69 | Nit | aplicado | D1 | Una migración y `google_subject` como columna, con sus alternativas descartadas. |
| C70 | Nit | aplicado | D13 (alternativa descartada) | Sin `FOR UPDATE`; se acepta 101. |
| C71 | Nit | aplicado | D17 | Sin `deseo_pendiente`; los avisos viajan en `?aviso=`. |
| C72 | Nit | aplicado | D18 | `/cuenta` es un saludo con tres enlaces, sin estado propio. |
| C73 | Nit | aplicado | D8; T 3.2 | La separación se queda; `maxPending` está en la tarea. |
| C74 | Nit | aplicado | S shop-cart «Cart page with the API down»; T 11.8 | Prueba propia del camino con la API caída. |
| C75 | Nit | aplicado | T 2.1, 3.2, 7.3, 10.3; D «Estado verificado» | `FieldValidationError` en los objetos, reclamos del emisor, opcionales ausentes, `normalizeEmail` y prueba de `getSetCookie()`. |
| C76 | Nit | aplicado | S customer-accounts, customer-password-recovery, customer-order-history, shop-account-pages | Escenarios de borde: contraseña corta, cookie desconocida, estado vencido, token del personal, reclamos inválidos, `page`, datos inválidos, cupos por IP, paginación, recuperar, acción principal y `Referrer-Policy`; los de conectar Google y número ocupado desaparecieron. |
| C77 | Nit | aplicado | S customer-accounts, customer-password-recovery, shop-catalog-pages | Requisitos reescritos con resultados observables. |
| C78 | Nit | aplicado | S customer-accounts «Customer sessions last 30 days…» | Ruta opcional sigue sin cuenta; obligatoria responde 401. |
| C79 | Nit | aplicado | S shop-checkout, shop-account-pages, admin-customer-accounts | Cuenta sin nombre: formulario vacío y mensaje «Hola, con este enlace…». |
| C80 | Nit | aplicado | S shop-catalog-pages «The product page saves…» | Escenarios de cabecera con sesión, sin cookie y lista llena. |
| C81 | Nit | aplicado | S customer-order-history «The account lists its orders…» | Las claves incluyen `id` y `createdAt`. |
| C82 | Nit | aplicado | S customer-password-recovery, shop-account-pages | La vista previa queda solo en `shop-account-pages`. |
| C83 | Nit | aplicado | S customer-saved-cart, customer-accounts, web-checkout, shop-account-pages | «Misma forma», códigos exactos, «intentos» unificado, «pedido nuevo» y la repetición, WhatsApp normalizado. |
| C84 | Nit | aplicado | T «Workflow follow-up» | Archivar después de `web-order-flow`, nombrando los cuatro `MODIFIED`. |
| C85 | Nit | aplicado | T 5.4 | Tokens `CLOCK` y `ACCOUNTS_SETTINGS`. |
| C86 | Nit | aplicado | T «Capas» y «El cierre» | El prefijo del commit sale de la etiqueta; 4.1 usa `refactor(identity)`. |
| C87 | Nit | aplicado | T 1.2, 1.3, 4.3, 7.1, 7.2, 7.7 | Prueba de `down`, prueba de `throttling`, sin paréntesis, claves de los throttlers, «7.2» y códigos de cada ruta. |
| C88 | Nit | aplicado | T 11.1, 11.2, 11.5, 11.11 | Barra inferior «igual que antes»; `google: true` y origen probados; dos formularios en `datos`. |
| C89 | Nit | aplicado | T «Orden de los grupos», 1.1, 13.1 a 13.3 | Sin e2e lenta de la migración aparte; `lint` en 13.1; dependencias de 13.2 y su verificación con `openspec validate "customer-accounts" --strict` (`--all` falla por `warehouse-admin`, ajeno); «Archivos» y «Hace» en todas; `git status --short`; `.env.example` en 1.1; casillas al juntar árboles; 7.4 y 11.8 más chicas. |

## Para los changes siguientes

- `production-deploy`: la pantalla de permiso de Google con el enlace a `/privacidad`.
- `privacy-retention`: borrar las cuentas sin uso y los datos de los pedidos que nunca se pagaron.
- Etapa 2 de las cuentas, con `whatsapp-channel`: registrarse por WhatsApp y validar el número sin una persona.
