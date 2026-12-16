import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ATTENTION_TEXT,
  CHAT_HINT,
  chatLink,
  expiredWithPaymentNotice,
  GROUPS,
  lineText,
  normalizeOrder,
  type RawOrder,
  money,
  photoUrl,
  STATUS_TEXT,
  canCancel,
  cancelMessage,
  deliveryStepText,
  detailNotice,
  isHeldSale,
  nextDeliveryAction,
  orderNotice,
  receiverName,
  timeLeft,
  webHoldText,
  type Order,
  type OrderLine,
} from './orders';

const line = (over: Partial<OrderLine> = {}): OrderLine => ({
  lineNo: 1,
  sku: 'SAN-37',
  units: 1,
  priceCents: 28000,
  productName: 'Sandalia Mia',
  slug: 'sandalia-mia',
  size: '37',
  color: 'beige',
  photo: null,
  ...over,
});

const order = (over: Partial<Order> = {}): Order => ({
  id: 'o1',
  number: 12,
  code: 'A-0012',
  status: 'RESERVED',
  source: 'WEB',
  totalCents: 28000,
  deliveryMode: 'PICKUP',
  createdAt: '2026-12-10T10:00:00Z',
  expiresAt: '2026-12-10T10:12:00Z',
  attentionReason: null,
  paymentClaimedAt: null,
  paidAt: null,
  deliveryStatus: 'PENDING',
  preparedAt: null,
  deliveredAt: null,
  contact: { phone: '+59171234567', name: 'Ana', recipientName: null, deliveryAddress: null },
  lines: [line()],
  ...over,
});

// `pnpm --dir apps/admin test` corre desde `apps/admin`.
const VALUES_FILE = '../../services/api/src/orders/domain/value-objects/order-values.ts';
const NOW = new Date('2026-12-10T10:00:00Z').getTime();

describe('fila de pedido apartado', () => {
  it('muestra lo pedido, el total y el tiempo que queda', () => {
    const row = order();

    expect(lineText(row)).toBe('Sandalia Mia, talla 37, beige');
    expect(money(row.totalCents)).toBe('Bs 280,00');
    expect(timeLeft(row.expiresAt, NOW)).toBe('Quedan 12 min');
    expect(STATUS_TEXT.RESERVED).toBe('Apartado');
  });

  it('con más de una línea suma «+1 más» y sin color omite el color', () => {
    const two = order({ lines: [line(), line({ lineNo: 2, color: null })] });

    expect(lineText(two)).toBe('Sandalia Mia, talla 37, beige +1 más');
    expect(lineText(order({ lines: [line({ color: null, units: 2 })] }))).toBe('Sandalia Mia, talla 37 (2 pares)');
  });

  it('el tiempo es nulo sin vencimiento o con el apartado vencido', () => {
    expect(timeLeft(null, NOW)).toBeNull();
    expect(timeLeft('2026-12-10T09:59:00Z', NOW)).toBeNull();
  });
});

describe('línea sin descripción', () => {
  it('con talla, color, slug y foto nulos el texto es solo el nombre', () => {
    const bare = line({ productName: 'SAN-37', size: null, color: null, slug: null, photo: null });

    expect(lineText(order({ lines: [bare] }))).toBe('SAN-37');
  });
});

describe('textos de motivos y estados', () => {
  it('un texto en palabras para cada uno de los nueve motivos', () => {
    const source = readFileSync(VALUES_FILE, 'utf8');
    const block = /ATTENTION_REASONS = \[([^\]]*)\]/.exec(source)?.[1] ?? '';
    const reasons = [...block.matchAll(/'([A-Z_]+)'/g)].map((match) => match[1]);

    expect(reasons).toHaveLength(9);
    expect(Object.keys(ATTENTION_TEXT).sort()).toEqual([...reasons].sort());
    expect(ATTENTION_TEXT.PAYMENT_TO_CONFIRM).toBe('Pago anotado: falta confirmarlo');
  });

  it('las pestañas se traducen al grupo de la API', () => {
    expect(GROUPS).toEqual({ esperando: 'awaiting', atencion: 'attention', pagados: 'paid', todos: 'all' });
  });
});

