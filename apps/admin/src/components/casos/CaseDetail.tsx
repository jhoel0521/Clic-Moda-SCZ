import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { CLOSE_QUESTION, RETURN_QUESTION, COLUMN_TEXT, type ChatMessage } from '../../lib/chats';
import {
  cardReason,
  expiresLabel,
  offlineLabel,
  ownerLabel,
  replyProblem,
  takenAnnouncement,
  type CaseCard,
  type HeldOrder,
} from '../../lib/cases';
import { ApiError, api } from '../../lib/client-api';
import { formatPhone } from '../../lib/phone';
import { usePolling } from '../../lib/polling';
import { money } from '../../lib/orders';
import { errorMessage } from '../../lib/types';
import ChatMessages from './ChatMessages';
import ConfirmPrompt from '../comunes/ConfirmPrompt';
import Icon from '../comunes/Icon';
import DraftReview from './DraftReview';
import { PaymentDialog, useConfirmPayment } from '../pedidos/useConfirmPayment';
import { useChatFeed } from './useChatFeed';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { ErrorBanner } from '../ui/alert';
import { TextAreaField } from '../ui/textarea';

const POLL_MS = 3000;
const BODY_MAX = 4096;

interface Props {
  id: string;
  viewerId: string;
  canConfirm: boolean;
  onClose: () => void;
  // Algo cambió (tomar, devolver, confirmar…): el tablero vuelve a pedir los casos.
  onChanged: () => void;
}

// La tarjeta del caso, al abrir y cada 3 s. Un fallo al refrescar deja la última; un 404 dice que ya no existe.
function useCaseCard(id: string) {
  const [card, setCard] = useState<CaseCard | null>(null);
  const [readAt, setReadAt] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const load = useCallback(async () => {
    try {
      setCard(await api<CaseCard>('GET', `cases/${id}`));
      setReadAt(new Date().toISOString());
      setError(null);
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 404) setMissing(true);
      else setError(errorMessage(failure));
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);
  usePolling(() => void load(), POLL_MS);
  return { card, readAt, error, missing, load };
}

type Loaded = ReturnType<typeof useCaseCard>;

// Tomar, devolver, cerrar y «Comprobante recibido»: cada una vuelve a pedir el caso y avisa al tablero.
function useActions(loaded: Loaded, props: Props, say: (text: string) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (path: string, notice: string): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await api('POST', path);
      say(notice);
      await loaded.load();
      props.onChanged();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

type Flow = ReturnType<typeof useActions>;

interface ActionsProps {
  card: CaseCard;
  viewerId: string;
  // «Tomar» es la acción principal cuando nadie tiene el caso y no hay borrador ni pedido que atender.
  main: boolean;
  flow: Flow;
  onReturn: () => void;
  onClose: () => void;
}

function TakeButton({ card, viewerId, main, flow }: Pick<ActionsProps, 'card' | 'viewerId' | 'main' | 'flow'>) {
  const other = card.takenBy && card.takenBy.id !== viewerId ? card.takenBy.name : null;
  const takeNow = () => void flow.run(`cases/${card.conversationId}/take`, takenAnnouncement(other));
  return (
    <Button variant={main ? 'primary' : 'secondary'} disabled={flow.busy} onClick={takeNow}>
      Tomar
    </Button>
  );
}

function CaseActions({ card, viewerId, main, flow, onReturn, onClose }: ActionsProps) {
  const open = card.state !== 'CLOSED';
  const take = open && card.takenBy?.id !== viewerId;
  const canReturn = card.state === 'WAITING_PERSON' || card.state === 'PERSON';
  return (
    <div className="flex flex-wrap gap-4">
      {take && <TakeButton card={card} viewerId={viewerId} main={main} flow={flow} />}
      {canReturn && (
        <Button variant="secondary" disabled={flow.busy} onClick={onReturn}>
          Devolver al agente
        </Button>
      )}
      {open && (
        <Button variant="secondary" disabled={flow.busy} onClick={onClose}>
          Cerrar chat
        </Button>
      )}
    </div>
  );
}

interface HeldProps {
  order: HeldOrder;
  now: string;
  main: boolean;
  canConfirm: boolean;
  flow: Flow;
  onConfirm: () => void;
}

type ButtonsProps = Pick<HeldProps, 'order' | 'main' | 'flow' | 'onConfirm'>;

function HeldButtons({ order, main, flow, onConfirm }: ButtonsProps) {
  const hold = () => void flow.run(`orders/${order.id}/collection-hold`, 'Comprobante recibido: la reserva se alargó');
  return (
    <div className="flex flex-wrap gap-4">
      <Button variant={main ? 'primary' : 'secondary'} disabled={flow.busy} onClick={onConfirm}>
        Confirmar pago
      </Button>
      <Button variant="secondary" disabled={flow.busy} onClick={hold}>
        Comprobante recibido
      </Button>
    </div>
  );
}

// El pedido apartado: código, total, vencimiento y las dos acciones de cobro.
function HeldBlock({ order, now, main, canConfirm, flow, onConfirm }: HeldProps) {
  const expires = expiresLabel(order.expiresAt, now);
  return (
    <Card className="flex flex-col gap-3 p-4">
      <h2 className="text-lg font-bold">Pedido apartado</h2>
      <p>
        <strong>{order.code}</strong>
        {` · ${money(order.totalCents)}`}
        {expires && ` · ${expires}`}
      </p>
      {canConfirm && <HeldButtons order={order} main={main} flow={flow} onConfirm={onConfirm} />}
    </Card>
  );
}

interface ReplyProps {
  chatId: string;
  main: boolean;
  onSent: (message: ChatMessage) => void;
}

// La caja «Responder»: escribe como persona. Un error (la ventana de 24 horas) va bajo el campo y el texto se conserva.
function useReply({ chatId, onSent }: Pick<ReplyProps, 'chatId' | 'onSent'>) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: SyntheticEvent): Promise<void> => {
    event.preventDefault();
    const body = text.trim();
    if (!body) return setError('Escribe un mensaje');
    setBusy(true);
    try {
      onSent(await api<ChatMessage>('POST', `conversations/${chatId}/staff-messages`, { body }));
      setText('');
      setError(null);
    } catch (failure) {
      setError(replyProblem(failure, errorMessage(failure)));
    } finally {
      setBusy(false);
    }
  };
  return { text, setText, busy, error, submit };
}

