# Goldfish Review Report

**Target:** `J:\www\Clic Moda SCZ\openspec\changes\roadmap-realignment\tasks.md` (líneas 1-36, archivo completo)

Etapa: pasada extra de preparación para implementar. Ninguno de los dos revisores ejecutó comandos. Solo leyeron y buscaron en el repositorio, así que las comprobaciones son por lectura.

## Reviewer Status

| Reviewer | Status | Archivos leídos |
| --- | --- | --- |
| `egm-implementation-readiness` | completed | Persona `agents/implementation_readiness.md` y el estándar `implementation-readiness-standard.md`. Del change: `tasks.md`, `proposal.md`, `design.md`, `roadmap-draft.md` y `.openspec.yaml`. Del repositorio: `openspec/config.yaml`, `AGENTS.md`, `CLAUDE.md`, `README.md`, `package.json`, `.husky/pre-commit`, `.lintstagedrc.mjs`, `.gitignore`, `.secretlintignore`, `scripts/link-skills.mjs` y `docs/database.dbml`. Solo por búsqueda: migraciones, `openspec/specs`, `openspec/changes/stock-movements-events/specs`, `.git/config` y listados de `.claude`, `agent/skills` y la carpeta del change. |
| `egm-codebase-details` | completed | Persona `agents/codebase_details.md` y el estándar. Del change: `tasks.md`, `proposal.md`, `design.md`, `roadmap-draft.md` y `.openspec.yaml`. Del repositorio: `openspec/config.yaml`, `AGENTS.md`, `README.md`, `package.json`, `.husky/pre-commit`, `.gitignore`, `.secretlintignore`, `scripts/link-skills.mjs` y `docs/database.dbml` (líneas 1-12 y 160-346, más las líneas de cada `Table`). Solo comprobó que existen: `CLAUDE.md`, `services/api/AGENTS.md`, `services/api/ARCHITECTURE.md`, `agent/skills/modern-web-guidance/SKILL.md`, `docs/prototipo/auditoria.md`, `.lintstagedrc.mjs` y `.nvmrc`. Solo por búsqueda: migraciones y `openspec/specs/*/spec.md`. |

Ninguno leyó los informes de `review/ronda-1/`, los archivos de `openspec/changes/stock-movements-events/` ni de `customer-accounts/`, ni los 215 archivos de `agent/skills/modern-web-guidance/`.

## Lo que sí coincide con el repositorio

- Las 11 specs con propósito provisional (`TBD`) son las que reparten 2.2 (7) y 2.3 (4, más `movement-types` y `stock-events`, que nacen del archivo). Son 13 propósitos en total.
- Hoy hay 18 specs, así que 20 tras archivar es correcto.
- Las migraciones crean 19 tablas. `docs/database.dbml` documenta 15. Las 4 que faltan son las que nombra 3.5.
- Existen los scripts `skills:check`, `check` y `secrets:scan`, y también `services/api/AGENTS.md`, `services/api/ARCHITECTURE.md`, `docs/prototipo/auditoria.md`, `CLAUDE.md` y `.lintstagedrc.mjs`.
- `.secretlintignore` contiene `openspec/**`, como dice 1.1.
- `.openspec.yaml` declara `skip_specs: true`.
- En `roadmap-draft.md`, las cinco secciones de 3.1 existen, `grep "Día [0-9]"` da 0 y los siete changes aparecen.

## Prioritized Findings (Blockers -> Major -> Nits)

