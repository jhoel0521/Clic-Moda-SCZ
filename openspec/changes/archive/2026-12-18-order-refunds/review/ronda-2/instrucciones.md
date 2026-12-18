# Instrucciones comunes, ronda 2 (confirmación)

Revisas un plan de cambio ya corregido, todavía sin construir: `J:\www\Clic Moda SCZ\openspec\changes\order-refunds\` (rama `dev`, archivos sin commit). Trata de devolverle el dinero a una clienta y de que el equipo sepa siempre qué falta devolver. Es la segunda y última ronda. La primera encontró 38 hallazgos (OR-01 a OR-38) y el plan los corrigió.

Tu trabajo, en este orden:

1. **Confirmar.** Para cada hallazgo OR-NN de tu lista: lee el hallazgo en `review/ronda-1/consolidated_review_report.md`, su corrección en `review/ronda-1/comprobacion.md` si la tiene, y mira si el plan de hoy lo resuelve de verdad. `review/ronda-1/resolucion.md` dice dónde quedó cada uno, pero no le creas: compruébalo en el texto del plan y en el código.
2. **Buscar lo que rompió el arreglo.** Contradicciones entre `proposal.md`, `design.md`, `tasks.md` y las 10 specs; un arreglo que choca con otro; algo nuevo (requisito, escenario, ruta, archivo, campo, texto) que una parte nombra y otra no, o que dos partes escriben distinto.
3. **Solo si es grave,** algo que la ronda 1 no vio y que haría fallar el cambio construido.

No busques mejoras de estilo, alcance ni gusto. Cero hallazgos es un buen resultado si es verdad.

Lee enteros `proposal.md`, `design.md`, `tasks.md` y las specs de tu foco en `specs/`. Las specs vigentes están en `openspec/specs/`. El plan se escribe encima de `openspec/changes/dispatch-board`, cuyo código ya está escrito en el árbol de trabajo y sin probar; se archiva antes que este. Por eso `openspec validate` avisa de dos requisitos MODIFIED que todavía no están en las specs vigentes: no es un hallazgo.

Contexto: tienda de calzado pequeña en Santa Cruz, Bolivia. Cinco personas usan el panel casi siempre desde el celular (3 iPhone y 2 Android). Un solo servidor. El cobro y la devolución del dinero se hacen fuera del sistema, por QR y por el chat.

Fijo, porque lo decidió el dueño (no lo discutas):

- Toda devolución es en dinero; nunca saldo, crédito ni nota a favor: «No hay saldo a fabor eso hace que tengamos un dinero virtual […] mejor si nunca retenemos su dienro».
- El proceso se modela con estados: «explicame el proceso en maquina de estado porque asi lo estamos construyendo todo».
- Celular primero, «tiene que verse muy bien», y armonía antes que tamaños mínimos. Ver información va en página; una ventana solo para decidir.
- Los textos para la clienta, cálidos, con «ineneria e y p[sicologia de ventas».
- El borrado de datos a pedido va en otro cambio.

Lo decidió quien escribió el plan, al cerrar la ronda 1 (se discute solo si falla):

- Se publica junto con `dispatch-board`. Solo se anota la devolución; no hay caja.

- El par marcado «Vuelve a la venta» se suma solo al inventario.
- «Mis pedidos» no lleva las devoluciones.
- La tienda y el panel se publican juntos, después de la API.
- `last_key` guarda solo el último intento; el caso de dos correcciones seguidas está aceptado en Risks.

Reglas:

- Solo lectura. No corras pruebas, builds, Docker ni comandos que cambien algo. No abras `.mcp.json` ni archivos `.env`.
- No lances otros agentes. Quédate en tu foco: otros nueve revisores cubren el resto.
- Cita `archivo:línea` del plan y del código. Lo que no pudiste comprobar va como «no comprobado».
- Un hallazgo necesita una falla concreta: qué pasa, a quién y cuándo. Lo aceptado en «Risks» o resuelto en D9 no es hallazgo, salvo que la solución falle.
- Los nombres de requisitos y escenarios van en inglés por regla del proyecto. La descripción de un requisito tiene un máximo de 500 caracteres: si propones texto, que quepa.
- Nada de gusto ni de elogios.

Severidad: **Bloqueante** (construido así falla, pierde dinero o datos, abre un hueco o no se puede construir), **Mayor** (sale un error real o alguien tiene que adivinar algo que importa), **Menor** (claridad).

Formato, en español simple y corto. La primera línea es obligatoria y va tal cual te la dan:

```
INFORME: <el nombre que te dieron>
LEÍDO: <archivos>
CONFIRMADOS: OR-NN, OR-NN…
A MEDIAS: OR-NN — qué falta, en una frase (repítelo abajo como hallazgo)
VEREDICTO: <una frase>

### [SEVERIDAD] Título de una línea
- Viene de: OR-NN | arreglo nuevo | no visto antes
- Dónde: archivo:línea
- Qué falla: una o dos frases, con el caso concreto
- Prueba: archivo:línea del código o la cita exacta
- Arreglo: el texto o el cambio exacto
```

Máximo 6 hallazgos, los más graves primero. Sin resumen final. Tu último mensaje es el informe completo.
