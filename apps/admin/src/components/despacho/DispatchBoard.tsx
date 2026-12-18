import { useRef, type RefObject } from 'react';
import {
  CLEAR_FILTERS,
  cardsOf,
  COLUMNS,
  DISPATCH_TEXT,
  emptyColumn,
  isTerminalReady,
  matchElsewhere,
  NO_RESULTS,
  offlineText,
  ordersSearchHref,
  ORDERS_OPEN_HREF,
  SEARCH_ALL,
  type ColumnDef,
} from '../../lib/dispatch';
import type { IconName } from '../../lib/icons';
import { Alert, ErrorBanner } from '../ui/alert';
import { Button, buttonVariants } from '../ui/button';
import { EmptyState } from '../ui/empty';
import { ToastProvider } from '../ui/toast';
import AlertStrip from './AlertStrip';
import DispatchCard from './DispatchCard';
import DispatchColumn from './DispatchColumn';
import DispatchFilters from './DispatchFilters';
import DispatchTabs from './DispatchTabs';
import TerminalGroup from './TerminalGroup';
import { useBoardModel, type BoardModel } from './useBoardModel';
import { isInert, usePhone, useInitialPosition, useSettled, useSnapSync } from './usePager';
import { usePlaces } from './usePlaces';

// El tablero «Despacho» (D8, D9, D10): tres columnas con un paso por tarjeta; en el teléfono, una a la vez.

interface ColumnProps {
  model: BoardModel;
  def: ColumnDef;
  phone?: boolean; // una columna a la vez: solo así hay a dónde ir desde una columna vacía
}

const SIDE = 'px-3 lg:px-0';

function CardList({ model, def }: ColumnProps) {
  const cards = cardsOf(model.visible, def.key);
  const locked = model.dispatch.locked.has(def.key);
  if (cards.length === 0) return null;
  return (
    <ul className="flex flex-col gap-3">
      {cards.map((item) => (
        <li key={item.id}>
          <DispatchCard
            item={item}
            now={model.now}
            flying={model.step.flying.has(item.id)}
            failure={model.step.failed[item.id] ?? null}
            locked={locked}
            onStep={model.onStep}
          />
        </li>
      ))}
    </ul>
  );
}

// Una columna sin pedidos: o hay resultados en otra (si se está filtrando), o dice qué sigue. Con las tres
// columnas a la vista (computador) el botón no lleva a ningún lado, así que solo se ve en el teléfono, y la
// flecha también: sin botón, una flecha parece un botón que no responde.
function emptyIcon(phone: boolean, go: boolean, elsewhere: boolean): IconName {
  if (phone && go) return 'right';
  return elsewhere ? 'search' : 'check';
}

function ColumnEmpty({ model, def, phone = false }: ColumnProps) {
  const filtering = model.view.modes.length > 0 || model.view.q.trim() !== '' || model.attention;
  const elsewhere = filtering ? matchElsewhere(def.key, model.counts) : null;
  const empty = emptyColumn(def.key, model.counts, model.items.length);
  const go = elsewhere ? { column: elsewhere.column, label: elsewhere.label } : empty.go;
  return (
    <EmptyState title={elsewhere?.text ?? empty.title} icon={emptyIcon(phone, Boolean(go), Boolean(elsewhere))}>
      {go && (
        <Button variant="secondary" className="lg:hidden" onClick={() => model.go(go.column)}>
          {go.label}
        </Button>
      )}
    </EmptyState>
  );
}

function ColumnBody({ model, def, phone }: ColumnProps) {
  if (model.counts[def.key] === 0) return <ColumnEmpty model={model} def={def} phone={phone} />;
  return (
    <>
      <CardList model={model} def={def} />
      {def.key === 'listos' && (
        <TerminalGroup
          items={model.visible.filter(isTerminalReady)}
          unchecked={model.unchecked}
          flying={model.step.flying}
          failed={model.step.failed}
          onToggle={model.toggleUnchecked}
          onSend={model.step.sendBatch}
        />
      )}
    </>
  );
}

const PAGER_STYLE =
  'relative flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden [scrollbar-width:none] ' +
  'lg:grid lg:snap-none lg:grid-cols-3 lg:items-start lg:gap-5 lg:overflow-visible';

