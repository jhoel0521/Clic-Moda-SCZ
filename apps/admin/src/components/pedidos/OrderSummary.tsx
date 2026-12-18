import {
  ATTENTION_TEXT,
  CHAT_HINT,
  chatLink,
  detailNotice,
  money,
  photoUrl,
  type Order,
  type OrderLine,
} from '../../lib/orders';
import { pairsCents, unitsLeft } from '../../lib/refunds';
import Icon from '../comunes/Icon';
import { Alert } from '../ui/alert';
import { buttonVariants } from '../ui/button';
import { Card } from '../ui/card';
import RestockNote from './RestockNote';

function Photo({ line }: { line: OrderLine }) {
  const src = photoUrl(line.photo);
  if (src) return <img src={src} alt="" width={64} height={64} className="size-16 shrink-0 rounded-xl object-cover" />;
  return (
    <span className="bg-tint text-action flex size-16 shrink-0 items-center justify-center rounded-xl">
      <Icon name="image" />
    </span>
  );
}

// El número y «par» van unidos (espacio sin corte): en un teléfono angosto «par» no queda solo en otra línea.
const detailOf = (line: OrderLine): string =>
  [line.size ? `Talla ${line.size}` : null, line.color, `${line.units}\u00a0${line.units === 1 ? 'par' : 'pares'}`]
    .filter(Boolean)
    .join(' · ');

// El importe de la línea cuenta solo los pares que todavía van: uno apartado con una devolución no suma. Si no queda
// ninguno, el precio se ve tachado y la nota de al lado dice por qué.
function LineAmount({ line }: { line: OrderLine }) {
  const left = unitsLeft(line);
  if (left > 0) return <span className="font-semibold whitespace-nowrap">{money(line.priceCents * left)}</span>;
  return <s className="text-muted font-semibold whitespace-nowrap">{money(line.priceCents * line.units)}</s>;
}

// Cada par con su foto, su talla y color, el estante donde está, si se apartó con una devolución y, si el pedido se
// cerró con devolución, si volvió.
function LineRow({ line, order }: { line: OrderLine; order: Order }) {
  return (
    <li className="flex items-start gap-3">
      <Photo line={line} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-semibold break-words">{line.productName}</span>
        <span className="text-muted text-sm">{detailOf(line)}</span>
        {line.location && <span className="text-sm font-medium">{`Estante ${line.location}`}</span>}
        <RestockNote order={order} line={line} />
      </div>
      <LineAmount line={line} />
    </li>
  );
}

function Notices({ order }: { order: Order }) {
  const notice = detailNotice(order);
  return (
    <>
      {order.attentionReason && <p className="text-warning font-semibold">{ATTENTION_TEXT[order.attentionReason]}</p>}
      {notice && <Alert tone="warning">{notice}</Alert>}
    </>
  );
}

// Con pares apartados, el total es el de los pares que van; si no, el del pedido.
const totalOf = (order: Order): number =>
  order.lines.some((line) => unitsLeft(line) < line.units) ? pairsCents(order.lines) : order.totalCents;

function Lines({ order }: { order: Order }) {
  return (
    <Card className="flex flex-col gap-4 p-4">
      <ul className="flex flex-col gap-4">
        {order.lines.map((line) => (
          <LineRow key={line.lineNo} line={line} order={order} />
        ))}
      </ul>
      <p className="flex justify-between text-lg font-bold">
        <span>Total</span>
        <span>{money(totalOf(order))}</span>
      </p>
    </Card>
  );
}

const holdTime = new Intl.DateTimeFormat('es-BO', {
  timeZone: 'America/La_Paz',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function Facts({ order }: { order: Order }) {
  const { name, phone } = order.contact;
  const hold = order.status === 'RESERVED' && order.expiresAt ? holdTime.format(new Date(order.expiresAt)) : null;
  const rows: [string, string | null][] = [
    ['Clienta', name],
    ['Teléfono', phone],
    ['Apartado hasta', hold],
  ];
  return (
    <dl className="grid min-w-0 flex-1 basis-64 grid-cols-[auto_1fr] gap-x-4 gap-y-1">
      {rows.map(([label, value]) =>
        value ? (
          <div key={label} className="contents">
            <dt className="text-muted">{label}</dt>
            <dd className="font-medium break-words">{value}</dd>
          </div>
        ) : null
      )}
    </dl>
  );
}

// El enlace abre WhatsApp con el saludo escrito; la indicación va al lado, no escondida. En un teléfono angosto el
// botón baja debajo de los datos: al lado tapaba un nombre largo.
function Client({ order }: { order: Order }) {
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Facts order={order} />
        <a
          href={chatLink(order)}
          target="_blank"
          rel="noreferrer"
          className={`${buttonVariants({ variant: 'secondary' })} shrink-0`}
        >
          <Icon name="chat" /> Abrir chat
        </a>
      </div>
      <p className="text-muted text-sm">{CHAT_HINT}</p>
    </Card>
  );
}

// Los avisos, los pares con su estante, la clienta y el chat (D11). La entrega va aparte, en su sección.
export default function OrderSummary({ order }: { order: Order }) {
  return (
    <>
      <Notices order={order} />
      <Lines order={order} />
      <Client order={order} />
    </>
  );
}
