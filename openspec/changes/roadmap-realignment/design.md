# Design

## Context

Motivación en `proposal.md` (Why). Estado verificado en el repositorio el 2026-12-01:

- `openspec list` muestra dos changes: `stock-movements-events` (26 de 26, `openspec validate` pasa) y `customer-accounts` (0 de 25). La carpeta de `customer-accounts` nunca se commiteó: solo existe en el árbol de trabajo.
- También está sin commitear `agent/skills/modern-web-guidance/` (215 archivos). `secretlint` pasa sobre esa carpeta. `skills-lock.json`, `.agents/` y `.claude/` están en `.gitignore`; lo versionado es `agent/skills/`.
- 11 de los 18 specs principales tienen el propósito provisional de `openspec archive`; `openspec validate --specs --strict` da 6 correctos y 12 con avisos.
- El hook `pre-commit` corre verificación de proyectos, `secretlint`, lint, pruebas y build de los tres proyectos en cada commit, y `--no-verify` está prohibido.
- `docs/database.dbml` documenta 15 de las 19 tablas que crean las migraciones y, desde el bloque «CATÁLOGO DEL PROTOTIPO», conserva las tablas del prototipo.
- La fuente del roadmap nuevo es `roadmap-draft.md`, en este change. Nació del plan acordado el 2026-12-01 y pasó dos rondas de revisión. La primera (10 revisores, sobre el roadmap) dio 3 bloqueantes, 18 mayores y 15 menores. La segunda (13 revisores, sobre el roadmap corregido y sobre `tasks.md`) dio 1 bloqueante, 30 mayores y 17 menores. Los informes consolidados están en `review/ronda-1/` y `review/ronda-2/`, y las correcciones que no pedían una decisión de los socios ya están aplicadas.
- Decisión del socio tras la revisión: trabaja de corrido, también el fin de semana, sin fecha ni hora por bloque. El único punto fijo es la reunión de socios del domingo 2026-12-06 por la tarde, donde se presenta todo con adaptadores locales y se pide comprar número, dominio y servidor.

## Goals / Non-Goals

**Goals:**

- Que un agente que lea `ROADMAP.md`, `config.yaml` y `AGENTS.md` sin más contexto trabaje hacia el objetivo nuevo.
- Que `openspec list` muestre solo trabajo vigente.
- No cambiar ningún comportamiento ni ningún requisito de spec.
- Pocos commits, porque cada uno cuesta una corrida completa del hook.

**Non-Goals:**

- Decidir contenido de producto que el roadmap no haya fijado ya.
- Reescribir requisitos de specs o partir los que son largos.
- Dejar listo el estándar de UX (perfiles de usuario).

## Decisions

**D1. Primero se estaciona `customer-accounts`, después se abre la rama de trabajo.** La carpeta está sin seguimiento, así que la única forma de sacarla de `main` sin perderla es commitearla en otra rama. Se crea `parked/customer-accounts` desde `main`, se agrega **solo** esa ruta y se publica; al volver a `main` la carpeta desaparece del árbol de trabajo porque ya solo vive en esa rama.
*Alternativas descartadas:* borrarla (se pierden el diseño y las 25 tareas, que servirían si algún día vuelven las cuentas); archivarla con `--skip-specs` (quedaría en `archive/` como trabajo hecho y la validación de archivados exige todas las tareas completas).

**D2. `stock-movements-events` se archiva con el CLI, nunca moviendo carpetas.** `openspec archive stock-movements-events -y` mueve el change y aplica sus deltas a los specs principales. Si la sincronización falla no se usa `--no-validate`: se detiene y se revisa.

**D3. El propósito de cada spec se escribe directo en `openspec/specs/<capacidad>/spec.md`.** Un `## Purpose` en un delta solo se lee al crear la capacidad, así que no puede reemplazar uno existente. Cada propósito son 1 o 2 frases (50 caracteres o más) que dicen para qué sirve la capacidad, derivadas de sus propios requisitos, sin tocar ninguno.

**D4. Cada documento tiene un solo papel, para no duplicar.**

| Documento | Contiene | No contiene |
|---|---|---|
| `openspec/ROADMAP.md` | Qué se construye y en qué orden, puerta medible por bloque, pedidos externos, decisiones, riesgos | Cómo se implementa (eso es de cada change) |
| `context` de `openspec/config.yaml` | Hechos del negocio y convenciones estables que todo artefacto debe respetar | Fechas y estado del día a día |
| `AGENTS.md` | Cómo trabajar en el repositorio: stack real, skills, UX, flujo de cambios | Plan o alcance |
| `README.md` | Estado actual para una persona que llega, con enlace al roadmap | Detalle del plan |

`ROADMAP.md` queda autocontenido y pasa a ser la fuente: el artefacto es privado y es solo una vista.

**D5. La convención de puertos con adaptador local se declara ahora en `config.yaml` y se documenta en `ARCHITECTURE.md` después.** El texto de la convención: todo proveedor externo entra por un puerto de aplicación con dos adaptadores, uno local sin costo y el real; la misma prueba de contrato corre contra el local y, cuando el proveedor ya está contratado, contra el real; el adaptador se elige por configuración; no se crea un puerto para un proveedor que todavía no se integra. En el plan actual eso da dos puertos nuevos, canal de WhatsApp y modelo de IA. La revisión señaló que avisos y analytics no tienen adaptador real en el plan: el aviso al equipo es el propio tablero y analytics queda para después del lanzamiento. Declararla en `config.yaml` basta para que los próximos proposals la respeten. La sección en `services/api/ARCHITECTURE.md` se escribe en `whatsapp-channel`, con el primer adaptador que la usa. Hay un precedente en el código: el almacenamiento de imágenes ya tiene adaptadores de disco y S3.

