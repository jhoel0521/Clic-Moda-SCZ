import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { api } from '../../lib/client-api';
import type { ColumnKey, DispatchBoard } from '../../lib/dispatch';
import { usePolling } from '../../lib/polling';
import { errorMessage } from '../../lib/types';
import { applyReading, changedColumns, resortBoard, type BoardState, type Sort } from './board-state';
import { ReadGate } from './read-gate';
import { TouchGate } from './touch-gate';

// Las lecturas del tablero (D10): cada 15 s con la pestaña visible, sin aplicarse con un toque en curso ni con un
// paso guardándose, descartando la que empezó antes del último paso guardado, y sin mover las tarjetas de lugar
// salvo en los momentos de «Cards keep their place while the board refreshes».

export const POLL_MS = 15_000;
export const IDLE_SORT_MS = 120_000; // sin tocar, escribir ni desplazarse: la próxima lectura ordena
export const READ_TIMEOUT_MS = 10_000; // corte de cada lectura
export const LOCK_MS = 500; // lo que una columna ignora los toques cuando sus tarjetas cambian

export type BoardStatus = 'loading' | 'ready' | 'failed';

type Update = (change: (state: BoardState) => BoardState) => void;

export interface Dispatch {
  state: BoardState | null;
  stateRef: RefObject<BoardState | null>;
  status: BoardStatus;
  error: string | null; // la primera lectura falló y no hay datos
  offline: boolean; // una lectura falló y se muestran datos de antes
  reload: () => Promise<DispatchBoard | null>;
  update: Update;
  resort: () => void;
  locked: ReadonlySet<ColumnKey>;
  lock: (column: ColumnKey) => void;
  isLocked: (column: ColumnKey) => boolean;
  gate: ReadGate;
}

// ---------------------------------------------------------------------------------------------------------
// Lo que se muestra: el estado va también en una referencia para que los manejadores lean siempre el último

function useStore() {
  const [state, setState] = useState<BoardState | null>(null);
  const ref = useRef<BoardState | null>(null);
  const commit = useCallback((next: BoardState) => {
    ref.current = next;
    setState(next);
  }, []);
  const update = useCallback<Update>(
    (change) => {
      if (ref.current) commit(change(ref.current));
    },
    [commit]
  );
  return { state, ref, commit, update };
}

// ---------------------------------------------------------------------------------------------------------
// Las columnas que ignoran toques 500 ms

function useColumnLocks() {
  const ref = useRef(new Set<ColumnKey>());
  const timers = useRef(new Map<ColumnKey, ReturnType<typeof setTimeout>>());
  const [locked, setLocked] = useState<ReadonlySet<ColumnKey>>(new Set());
  const lock = useCallback((column: ColumnKey) => {
    clearTimeout(timers.current.get(column));
    ref.current.add(column);
    setLocked(new Set(ref.current));
    timers.current.set(
      column,
      setTimeout(() => {
        ref.current.delete(column);
        setLocked(new Set(ref.current));
      }, LOCK_MS)
    );
  }, []);
  const isLocked = useCallback((column: ColumnKey) => ref.current.has(column), []);
  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((timer) => clearTimeout(timer));
  }, []);
  return { locked, lock, isLocked };
}

// ---------------------------------------------------------------------------------------------------------
// El toque en curso y el reposo

type Pair = [string, EventListener];

function listen(target: Document, pairs: Pair[]): () => void {
  for (const [name, handler] of pairs) target.addEventListener(name, handler, { capture: true, passive: true });
  return () => {
    for (const [name, handler] of pairs) target.removeEventListener(name, handler, true);
  };
}

const PRESS = ['touchstart', 'pointerdown'];
const RELEASE = ['touchend', 'touchcancel', 'pointerup', 'pointercancel'];

// Los oyentes que avisan a `touch` si hay un dedo, un desplazamiento o nada, y a `activity` cuándo alguien hizo algo.
function touchListeners(touch: TouchGate, activity: RefObject<number>): Pair[] {
  const mark = () => {
    activity.current = Date.now();
  };
  const act = (action: () => void) => () => {
    mark();
    action();
  };
  const hide = () => {
    if (document.visibilityState !== 'visible') touch.leave();
  };
  return [
    ...PRESS.map((name): Pair => [name, act(() => touch.press())]),
    ...RELEASE.map((name): Pair => [name, () => touch.release()]),
    ['scroll', act(() => touch.scrolled())],
    ['keydown', mark],
    ['input', mark],
    ['visibilitychange', hide],
  ];
}

function useTouchEvents(touch: TouchGate, activity: RefObject<number>) {
  useEffect(() => listen(document, touchListeners(touch, activity)), [touch, activity]);
}

// ---------------------------------------------------------------------------------------------------------
// La lectura

interface Held {
  board: DispatchBoard;
  readAt: number;
  started: number;
  urgent: boolean; // pide el orden por urgencia aunque haya movimiento
}

interface Parts {
  gate: ReadGate;
  touch: TouchGate;
  stateRef: RefObject<BoardState | null>;
  commit: (next: BoardState) => void;
  lock: (column: ColumnKey) => void;
  activity: RefObject<number>;
}