### Tarea 3.5: borrar "hasta el final del archivo" elimina relaciones reales - Severity: Blocker
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** Tarea 3.5 (línea 21); `docs/database.dbml` líneas 197-345
* **Discrepancy Description**: La tarea manda borrar el bloque del prototipo "hasta el final del archivo". Después del bloque del prototipo (que termina en la línea 320) está `RELACIONES (FOREIGN KEYS)`, líneas 322-345. Ahí están `Ref: users.id < user_roles.user_id [delete: cascade]` (línea 326) y `Ref: users.id < user_role_events.user_id` (línea 327). Son relaciones de tablas implementadas. Seguir el texto al pie de la letra las pierde. La verificación solo compara nombres de `Table`, así que no lo detectaría. La tarea tampoco dice qué relaciones agregar para las 4 tablas nuevas (por ejemplo `media_variants` con `media_assets`, y `product_photos` con productos y `media_assets`). Eso lo decidiría quien implemente.
* **Rationale & Recommendation**: Acotar el borrado a las líneas 197-320 (desde `// CATÁLOGO DEL PROTOTIPO`), conservar las dos `Ref` de identidad y borrar solo las `Ref` de tablas del prototipo (329-345). Listar las `Ref` nuevas. Ampliar la verificación para exigir que las dos `Ref` sigan y que toda `Ref` apunte a tablas existentes. Escribir también el comando de comparación, por ejemplo `grep -ohE '^Table \w+' docs/database.dbml | sort` frente a `grep -rohE 'CREATE TABLE "?\w+"?'` sobre las migraciones, también ordenado. Decir si las notas desfasadas (por ejemplo `reserved` habla de "rebanadas 4 y 5", que ya no existen) entran o quedan fuera.

### Tareas 2.4, 3.6 y 4.1: los commits no dicen qué rutas agregar - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** Tareas 2.4, 3.6 y 4.1 (líneas 13, 22 y 26)
* **Discrepancy Description**: Mientras se trabaja, `agent/skills/modern-web-guidance/` (215 archivos) y `openspec/changes/roadmap-realignment/` están sin seguimiento y viajan por todas las ramas. Solo 1.1 limita el staging a una carpeta. Un `git add -A` o `commit -a` en 2.4 arrastra la skill y este change. En 3.6 arrastra la skill. El diseño D7 promete commits coherentes, pero solo protege el commit de estacionar.
* **Rationale & Recommendation**: Listar rutas exactas por commit y verificar con `git show --stat HEAD`, como hace 1.1.
  * 2.4: `openspec/specs`, `openspec/changes/archive/*-stock-movements-events` y la eliminación de `openspec/changes/stock-movements-events`.
  * 3.6: `openspec/ROADMAP.md`, `openspec/config.yaml`, `AGENTS.md`, `README.md`, `docs/database.dbml` y `openspec/changes/roadmap-realignment/` (en la ruta real, los informes están en `review/ronda-1/` y `review/ronda-2/`).

### Tarea 2.3: la verificación con `git diff` no se puede ejecutar - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** Tarea 2.3 (línea 12), con efecto en 2.1
* **Discrepancy Description**: "`git diff openspec/specs` (sin contar lo que trajo el archivo de 2.1)" no es ejecutable. Después de 2.1 no hay commit ni `git add`, así que el diff mezcla el archivo con los propósitos. `movement-types` y `stock-events` son archivos nuevos sin seguimiento y `git diff` no los muestra. Además "no reporta ningún aviso de propósito provisional" obliga a leer la salida a ojo, porque `--strict` seguirá saliendo con error por los requisitos largos. Falta para los 6 specs de 2.3 un `grep` equivalente al de 2.2.
* **Rationale & Recommendation**: Al final de 2.1 hacer `git add` solo de `openspec/specs` y `openspec/changes`. En 2.3 comparar con `git diff` (lo que no está en el índice) y `git diff --stat`. Cambiar la comprobación de propósitos por `grep -l "^TBD" openspec/specs/*/spec.md`, que debe dar vacío.

### Tarea 5.1: `openspec validate --all` puede fallar con este mismo change - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** Tarea 5.1 (línea 30); puerta del bloque 0
* **Discrepancy Description**: Este change no tiene deltas, y `skip_specs: true` está en `.openspec.yaml`. Nada confirma que el validador lo respete. Si exige al menos un delta, 5.1 y la puerta de salida fallan y la tarea deja la decisión abierta a quien implemente. Que `openspec list --json` muestre solo este change también depende de que 1.2 y 2.1 se cumplan. Los revisores no pudieron ejecutar el CLI.
* **Rationale & Recommendation**: Añadir antes de 5.1 una comprobación `openspec validate roadmap-realignment` y decir qué hacer si falla (por ejemplo, validar con `--specs` más los demás changes y dejar nota).

