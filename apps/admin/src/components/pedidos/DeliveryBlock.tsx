import { useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { ApiError, api, type FieldIssue } from '../../lib/client-api';
import {
  nextDeliveryAction,
  normalizeOrder,
  receiverName,
  type DeliveryAction,
  type Order,
  type RawOrder,
} from '../../lib/orders';
import ConfirmDialog from './ConfirmDialog';
import DeliveryStep from './DeliveryStep';
import Icon from '../comunes/Icon';
import { Button } from '../ui/button';
import { ErrorBanner } from '../ui/alert';
import { TextAreaField } from '../ui/textarea';

const MODES = { PICKUP: 'Recojo en el showroom', DELIVERY: 'A domicilio' } as const;
const NETWORK = 'No se pudo guardar. Revisa la conexión';
const MISSING = 'Falta la dirección de entrega. Pídela por el chat.';
const DELIVERED_TEXT = 'Este pedido ya se entregó: no se puede cambiar la entrega';
const CLOSED_TEXT = 'Este pedido ya no admite cambios en la entrega';
const NO_LONGER = 'Este pedido ya no admite esa acción';
const DELIVER_NOTE = 'Márcalo cuando el pedido esté en sus manos, también si va a domicilio.';

interface Problem {
  text: string;
  issues: FieldIssue[];
  retry?: () => void;
}

// El motivo de un 409 en palabras, según cómo quedó el pedido al leerlo de nuevo.
function conflictText(order: Order): string {
  if (order.deliveryStatus === 'DELIVERED') return DELIVERED_TEXT;
  if (order.status === 'CANCELLED' || order.status === 'REJECTED') return CLOSED_TEXT;
  return nextDeliveryAction(order) === 'address' ? MISSING : NO_LONGER;
}

interface Hooks {
  order: Order;
  setOrder: (order: Order) => void;
  onChanged: () => void;
}

// Con 409 vuelve a leer el pedido y explica; con 422 deja los motivos por campo; sin respuesta dice que revise la conexión.
async function explain(failure: unknown, hooks: Hooks, retry: () => void): Promise<Problem> {
  if (!(failure instanceof ApiError)) return { text: NETWORK, issues: [], retry };
  if (failure.status !== 409) return { text: failure.message, issues: failure.issues };
  try {
    const fresh = normalizeOrder(await api<RawOrder>('GET', `orders/${hooks.order.id}`));
    hooks.setOrder(fresh);
    return { text: conflictText(fresh), issues: [] };
  } catch {
    return { text: NETWORK, issues: [], retry };
  }
}

interface Feedback {
  pending: boolean;
  problem: Problem | null;
  announce: string;
  done: number;
}

const IDLE: Feedback = { pending: false, problem: null, announce: '', done: 0 };

// Envía una sola petición por vez (esas rutas no leen Idempotency-Key); `done` cuenta los éxitos para llevar el foco.
function useDelivery(hooks: Hooks) {
  const [feedback, setFeedback] = useState(IDLE);
  const busy = useRef(false);
  const patch = (changes: Partial<Feedback>) => setFeedback((previous) => ({ ...previous, ...changes }));
  const run = async (call: () => Promise<RawOrder>, said = ''): Promise<boolean> => {
    if (busy.current) return false;
    busy.current = true;
    patch({ pending: true, problem: null });
    try {
      hooks.setOrder(normalizeOrder(await call()));
      hooks.onChanged();
      setFeedback((previous) => ({ ...previous, announce: said, done: previous.done + 1 }));
      return true;
    } catch (failure) {
      patch({ problem: await explain(failure, hooks, () => void run(call, said)) });
      return false;
    } finally {
      busy.current = false;
      patch({ pending: false });
    }
  };
  return { ...feedback, run };
}

const markCall = (id: string, path: 'prepared' | 'delivered') => () => api<RawOrder>('POST', `orders/${id}/${path}`);
const saveCall = (id: string, deliveryMode: Order['deliveryMode'], address: string | null) => () =>
  api<RawOrder>('PUT', `orders/${id}/delivery`, { deliveryMode, address });

interface FormProps {
  order: Order;
  pending: boolean;
  issues: FieldIssue[];
  onSave: (mode: Order['deliveryMode'], address: string | null) => void;
  onDiscard: () => void;
}

interface RadiosProps {
  mode: Order['deliveryMode'];
  onChange: (mode: Order['deliveryMode']) => void;
}

function ModeRadios({ mode, onChange }: RadiosProps) {
  const name = useId();
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-semibold">¿Cómo se entrega?</legend>
      {(Object.keys(MODES) as (keyof typeof MODES)[]).map((key) => (
        <label key={key} className="border-border bg-surface flex min-h-12 items-center gap-3 rounded-xl border px-4">
          <input
            type="radio"
            name={name}
            checked={mode === key}
            onChange={() => onChange(key)}
            className="accent-action size-5"
          />
          {MODES[key]}
        </label>
      ))}
    </fieldset>
  );
}

