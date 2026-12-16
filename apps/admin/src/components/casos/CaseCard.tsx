import { formatPhone } from '../../lib/phone';
import {
  cardActions,
  cardLast,
  cardReason,
  expiresLabel,
  isUnclaimedTooLong,
  ownerLabel,
  readAtLabel,
  unclaimedLabel,
  waitingLabel,
  type CaseCard as Card,
  type HeldOrder,
} from '../../lib/cases';
import { laPazTime } from '../../lib/customer-accounts';
import { money } from '../../lib/orders';
import Icon from '../comunes/Icon';
import { Button } from '../ui/button';

export interface CardProps {
  card: Card;
  serverNow: string;
  viewerId: string;
  canConfirm: boolean;
  busy: boolean;
  onTake: (card: Card) => void;
  onConfirm: (card: Card, order: HeldOrder) => void;
  onOpen: (card: Card) => void;
}

const who = (card: Card): string => card.contactName ?? formatPhone(card.contactPhone);

function Waiting({ card, serverNow }: Pick<CardProps, 'card' | 'serverNow'>) {
  const label = waitingLabel(card, serverNow);
  if (!label || !card.waitingSince) return null;
  const late = isUnclaimedTooLong(card, serverNow);
  return (
    <p className={late ? 'text-warning flex items-center gap-2 font-bold' : 'text-muted text-sm'}>
      {late && <Icon name="alert" className="size-5 shrink-0" />}
      <time dateTime={card.waitingSince} title={laPazTime(card.waitingSince)}>
        {late ? unclaimedLabel(card, serverNow) : label}
      </time>
    </p>
  );
}

function Held({ order, serverNow }: { order: HeldOrder; serverNow: string }) {
  const expires = expiresLabel(order.expiresAt, serverNow);
  return (
    <div className="bg-tint flex flex-col gap-0.5 rounded-xl p-3 text-sm">
      <p>
        <strong>{order.code}</strong>
        {` · ${money(order.totalCents)}`}
      </p>
      {expires && <p>{expires}</p>}
      <p className="text-muted">{readAtLabel(serverNow)}</p>
    </div>
  );
}

function Retained({ id }: { id: string }) {
  return (
    <a href={`/pedidos?pedido=${id}`} className="text-link inline-flex min-h-11 items-center font-semibold underline">
      Revisar en Pedidos
    </a>
  );
}

type Variant = 'primary' | 'secondary';

function TakeButton({
  card,
  busy,
  variant,
  onTake,
}: Pick<CardProps, 'card' | 'busy' | 'onTake'> & { variant: Variant }) {
  return (
    <Button variant={variant} disabled={busy} aria-label={`Tomar el caso de ${who(card)}`} onClick={() => onTake(card)}>
      {busy ? 'Tomando…' : 'Tomar'}
    </Button>
  );
}

function ConfirmButton({ card, variant, onConfirm }: Pick<CardProps, 'card' | 'onConfirm'> & { variant: Variant }) {
  const order = card.heldOrder;
  if (!order) return null;
  const label = `Confirmar pago de ${order.code}`;
  return (
    <Button variant={variant} aria-label={label} onClick={() => onConfirm(card, order)}>
      Confirmar pago
    </Button>
  );
}

function Actions(props: CardProps) {
  const { card } = props;
  const actions = cardActions(card, props.viewerId, props.canConfirm);
  const variant = (name: 'take' | 'confirm'): Variant => (actions.primary === name ? 'primary' : 'secondary');
  return (
    <div className="flex flex-wrap gap-3">
      {actions.take && <TakeButton {...props} variant={variant('take')} />}
      {actions.confirm && <ConfirmButton {...props} variant={variant('confirm')} />}
      <Button variant="secondary" aria-label={`Abrir el caso de ${who(card)}`} onClick={() => props.onOpen(card)}>
        Abrir
      </Button>
    </div>
  );
}

// Una tarjeta del tablero: quién es, por qué está aquí, quién la tomó, cuánto espera y qué se puede hacer.
// El texto de los mensajes se pinta siempre como texto.
export default function CaseCard(props: CardProps) {
  const { card, serverNow } = props;
  const reason = cardReason(card);
  const late = isUnclaimedTooLong(card, serverNow);
  const border = late ? 'border-warning border-2' : 'border-line border';
  return (
    <article
      tabIndex={-1}
      data-case={card.conversationId}
      className={`bg-surface shadow-card flex flex-col gap-3 rounded-2xl p-4 ${border}`}
    >
      <div>
        <h3 className="font-bold break-words">{who(card)}</h3>
        {card.contactName && <p className="text-muted text-sm">{formatPhone(card.contactPhone)}</p>}
      </div>
      {reason && <p className="font-semibold">{reason}</p>}
      {!late && <p className="text-sm">{ownerLabel(card)}</p>}
      <Waiting card={card} serverNow={serverNow} />
      <p className="text-sm break-words">{cardLast(card)}</p>
      {card.heldOrder && <Held order={card.heldOrder} serverNow={serverNow} />}
      {card.retainedSale && <Retained id={card.retainedSale.id} />}
      <Actions {...props} />
    </article>
  );
}
