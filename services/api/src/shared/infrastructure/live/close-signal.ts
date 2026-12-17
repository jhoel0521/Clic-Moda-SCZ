import type { Response } from 'express';

// Señal que se corta cuando la respuesta termina por cualquier camino (fin normal, corte de la clienta o
// error). Node emite `close` en todos los finales. Si la respuesta ya estaba cerrada o destruida al
// crearla (la clienta cortó durante una búsqueda), nace cortada. Un guard la usa porque `@SseSignal`
// todavía no existe cuando corre.
export function closeSignal(
  response: Pick<Response, 'once' | 'destroyed' | 'writableEnded'>
): AbortSignal {
  const controller = new AbortController();
  if (response.destroyed || response.writableEnded) {
    controller.abort();
    return controller.signal;
  }
  response.once('close', () => controller.abort());
  return controller.signal;
}