describe('volumen de la web y aviso de vencido', () => {
  it('la línea del volumen usa los valores de webHold', () => {
    expect(webHoldText({ pairs: 37, orders: 21, limit: 200 })).toBe(
      'Apartados sin pago desde la web: 37 de 200 pares, en 21 pedidos'
    );
    expect(webHoldText({ pairs: 1, orders: 1, limit: 200 })).toBe(
      'Apartados sin pago desde la web: 1 de 200 pares, en 1 pedido'
    );
    expect(webHoldText(null)).toBeNull();
  });

  it('el aviso aparece solo en un pedido vencido con el pago anotado', () => {
    const expired = order({ status: 'EXPIRED', paymentClaimedAt: '2026-12-10T10:30:00Z' });

    expect(expiredWithPaymentNotice(expired)).toContain('Venció con el pago anotado. Toca “Confirmar pago”');
    expect(expiredWithPaymentNotice(order({ status: 'EXPIRED' }))).toBeNull();
    expect(expiredWithPaymentNotice(order({ paymentClaimedAt: '2026-12-10T10:30:00Z' }))).toBeNull();
  });
});

describe('abrir el chat', () => {
  it('lleva el teléfono y el saludo con el nombre', () => {
    const url = chatLink(order());

    expect(url).toBe(
      `https://wa.me/59171234567?text=${encodeURIComponent('Hola Ana, te escribimos por tu pedido A-0012')}`
    );
    expect(CHAT_HINT).toBe('Escríbele solo si ella te escribió primero');
  });
});

describe('abrir el chat sin nombre de la clienta', () => {
  it('usa quien recibe si falta la clienta y saluda sin nombre si no hay ninguno', () => {
    const phone = '+59171234567';

    expect(
      decodeURIComponent(
        chatLink(order({ contact: { phone, name: null, recipientName: 'Lu', deliveryAddress: null } }))
      )
    ).toContain('Hola Lu,');
    expect(
      decodeURIComponent(
        chatLink(order({ contact: { phone, name: null, recipientName: null, deliveryAddress: null } }))
      )
    ).toContain('text=Hola, te escribimos por tu pedido A-0012');
  });

  it('codifica un nombre con símbolos', () => {
    const url = chatLink(
      order({ contact: { phone: '+59171234567', name: 'Ana & Lu?', recipientName: null, deliveryAddress: null } })
    );

    expect(url).toContain('Ana%20%26%20Lu%3F');
  });
});

describe('foto de la línea', () => {
  it('es nula sin foto y la miniatura pública con foto', () => {
    expect(photoUrl(null)).toBeNull();
    expect(photoUrl({ id: 'abc', revision: 3 })).toBe('/api/public/media/abc/thumb-3.webp');
  });
});

describe('respuesta del detalle', () => {
  const detail = (): RawOrder => {
    const rest: Partial<Order> = { ...order(), expiresAt: undefined };
    const lines = [{ ...line(), reservationStatus: 'ACTIVE', expiresAt: '2026-12-10T10:20:00Z' }];
    const contact = { customerPhone: '+59171234567', customerName: 'Ana', recipientName: null };
    return { ...rest, lines, contact } as RawOrder;
  };

  it('lleva el contacto del personal y el vencimiento de las líneas a la forma de la lista', () => {
    const normal = normalizeOrder(detail());

    expect(normal.contact).toEqual({
      phone: '+59171234567',
      name: 'Ana',
      recipientName: null,
      deliveryAddress: null,
    });
    expect(normal.expiresAt).toBe('2026-12-10T10:20:00Z');
  });

  it('deja igual el contacto y el vencimiento de un ítem de la lista', () => {
    const item = order() as unknown as RawOrder;

    expect(normalizeOrder(item)).toEqual(order());
  });
});

const held = (over: Partial<Order> = {}, lineOver: Partial<OrderLine> = {}): Order =>
  order({ status: 'CONFIRMING', attentionReason: 'SALE_NOT_APPLIED', lines: [line(lineOver)], ...over });

describe('pedido con la venta retenida', () => {
  it('«Cancelar» solo se ofrece sin una venta pendiente', () => {
    expect(isHeldSale(held())).toBe(true);
    expect(canCancel(held())).toBe(true);
    expect(canCancel(held({}, { salePending: true }))).toBe(false);
    expect(canCancel(order({ status: 'CONFIRMING' }))).toBe(false);
    expect(canCancel(order({ status: 'RESERVED' }))).toBe(true);
    expect(canCancel(order({ status: 'PAID' }))).toBe(false);
  });

  it('el aviso de la fila es uno solo y el de un vencido con pago sigue igual', () => {
    expect(orderNotice(held())).toMatch(/^Pago anotado, sin descontar del inventario\. No le des el par/);
    const expired = order({ status: 'EXPIRED', paymentClaimedAt: '2026-12-10T10:30:00Z' });
    expect(orderNotice(expired)).toBe(expiredWithPaymentNotice(expired));
    expect(orderNotice(order())).toBeNull();
  });
});

