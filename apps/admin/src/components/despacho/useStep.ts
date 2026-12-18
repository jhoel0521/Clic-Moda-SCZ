import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AdvanceRoute } from '../../lib/delivery-steps';
import type { DispatchItem } from '../../lib/dispatch';
import type { ReadGate } from './read-gate';
import {
  pruneFailures,
  runBatch,
  runStep,
  runUndo,
  runUndoMany,
  type Failure,
  type Show,
  type StepCtx,
  type UndoEntry,
} from './step-actions';
import type { Dispatch } from './useDispatch';

// Marcar un paso desde el tablero (D10): una petición por pedido, la tarjeta no se adelanta a la respuesta, corte a
// los 10 s con «Reintentar», «Deshacer» con la hora que devolvió la API y el grupo de terminal tras otro.

export interface StepDeps {
  dispatch: Dispatch;
  say: Show;
  // Una tarjeta sale de su columna: mueve el foco a la siguiente y después empiezan los 500 ms.
  leave: (item: DispatchItem) => void;
}

const without = (failed: Record<string, Failure>, id: string): Record<string, Failure> =>
  Object.fromEntries(Object.entries(failed).filter(([other]) => other !== id));

// Los pedidos que quedaron con un aviso: se anotan, se quitan al reintentar y se podan con cada lectura.
function useFailures() {
  const [failed, setFailed] = useState<Record<string, Failure>>({});
  const clear = useCallback((id: string) => setFailed((current) => without(current, id)), []);
  const fail = useCallback(
    (id: string, failure: Failure) => setFailed((current) => ({ ...current, [id]: failure })),
    []
  );
  const prune = useCallback(
    (items: readonly DispatchItem[]) => setFailed((current) => pruneFailures(current, items)),
    []
  );
  return { failed, clear, fail, prune };
}

// Los pedidos con una petición en vuelo: una por pedido, y la lectura espera mientras haya alguna.
function useFlying(gate: ReadGate, clear: (id: string) => void) {
  const inFlight = useRef(new Set<string>());
  const [flying, setFlying] = useState<ReadonlySet<string>>(new Set());
  const claim = useCallback(
    (id: string): boolean => {
      if (inFlight.current.has(id)) return false;
      inFlight.current.add(id);
      gate.hold();
      setFlying(new Set(inFlight.current));
      clear(id);
      return true;
    },
    [gate, clear]
  );
  const release = useCallback(
    (id: string) => {
      inFlight.current.delete(id);
      setFlying(new Set(inFlight.current));
      gate.free();
    },
    [gate]
  );
  return { flying, claim, release };
}

function useMarks(gate: ReadGate) {
  const { failed, clear, fail, prune } = useFailures();
  const { flying, claim, release } = useFlying(gate, clear);
  return { flying, failed, claim, release, fail, prune };
}

type Marks = ReturnType<typeof useMarks>;

// El contexto de las funciones de `step-actions`: estable, y lee siempre lo último que llegó por `deps`.
function useCtx(deps: StepDeps, { claim, release, fail }: Marks): StepCtx {
  const latest = useRef(deps);
  useEffect(() => {
    latest.current = deps;
  });
  const gate = deps.dispatch.gate;
  return useMemo<StepCtx>(
    () => ({
      gate,
      state: () => latest.current.dispatch.stateRef.current,
      update: (change) => latest.current.dispatch.update(change),
      reload: () => latest.current.dispatch.reload(),
      say: (text, action, options) => latest.current.say(text, action, options),
      leave: (item) => latest.current.leave(item),
      claim,
      release,
      fail,
    }),
    [gate, claim, release, fail]
  );
}

export function useStep(deps: StepDeps) {
  const marks = useMarks(deps.dispatch.gate);
  const ctx = useCtx(deps, marks);
  const items = deps.dispatch.state?.items;
  const { prune } = marks;
  useEffect(() => {
    if (items) prune(items);
  }, [items, prune]);
  const run = useCallback((item: DispatchItem, route: AdvanceRoute) => void runStep(ctx, item, route), [ctx]);
  const sendBatch = useCallback((batch: readonly DispatchItem[]) => void runBatch(ctx, batch), [ctx]);
  const undo = useCallback((entry: UndoEntry) => void runUndo(ctx, entry), [ctx]);
  const undoMany = useCallback((entries: readonly UndoEntry[]) => void runUndoMany(ctx, entries), [ctx]);
  return { flying: marks.flying, failed: marks.failed, run, sendBatch, undo, undoMany };
}
