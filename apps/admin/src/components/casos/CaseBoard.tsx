import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { COLUMN_ORDER, COLUMN_SHORT, COLUMN_TEXT, type CaseColumn } from '../../lib/chats';
import {
  CASES_EMPTY,
  groupCards,
  isUnclaimedTooLong,
  offlineLabel,
  takenAnnouncement,
  unclaimedCountText,
  type CaseCard as Card,
  type CaseList,
} from '../../lib/cases';
import { api } from '../../lib/client-api';
import { usePolling } from '../../lib/polling';
import { errorMessage } from '../../lib/types';
import AgentStatus from '../agente/AgentStatus';
import AgentSwitch from '../agente/AgentSwitch';
import CaseCard from './CaseCard';
import CaseDetail from './CaseDetail';
import Icon from '../comunes/Icon';
import SoundToggle from '../comunes/SoundToggle';
import { PaymentDialog, useConfirmPayment } from '../pedidos/useConfirmPayment';
import { Button } from '../ui/button';
import { Card as Panel } from '../ui/card';
import { EmptyState } from '../ui/empty';
import { ErrorBanner } from '../ui/alert';

const POLL_MS = 3000;

interface Props {
  canConfirm: boolean;
  viewerId: string;
}

// Pide los casos cada 3 s con la pestaña visible. Un sondeo fallido deja lo último y lo dice; el siguiente reintenta.
function useBoard() {
  const [data, setData] = useState<CaseList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const load = useCallback(async () => {
    try {
      setData(await api<CaseList>('GET', 'cases'));
      setError(null);
      setOffline(false);
    } catch (failure) {
      setError(errorMessage(failure));
      setOffline(true);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  usePolling(() => void load(), POLL_MS);
  return { data, error, offline, load };
}

type Board = ReturnType<typeof useBoard>;

// Tomar un caso: el botón queda desactivado mientras espera y se anuncia quién lo tenía.
function useTake(board: Board, viewerId: string, say: (text: string) => void) {
  const [busy, setBusy] = useState<string[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const take = async (card: Card): Promise<void> => {
    setBusy((ids) => [...ids, card.conversationId]);
    setFailure(null);
    try {
      await api<Card>('POST', `cases/${card.conversationId}/take`);
      const other = card.takenBy && card.takenBy.id !== viewerId ? card.takenBy.name : null;
      say(takenAnnouncement(other));
      await board.load();
    } catch (problem) {
      setFailure(errorMessage(problem));
    } finally {
      setBusy((ids) => ids.filter((id) => id !== card.conversationId));
    }
  };
  return { busy, failure, take };
}

// Flecha derecha o izquierda: pasa a la pestaña vecina y le lleva el foco.
function moveTab(event: KeyboardEvent<HTMLButtonElement>, index: number, onTab: (c: CaseColumn) => void): void {
  const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
  const next = COLUMN_ORDER[(index + step + COLUMN_ORDER.length) % COLUMN_ORDER.length];
  if (!step || !next) return;
  onTab(next);
  const tabs = event.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="tab"]');
  tabs?.[COLUMN_ORDER.indexOf(next)]?.focus();
}

interface TabsProps {
  tab: CaseColumn;
  counts: CaseList['counts'];
  // Casos que llevan 5 minutos o más sin tomar: «Esperan» lo marca con icono y texto, no con color.
  late: number;
  onTab: (c: CaseColumn) => void;
}

function LateMark({ late }: { late: number }) {
  return (
    <>
      <Icon name="alert" className="size-4 shrink-0" />
      <span className="sr-only">{`, ${late === 1 ? '1 sin tomar hace más de 5 minutos' : `${late} sin tomar hace más de 5 minutos`}`}</span>
    </>
  );
}

function Tabs({ tab, counts, late, onTab }: TabsProps) {
  return (
    <div role="tablist" aria-label="Columnas del tablero" className="grid grid-cols-3 gap-2 lg:hidden">
      {COLUMN_ORDER.map((column, index) => (
        <button
          key={column}
          type="button"
          role="tab"
          id={`tab-${column}`}
          aria-selected={tab === column}
          aria-controls={`panel-${column}`}
          tabIndex={tab === column ? 0 : -1}
          onKeyDown={(event) => moveTab(event, index, onTab)}
          onClick={() => onTab(column)}
          className="border-border bg-surface aria-selected:bg-tint aria-selected:text-action aria-selected:border-action inline-flex min-h-12 items-center justify-center gap-1 rounded-xl border px-2 text-sm font-semibold"
        >
          {column === 'WAITING_PERSON' && late > 0 && <LateMark late={late} />}
          {`${COLUMN_SHORT[column]} ${counts[column]}`}
        </button>
      ))}
    </div>
  );
}

interface ColumnProps {
  column: CaseColumn;
  active: boolean;
  total: number;
  cards: Card[];
  render: (card: Card) => ReactNode;
}

function Column({ column, active, total, cards, render }: ColumnProps) {
  return (
    <section
      role="tabpanel"
      id={`panel-${column}`}
      aria-labelledby={`tab-${column}`}
      className={`${active ? 'flex' : 'hidden'} min-w-0 flex-col gap-3 lg:flex`}
    >
      <h2 className="text-lg font-bold">{COLUMN_TEXT[column]}</h2>
      {cards.length === 0 && <EmptyState title={CASES_EMPTY[column]} />}
      {cards.length > 0 && (
        <ul className="flex flex-col gap-3">
          {cards.map((card) => (
            <li key={card.conversationId}>{render(card)}</li>
          ))}
        </ul>
      )}
      {total > cards.length && cards.length > 0 && (
        <p className="text-muted text-sm">{`Se muestran ${cards.length} de ${total}`}</p>
      )}
    </section>
  );
}

function Status({ board }: { board: Board }) {
  if (board.data) return null;
  if (!board.error) return <p className="text-muted">Cargando…</p>;
  return (
    <>
      <ErrorBanner>{board.error}</ErrorBanner>
      <Button variant="secondary" onClick={() => void board.load()}>
        Reintentar
      </Button>
    </>
  );
}

function Offline({ board }: { board: Board }) {
  if (!board.offline || !board.data) return null;
  return (
    <p role="status" className="text-warning flex items-center gap-2 font-semibold">
      <Icon name="alert" className="size-5 shrink-0" />
      {offlineLabel(board.data.serverNow)}
    </p>
  );
}

// Lee `?caso=` al abrir la pantalla y lo mantiene en la dirección sin recargar.
function useCaseParam() {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    setId(new URLSearchParams(window.location.search).get('caso'));
  }, []);
  const open = (next: string | null) => {
    setId(next);
    const search = next ? `?caso=${next}` : '';
    window.history.replaceState(null, '', `${window.location.pathname}${search}`);
  };
  return { id, open };
}

// El interruptor y el estado del agente y el sonido de avisos. En el teléfono van después de las columnas, para que
// lo primero en pantalla sea la lista de «Esperan»; desde 1024 px quedan arriba.
function AgentBlock() {
  return (
    <div className="flex flex-col gap-5 max-lg:order-last">
      <AgentSwitch />
      <AgentStatus />
      <Panel className="p-4">
        <SoundToggle />
      </Panel>
    </div>
  );
}

interface HeaderProps {
  notice: string;
  cards: Card[];
  failure: string | null;
}

// Los avisos del tablero (regiones vivas). Lo que se acaba de decir (tomado, error) se acerca a la vista: en el
// teléfono la persona puede estar más abajo en la lista.
function Header({ notice, cards, failure }: HeaderProps) {
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (notice || failure) area.current?.scrollIntoView({ block: 'nearest' });
  }, [notice, failure]);
  return (
    <div ref={area} className="flex scroll-mt-20 flex-col gap-3">
      <p role="status" aria-live="polite" className="sr-only">
        {unclaimedCountText(cards)}
      </p>
      <p role="status" aria-live="polite" className="font-semibold empty:sr-only">
        {notice}
      </p>
      {failure && <ErrorBanner>{failure}</ErrorBanner>}
    </div>
  );
}

