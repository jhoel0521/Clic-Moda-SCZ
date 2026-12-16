import type { Logger } from '@nestjs/common';

// Llama al puerto hacia los pedidos sin dejar que su fallo deshaga el cambio del chat (D3): el chat ya
// quedó en manos de una persona. Se registra solo el nombre de la acción y el tipo de error: nunca el
// teléfono, el nombre ni el texto de la clienta.
export async function callChatOrders(
  logger: Logger,
  action: string,
  call: () => Promise<number>
): Promise<void> {
  try {
    await call();
  } catch (error) {
    const kind = error instanceof Error ? error.name : 'desconocido';
    logger.warn(`El pedido de la clienta no se pudo actualizar al ${action} (${kind})`);
  }
}
