import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { backAction, subjectOfOrder } from '../../lib/delivery-steps';
import { STATUS_TEXT, type Order } from '../../lib/orders';
import { backLinkFrom, DEFAULT_BACK, fallbackBack, followBack, type BackLink } from '../../lib/return-place';
import { ErrorBanner } from '../ui/alert';
import { Badge } from '../ui/badge';
import { Button, buttonVariants } from '../ui/button';
import { EmptyState } from '../ui/empty';
import { ToastProvider } from '../ui/toast';
import ActionBar, {
  AskDialog,
  EndActions,
  pageAction,
  StepBackButton,
  type AskKind,
  type PageAction,
} from './ActionBar';
import DeliverySection, { type Editing } from './DeliverySection';
import { focusMain } from './focus-main';
import OrderHistory from './OrderHistory';
import OrderProblem, { ProblemNotice } from './OrderProblem';
import OrderSteps from './OrderSteps';
import OrderSummary from './OrderSummary';
import OrderTexts from './OrderTexts';
import OpenRefundDialog from './OpenRefundDialog';
import RefundSection from './RefundSection';
import ReturnDialog from './ReturnDialog';
import {
  isOrderId,
  useOrderActions,
  type Failure,
  type OrderActions,
  type PayKind,
  type ReturnBody,
} from './useOrderActions';
import type { OpenRefundBody } from '../../lib/refunds';

// La página de un pedido (D11): de arriba abajo, los pasos, el aviso o el problema, la devolución, los pares, la
// clienta y la entrega, las notas, «Volver a…» y «Tengo un problema», el historial y, al final, lo que pesa más.

function NotFound() {
  return (
    <EmptyState title="No encontramos este pedido" icon="receipt">
      <a href="/pedidos" className={buttonVariants({ variant: 'secondary' })}>
        Pedidos
      </a>
    </EmptyState>
  );
}

// Hasta que el pedido se lee, el enlace de arriba dice «‹ Pedidos»; el efecto lo corrige con el `referrer` (D12).
function useBackLink(order: Order | null): BackLink {
  const [link, setLink] = useState<BackLink>(DEFAULT_BACK);
  const latest = useRef(order);
  useEffect(() => {
    latest.current = order;
  });
  const loaded = order !== null;
  useEffect(() => {
    const referred = backLinkFrom(document.referrer, window.location.origin, window.history.length);
    const next = referred ?? (latest.current ? fallbackBack(latest.current) : null);
    if (next) setLink(next);
  }, [loaded]);
  return link;
}

function TopLink({ link }: { link: BackLink }) {
  return (
    <a
      href={link.href}
      onClick={(event) => followBack(link, event)}
      className="text-link inline-flex min-h-12 items-center self-start font-semibold"
    >
      {link.label}
    </a>
  );
}

function Waiting({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  if (!error) return <p className="text-muted">Cargando…</p>;
  return (
    <>
      <ErrorBanner>{error}</ErrorBanner>
      <Button variant="secondary" onClick={onRetry}>
        Reintentar
      </Button>
    </>
  );
}

// El código y, antes del pago, el estado en palabras. Pagado, lo dice la línea de pasos.
function OrderHeader({ order }: { order: Order }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <h2 data-order-title tabIndex={-1} className="text-xl font-bold">
        {order.code}
      </h2>
      {order.status !== 'PAID' && <Badge tone="brand">{STATUS_TEXT[order.status]}</Badge>}
    </div>
  );
}

function Progress({ phase }: { phase: OrderActions['phase'] }) {
  if (phase === 'confirming') {
    return (
      <p role="status" className="text-muted font-semibold">
        Confirmando…
      </p>
    );
  }
  if (phase !== 'slow') return null;
  return (
    <p role="status" className="text-warning font-semibold">
      Sigue confirmando; revisa en un momento
    </p>
  );
}

