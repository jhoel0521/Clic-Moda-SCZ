import { NOT_RESTOCKED, RESTOCK_TEXT, restockText } from '../../lib/delivery-steps';
import type { IconName } from '../../lib/icons';
import type { Order, OrderLine, RestockState } from '../../lib/orders';
import { isLive, unitsLeft, type Refund, type RefundLine } from '../../lib/refunds';
import Icon from '../comunes/Icon';

type CountedLine = Pick<OrderLine, 'lineNo' | 'units' | 'outUnits'>;

// Cuántos pares vuelven a la venta de los que todavía van en el pedido, contando unidades (una línea de 2 son 2 pares).
// Los apartados con una devolución viva no cuentan.
export function pairsBack(lines: CountedLine[], marked: number[]): { back: number; total: number } {
  const total = lines.reduce((sum, line) => sum + unitsLeft(line), 0);
  const back = lines.filter((line) => marked.includes(line.lineNo)).reduce((sum, line) => sum + unitsLeft(line), 0);
  return { back, total };
}

// «1 de 1 pares vuelve a la venta», «2 de 3 pares vuelven a la venta»
export function backText(lines: CountedLine[], marked: number[]): string {
  const { back, total } = pairsBack(lines, marked);
  return `${back} de ${total} pares ${back === 1 ? 'vuelve' : 'vuelven'} a la venta`;
}

const ICON: Record<RestockState, IconName> = { APPLIED: 'check', PENDING: 'info', FAILED: 'alert' };

type Source = Pick<Order, 'deliveryStatus' | 'returnedLines' | 'restock' | 'refunds'>;

const LINK_AT = 'Mira en ';

// En «Mira en Inventario si ya lo registraron», «Inventario» es el enlace: la frase se lee igual.
function WithLink({ text }: { text: string }) {
  const start = text.indexOf(LINK_AT + 'Inventario');
  if (start < 0) return <>{text}</>;
  const cut = start + LINK_AT.length;
  return (
    <>
      {text.slice(0, cut)}
      <a href="/productos" className="text-link font-semibold underline">
        Inventario
      </a>
      {text.slice(cut + 'Inventario'.length)}
    </>
  );
}

interface NoteProps {
  text: string;
  state: RestockState | null;
}

// Una nota bajo el par: con ícono si dice dónde está en Inventario, en aviso si no llegó.
function Note({ text, state }: NoteProps) {
  const failed = state === 'FAILED';
  return (
    <p className={`flex items-start gap-1.5 text-sm font-medium ${failed ? 'text-warning' : 'text-muted'}`}>
      {state && <Icon name={ICON[state]} className="mt-0.5 size-4 shrink-0" />}
      <span>{failed ? <WithLink text={text} /> : text}</span>
    </p>
  );
}

export const NOT_LEAVING = 'No sale: va con devolución';
export const GIVEN_BACK = 'Devuelto';

interface PairOut {
  refund: Refund;
  line: RefundLine;
}

// Los pares de esta línea en devoluciones vivas.
const pairsOut = (refunds: Refund[], lineNo: number): PairOut[] =>
  refunds
    .filter((refund) => refund.kind === 'PAIRS' && isLive(refund))
    .flatMap((refund) => refund.lines.filter((line) => line.lineNo === lineNo).map((line) => ({ refund, line })));

// «No sale: va con devolución» si se apartó antes de la entrega; «Devuelto» y si volvió a Inventario si fue después.
// Si es solo una parte de la línea, dice cuántos: «1 par no sale: va con devolución».
export function pairOutText({ refund, line }: PairOut, units: number): { text: string; state: RestockState | null } {
  const some = line.units < units ? `${line.units} ${line.units === 1 ? 'par' : 'pares'} ` : '';
  if (!refund.afterDelivery) return { text: some ? `${some}no sale: va con devolución` : NOT_LEAVING, state: null };
  const head = some ? `${some}${line.units === 1 ? 'devuelto' : 'devueltos'}` : GIVEN_BACK;
  const state = line.restock ? (line.state ?? 'PENDING') : null;
  return { text: `${head}. ${state ? RESTOCK_TEXT[state] : NOT_RESTOCKED}`, state };
}

interface Props {
  order: Source;
  line: Pick<OrderLine, 'lineNo' | 'units' | 'outUnits'>;
}

// Junto a cada par: si se apartó con una devolución (en cualquier paso) y, en un pedido cerrado con devolución, si
// volvió a Inventario, si se está registrando, si no volvió (con un enlace a «Inventario») o que no vuelve a la venta.
export default function RestockNote({ order, line }: Props) {
  const out = pairsOut(order.refunds, line.lineNo).map((item) => pairOutText(item, line.units));
  const closed = order.deliveryStatus === 'RETURNED' && unitsLeft(line) > 0;
  const marked = order.returnedLines.includes(line.lineNo);
  const state = order.restock.find((entry) => entry.lineNo === line.lineNo)?.state ?? 'PENDING';
  return (
    <>
      {out.map((item, index) => (
        <Note key={index} text={item.text} state={item.state} />
      ))}
      {closed && <Note text={restockText(order, line.lineNo)} state={marked ? state : null} />}
    </>
  );
}