**D6. `ROADMAP.md` se instala desde `roadmap-draft.md`; no se redacta de nuevo.** El borrador ya tiene la estructura final: problema, objetivo y fuera de alcance; cómo se trabaja el plan; la reunión (guion, demo mínima y orden de recorte); qué se construye (compra, código del carrito, reservas, reglas del agente, seguridad y datos, tablero, copiloto y tienda); estado de lo construido; arquitectura; reglas transversales; puertos; las dos opciones de conexión de WhatsApp; alternativas descartadas; frentes y changes; decisiones cerradas, adoptadas por defecto y abiertas; riesgos; plan anterior; prototipos; plan por bloques; después de la reunión; pedidos externos; y glosario. Al instalarlo se borra el borrador del change, para que no queden dos copias.
*Alternativa descartada:* redactarlo durante la implementación (se perderían las correcciones de la revisión).

**D7. Cuatro commits en total, cada uno con sus rutas nombradas.** Uno en `parked/customer-accounts`. En la rama de trabajo `chore/roadmap-realignment`: (a) archivo y propósitos de specs, (b) documentos y la carpeta de este change, (c) la skill y `tasks.md` con todas las casillas marcadas, después de la verificación de conjunto. Ninguna tarea usa `git add -A`, porque la skill y la carpeta del change viajan sin seguimiento hasta su commit. El hook corre cuatro veces en lugar de una por archivo.

**D8. En `docs/database.dbml` mandan las migraciones.** Se agregan `media_assets`, `media_variants`, `store_settings` y `product_photos` leyendo sus migraciones, con las dos relaciones que esas migraciones declaran. Se borran las tablas del prototipo y las relaciones que las nombran, y se corrige el comentario de cabecera. El borrado no llega «hasta el final del archivo»: después del prototipo está la sección de relaciones, y dos de ellas (`users` con `user_roles` y con `user_role_events`) son de tablas reales y se conservan. La verificación compara el conjunto de tablas con el de los `CREATE TABLE` de las migraciones, comprueba que no quede ninguna tabla ni relación en mayúsculas y que las dos relaciones reales sigan.

**D9. El roadmap no ata el trabajo a fechas ni horas.** Los bloques 0 a 5 van en orden y cada uno se cierra cuando pasa su puerta de salida. El único punto fijo es la reunión del domingo 2026-12-06 por la tarde. El piloto dura 7 días desde que el número real esté conectado y el lanzamiento ocurre cuando el piloto pasa su puerta. Si el tiempo no alcanza se aplica el orden de recorte del roadmap; la demo mínima no se recorta.
*Alternativa descartada:* un día del calendario por bloque. La revisión mostró que mezclaba «día N» con la fecha del mes y que cargaba el fin de semana con puertas bloqueantes sin decir si se trabajaba.

**D10. Los informes de la revisión se conservan en `review/`.** Hay una carpeta por ronda (`ronda-1/` y `ronda-2/`), cada una con un informe por etapa y el consolidado. Viajan con el change y se archivan con él, como registro de por qué el roadmap quedó así. Revisan un plan y no contienen credenciales ni datos de clientas.

## Risks / Trade-offs

- [Al estacionar, un `git add -A` arrastraría la skill y este change a la rama equivocada] → se agrega solo `openspec/changes/customer-accounts/` y se comprueba con `git show --stat HEAD`.
- [Publicar una rama es visible para quien tenga acceso al repositorio] → es contenido de planificación sin secretos; `openspec/**` está en `.secretlintignore`, así que se revisa a mano que la carpeta no tenga credenciales antes de publicar.
- [El archivo aplica deltas y algún spec principal cambió desde que se escribieron] → hoy valida; si falla, se detiene sin forzar.
- [Un propósito mal escrito describe algo que el spec no dice] → cada uno se deriva de los requisitos del mismo archivo y el diff de specs debe tocar solo líneas de propósito.
- [`ROADMAP.md` y el artefacto publicado se desincronizan] → manda `ROADMAP.md`; el artefacto se regenera desde él si hace falta.
- [El borrador y `ROADMAP.md` quedan como dos copias] → al instalar se borra el borrador.
- [Trabajo de corrido hasta la reunión] → la puerta de cada bloque (pruebas y hook) decide si está cerrado, no la hora.
- [Cuatro corridas completas del hook] → aceptado; es el costo de no usar `--no-verify`.

## Migration Plan

1. Estacionar `customer-accounts` y volver a `main`.
2. Rama de trabajo, archivo de `stock-movements-events` y propósitos.
3. Documentos.
4. Skill.
5. Verificación de conjunto y PR a `main`.

Reversión: revertir el PR devuelve documentos y specs al estado anterior; la rama `parked/customer-accounts` no afecta a `main` y puede quedarse.

## Open Questions

- Política de compatibilidad de navegadores para `modern-web-guidance` (la skill sugiere anotarla en `AGENTS.md`). Puede esperar a `shop-storefront-v2`, que es el primer change que escribe interfaz nueva; mientras tanto rige el valor por defecto de la skill.
