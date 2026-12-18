import { createContext, useCallback, useContext, useEffect, useReducer, useState, type ReactNode } from 'react';
import Icon from '../comunes/Icon';

// Mensaje breve que confirma una acción y desaparece solo (6 s; se queda mientras el puntero, el dedo o el foco
// están encima). Se anuncia con `role="status"`; lo importante o que exige una decisión va en un aviso o un diálogo.
//
// Sin `single`, cada mensaje se suma a los anteriores. Con `single` (el tablero y la página del pedido) solo se ve
// uno: el nuevo reemplaza al anterior, pero espera si el dedo o el foco están encima, y su botón no acepta toques
// los primeros 500 ms. Así un mensaje nunca cambia de pedido bajo el dedo.
export type ToastTone = 'done' | 'warning';

export interface ToastItem {
  id: number;
  text: string;
  tone: ToastTone;
  actionLabel?: string;
  onAction?: () => void;
}

export interface ToastAction {
  label: string;
  onAction: () => void;
}

export interface ToastOptions {
  // `done` confirma (por defecto); `warning` avisa que algo no salió del todo.
  tone?: ToastTone;
}

type Show = (text: string, action?: ToastAction, options?: ToastOptions) => void;
const ToastContext = createContext<Show | null>(null);

export function useToast(): Show {
  const show = useContext(ToastContext);
  if (!show) throw new Error('useToast va dentro de <ToastProvider>');
  return show;
}

// Lo que se ve, el que espera su turno (solo con `single`, y solo uno: el último) y si algo lo está sujetando.
export interface ToastState {
  items: ToastItem[];
  waiting: ToastItem | null;
  held: boolean;
}

export type ToastEvent =
  | { type: 'show'; item: ToastItem; single: boolean }
  | { type: 'hold'; held: boolean }
  | { type: 'dismiss'; id: number };

export const EMPTY_TOASTS: ToastState = { items: [], waiting: null, held: false };

function showToast(state: ToastState, item: ToastItem, single: boolean): ToastState {
  if (!single) return { ...state, items: [...state.items, item] };
  if (state.items.length === 0) return { ...state, items: [item], waiting: null };
  return state.held ? { ...state, waiting: item } : { ...state, items: [item], waiting: null };
}

function dismissToast(state: ToastState, id: number): ToastState {
  const items = state.items.filter((item) => item.id !== id);
  if (items.length > 0 || !state.waiting) return { ...state, items };
  return { items: [state.waiting], waiting: null, held: false };
}

// Un mensaje que esperaba pasa a verse cuando se suelta el dedo o se quita el foco.
function holdToast(state: ToastState, held: boolean): ToastState {
  if (held || !state.waiting) return { ...state, held };
  return { items: [state.waiting], waiting: null, held: false };
}

export function toastReducer(state: ToastState, event: ToastEvent): ToastState {
  if (event.type === 'show') return showToast(state, event.item, event.single);
  if (event.type === 'hold') return holdToast(state, event.held);
  return dismissToast(state, event.id);
}

let nextId = 0;

function makeItem(text: string, action?: ToastAction, options?: ToastOptions): ToastItem {
  nextId += 1;
  return {
    id: nextId,
    text,
    tone: options?.tone ?? 'done',
    actionLabel: action?.label,
    onAction: action?.onAction,
  };
}

function useToastStore(single: boolean) {
  const [state, dispatch] = useReducer(toastReducer, EMPTY_TOASTS);
  const show = useCallback<Show>(
    (text, action, options) => dispatch({ type: 'show', item: makeItem(text, action, options), single }),
    [single]
  );
  const dismiss = useCallback((id: number) => dispatch({ type: 'dismiss', id }), []);
  const hold = useCallback((held: boolean) => dispatch({ type: 'hold', held }), []);
  return { items: state.items, show, dismiss, hold };
}

export function ToastProvider({ children, single = false }: { children: ReactNode; single?: boolean }) {
  const { items, show, dismiss, hold } = useToastStore(single);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <ToastRegion items={items} single={single} onDismiss={dismiss} onHold={hold} />
    </ToastContext.Provider>
  );
}

// Encima del menú inferior o de la barra de la acción: `--toast-bottom` (global.css) dice cuánto sube.
function ToastRegion({ items, ...rest }: { items: ToastItem[] } & Omit<ToastProps, 'item'>) {
  return (
    <div
      role="status"
      className="pb-safe pointer-events-none fixed inset-x-0 bottom-[var(--toast-bottom,5rem)] z-40 flex flex-col items-center gap-2 px-4 md:bottom-6"
    >
      {items.map((item) => (
        <Toast key={item.id} item={item} {...rest} />
      ))}
    </div>
  );
}

const SHOWN_MS = 6000;
const ARM_MS = 500;

function usePause(id: number, onDismiss: (id: number) => void, onHold: (held: boolean) => void, single: boolean) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const timer = setTimeout(() => onDismiss(id), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [paused, id, onDismiss]);
  useEffect(() => {
    if (single) onHold(paused);
  }, [single, paused, onHold]);
  return {
    onPointerEnter: () => setPaused(true),
    onPointerLeave: () => setPaused(false),
    onFocus: () => setPaused(true),
    onBlur: () => setPaused(false),
  };
}

// Con `single`, el botón no acepta toques hasta pasados 500 ms desde que aparece.
function useArmed(single: boolean): boolean {
  const [armed, setArmed] = useState(!single);
  useEffect(() => {
    if (!single) return;
    const timer = setTimeout(() => setArmed(true), ARM_MS);
    return () => clearTimeout(timer);
  }, [single]);
  return armed;
}

interface ToastProps {
  single: boolean;
  onDismiss: (id: number) => void;
  onHold: (held: boolean) => void;
}

function Toast({ item, single, onDismiss, onHold }: ToastProps & { item: ToastItem }) {
  const pause = usePause(item.id, onDismiss, onHold, single);
  const armed = useArmed(single);
  return (
    <div
      {...pause}
      data-tone={item.tone}
      className="bg-text shadow-popover pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl py-2 pr-2 pl-4 text-white"
    >
      <Icon name={item.tone === 'warning' ? 'alert' : 'check'} className="size-5 shrink-0" />
      <p className="min-w-0 flex-1 font-medium">{item.text}</p>
      {item.actionLabel && <ToastButton item={item} armed={armed} onDismiss={onDismiss} />}
    </div>
  );
}

interface ToastButtonProps {
  item: ToastItem;
  armed: boolean;
  onDismiss: (id: number) => void;
}

function ToastButton({ item, armed, onDismiss }: ToastButtonProps) {
  const run = () => {
    // `aria-disabled` y no `disabled`: un botón deshabilitado pierde el foco y el lector de pantalla lo saltea.
    if (!armed) return;
    item.onAction?.();
    onDismiss(item.id);
  };
  return (
    <button
      type="button"
      onClick={run}
      aria-disabled={armed ? undefined : true}
      className="text-brand-light min-h-12 rounded-xl px-3 font-bold hover:bg-white/10"
    >
      {item.actionLabel}
    </button>
  );
}
