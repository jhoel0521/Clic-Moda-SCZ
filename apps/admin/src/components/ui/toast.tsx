import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import Icon from '../comunes/Icon';

// Mensaje breve que confirma una acción y desaparece solo (6 s; se queda mientras el puntero o el foco están
// encima). Se anuncia con `role="status"`; lo importante o que exige una decisión va en un aviso o un diálogo.
interface ToastItem {
  id: number;
  text: string;
  actionLabel?: string;
  onAction?: () => void;
}

type Show = (text: string, action?: { label: string; onAction: () => void }) => void;
const ToastContext = createContext<Show | null>(null);

export function useToast(): Show {
  const show = useContext(ToastContext);
  if (!show) throw new Error('useToast va dentro de <ToastProvider>');
  return show;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const next = useRef(0);
  const show = useCallback<Show>((text, action) => {
    next.current += 1;
    setItems((current) => [
      ...current,
      { id: next.current, text, actionLabel: action?.label, onAction: action?.onAction },
    ]);
  }, []);
  const dismiss = useCallback((id: number) => setItems((current) => current.filter((item) => item.id !== id)), []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        role="status"
        className="pb-safe pointer-events-none fixed inset-x-0 bottom-20 z-40 flex flex-col items-center gap-2 px-4 md:bottom-6"
      >
        {items.map((item) => (
          <Toast key={item.id} item={item} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function usePause(id: number, onDismiss: (id: number) => void) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const timer = setTimeout(() => onDismiss(id), 6000);
    return () => clearTimeout(timer);
  }, [paused, id, onDismiss]);
  return {
    onPointerEnter: () => setPaused(true),
    onPointerLeave: () => setPaused(false),
    onFocus: () => setPaused(true),
    onBlur: () => setPaused(false),
  };
}

function Toast({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  const pause = usePause(item.id, onDismiss);
  const run = () => {
    item.onAction?.();
    onDismiss(item.id);
  };
  return (
    <div
      {...pause}
      className="bg-text shadow-popover pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl py-2 pr-2 pl-4 text-white"
    >
      <Icon name="check" className="size-5 shrink-0" />
      <p className="min-w-0 flex-1 font-medium">{item.text}</p>
      {item.actionLabel && (
        <button
          type="button"
          onClick={run}
          className="text-brand-light min-h-12 rounded-xl px-3 font-bold hover:bg-white/10"
        >
          {item.actionLabel}
        </button>
      )}
    </div>
  );
}
