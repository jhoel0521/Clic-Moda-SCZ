import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { api } from '../../lib/client-api';
import { usePolling } from '../../lib/polling';
import {
  ATTENTION_TEXT,
  DELIVERY_FILTERS,
  deliveryKeyOf,
  GROUPS,
  lineText,
  money,
  normalizeOrder,
  orderNotice,
  photoUrl,
  STATUS_TEXT,
  timeLeft,
  webHoldText,
  type DeliveryKey,
  type GroupKey,
  type Order,
  type OrderList,
  type RawOrder,
} from '../../lib/orders';
import { MISSING_ADDRESS_ROW, modeLine } from '../../lib/delivery-steps';
import { daysSince, EMPTY_REFUNDS, sinceText, type RefundDue } from '../../lib/refunds';
import { errorMessage, type Page } from '../../lib/types';
import DeliveryStep from './DeliveryStep';
import Icon from '../comunes/Icon';
import { useListPlace } from './useListPlace';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { EmptyState } from '../ui/empty';
import { ErrorBanner } from '../ui/alert';
import { Field } from '../ui/field';

const PAGE_SIZE = 20;
const REFRESH_MS = 15_000;
const TABS: { key: GroupKey; label: string }[] = [
  { key: 'esperando', label: 'Esperando pago' },
  { key: 'atencion', label: 'Atención' },
  { key: 'devolver', label: 'Por devolver' },
  { key: 'pagados', label: 'Pagados' },
  { key: 'todos', label: 'Todos' },
];

// Lo que la persona eligió en la pantalla; vive en la URL para poder compartirlo.
interface View {
  grupo: GroupKey | null; // nulo: no eligió pestaña
  entrega: DeliveryKey | null; // nulo: «Por entregar» en «Pagados»
  q: string;
  page: number;
}

function parseView(search: string, canOperate: boolean): View {
  const params = new URLSearchParams(search);
  const grupo = params.get('grupo');
  const chosen = canOperate && grupo && Object.hasOwn(GROUPS, grupo) ? (grupo as GroupKey) : null;
  const entrega = params.get('entrega');
  const page = Math.max(1, Math.floor(Number(params.get('pagina'))) || 1);
  return { grupo: chosen, entrega: deliveryKeyOf(entrega), q: (params.get('q') ?? '').slice(0, 60), page };
}

function viewSearch(view: View): string {
  const params = new URLSearchParams();
  if (view.grupo) params.set('grupo', view.grupo);
  if (view.entrega) params.set('entrega', view.entrega);
  if (view.q) params.set('q', view.q);
  if (view.page > 1) params.set('pagina', String(view.page));
  return params.toString();
}

// Pestaña marcada: sin elegir, buscar marca «Todos»; Despacho solo ve «Pagados».
function activeTab(view: View, canOperate: boolean): GroupKey {
  if (!canOperate) return 'pagados';
  return view.grupo ?? (view.q ? 'todos' : 'esperando');
}

// El filtro de paso de «Pagados» que está en uso; nulo en otra pestaña o al buscar (la búsqueda ve todos).
function activeStep(view: View, canOperate: boolean): DeliveryKey | null {
  if (activeTab(view, canOperate) !== 'pagados' || view.q) return null;
  return view.entrega ?? 'por-entregar';
}

// Buscar sin elegir pestaña no manda `group`: la API busca en todos los pedidos que el rol puede ver.
function listQuery(view: View, canOperate: boolean): string {
  const params = new URLSearchParams({ page: String(view.page), pageSize: String(PAGE_SIZE) });
  if (!canOperate) params.set('group', 'paid');
  else if (view.grupo) params.set('group', GROUPS[view.grupo]);
  const step = activeStep(view, canOperate);
  if (step) params.set('delivery', DELIVERY_FILTERS[step]);
  if (view.q) params.set('q', view.q);
  return params.toString();
}

