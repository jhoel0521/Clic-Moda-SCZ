## Stack

- `apps/shop`: tienda en Astro con SSR.
- `apps/admin`: panel en Astro con SSR e islas React.
- `services/api`: API en NestJS con arquitectura hexagonal. Antes de tocarla, lee `services/api/AGENTS.md` y `services/api/ARCHITECTURE.md`.
- Cada proyecto es independiente: su `package.json`, su lockfile y su `node_modules`. Se usa pnpm, nunca npm ni yarn.

## Skills (válido para cualquier agente)

Las skills viven **solo** en `agent/skills/` (fuente de verdad, versionada). `.claude/skills/` y `.agents/skills/` son enlaces locales a esa carpeta y no se versionan. Si falta alguna skill en tu agente, ejecuta `pnpm skills:link` (se hace sola con `pnpm install`). Tras instalar una skill nueva con `npx skills add`, vuelve a ejecutarlo: la adopta en `agent/skills/`.

## UX/UI

Este proyecto usa ux-kit. Antes de planificar o construir UI, lee `.ux/config.yaml` y los archivos relevantes de `.ux/standard/`. Usa solo los tokens de `.ux/standard/tokens.json`. Ejecuta `ux-check` después de cambios de UI. Antes de escribir HTML, CSS o JavaScript de cliente, usa la skill `modern-web-guidance`.

## Flujo de cambios

Los cambios se especifican con OpenSpec (`openspec/`). El contexto del proyecto está en `openspec/config.yaml` y la hoja de ruta en `openspec/ROADMAP.md`.
