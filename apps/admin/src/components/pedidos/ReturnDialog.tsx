import { useState, type MouseEvent } from 'react';
import { RETURN_REASON_TEXT, RETURN_REASONS } from '../../lib/delivery-steps';
import { money, type Order, type OrderLine, type ReturnReason } from '../../lib/orders';
import { pairsCents, payeeName, unitsLeft } from '../../lib/refunds';
import { ErrorBanner } from '../ui/alert';
import { Button } from '../ui/button';
import { Checkbox } from '../ui/checkbox';
import { Dialog } from '../ui/dialog';
import { SelectField } from '../ui/select';
import { TextAreaField } from '../ui/textarea';
import { backText } from './RestockNote';
import type { Failure, ReturnBody } from './useOrderActions';

// Cerrar con devolución (D1, D6 y order-refunds D7): el pedido pagado que no se puede entregar. Mueve dinero y no se
// deshace, así que es una ventana que pregunta; el resultado se lee después en la página. Toda devolución es en
// dinero: el cierre deja el monto «Por devolver» hasta que alguien lo registre.

export const ON_THE_ROAD =
  'Va en camino: ningún par vuelve a la venta. Si el par ya volvió, toca «Volver a Listo» y ciérralo desde ahí.';
export const MONEY_HINT = 'Escríbele para coordinarlo.';
export const WARNING = 'El dinero queda en «Por devolver» hasta que alguien lo registre. Esto no se puede deshacer.';

// «Hay que devolverle Bs 280,00 a Ana. Escríbele para coordinarlo.»: el precio de los pares que todavía van.
export const moneyText = (order: Pick<Order, 'contact' | 'lines'>): string =>
  `Hay que devolverle ${money(pairsCents(order.lines))} a ${payeeName(order)}. ${MONEY_HINT}`;

// Los pares apartados con otra devolución no se muestran ni se cuentan.
const linesLeft = (order: Order): OrderLine[] => order.lines.filter((line) => unitsLeft(line) > 0);

// «Volver» cierra el <dialog> de verdad, para que el foco regrese a quien lo abrió.
const closeDialog = (event: MouseEvent<HTMLButtonElement>) => event.currentTarget.closest('dialog')?.close();

const check = (reason: ReturnReason | '', note: string): Record<string, string> => {
  if (!reason) return { reason: 'Elige el motivo' };
  return reason === 'OTHER' && !note.trim() ? { note: 'Escribe qué pasó' } : {};
};

// El cuerpo de `POST return` (D5): en camino ningún par vuelve; la nota solo si se escribió.
export function returnBody(order: Order, reason: ReturnReason, note: string, marked: number[]): ReturnBody {
  const restockLines = order.deliveryStatus === 'SENT' ? [] : [...marked].sort((a, b) => a - b);
  return note.trim() ? { reason, note: note.trim(), restockLines } : { reason, restockLines };
}

function useReturnDraft(order: Order, onSubmit: (body: ReturnBody) => void) {
  const [reason, setReason] = useState<ReturnReason | ''>('');
  const [note, setNote] = useState('');
  const [marked, setMarked] = useState<number[]>([]);
  const [local, setLocal] = useState<Record<string, string>>({});
  const toggle = (lineNo: number) =>
    setMarked((last) => (last.includes(lineNo) ? last.filter((no) => no !== lineNo) : [...last, lineNo]));
  const submit = () => {
    const found = check(reason, note);
    setLocal(found);
    if (reason && Object.keys(found).length === 0) onSubmit(returnBody(order, reason, note, marked));
  };
  return { reason, note, marked, local, setReason, setNote, toggle, submit };
}

interface PairProps {
  line: OrderLine;
  checked: boolean;
  onToggle: () => void;
}

