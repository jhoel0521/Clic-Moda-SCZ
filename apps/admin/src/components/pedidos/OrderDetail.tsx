import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api } from '../../lib/client-api';
import {
  ACTIONABLE,
  ATTENTION_TEXT,
  CHAT_HINT,
  canCancel,
  cancelMessage,
  chatLink,
  detailNotice,
  isHeldSale,
  IN_TRANSIT,
  money,
  normalizeOrder,
  photoUrl,
  STATUS_TEXT,
  type Order,
  type OrderLine,
  type RawOrder,
} from '../../lib/orders';
import { errorMessage } from '../../lib/types';
import ConfirmDialog from './ConfirmDialog';
import DeliveryBlock from './DeliveryBlock';
import Icon from '../comunes/Icon';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { ErrorBanner } from '../ui/alert';

type Phase = 'idle' | 'sending' | 'confirming' | 'slow';
type Kind = 'confirm-payment' | 'cancel';

const POLL_MS = 2000;
const POLL_TICKS = 15; // 15 lecturas cada 2 s = 30 s
const NO_LONGER = 'Este pedido ya no admite esa acción';
const SALE_RETRYING = 'La venta se sigue intentando. Espera y vuelve a abrir el pedido';
const DELIVERY = { DELIVERY: 'A domicilio', PICKUP: 'Recojo en el showroom' } as const;

// En tránsito de verdad: un pedido con la venta retenida ya no se asienta solo, hay que mirarlo.
const inTransit = (order: Order): boolean => IN_TRANSIT.includes(order.status) && !isHeldSale(order);

const readOrder = async (id: string): Promise<Order> => normalizeOrder(await api<RawOrder>('GET', `orders/${id}`));

function useOrder(id: string) {
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setOrder(await readOrder(id));
      setError(null);
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);
  return { order, setOrder, error, retry: load };
}

interface Hooks {
  setOrder: (order: Order) => void;
  onChanged: () => void;
}

