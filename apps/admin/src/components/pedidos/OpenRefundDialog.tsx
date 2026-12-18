import { useId, useState, type FormEvent } from 'react';
import { money, type Order, type OrderLine } from '../../lib/orders';
import {
  nextRefundNo,
  OPEN_KIND_TEXT,
  pairName,
  parseMoney,
  payeeName,
  unitsLeft,
  type OpenRefundBody,
} from '../../lib/refunds';
import { Checkbox } from '../ui/checkbox';
import { Dialog } from '../ui/dialog';
import { Field } from '../ui/field';
import { Option, OptionGroup } from '../ui/option';
import { TextAreaField } from '../ui/textarea';
import {
  errorsOf,
  GroupError,
  NOTE_ERROR,
  NOTE_HINT,
  selectAll,
  SheetError,
  sheetError,
  SheetFooter,
} from './RefundDialog';
import type { Failure } from './useOrderActions';

// «Anotar dinero por devolver» (D7): un par que no sale o que ella devolvió, u otro motivo. Pide primero el motivo y
// después solo lo que ese motivo necesita. El `no` se fija al abrirse y se repite en cada reintento.

type Kind = OpenRefundBody['kind'];

export const REFUND_MAX_CENTS = 2_000_000;
export const KIND_ERROR = 'Elige un motivo.';
export const LINES_ERROR = 'Elige pares que sigan en el pedido.';
export const EXTRA_AMOUNT_ERROR = 'Escribe un monto entre Bs 0,01 y Bs 20.000,00.';
export const ALL_PAIRS = 'Si no sale ningún par, usa «Cerrar con devolución».';
export const CLOSED_ONLY = 'El pedido ya se cerró: aquí solo se anota dinero por otro motivo.';
export const ROAD_ONLY =
  'Va en camino: ahora no se puede apartar un par. Hazlo cuando llegue, o toca «Volver a Listo» si el par ya volvió.';
export const ONLY_PAIR = 'Es el único par: para devolverlo, usa «Cerrar con devolución».';
export const NO_PAIRS_LEFT = 'Aquí solo se anota dinero por otro motivo.';
export const PACKING = 'Si el almacén ya lo está empacando, avísale.';
export const UNPACK = 'El pedido vuelve a Por preparar para sacar el par del paquete';
export const SOLVE_AFTER = 'Después toca «Ya se resolvió» para que el almacén pueda seguir.';
export const NO_STEP_CHANGE = 'Ya recibió el pedido: no cambia de paso.';

const pairsLeft = (order: Order): number => order.lines.reduce((sum, line) => sum + unitsLeft(line), 0);
const BEFORE = ['PENDING', 'PREPARED'];

// Por qué solo se ofrece «Otro motivo»; nulo si también se puede apartar un par.
export function extraOnlyReason(order: Order): string | null {
  if (order.status !== 'PAID' || order.deliveryStatus === 'RETURNED') return CLOSED_ONLY;
  if (order.deliveryStatus === 'SENT') return ROAD_ONLY;
  if (BEFORE.includes(order.deliveryStatus)) return pairsLeft(order) > 1 ? null : ONLY_PAIR;
  return pairsLeft(order) > 0 ? null : NO_PAIRS_LEFT;
}

// Lo que se avisa al apartar un par, según el paso y si hay un problema abierto.
export function pairNotices(order: Order): string[] {
  const step = { PENDING: PACKING, PREPARED: UNPACK } as Record<string, string>;
  return [step[order.deliveryStatus], order.problem ? SOLVE_AFTER : undefined].filter((text) => !!text) as string[];
}

export interface OpenDraft {
  kind: Kind | null;
  // Cuántos pares de cada línea se apartan, y si la línea vuelve a la venta.
  picked: Record<number, number[]>;
  restock: Record<number, boolean>;
  amount: string;
  note: string;
}

const pickedLines = (draft: OpenDraft) =>
  Object.entries(draft.picked)
    .filter(([, pairs]) => pairs.length > 0)
    .map(([lineNo, pairs]) => ({
      lineNo: Number(lineNo),
      units: pairs.length,
      restock: !!draft.restock[Number(lineNo)],
    }))
    .sort((a, b) => a.lineNo - b.lineNo);

// Cuánto hay que devolver con lo elegido: el precio de los pares, o el monto escrito.
export function openCents(order: Order, draft: OpenDraft): number {
  if (draft.kind === 'EXTRA') return parseMoney(draft.amount) ?? 0;
  if (draft.kind !== 'PAIRS') return 0;
  const price = (lineNo: number) => order.lines.find((line) => line.lineNo === lineNo)?.priceCents ?? 0;
  return pickedLines(draft).reduce((sum, line) => sum + line.units * price(line.lineNo), 0);
}

