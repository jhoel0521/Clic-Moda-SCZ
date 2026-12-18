import { useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type RefObject } from 'react';
import type { FieldIssue } from '../../lib/client-api';
import { MODE_TEXT, MODES } from '../../lib/delivery-steps';
import type { DeliveryMode, Order } from '../../lib/orders';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { Option, OptionGroup } from '../ui/option';
import { TextAreaField } from '../ui/textarea';
import AppointmentField, { appointmentIso, appointmentOf, type Appointment } from './AppointmentField';
import { ON_ROAD, type DeliveryBody } from './useOrderActions';

// Lo que se escribe en el formulario de la entrega. Empieza del pedido al abrirse y no se vuelve a copiar de él:
// una lectura nueva no pisa lo que alguien está escribiendo (D11).
export interface Draft {
  mode: DeliveryMode;
  address: string;
  city: string;
  name: string;
  phone: string;
  appointment: Appointment;
}

// El nombre solo se rellena al elegir «Terminal»; el teléfono arranca con el de la clienta, que es el que vale si nadie
// pone otro.
export function draftOf(order: Order): Draft {
  const { contact } = order;
  return {
    mode: order.deliveryMode,
    address: contact.deliveryAddress ?? '',
    city: contact.city ?? '',
    name: contact.recipientName ?? '',
    phone: contact.recipientPhone ?? contact.phone,
    appointment: appointmentOf(order.pickupAt),
  };
}

const clean = (text: string): string | null => text.trim() || null;
const compact = (text: string): string => text.replace(/\s/g, '');

// El teléfono de quien recibe: el de la clienta se guarda como nulo («el de ella»).
function phoneOf(draft: Draft, customerPhone: string): string | null {
  const phone = clean(draft.phone);
  return phone && compact(phone) !== compact(customerPhone) ? phone : null;
}

const sameInstant = (a: string | null, b: string | null): boolean =>
  a === b || (a !== null && b !== null && new Date(a).getTime() === new Date(b).getTime());

// El cuerpo de `PUT delivery` (D5): siempre la modalidad y lo que ese modo exige; de lo demás, solo lo que cambió.
// Ausente no toca el dato y null lo borra. Lo ajeno al modo nunca se manda.
export function deliveryBody(order: Order, draft: Draft): DeliveryBody {
  const { contact } = order;
  const body: DeliveryBody = { deliveryMode: draft.mode };
  const name = clean(draft.name);
  const phone = phoneOf(draft, contact.phone);
  const pickupAt = appointmentIso(draft.appointment);
  if (draft.mode === 'DELIVERY') body.address = clean(draft.address);
  if (draft.mode === 'TERMINAL') body.city = clean(draft.city);
  if (draft.mode === 'TERMINAL' || name !== contact.recipientName) body.recipientName = name;
  if (phone !== contact.recipientPhone) body.recipientPhone = phone;
  if (draft.mode === 'PICKUP' && !sameInstant(pickupAt, order.pickupAt)) body.pickupAt = pickupAt;
  return body;
}

// Lo único que se revisa antes de enviar: una cita con día y sin hora. Lo demás lo dice la API, junto a su campo.
export function validate(draft: Draft): FieldIssue[] {
  const { day, time } = draft.appointment;
  const missing = draft.mode === 'PICKUP' && day && !time;
  return missing ? [{ field: 'pickupAt', message: 'Elige la hora de la cita' }] : [];
}

type Setter = <K extends keyof Draft>(key: K, value: Draft[K]) => void;
type Refs = RefObject<Record<string, HTMLElement | null>>;

const NONE: FieldIssue[] = [];
// El primer campo con error recibe el foco, en el orden en que se ven.
const FOCUS_ORDER = ['address', 'city', 'recipientName', 'recipientPhone'];

function useDraft(order: Order) {
  const [draft, setDraft] = useState(() => draftOf(order));
  const set: Setter = (key, value) => setDraft((last) => ({ ...last, [key]: value }));
  const setMode = (mode: DeliveryMode) => {
    const terminalName = mode === 'TERMINAL' && !draft.name ? (order.contact.name ?? '') : draft.name;
    setDraft((last) => ({ ...last, mode, name: terminalName }));
  };
  return { draft, set, setMode };
}

function useIssueFocus(issues: FieldIssue[], refs: Refs, focusAddress: boolean) {
  useLayoutEffect(() => {
    if (focusAddress) refs.current.address?.focus();
  }, [focusAddress, refs]);
  useLayoutEffect(() => {
    const first = FOCUS_ORDER.find((field) => issues.some((issue) => issue.field === field));
    if (first) refs.current[first]?.focus();
  }, [issues, refs]);
}

interface ModeProps {
  mode: DeliveryMode;
  // En camino la modalidad no se toca: primero se vuelve un paso.
  locked: boolean;
  onChange: (mode: DeliveryMode) => void;
}

