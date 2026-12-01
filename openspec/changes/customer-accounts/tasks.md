# Tasks

## 1. Preparacion y comprobaciones (antes de escribir codigo)

- [ ] 1.1 Pedir al usuario las credenciales de Google (app OAuth, nombre del dueno, dominio de produccion) y decidir las de TikTok; guardarlas solo en `services/api/.env` y actualizar `.env.example` sin valores. Verificacion: `git status` no muestra `.env` y `pnpm secretlint` pasa
- [ ] 1.2 Spike del paquete (informe corto en el change): como dejar al personal como valor por omision del guard global y como limitar las rutas de cliente con `@Authenticate({ providers })`; confirmar los almacenes `sessions` y `oidc_logins`. Verificacion: una prueba minima demuestra que una sesion de cliente pasa en una ruta de cliente y falla en una de personal
- [ ] 1.3 Spike de TikTok: leer sus endpoints de token y de usuario y comprobar si `kind: 'oauth2'` con `profile()` envia `client_key`; decidir entre la configuracion del paquete o un adaptador propio. Verificacion: nota escrita con la decision y los endpoints citados de su documentacion
- [ ] 1.4 `ux-plan-review` de este change con las leyes (Hick, Fitts, final del flujo) y corregir lo que marque. Verificacion: informe en `.ux/reports/` con veredicto LISTO

## 2. Dominio y aplicacion de `customers` (services/api)

- [ ] 2.1 (domain) Objetos de valor `CustomerId`, `Nickname` (2 a 40), `WhatsappNumber` (normaliza y valida `^[1-9]\d{9,14}$`), `ProviderName` y `ProviderSubject`. Verificacion: pruebas de valores validos, invalidos y normalizacion (`+591 7123 4567` a `59171234567`)
- [ ] 2.2 (domain) Entidades `Customer` (perfil completo o incompleto) y `ExternalIdentity`, con los puertos `CustomersRepository` y `ExternalIdentitiesRepository` y sus errores. Verificacion: pruebas de dominio, incluida la regla de perfil completo
- [ ] 2.3 (application) `SignInCustomer`: busca por (proveedor, id) o crea la cuenta con el apodo sugerido, sin guardar correo ni foto. Verificacion: pruebas de primera vez, regreso, dos proveedores con el mismo correo y dos cuentas de Google con el mismo correo
- [ ] 2.4 (application) `GetCustomerProfile`, `UpdateCustomerProfile` e `IsProfileComplete` (solo si o no) con DTOs por capa y mappers. Verificacion: pruebas de caso de uso con errores por campo
- [ ] 2.5 (application) Puertos `CustomerSessionPort` y `SignInProvider` (Google y TikTok detras del mismo puerto) con fakes en memoria. Verificacion: pruebas del fake y del caso de uso con proveedor apagado

## 3. Persistencia y sesion (services/api)

- [ ] 3.1 (infrastructure) Migracion y repositorios TypeORM de `customers` y `customer_identities` (clave unica `(provider, subject)`). Verificacion: suite de contrato del puerto contra el fake y contra Postgres real
- [ ] 3.2 (infrastructure) Almacen persistente del paquete (`sessions`, `oidc_logins`) con su migracion y la suite de contrato oficial del paquete (`authenticationStoreContract`) contra Postgres. Verificacion: la suite pasa, con casos de concurrencia
- [ ] 3.3 (infrastructure) Sesion de cliente de 30 dias con revocacion inmediata al cerrar sesion, y el techo de 8 horas del personal intacto. Verificacion: pruebas de vencimiento y de cierre, y de que el refresh del personal no cambio
- [ ] 3.4 (infrastructure) `OidcAccountResolver` del contexto `customers` y configuracion de Google con el preset; TikTok detras de `TIKTOK_ENABLED` (404 si esta apagado). Verificacion: e2e con un proveedor OIDC falso de prueba: primera entrada, regreso, cancelacion, estado falsificado y estado repetido

## 4. Rutas y seguridad (services/api)

- [ ] 4.1 (infrastructure) Controlador `/customer/auth/<proveedor>/login` y `/callback`, `/customer/me`, `GET` y `PUT /customer/profile` y cierre de sesion, con errores 422 por campo y limite por IP en el inicio y el regreso. Verificacion: e2e de cada ruta, incluido el limite
- [ ] 4.2 (infrastructure) Guard global que rechaza una sesion de cliente en cualquier ruta que no sea de cliente. Verificacion: e2e que recorre la tabla de rutas con sesion de cliente y exige 401 o 403 en todas las de personal; y otra con credencial de personal en rutas de cliente
- [ ] 4.3 (infrastructure) Aislamiento del perfil: otro cliente, un visitante y el personal no leen ni cambian un perfil ajeno; el numero no aparece en registros ni en respuestas publicas. Verificacion: e2e de permisos y una prueba que busca el numero en los registros de la prueba

## 5. Tienda (apps/shop)

- [ ] 5.1 Reenvio de la entrada: rutas `/cuenta/entrar`, `/cuenta/entrar/<proveedor>` y `/cuenta/entrar/<proveedor>/regreso` que llaman a la API desde el servidor y reenvian las cookies; destino de regreso solo de la propia tienda. Verificacion: pruebas de unidad del reenvio y del destino (direccion externa a portada)
- [ ] 5.2 Middleware con la sesion: lee la cookie y pide `/customer/me` solo si existe; `Astro.locals.customer`. Verificacion: prueba de que un visitante sin cookie no llama a la API
- [ ] 5.3 Acceso a la cuenta en la cabecera ("Entrar" o perfil), maximo 3 controles y 44 px, sin quinta pestana en la barra inferior. Verificacion: pruebas de la pagina y medicion en Chromium a 390 px
- [ ] 5.4 Pantalla de entrada: una accion por proveedor activo, texto de para que sirve y que la compra anonima sigue, y estados de cancelacion y falla con salida. Verificacion: pruebas de la pagina (solo Google, Google y TikTok, falla del proveedor)
- [ ] 5.5 Pantalla de perfil: apodo y WhatsApp, "Guardar" como accion principal, "Cerrar sesion" secundaria, aviso de perfil incompleto, antepone `591` a un celular de 8 digitos, error junto al campo. Verificacion: pruebas de la pagina y de la normalizacion del numero
- [ ] 5.6 Privacidad de las paginas de cuenta: `Cache-Control: private, no-store`, `noindex`, el catalogo sin variar por sesion. Verificacion: pruebas de cabeceras y de que el HTML de un producto es igual con y sin sesion salvo la cabecera

## 6. Cierre

- [ ] 6.1 Flujo Playwright de punta a punta con el proveedor falso: entrar, completar el perfil, volver al producto, cerrar sesion, y una sesion de cliente rechazada en el admin. Verificacion: el flujo pasa en `pnpm test:flows`
- [ ] 6.2 `ux-check` con las leyes (Fitts y Hick sin bloqueantes) sobre las pantallas nuevas a 390 px. Verificacion: informe en `.ux/reports/` sin bloqueantes o con la excepcion que decida el usuario
- [ ] 6.3 Actualizar `openspec/ROADMAP.md` (la rebanada 3 queda en login social y perfil, sin correo ni unir cuentas), `ARCHITECTURE.md` (patron del contexto `customers`) y `docs/database.dbml`. Verificacion: `openspec validate --specs` y `pnpm check:full` pasan

## Workflow follow-up

- Archivar el change con `/opsx:archive customer-accounts` cuando todo lo anterior este hecho.
- El change siguiente (`reservations-cart`) usa `IsProfileComplete` para la regla de poco stock.
