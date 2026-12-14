import { formatBs } from './format';

export interface MessageOrder {
  code: string;
  totalCents: number;
  lines: readonly {
    productName: string;
    size: string | null;
    color: string | null;
    units: number;
  }[];
}

// 28000 -> "280.00": el decimal con dos cifras que recibe formatBs.
export function centsToDecimal(cents: number): string {
  const whole = Math.trunc(cents / 100);
  const fraction = String(Math.abs(cents % 100)).padStart(2, '0');
  return `${whole}.${fraction}`;
}

function lineText(line: MessageOrder['lines'][number]): string {
  const color = line.color ? `, ${line.color.toLowerCase()}` : '';
  const units = line.units > 1 ? ` (${line.units} pares)` : '';
  const size = line.size ? `, talla ${line.size}` : '';
  return `${line.productName}${size}${color}${units}`;
}

// Mensaje que la clienta envía por WhatsApp para pagar: precio y pares salen siempre del pedido.
export function orderMessage(order: MessageOrder): string {
  return [
    `Pedido ${order.code}`,
    ...order.lines.map(lineText),
    `Total: ${formatBs(centsToDecimal(order.totalCents))}`,
    'Quiero pagar.',
  ].join('\n');
}
