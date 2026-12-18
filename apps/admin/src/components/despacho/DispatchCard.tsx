import { cardAction, subjectOfItem, type AdvanceRoute } from '../../lib/delivery-steps';
import {
  cardReason,
  cardTag,
  DISPATCH_TEXT,
  orderHref,
  sentAgoText,
  type DispatchItem,
  type DispatchLine,
} from '../../lib/dispatch';
import { photoUrl } from '../../lib/orders';
import Icon from '../comunes/Icon';
import { Button, buttonVariants } from '../ui/button';
import { cardDomId, cardLinkId } from './board-dom';
import { receiverOf, shelfText, variantLine } from './card-text';
import type { Failure } from './step-actions';

// La tarjeta de un pedido (D8, D9). El código es el enlace, y su zona cubre toda la tarjeta; el botón va fuera del
// enlace y encima de su zona (un botón dentro de un enlace no es HTML válido).

export interface DispatchCardProps {
  item: DispatchItem;
  now: number; // la hora del servidor, no la del teléfono
  flying: boolean; // el paso está en camino hacia la API
  failure: Failure | null;
  locked: boolean; // la columna ignora los toques 500 ms
  onStep: (item: DispatchItem, route: AdvanceRoute) => void;
}

const LINK_STYLE =
  'text-lg font-bold underline-offset-4 hover:underline after:absolute after:inset-0 after:rounded-2xl ' +
  'focus-visible:outline-none focus-visible:after:outline-3 focus-visible:after:outline-focus';

function Thumb({ line }: { line: DispatchLine | undefined }) {
  const src = photoUrl(line?.photo ?? null);
  if (!src) {
    return (
      <span className="bg-tint text-action flex size-14 shrink-0 items-center justify-center rounded-xl">
        <Icon name="image" />
      </span>
    );
  }
  return (
    <img src={src} alt="" width={56} height={56} loading="lazy" className="size-14 shrink-0 rounded-xl object-cover" />
  );
}

function Head({ item, now }: Pick<DispatchCardProps, 'item' | 'now'>) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <a id={cardLinkId(item.id)} href={orderHref(item.id)} className={LINK_STYLE}>
        {item.code}
      </a>
      <span className="text-muted shrink-0 text-sm font-medium whitespace-nowrap">{cardTag(item, now)}</span>
    </div>
  );
}

function Product({ item }: { item: DispatchItem }) {
  const first = item.lines[0];
  const shelf = shelfText(first);
  return (
    <div className="flex items-center gap-3">
      <Thumb line={first} />
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="truncate font-semibold">{first?.productName ?? 'Sin producto'}</p>
        <p className="text-muted truncate text-sm">{variantLine(item)}</p>
        {shelf && <p className="text-muted truncate text-sm">{shelf}</p>}
      </div>
    </div>
  );
}

// El motivo en su propia línea, cortada con «…»: lo que falló al guardar, el aviso o «Falta la dirección».
function Reason({ item, failure }: { item: DispatchItem; failure: Failure | null }) {
  const text = failure?.text ?? cardReason(item);
  if (!text) return null;
  return (
    <p className="text-warning flex min-w-0 items-center gap-1.5 text-sm font-semibold">
      <Icon name="alert" className="size-4 shrink-0" />
      <span className="truncate">{text}</span>
    </p>
  );
}

function Notes({ item, now }: Pick<DispatchCardProps, 'item' | 'now'>) {
  const sent = sentAgoText(item, now);
  return (
    <>
      {sent && <p className="text-muted truncate text-sm">{sent}</p>}
      {item.note && <p className="text-muted truncate text-sm">{item.note}</p>}
    </>
  );
}

const CARD_STYLE = 'bg-surface shadow-card relative flex flex-col gap-2 rounded-2xl border p-3';
const BUTTON_STYLE = 'min-w-28 aria-disabled:cursor-not-allowed aria-busy:opacity-60';

// «Guardando…» mientras la API no responde; «Reintentar» si no se guardó. El botón lleva `aria-disabled` y no
// `disabled`: no pierde el foco y su manejador vuelve sin hacer nada.
function stepLabel(label: string, flying: boolean, failure: Failure | null): string {
  if (flying) return DISPATCH_TEXT.saving;
  return failure?.kind === 'save' ? DISPATCH_TEXT.retry : label;
}

// Lo que no se resuelve con un toque desde la tarjeta: lleva a la ficha del pedido.
function ViewLink({ item, label }: { item: DispatchItem; label: string }) {
  return (
    <a
      href={orderHref(item.id)}
      aria-describedby={cardLinkId(item.id)}
      className={buttonVariants({ variant: 'secondary', size: 'card' })}
    >
      {label}
    </a>
  );
}

function StepButton({ item, flying, failure, locked, onStep }: Omit<DispatchCardProps, 'now'>) {
  const action = cardAction(subjectOfItem(item));
  if (!action) return null;
  if (action.kind === 'view') return <ViewLink item={item} label={action.label} />;
  const blocked = flying || locked;
  return (
    <Button
      size="card"
      className={BUTTON_STYLE}
      aria-disabled={blocked || undefined}
      aria-busy={flying || undefined}
      aria-describedby={cardLinkId(item.id)}
      onClick={() => (blocked ? undefined : onStep(item, action.route))}
    >
      {stepLabel(action.label, flying, failure)}
    </Button>
  );
}

export default function DispatchCard(props: DispatchCardProps) {
  const { item, now, failure } = props;
  const tone = item.alert ? 'border-warning' : 'border-line';
  return (
    <article id={cardDomId(item.id)} aria-labelledby={cardLinkId(item.id)} className={`${tone} ${CARD_STYLE}`}>
      <Head item={item} now={now} />
      <Product item={item} />
      <Reason item={item} failure={failure} />
      <Notes item={item} now={now} />
      <div className="flex items-center justify-between gap-3">
        <p className="text-muted min-w-0 truncate text-sm">{receiverOf(item)}</p>
        <StepButton {...props} />
      </div>
    </article>
  );
}
