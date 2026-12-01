# Proposal

## Why

El objetivo cambió el 2026-12-01: el dev pasa a ser socio, la tienda debe verse como la demo y vender por WhatsApp con un agente de IA y un CRM propio, y todo el código debe estar listo para la reunión de socios del domingo 2026-12-06 por la tarde, que es el único punto fijo del plan. Los documentos que orientan a personas y agentes (`openspec/ROADMAP.md`, el `context` de `openspec/config.yaml`, `AGENTS.md`, `README.md` y `docs/database.dbml`) siguen describiendo el plan del 2026-11-11, y hay dos changes abiertos que confunden qué sigue: uno terminado sin archivar y otro que ya no sirve al objetivo. Antes de construir hace falta una sola verdad.

## What Changes

- **Archivar `stock-movements-events`** (26 de 26 tareas, fusionado en el PR #6) y sincronizar sus specs: nacen `movement-types` y `stock-events` y se actualizan `stock-command-queue`, `warehouse-admin` y `warehouse-stock`. 
- **Completar el propósito de los specs principales.** Hoy 11 de 18 conservan el texto provisional que deja `openspec archive` («TBD - created by archiving change…») y la validación estricta falla en 12. Se escribe el propósito de esos 11 y de los 2 specs nuevos (cuyos deltas no traen `## Purpose`), sin tocar ningún requisito.
- **Sacar `customer-accounts` de `main`** (0 de 25 tareas, nunca commiteado) a la rama `parked/customer-accounts`. No se archiva: archivar mezclaría en los specs principales requisitos que nadie implementó.
- **Reemplazar `openspec/ROADMAP.md`** por el borrador revisado que viaja en este change (`roadmap-draft.md`): seis bloques en orden (0 a 5), sin fecha ni hora, con la reunión del domingo 6 por la tarde como único punto fijo; demo mínima y orden de recorte; puerta medible por bloque; código del carrito, reglas de reserva y seguridad y datos; puertos y adaptadores; las dos opciones de conexión de WhatsApp y las alternativas descartadas; pedidos externos por bloque; decisiones, riesgos y fuera de alcance.
- **Conservar la revisión del plan.** El borrador pasó dos rondas de revisión: la primera con 10 revisores (3 bloqueantes, 18 mayores y 15 menores) y la segunda con 13, que también revisó las tareas (1 bloqueante, 30 mayores y 17 menores). Los informes quedan en `review/ronda-1/` y `review/ronda-2/`. Las correcciones que no pedían una decisión de los socios ya están aplicadas; las demás figuran en el roadmap como decisiones abiertas con un valor inicial.
- **Actualizar el `context` de `openspec/config.yaml`**: modelo de venta y alcance nuevos, y la convención de que todo proveedor externo entra por un puerto con un adaptador local sin costo.
- **Corregir `AGENTS.md`**: quitar el bloque que habla de Next.js (el proyecto es Astro y NestJS), describir el stack real e indicar cuándo usar la skill `modern-web-guidance`.
- **Versionar la skill `modern-web-guidance`** (`agent/skills/modern-web-guidance/`, instalada el 2026-12-01 y aún sin commitear).
- **Alinear `README.md`**: el párrafo de estado dice «un solo precio por modelo» (hoy el precio es por variante) y no menciona el objetivo nuevo.
- **Limpiar `docs/database.dbml`**: quitar las tablas del prototipo y las relaciones que las nombran, conservando las dos relaciones reales de usuarios que están al final del archivo, y agregar las 4 tablas implementadas que faltan (`media_assets`, `media_variants`, `store_settings`, `product_photos`) con sus relaciones.

## Capabilities

### New Capabilities

Ninguna. Este change no cambia el comportamiento del sistema: solo documentos, organización de changes y una skill de agentes. Por eso declara `skip_specs: true` en su `.openspec.yaml`.

### Modified Capabilities

Ninguna. Los specs que cambian al archivar `stock-movements-events` son deltas de ese change, ya validados (`openspec validate stock-movements-events` pasa); este change solo ejecuta su archivo.

## Impact

- **Documentos:** `openspec/ROADMAP.md`, `openspec/config.yaml`, `AGENTS.md`, `README.md`, `docs/database.dbml`.
- **OpenSpec:** `openspec/changes/stock-movements-events/` pasa a `openspec/changes/archive/2026-12-01-stock-movements-events/`; `openspec/specs/` gana 2 capacidades (de 18 a 20) y 3 se actualizan; `openspec/changes/customer-accounts/` deja de existir en `main`.
- **Git:** rama nueva `parked/customer-accounts` publicada en `origin`, y una rama de trabajo para el resto, con PR a `main`.
- **Agentes:** `agent/skills/modern-web-guidance/` (215 archivos) entra al repositorio; `.claude/skills` y `.agents/skills` ya la enlazan.
- **Archivos de apoyo del change:** `roadmap-draft.md` se instala como `openspec/ROADMAP.md` y se borra del change; `review/` (los informes de las dos rondas) se conserva y se archiva con el change.
- **Código:** ninguno. No se toca `apps/` ni `services/`.
- **Costo de cada commit:** el hook `pre-commit` corre lint, pruebas y build de los tres proyectos, así que el trabajo se agrupa en pocos commits.
- **Fase del roadmap:** «Bloque 0 — Orden y specs» del roadmap del 2026-12-01, que este mismo change escribe en `openspec/ROADMAP.md`. En el roadmap vigente (2026-11-11) no tiene fase propia: cierra la rebanada 2 (archivo de `stock-movements-events`) y saca del camino la rebanada 3 (cuentas).

## Out of scope

- Proponer `orders-reservations` y los changes de los demás bloques: son changes propios. Cada uno se propone antes de empezar su bloque, y el primero al cerrar este.
- Los perfiles de `.ux/standard/users.md`: siguen pendientes porque piden una entrevista con los socios (así lo registra el CHANGELOG del estándar, versión 0.3.0).
- Modificar los specs que cambiarán con el plan nuevo (`shop-catalog-pages`, `shop-product-inquiry`, `public-catalog`, `warehouse-stock`): cada uno se modifica en el change que construye ese comportamiento.
- Partir los requisitos de más de 500 caracteres que la validación estricta también señala (por ejemplo en `warehouse-admin`): cambia la forma de los specs y pide un change hecho para eso.
- La sección de `services/api/ARCHITECTURE.md` sobre adaptadores elegidos por configuración: se escribe en `whatsapp-channel`, junto con el primer adaptador que la usa.
- Cualquier código de `apps/` o `services/`, el laboratorio de carga `e2e/load` (se queda sin uso), borrar ramas locales ya fusionadas y limpiar restos de Next.js en `.gitignore`.