const pickedUnits = (draft: OpenDraft): number => pickedLines(draft).reduce((sum, line) => sum + line.units, 0);

// Antes de la entrega, marcar todos los pares que quedan es cerrar el pedido: eso va por «Cerrar con devolución».
export const allPairsOut = (order: Order, draft: OpenDraft): boolean =>
  BEFORE.includes(order.deliveryStatus) && pickedUnits(draft) >= pairsLeft(order);

function checkPairs(order: Order, draft: OpenDraft): Record<string, string> {
  if (pickedUnits(draft) === 0) return { lines: LINES_ERROR };
  return allPairsOut(order, draft) ? { lines: ALL_PAIRS } : {};
}

function checkExtra(draft: OpenDraft): Record<string, string> {
  const cents = parseMoney(draft.amount);
  const found: Record<string, string> = {};
  if (cents === null || cents < 1 || cents > REFUND_MAX_CENTS) found.amountCents = EXTRA_AMOUNT_ERROR;
  if (!draft.note.trim() || draft.note.length > 300) found.note = NOTE_ERROR;
  return found;
}

export function checkOpen(order: Order, draft: OpenDraft): Record<string, string> {
  if (!draft.kind) return { kind: KIND_ERROR };
  return draft.kind === 'PAIRS' ? checkPairs(order, draft) : checkExtra(draft);
}

export function openBody(no: number, draft: OpenDraft): OpenRefundBody {
  if (draft.kind === 'PAIRS') return { no, kind: 'PAIRS', lines: pickedLines(draft) };
  return { no, kind: 'EXTRA', amountCents: parseMoney(draft.amount) ?? 0, note: draft.note.trim() };
}

// «Hay que devolverle Bs 200,00 a Ana. El pedido sale con 1 par.» antes de confirmar.
export function openSummary(order: Order, draft: OpenDraft): string | null {
  const cents = openCents(order, draft);
  if (cents < 1) return null;
  const owe = `Hay que devolverle ${money(cents)} a ${payeeName(order)}.`;
  if (draft.kind !== 'PAIRS') return owe;
  if (order.deliveryStatus === 'DELIVERED') return `${owe} ${NO_STEP_CHANGE}`;
  const left = pairsLeft(order) - pickedUnits(draft);
  return left > 0 ? `${owe} El pedido sale con ${left} ${left === 1 ? 'par' : 'pares'}.` : null;
}

function useOpenDraft(order: Order, onSubmit: (body: OpenRefundBody) => void) {
  const [no] = useState(() => nextRefundNo(order.refunds));
  const only = extraOnlyReason(order);
  const first: OpenDraft = { kind: only ? 'EXTRA' : null, picked: {}, restock: {}, amount: '', note: '' };
  const [draft, setDraft] = useState<OpenDraft>(first);
  const [local, setLocal] = useState<Record<string, string>>({});
  const change = (next: Partial<OpenDraft>) => setDraft((last) => ({ ...last, ...next }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = checkOpen(order, draft);
    setLocal(found);
    if (Object.keys(found).length === 0) onSubmit(openBody(no, draft));
  };
  return { draft, local, change, submit, only };
}

type Form = ReturnType<typeof useOpenDraft>;
type Errors = Record<string, string>;

function KindOptions({ form, error }: { form: Form; error?: string }) {
  const name = useId();
  return (
    <div className="flex flex-col gap-1">
      <OptionGroup legend="¿Por qué?">
        {(['PAIRS', 'EXTRA'] as const).map((kind) => (
          <Option
            key={kind}
            name={name}
            label={OPEN_KIND_TEXT[kind]}
            checked={form.draft.kind === kind}
            onChange={() => form.change({ kind })}
          />
        ))}
      </OptionGroup>
      {error && <GroupError text={error} />}
    </div>
  );
}

interface LineProps {
  line: OrderLine;
  form: Form;
}

interface PairBoxProps {
  label: string;
  price: number;
  checked: boolean;
  onToggle: () => void;
}

// Un par con su precio al lado, como en el resumen del pedido.
function PairBox({ label, price, checked, onToggle }: PairBoxProps) {
  return (
    <div className="flex items-start justify-between gap-3">
      <Checkbox className="min-w-0 flex-1" label={label} checked={checked} onChange={onToggle} />
      <span className="pt-2.5 font-semibold whitespace-nowrap">{money(price)}</span>
    </div>
  );
}

// Una casilla por par que queda en la línea («Mocasín 37 café, 1 de 2») y un solo «Vuelve a la venta» por línea,
// que aparece al marcar alguno de sus pares.
function LinePairs({ line, form }: LineProps) {
  const left = unitsLeft(line);
  const marked = form.draft.picked[line.lineNo] ?? [];
  const toggle = (pair: number) => {
    const next = marked.includes(pair) ? marked.filter((item) => item !== pair) : [...marked, pair];
    form.change({ picked: { ...form.draft.picked, [line.lineNo]: next } });
  };
  const label = (pair: number) => (left > 1 ? `${pairName(line)}, ${pair} de ${left}` : pairName(line));
  const restock = !!form.draft.restock[line.lineNo];
  const flip = () => form.change({ restock: { ...form.draft.restock, [line.lineNo]: !restock } });
  return (
    <div role="group" aria-label={pairName(line)} className="flex flex-col">
      {Array.from({ length: left }, (_, index) => index + 1).map((pair) => (
        <PairBox
          key={pair}
          label={label(pair)}
          price={line.priceCents}
          checked={marked.includes(pair)}
          onToggle={() => toggle(pair)}
        />
      ))}
      {marked.length > 0 && <Checkbox className="pl-9" label="Vuelve a la venta" checked={restock} onChange={flip} />}
    </div>
  );
}

function PairFields({ order, form, errors }: { order: Order; form: Form; errors: Errors }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-semibold">¿Qué pares?</p>
      {order.lines
        .filter((line) => unitsLeft(line) > 0)
        .map((line) => (
          <LinePairs key={line.lineNo} line={line} form={form} />
        ))}
      {allPairsOut(order, form.draft) ? (
        <GroupError text={ALL_PAIRS} />
      ) : (
        errors.lines && <GroupError text={errors.lines} />
      )}
      {pairNotices(order).map((text) => (
        <p key={text} className="text-warning font-semibold">
          {text}
        </p>
      ))}
    </div>
  );
}

