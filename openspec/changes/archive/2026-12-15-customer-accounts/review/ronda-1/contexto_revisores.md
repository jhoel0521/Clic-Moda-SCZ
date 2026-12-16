# Contexto para los revisores

Este archivo da los hechos del negocio y del proyecto que un revisor necesita. No opina sobre el plan.

## El negocio

- Clic Moda SCZ es una tienda de calzado de Santa Cruz, Bolivia. Sus clientas compran desde el teléfono.
  Muchas son personas mayores: ignoran los números de pedido y hablan de lo que pidieron («la sandalia»).
- El dueño es socio de la tienda y es quien decide. Lee los planes en español llano.

## La línea de venta, en palabras del dueño

1. La clienta explora la tienda y va armando el pedido.
2. Entra al carrito y confirma el pedido. Confirmar valida el stock y aparta los pares.
3. La tienda muestra cómo pagar: por ahora y siempre, WhatsApp. Ella manda un mensaje ya escrito, que
   puede editar, con el código del pedido.
4. Una persona del equipo entra al sistema, busca el pedido, revisa el precio y le pasa los datos de pago.
5. La clienta paga.
6. La persona del equipo confirma el pago en la plataforma.
7. Se coordina la entrega o el despacho.

Un bot o un CRM de WhatsApp vendrá después, para automatizar los pasos 4 a 6. Hoy no existe ningún canal
de WhatsApp conectado al sistema: solo enlaces `wa.me` que abren el chat.

## Reglas del dueño

- Un pedido pagado no vence nunca y su par no se vuelve a vender.
- Nunca se exige una cuenta para comprar.
- El límite de pedidos por IP vale solo para quien compra sin cuenta. La tienda anima a crear una cuenta.
- Las cuentas de clienta se quieren ya: mi cuenta, historial de compras, lista de deseos y carrito
  guardado. La clienta entra con su número de WhatsApp y una contraseña, o con Google.
- El código del pedido es corto y fácil de dictar: `A-0001`, y después de `A-9999` sigue la letra `B`.
- No hay pasarelas de pago. El pedido creado por el personal no es el camino principal.
- Para WhatsApp solo vale la API oficial. No se usan herramientas no oficiales de QR.

## Reglas del proyecto

- Monorepo con tres proyectos independientes: `apps/shop` (Astro con SSR), `apps/admin` (Astro con SSR e
  islas React) y `services/api` (NestJS con arquitectura hexagonal). Cada uno tiene su `package.json` y
  su lockfile. Se usa pnpm, nunca npm ni yarn.
- Los cambios se planifican con OpenSpec: `proposal.md`, deltas en `specs/`, `design.md` y `tasks.md`.
- Las tareas las ejecutan subagentes de bajo costo, una por una y en orden. Cada tarea tiene que poder
  hacerse sola, con sus archivos, sus pruebas y su verificación, sin adivinar nada.
- La interfaz sigue el estándar de `.ux/` y sus tokens.

## Orden de los dos planes

- `web-order-flow` se construye y se archiva primero.
- `customer-accounts` se construye después. Usa piezas que `web-order-flow` crea y que hoy no están en
  el código. Una afirmación de `customer-accounts` sobre una de esas piezas se comprueba contra los
  documentos de `openspec/changes/web-order-flow/`, no contra el código.

## Qué se busca en esta revisión

- Lo que haría que quien construye una tarea se detenga, falle o construya otra cosa.
- Contradicciones entre `proposal.md`, los specs, `design.md` y `tasks.md`.
- Afirmaciones sobre el código o sobre un paquete que no son ciertas.
- Trabajo que el dueño no pidió, y formas más simples de lograr lo mismo.
- Riesgos de seguridad, de datos personales y de dinero que el plan no nombra.
