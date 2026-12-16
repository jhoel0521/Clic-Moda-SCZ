import { useLayoutEffect, useState, type RefObject } from 'react';

// Pide mover el foco a `ref` cuando ya se pintó el siguiente paso. Va en `useLayoutEffect`: el foco pasa antes de
// que el navegador pinte y una persona con teclado no lo pierde entre un paso y otro.
export function useFocusRequest(ref: RefObject<HTMLElement | null>): () => void {
  const [requests, setRequests] = useState(0);
  useLayoutEffect(() => {
    if (requests > 0) ref.current?.focus();
  }, [requests, ref]);
  return () => setRequests((n) => n + 1);
}
