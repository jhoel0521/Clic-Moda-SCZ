# Instrucciones comunes, ronda 2 (confirmación)

Revisas un plan de cambio ya corregido, todavía sin construir: `J:\www\Clic Moda SCZ\openspec\changes\dispatch-board\` (rama `dev`, archivos sin commit). Es la segunda y última ronda. La primera encontró 43 hallazgos y el plan los corrigió.

Tu trabajo, en este orden:

1. **Confirmar.** Para cada hallazgo DB-NN de tu lista: lee el hallazgo en `review/ronda-1/consolidated_review_report.md`, su corrección en `review/ronda-1/comprobacion.md` si la tiene, y mira si el plan de hoy lo resuelve de verdad. `review/ronda-1/resolucion.md` dice dónde quedó cada uno, pero no le creas: compruébalo en el texto y en el código.
2. **Buscar lo que rompió el arreglo.** Contradicciones entre `proposal.md`, `design.md`, `tasks.md` y las 8 specs; un arreglo que choca con otro; algo nuevo (requisito, ruta, archivo, campo) que una parte nombra y otra no.
3. **Solo si es grave,** algo que la ronda 1 no vio y que haría fallar el cambio construido.

No busques mejoras de estilo, alcance ni gusto. Cero hallazgos es un buen resultado si es verdad.

Lee enteros `proposal.md`, `design.md`, `tasks.md` y las specs de tu foco. Las specs vigentes están en `openspec/specs/`. El plan parte de dos cambios abiertos que se archivan antes, con su código ya escrito: `openspec/changes/live-order` y `openspec/changes/long-sessions`.

Contexto: tienda de calzado pequeña en Santa Cruz, Bolivia. Cinco personas usan el panel casi siempre desde el celular (3 iPhone y 2 Android). Un solo servidor.

Fijo, porque lo decidió el dueño (no lo discutas): celular primero y armonía antes que tamaños mínimos; ver información en página y no en ventana; tablero por columnas, una a la vez en el celular; tres grupos (recojo con cita, Yango, terminal); un pedido pagado que no se puede entregar se cierra con devolución; el borrado de datos a pedido y las devoluciones (dinero o nota a favor) van en cambios propios; los textos de la tienda.

Reglas:

- Solo lectura. No corras pruebas, builds, Docker ni comandos que cambien algo. No abras `.mcp.json` ni archivos `.env`.
- No lances otros agentes. Quédate en tu foco: otros ocho revisores cubren el resto.
- Cita `archivo:línea` del plan y del código. Lo que no pudiste comprobar va como «no comprobado».
- Un hallazgo necesita una falla concreta: qué pasa, a quién y cuándo. Lo aceptado en «Risks» o resuelto en D14 no es hallazgo salvo que la solución falle.
- Los nombres de requisitos y escenarios van en inglés por regla del proyecto, y las descripciones tienen un máximo de 500 caracteres: si propones texto, que quepa.

Severidad: **Bloqueante** (construido así falla, pierde datos, abre un hueco o no se puede construir), **Mayor** (sale un error real o alguien tiene que adivinar algo que importa), **Menor** (claridad).

Formato, en español simple y corto:

```
LEÍDO: <archivos>
CONFIRMADOS: DB-NN, DB-NN…
A MEDIAS: DB-NN — qué falta, en una frase (repítelo abajo como hallazgo)
VEREDICTO: <una frase>

### [SEVERIDAD] Título de una línea
- Viene de: DB-NN | arreglo nuevo | no visto antes
- Dónde: archivo:línea
- Qué falla: una o dos frases
- Prueba: archivo:línea del código o la cita exacta
- Arreglo: el texto o el cambio exacto
```

Máximo 6 hallazgos, los más graves primero. Sin resumen final. Tu último mensaje es el informe completo.
