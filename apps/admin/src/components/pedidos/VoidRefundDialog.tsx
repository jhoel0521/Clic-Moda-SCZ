import { useState, type FormEvent } from 'react';
import { money, type Order, type RestockState } from '../../lib/orders';
import { reasonText, type Refund, type VoidRefundBody } from '../../lib/refunds';
import { Dialog } from '../ui/dialog';
import { TextAreaField } from '../ui/textarea';
import { errorsOf, NOTE_ERROR, NOTE_HINT, SheetError, sheetError, SheetFooter } from './RefundDialog';
import type { Failure } from './useOrderActions';

// «No hay nada que devolver» (D7): quita una devolución con su motivo. Si era de pares, vuelven al pedido y la hoja
// dice qué hacer en Inventario según el ingreso de cada uno. La `key` se fija al abrirse, como al registrar.

const BACK = 'El par vuelve al pedido.';
export const STOCK_TEXT: Record<RestockState | 'NONE', string> = {
  APPLIED: `${BACK} Ya se sumó a Inventario: descuéntalo ahí.`,
  PENDING: `${BACK} Todavía se está sumando a Inventario: espera un minuto, revisa que esté y descuéntalo ahí.`,
  FAILED: `${BACK} No llegó a Inventario: si alguien lo sumó a mano, descuéntalo ahí.`,
  NONE: BACK,
};
export const VOID_HINT = 'Quítala solo si no había dinero que devolver. Queda en el historial con su motivo.';

// Un texto por cada ingreso distinto de sus pares; nada si no es de pares.
export function stockTexts(refund: Pick<Refund, 'kind' | 'lines'>): string[] {
  if (refund.kind !== 'PAIRS') return [];
  const states = refund.lines.map((line) => (line.restock ? (line.state ?? 'PENDING') : 'NONE'));
  return [...new Set(states)].map((state) => STOCK_TEXT[state]);
}

const WORD = 'Inventario';

// En el texto, «Inventario» es el enlace: la frase se lee igual.
function WithInventory({ text }: { text: string }) {
  const at = text.indexOf(WORD);
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <a href="/productos" className="text-link font-semibold underline">
        {WORD}
      </a>
      {text.slice(at + WORD.length)}
    </>
  );
}

// Qué hacer en Inventario con los pares que vuelven al pedido.
function StockTexts({ refund }: { refund: Refund }) {
  return stockTexts(refund).map((text) => (
    <p key={text} className="text-warning font-semibold">
      <WithInventory text={text} />
    </p>
  ));
}

function useVoidDraft(onSubmit: (body: VoidRefundBody) => void) {
  const [key] = useState(() => crypto.randomUUID());
  const [note, setNote] = useState('');
  const [local, setLocal] = useState<Record<string, string>>({});
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const bad = !note.trim() || note.length > 300;
    setLocal(bad ? { note: NOTE_ERROR } : {});
    if (!bad) onSubmit({ note: note.trim(), key });
  };
  return { note, setNote, local, submit };
}

interface Props {
  order: Order;
  refund: Refund;
  busy: boolean;
  failure: Failure | null;
  onSubmit: (body: VoidRefundBody) => void;
  onClose: () => void;
}

export default function VoidRefundDialog({ order, refund, busy, failure, onSubmit, onClose }: Props) {
  const form = useVoidDraft(onSubmit);
  const errors = { ...errorsOf(failure), ...form.local };
  return (
    <Dialog label="No hay nada que devolver" variant="sheet" onClose={onClose}>
      <form noValidate onSubmit={form.submit} className="flex flex-col gap-4 p-5">
        <h1 className="text-xl font-bold">No hay nada que devolver</h1>
        <p className="break-words">{`Pedido ${order.code} · ${reasonText(refund, order)} · ${money(refund.amountCents)}`}</p>
        <p>{VOID_HINT}</p>
        <StockTexts refund={refund} />
        <TextAreaField
          label="¿Por qué no hay nada que devolver?"
          hint={NOTE_HINT}
          maxLength={300}
          value={form.note}
          error={errors.note}
          onChange={(event) => form.setNote(event.target.value)}
        />
        <SheetError text={sheetError(failure, ['note'])} />
        <SheetFooter label="Sí, no hay nada que devolver" busy={busy} tone="danger" />
      </form>
    </Dialog>
  );
}