### Tarea 3.1: la verificación falla sobre el borrador tal como está - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** Tarea 3.1 (línea 17); `roadmap-draft.md` líneas 332-336
* **Discrepancy Description**: Se pide "al menos una cifra" en la «Puerta de salida» de cada bloque (0 a 5). La puerta del Bloque 0 solo trae tres líneas sin cifra: un solo change abierto, `validate --all` pasa y `pnpm check` pasa. Además el `grep "Día [0-9]"` no cubre "ni una hora de entrega", que queda a juicio humano.
* **Rationale & Recommendation**: Decidir antes de implementar. O se agrega una cifra al borrador (por ejemplo "20 capacidades" y "0 propósitos provisionales") o se exceptúa el Bloque 0 en la verificación. Dar un patrón buscable para "hora de entrega" o quitar esa parte.

### Tarea 3.2: el contexto nuevo no tiene texto y la verificación no falla si no cambia nada - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** Tarea 3.2 (línea 18); `openspec/config.yaml` líneas 10, 18 y 26
* **Discrepancy Description**: "Modelo de venta y alcance nuevos" no dice qué líneas cambian. Solo la convención D5 tiene texto en `design.md`. `openspec instructions proposal ... --json` devuelve el contexto aunque `config.yaml` quede igual. Quedan sin decidir líneas del `context` que el roadmap contradice: "cupones por Live" (línea 18), "consola del Live" (línea 26), "posible primer cliente" (línea 10, ahora el desarrollador es socio) y "Compra sin cuenta... medir ventas por enlace; buen SEO" (línea 18).
* **Rationale & Recommendation**: Dar el texto exacto o una lista de qué se reemplaza y qué se borra. Citar el texto de D5 tal cual. Añadir aserciones: `grep -c "pendiente de decidir" openspec/config.yaml` igual a 0 y un `grep` de términos nuevos (DeepSeek, WhatsApp, puerto). Recordar que el `context` no lleva fechas (D4).

### Tareas 3.3 y 3.4: contenido sin redactar y verificaciones frágiles - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** Tareas 3.3 y 3.4 (líneas 19-20); `AGENTS.md` líneas 1-5; `README.md`
* **Discrepancy Description**:
  * 3.3: no da el texto de la sección de stack ni de la regla de cuándo usar `modern-web-guidance` (el roadmap la da: antes de escribir HTML, CSS o JS de cliente). No dice que el bloque a quitar es el de las líneas 1-5, entre las marcas `BEGIN/END:nextjs-agent-rules`. `grep -ci "next" AGENTS.md` da 0 solo si la sección nueva no menciona Next.js ni "next" ni para negarlo.
  * 3.4: "lo construido hasta hoy" no está definido. "El enlace abre" no es ejecutable. El README también está atrasado en otros puntos (solo menciona la pantalla de inventario, y el catálogo y las imágenes ya existen).
* **Rationale & Recommendation**: En 3.3 citar la regla del roadmap, decir las líneas 1-5 y prohibir la palabra "next" en el texto nuevo. En 3.4 apuntar a la sección «Estado de lo construido al 2026-12-01» del roadmap instalado y reemplazar la verificación por `grep -c "openspec/ROADMAP.md" README.md` mayor que 0 y `test -f openspec/ROADMAP.md`.

### Casillas de `tasks.md` y el número de commits - Severity: Major
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** Tareas 3.6, 4.1 y 5.1; seguimiento (líneas 22, 26, 30 y 35)
* **Discrepancy Description**: `tasks.md` se commitea en 3.6 con las casillas vacías. Marcar `[x]` después modifica un archivo versionado. Eso rompe el `git status --short` limpio de 4.1 y exige un quinto commit (otra corrida del hook), contra D7 ("cuatro commits"). Archivar el change al final exige tareas completas.
* **Rationale & Recommendation**: Decir cuándo se marcan las casillas. Por ejemplo, incluir la actualización de `tasks.md` en el commit de 4.1, o declarar el quinto commit.

