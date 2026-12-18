import { useRef, useState, type ChangeEvent, type FormEvent, type RefObject } from 'react';
import type { Order } from '../../lib/orders';
import { ErrorBanner } from '../ui/alert';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Field } from '../ui/field';
import { TextAreaField } from '../ui/textarea';
import { useReturnFocus } from './focus-main';
import type { Failure, OrderActions, TextField } from './useOrderActions';

// La nota para el almacén y el seguimiento del envío (D11): se ven y se cambian en la misma página.

interface Spec {
  field: TextField;
  label: string;
  hint?: string;
  prefix: string; // «Nota: llamar antes», «Guía: TB-88123»
  add: string;
  change: string; // el nombre accesible de «Cambiar»: no se confunde con el de la entrega
  maxLength: number;
}

const NOTE: Spec = {
  field: 'note',
  label: 'Nota para el almacén',
  hint: 'No escribas teléfonos ni cuentas',
  prefix: 'Nota',
  add: 'Agregar nota',
  change: 'Cambiar la nota',
  maxLength: 300,
};

const TRACKING: Spec = {
  field: 'tracking',
  label: 'Guía o enlace del envío',
  prefix: 'Guía',
  add: 'Agregar guía o enlace',
  change: 'Cambiar la guía',
  maxLength: 200,
};

// Es un enlace solo si es una dirección `https:` sin usuario ni clave; muestra el sitio. Cualquier otra cosa
// (`javascript:`, `http:`, un número de guía) se lee como texto.
export function trackingLink(tracking: string): { href: string; host: string } | null {
  try {
    const url = new URL(tracking.trim());
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    return { href: url.href, host: url.hostname };
  } catch {
    return null;
  }
}

function Shown({ spec, value }: { spec: Spec; value: string }) {
  const link = spec.field === 'tracking' ? trackingLink(value) : null;
  if (!link) return <p className="min-w-0 break-words">{`${spec.prefix}: ${value}`}</p>;
  return (
    <p className="min-w-0 break-words">
      {`${spec.prefix}: `}
      <a href={link.href} target="_blank" rel="noopener noreferrer" className="text-link font-semibold underline">
        {link.host}
      </a>
    </p>
  );
}

interface ViewProps {
  spec: Spec;
  value: string | null;
  editable: boolean;
  openRef: RefObject<HTMLButtonElement | null>;
  onEdit: () => void;
}

function View({ spec, value, editable, openRef, onEdit }: ViewProps) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-start justify-between gap-3">
        {value ? <Shown spec={spec} value={value} /> : null}
        {editable && (
          <Button
            ref={openRef}
            variant={value ? 'ghost' : 'secondary'}
            aria-label={value ? spec.change : undefined}
            onClick={onEdit}
          >
            {value ? 'Cambiar' : spec.add}
          </Button>
        )}
      </div>
      {editable && spec.hint && <p className="text-muted text-sm">{spec.hint}</p>}
    </div>
  );
}

interface EditorProps {
  spec: Spec;
  value: string | null;
  pending: boolean;
  failure: Failure | null;
  onSave: (text: string | null) => void;
  onDiscard: () => void;
}

function EditorButtons({ pending, onDiscard }: { pending: boolean; onDiscard: () => void }) {
  return (
    <>
      <Button type="submit" variant="secondary" block disabled={pending}>
        {pending ? 'Guardando…' : 'Guardar'}
      </Button>
      <Button block variant="secondary" onClick={onDiscard}>
        Descartar
      </Button>
    </>
  );
}

// Lo escrito se conserva con cualquier error; un texto vacío borra la nota o la guía.
function Editor({ spec, value, pending, failure, onSave, onDiscard }: EditorProps) {
  const [text, setText] = useState(value ?? '');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSave(text.trim() || null);
  };
  const field = {
    label: spec.label,
    hint: spec.hint,
    maxLength: spec.maxLength,
    value: text,
    autoFocus: true,
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setText(event.target.value),
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      {spec.field === 'note' ? <TextAreaField {...field} /> : <Field {...field} />}
      {failure && <ErrorBanner>{failure.text}</ErrorBanner>}
      <EditorButtons pending={pending} onDiscard={onDiscard} />
    </form>
  );
}

interface BlockProps {
  spec: Spec;
  value: string | null;
  editable: boolean;
  page: OrderActions;
}

function Block({ spec, value, editable, page }: BlockProps) {
  const [editing, setEditing] = useState(false);
  const openRef = useRef<HTMLButtonElement>(null);
  useReturnFocus(editing && editable, openRef);
  const toggle = (next: boolean) => {
    page.dismiss();
    setEditing(next);
  };
  const save = async (text: string | null) => {
    if (await page.saveText(spec.field, text)) setEditing(false);
  };
  if (!editing || !editable) {
    return <View spec={spec} value={value} editable={editable} openRef={openRef} onEdit={() => toggle(true)} />;
  }
  return (
    <Editor
      spec={spec}
      value={value}
      pending={page.pending === spec.field}
      failure={page.failure?.scope === spec.field ? page.failure : null}
      onSave={(text) => void save(text)}
      onDiscard={() => toggle(false)}
    />
  );
}

// La guía se escribe cuando el pedido va en camino o ya se entregó, por Yango o terminal (nunca en un recojo).
const trackable = (order: Order): boolean =>
  order.status === 'PAID' &&
  order.deliveryMode !== 'PICKUP' &&
  (order.deliveryStatus === 'SENT' || order.deliveryStatus === 'DELIVERED');

interface Props {
  order: Order;
  page: OrderActions;
}

// La nota se escribe en cualquier estado del pedido; la guía, solo en uno pagado que va o ya fue por Yango o terminal.
export default function OrderTexts({ order, page }: Props) {
  const showTracking = trackable(order) || order.tracking !== null;
  return (
    <Card className="flex flex-col gap-4 p-4">
      <Block spec={NOTE} value={order.note} editable page={page} />
      {showTracking && <Block spec={TRACKING} value={order.tracking} editable={trackable(order)} page={page} />}
    </Card>
  );
}