// Los errores de un paso, del pago o del cierre ajeno; los de la entrega y los textos van junto a lo suyo.
function PageFailure({ failure }: { failure: Failure | null }) {
  if (!failure || !['page', 'step', 'pay'].includes(failure.scope)) return null;
  return (
    <>
      <ErrorBanner>{failure.text}</ErrorBanner>
      {failure.retry && (
        <Button variant="secondary" block onClick={failure.retry}>
          Reintentar
        </Button>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Lo que la página recuerda: el formulario abierto, la ventana abierta y adónde va el foco

// Tras un paso, o al terminar una ventana, el foco pasa a la acción siguiente, a la línea de pasos o al código.
function useFocusAfter(tick: number) {
  useLayoutEffect(() => {
    if (tick > 0) focusMain();
  }, [tick]);
}

// Si otra persona ya cerró el pedido, la página lo dice y la ventana de cierre se va, con el foco en la acción.
function useCloseOnConflict(failure: Failure | null, done: () => void) {
  useEffect(() => {
    if (failure?.scope === 'page') done();
  }, [failure]);
}

function useBodyState(order: Order, canOperate: boolean, page: OrderActions) {
  const [editing, setEditing] = useState<Editing>(null);
  const [ask, setAsk] = useState<AskKind | null>(null);
  const [closed, setClosed] = useState(0);
  const stepsRef = useRef<HTMLElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const action = pageAction(order, canOperate);
  useFocusAfter(page.said.tick + closed);
  const act = (next: PageAction) => {
    if (next.kind === 'advance') void page.advance(next.route);
    else if (next.kind === 'solve') void page.solve();
    else if (next.kind === 'address') setEditing('address');
    else setAsk('confirm-payment');
  };
  const done = () => {
    setAsk(null);
    setClosed((last) => last + 1);
  };
  useCloseOnConflict(page.failure, done);
  return { editing, setEditing, ask, setAsk, done, stepsRef, buttonRef, action, act };
}

type Ui = ReturnType<typeof useBodyState>;

interface PartProps {
  order: Order;
  canOperate: boolean;
  page: OrderActions;
  ui: Ui;
}

function Top({ order, canOperate, page, ui }: PartProps) {
  const saving = page.pending === 'step' && ui.action?.kind !== 'pay';
  return (
    <>
      <OrderHeader order={order} />
      <OrderSteps order={order} focusRef={ui.stepsRef} />
      <ProblemNotice order={order} history={page.history} canOperate={canOperate} />
      <PageFailure failure={page.failure} />
      <Progress phase={page.phase} />
      <ActionBar action={ui.action} saving={saving} locked={page.cooling} buttonRef={ui.buttonRef} onAct={ui.act} />
    </>
  );
}

// «Volver a…» y «Tengo un problema», antes del historial.
function Secondary({ order, page }: { order: Order; page: OrderActions }) {
  const subject = subjectOfOrder(order);
  return (
    <>
      <StepBackButton
        back={subject ? backAction(subject) : null}
        busy={page.pending === 'step'}
        onBack={(back) => void page.stepBack(back)}
      />
      <OrderProblem order={order} page={page} />
    </>
  );
}

// El bloque «Devolución», después de los pasos y antes de los pares; también en un pedido cancelado o rechazado.
// Con la hoja de anotar abierta, el fallo es de esa hoja y no del bloque.
function Refunds({ order, canOperate, page, ui }: PartProps) {
  const mine = page.failure?.scope === 'refund' && ui.ask !== 'open-refund';
  return (
    <RefundSection
      order={order}
      canOperate={canOperate}
      busy={page.pending === 'refund'}
      failure={mine ? page.failure : null}
      onRegister={page.registerRefund}
      onReopen={page.reopenRefund}
      onVoid={page.voidRefund}
      onDismiss={page.dismiss}
    />
  );
}

function Middle({ order, canOperate, page, ui }: PartProps) {
  const edit = (next: Editing) => {
    page.dismiss();
    ui.setEditing(next);
  };
  return (
    <>
      <Refunds order={order} canOperate={canOperate} page={page} ui={ui} />
      <OrderSummary order={order} />
      <DeliverySection
        order={order}
        canOperate={canOperate}
        page={page}
        editing={ui.editing}
        onEditing={edit}
        primary={ui.action === null}
      />
      <OrderTexts order={order} page={page} />
      <Secondary order={order} page={page} />
    </>
  );
}

interface DialogsProps {
  order: Order;
  page: OrderActions;
  ask: AskKind | null;
  onAsk: (ask: AskKind | null) => void;
  onDone: () => void;
}

// «Anotar dinero por devolver»: con un 409 la hoja se cierra y la página lo dice; con otro error sigue abierta.
function OpenRefund({ order, page, onAsk, onDone }: Omit<DialogsProps, 'ask'>) {
  const failure = page.failure?.scope === 'refund' ? page.failure : null;
  const send = async (body: OpenRefundBody) => {
    if ((await page.openRefund(body)) !== 'failed') onDone();
  };
  const busy = page.pending === 'refund';
  const close = () => onAsk(null);
  return (
    <OpenRefundDialog
      order={order}
      busy={busy}
      failure={failure}
      onSubmit={(body) => void send(body)}
      onClose={close}
    />
  );
}

// Las ventanas que quedan: confirmar el pago, cancelar, anotar dinero por devolver y cerrar con devolución. Se
// cierran al terminar. Registrar y quitar una devolución viven en su bloque.
function Dialogs({ order, page, ask, onAsk, onDone }: DialogsProps) {
  const close = () => onAsk(null);
  const pay = async (kind: PayKind) => {
    await page.settle(kind);
    onDone();
  };
  if (ask === 'open-refund') return <OpenRefund order={order} page={page} onAsk={onAsk} onDone={onDone} />;
  if (ask === 'return') {
    const failure = page.failure?.scope === 'return' ? page.failure : null;
    const send = async (body: ReturnBody) => {
      if (await page.returnOrder(body)) onDone();
    };
    const busy = page.pending === 'return';
    const submit = (body: ReturnBody) => void send(body);
    return <ReturnDialog order={order} busy={busy} failure={failure} onSubmit={submit} onClose={close} />;
  }
  if (!ask) return null;
  const busy = page.phase === 'sending';
  return <AskDialog ask={ask} order={order} busy={busy} onConfirm={() => void pay(ask)} onClose={close} />;
}

function Bottom({ order, canOperate, page, ui }: PartProps) {
  const ask = (next: AskKind | null) => {
    page.dismiss();
    ui.setAsk(next);
  };
  return (
    <>
      <OrderHistory items={page.history} />
      <EndActions order={order} canOperate={canOperate} phase={page.phase} onAsk={ask} />
      <p role="status" className="sr-only">
        {page.said.text}
      </p>
      <Dialogs order={order} page={page} ask={ui.ask} onAsk={ask} onDone={ui.done} />
    </>
  );
}

function Body(props: Omit<PartProps, 'ui'>) {
  const ui = useBodyState(props.order, props.canOperate, props.page);
  return (
    <>
      <Top {...props} ui={ui} />
      <Middle {...props} ui={ui} />
      <Bottom {...props} ui={ui} />
    </>
  );
}

interface Props {
  id: string;
  canOperate: boolean;
}

function LoadedPage({ id, canOperate }: Props) {
  const page = useOrderActions(id);
  const link = useBackLink(page.order);
  if (page.notFound) return <NotFound />;
  return (
    <div className="flex flex-col gap-5">
      <TopLink link={link} />
      {page.order ? (
        <Body order={page.order} canOperate={canOperate} page={page} />
      ) : (
        <Waiting error={page.error} onRetry={page.retry} />
      )}
    </div>
  );
}

// Un id que no es uuid no existe: se dice sin llamar a la API.
function Page({ id, canOperate }: Props) {
  return isOrderId(id) ? <LoadedPage id={id} canOperate={canOperate} /> : <NotFound />;
}

export default function OrderPage(props: Props) {
  return (
    <ToastProvider single>
      <Page {...props} />
    </ToastProvider>
  );
}
