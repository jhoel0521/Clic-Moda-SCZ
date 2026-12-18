import { useId, useState, type FocusEvent, type FormEvent, type MouseEvent } from 'react';
import { money, type Order } from '../../lib/orders';
import {
  METHOD_TEXT,
  moneyInput,
  parseMoney,
  reasonText,
  REFUND_METHODS,
  type Refund,
  type RefundMethod,
  type SettleRefundBody,
} from '../../lib/refunds';
import Icon from '../comunes/Icon';
import { ErrorBanner } from '../ui/alert';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { Field } from '../ui/field';
import { Option, OptionGroup } from '../ui/option';
import { TextAreaField } from '../ui/textarea';
import type { Failure } from './useOrderActions';

// «Registrar devolución» (D7): anota lo que una persona ya devolvió. Mueve dinero, así que es una hoja que pregunta.
// La `key` se fija al abrirse y se repite en cada reintento: así un reintento no registra dos veces.

export const FIRST_SEND = 'Primero devuelve el dinero y después regístralo: esta pantalla no envía nada.';
export const AMOUNT_HINT =
  '¿Hubo rebaja en el chat? Pon solo lo que ella pagó y explícalo en la nota. ¿Lo devuelves en dos partes? ' +
  'Primero anota el resto con «Anotar dinero por devolver» y después registra lo que enviaste.';
export const NOTE_HINT = 'No escribas cuentas ni teléfonos.';
export const AMOUNT_ERROR = 'Escribe un monto entre Bs 0,01 y lo que se debe.';
export const METHOD_ERROR = 'Elige cómo lo devolviste.';
export const NOTE_ERROR = 'Escribe por qué, en 300 letras o menos.';

// «Volver» cierra el <dialog> de verdad, para que el foco regrese a quien lo abrió.
export const closeDialog = (event: MouseEvent<HTMLButtonElement>) => event.currentTarget.closest('dialog')?.close();

// Al tocar el monto se selecciona entero: se reemplaza de un toque.
export const selectAll = (event: FocusEvent<HTMLInputElement>) => event.currentTarget.select();

export const errorsOf = (failure: Failure | null): Record<string, string> =>
  Object.fromEntries((failure?.issues ?? []).map((issue) => [issue.field, issue.message]));

// El error que no va junto a un campo de la hoja: sin red, o un 422 de `key`, `no` o `at` («Recarga la página…»).
export function sheetError(failure: Failure | null, fields: string[]): string | null {
  if (!failure) return null;
  if (failure.issues.length === 0) return failure.text;
  return failure.issues.find((issue) => !fields.includes(issue.field))?.message ?? null;
}

interface Draft {
  amount: string;
  method: RefundMethod | null;
  note: string;
}

// Lo que falta o no vale, antes de enviar: el monto, el medio y la nota si devuelve menos.
export function checkSettle(draft: Draft, dueCents: number): Record<string, string> {
  const cents = parseMoney(draft.amount);
  const found: Record<string, string> = {};
  if (cents === null || cents < 1 || cents > dueCents) found.amountCents = AMOUNT_ERROR;
  if (!draft.method) found.method = METHOD_ERROR;
  const short = cents !== null && cents < dueCents;
  if ((short && !draft.note.trim()) || draft.note.length > 300) found.note = NOTE_ERROR;
  return found;
}

export function settleBody(draft: Draft, key: string): SettleRefundBody {
  const body = { amountCents: parseMoney(draft.amount) ?? 0, method: draft.method ?? 'QR', key };
  return draft.note.trim() ? { ...body, note: draft.note.trim() } : body;
}

