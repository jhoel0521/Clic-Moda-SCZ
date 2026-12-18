# Comprobación del informe consolidado, ronda 2

Quien encargó la revisión abrió el plan y el código en cada cita de los nueve mayores y de la decisión D-1. No se corrió nada: todo es por lectura.

## Los nueve mayores

| Hallazgo | Lo que se miró | Resultado |
|---|---|---|
| R2-01 | `design.md:133` y `specs/order-lifecycle/spec.md:44` | Cierto: el diseño limpia el caso «al registrar o quitar», sin decir cuál; la spec, solo con la `UNUSED`. `specs/admin-orders/spec.md:274` no excluye las de pares |
| R2-02 | `apps/shop/src/lib/order-status.ts:40-43`; `specs/shop-checkout/spec.md:48-50` y `:118` | Cierto: el texto de hoy dice «No se te cobró nada» y la spec lo prohíbe si hubo un pago |
| R2-03 | `design.md:375` y `:199` | Cierto. La fila la escribí yo al aplicar la ronda 1, y manda descontar un par que el pedido nuevo necesita |
| R2-04 | `OrderPage.tsx`: `PageFailure` pinta solo `page`, `step` y `pay`; `useCloseOnConflict` solo llama a `done`, y `done` solo cierra `ask` | Cierto |
| R2-05 | `useOrderActions.ts`: `conflictText(scope, order)`, `Call` sin acción ni `no`, `explain` no pasa el código | Cierto |
| R2-06 | `list-orders.use-case.ts:29` y `:77`; `tasks.md` 3.4 | Cierto: `GROUPS` tiene cuatro grupos y la tarea no suma `refund` |
| R2-07 | `test/support/orders.ts:55`, `order-flow.e2e-spec.ts:98` y `:118`, `order-preclose.e2e-spec.ts:67`, `order-cancel-held.e2e-spec.ts:224`, `order-reconcile-first.e2e-spec.ts:31`, `cancel-get-order.use-case.spec.ts:51` y `:114`, `orders.controller.ts:112` | Cierto. `orders-wiring.e2e-spec.ts` solo nombra la clase en una lista: no cambia |
| R2-08 | `order-lookup.contract.ts:8-20`, `:63-68` y `:155-170` | Cierto: el contrato recibe el mundo ya sembrado y `privacyCases` solo mira a `OWNER` |
| R2-09 | `delivery-steps.ts:42-66` y `:167-175`; `specs/admin-orders/spec.md:109` | Cierto: `StepSubject` no sabe de devoluciones y la frase no dice «tras la entrega» |

## Lo que cambia frente al informe

- **R2-07, los tipos de `test/`.** El informe lo deja como no comprobado. El lint de la API es `oxlint --type-aware src/ test/`, y `tsconfig.build.json` saca `test` y los `*spec.ts` de la compilación. Que el lint avise de un campo obligatorio que falta no está probado, así que el arreglo nombra los archivos uno por uno y no cuenta con que falle solo.
- **R2-23, tareas de más de dos horas.** El informe lo baja a Menor. Se arregla igual: es una regla del proyecto, y las tareas 1.4, 2.5 y 3.5 se parten como propone.
- **R2-01, un caso más para D9.** Con la regla nueva, si el caso se abrió por confirmar otro pago y resulta que tampoco había nada que devolver, se cierra en dos toques: «Corregir» y otra vez «No hay nada que devolver». Se suma una fila a D9 para que nadie lo tenga que adivinar.

## La decisión D-1

Se toma la opción A: un rechazado con pago que ya se devolvió antes del cambio se registra, no se quita. No toca código ni la vista pública, y «No se te cobró nada» queda donde es verdad. Lo que queda sin cubrir va a Risks: la fecha que lee la clienta en esos pedidos es la del registro, no la del día en que se le devolvió.

Queda abierta para el dueño solo si prefiere cambiar el texto de todos los rechazados (opción B).

## Lo que no se comprobó

- No se corrió ninguna prueba, `tsc`, lint, Docker ni `pnpm`.
- El código del inventario para R2-03: el razonamiento sale del texto del plan.
- Los 18 menores se leyeron en el informe; sus citas no se abrieron una por una. Se abren al aplicar cada arreglo.