function Pager({ model, restored }: { model: BoardModel; restored: RefObject<boolean> }) {
  const pager = useRef<HTMLDivElement>(null);
  const phone = usePhone();
  const settled = useSettled(pager);
  useInitialPosition(pager, phone, model.started, model.active);
  useSnapSync(pager, phone, settled, model.active, model.chooseColumn);
  usePlaces(pager, true, restored);
  return (
    <div ref={pager} className={PAGER_STYLE}>
      {COLUMNS.map((def) => (
        <DispatchColumn
          key={def.key}
          def={def}
          count={model.counts[def.key]}
          inert={isInert(phone, settled, def.key, model.active)}
        >
          <ColumnBody model={model} def={def} phone={phone} />
        </DispatchColumn>
      ))}
    </div>
  );
}

function NoResults({ model }: { model: BoardModel }) {
  const q = model.view.q.trim();
  return (
    <div className={SIDE}>
      <EmptyState title={NO_RESULTS} icon="search">
        <div className="flex flex-col items-center gap-2">
          <Button variant="secondary" onClick={model.clearFilters}>
            {CLEAR_FILTERS}
          </Button>
          {q && (
            <a href={ordersSearchHref(q)} className={buttonVariants({ variant: 'ghost' })}>
              {SEARCH_ALL}
            </a>
          )}
        </div>
      </EmptyState>
    </div>
  );
}

function Body({ model, restored }: { model: BoardModel; restored: RefObject<boolean> }) {
  const empty = emptyColumn(model.active, model.counts, model.items.length);
  if (empty.kind === 'none') {
    return (
      <div className={SIDE}>
        <EmptyState title={empty.title} />
      </div>
    );
  }
  return empty.kind === 'no-results' ? <NoResults model={model} /> : <Pager model={model} restored={restored} />;
}

// «Sin conexión. Datos de las HH:MM» y el aviso de que hay más de 300 pedidos.
function Notices({ model }: { model: BoardModel }) {
  const state = model.dispatch.state;
  if (!state) return null;
  return (
    <>
      {model.dispatch.offline && (
        <p role="status" className={`${SIDE} text-warning font-semibold`}>
          {offlineText(state.reading.serverNow)}
        </p>
      )}
      {state.truncated && (
        <div className={SIDE}>
          <Alert tone="warning">
            <span>{DISPATCH_TEXT.truncated}</span>{' '}
            <a href={ORDERS_OPEN_HREF} className="font-bold underline underline-offset-4">
              {DISPATCH_TEXT.truncatedLink}
            </a>
          </Alert>
        </div>
      )}
    </>
  );
}

function BoardContent({ model }: { model: BoardModel }) {
  const restored = useRef(false);
  const state = model.dispatch.state;
  if (!state) return null;
  const shown = emptyColumn(model.active, model.counts, model.items.length).kind === 'column';
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 pt-2 lg:gap-4 lg:pt-0">
      <DispatchFilters
        q={model.view.q}
        modes={model.view.modes}
        counts={model.modeCounts}
        deliveredToday={state.deliveredToday}
        onQ={model.setQ}
        onModes={model.setModes}
      />
      <AlertStrip count={model.attentionTotal} active={model.attention} onToggle={model.toggleAttention} />
      <Notices model={model} />
      {shown && <DispatchTabs active={model.active} counts={model.counts} onSelect={model.chooseColumn} />}
      <Body model={model} restored={restored} />
    </div>
  );
}

function BoardScreen({ initialSearch }: { initialSearch: string }) {
  const model = useBoardModel(initialSearch);
  const { status } = model.dispatch;
  if (status === 'loading') {
    return (
      <p role="status" className={`${SIDE} text-muted`}>
        Cargando…
      </p>
    );
  }
  if (status === 'failed') return <LoadFailed model={model} />;
  return <BoardContent model={model} />;
}

function LoadFailed({ model }: { model: BoardModel }) {
  return (
    <div className={`${SIDE} flex flex-col items-start gap-3`}>
      <ErrorBanner>{DISPATCH_TEXT.loadFailed}</ErrorBanner>
      <Button variant="secondary" onClick={() => void model.dispatch.reload()}>
        {DISPATCH_TEXT.retry}
      </Button>
    </div>
  );
}

export default function DispatchBoard({ initialSearch }: { initialSearch: string }) {
  return (
    <ToastProvider single>
      <BoardScreen initialSearch={initialSearch} />
    </ToastProvider>
  );
}
