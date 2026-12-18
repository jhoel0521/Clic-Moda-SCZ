import type { MessageEvent } from '@nestjs/common';
import {
  defer,
  EMPTY,
  finalize,
  interval,
  map,
  merge,
  Observable,
  startWith,
  Subject,
  takeUntil,
  timer,
} from 'rxjs';
import type { LiveChangesPort } from '../../application/live/live-changes.port.js';

export const PING_MS = 25_000;
export const MAX_AGE_MS = 30 * 60_000;

export interface LiveStreamInput {
  topic: string;
  owner: string | null;
  signal: AbortSignal;
}

// `data: ''` es obligatorio: sin la línea `data: ` el navegador descarta el mensaje (design D2).
const signalOf = (type: 'ready' | 'changed' | 'ping'): MessageEvent => ({ type, data: '' });

// Suelta una sola vez aunque lleguen varios finales (corte, error, vida máxima, abort).
function once(fn: () => void): () => void {
  let done = false;
  return () => {
    if (done) return;
    done = true;
    fn();
  };
}

// Pasa los avisos del puerto a un flujo SSE. Toma el lugar al llamarla (síncrono), no al
// suscribirse; quien la llame debe hacerlo en un guard para que el 503 salga como JSON antes de las
// cabeceras. Con la señal ya cortada devuelve un flujo vacío sin tomar lugar. Quien la llama corta
// `signal` en todos los finales (ver `closeSignal`).
export function liveStream(
  changes: LiveChangesPort,
  input: LiveStreamInput
): Observable<MessageEvent> {
  const { topic, owner, signal } = input;
  if (signal.aborted) return EMPTY;
  const changed = new Subject<void>();
  const release = once(changes.watch(topic, owner, () => changed.next()));
  signal.addEventListener('abort', release, { once: true });
  return defer(() =>
    signal.aborted
      ? EMPTY
      : merge(
          changed.pipe(map(() => signalOf('changed'))),
          interval(PING_MS).pipe(map(() => signalOf('ping')))
        ).pipe(startWith(signalOf('ready')), takeUntil(timer(MAX_AGE_MS)), finalize(release))
  );
}
