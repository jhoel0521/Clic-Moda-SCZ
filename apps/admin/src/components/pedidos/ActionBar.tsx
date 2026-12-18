import type { RefObject } from 'react';
import { mainAction, subjectOfOrder, type BackAction, type MainAction } from '../../lib/delivery-steps';
import { ACTIONABLE, canCancel, cancelMessage, type Order } from '../../lib/orders';
import { Button } from '../ui/button';
import ConfirmDialog from './ConfirmDialog';
import type { PayKind, Phase } from './useOrderActions';

// La acción principal de la página (D11): «Confirmar pago» antes del pago y, ya pagado, el paso que sigue.
// Cuando ya no hay ninguna (entregado o cerrado), no se pinta la barra y el menú vuelve solo.
export type PageAction = MainAction | { kind: 'pay'; label: string };

const PAY: PageAction = { kind: 'pay', label: 'Confirmar pago' };

// «Confirmar pago» solo lo ofrece quien opera; los pasos de la entrega, también Despacho.
export function pageAction(order: Order, canOperate: boolean): PageAction | null {
  const subject = subjectOfOrder(order);
  if (subject) return mainAction(subject);
  return canOperate && ACTIONABLE.includes(order.status) ? PAY : null;
}

interface Props {
  action: PageAction | null;
  // Se está guardando el paso: el botón dice «Guardando…» y no acepta otro toque.
  saving: boolean;
  // Los 500 ms tras una respuesta: el foco ya está en la acción siguiente y un toque seguido no la acepta.
  locked: boolean;
  buttonRef: RefObject<HTMLButtonElement | null>;
  onAct: (action: PageAction) => void;
}

const BAR =
  'glass pb-safe border-line fixed inset-x-0 bottom-0 z-30 border-t md:static md:z-auto md:border-t-0 md:bg-transparent';

// Fija abajo en el teléfono, con relleno de zona segura; desde 768 px queda en la página. El botón usa `aria-disabled`
// y no `disabled`: un botón apagado pierde el foco, y el foco acaba de llegar aquí.
export default function ActionBar({ action, saving, locked, buttonRef, onAct }: Props) {
  if (!action) return null;
  const busy = saving || locked;
  return (
    <div data-action-bar className={BAR}>
      <div className="mx-auto max-w-3xl px-4 py-3 md:max-w-none md:p-0">
        <Button
          key={action.label}
          ref={buttonRef}
          block
          aria-disabled={busy || undefined}
          onClick={() => (busy ? undefined : onAct(action))}
        >
          {saving ? 'Guardando…' : action.label}
        </Button>
      </div>
    </div>
  );
}

interface BackProps {
  back: BackAction | null;
  busy: boolean;
  onBack: (back: BackAction) => void;
}

// «Volver a Por preparar», «Volver a Listo» o «Volver a En camino»: nombra adónde vuelve.
export function StepBackButton({ back, busy, onBack }: BackProps) {
  if (!back) return null;
  return (
    <Button
      block
      variant="secondary"
      aria-disabled={busy || undefined}
      onClick={() => (busy ? undefined : onBack(back))}
    >
      {back.label}
    </Button>
  );
}

export type AskKind = PayKind | 'return' | 'open-refund';

interface EndProps {
  order: Order;
  canOperate: boolean;
  phase: Phase;
  onAsk: (kind: AskKind) => void;
}

const OPEN_STEPS = ['PENDING', 'PREPARED', 'SENT'];
const canClose = (order: Order): boolean => order.status === 'PAID' && OPEN_STEPS.includes(order.deliveryStatus);

// «Anotar dinero por devolver»: en un pedido pagado, en cualquier paso, y en uno cancelado o rechazado con el pago
// anotado (D7).
export const canOpenRefund = (order: Order): boolean =>
  order.status === 'PAID' || (['CANCELLED', 'REJECTED'].includes(order.status) && order.paymentClaimedAt !== null);

// Lo que pesa más va al final de la página, lejos de la acción principal: cancelar antes del pago y, pagado, anotar
// dinero por devolver y, debajo, cerrar con devolución (solo Atención y el Gerente).
export function EndActions({ order, canOperate, phase, onAsk }: EndProps) {
  const refund = canOpenRefund(order);
  const close = canClose(order);
  const cancel = canCancel(order);
  if (!canOperate || phase === 'sending' || phase === 'confirming' || (!refund && !close && !cancel)) return null;
  return (
    <div className="flex flex-col gap-4">
      {refund && (
        <Button block variant="secondary" onClick={() => onAsk('open-refund')}>
          Anotar dinero por devolver
        </Button>
      )}
      {close && (
        <Button block variant="secondary" onClick={() => onAsk('return')}>
          Cerrar con devolución
        </Button>
      )}
      {cancel && (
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

interface AskProps {
  ask: PayKind;
  order: Order;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

// Las dos ventanas que quedan: confirmar el pago y cancelar. Mueven dinero y no se deshacen.
export function AskDialog({ ask, order, busy, onConfirm, onClose }: AskProps) {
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