function ReplyBox({ chatId, main, onSent }: ReplyProps) {
  const { text, setText, busy, error, submit } = useReply({ chatId, onSent });
  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-3">
      <TextAreaField
        label="Responder"
        maxLength={BODY_MAX}
        value={text}
        error={error}
        onChange={(e) => setText(e.target.value)}
      />
      <Button type="submit" variant={main ? 'primary' : 'secondary'} block disabled={busy}>
        {busy ? 'Enviando…' : 'Enviar'}
      </Button>
    </form>
  );
}

function Header({ card }: { card: CaseCard }) {
  const reason = cardReason(card);
  const who = card.contactName ?? formatPhone(card.contactPhone);
  return (
    <div className="flex flex-col gap-1">
      <h1 className="text-xl font-bold break-words">{who}</h1>
      {card.contactName && <p className="text-muted">{formatPhone(card.contactPhone)}</p>}
      <p className="text-lg font-semibold">{COLUMN_TEXT[card.column]}</p>
      {reason && <p>{reason}</p>}
      <p>{ownerLabel(card)}</p>
    </div>
  );
}

// Cargando, error de la primera lectura con «Reintentar», o «Sin conexión» si falla un refresco (se conserva lo último).
function LoadState({ loaded }: { loaded: Loaded }) {
  if (loaded.card && !loaded.error) return null;
  if (!loaded.card && !loaded.error) return <p className="text-muted">Cargando…</p>;
  if (loaded.card) {
    return (
      <p role="status" className="text-warning flex items-center gap-2 font-semibold">
        <Icon name="alert" className="size-5 shrink-0" />
        {offlineLabel(loaded.readAt)}
      </p>
    );
  }
  return (
    <>
      <ErrorBanner>{loaded.error}</ErrorBanner>
      <Button variant="secondary" onClick={() => void loaded.load()}>
        Reintentar
      </Button>
    </>
  );
}

function Notices({ loaded, notice, announce }: { loaded: Loaded; notice: string; announce: string }) {
  return (
    <>
      <p role="status" aria-live="polite" className="font-semibold empty:sr-only">
        {notice}
      </p>
      <p role="status" aria-live="polite" className="sr-only">
        {announce}
      </p>
      <LoadState loaded={loaded} />
    </>
  );
}

type Asking = 'return' | 'close' | null;

function Prompts({ asking, flow, card, onDone }: { asking: Asking; flow: Flow; card: CaseCard; onDone: () => void }) {
  if (!asking) return null;
  const isClose = asking === 'close';
  const confirm = async () => {
    await flow.run(`conversations/${card.conversationId}/${asking}`, isClose ? 'Chat cerrado' : 'Devuelto al agente');
    onDone();
  };
  return (
    <ConfirmPrompt
      question={isClose ? CLOSE_QUESTION : RETURN_QUESTION}
      confirmLabel={isClose ? 'Cerrar chat' : 'Devolver al agente'}
      busy={flow.busy}
      onConfirm={() => void confirm()}
      onClose={onDone}
    />
  );
}