function useView(initialSearch: string, canOperate: boolean) {
  const [view, setView] = useState(() => parseView(initialSearch, canOperate));
  const update = (changes: Partial<View>) => {
    const next = { ...view, ...changes };
    const search = viewSearch(next);
    setView(next);
    window.history.replaceState(null, '', `${window.location.pathname}${search ? `?${search}` : ''}`);
  };
  return { view, update };
}

function newOrdersText(list: OrderList, known: Set<string> | null): string {
  if (!known || list.page !== 1) return '';
  const fresh = list.items.filter((order) => !known.has(order.id)).length;
  if (fresh === 0) return '';
  return fresh === 1 ? '1 pedido nuevo' : `${fresh} pedidos nuevos`;
}

interface ListState {
  data: OrderList | null;
  error: string | null;
  notice: string;
}

const EMPTY: ListState = { data: null, error: null, notice: '' };

// Una API anterior no manda `refundsDue` ni `serverNow`: se leen como nulos.
type RawList = Page<RawOrder> & Pick<OrderList, 'webHold'> & Partial<Pick<OrderList, 'refundsDue' | 'serverNow'>>;

// Un fallo al refrescar no cambia la pantalla: solo el de la primera carga se muestra.
async function loadList(
  query: string,
  refresh: boolean,
  known: Set<string> | null
): Promise<Partial<ListState> | null> {
  try {
    const raw = await api<RawList>('GET', `orders?${query}`);
    const data: OrderList = {
      ...raw,
      items: raw.items.map(normalizeOrder),
      refundsDue: raw.refundsDue ?? null,
      serverNow: raw.serverNow ?? null,
    };
    return { data, error: null, notice: refresh ? newOrdersText(data, known) : '' };
  } catch (failure) {
    return refresh ? null : { error: errorMessage(failure) };
  }
}

// Carga la lista y la refresca sola: al refrescar no se vacía la lista (se conserva el foco y el desplazamiento).
function useOrderList(query: string) {
  const [state, setState] = useState<ListState>(EMPTY);
  const track = useRef<{ query: string; known: Set<string> | null }>({ query, known: null });
  const run = useCallback(
    async (refresh: boolean) => {
      const next = await loadList(query, refresh, track.current.known);
      if (track.current.query !== query || !next) return;
      if (next.data) track.current.known = new Set(next.data.items.map((order) => order.id));
      setState((previous) => ({ ...previous, ...next }));
    },
    [query]
  );
  useEffect(() => {
    track.current = { query, known: null };
    setState(EMPTY);
    void run(false);
  }, [query, run]);
  usePolling(() => void run(true), REFRESH_MS);
  const retry = () => {
    setState((previous) => ({ ...previous, error: null }));
    void run(false);
  };
  return { ...state, retry };
}

interface TabsProps {
  active: GroupKey;
  canOperate: boolean;
  // Cuántos pedidos deben dinero: «Por devolver (2)»; sin el número si es 0 o no se sabe.
  refundsDue: number | null;
  onSelect: (key: GroupKey) => void;
}

const tabLabel = (tab: { key: GroupKey; label: string }, refundsDue: number | null): string =>
  tab.key === 'devolver' && refundsDue ? `${tab.label} (${refundsDue})` : tab.label;

// Flechas, Inicio y Fin mueven entre pestañas (con vuelta al extremo); otra tecla no hace nada.
function nextTabIndex(key: string, index: number, count: number): number | null {
  const moves: Record<string, number> = {
    ArrowRight: (index + 1) % count,
    ArrowLeft: (index - 1 + count) % count,
    Home: 0,
    End: count - 1,
  };
  return moves[key] ?? null;
}

// Patrón ARIA de pestañas: la pestaña a la que se va recibe el foco y se activa; solo la marcada entra con Tab.
function moveTab(event: KeyboardEvent<HTMLButtonElement>, next: number | null, select: (index: number) => void) {
  if (next === null) return;
  event.preventDefault();
  event.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  select(next);
}

