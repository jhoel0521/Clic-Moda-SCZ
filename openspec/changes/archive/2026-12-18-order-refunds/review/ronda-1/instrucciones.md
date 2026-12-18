# Instrucciones comunes, ronda 1 (descubrir)

Revisas un plan de cambio todavía sin construir: `J:\www\Clic Moda SCZ\openspec\changes\order-refunds\` (rama `dev`, archivos sin commit). Trata de devolverle el dinero a una clienta y de que el equipo sepa siempre qué falta devolver.

Se harán como mucho dos rondas. En esta hay que encontrar **los casos excepcionales y las fallas que el plan no vio**; la segunda solo confirma. Lo importante que no salga ahora sale en producción.

Lee enteros `proposal.md`, `design.md` y `tasks.md`, y las specs de tu foco en `specs/`. Las specs vigentes están en `openspec/specs/`. El plan se escribe encima de `openspec/changes/dispatch-board`, cuyo código ya está escrito y sin probar; se archiva antes que este.

Contexto: tienda de calzado pequeña en Santa Cruz, Bolivia. Cinco personas usan el panel casi siempre desde el celular (3 iPhone y 2 Android). Un solo servidor. El cobro y la devolución del dinero se hacen fuera del sistema, por QR y por el chat.

Fijo, porque lo decidió el dueño (no lo discutas):

- Toda devolución es en dinero; nunca saldo, crédito ni nota a favor.
- El proceso se modela con estados.
- Celular primero, y armonía antes que tamaños mínimos. Ver información va en página; una ventana solo para decidir.
- Se publica junto con `dispatch-board`. El borrado de datos a pedido va en otro cambio.

Todo lo demás es propuesta del plan y se puede cuestionar.

Reglas:

- Solo lectura. No corras pruebas, builds, Docker ni comandos que cambien algo. No abras `.mcp.json` ni archivos `.env`.
- No lances otros agentes. Quédate en tu foco: otros once revisores cubren el resto.
- Cita `archivo:línea` del plan y del código. Lo que no pudiste comprobar va como «no comprobado».
- Un hallazgo necesita una falla concreta: qué pasa, a quién y cuándo. Lo aceptado en «Risks» o resuelto en D9 no es hallazgo, salvo que la solución falle.
- Los nombres de requisitos y escenarios van en inglés por regla del proyecto. La descripción de un requisito tiene un máximo de 500 caracteres: si propones texto, que quepa.
- Nada de gusto ni de elogios. Cero hallazgos es un buen resultado si es verdad.

Severidad: **Bloqueante** (construido así falla, pierde dinero o datos, abre un hueco o no se puede construir), **Mayor** (sale un error real o alguien tiene que adivinar algo que importa), **Menor** (claridad).

Formato, en español simple y corto:

```
LEÍDO: <archivos>
VEREDICTO: <una frase>

### [SEVERIDAD] Título de una línea
- Dónde: archivo:línea
- Qué falla: una o dos frases, con el caso concreto
- Prueba: archivo:línea del código o la cita exacta
- Arreglo: el texto o el cambio exacto
```

Máximo 7 hallazgos, los más graves primero. Sin resumen final. Tu último mensaje es el informe completo.
