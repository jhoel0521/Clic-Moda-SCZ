# Comprobación del informe, ronda 1

Revisé el informe consolidado contra el plan y el código del árbol de trabajo, solo leyendo. No corrí pruebas, `tsc` ni Docker. Todavía no se cambió nada del plan.

**Resultado:** los 38 hallazgos valen (2 bloqueantes, 25 mayores y 11 menores). Los 77 en bruto tienen destino. Cinco arreglos se aplican con los cambios de abajo; los demás, como están.

## Comprobado por mí

| Hallazgo | Qué vi |
|---|---|
| OR-01 | design.md:108 solo compara persona, monto y medio. `withCut` corta la petición y `explain` trata la falta de respuesta como falta de conexión, con la ventana abierta |
| OR-02 | `confirmClosed` anota y abre el caso siempre; con el plan, abriría otra `UNUSED` |
| OR-03 | `flagAttention` reemplaza el motivo y `closedRules` lo hace en un cerrado. En `main`, nada limpia el motivo de un cerrado con pago |
| OR-06, OR-07, OR-08 | `toPublicOrder` arma la fila a mano; `OrderDispatchData` «nunca entra en `OrderResult`»; `NOT_FOUND` lanza `OrderNotFoundError` |
| OR-12 | Medí 623, 623 y 553 caracteres |
| OR-13 | `ROWS` y `OPEN` ya unen `order_lines` con `json_agg` y `GROUP BY` |
| OR-14 | `order_lines` usa `RESTRICT` y el borrado por plazo borra primero las líneas |
| OR-15 | `Option` y `OptionGroup` existen y `OrderProblem.tsx` los usa con su error |
| OR-16 | `explain` solo mira `status === 409`; `ApiError.code` ya llega |
| OR-25, OR-27 | `place-order.use-case.spec.ts` llama `o.cancel([], now)`; `describe-staff-order` lee un `Map` |
| OR-30, OR-31 | `returnedSchema` no tiene `refundNo`; `FORBIDDEN_KEYS` no tiene ninguna clave de devoluciones |

También medí los textos propuestos que el informe trae enteros: ninguno pasa de 500 caracteres.

## Arreglos que cambian al aplicarse

### OR-03: la tienda y el panel se publican juntos
El informe pide sacar el panel primero y la tienda después de revisar los pedidos de antes. No se puede:

- `dispatch-board` exige publicarlos juntos (su Migration Plan, paso 3, y `docs/operacion.md:173`), y `install.sh` lo hace así.
- La tienda de `main` no tiene texto para un envío por terminal «Listo»: `PREPARED_TEXT[deliveryMode]` da `undefined` y la página del pedido falla.

Queda así: la API con sus migraciones; después la tienda y el panel, juntos; y enseguida el equipo abre «Por devolver» y revisa los pedidos de antes. Hasta esa revisión, una clienta con un cancelado ya devuelto puede leer «te lo devolvemos». Se acepta y se escribe en Risks. El resto de OR-03 vale.

### OR-01: dos correcciones seguidas
`last_key` guarda solo la última. Si Ana pierde la respuesta, Luis corrige, registra otra vez y vuelve a corregir, un reintento de Ana entraría. Exige dos correcciones con la misma ventana de Ana abierta. Se acepta y se escribe en Risks; no se agrega otra pieza.

### OR-06: el tipo de la vista pública
`PublicOrderResult` lo comparten la página del pedido, el checkout y la lista de la cuenta. Como «Mis pedidos» deja de llevar devoluciones (OR-28), `refunds` no puede ser obligatorio ahí. `toPublicOrder` devuelve un tipo nuevo, `PublicOrderView`, que es `PublicOrderResult` más `refunds`; la lista sigue con `PublicOrderResult`.

### OR-04: la fila de D9
Vale el texto del informe. En la misma tabla se suma el caso que el informe descartó en 05.5, porque nadie dice qué hacer:
«| Se cerró el pedido equivocado | Se quita la devolución con una nota, se descuentan en Inventario los pares que volvieron y se hace un pedido nuevo con el mismo pago |»

### OR-14: una prueba de `dispatch-board`
`dispatch-migration.e2e-spec.ts`, «borrar un pedido borra su historial», hace `DELETE FROM orders` sobre un pedido sembrado con `seedDeskOrder`. Esa siembra crea una línea, así que tiene que fallar por el mismo `RESTRICT` (no la corrí). Es un error de la prueba, no del sistema: debe borrar antes las líneas. Se arregla en `dispatch-board`, al correr sus pruebas (11.1).

## Decisión D-1

Queda la opción A, como en el plan: el par que se marca «Vuelve a la venta» se suma solo al inventario. Es lo que ya hace «Cerrar con devolución», y la otra opción agrega un paso a mano al caso más común.

## Descartados

Estoy de acuerdo con los descartes, salvo 05.5 en la parte de arriba.