function Tabs({ active, canOperate, refundsDue, onSelect }: TabsProps) {
  const tabs = canOperate ? TABS : TABS.filter((tab) => tab.key === 'pagados');
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) =>
    moveTab(event, nextTabIndex(event.key, index, tabs.length), (next) => onSelect(tabs[next]?.key ?? active));

  return (
    <div role="tablist" aria-label="Grupos de pedidos" className="flex flex-wrap gap-2">
      {tabs.map((tab, index) => (
        <button
          key={tab.key}
          type="button"
          role="tab"
          aria-selected={tab.key === active}
          tabIndex={tab.key === active ? 0 : -1}
          onClick={() => onSelect(tab.key)}
          onKeyDown={(event) => onKeyDown(event, index)}
          className={`min-h-12 rounded-xl px-4 font-semibold whitespace-nowrap ${tab.key === active ? 'bg-action text-on-action' : 'border-border bg-surface border'}`}
        >
          {tabLabel(tab, refundsDue)}
        </button>
      ))}
    </div>
  );
}

const STEPS: { key: DeliveryKey; label: string }[] = [
  { key: 'por-entregar', label: 'Por entregar' },
  { key: 'entregados', label: 'Entregados y cerrados' },
];

interface LinkProps {
  label: string;
  href: string;
  current: boolean;
  onSelect: () => void;
}

interface FiltersProps {
  view: View;
  canOperate: boolean;
  update: (changes: Partial<View>) => void;
}

function FilterLink({ label, href, current, onSelect }: LinkProps) {
  const style = 'inline-flex min-h-12 shrink-0 items-center rounded-xl px-4 font-semibold whitespace-nowrap';
  const tone = current ? 'bg-action text-on-action' : 'border-border bg-surface border';
  const go = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    onSelect();
  };
  return (
    <a href={href} aria-current={current ? 'page' : undefined} className={`${style} ${tone}`} onClick={go}>
      {label}
    </a>
  );
}

// Dos enlaces con el paso de la entrega; solo se marca uno si no hay texto de búsqueda.
function DeliveryFilters({ view, canOperate, update }: FiltersProps) {
  const active = activeStep(view, canOperate);
  const base = { ...view, grupo: canOperate ? ('pagados' as const) : null, q: '', page: 1 };
  return (
    <nav aria-label="Pasos de la entrega" className="-m-1 flex gap-2 overflow-x-auto p-1">
      {STEPS.map(({ key, label }) => (
        <FilterLink
          key={key}
          label={label}
          href={`?${viewSearch({ ...base, entrega: key })}`}
          current={key === active}
          onSelect={() => update({ entrega: key, q: '', page: 1 })}
        />
      ))}
    </nav>
  );
}

function SearchForm({ initial, onSearch }: { initial: string; onSearch: (q: string) => void }) {
  const [text, setText] = useState(initial);
  const submit = (event: { preventDefault: () => void }) => {
    event.preventDefault();
    onSearch(text.trim());
  };
  return (
    <form role="search" onSubmit={submit} className="flex items-end gap-2">
      <div className="min-w-0 flex-1">
        <Field
          label="Buscar por código, teléfono, nombre o producto"
          type="search"
          enterKeyHint="search"
          maxLength={60}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      <Button type="submit" icon="search" aria-label="Buscar" />
    </form>
  );
}

function Thumb({ order }: { order: Order }) {
  const src = photoUrl(order.lines[0]?.photo ?? null);
  const box = 'bg-tint text-action flex size-16 shrink-0 items-center justify-center rounded-xl';
  if (!src) {
    return (
      <span className={box}>
        <Icon name="image" />
      </span>
    );
  }
  return (
    <img src={src} alt="" width={64} height={64} loading="lazy" className="size-16 shrink-0 rounded-xl object-cover" />
  );
}

