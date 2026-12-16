import { useEffect, useRef } from 'react';

// Repite `tick` solo con la pestaña del navegador visible; al volver a verse pide una vez y retoma.
export function watchVisibility(tick: () => void, ms: number): () => void {
  let timer: number | undefined;
  const stop = () => window.clearInterval(timer);
  const start = () => {
    stop();
    timer = window.setInterval(tick, ms);
  };
  const onChange = () => {
    stop();
    if (document.visibilityState !== 'visible') return;
    tick();
    start();
  };
  if (document.visibilityState === 'visible') start();
  document.addEventListener('visibilitychange', onChange);
  return () => {
    stop();
    document.removeEventListener('visibilitychange', onChange);
  };
}

export function usePolling(callback: () => void, ms: number) {
  const saved = useRef(callback);
  useEffect(() => {
    saved.current = callback;
  });
  useEffect(() => watchVisibility(() => saved.current(), ms), [ms]);
}