describe('aviso del detalle de la venta retenida', () => {
  it('el aviso del detalle elige por las líneas: pendiente, fallida o evento perdido', () => {
    expect(detailNotice(held({}, { salePending: true }))).toContain('La venta se sigue intentando');
    expect(detailNotice(held({}, { saleFailed: true }))).toContain('la venta no se pudo descontar');
    expect(detailNotice(held())).toContain('la venta no llegó al inventario');
    expect(
      detailNotice(held({ lines: [line({ saleFailed: true }), line({ lineNo: 2, salePending: true })] }))
    ).toContain('se sigue intentando');
    expect(detailNotice(order())).toBeNull();
  });
});

describe('motivo y diálogo de la venta retenida', () => {
  it('el motivo se lee «La venta no se descontó del inventario»', () => {
    expect(ATTENTION_TEXT.SALE_NOT_APPLIED).toBe('La venta no se descontó del inventario');
  });

  it('el texto de cancelar nombra los vendidos solo si hay líneas vendidas', () => {
    const sold = held({ lines: [line({ reservationStatus: 'SOLD' }), line({ lineNo: 2, saleFailed: true })] });

    expect(cancelMessage(sold)).toHaveLength(2);
    expect(cancelMessage(held())).toEqual([
      'Devuelve el dinero a la clienta. Los pares sin vender vuelven a la venta.',
    ]);
    expect(cancelMessage(order({ paymentClaimedAt: '2026-12-10T10:30:00Z' }))).toHaveLength(1);
    expect(cancelMessage(order())).toBeNull();
  });
});

describe('textos de la entrega', () => {
  const paid = (over: Partial<Order> = {}): Order => order({ status: 'PAID', paidAt: '2026-12-15T13:00:00Z', ...over });

  it('deliveryStepText dice cuánto hace que se pagó, «Preparado» o la entrega en hora de La Paz', () => {
    const now = new Date('2026-12-15T15:00:00Z').getTime();

    expect(deliveryStepText(paid(), now)).toBe('Pagado hace 2 h');
    expect(deliveryStepText(paid({ paidAt: '2026-12-15T14:30:00Z' }), now)).toBe('Pagado hace 30 min');
    expect(deliveryStepText(paid({ deliveryStatus: 'PREPARED' }), now)).toBe('Preparado');
    const delivered = paid({ deliveryStatus: 'DELIVERED', deliveredAt: '2026-12-15T19:00:00Z' });
    expect(deliveryStepText(delivered, now)).toBe('Entregado el 15/12, 15:00');
  });
});

describe('acción de la entrega', () => {
  const paid = (over: Partial<Order> = {}): Order => order({ status: 'PAID', paidAt: '2026-12-15T13:00:00Z', ...over });

  it('nextDeliveryAction da dirección, preparar, entregar o nulo', () => {
    const home = paid({ deliveryMode: 'DELIVERY' });
    const withAddress = { ...home.contact, deliveryAddress: 'Calle Sucre 123' };

    expect(nextDeliveryAction(home)).toBe('address');
    expect(nextDeliveryAction({ ...home, contact: withAddress })).toBe('prepare');
    expect(nextDeliveryAction(paid())).toBe('prepare');
    expect(nextDeliveryAction(paid({ deliveryStatus: 'PREPARED' }))).toBe('deliver');
    expect(nextDeliveryAction(paid({ deliveryStatus: 'DELIVERED' }))).toBeNull();
    expect(nextDeliveryAction(order())).toBeNull();
  });
});

describe('quien recibe y valores por defecto', () => {
  it('receiverName da quien recibe, si no la clienta, si no «la clienta»', () => {
    const contact = (name: string | null, recipientName: string | null) => ({
      phone: '+59171234567',
      name,
      recipientName,
      deliveryAddress: null,
    });

    expect(receiverName(order({ contact: contact('Ana', 'Luis') }))).toBe('Luis');
    expect(receiverName(order({ contact: contact('Ana', null) }))).toBe('Ana');
    expect(receiverName(order({ contact: contact(null, null) }))).toBe('la clienta');
  });

  it('normalizeOrder llena el paso con PENDING y lo demás con nulo si faltan', () => {
    const raw = { ...order(), contact: { customerPhone: '+59171234567' } } as unknown as RawOrder;
    const bare = { ...raw } as Record<string, unknown>;
    for (const key of ['paidAt', 'deliveryStatus', 'preparedAt', 'deliveredAt']) delete bare[key];

    const normal = normalizeOrder(bare as unknown as RawOrder);

    expect(normal).toMatchObject({ deliveryStatus: 'PENDING', paidAt: null, preparedAt: null, deliveredAt: null });
    expect(normal.contact.deliveryAddress).toBeNull();
  });
});
