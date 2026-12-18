import { useEffect, useRef } from 'react';
import { placeKey, readPlace, savePlace } from '../../lib/return-place';

const NAME = 'lista';
const SAVE_WAIT_MS = 150;

// La llave es la dirección de ahora, sin la búsqueda: la lista la cambia con `replaceState`.
const currentKey = (): string => placeKey(window.location.pathname, window.location.search);

// Lo que mide la lista: hasta ahí se puede bajar.
const maxScroll = (): number => Math.max(0, document.documentElement.scrollHeight - window.innerHeight);

// Una sola vez, con los datos ya leídos (el panel no guarda sus pantallas), vuelve a la altura guardada.
function restore(): void {
  const height = readPlace(currentKey(), NAME, maxScroll());
  if (height) window.scrollTo(0, height);
}

// Guarda la altura al desplazarse (con una pausa) y al salir de la página. No guarda antes de recuperar la
// altura: con la lista aún vacía, la altura sería 0 y borraría la guardada.
function useSaveOnScroll(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    let timer: number | undefined;
    const save = () => savePlace(currentKey(), NAME, window.scrollY);
    const onScroll = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(save, SAVE_WAIT_MS);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pagehide', save);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pagehide', save);
    };
  }, [active]);
}

// «Volver a la lista deja la misma altura» (D12): `ready` es verdadero cuando la lista ya se leyó.
export function useListPlace(ready: boolean): void {
  const restored = useRef(false);
  useEffect(() => {
    if (!ready || restored.current) return;
    restored.current = true;
    restore();
  }, [ready]);
  useSaveOnScroll(ready);
}
