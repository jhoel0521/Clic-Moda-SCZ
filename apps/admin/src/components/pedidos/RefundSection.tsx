import { useEffect, useId, useRef, useState, type MouseEvent } from 'react';
import type { Order } from '../../lib/orders';
import {
  oldestDue,
  qrChatLink,
  reasonText,
  refundDateText,
  refundNoteText,
  refundStateText,
  shownRefunds,
  type Refund,
  type SettleRefundBody,
  type VoidRefundBody,
} from '../../lib/refunds';
import Icon from '../comunes/Icon';
import { ErrorBanner } from '../ui/alert';
import { Button, buttonVariants } from '../ui/button';
import { Card } from '../ui/card';
import RefundDialog from './RefundDialog';
import type { Failure, RefundResult } from './useOrderActions';
import VoidRefundDialog from './VoidRefundDialog';

// El bloque «Devolución» de la página del pedido (D7): después de los pasos y antes de los pares. Una tarjeta por
// devolución que no se quitó (y las quitadas que siguen a la vista), con su motivo, su monto y su fecha.
// «Registrar devolución» y «No hay nada que devolver» abren su hoja; «Corregir» la vuelve a «Por devolver» sin
// preguntar. Despacho lo ve sin botones.

type Sheet = { kind: 'done' | 'void'; refund: Refund };

interface Props {
  order: Order;
  canOperate: boolean;
  busy: boolean;
  // Un fallo de una devolución: con una hoja abierta es de la hoja; sin hoja, de «Corregir» o del «Deshacer».
  failure: Failure | null;
  onRegister: (no: number, body: SettleRefundBody) => Promise<RefundResult>;
  onReopen: (no: number, at: string) => Promise<RefundResult>;
  onVoid: (no: number, body: VoidRefundBody) => Promise<RefundResult>;
  // Al abrir o cerrar una hoja, el fallo de la vez anterior ya no se dice.
  onDismiss?: () => void;
}

// La hora que «Corregir» manda: la del registro o la de la quita que se ve. Una de pares quitada no se corrige.
const seenAt = (refund: Refund): string | null => {
  if (refund.status === 'DONE') return refund.doneAt;
  return refund.status === 'VOID' && refund.kind !== 'PAIRS' ? refund.voidedAt : null;
};

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

interface CardProps {
  refund: Refund;
  order: Order;
  many: boolean;
}

// Lo que dice una tarjeta: con dos o más, el motivo es su título; con una, va junto a la fecha.
function RefundFacts({ refund, order, many }: CardProps) {
  const reason = reasonText(refund, order);
  const date = refundDateText(refund);
  const note = refundNoteText(refund);
  return (
    <div className="flex min-w-0 flex-col gap-1">
      {many && <h3 className="font-semibold break-words">{reason}</h3>}
      <p className="text-lg font-bold">{refundStateText(refund)}</p>
      <p className="text-muted text-sm break-words">{many ? capital(date) : `${reason}, ${date}`}</p>
      {note && <p className="text-sm break-words">{note}</p>}
    </div>
  );
}

interface ActionsProps {
  refund: Refund;
  order: Order;
  main: boolean;
  busy: boolean;
  onSheet: (sheet: Sheet, event: MouseEvent<HTMLButtonElement>) => void;
  onReopen: (refund: Refund) => void;
}

// «Pedirle su QR» abre el chat con el texto escrito, sin enviarlo. Sale una sola vez: en la tarjeta principal.
function AskQr({ order }: { order: Order }) {
  return (
    <a
      href={qrChatLink(order)}
      target="_blank"
      rel="noreferrer"
      className={buttonVariants({ variant: 'secondary', block: true })}
    >
      <Icon name="chat" /> Pedirle su QR
    </a>
  );
}