### Tarea 1.1: la revisión de credenciales "a mano" no es verificable - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** Tarea 1.1 (línea 5)
* **Discrepancy Description**: `openspec/**` está en `.secretlintignore`, así que `secretlint` no la escanea. "Revisar a mano" no se puede comprobar.
* **Rationale & Recommendation**: Añadir un comando, por ejemplo `pnpm exec secretlint --no-secretlintignore "openspec/changes/customer-accounts/**/*"`, o un `grep` de patrones de claves. Confirmar antes el nombre exacto de esa opción.

### Tarea 1.2 y tarea 2.1: faltan comprobaciones menores - Severity: Nit
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** Tareas 1.2 y 2.1 (líneas 6 y 10)
* **Discrepancy Description**: En 1.2 la carpeta desaparece al volver a `main`, pero no se comprueba que el árbol quede limpio. En 2.1 falta el comando para crear la rama. Tampoco se comprobó que `origin` acepte el push.
* **Rationale & Recommendation**: Añadir `git status --short` a 1.2 (debe mostrar solo `agent/skills/modern-web-guidance/` y `openspec/changes/roadmap-realignment/`) y el comando `git switch -c chore/roadmap-realignment main` a 2.1.

### Tareas 3.3 y 4.1: `AGENTS.md` nombra una skill que se commitea después - Severity: Nit
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** Tareas 3.3, 3.6 y 4.1
* **Discrepancy Description**: El commit de 3.6 deja `AGENTS.md` y el roadmap refiriéndose a una skill que se versiona recién en 4.1. Es una referencia adelantada dentro de la misma rama y el mismo PR, así que es aceptable. Además `pnpm skills:check` verifica enlaces, no que la skill esté commiteada. El control real es `git status --short`. No se pudo comprobar que `.claude/skills/modern-web-guidance` y `.agents/skills/modern-web-guidance` existan. Si faltan, `skills:check` sale con 1.
* **Rationale & Recommendation**: Mover 4.1 antes de 3.x o documentarlo como excepción. Si 4.1 falla en `skills:check`, indicar que se corra `pnpm skills:link`.

### Tareas 2.2 y 2.3: redacción libre y tamaño de tarea - Severity: Nit
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** Tareas 2.2, 2.3 y 3.5
* **Discrepancy Description**: Los propósitos se derivan "de los requisitos del propio spec" sin plantilla, lo que deja el criterio a quien implementa (cumple igualmente las 50 caracteres). `rules.tasks` de `config.yaml` pide tareas de máximo 2 horas, y 2.2 (7 specs) y 3.5 podrían pasarse.
* **Rationale & Recommendation**: Aceptable. Dar una plantilla de una frase por spec o partir 2.2 y 3.5.

### Design D4 contradice D9 y la tarea 3.1 - Severity: Nit
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** `design.md` D4 (línea 43); tarea 3.1
* **Discrepancy Description**: D4 dice que `ROADMAP.md` lleva "fechas, puerta medible por día". D9, el borrador y la verificación de 3.1 (`grep "Día N"` igual a 0) dicen lo contrario.
* **Rationale & Recommendation**: Corregir D4 a "puerta medible por bloque".

### Seguimiento (Workflow follow-up): faltan el push y dónde guardar los avisos - Severity: Nit
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** Sección «Workflow follow-up» (líneas 32-36); tarea 2.3
* **Discrepancy Description**: No hay paso `git push` de `chore/roadmap-realignment` antes de abrir el PR. 2.3 pide anotar los avisos de más de 500 caracteres "para el PR", pero no dice dónde guardarlos. El archivado con `--skip-specs` depende de 5.1 y se hace tras fusionar, lo que es coherente con proposal y design.
* **Rationale & Recommendation**: Añadir `git push -u origin chore/roadmap-realignment` y un lugar para la lista de avisos (por ejemplo, una nota en la descripción del PR preparada en 2.3).

## Resumen de severidad

- Blocker: 1
- Major: 7
- Nit: 6

Los revisores contaron 1 bloqueante, 5 y 6 mayores, y 4 y 6 menores. Tras deduplicar quedan los totales de arriba.

Veredicto: la lista no está lista para ejecutarse tal cual. El bloqueante es 3.5.
