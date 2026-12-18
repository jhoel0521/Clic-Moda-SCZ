# Users

> Filled by ux-discover. Who uses the product, where and for what. Technology-agnostic.

## Profiles
### equipo — Equipo de Vera Shoes
- **Quiénes**: las personas que administran la tienda: atienden chats, confirman pagos, preparan y despachan.
- **Dispositivos**: celular casi siempre; 3 usan iPhone y 2 Android. La computadora es secundaria.
- **Uso del teléfono**: lo usan todo el día para trabajar; densidad compacta.
- **Tareas frecuentes**: ver qué pedidos faltan, marcar un paso, abrir el chat, confirmar un pago.
- **Qué les molesta hoy**: ver un pedido en una ventana encima; controles y letras desproporcionados; textos que se parten en dos líneas.
- **Apps que usan**: admin
- **Fuente**: el dueño, 2026-12-17. Falta una entrevista con cada persona.

### {{profile-id}} — {{Profile name}}
- **Who**: {{role, experience level}}
- **Context of use**: {{office / field / gloves / one hand / sunlight / noisy / shared device}}
- **Devices**: {{desktop, Android phone, tablet, scanner…}}
- **Frequent tasks** (most frequent first): {{…}}
- **Pain points today**: {{…}}
- **Special needs**: {{large targets, high contrast, offline, low literacy, screen reader…}}
- **Apps they use** (`config.yaml → apps[].users`): {{…}}

## Glossary (one term per concept)
| UI term | Meaning | Do not use |
|---|---|---|
| Modelo | Un zapato con todos sus colores y tallas (cada talla y color puede tener su precio) | Artículo, Ítem, Producto base |
| Talla | Número de calzado que elige quien compra | Medida, Número |
| Color | Color de una variante del modelo, siempre con su nombre en texto | Tono, solo una muestra de color |
| Agotada | La talla no tiene unidades disponibles (con texto, nunca solo color o tachado) | Sin stock, No hay |
| Últimas unidades | Quedan pocas (de 1 a 3); no se muestra la cantidad exacta | Poco stock, Casi agotado |
| Consultar por WhatsApp | Abrir el chat con el modelo, la talla y el color elegidos; la compra se cierra ahí | Comprar, Pagar, Añadir al carrito (aún no hay carrito) |
| Preguntar cuándo vuelve | Consulta por un modelo con todas las tallas agotadas | Avisarme, Reservar |
| Catálogo | Lista de modelos a la venta en la tienda | Tienda online, Productos |
| Inventario | Pantalla del panel con la matriz de color y talla y las existencias | Stock, Almacén (como pantalla) |
| Imágenes | Fotos subidas en el panel; de ahí salen todos los formatos para compartir | Galería, Archivos |
| Principal | La primera foto de un modelo; es la que ve el catálogo | Portada, Destacada |
| Recojo | Retirar el pedido en el showroom, que es el almacén | Retiro, Pick-up |
| Caso | Un chat de una clienta de WhatsApp que el panel muestra como tarjeta en «Casos»; vive en una de cinco columnas (Esperan, Con persona, Apartados, Agente, Cerrados). «Chat» es la conversación; «caso» es esa conversación como trabajo por atender | Ticket, Conversación, Tarea, Solicitud |
| Tomar | Quedarse con un caso: pasa a «Persona atendiendo» a nombre de quien lo toma, el agente deja de responder y la reserva de su pedido apartado se alarga | Asignar, Reclamar, Pasarme el caso |
| Devolver al agente | Soltar un caso para que el agente responda cuando la clienta escriba; queda sin dueño (con confirmación). No es lo mismo que «Cerrar chat», que da el caso por terminado | Liberar, Soltar, Reasignar, Reabrir |
| Comprobante recibido | Avisar que la clienta mandó su comprobante de pago: alarga la reserva de ese pedido apartado hasta 24 horas, sin confirmar el pago | Pago recibido, Pagado, Verificado |
| Borrador | Respuesta del agente que espera aprobación de una persona antes de salir (modo copiloto); se aprueba, se corrige o se rechaza con motivo | Sugerencia, Propuesta, Respuesta pendiente |
| Clientas | Pantalla del panel para buscar a una clienta por nombre o WhatsApp y ver sus pedidos y su chat | Clientes, Contactos, CRM |
| Agente | El asistente que responde los chats de WhatsApp con los textos del negocio; en el panel, la pantalla donde el Gerente edita esos textos y el interruptor «Agente automático» | Bot, IA, Asistente virtual, Robot |
| Dispositivo | Celular o computadora con una sesión abierta; «Salir de este dispositivo» cierra una, «Salir de todos mis dispositivos» cierra todas | Equipo (en el panel «equipo» es el personal), Aparato, Sesión (como objeto que se toca) |

## Product principles (3–5, in priority order)
1. {{Speed for experts over guidance for newcomers}}
2. {{Never lose user data}}
