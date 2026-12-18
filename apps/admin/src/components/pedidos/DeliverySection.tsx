import { useRef, type RefObject } from 'react';
import { MISSING_ADDRESS_PAGE, MODE_TEXT, pickupText, subjectOfOrder } from '../../lib/delivery-steps';
import type { Order } from '../../lib/orders';
import Icon from '../comunes/Icon';
import { ErrorBanner } from '../ui/alert';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import DeliveryForm from './DeliveryForm';
import { useReturnFocus } from './focus-main';
import type { DeliveryBody, Failure, OrderActions } from './useOrderActions';

// De dónde se abrió el formulario: «Cambiar», o la acción principal «Agregar dirección de entrega».
export type Editing = 'edit' | 'address' | null;

const NONE: Failure['issues'] = [];
const FIELDS = ['address', 'city', 'recipientName', 'recipientPhone', 'pickupAt'];

// El bloque no se muestra en un pedido cancelado o rechazado, ni antes del pago a quien no opera.
export const isDeliveryVisible = (order: Order, canOperate: boolean): boolean =>
  order.status === 'PAID' || (canOperate && order.status !== 'CANCELLED' && order.status !== 'REJECTED');

// Se edita hasta que se entrega o se cierra.
const isEditable = (order: Order, canOperate: boolean): boolean =>
  order.deliveryStatus !== 'DELIVERED' &&
  order.deliveryStatus !== 'RETURNED' &&
  (order.status === 'PAID' || canOperate);

// Lo propio de la modalidad: la cita, la dirección de entrega o la ciudad.
function modeDetail(order: Order): string | null {
  if (order.deliveryMode === 'PICKUP') {
    return order.pickupAt ? `Cita: ${pickupText(order.pickupAt, Date.now())}` : pickupText(null, Date.now());
  }
  if (order.deliveryMode === 'TERMINAL') return order.contact.city ? `Ciudad: ${order.contact.city}` : null;
  return order.contact.deliveryAddress ? `Dirección de entrega: ${order.contact.deliveryAddress}` : null;
}

const receiverLine = (order: Order): string | null => {
  const { recipientName, recipientPhone } = order.contact;
  const who = [recipientName, recipientPhone].filter(Boolean).join(' · ');
  return who ? `Recibe: ${who}` : null;
};

function Facts({ order }: { order: Order }) {
  const missing = subjectOfOrder(order)?.missingAddress ?? false;
  const lines = [modeDetail(order), receiverLine(order)].filter((line): line is string => line !== null);
  return (
    <div className="flex flex-col gap-1">
      <p className="font-medium">{MODE_TEXT[order.deliveryMode]}</p>
      {lines.map((line) => (
        <p key={line} className="break-words">
          {line}
        </p>
      ))}
      {missing && (
        <p className="text-warning flex items-start gap-2 font-semibold">
          <Icon name="alert" className="mt-0.5 size-5 shrink-0" />
          {MISSING_ADDRESS_PAGE}
        </p>
      )}
    </div>
  );
}

interface HeaderProps {
  canEdit: boolean;
  editing: boolean;
  changeRef: RefObject<HTMLButtonElement | null>;
  onChange: () => void;
}

function Header({ canEdit, editing, changeRef, onChange }: HeaderProps) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 id="delivery-title" className="text-lg font-bold">
        Entrega
      </h2>
      {canEdit && !editing && (
        <Button ref={changeRef} variant="ghost" onClick={onChange}>
          Cambiar
        </Button>
      )}
    </div>
  );
}

// Un error de campo se dice junto a su campo; el resto (conexión, 409) en un aviso. Sin «Reintentar»: «Guardar»
// ya reintenta con lo que hay escrito.
function Problem({ failure, inField }: { failure: Failure | null; inField: boolean }) {
  if (!failure) return null;
  const shown = failure.issues.length > 0 && failure.issues.every((issue) => FIELDS.includes(issue.field));
  if (inField && shown) return null;
  return <ErrorBanner>{failure.text}</ErrorBanner>;
}

// Tras guardar o descartar, el foco vuelve a quien abrió el formulario: «Cambiar» o la acción principal.
function useDeliveryFocus(editing: Editing, changeRef: RefObject<HTMLButtonElement | null>) {
  const from = useRef<Editing>(editing);
  if (editing) from.current = editing;
  useReturnFocus(editing !== null, from.current === 'address' ? { current: null } : changeRef);
}

interface Props {
  order: Order;
  canOperate: boolean;
  page: OrderActions;
  editing: Editing;
  onEditing: (next: Editing) => void;
  // Sin otra acción principal en la página, «Guardar» lo es.
  primary: boolean;
}

interface ContentProps {
  order: Order;
  page: OrderActions;
  failure: Failure | null;
  editing: Editing;
  primary: boolean;
  onEditing: (next: Editing) => void;
}

// Los datos de la entrega o, con el formulario abierto, el formulario (que guarda y se cierra).
function Content({ order, page, failure, editing, primary, onEditing }: ContentProps) {
  const save = async (body: DeliveryBody) => {
    if (await page.saveDelivery(body)) onEditing(null);
  };
  if (editing === null) return <Facts order={order} />;
  return (
    <DeliveryForm
      order={order}
      pending={page.pending === 'delivery'}
      issues={failure?.issues ?? NONE}
      primary={primary}
      focusAddress={editing === 'address'}
      onSave={(body) => void save(body)}
      onDiscard={() => onEditing(null)}
    />
  );
}

export default function DeliverySection({ order, canOperate, page, editing, onEditing, primary }: Props) {
  const changeRef = useRef<HTMLButtonElement>(null);
  const canEdit = isEditable(order, canOperate);
  const shown = canEdit ? editing : null;
  const failure = page.failure?.scope === 'delivery' ? page.failure : null;
  useDeliveryFocus(shown, changeRef);
  if (!isDeliveryVisible(order, canOperate)) return null;
  return (
    <Card aria-labelledby="delivery-title" role="region" className="flex flex-col gap-3 p-4">
      <Header canEdit={canEdit} editing={shown !== null} changeRef={changeRef} onChange={() => onEditing('edit')} />
      <Content order={order} page={page} failure={failure} editing={shown} primary={primary} onEditing={onEditing} />
      <Problem failure={failure} inField={shown !== null} />
    </Card>
  );
}