type Main = 'approve' | 'confirm' | 'take' | 'send';

// La única acción principal del detalle: aprobar un borrador, confirmar el pago, tomar un caso que espera o responder.
function mainAction(card: CaseCard | null, hasDraft: boolean, canConfirm: boolean): Main {
  if (hasDraft) return 'approve';
  if (card?.heldOrder && canConfirm && card.column === 'HELD') return 'confirm';
  return card?.column === 'WAITING_PERSON' && !card.takenBy ? 'take' : 'send';
}

// Todo lo que el detalle lee y hace: la tarjeta, los mensajes, las acciones y el diálogo de «Confirmar pago».
function useDetail(props: Props) {
  const loaded = useCaseCard(props.id);
  const feed = useChatFeed(props.id);
  const [notice, say] = useState('');
  const [asking, setAsking] = useState<Asking>(null);
  const flow = useActions(loaded, props, say);
  const refresh = async () => {
    await loaded.load();
    props.onChanged();
  };
  const confirm = useConfirmPayment({ readAt: () => loaded.readAt, refresh, say });
  const { card } = loaded;
  const draft = card?.draftId ? feed.messages.find((m) => m.id === card.draftId && m.status === 'DRAFT') : undefined;
  const main = mainAction(card, !!draft, props.canConfirm);
  return { loaded, feed, notice, say, asking, setAsking, flow, confirm, card, draft, main, refresh };
}

type Detail = ReturnType<typeof useDetail>;

function Top({ d, props }: { d: Detail; props: Props }) {
  const { card } = d;
  return (
    <>
      {card && <Header card={card} />}
      <Notices loaded={d.loaded} notice={d.notice} announce={d.feed.announce} />
      {card && (
        <CaseActions
          card={card}
          viewerId={props.viewerId}
          main={d.main === 'take'}
          flow={d.flow}
          onReturn={() => d.setAsking('return')}
          onClose={() => d.setAsking('close')}
        />
      )}
      {d.flow.error && <ErrorBanner>{d.flow.error}</ErrorBanner>}
    </>
  );
}

function Middle({ d, props }: { d: Detail; props: Props }) {
  const { card, draft } = d;
  const held = card?.heldOrder ?? null;
  const reviewed = (text: string) => {
    d.say(text);
    void d.feed.load();
    void d.refresh();
  };
  return (
    <>
      {card && held && (
        <HeldBlock
          order={held}
          now={d.loaded.readAt}
          main={d.main === 'confirm'}
          canConfirm={props.canConfirm}
          flow={d.flow}
          onConfirm={() => d.confirm.open(card, held)}
        />
      )}
      {draft && <DraftReview chatId={props.id} draft={draft} onReviewed={reviewed} />}
    </>
  );
}

function Bottom({ d, props }: { d: Detail; props: Props }) {
  const { card } = d;
  const sent = (message: ChatMessage) => {
    d.feed.add(message);
    void d.refresh();
  };
  return (
    <>
      <ChatMessages chatId={props.id} messages={d.feed.messages} />
      {card?.state !== 'CLOSED' && <ReplyBox chatId={props.id} main={d.main === 'send'} onSent={sent} />}
      {card && <Prompts asking={d.asking} flow={d.flow} card={card} onDone={() => d.setAsking(null)} />}
      <PaymentDialog confirm={d.confirm} />
    </>
  );
}

function Body(props: Props) {
  const d = useDetail(props);
  if (d.loaded.missing) return <p className="font-semibold">Este caso ya no existe</p>;
  return (
    <>
      <Top d={d} props={props} />
      <Middle d={d} props={props} />
      <Bottom d={d} props={props} />
    </>
  );
}

// El detalle de un caso en una hoja inferior en el teléfono y una ventana centrada en pantallas anchas.
export default function CaseDetail(props: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const style =
    'bg-surface mt-auto mb-0 max-h-[90dvh] w-full max-w-none overflow-y-auto rounded-t-3xl p-0 backdrop:bg-black/40 md:m-auto md:max-w-lg md:rounded-3xl';
  return (
    <dialog ref={ref} onClose={props.onClose} aria-label="Detalle del caso" className={style}>
      <div className="pb-safe flex flex-col gap-4 p-5">
        <Body {...props} />
        <Button variant="secondary" block onClick={() => ref.current?.close()}>
          Volver a Casos
        </Button>
      </div>
    </dialog>
  );
}