function RowStatus({ order }: { order: Order }) {
  const left = order.status === 'RESERVED' ? timeLeft(order.expiresAt, Date.now()) : null;
  return (
    <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">
      <Badge tone={order.status === 'PAID' ? 'success' : 'brand'}>{left ?? STATUS_TEXT[order.status]}</Badge>
      {order.attentionReason && <Badge tone="warning">{ATTENTION_TEXT[order.attentionReason]}</Badge>}
    </span>
  );
}

function RowNotice({ order }: { order: Order }) {
  const notice = orderNotice(order);
  if (!notice) return null;
  const style = 'border-warning text-warning flex gap-2 rounded-xl border bg-amber-50 p-2 text-sm font-medium';
  return (
    <span className={style}>
      <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
      <span>{notice}</span>
    </span>
  );
}

// En «Pagados»: cómo se entrega («Yango · <dirección de entrega>») y en qué paso va. La falta de dirección va
// en texto, no solo en color. Nunca dice quién marcó el paso.
function RowDelivery({ order }: { order: Order }) {
  const missing = order.deliveryMode === 'DELIVERY' && !order.contact.deliveryAddress;
  return (
    <span className="flex flex-col gap-1 text-sm">
      <span className="font-medium break-words">{modeLine(order)}</span>
      {missing && (
        <span className="text-warning flex items-center gap-1 font-semibold">
          <Icon name="alert" className="size-4 shrink-0" />
          {MISSING_ADDRESS_ROW}
        </span>
      )}
      <DeliveryStep order={order} />
    </span>
  );
}

interface DueProps {
  due: RefundDue | null;
  serverNow: string | null;
}

// «Por devolver Bs 200,00 · hace 3 días», en una línea y con la hora del servidor. Si no es de hoy, en aviso, con
// ícono y texto.
function RowRefund({ due, serverNow }: DueProps) {
  if (!due) return null;
  const now = serverNow ?? Date.now();
  const late = daysSince(due.since, now) > 0;
  return (
    <span className={`flex items-center gap-1.5 text-sm font-semibold ${late ? 'text-warning' : ''}`}>
      {late && <Icon name="alert" className="size-4 shrink-0" />}
      <span>{`Por devolver ${money(due.cents)} · ${sinceText(due.since, now)}`}</span>
    </span>
  );
}

interface RowProps {
  order: Order;
  paidView: boolean;
  serverNow: string | null;
}

// La fila entera es un enlace a la página del pedido: abrir en otra pestaña funciona y no lleva botones dentro.
function OrderRow({ order, paidView, serverNow }: RowProps) {
  const { name, recipientName, phone } = order.contact;
  const style = 'border-line bg-surface shadow-card flex min-h-12 w-full gap-3 rounded-2xl border p-3 text-left';
  return (
    <a href={`/pedidos/${order.id}`} className={style}>
      <Thumb order={order} />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="text-lg font-bold">{order.code}</span>
          <span className="font-semibold">{money(order.totalCents)}</span>
        </span>
        <span>{lineText(order)}</span>
        <span className="text-muted text-sm">{`${name ?? recipientName ?? 'Sin nombre'} · ${phone}`}</span>
        <RowStatus order={order} />
        <RowRefund due={order.refundDue} serverNow={serverNow} />
        {paidView && <RowDelivery order={order} />}
        <RowNotice order={order} />
      </span>
    </a>
  );
}

