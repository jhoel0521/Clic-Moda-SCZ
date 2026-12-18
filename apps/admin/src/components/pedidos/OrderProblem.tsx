import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { historyTime, PROBLEM_KINDS, PROBLEM_TEXT, problemLine, type HistoryEntry } from '../../lib/delivery-steps';
import type { Order, ProblemKind } from '../../lib/orders';
import Icon from '../comunes/Icon';
import { Alert, ErrorBanner } from '../ui/alert';
import { Button } from '../ui/button';
import { Option, OptionGroup } from '../ui/option';
import { TextAreaField } from '../ui/textarea';
import { useReturnFocus } from './focus-main';
import type { Failure, OrderActions, ProblemBody } from './useOrderActions';

// Un par que no aparece o llegó dañado frena el pedido hasta que alguien lo resuelve (D11).

interface NoticeProps {
  order: Order;
  history: HistoryEntry[] | null;
  canOperate: boolean;
}

// El problema abierto, arriba: cuál es, quién lo anotó y cuándo, y qué hacer después. Quién lo anotó sale de la
// última entrada `PROBLEM` del historial, que viene con la más reciente primero.
export function ProblemNotice({ order, history, canOperate }: NoticeProps) {
  const { problem } = order;
  if (order.status !== 'PAID' || !problem) return null;
  const by = history?.find((entry) => entry.kind === 'PROBLEM')?.by;
  const when = historyTime(problem.at, Date.now());
  const next = canOperate
    ? 'Ofrece otro par por el chat o cierra el pedido con devolución.'
    : 'Ofrece otro par por el chat.';
  return (
    <Alert tone="warning">
      <p className="font-semibold break-words">{problemLine(problem)}</p>
      <p className="text-sm">{by ? `Lo anotó ${by}, ${when}` : `Anotado ${when}`}</p>
      <p className="text-sm">{next}</p>
    </Alert>
  );
}

const OPEN_STEPS = ['PENDING', 'PREPARED', 'SENT'];

// Se reporta en un pedido pagado sin entregar ni cerrar y sin otro problema abierto.
const canReport = (order: Order): boolean =>
  order.status === 'PAID' && OPEN_STEPS.includes(order.deliveryStatus) && !order.problem;

const check = (kind: ProblemKind | null, note: string): Record<string, string> => {
  if (!kind) return { kind: 'Elige qué pasó' };
  return kind === 'OTHER' && !note.trim() ? { note: 'Escribe qué pasó' } : {};
};

function useProblemDraft(onSend: (body: ProblemBody) => void) {
  const [kind, setKind] = useState<ProblemKind | null>(null);
  const [note, setNote] = useState('');
  const [local, setLocal] = useState<Record<string, string>>({});
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = check(kind, note);
    setLocal(found);
    if (kind && Object.keys(found).length === 0) onSend(note.trim() ? { kind, note: note.trim() } : { kind });
  };
  return { kind, note, setKind, setNote, local, submit };
}

interface KindProps {
  kind: ProblemKind | null;
  error?: string;
  onChange: (kind: ProblemKind) => void;
}

function KindOptions({ kind, error, onChange }: KindProps) {
  const name = useId();
  return (
    <div className="flex flex-col gap-1">
      <OptionGroup legend="¿Qué pasó?">
        {PROBLEM_KINDS.map((key) => (
          <Option
            key={key}
            name={name}
            label={PROBLEM_TEXT[key]}
            checked={kind === key}
            onChange={() => onChange(key)}
          />
        ))}
      </OptionGroup>
      {error && (
        <p role="alert" className="text-danger flex items-start gap-1.5 text-sm font-medium">
          <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}

const errorsOf = (failure: Failure | null): Record<string, string> =>
  Object.fromEntries((failure?.issues ?? []).map((issue) => [issue.field, issue.message]));

interface FormProps {
  failure: Failure | null;
  pending: boolean;
  onSend: (body: ProblemBody) => void;
  onDiscard: () => void;
}

function ProblemForm({ failure, pending, onSend, onDiscard }: FormProps) {
  const draft = useProblemDraft(onSend);
  const errors = { ...errorsOf(failure), ...draft.local };
  return (
    <form onSubmit={draft.submit} className="flex flex-col gap-4">
      <KindOptions kind={draft.kind} error={errors.kind} onChange={draft.setKind} />
      <TextAreaField
        label="Nota"
        hint="No escribas teléfonos ni cuentas"
        maxLength={300}
        value={draft.note}
        error={errors.note}
        onChange={(event) => draft.setNote(event.target.value)}
      />
      {failure && failure.issues.length === 0 && <ErrorBanner>{failure.text}</ErrorBanner>}
      <Button type="submit" block disabled={pending} variant="secondary">
        {pending ? 'Guardando…' : 'Anotar problema'}
      </Button>
      <Button block variant="secondary" onClick={onDiscard}>
        Descartar
      </Button>
    </form>
  );
}

// El formulario abierto. Si el pedido ya no admite reportar (se entregó, se cerró o ya tiene otro problema), se cierra.
function useProblemOpen(reportable: boolean, dismiss: () => void) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!reportable) setOpen(false);
  }, [reportable]);
  const toggle = (next: boolean) => {
    dismiss();
    setOpen(next);
  };
  return { open: open && reportable, toggle };
}

interface Props {
  order: Order;
  page: OrderActions;
}

// «Tengo un problema»: el botón y, al tocarlo, el formulario en la misma página.
export default function OrderProblem({ order, page }: Props) {
  const { open, toggle } = useProblemOpen(canReport(order), page.dismiss);
  const openRef = useRef<HTMLButtonElement>(null);
  useReturnFocus(open, openRef);
  if (!canReport(order)) return null;
  if (!open) {
    return (
      <Button ref={openRef} block variant="secondary" onClick={() => toggle(true)}>
        Tengo un problema
      </Button>
    );
  }
  return (
    <ProblemForm
      failure={page.failure?.scope === 'problem' ? page.failure : null}
      pending={page.pending === 'problem'}
      onSend={(body) => void page.reportProblem(body)}
      onDiscard={() => toggle(false)}
    />
  );
}
