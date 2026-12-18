import { useCallback, useEffect, useRef, useState } from 'react';
import {
  chatLinkOf,
  customerName,
  customersQuery,
  lastOrderText,
  NO_CUSTOMERS,
  ordersCountText,
  ordersQuery,
  resultsText,
  SEARCH_WAIT_MS,
  type CustomerRow,
} from '../../lib/customers';
import { api } from '../../lib/client-api';
import { dayAndTime, money, STATUS_TEXT, type Order } from '../../lib/orders';
import { formatPhone } from '../../lib/phone';
import { errorMessage, type Page } from '../../lib/types';
import { Button } from '../ui/button';
import { EmptyState } from '../ui/empty';
import { ErrorBanner } from '../ui/alert';
import { Field } from '../ui/field';

// Lo que la dirección guarda de «Clientas»: la búsqueda, la página y la ficha abierta (el id de la clienta).
interface View {
  q: string;
  page: number;
  ficha: string | null;
}

const MAX_PAGE = 10_000;

function parseView(search: string): View {
  const params = new URLSearchParams(search);
  const page = Math.floor(Number(params.get('pagina')));
  return {
    q: (params.get('q') ?? '').trim().slice(0, 60),
    page: Number.isFinite(page) ? Math.min(Math.max(1, page), MAX_PAGE) : 1,
    ficha: params.get('ficha') || null,
  };
}

function viewSearch(view: View): string {
  const params = new URLSearchParams();
  if (view.q) params.set('q', view.q);
  if (view.page > 1) params.set('pagina', String(view.page));
  if (view.ficha) params.set('ficha', view.ficha);
  return params.toString();
}

// Lo escrito pasa a búsqueda 300 ms después de la última tecla y vuelve a la página 1. Si la búsqueda no cambió
// (el primer disparo, con lo que venía en la dirección), la página se queda donde estaba.
function useSearch(initial: View) {
  const [text, setText] = useState(initial.q);
  const [query, setQuery] = useState(initial.q);
  const [page, setPage] = useState(initial.page);
  const last = useRef(initial.q);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = text.trim();
      if (next === last.current) return;
      last.current = next;
      setQuery(next);
      setPage(1);
    }, SEARCH_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [text]);
  return { text, setText, query, page, setPage };
}

// La lista se conserva mientras llega la nueva; un fallo se muestra y «Reintentar» pide otra vez.
function useCustomers(initial: View) {
  const search = useSearch(initial);
  const [data, setData] = useState<Page<CustomerRow> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    api<Page<CustomerRow>>('GET', customersQuery(search.query, search.page))
      .then((result) => {
        if (!current) return;
        setData(result);
        setError(null);
      })
      .catch((failure: unknown) => {
        if (current) setError(errorMessage(failure));
      });
    return () => {
      current = false;
    };
  }, [search.query, search.page, attempt]);
  return { ...search, data, error, retry: () => setAttempt((n) => n + 1) };
}

function Row({ customer, onOpen }: { customer: CustomerRow; onOpen: (c: CustomerRow) => void }) {
  const last = lastOrderText(customer.lastOrderAt);
  return (
    <button
      type="button"
      onClick={() => onOpen(customer)}
      className="border-line bg-surface shadow-card flex min-h-12 w-full flex-col gap-1 rounded-2xl border p-3 text-left"
    >
      <span className="font-bold break-words">{customerName(customer)}</span>
      <span className="text-muted text-sm">{formatPhone(customer.phone)}</span>
      <span className="text-sm">{ordersCountText(customer.ordersCount)}</span>
      {last && <span className="text-muted text-sm">{last}</span>}
    </button>
  );
}

interface PagerProps {
  page: number;
  data: Page<CustomerRow>;
  onPage: (page: number) => void;
}

function Pager({ page, data, onPage }: PagerProps) {
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  if (pages === 1) return null;
  return (
    <nav aria-label="Páginas de clientas" className="flex flex-wrap items-center justify-between gap-4">
      <Button variant="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Anterior
      </Button>
      <span className="text-muted text-sm">{`Página ${page} de ${pages}`}</span>
      <Button variant="secondary" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        Siguiente
      </Button>
    </nav>
  );
}