interface AddressProps {
  value: string;
  issues: FieldIssue[];
  onChange: (value: string) => void;
}

// El error de la API va bajo el campo y el foco pasa al campo.
function AddressField({ value, issues, onChange }: AddressProps) {
  const area = useRef<HTMLTextAreaElement>(null);
  const error = issues.find((issue) => issue.field === 'address')?.message ?? null;
  useLayoutEffect(() => {
    if (issues.length > 0) area.current?.focus();
  }, [issues]);
  return (
    <TextAreaField
      ref={area}
      label="Dirección de entrega"
      hint="Calle, número, zona y una referencia"
      value={value}
      error={error}
      maxLength={300}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

// Se valida al guardar, no al escribir; lo escrito se conserva con cualquier error. Antes del pago la acción principal de la vista es el pago, así que «Guardar» queda secundaria.
function DeliveryForm({ order, pending, issues, onSave, onDiscard }: FormProps) {
  const [mode, setMode] = useState(order.deliveryMode);
  const [address, setAddress] = useState(order.contact.deliveryAddress ?? '');
  const submit = (event: { preventDefault: () => void }) => {
    event.preventDefault();
    onSave(mode, mode === 'DELIVERY' ? address : null);
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <ModeRadios mode={mode} onChange={setMode} />
      {mode === 'DELIVERY' && <AddressField value={address} issues={issues} onChange={setAddress} />}
      <Button type="submit" block variant={order.status === 'PAID' ? 'primary' : 'secondary'} disabled={pending}>
        {pending ? 'Guardando…' : 'Guardar'}
      </Button>
      <Button block variant="secondary" onClick={onDiscard}>
        Descartar
      </Button>
    </form>
  );
}

const ACTION_TEXT: Record<DeliveryAction, string> = {
  address: 'Agregar dirección de entrega',
  prepare: 'Marcar preparado',
  deliver: 'Marcar entregado',
};

interface Props {
  order: Order;
  canOperate: boolean;
  setOrder: (order: Order) => void;
  onChanged: () => void;
}

function Facts({ order }: { order: Order }) {
  const { deliveryAddress } = order.contact;
  const missing = order.status === 'PAID' && order.deliveryMode === 'DELIVERY' && !deliveryAddress;
  return (
    <div className="flex flex-col gap-1">
      <p className="font-medium">{MODES[order.deliveryMode]}</p>
      {deliveryAddress && <p>{`Dirección de entrega: ${deliveryAddress}`}</p>}
      {missing && (
        <p className="text-warning flex items-start gap-2 font-semibold">
          <Icon name="alert" className="mt-0.5 size-5 shrink-0" />
          {MISSING}
        </p>
      )}
    </div>
  );
}

function Closing({ order }: { order: Order }) {
  if (order.deliveryStatus !== 'DELIVERED') return null;
  return (
    <a
      href="?grupo=pagados&entrega=preparados"
      className="text-link inline-flex min-h-12 items-center font-semibold underline"
    >
      Volver a Preparados
    </a>
  );
}

function Problems({ problem, inField }: { problem: Problem | null; inField: boolean }) {
  const shownInField = inField && problem?.issues.some((issue) => issue.field === 'address');
  if (!problem || shownInField) return null;
  return (
    <>
      <ErrorBanner>{problem.text}</ErrorBanner>
      {problem.retry && (
        <Button variant="secondary" block onClick={problem.retry}>
          Reintentar
        </Button>
      )}
    </>
  );
}

interface ActionsProps {
  action: DeliveryAction | null;
  canEdit: boolean;
  pending: boolean;
  primary: RefObject<HTMLButtonElement | null>;
  onAction: () => void;
  onEdit: () => void;
}

// Una sola acción principal; «Editar entrega» queda secundaria, a 16 px.
function Actions({ action, canEdit, pending, primary, onAction, onEdit }: ActionsProps) {
  return (
    <div className="flex flex-col gap-4">
      {action && (
        <Button key={action} ref={primary} block disabled={pending} onClick={onAction}>
          {pending && action === 'prepare' ? 'Guardando…' : ACTION_TEXT[action]}
        </Button>
      )}
      {canEdit && (
        <Button block variant="secondary" disabled={pending} onClick={onEdit}>
          Editar entrega
        </Button>
      )}
    </div>
  );
}

// Tras marcar un paso, el foco pasa a la acción nueva o, si ya no hay, al texto del paso.
function useFocusAfter(done: number) {
  const primary = useRef<HTMLButtonElement>(null);
  const step = useRef<HTMLParagraphElement>(null);
  // Layout: el foco se mueve cuando la acción nueva ya está montada, antes de que el navegador pinte.
  useLayoutEffect(() => {
    if (done > 0) (primary.current ?? step.current)?.focus();
  }, [done]);
  return { primary, step };
}

function useBlockState({ order, setOrder, onChanged }: Props) {
  const delivery = useDelivery({ order, setOrder, onChanged });
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  const refs = useFocusAfter(delivery.done);
  const action = nextDeliveryAction(order);
  const onAction = () => {
    if (action === 'address') setEditing(true);
    else if (action === 'prepare') void delivery.run(markCall(order.id, 'prepared'), `Pedido ${order.code} preparado`);
    else setAsking(true);
  };
  const save = async (mode: Order['deliveryMode'], address: string | null) => {
    if (await delivery.run(saveCall(order.id, mode, address))) setEditing(false);
  };
  const deliver = async () => {
    await delivery.run(markCall(order.id, 'delivered'), `Pedido ${order.code} entregado`);
    setAsking(false);
  };
  const closeAsk = () => {
    setAsking(false);
    refs.primary.current?.focus();
  };
  return { delivery, refs, action, editing, setEditing, asking, onAction, save, deliver, closeAsk };
}

// El bloque no se muestra en un pedido cancelado o rechazado, ni antes del pago a quien no opera.
const isVisible = (order: Order, canOperate: boolean): boolean =>
  order.status === 'PAID' || (canOperate && order.status !== 'CANCELLED' && order.status !== 'REJECTED');

function AskDelivered({ order, busy, onConfirm, onClose }: AskProps) {
  return (
    <ConfirmDialog
      title={`¿${receiverName(order)} ya recibió el pedido ${order.code}?`}
      message={DELIVER_NOTE}
      code={order.code}
      totalCents={order.totalCents}
      confirmLabel="Marcar entregado"
      busy={busy}
      onConfirm={onConfirm}
      onClose={onClose}
    />
  );
}

interface AskProps {
  order: Order;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

interface BodyProps {
  order: Order;
  ui: ReturnType<typeof useBlockState>;
  canEdit: boolean;
}

function FormOrActions({ order, ui, canEdit }: BodyProps) {
  const { delivery, refs } = ui;
  if (ui.editing && canEdit) {
    return (
      <DeliveryForm
        order={order}
        pending={delivery.pending}
        issues={delivery.problem?.issues ?? []}
        onSave={(mode, address) => void ui.save(mode, address)}
        onDiscard={() => ui.setEditing(false)}
      />
    );
  }
  return (
    <Actions
      action={ui.action}
      canEdit={canEdit}
      pending={delivery.pending}
      primary={refs.primary}
      onAction={ui.onAction}
      onEdit={() => ui.setEditing(true)}
    />
  );
}

function BlockBody({ order, ui, canEdit }: BodyProps) {
  const { delivery, refs } = ui;
  return (
    <>
      <Facts order={order} />
      {order.status === 'PAID' && (
        <p ref={refs.step} tabIndex={-1}>
          <DeliveryStep order={order} />
        </p>
      )}
      <p role="status" className="sr-only">
        {delivery.announce}
      </p>
      <Problems problem={delivery.problem} inField={ui.editing && canEdit} />
      <FormOrActions order={order} ui={ui} canEdit={canEdit} />
    </>
  );
}

export default function DeliveryBlock(props: Props) {
  const { order, canOperate } = props;
  const ui = useBlockState(props);
  if (!isVisible(order, canOperate)) return null;
  const canEdit = order.deliveryStatus !== 'DELIVERED' && (order.status === 'PAID' || canOperate);
  return (
    <section aria-labelledby="delivery-title" className="border-line flex flex-col gap-3 rounded-2xl border p-4">
      <h3 id="delivery-title" className="text-lg font-bold">
        Entrega
      </h3>
      <BlockBody order={order} ui={ui} canEdit={canEdit} />
      <Closing order={order} />
      {ui.asking && (
        <AskDelivered
          order={order}
          busy={ui.delivery.pending}
          onConfirm={() => void ui.deliver()}
          onClose={ui.closeAsk}
        />
      )}
    </section>
  );
}
