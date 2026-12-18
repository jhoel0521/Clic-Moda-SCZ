import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AdvanceRoute } from '../../lib/delivery-steps';
import {
  attentionCount,
  columnCounts,
  columnOf,
  isTerminalReady,
  modeCounts,
  serverTime,
  visibleItems,
  type BoardView,
  type ColumnKey,
  type DispatchItem,
  type ModeKey,
} from '../../lib/dispatch';
import { useToast } from '../ui/toast';
import { moveFocusAfter } from './board-dom';
import { revealColumn } from './DispatchTabs';
import { useBoardView, useActiveColumn } from './useBoardView';
import { useDispatch, type Dispatch } from './useDispatch';
import { useStep } from './useStep';

// Todo lo que el tablero calcula con lo leído y lo elegido: lo que se ve, las cantidades, la columna activa y lo que
// hace cada control. Los componentes solo lo pintan.

const NONE: DispatchItem[] = [];

function useDerived(items: DispatchItem[], view: BoardView, attention: boolean) {
  const { modes, q } = view;
  return useMemo(() => {
    const visible = visibleItems(items, { modes, q, attention });
    return {
      visible,
      counts: columnCounts(visible),
      modeCounts: modeCounts(items, { q, attention }),
      attentionTotal: attentionCount(items, { modes, q }),
    };
  }, [items, modes, q, attention]);
}

// Las casillas del grupo de terminal guardan los desmarcados: un pedido nuevo entra marcado.
function useUnchecked(items: DispatchItem[]) {
  const [unchecked, setUnchecked] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const ready = new Set(items.filter(isTerminalReady).map((item) => item.id));
    setUnchecked((current) => {
      const kept = [...current].filter((id) => ready.has(id));
      return kept.length === current.size ? current : new Set(kept);
    });
  }, [items]);
  const toggle = useCallback((id: string) => {
    setUnchecked((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);
  return { unchecked, toggle };
}

// Cuando una tarjeta sale: el foco pasa a la siguiente y después empiezan los 500 ms en que su columna no acepta
// otro paso. El grupo de terminal no bloquea nada: sus filas se envían una tras otra.
function useLeave(dispatch: Dispatch, visible: DispatchItem[]) {
  const latest = useRef(visible);
  useEffect(() => {
    latest.current = visible;
  });
  const { lock } = dispatch;
  return useCallback(
    (item: DispatchItem) => {
      moveFocusAfter(latest.current, item);
      if (!isTerminalReady(item)) lock(columnOf(item));
    },
    [lock]
  );
}

type SetView = (change: (view: BoardView) => BoardView) => void;

interface ActionsInput {
  dispatch: Dispatch;
  run: (item: DispatchItem, route: AdvanceRoute) => void;
  setView: SetView;
  setAttention: (change: (current: boolean) => boolean) => void;
}

interface FilterInput {
  setView: SetView;
  setAttention: (change: (current: boolean) => boolean) => void;
  resort: () => void;
}

// Cambiar de filtro o tocar la franja vuelve al orden por urgencia (D10).
function useFilterActions({ setView, setAttention, resort }: FilterInput) {
  const setQ = useCallback((q: string) => setView((view) => ({ ...view, q })), [setView]);
  const setModes = useCallback(
    (modes: ModeKey[]) => {
      setView((view) => ({ ...view, modes }));
      resort();
    },
    [setView, resort]
  );
  const toggleAttention = useCallback(() => {
    setAttention((current) => !current);
    resort();
  }, [setAttention, resort]);
  const clearFilters = useCallback(() => {
    setView((view) => ({ ...view, modes: [], q: '' }));
    setAttention(() => false);
    resort();
  }, [setView, setAttention, resort]);
  return { setQ, setModes, toggleAttention, clearFilters };
}

// Cambiar de columna también vuelve al orden por urgencia; `go` además lleva el foco al título de la columna.
function useColumnActions(setView: SetView, resort: () => void) {
  const chooseColumn = useCallback(
    (column: ColumnKey) => {
      setView((view) => ({ ...view, column }));
      resort();
    },
    [setView, resort]
  );
  const go = useCallback(
    (column: ColumnKey) => {
      revealColumn(column);
      chooseColumn(column);
    },
    [chooseColumn]
  );
  return { chooseColumn, go };
}

function useActions({ dispatch, run, setView, setAttention }: ActionsInput) {
  const { resort, isLocked } = dispatch;
  const filters = useFilterActions({ setView, setAttention, resort });
  const columns = useColumnActions(setView, resort);
  // La columna que acaba de cambiar ignora los toques: el botón que se ve ya no es el que se tocó.
  const onStep = useCallback(
    (item: DispatchItem, route: AdvanceRoute) => {
      if (!isLocked(columnOf(item))) run(item, route);
    },
    [isLocked, run]
  );
  return { ...filters, ...columns, onStep };
}

// Lo leído y lo elegido: la lectura, la vista, los avisos y lo que se ve con eso.
function useBoardSource(initialSearch: string) {
  const dispatch = useDispatch();
  const { view, setView } = useBoardView(initialSearch);
  const [attention, setAttention] = useState(false);
  const items = dispatch.state?.items ?? NONE;
  const derived = useDerived(items, view, attention);
  useEffect(() => {
    if (attention && derived.attentionTotal === 0) setAttention(false);
  }, [attention, derived.attentionTotal]);
  const { active, started } = useActiveColumn(view.column, dispatch.status === 'ready', derived.counts);
  const reading = dispatch.state?.reading;
  const now = reading ? serverTime(reading, Date.now()) : 0;
  return { dispatch, view, setView, attention, setAttention, items, derived, active, started, now };
}

export function useBoardModel(initialSearch: string) {
  const say = useToast();
  const source = useBoardSource(initialSearch);
  const { dispatch, setView, setAttention, items, derived } = source;
  const leave = useLeave(dispatch, derived.visible);
  const step = useStep({ dispatch, say, leave });
  const { unchecked, toggle: toggleUnchecked } = useUnchecked(items);
  const actions = useActions({ dispatch, run: step.run, setView, setAttention });
  return { ...source, ...derived, ...actions, step, unchecked, toggleUnchecked };
}

export type BoardModel = ReturnType<typeof useBoardModel>;
