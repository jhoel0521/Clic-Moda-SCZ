# ux-check — sales-agent (panel: estado del agente y motivos de derivación)

- **Date**: 2026-12-15 · **Skill**: ux-check · **Standard version**: 0.3.1
- **Apps / platforms**: admin / web (360 px) · **Stack**: astro + react + tailwind-v4
- **Method**: lectura del código de `AgentStatus.tsx`, `agent.ts`, `chats.ts` (motivos) y `ChatSimulator.tsx` · lista de ux-laws. Sin render ni pruebas ejecutadas

## Verdict: READY

| Blocker | Major | Minor | Suggestion | Unverifiable |
|---|---|---|---|---|
| 0 | 0 | 0 | 1 | 2 |

## Summary
El estado del agente es una tarjeta de solo lectura: modelo, modo y «Gasto del mes: US$ 3,20 de 10». El aviso del 80 % y el corte llevan icono y texto (no solo color) en una región `role="status"`. Si no se puede leer, dice «No se pudo leer el estado del agente» con «Reintentar» y conserva el último estado ante un fallo de refresco. Los motivos de derivación se muestran con palabras; un motivo desconocido dice «Otro motivo».

## Findings
### [s1] Gasto con dos formatos — suggestion · consistency
El gasto lleva decimales y el tope no (`US$ 3,20 de 10`). Es deliberado (el tope es un entero configurado); si el tope pasa a tener centavos, igualar.

## ✅ What passes
- Sin acción nueva en la tarjeta: no compite con «Enviar como clienta».
- Avisos con icono y texto; solo tokens del tema.
- Texto de motivos en una sola tabla (`HANDOFF_TEXT`), cubierta por pruebas.

## ❔ To verify (necesita un navegador)
1. Contraste de `text-warning` sobre el fondo de la tarjeta.
2. Que el lector de pantalla anuncie el aviso una vez al cambiar y no cada 30 s.

## Standard drift
Ninguno. Palabras nuevas propuestas para el glosario (no editado aquí): «Agente», «Modo copiloto», «Gasto del mes».
