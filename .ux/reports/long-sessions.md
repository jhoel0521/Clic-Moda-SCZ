# ux-check — long-sessions (sesión abierta hasta cerrarla, en la tienda y en el panel)

- **Date**: 2026-12-18 · **Skill**: ux-check · **Standard version**: 0.8.0
- **Apps / platforms**: admin y shop / web (teléfono a 360 px, iPhone 15 y computadora) · **Stack**: astro + react + tailwind-v4
- **Method**: scan.mjs (`--platform mobile`) sobre los 6 archivos de pantalla del cambio y `--changed e2a6ca7` · contrast.mjs · lectura del código · lista de ux-laws · Candidates: 0 confirmados / 0 reclasificados / 2 descartados

## Verdict: READY

| ❌ Blocker | 🟠 Major | 🟡 Minor | 💡 Suggestion | ❔ Unverifiable |
|---|---|---|---|---|
| 0 | 0 | 0 | 0 | 0 |

## Summary
Sin hallazgos. «Salir» pregunta antes de cerrar la sesión, con tres botones a todo el ancho y el foco inicial en «Volver», la opción que no cambia nada. Los errores se muestran con el aviso de `components/ui/` y los botones dicen «Saliendo…» mientras esperan.

## Archivos revisados
- Panel: `components/comunes/LogoutButton.tsx`, `components/comunes/SignOutDialog.tsx`, `pages/login.astro`.
- Tienda: `pages/cuenta/datos.astro`, `pages/cuenta/salir.astro`, `pages/privacidad.astro`.

## Candidatos descartados
- WEB-ICON-NAME en `LogoutButton.tsx:14`: el botón de solo icono usa `IconButton`, que pone `aria-label={label}`. Tiene nombre accesible.
- Color suelto `#faf9f5` en `login.astro`: es el `<meta name="theme-color">`, que no acepta variables CSS; vale lo mismo que el token `bg`.

## ✅ What passes
- fitts (touch-target-platform): los botones del diálogo miden 48 px de alto y ocupan todo el ancho.
- fitts (fitts-spacing): 16 px entre botones; «Salir de todos mis dispositivos» (peligro) va separado de «Salir de este dispositivo».
- hick: dos formas de salir y «Volver»; una sola acción peligrosa, marcada con su variante.
- jakob: `Dialog` y `Button` de `components/ui/`, iguales al resto del panel; sin controles nativos nuevos.
- Estados: espera («Saliendo…», con los botones desactivados), error de la API y error de conexión con textos distintos.
- Tokens: solo tokens del tema.
- Contraste (contrast.mjs): `muted` sobre `bg` 6,01:1, `danger` sobre `danger-soft` 5,91:1, blanco sobre `action` 14,44:1, todos AA.

## ❔ To verify
Ninguno.

## Standard drift
Ninguno.

## Next step
Ninguno.
