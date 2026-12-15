import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/client-api';
import {
  ATTENTION_TEXT,
  expiredWithPaymentNotice,
  GROUPS,
  lineText,
  money,
  photoUrl,
  STATUS_TEXT,
  timeLeft,
  webHoldText,
  type GroupKey,
  type Order,
  type OrderList,
} from '../lib/orders';
import { errorMessage } from '../lib/types';
import Icon from './Icon';
import OrderDetail from './OrderDetail';
import { Badge, Button, EmptyState, ErrorBanner, Field } from './ui';

const PAGE_SIZE = 20;
const REFRESH_MS = 15_000;
const TABS: { key: GroupKey; label: string }[] = [
  { key: 'esperando', label: 'Esperando pago' },
  { key: 'atencion', label: 'Atención' },
  { key: 'pagados', label: 'Pagados' },
  { key: 'todos', label: 'Todos' },
];

// Lo que la persona eligió en la pantalla; vive en la URL para poder compartirlo.
interface View {
  grupo: GroupKey | null; // nulo: no eligió pestaña
  q: string;
  page: number;
  pedido: string | null;
}

function parseView(search: string, canOperate: boolean): View {
  const params = new URLSearchParams(search);
  const grupo = params.get('grupo');
  const chosen = canOperate && grupo && Object.hasOwn(GROUPS, grupo) ? (grupo as GroupKey) : null;
  const page = Math.max(1, Math.floor(Number(params.get('pagina'))) || 1);
  return { grupo: chosen, q: (params.get('q') ?? '').slice(0, 60), page, pedido: params.get('pedido') };
}

function viewSearch(view: View): string {
  const params = new URLSearchParams();
  if (view.grupo) params.set('grupo', view.grupo);
  if (view.q) params.set('q', view.q);
  if (view.page > 1) params.set('pagina', String(view.page));
  if (view.pedido) params.set('pedido', view.pedido);
  return params.toString();
}

// Pestaña marcada: sin elegir, buscar marca «Todos»; Despacho solo ve «Pagados».
function activeTab(view: View, canOperate: boolean): GroupKey {
  if (!canOperate) return 'pagados';
  return view.grupo ?? (view.q ? 'todos' : 'esperando');
}

// Buscar sin elegir pestaña no manda `group`: la API busca en todos los pedidos que el rol puede ver.
function listQuery(view: View, canOperate: boolean): string {
  const params = new URLSearchParams({ page: String(view.page), pageSize: String(PAGE_SIZE) });
  if (!canOperate) params.set('group', 'paid');
  else if (view.grupo) params.set('group', GROUPS[view.grupo]);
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

// Repite `tick` solo con la pestaña del navegador visible; al volver a verse pide una vez y retoma.
function watchVisibility(tick: () => void, ms: number): () => void {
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

function usePolling(callback: () => void, ms: number) {
  const saved = useRef(callback);
  useEffect(() => {
    saved.current = callback;
  });
  useEffect(() => watchVisibility(() => saved.current(), ms), [ms]);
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

// Un fallo al refrescar no cambia la pantalla: solo el de la primera carga se muestra.
async function loadList(
  query: string,
  refresh: boolean,
  known: Set<string> | null
): Promise<Partial<ListState> | null> {
  try {
    const data = await api<OrderList>('GET', `orders?${query}`);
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
  return { ...state, retry, reload: () => void run(true) };
}

interface TabsProps {
  active: GroupKey;
  canOperate: boolean;
  onSelect: (key: GroupKey) => void;
}

function Tabs({ active, canOperate, onSelect }: TabsProps) {
  const tabs = canOperate ? TABS : TABS.filter((tab) => tab.key === 'pagados');
  return (
    <div role="tablist" aria-label="Grupos de pedidos" className="flex flex-wrap gap-2">
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          role="tab"
          aria-selected={tab.key === active}
          onClick={() => onSelect(tab.key)}
          className={`min-h-12 rounded-xl px-4 font-semibold ${tab.key === active ? 'bg-action text-on-action' : 'border-border bg-surface border'}`}
        >
          {tab.label}
        </button>
      ))}
    </div>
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
  return <img src={src} alt="" loading="lazy" className="size-16 shrink-0 rounded-xl object-cover" />;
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
  const notice = expiredWithPaymentNotice(order);
  if (!notice) return null;
  const style = 'border-warning text-warning flex gap-2 rounded-xl border bg-amber-50 p-2 text-sm font-medium';
  return (
    <span className={style}>
      <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
      <span>{notice}</span>
    </span>
  );
}

function OrderRow({ order, onOpen }: { order: Order; onOpen: (id: string) => void }) {
  const { name, recipientName, phone } = order.contact;
  const style = 'border-line bg-surface shadow-card flex min-h-12 w-full gap-3 rounded-2xl border p-3 text-left';
  return (
    <button type="button" className={style} onClick={() => onOpen(order.id)}>
      <Thumb order={order} />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="text-lg font-bold">{order.code}</span>
          <span className="font-semibold">{money(order.totalCents)}</span>
        </span>
        <span>{lineText(order)}</span>
        <span className="text-muted text-sm">{`${name ?? recipientName ?? 'Sin nombre'} · ${phone}`}</span>
        <RowStatus order={order} />
        <RowNotice order={order} />
      </span>
    </button>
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
  onOpen: (id: string) => void;
  onPage: (page: number) => void;
}

function Results({ list, q, onOpen, onPage }: ResultsProps) {
  if (list.items.length === 0) {
    const title = q
      ? `No encontramos pedidos con «${q}». Busca por código, teléfono, nombre o producto`
      : 'No hay pedidos en esta pestaña';
    return <EmptyState title={title} icon="receipt" />;
  }
  return (
    <>
      <ul className="flex flex-col gap-2">
        {list.items.map((order) => (
          <li key={order.id}>
            <OrderRow order={order} onOpen={onOpen} />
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
    <p role="status" aria-live="polite" className="text-action font-semibold empty:hidden">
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
  hold: string | null;
  notice: string;
  update: (changes: Partial<View>) => void;
}

function Controls({ view, canOperate, hold, notice, update }: ControlsProps) {
  return (
    <>
      <SearchForm initial={view.q} onSearch={(q) => update({ q, grupo: null, page: 1 })} />
      <Tabs
        active={activeTab(view, canOperate)}
        canOperate={canOperate}
        onSelect={(grupo) => update({ grupo, page: 1 })}
      />
      {hold && <p className="bg-tint rounded-xl p-3 font-medium">{hold}</p>}
      <Announcement text={notice} />
    </>
  );
}

export default function OrdersBoard({ canOperate, initialSearch = '' }: Props) {
  const { view, update } = useView(initialSearch, canOperate);
  const { data, error, notice, retry, reload } = useOrderList(listQuery(view, canOperate));
  const hold = canOperate && data ? webHoldText(data.webHold) : null;
  return (
    <div className="flex flex-col gap-4">
      <Controls view={view} canOperate={canOperate} hold={hold} notice={notice} update={update} />
      <Status error={error} loading={!data} onRetry={retry} />
      {view.pedido && (
        <OrderDetail
          key={view.pedido}
          id={view.pedido}
          canOperate={canOperate}
          onClose={() => update({ pedido: null })}
          onChanged={reload}
        />
      )}
      {data && (
        <Results list={data} q={view.q} onOpen={(pedido) => update({ pedido })} onPage={(page) => update({ page })} />
      )}
    </div>
  );
}