function ModeOptions({ mode, locked, onChange }: ModeProps) {
  const name = useId();
  return (
    <div className="flex flex-col gap-1">
      <OptionGroup legend="¿Cómo se entrega?">
        {MODES.map((key) => (
          <Option
            key={key}
            name={name}
            label={MODE_TEXT[key]}
            checked={mode === key}
            disabled={locked}
            onChange={() => onChange(key)}
          />
        ))}
      </OptionGroup>
      {locked && <p className="text-muted text-sm">{ON_ROAD}</p>}
    </div>
  );
}

interface FieldsProps {
  order: Order;
  draft: Draft;
  set: Setter;
  errors: Record<string, string>;
  bind: (key: string) => (element: HTMLElement | null) => void;
  now: number;
}

// Lo propio de cada modalidad: la cita, la dirección de entrega o la ciudad.
function ModeFields({ order, draft, set, errors, bind, now }: FieldsProps) {
  if (draft.mode === 'PICKUP') {
    const saved = appointmentOf(order.pickupAt);
    const props = { value: draft.appointment, saved, now, error: errors.pickupAt };
    return <AppointmentField {...props} onChange={(next) => set('appointment', next)} />;
  }
  if (draft.mode === 'TERMINAL') {
    const props = { label: 'Ciudad', maxLength: 60, value: draft.city, error: errors.city };
    return <Field ref={bind('city')} {...props} onChange={(event) => set('city', event.target.value)} />;
  }
  return (
    <TextAreaField
      ref={bind('address')}
      label="Dirección de entrega"
      hint="Calle, número, zona y una referencia"
      value={draft.address}
      error={errors.address}
      maxLength={300}
      onChange={(event) => set('address', event.target.value)}
    />
  );
}

// En las tres modalidades: quién recibe y su teléfono.
function Recipient({ draft, set, errors, bind }: Omit<FieldsProps, 'order' | 'now'>) {
  return (
    <>
      <Field
        ref={bind('recipientName')}
        label="Quién recibe"
        maxLength={80}
        value={draft.name}
        error={errors.recipientName}
        onChange={(event) => set('name', event.target.value)}
      />
      <Field
        ref={bind('recipientPhone')}
        label="Teléfono de quien recibe"
        hint="Si es el de la clienta, déjalo así"
        type="tel"
        inputMode="tel"
        value={draft.phone}
        error={errors.recipientPhone}
        onChange={(event) => set('phone', event.target.value)}
      />
    </>
  );
}

interface Props {
  order: Order;
  pending: boolean;
  // Los motivos de la API por campo; deben ser el mismo arreglo mientras no llegue otra respuesta.
  issues: FieldIssue[];
  // Sin otra acción principal en la página, «Guardar» lo es.
  primary: boolean;
  // Se abrió desde «Agregar dirección de entrega»: el cursor va a la dirección.
  focusAddress: boolean;
  onSave: (body: DeliveryBody) => void;
  onDiscard: () => void;
}

const errorsOf = (issues: FieldIssue[]): Record<string, string> =>
  Object.fromEntries(issues.map((issue) => [issue.field, issue.message]));

// Revisa antes de enviar y guarda lo que encontró; si no hay nada, envía.
function useSubmit(order: Order, draft: Draft, onSave: (body: DeliveryBody) => void) {
  const [local, setLocal] = useState(NONE);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = validate(draft);
    setLocal(found.length > 0 ? found : NONE);
    if (found.length === 0) onSave(deliveryBody(order, draft));
  };
  return { local, submit };
}

interface ButtonsProps {
  primary: boolean;
  pending: boolean;
  onDiscard: () => void;
}

function Buttons({ primary, pending, onDiscard }: ButtonsProps) {
  return (
    <>
      <Button type="submit" block variant={primary ? 'primary' : 'secondary'} disabled={pending}>
        {pending ? 'Guardando…' : 'Guardar'}
      </Button>
      <Button block variant="secondary" onClick={onDiscard}>
        Descartar
      </Button>
    </>
  );
}

// Se valida al guardar, no al escribir; lo escrito se conserva con cualquier error.
export default function DeliveryForm({ order, pending, issues, primary, focusAddress, onSave, onDiscard }: Props) {
  const { draft, set, setMode } = useDraft(order);
  const [now] = useState(() => Date.now());
  const refs = useRef<Record<string, HTMLElement | null>>({});
  const { local, submit } = useSubmit(order, draft, onSave);
  const all = useMemo(() => [...local, ...issues], [local, issues]);
  const bind = (key: string) => (element: HTMLElement | null) => {
    refs.current[key] = element;
  };
  useIssueFocus(all, refs, focusAddress);
  const fields = { draft, set, errors: errorsOf(all), bind };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <ModeOptions mode={draft.mode} locked={order.deliveryStatus === 'SENT'} onChange={setMode} />
      <ModeFields order={order} now={now} {...fields} />
      <Recipient {...fields} />
      <Buttons primary={primary} pending={pending} onDiscard={onDiscard} />
    </form>
  );
}