// Cada pedido es un enlace a su página: se abre también en otra pestaña.
function OrderRows({ orders }: { orders: Order[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {orders.map((order) => (
        <li key={order.id}>
          <a
            href={`/pedidos/${order.id}`}
            className="border-line bg-surface flex min-h-12 w-full flex-col gap-0.5 rounded-xl border p-3 text-left"
          >
            <span className="font-bold">{`${order.code} · ${money(order.totalCents)}`}</span>
            <span className="text-sm">{STATUS_TEXT[order.status]}</span>
            <span className="text-muted text-sm">{dayAndTime(order.createdAt)}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

// Los pedidos de la clienta, del más nuevo al más viejo.
function useCustomerOrders(phone: string) {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      const page = await api<Page<Order>>('GET', ordersQuery(phone));
      setOrders([...page.items].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }, [phone]);
  useEffect(() => {
    void load();
  }, [load]);
  return { orders, error, load };
}

interface SectionProps {
  orders: Order[] | null;
  error: string | null;
  onRetry: () => void;
}

function OrdersSection({ orders, error, onRetry }: SectionProps) {
  if (error) return <ErrorRetry message={error} onRetry={onRetry} />;
  if (!orders) return <p className="text-muted">Cargando…</p>;
  if (orders.length === 0) return <p className="text-muted">Esta clienta todavía no tiene pedidos</p>;
  return <OrderRows orders={orders} />;
}

function ErrorRetry({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <>
      <ErrorBanner>{message}</ErrorBanner>
      <Button variant="secondary" onClick={onRetry}>
        Reintentar
      </Button>
    </>
  );
}

function SheetBody({ customer }: { customer: CustomerRow }) {
  const { orders, error, load } = useCustomerOrders(customer.phone);
  return (
    <>
      <h1 className="text-xl font-bold break-words">{customerName(customer)}</h1>
      <p className="text-muted">{formatPhone(customer.phone)}</p>
      {customer.conversationId && (
        <a
          href={chatLinkOf(customer.conversationId)}
          className="bg-action text-on-action inline-flex min-h-12 items-center justify-center rounded-xl px-5 font-semibold"
        >
          Ver chat
        </a>
      )}
      <h2 className="text-lg font-bold">Pedidos</h2>
      <OrdersSection orders={orders} error={error} onRetry={() => void load()} />
    </>
  );
}

// La ficha de una clienta en una hoja: su WhatsApp, «Ver chat» y sus pedidos, que abren su página.
function CustomerSheet({ customer, onClose }: { customer: CustomerRow; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const style =
    'bg-surface mt-auto mb-0 max-h-[90dvh] w-full max-w-none overflow-y-auto rounded-t-3xl p-0 backdrop:bg-black/40 md:m-auto md:max-w-lg md:rounded-3xl';
  return (
    <dialog ref={ref} onClose={onClose} aria-label="Ficha de la clienta" className={style}>
      <div className="pb-safe flex flex-col gap-4 p-5">
        <SheetBody customer={customer} />
        <Button variant="secondary" block onClick={() => ref.current?.close()}>
          Cerrar
        </Button>
      </div>
    </dialog>
  );
}

function Results({ list, onOpen }: { list: ReturnType<typeof useCustomers>; onOpen: (c: CustomerRow) => void }) {
  const { data, error, retry } = list;
  if (!data) return error ? <ErrorRetry message={error} onRetry={retry} /> : <p className="text-muted">Cargando…</p>;
  if (data.items.length === 0) return <EmptyState title={NO_CUSTOMERS} icon="users" />;
  return (
    <>
      {error && <ErrorRetry message={error} onRetry={retry} />}
      <p role="status" className="sr-only">
        {resultsText(data.total)}
      </p>
      <ul className="flex flex-col gap-2">
        {data.items.map((customer) => (
          <li key={customer.id}>
            <Row customer={customer} onOpen={onOpen} />
          </li>
        ))}
      </ul>
      <Pager page={list.page} data={data} onPage={list.setPage} />
    </>
  );
}

// La búsqueda, la página y la ficha viven en la dirección (`?q=&pagina=&ficha=`) para volver al mismo lugar. Una
// ficha que no está en la página leída se quita, sin error.
function useFicha(initial: View, list: ReturnType<typeof useCustomers>) {
  const [ficha, setFicha] = useState(initial.ficha);
  const { data, query, page } = list;
  useEffect(() => {
    const search = viewSearch({ q: query, page, ficha });
    window.history.replaceState(null, '', `${window.location.pathname}${search ? `?${search}` : ''}`);
  }, [query, page, ficha]);
  useEffect(() => {
    if (data && ficha && !data.items.some((customer) => customer.id === ficha)) setFicha(null);
  }, [data, ficha]);
  const open = data?.items.find((customer) => customer.id === ficha) ?? null;
  return { open, setFicha };
}

// Pantalla «Clientas»: buscar por nombre o WhatsApp, abrir una y ver sus pedidos y su chat.
export default function CustomersBoard({ initialSearch = '' }: { initialSearch?: string }) {
  const [initial] = useState(() => parseView(initialSearch));
  const list = useCustomers(initial);
  const { open, setFicha } = useFicha(initial, list);
  return (
    <div className="flex flex-col gap-4">
      <Field
        label="Nombre o WhatsApp"
        type="search"
        autoComplete="off"
        value={list.text}
        onChange={(e) => list.setText(e.target.value)}
      />
      <Results list={list} onOpen={(customer) => setFicha(customer.id)} />
      {open && <CustomerSheet customer={open} onClose={() => setFicha(null)} />}
    </div>
  );
}