// Cada lectura se corta a los 10 s, como los pasos: una lectura colgada no deja una tarjeta en «Guardando…».
async function readBoard(): Promise<DispatchBoard> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), READ_TIMEOUT_MS);
  try {
    return await api<DispatchBoard>('GET', 'orders/dispatch', undefined, undefined, controller.signal);
  } finally {
    window.clearTimeout(timer);
  }
}

// Si falló la lectura: con datos de antes se avisa «sin conexión»; sin datos, es un fallo de carga.
function useReadFlags() {
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const succeed = useCallback(() => {
    setOffline(false);
    setError(null);
  }, []);
  const failed = useCallback((message: string, hasData: boolean) => {
    if (hasData) setOffline(true);
    else setError(message);
  }, []);
  return { error, offline, succeed, failed };
}

// Aplica una lectura: elige el orden, avisa a la puerta cuál fue la última aplicada y bloquea lo que cambió.
function useShow({ gate, stateRef, commit, lock, activity }: Parts, urgent: RefObject<boolean>, succeed: () => void) {
  return useCallback(
    (read: Held) => {
      const previous = stateRef.current;
      const idle = Date.now() - activity.current >= IDLE_SORT_MS;
      const sort: Sort = !previous || read.urgent || idle ? 'urgency' : 'keep';
      const next = applyReading(previous, read.board, read.readAt, sort);
      commit(next);
      gate.applied(read.started);
      if (read.urgent) urgent.current = false;
      if (previous) changedColumns(previous.items, next.items).forEach(lock);
      succeed();
    },
    [gate, stateRef, commit, lock, activity, urgent, succeed]
  );
}

// Aplica la lectura retenida si ya se puede; si quedó vieja (un paso guardado o una más nueva aplicada), la descarta.
function useFlush({ gate, touch }: Parts, held: RefObject<Held | null>, show: (read: Held) => void) {
  return useCallback(() => {
    const read = held.current;
    if (!read) return;
    if (gate.isStale(read.started)) held.current = null;
    else if (!gate.busy && !touch.busy) {
      held.current = null;
      show(read);
    }
  }, [gate, touch, held, show]);
}

function useReader(parts: Parts) {
  const { gate, touch, stateRef } = parts;
  const held = useRef<Held | null>(null);
  const urgent = useRef(true); // la primera lectura toma el orden del servidor, y la de volver a la pestaña
  const { error, offline, succeed, failed } = useReadFlags();
  const flush = useFlush(parts, held, useShow(parts, urgent, succeed));
  const reload = useCallback(async (): Promise<DispatchBoard | null> => {
    const started = gate.begin();
    try {
      const board = await readBoard();
      // Una lectura que llega tarde no pisa a una más nueva que sigue retenida.
      if (!held.current || held.current.started < started) {
        held.current = { board, readAt: Date.now(), started, urgent: urgent.current };
      }
      flush();
      return board;
    } catch (failure) {
      failed(errorMessage(failure), stateRef.current !== null);
      return null;
    }
  }, [gate, stateRef, flush, failed]);
  useReaderEvents(gate, touch, flush, urgent);
  return { reload, error, offline };
}

// Lo que retiene a una lectura avisa cuando se libera; al volver a ver la pestaña, la próxima lectura ordena.
function useReaderEvents(gate: ReadGate, touch: TouchGate, flush: () => void, urgent: RefObject<boolean>) {
  useEffect(() => {
    gate.onFree = flush;
    touch.onFree = flush;
    const back = () => {
      if (document.visibilityState === 'visible') urgent.current = true;
    };
    document.addEventListener('visibilitychange', back);
    return () => {
      document.removeEventListener('visibilitychange', back);
      gate.onFree = null;
      touch.dispose();
    };
  }, [gate, touch, flush, urgent]);
}

// ---------------------------------------------------------------------------------------------------------

const statusOf = (state: BoardState | null, error: string | null): BoardStatus => {
  if (state) return 'ready';
  return error ? 'failed' : 'loading';
};

export function useDispatch(): Dispatch {
  const [gate] = useState(() => new ReadGate());
  const [touch] = useState(() => new TouchGate());
  const activity = useRef(Date.now());
  const { state, ref: stateRef, commit, update } = useStore();
  const { locked, lock, isLocked } = useColumnLocks();
  useTouchEvents(touch, activity);
  const { reload, error, offline } = useReader({ gate, touch, stateRef, commit, lock, activity });
  useEffect(() => {
    void reload();
  }, [reload]);
  usePolling(() => void reload(), POLL_MS);
  const resort = useCallback(() => {
    const before = stateRef.current?.items;
    update(resortBoard);
    const after = stateRef.current?.items;
    if (before && after) changedColumns(before, after).forEach(lock); // solo bloquea lo que cambió de lugar
  }, [update, stateRef, lock]);
  const status = statusOf(state, error);
  return { state, stateRef, status, error, offline, reload, update, resort, locked, lock, isLocked, gate };
}