// Con 202 la API deja el pedido en tránsito: se vuelve a leer cada 2 s y a los 30 s se deja de esperar.
function useConfirmationPolling(id: string, phase: Phase, setPhase: (phase: Phase) => void, hooks: Hooks) {
  const latest = useRef(hooks);
  useEffect(() => {
    latest.current = hooks;
  });
  useEffect(() => {
    if (phase !== 'confirming') return;
    let ticks = 0;
    const timer = window.setInterval(async () => {
      ticks += 1;
      const order = await readOrder(id).catch(() => null);
      if (order) latest.current.setOrder(order);
      const settled = !!order && !inTransit(order);
      if (settled) latest.current.onChanged();
      if (settled || ticks >= POLL_TICKS) setPhase(settled ? 'idle' : 'slow');
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [id, phase, setPhase]);
}

// Pide la acción y devuelve la fase siguiente: con 202 la API deja el pedido en tránsito.
async function send(id: string, kind: Kind, hooks: Hooks): Promise<Phase> {
  const order = normalizeOrder(await api<RawOrder>('POST', `orders/${id}/${kind}`));
  hooks.setOrder(order);
  hooks.onChanged();
  return inTransit(order) ? 'confirming' : 'idle';
}

// Con 409 vuelve a leer el pedido y explica; con otro error da su mensaje.
async function recover(failure: unknown, id: string, hooks: Hooks): Promise<string> {
  if (!(failure instanceof ApiError && failure.status === 409)) return errorMessage(failure);
  const order = await readOrder(id);
  hooks.setOrder(order);
  return order.lines.some((line) => line.salePending) ? SALE_RETRYING : NO_LONGER;
}

function useOrderActions(id: string, hooks: Hooks) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [problem, setProblem] = useState<string | null>(null);
  const sending = useRef(false); // esas rutas no leen Idempotency-Key: una sola petición por toque
  useConfirmationPolling(id, phase, setPhase, hooks);
  const submit = async (kind: Kind) => {
    if (sending.current) return;
    sending.current = true;
    setPhase('sending');
    setProblem(null);
    try {
      setPhase(await send(id, kind, hooks));
    } catch (failure) {
      setPhase('idle');
      setProblem(await recover(failure, id, hooks).catch(errorMessage));
    } finally {
      sending.current = false;
    }
  };
  return { phase, problem, submit };
}

function LineRow({ line }: { line: OrderLine }) {
  const src = photoUrl(line.photo);
  const detail = [
    line.size ? `Talla ${line.size}` : null,
    line.color,
    `${line.units} ${line.units === 1 ? 'par' : 'pares'}`,
  ];
  return (
    <li className="flex items-center gap-3">
      {src ? (
        <img src={src} alt="" className="size-16 shrink-0 rounded-xl object-cover" />
      ) : (
        <span className="bg-tint text-action flex size-16 shrink-0 items-center justify-center rounded-xl">
          <Icon name="image" />
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-semibold">{line.productName}</span>
        <span className="text-muted text-sm">{detail.filter(Boolean).join(' · ')}</span>
      </span>
      <span className="font-semibold">{money(line.priceCents * line.units)}</span>
    </li>
  );
}

const holdTime = new Intl.DateTimeFormat('es-BO', {
  timeZone: 'America/La_Paz',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function Facts({ order }: { order: Order }) {
  const { name, phone, recipientName } = order.contact;
  const hold = order.status === 'RESERVED' && order.expiresAt ? holdTime.format(new Date(order.expiresAt)) : null;
  const rows: [string, string | null][] = [
    ['Clienta', name],
    ['Teléfono', phone],
    ['Recibe', recipientName],
    ['Modalidad', DELIVERY[order.deliveryMode]],
    ['Apartado hasta', hold],
  ];
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
      {rows.map(([label, value]) =>
        value ? (
          <div key={label} className="contents">
            <dt className="text-muted">{label}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ) : null
      )}
    </dl>
  );
}

function Notice({ order }: { order: Order }) {
  const notice = detailNotice(order);
  if (!notice) return null;
  const style = 'border-warning text-warning flex gap-2 rounded-xl border bg-amber-50 p-3 font-medium';
  return (
    <p className={style}>
      <Icon name="alert" className="mt-0.5 size-5 shrink-0" />
      <span>{notice}</span>
    </p>
  );
}

function Summary({ order }: { order: Order }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold">{order.code}</h1>
        <Badge tone={order.status === 'PAID' ? 'success' : 'brand'}>{STATUS_TEXT[order.status]}</Badge>
      </div>
      {order.attentionReason && <p className="text-warning font-semibold">{ATTENTION_TEXT[order.attentionReason]}</p>}
      <Notice order={order} />
      <ul className="flex flex-col gap-3">
        {order.lines.map((line) => (
          <LineRow key={line.lineNo} line={line} />
        ))}
      </ul>
      <p className="flex justify-between text-lg font-bold">
        <span>Total</span>
        <span>{money(order.totalCents)}</span>
      </p>
      <Facts order={order} />
    </>
  );
}

function ChatButton({ order }: { order: Order }) {
  const style =
    'border-border bg-surface inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border px-5 font-semibold';
  return (
    <div className="flex flex-col gap-1">
      <a href={chatLink(order)} target="_blank" rel="noreferrer" className={style}>
        <Icon name="share" /> Abrir chat
      </a>
      <p className="text-muted text-sm">{CHAT_HINT}</p>
    </div>
  );
}

function Progress({ phase }: { phase: Phase }) {
  if (phase === 'confirming')
    return (
      <p role="status" className="text-muted font-semibold">
        Confirmando…
      </p>
    );
  if (phase !== 'slow') return null;
  return (
    <p role="status" className="text-warning font-semibold">
      Sigue confirmando; revisa en un momento
    </p>
  );
}

interface ActionsProps {
  order: Order;
  phase: Phase;
  onAsk: (kind: Kind) => void;
}

function Actions({ order, phase, onAsk }: ActionsProps) {
  const confirmable = ACTIONABLE.includes(order.status);
  if (phase === 'sending' || phase === 'confirming' || (!confirmable && !canCancel(order))) return null;
  return (
    <div className="flex flex-col gap-4">
      {confirmable && (
        <Button block onClick={() => onAsk('confirm-payment')}>
          Confirmar pago
        </Button>
      )}
      {canCancel(order) && (
        <Button block variant="secondary" onClick={() => onAsk('cancel')}>
          Cancelar pedido
        </Button>
      )}
    </div>
  );
}

const DIALOGS = {
  'confirm-payment': { title: 'Confirmar pago', confirmLabel: 'Confirmar pago', tone: 'primary' },
  cancel: { title: 'Cancelar pedido', confirmLabel: 'Cancelar pedido', tone: 'danger' },
} as const;

interface BodyProps {
  order: Order;
  canOperate: boolean;
  onChanged: () => void;
  setOrder: (order: Order) => void;
}

interface AskProps {
  ask: Kind;
  order: Order;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

function AskDialog({ ask, order, busy, onConfirm, onClose }: AskProps) {
  return (
    <ConfirmDialog
      {...DIALOGS[ask]}
      message={ask === 'cancel' ? (cancelMessage(order) ?? undefined) : undefined}
      code={order.code}
      totalCents={order.totalCents}
      busy={busy}
      onConfirm={onConfirm}
      onClose={onClose}
    />
  );
}

function DetailBody({ order, canOperate, onChanged, setOrder }: BodyProps) {
  const { phase, problem, submit } = useOrderActions(order.id, { setOrder, onChanged });
  const [ask, setAsk] = useState<Kind | null>(null);
  const run = (kind: Kind) => void submit(kind).then(() => setAsk(null));
  return (
    <>
      <Summary order={order} />
      {problem && <ErrorBanner>{problem}</ErrorBanner>}
      <Progress phase={phase} />
      <DeliveryBlock order={order} canOperate={canOperate} setOrder={setOrder} onChanged={onChanged} />
      {canOperate && <Actions order={order} phase={phase} onAsk={setAsk} />}
      <ChatButton order={order} />
      {ask && (
        <AskDialog
          ask={ask}
          order={order}
          busy={phase === 'sending'}
          onConfirm={() => run(ask)}
          onClose={() => setAsk(null)}
        />
      )}
    </>
  );
}

interface Props {
  id: string;
  canOperate: boolean;
  onClose: () => void;
  onChanged: () => void;
}

function Content({ id, canOperate, onChanged }: Omit<Props, 'onClose'>) {
  const { order, setOrder, error, retry } = useOrder(id);
  return (
    <>
      {error && <ErrorBanner>{error}</ErrorBanner>}
      {error && (
        <Button variant="secondary" onClick={() => void retry()}>
          Reintentar
        </Button>
      )}
      {!order && !error && <p className="text-muted">Cargando…</p>}
      {order && <DetailBody order={order} canOperate={canOperate} onChanged={onChanged} setOrder={setOrder} />}
    </>
  );
}

// Hoja inferior en el móvil y ventana centrada en pantallas anchas (<dialog> nativo: foco y Escape gratis).
export default function OrderDetail({ onClose, ...content }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const style =
    'bg-surface mt-auto mb-0 max-h-[90dvh] w-full max-w-none overflow-y-auto rounded-t-3xl p-0 backdrop:bg-black/40 md:m-auto md:max-w-lg md:rounded-3xl';
  return (
    <dialog ref={ref} onClose={onClose} aria-label="Detalle del pedido" className={style}>
      <div className="pb-safe flex flex-col gap-4 p-5">
        <Content {...content} />
        <Button variant="secondary" block onClick={() => ref.current?.close()}>
          Cerrar
        </Button>
      </div>
    </dialog>
  );
}