function DueActions({ refund, order, main, busy, onSheet }: Omit<ActionsProps, 'onReopen'>) {
  const open = (kind: Sheet['kind']) => (event: MouseEvent<HTMLButtonElement>) => onSheet({ kind, refund }, event);
  return (
    <div className="flex flex-col gap-3">
      <Button block variant={main ? 'primary' : 'secondary'} aria-disabled={busy || undefined} onClick={open('done')}>
        Registrar devolución
      </Button>
      {main && <AskQr order={order} />}
      {/* Enlace abajo y alineado con el texto de la tarjeta (`pl-0`); 16 px lo separan de la acción principal. */}
      <Button variant="ghost" className="mt-1 self-start pl-0" aria-disabled={busy || undefined} onClick={open('void')}>
        No hay nada que devolver
      </Button>
    </div>
  );
}

function RefundActions(props: ActionsProps) {
  const { refund, busy, onReopen } = props;
  if (refund.status === 'DUE') return <DueActions {...props} />;
  if (!seenAt(refund)) return null;
  return (
    <Button
      variant="secondary"
      className="self-start"
      aria-disabled={busy || undefined}
      onClick={() => onReopen(refund)}
    >
      Corregir
    </Button>
  );
}

// El foco vuelve a quien abrió la hoja; si ya no está (se registró), al título del bloque.
function useSheet(onDismiss?: () => void) {
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (sheet || !opener.current) return;
    (opener.current.isConnected ? opener.current : title.current)?.focus();
    opener.current = null;
  }, [sheet]);
  const open = (next: Sheet, event: MouseEvent<HTMLButtonElement>) => {
    onDismiss?.();
    opener.current = event.currentTarget;
    setSheet(next);
  };
  const close = () => {
    onDismiss?.();
    setSheet(null);
  };
  return { sheet, open, close, setSheet, title };
}

type SheetState = ReturnType<typeof useSheet>;

interface SheetsProps extends Props {
  state: SheetState;
}

// Las dos hojas se montan solo al abrirse: así cada una fija su `key` al abrirse y una nueva trae otra.
function Sheets({ state, order, busy, failure, onRegister, onVoid }: SheetsProps) {
  const { sheet } = state;
  if (!sheet) return null;
  const finish = (result: RefundResult) => {
    if (result !== 'failed') state.setSheet(null);
  };
  const no = sheet.refund.no;
  const common = { order, refund: sheet.refund, busy, failure, onClose: state.close };
  if (sheet.kind === 'done') {
    return <RefundDialog {...common} onSubmit={(body) => void onRegister(no, body).then(finish)} />;
  }
  return <VoidRefundDialog {...common} onSubmit={(body) => void onVoid(no, body).then(finish)} />;
}

function RefundCards({ props, state }: { props: Props; state: SheetState }) {
  const { order, canOperate, busy } = props;
  const refunds = shownRefunds(order);
  const main = oldestDue(refunds);
  const reopen = (refund: Refund) => {
    const at = seenAt(refund);
    if (at && !busy) void props.onReopen(refund.no, at);
  };
  const onSheet = (sheet: Sheet, event: MouseEvent<HTMLButtonElement>) => (busy ? undefined : state.open(sheet, event));
  return (
    <>
      {refunds.map((refund) => (
        <Card key={refund.no} className="flex flex-col gap-4 p-4" data-refund={refund.no}>
          <RefundFacts refund={refund} order={order} many={refunds.length > 1} />
          {canOperate && (
            <RefundActions {...{ refund, order, busy, onSheet }} main={refund === main} onReopen={reopen} />
          )}
        </Card>
      ))}
    </>
  );
}

export default function RefundSection(props: Props) {
  const state = useSheet(props.onDismiss);
  const titleId = useId();
  if (shownRefunds(props.order).length === 0) return null;
  const blockFailure = state.sheet ? null : props.failure;
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <h2 id={titleId} ref={state.title} tabIndex={-1} className="text-lg font-bold">
        Devolución
      </h2>
      <RefundCards props={props} state={state} />
      {blockFailure && <ErrorBanner>{blockFailure.text}</ErrorBanner>}
      <Sheets {...props} state={state} failure={state.sheet ? props.failure : null} />
    </section>
  );
}