function ExtraFields({ form, errors }: { form: Form; errors: Errors }) {
  return (
    <>
      <Field
        label="Monto (Bs)"
        inputMode="decimal"
        enterKeyHint="done"
        autoComplete="off"
        value={form.draft.amount}
        error={errors.amountCents}
        onFocus={selectAll}
        onChange={(event) => form.change({ amount: event.target.value })}
      />
      <TextAreaField
        label="¿Por qué?"
        hint={NOTE_HINT}
        maxLength={300}
        value={form.draft.note}
        error={errors.note}
        onChange={(event) => form.change({ note: event.target.value })}
      />
    </>
  );
}

// El motivo: con uno solo posible, va como título y dice por qué; con dos, se elige.
function KindPart({ form, errors }: { form: Form; errors: Errors }) {
  if (!form.only) return <KindOptions form={form} error={errors.kind} />;
  return (
    <>
      <h2 className="text-lg font-semibold">{OPEN_KIND_TEXT.EXTRA}</h2>
      <p>{form.only}</p>
    </>
  );
}

const OPEN_FIELDS = ['kind', 'lines', 'amountCents', 'note'];

function footerLabel(order: Order, draft: OpenDraft): string {
  const cents = openCents(order, draft);
  return cents > 0 ? `Anotar ${money(cents)} por devolver` : 'Anotar dinero por devolver';
}

interface Props {
  order: Order;
  busy: boolean;
  // El error de la última vez: la hoja sigue abierta con lo elegido y lo dice.
  failure: Failure | null;
  onSubmit: (body: OpenRefundBody) => void;
  onClose: () => void;
}

export default function OpenRefundDialog({ order, busy, failure, onSubmit, onClose }: Props) {
  const form = useOpenDraft(order, onSubmit);
  const errors = { ...errorsOf(failure), ...form.local };
  const summary = openSummary(order, form.draft);
  return (
    <Dialog label="Anotar dinero por devolver" variant="sheet" onClose={onClose}>
      <form noValidate onSubmit={form.submit} className="flex flex-col gap-4 p-5">
        <h1 className="text-xl font-bold">Anotar dinero por devolver</h1>
        <p>{`Pedido ${order.code}`}</p>
        <KindPart form={form} errors={errors} />
        {form.draft.kind === 'PAIRS' && <PairFields order={order} form={form} errors={errors} />}
        {form.draft.kind === 'EXTRA' && <ExtraFields form={form} errors={errors} />}
        {summary && <p className="font-semibold">{summary}</p>}
        <SheetError text={sheetError(failure, OPEN_FIELDS)} />
        <SheetFooter label={footerLabel(order, form.draft)} busy={busy} />
      </form>
    </Dialog>
  );
}