interface ColumnsProps {
  data: CaseList;
  render: (card: Card) => ReactNode;
}

// Pestañas en el teléfono y las cinco columnas una al lado de la otra desde 1024 px.
function Columns({ data, render }: ColumnsProps) {
  const [tab, setTab] = useState<CaseColumn>('WAITING_PERSON');
  const groups = groupCards(data.items);
  const late = data.items.filter((card) => isUnclaimedTooLong(card, data.serverNow)).length;
  return (
    <>
      <Tabs tab={tab} counts={data.counts} late={late} onTab={setTab} />
      <div className="grid gap-5 lg:grid-cols-5">
        {COLUMN_ORDER.map((column) => (
          <Column
            key={column}
            column={column}
            active={tab === column}
            total={data.counts[column]}
            cards={groups[column]}
            render={render}
          />
        ))}
      </div>
    </>
  );
}

type Take = ReturnType<typeof useTake>;
type Confirm = ReturnType<typeof useConfirmPayment>;

// Cómo se pinta cada tarjeta: sabe quién mira, si puede confirmar pagos y qué hacen sus tres botones.
function useCardRenderer(props: Props, board: ReturnType<typeof useBoard>, take: Take, confirm: Confirm) {
  const detail = useCaseParam();
  const render = (card: Card) => (
    <CaseCard
      card={card}
      serverNow={board.data?.serverNow ?? ''}
      viewerId={props.viewerId}
      canConfirm={props.canConfirm}
      busy={take.busy.includes(card.conversationId)}
      onTake={(target) => void take.take(target)}
      onConfirm={confirm.open}
      onOpen={(target) => detail.open(target.conversationId)}
    />
  );
  return { render, detail };
}

// Pantalla «Casos»: las cinco columnas (pestañas en el teléfono), con el estado del agente y el sonido de avisos.
export default function CaseBoard(props: Props) {
  const board = useBoard();
  const [notice, say] = useState('');
  const take = useTake(board, props.viewerId, say);
  const confirm = useConfirmPayment({ readAt: () => board.data?.serverNow ?? '', refresh: board.load, say });
  const { render, detail } = useCardRenderer(props, board, take, confirm);
  const reload = () => void board.load();
  return (
    <div className="flex flex-col gap-5">
      <Header notice={notice} cards={board.data?.items ?? []} failure={take.failure} />
      <AgentBlock />
      <Offline board={board} />
      <Status board={board} />
      {board.data && <Columns data={board.data} render={render} />}
      <PaymentDialog confirm={confirm} />
      {detail.id && (
        <CaseDetail key={detail.id} id={detail.id} {...props} onClose={() => detail.open(null)} onChanged={reload} />
      )}
    </div>
  );
}