function Pager({ page, total, onPage }: { page: number; total: number; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return (
    <div className="flex items-center justify-between gap-2">
      <Button
        variant="secondary"
        icon="left"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
        aria-label="Página anterior"
      />
      <span className="text-muted text-center text-sm">{`Página ${page} de ${pages} · ${total} pedidos`}</span>
      <Button
        variant="secondary"
        icon="right"
        disabled={page >= pages}
        onClick={() => onPage(page + 1)}
        aria-label="Página siguiente"
      />
    </div>
  );
}

interface ResultsProps {
  list: OrderList;
  q: string;
  step: DeliveryKey | null;
  tab: GroupKey;
  paidView: boolean;
  onPage: (page: number) => void;
}

const EMPTY_TEXT: Record<DeliveryKey, string> = {
  'por-entregar': 'No hay pedidos por entregar',
  entregados: 'Todavía no hay entregas',
};

function emptyTitle(q: string, step: DeliveryKey | null, tab: GroupKey): string {
  if (q) return `No encontramos pedidos con «${q}». Busca por código, teléfono, nombre o producto`;
  if (tab === 'devolver') return EMPTY_REFUNDS;
  return step ? EMPTY_TEXT[step] : 'No hay pedidos en esta pestaña';
}

function Results({ list, q, step, tab, paidView, onPage }: ResultsProps) {
  if (list.items.length === 0) {
    return <EmptyState title={emptyTitle(q, step, tab)} icon="receipt" />;
  }
  return (
    <>
      <ul className="flex flex-col gap-2">
        {list.items.map((order) => (
          <li key={order.id}>
            <OrderRow order={order} paidView={paidView} serverNow={list.serverNow} />
          </li>
        ))}
      </ul>
      <Pager page={list.page} total={list.total} onPage={onPage} />
    </>
  );
}

interface Props {
  canOperate: boolean;
  initialSearch?: string;
}

function Announcement({ text }: { text: string }) {
  return (
    <p role="status" aria-live="polite" className="text-action font-semibold empty:sr-only">
      {text}
    </p>
  );
}

function Status({ error, loading, onRetry }: { error: string | null; loading: boolean; onRetry: () => void }) {
  if (error) {
    return (
      <>
        <ErrorBanner>{error}</ErrorBanner>
        <Button variant="secondary" onClick={onRetry}>
          Reintentar
        </Button>
      </>
    );
  }
  return loading ? <p className="text-muted">Cargando…</p> : null;
}

interface ControlsProps {
  view: View;
  canOperate: boolean;
  refundsDue: number | null;
  hold: string | null;
  notice: string;
  update: (changes: Partial<View>) => void;
}

function Controls({ view, canOperate, refundsDue, hold, notice, update }: ControlsProps) {
  return (
    <>
      <SearchForm key={view.q} initial={view.q} onSearch={(q) => update({ q, grupo: null, page: 1 })} />
      <Tabs
        active={activeTab(view, canOperate)}
        canOperate={canOperate}
        refundsDue={refundsDue}
        onSelect={(grupo) => update({ grupo, page: 1 })}
      />
      {activeTab(view, canOperate) === 'pagados' && (
        <DeliveryFilters view={view} canOperate={canOperate} update={update} />
      )}
      {hold && <p className="bg-tint rounded-xl p-3 font-medium">{hold}</p>}
      <Announcement text={notice} />
    </>
  );
}

interface ListProps {
  view: View;
  canOperate: boolean;
  data: OrderList;
  update: (changes: Partial<View>) => void;
}

function ListResults({ view, canOperate, data, update }: ListProps) {
  return (
    <Results
      list={data}
      q={view.q}
      step={activeStep(view, canOperate)}
      tab={activeTab(view, canOperate)}
      paidView={activeTab(view, canOperate) === 'pagados'}
      onPage={(page) => update({ page })}
    />
  );
}

export default function OrdersBoard({ canOperate, initialSearch = '' }: Props) {
  const { view, update } = useView(initialSearch, canOperate);
  const { data, error, notice, retry } = useOrderList(listQuery(view, canOperate));
  useListPlace(data !== null);
  const hold = canOperate && data ? webHoldText(data.webHold) : null;
  return (
    <div className="flex flex-col gap-4">
      <Controls
        view={view}
        canOperate={canOperate}
        refundsDue={data?.refundsDue ?? null}
        hold={hold}
        notice={notice}
        update={update}
      />
      <Status error={error} loading={!data} onRetry={retry} />
      {data && <ListResults view={view} canOperate={canOperate} data={data} update={update} />}
    </div>
  );
}