// Una línea de 2 pares se marca entera: si vuelve uno, se registra en Inventario. Cuenta solo los que quedan.
function Pair({ line, checked, onToggle }: PairProps) {
  const left = unitsLeft(line);
  const pairs = `${left} ${left === 1 ? 'par' : 'pares'}`;
  const advice = `Marca solo si vuelven los ${left}. Si vuelve uno, regístralo en Inventario`;
  const hint = left > 1 ? advice : undefined;
  return (
    <div role="group" aria-label={line.productName} className="flex flex-col">
      <p className="font-semibold break-words">{`${line.productName} · ${pairs}`}</p>
      <Checkbox label="Vuelve a la venta" hint={hint} checked={checked} onChange={onToggle} />
    </div>
  );
}

interface PairsProps {
  order: Order;
  marked: number[];
  onToggle: (lineNo: number) => void;
}

function Pairs({ order, marked, onToggle }: PairsProps) {
  if (order.deliveryStatus === 'SENT') return <p className="text-warning font-semibold">{ON_THE_ROAD}</p>;
  return (
    <div className="flex flex-col gap-3">
      {linesLeft(order).map((line) => (
        <Pair
          key={line.lineNo}
          line={line}
          checked={marked.includes(line.lineNo)}
          onToggle={() => onToggle(line.lineNo)}
        />
      ))}
      <p className="font-semibold">{backText(order.lines, marked)}</p>
    </div>
  );
}

const errorsOf = (failure: Failure | null): Record<string, string> =>
  Object.fromEntries((failure?.issues ?? []).map((issue) => [issue.field, issue.message]));

type Draft = ReturnType<typeof useReturnDraft>;

const REASON_OPTIONS = RETURN_REASONS.map((value) => ({ value, label: RETURN_REASON_TEXT[value] }));

function Fields({ draft, errors }: { draft: Draft; errors: Record<string, string> }) {
  return (
    <>
      <SelectField
        label="Motivo"
        placeholder="Elige un motivo"
        options={REASON_OPTIONS}
        value={draft.reason}
        error={errors.reason}
        onValueChange={(value) => draft.setReason(value as ReturnReason | '')}
      />
      <TextAreaField
        label="Nota"
        hint="No escribas teléfonos ni cuentas"
        maxLength={300}
        value={draft.note}
        error={errors.note}
        onChange={(event) => draft.setNote(event.target.value)}
      />
    </>
  );
}

interface ActionsProps {
  busy: boolean;
  error: string | null;
  onSubmit: () => void;
}

function Actions({ busy, error, onSubmit }: ActionsProps) {
  return (
    <>
      {error && <ErrorBanner>{error}</ErrorBanner>}
      <Button variant="danger" block disabled={busy} onClick={onSubmit}>
        {busy ? 'Enviando…' : 'Cerrar con devolución'}
      </Button>
      <Button variant="secondary" block data-safe onClick={closeDialog}>
        Volver
      </Button>
    </>
  );
}

interface Props {
  order: Order;
  busy: boolean;
  // El error de la última vez: la ventana sigue abierta con lo elegido y lo dice.
  failure: Failure | null;
  onSubmit: (body: ReturnBody) => void;
  onClose: () => void;
}

export default function ReturnDialog({ order, busy, failure, onSubmit, onClose }: Props) {
  const draft = useReturnDraft(order, onSubmit);
  const errors = { ...errorsOf(failure), ...draft.local };
  const shownError = failure ? (errors.restockLines ?? failure.text) : null;
  return (
    <Dialog label="Cerrar con devolución" variant="sheet" onClose={onClose}>
      <div className="flex flex-col gap-4 p-5">
        <h1 className="text-xl font-bold">Cerrar con devolución</h1>
        <p>{`Pedido ${order.code}`}</p>
        <p>{moneyText(order)}</p>
        <Fields draft={draft} errors={errors} />
        <Pairs order={order} marked={draft.marked} onToggle={draft.toggle} />
        <p className="text-muted">{WARNING}</p>
        <Actions busy={busy} error={shownError} onSubmit={draft.submit} />
      </div>
    </Dialog>
  );
}
