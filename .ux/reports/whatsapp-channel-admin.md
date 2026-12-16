# ux-check — whatsapp-channel (panel: pantalla «Simulador»)

- **Date**: 2026-12-15 · **Skill**: ux-check · **Standard version**: 0.3.1
- **Apps / platforms**: admin / web (uso en teléfono a 360 px) · **Stack**: astro + react + tailwind-v4
- **Method**: scan.mjs (8 archivos) · lectura del código · lista de ux-laws. Sin render ni pruebas ejecutadas · Candidatos: 0 confirmados / 0 reclasificados / 1 descartado

## Verdict: READY

| Blocker | Major | Minor | Suggestion | Unverifiable |
|---|---|---|---|---|
| 0 | 0 | 0 | 2 | 4 |

## Summary
Sin bloqueantes ni menores. La pantalla tiene una sola acción principal por vista («Enviar como clienta»), controles de `min-h-12` o `size-12`, campos con etiqueta visible, error bajo el campo con `aria-invalid`, región viva `polite` solo con lo que contesta el agente o el sistema y diálogos nativos con el foco en «Volver». El único cambio que hizo falta: la separación entre «Devolver al agente» y «Cerrar chat» pasó de 8 a 16 px (fitts-spacing, acciones opuestas). Lo demás se confirma en un navegador (ver «To verify»).

## Findings
### [m1] Descartado por el escáner — WEB-INPUT-LABEL en `ChatForms.tsx:108`
El `<input type="file">` recibe sus props por un objeto: tiene `id` y su `<label htmlFor>` «Adjuntar archivo». Falso positivo.

### [m2] Resuelto — teléfono agrupado · miller-chunks
El teléfono se muestra `+591 7123 4567` en la lista, en el título y en el nombre accesible del chat, con una sola función (`formatPhone` en `src/lib/phone.ts`). Lo que se envía a la API sigue sin espacios. Las pruebas y el e2e importan la misma función.

### [m3] Resuelto — títulos de diálogo con `h1`
`ConfirmPrompt`, `ConfirmDialog`, `MovementSheet`, el detalle de pedido y «Borrar cuenta» usan `h1` como título del modal, como pide la guía de `<dialog>`. Se añadió `overscroll-behavior: contain` a `dialog:modal`.

### [s1] Ocho acciones visibles con un chat abierto — suggestion · hick-options · Hick
Interruptor, «Crear chat», «Devolver al agente», «Cerrar chat», «Enviar como clienta», «Reenviar el último», «Enviar como persona» y «Adjuntar archivo». Cada grupo está bajo su título y solo una es primaria; «Devolver» y «Cerrar» salen solo cuando el estado lo permite, así que el caso común muestra 6 o 7.

### [s2] Mensajes sin límite de altura — suggestion · peak-end
Un chat largo empuja los formularios hacia abajo (el sondeo trae hasta 100 mensajes). Un tope con desplazamiento propio o «ir al final» queda para cuando se use con chats largos.

## Cambios de esta revisión
- El hilo de mensajes vive en `useChatFeed`: carga todas las páginas de 100 mensajes antes de marcar el chat como cargado, avanza el cursor del sondeo solo con lo que el sondeo trajo y anuncia solo los mensajes posteriores a la carga.
- Se muestra el estado del agente (modelo, modo y gasto del mes) bajo el interruptor, con aviso al 80 % y al corte.

## ✅ What passes
- fitts (touch-target-platform): botones `min-h-12`, interruptor 48 × 64, «Ver adjunto» `min-h-11`, filas de la lista `min-h-12`, campos `min-h-12`.
- fitts (fitts-spacing): botones de formulario con 12 px; «Devolver» y «Cerrar chat» con 16 px; en el diálogo, 16 px entre confirmar y «Volver».
- fitts (fitts-reach): la acción principal está al final del chat, abajo en el teléfono.
- hick (primary-action-competition): una sola acción `primary` («Enviar como clienta»); el resto son `secondary`.
- Formularios: etiqueta visible, error con `role="alert"` y `aria-invalid`, texto conservado al fallar, «Enviando…» con botón desactivado, foco de vuelta al campo.
- Estados: cargando, vacío con instrucción, error con «Reintentar», simulador apagado.
- Seguridad: el texto de los mensajes se pinta como texto; el adjunto abre en otra pestaña con `rel="noopener noreferrer"`.
- Tokens: solo clases del tema (`bg-tint`, `text-action`, `border-line`…); sin valores literales nuevos.
- Peak-end: el final del envío es el mensaje en la lista y la respuesta fija.

## ❔ To verify (necesita un navegador)
1. Que a 360 px no haya desplazamiento horizontal y ningún control mida menos de 44 × 44 px (lo comprueba `simulador.spec.ts`).
2. Contraste de `text-warning` y `text-muted` sobre `bg-tint` en las burbujas de agente, persona y sistema.
3. Que el lector de pantalla anuncie la respuesta nueva una vez y no repita el texto en cada sondeo.
4. Que el diálogo devuelva el foco al botón que lo abrió y que Esc lo cierre.

## Standard drift
Ninguno: no aparecen valores repetidos fuera de `tokens.json`.

## Next step
Correr `pnpm test:flows` con la base levantada y revisar la lista «To verify».