function useSettleDraft(refund: Refund, onSubmit: (body: SettleRefundBody) => void) {
  const [key] = useState(() => crypto.randomUUID());
  const [draft, setDraft] = useState<Draft>(() => ({ amount: moneyInput(refund.amountCents), method: null, note: '' }));
  const [local, setLocal] = useState<Record<string, string>>({});
  const change = (next: Partial<Draft>) => setDraft((last) => ({ ...last, ...next }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = checkSettle(draft, refund.amountCents);
    setLocal(found);
    if (Object.keys(found).length === 0) onSubmit(settleBody(draft, key));
  };
  return { draft, local, change, submit };
}

type SettleDraft = ReturnType<typeof useSettleDraft>;

interface MethodProps {
  method: RefundMethod | null;
  error?: string;
  onChange: (method: RefundMethod) => void;
}

// El medio, sin elegir: QR, transferencia o efectivo. El error va debajo del grupo, como en «Tengo un problema».
export function MethodOptions({ method, error, onChange }: MethodProps) {
  const name = useId();
  return (
    <div className="flex flex-col gap-1">
      <OptionGroup legend="¿Cómo lo devolviste?">
        {REFUND_METHODS.map((key) => (
          <Option
            key={key}
            name={name}
            label={METHOD_TEXT[key]}
            checked={method === key}
            onChange={() => onChange(key)}
          />
        ))}
      </OptionGroup>
      {error && <GroupError text={error} />}
    </div>
  );
}

export function GroupError({ text }: { text: string }) {
  return (
    <p role="alert" className="text-danger flex items-start gap-1.5 text-sm font-medium">
      <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
      {text}
    </p>
  );
}

interface FieldsProps {
  form: SettleDraft;
  errors: Record<string, string>;
}

// El monto, con lo que se debe ya escrito.
function AmountField({ form, errors }: FieldsProps) {
  return (
    <Field
      label="Monto (Bs)"
      hint={AMOUNT_HINT}
      inputMode="decimal"
      enterKeyHint="done"
      autoComplete="off"
      value={form.draft.amount}
      error={errors.amountCents}
      onFocus={selectAll}
      onChange={(event) => form.change({ amount: event.target.value })}
    />
  );
}

function SettleFields({ form, errors }: FieldsProps) {
  return (
    <>
      <AmountField form={form} errors={errors} />
      <MethodOptions method={form.draft.method} error={errors.method} onChange={(method) => form.change({ method })} />
      <TextAreaField
        label="Nota"
        hint={NOTE_HINT}
        maxLength={300}
        value={form.draft.note}
        error={errors.note}
        onChange={(event) => form.change({ note: event.target.value })}
      />
    </>
  );
}

const SETTLE_FIELDS = ['amountCents', 'method', 'note'];

export const SheetError = ({ text }: { text: string | null }) => (text ? <ErrorBanner>{text}</ErrorBanner> : null);

interface FooterProps {
  label: string;
  busy: boolean;
  tone?: 'primary' | 'danger';
}

// El pie de las tres hojas: arriba el botón que confirma y debajo «Volver», que recibe el foco al abrir.
export function SheetFooter({ label, busy, tone = 'primary' }: FooterProps) {
  return (
    <div className="flex flex-col gap-3">
      <Button type="submit" variant={tone} block disabled={busy}>
        {busy ? 'Guardando…' : label}
      </Button>
      <Button variant="secondary" block data-safe onClick={closeDialog}>
        Volver
      </Button>
    </div>
  );
}

interface Props {
  order: Order;
  refund: Refund;
  busy: boolean;
  // El error de la última vez: la hoja sigue abierta con lo escrito y lo dice.
  failure: Failure | null;
  onSubmit: (body: SettleRefundBody) => void;
  onClose: () => void;
}

export default function RefundDialog({ order, refund, busy, failure, onSubmit, onClose }: Props) {
  const form = useSettleDraft(refund, onSubmit);
  const errors = { ...errorsOf(failure), ...form.local };
  const cents = parseMoney(form.draft.amount);
  const shown = cents !== null && cents >= 1 && cents <= refund.amountCents ? cents : refund.amountCents;
  return (
    <Dialog label="Registrar devolución" variant="sheet" onClose={onClose}>
      <form noValidate onSubmit={form.submit} className="flex flex-col gap-4 p-5">
        <h1 className="text-xl font-bold">Registrar devolución</h1>
        <p className="break-words">{`Pedido ${order.code} · ${reasonText(refund, order)}`}</p>
        <p className="font-semibold">{FIRST_SEND}</p>
        <SettleFields form={form} errors={errors} />
        <SheetError text={sheetError(failure, SETTLE_FIELDS)} />
        <SheetFooter label={`Ya devolví ${money(shown)}`} busy={busy} />
      </form>
    </Dialog>
  );
}
