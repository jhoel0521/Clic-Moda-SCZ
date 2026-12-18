import { describe, expect, it } from 'vitest';
import type { PublicRefund } from './orders';
import {
  ORDER_STATUSES,
  ORDER_STATUS_TEXT,
  deliveryModeLabel,
  holdUntil,
  isFinalOrder,
  orderStatusText,
  type OrderStatus,
} from './order-status';

describe('ORDER_STATUS_TEXT', () => {
  it.each([
    ['RESERVING', 'Estamos apartando tus pares'],
    ['RESERVED', 'Apartado'],
    ['CONFIRMING', 'Pago recibido, lo estamos confirmando'],
    ['PAID', 'Pagado'],
    ['EXPIRED', 'Venció el apartado'],
    ['REJECTED', 'No pudimos apartar tus pares'],
    ['CANCELLED', 'Cancelado'],
  ] as const)('%s dice «%s»', (status, title) => {
    expect(ORDER_STATUS_TEXT[status].title).toBe(title);
  });
});

describe('pasos siguientes', () => {
  it('cada estado tiene su paso siguiente', () => {
    for (const status of ORDER_STATUSES) {
      expect(ORDER_STATUS_TEXT[status].next.length).toBeGreaterThan(0);
    }
  });

  it('PAID, EXPIRED y REJECTED dicen lo que pide su escenario', () => {
    expect(ORDER_STATUS_TEXT.PAID.next).toContain('WhatsApp');
    expect(ORDER_STATUS_TEXT.PAID.next).toMatch(/entrega o el recojo/);
    expect(ORDER_STATUS_TEXT.EXPIRED.next).toMatch(/otra vez/);
    expect(ORDER_STATUS_TEXT.EXPIRED.next).toMatch(/pagaste.*código/);
    expect(ORDER_STATUS_TEXT.REJECTED.next).toMatch(/No se te cobró nada/);
  });
});

describe('isFinalOrder', () => {
  it.each([
    ['RESERVING', undefined, false],
    ['RESERVED', undefined, false],
    ['CONFIRMING', undefined, false],
    ['EXPIRED', undefined, false],
    ['REJECTED', undefined, true],
    ['CANCELLED', undefined, true],
    ['PAID', undefined, false],
    ['PAID', 'PENDING', false],
    ['PAID', 'PREPARED', false],
    ['PAID', 'SENT', false],
    ['PAID', 'DELIVERED', true],
    ['PAID', 'RETURNED', true],
  ] as const)('%s con paso %s: final %s', (status, step, expected) => {
    expect(isFinalOrder(status, step)).toBe(expected);
  });
});

describe('isFinalOrder: devolución y lo que no se conoce', () => {
  it('SK Refresh stops on a final state: RETURNED es final, como Entregado', () => {
    expect(isFinalOrder('PAID', 'RETURNED')).toBe(true);
  });

  it('un paso que la tienda no conoce no es final', () => {
    expect(isFinalOrder('PAID', 'LOST_IN_SPACE')).toBe(false);
  });

  it('un estado desconocido no es final, ni siquiera con paso entregado', () => {
    expect(isFinalOrder('NUEVO', 'DELIVERED')).toBe(false);
  });
});

describe('holdUntil', () => {
  it('da la hora de La Paz con reloj de 24 horas', () => {
    expect(holdUntil('2026-12-08T19:40:00Z')).toBe('15:40');
    expect(holdUntil('2026-12-09T03:05:00Z')).toBe('23:05');
  });
});

const PAID_NEXT = { ...ORDER_STATUS_TEXT.PAID, extra: [] };
const PICKUP_READY =
  'Te esperamos en el showroom a la hora acordada. Muestra tu código al llegar. Si no tienes cita, escríbenos por WhatsApp.';
const HOME_READY = 'Ya lo preparamos para ti. Te escribimos por WhatsApp cuando salga.';
const TERMINAL_READY =
  'Ya lo preparamos para ti. Lo llevamos a la terminal y te escribimos por WhatsApp.';
const HOME_SENT =
  'Tu pedido va hacia ti. Ten tu celular a mano por si te llaman. El viaje lo pagas al recibirlo.';
const TERMINAL_SENT =
  'Tu pedido va rumbo a tu ciudad. Te escribimos por WhatsApp con los datos para recogerlo. El envío lo pagas ahí.';
const plainStatus = (status: OrderStatus) => ({ ...ORDER_STATUS_TEXT[status], extra: [] });
const lines = (title: string, next: string) => ({ title, next, extra: [] as string[] });
const NOTHING_DUE = {
  title: 'Pedido con devolución',
  next: 'No hay dinero por devolver en este pedido. Si tienes alguna duda, escríbenos por WhatsApp con tu código.',
  extra: [],
};

function pendingAndPreparedCases(): void {
  it('un PAID por preparar dice lo de siempre, con las tres modalidades', () => {
    for (const mode of ['PICKUP', 'DELIVERY', 'TERMINAL']) {
      expect(orderStatusText('PAID', 'PENDING', mode)).toEqual(PAID_NEXT);
    }
  });

  it('SK Ready for pickup: «Listo para recoger» y que muestre su código', () => {
    expect(orderStatusText('PAID', 'PREPARED', 'PICKUP')).toEqual(
      lines('Listo para recoger', PICKUP_READY)
    );
  });

  it('SK Ready to send: «Listo para enviar» a domicilio', () => {
    expect(orderStatusText('PAID', 'PREPARED', 'DELIVERY')).toEqual(
      lines('Listo para enviar', HOME_READY)
    );
  });

  it('SK Ready for the terminal: «Listo para enviar» por terminal', () => {
    expect(orderStatusText('PAID', 'PREPARED', 'TERMINAL')).toEqual(
      lines('Listo para enviar', TERMINAL_READY)
    );
  });
}

function sentAndReturnedCases(): void {
  it('SK On the way: «En camino» a domicilio, con el viaje por pagar al recibirlo', () => {
    expect(orderStatusText('PAID', 'SENT', 'DELIVERY')).toEqual(lines('En camino', HOME_SENT));
  });

  it('SK On the way: «En camino» por terminal, con el envío por pagar ahí', () => {
    expect(orderStatusText('PAID', 'SENT', 'TERMINAL')).toEqual(lines('En camino', TERMINAL_SENT));
  });

  it('SK Closed with a return: sin devoluciones dice que no hay dinero por devolver', () => {
    for (const mode of ['PICKUP', 'DELIVERY', 'TERMINAL']) {
      expect(orderStatusText('PAID', 'RETURNED', mode)).toEqual(NOTHING_DUE);
    }
  });
}

function deliveredAndOtherCases(): void {
  it('SK Delivered: «Entregado» en las tres modalidades', () => {
    for (const mode of ['PICKUP', 'DELIVERY', 'TERMINAL']) {
      const text = orderStatusText('PAID', 'DELIVERED', mode);
      expect(text.title).toBe('Entregado');
      expect(text.next).toBe(
        'Gracias por elegirnos. ¡Que disfrutes cada paso! Si algo no está bien, escríbenos por WhatsApp con tu código.'
      );
    }
  });

  it('SK Paid order without the step: sin deliveryStatus se lee como por preparar', () => {
    expect(orderStatusText('PAID', undefined, 'PICKUP')).toEqual(PAID_NEXT);
  });

  it.each(ORDER_STATUSES.filter((status) => status !== 'PAID'))(
    '%s no cambia con el paso de entrega',
    (status) => {
      for (const step of ['PENDING', 'PREPARED', 'SENT', 'DELIVERED', 'RETURNED', undefined]) {
        expect(orderStatusText(status, step, 'DELIVERY')).toEqual(plainStatus(status));
      }
    }
  );
}

function unknownCases(): void {
  it('SK Step the shop does not know: un paso o una modalidad desconocidos se leen «Pagado»', () => {
    expect(orderStatusText('PAID', 'LOST_IN_SPACE', 'DELIVERY')).toEqual(PAID_NEXT);
    expect(orderStatusText('PAID', 'PREPARED', 'DRONE')).toEqual(PAID_NEXT);
    expect(orderStatusText('PAID', 'SENT', 'DRONE')).toEqual(PAID_NEXT);
  });

  it('un paso que el recojo no tiene («En camino») se lee «Pagado»', () => {
    expect(orderStatusText('PAID', 'SENT', 'PICKUP')).toEqual(PAID_NEXT);
  });

  it('una modalidad con el nombre de una propiedad de objeto no falla', () => {
    expect(orderStatusText('PAID', 'PREPARED', 'constructor')).toEqual(PAID_NEXT);
    expect(deliveryModeLabel('toString')).toBeNull();
  });
}

function modeLabelCases(): void {
  it.each([
    ['PICKUP', 'Recojo en el showroom'],
    ['DELIVERY', 'Entrega a domicilio'],
    ['TERMINAL', 'Envío por terminal'],
  ])('SK Terminal order: %s dice «%s»', (mode, label) => {
    expect(deliveryModeLabel(mode)).toBe(label);
  });

  it('una modalidad desconocida no tiene línea de entrega', () => {
    expect(deliveryModeLabel('DRONE')).toBeNull();
  });
}

describe('orderStatusText: por preparar y preparado', pendingAndPreparedCases);
describe('orderStatusText: en camino y devolución', sentAndReturnedCases);
describe('orderStatusText: entregado y otros estados', deliveredAndOtherCases);
describe('orderStatusText: lo que la tienda no conoce', unknownCases);
describe('deliveryModeLabel', modeLabelCases);

// Lo que la página dice del dinero, por combinación (D8 y los requisitos de shop-checkout).
const DUE_TEXT =
  'Tu dinero está seguro y te lo devolvemos. Te escribimos por WhatsApp para coordinarlo; si prefieres, escríbenos tú con tu código.';
const ALSO_TEXT =
  'Además, tenemos dinero para devolverte en este pedido. Está seguro: te escribimos por WhatsApp para contarte el detalle y coordinarlo.';
const THANKS = 'Gracias por tu confianza. Aquí estamos cuando quieras tu próximo par.';
const NEW_ORDER = 'Si quieres, arma un pedido nuevo desde el catálogo.';
const BACK_280 = 'Te devolvimos Bs 280,00 el 17/12.';

const due: PublicRefund = { status: 'DUE', cents: null, at: null };
const done = (cents: number, at = '2026-12-17T15:00:00Z'): PublicRefund => ({
  status: 'DONE',
  cents,
  at,
});
const returned = (refunds: PublicRefund[]) =>
  orderStatusText('PAID', 'RETURNED', 'PICKUP', refunds);

function returnedDueCases(): void {
  it('SK Closed with a return: con una DUE dice que su dinero está seguro, sin monto ni saldo', () => {
    const text = returned([due]);
    expect(text).toEqual({ title: 'Pedido con devolución', next: DUE_TEXT, extra: [] });
    expect(JSON.stringify(text)).not.toMatch(/favor|saldo|crédito|Bs/);
  });

  it('SK Nothing to give back: sin devoluciones vivas, no hay dinero por devolver', () => {
    expect(returned([])).toEqual(NOTHING_DUE);
  });
}

function returnedDoneCases(): void {
  it('SK Returned and given back: «Te devolvimos Bs 280,00 el 17/12.» y el agradecimiento', () => {
    expect(returned([done(28000)])).toEqual({
      title: 'Pedido con devolución',
      next: '',
      extra: [BACK_280, THANKS],
    });
  });

  it('SK Given back with a rebate: dice lo devuelto, no el monto del pedido', () => {
    expect(returned([done(25000)]).extra[0]).toBe('Te devolvimos Bs 250,00 el 17/12.');
  });

  it('SK One given back and one pending: primero lo devuelto y después el dinero seguro, sin agradecer', () => {
    const text = returned([done(20000), due]);
    expect(text.next).toBe('');
    expect(text.extra).toEqual(['Te devolvimos Bs 200,00 el 17/12.', DUE_TEXT]);
  });
}

function cancelledCases(): void {
  it('SK Cancelled with a payment: «Cancelado» y su dinero seguro, en lugar de su texto de hoy', () => {
    const text = orderStatusText('CANCELLED', undefined, 'PICKUP', [due]);
    expect(text).toEqual({ title: 'Cancelado', next: DUE_TEXT, extra: [] });
  });

  it('SK Cancelled and given back: «Te devolvimos…» y arma un pedido nuevo', () => {
    const text = orderStatusText('CANCELLED', undefined, 'PICKUP', [done(28000)]);
    expect(text).toEqual({ title: 'Cancelado', next: '', extra: [BACK_280, NEW_ORDER] });
  });
}

function rejectedCases(): void {
  it('SK Rejected with a payment: su dinero está seguro y no dice «No se te cobró nada»', () => {
    const text = orderStatusText('REJECTED', undefined, 'PICKUP', [due]);
    expect(text).toEqual({ title: 'No pudimos apartar tus pares', next: DUE_TEXT, extra: [] });
  });

  it('SK Rejected order: sin devoluciones conserva su texto de hoy', () => {
    const text = orderStatusText('REJECTED', undefined, 'PICKUP', []);
    expect(text).toEqual({ ...ORDER_STATUS_TEXT.REJECTED, extra: [] });
  });

  it('SK Rejected and given back: «Te devolvimos…» sin «No se te cobró nada»', () => {
    const text = orderStatusText('REJECTED', undefined, 'PICKUP', [done(28000)]);
    expect(text.extra).toEqual([BACK_280, NEW_ORDER]);
    expect(JSON.stringify(text)).not.toContain('No se te cobró nada');
  });
}

function partialCases(): void {
  it('SK One pair goes, the other is given back: «En camino» con su texto y después «Además…»', () => {
    const text = orderStatusText('PAID', 'SENT', 'DELIVERY', [due]);
    expect(text.title).toBe('En camino');
    expect(text.next).toContain('El viaje lo pagas al recibirlo.');
    expect(text.extra).toEqual([ALSO_TEXT]);
  });

  it('SK Returned after delivery: «Entregado» con su texto y «Te devolvimos Bs 200,00 el 18/12.»', () => {
    const refunds = [done(20000, '2026-12-18T15:00:00Z')];
    const text = orderStatusText('PAID', 'DELIVERED', 'PICKUP', refunds);
    expect(text.title).toBe('Entregado');
    expect(text.next).toContain('Gracias por elegirnos.');
    expect(text.extra).toEqual(['Te devolvimos Bs 200,00 el 18/12.']);
  });
}

function mixedCases(): void {
  it('un PAID con una DONE y una DUE dice primero lo devuelto y después «Además…»', () => {
    const text = orderStatusText('PAID', 'PENDING', 'PICKUP', [done(10000), due]);
    expect(text.next).toBe(ORDER_STATUS_TEXT.PAID.next);
    expect(text.extra).toEqual(['Te devolvimos Bs 100,00 el 17/12.', ALSO_TEXT]);
  });

  it('dos DONE dicen cada una su «Te devolvimos…», en el orden que llegan', () => {
    const text = returned([done(10000), done(5050, '2026-12-18T15:00:00Z')]);
    expect(text.extra).toEqual([
      'Te devolvimos Bs 100,00 el 17/12.',
      'Te devolvimos Bs 50,50 el 18/12.',
      THANKS,
    ]);
  });
}

function detailsCases(): void {
  it('el día es el de Bolivia: las 02:00 UTC del 18 son todavía el 17', () => {
    expect(returned([done(28000, '2026-12-18T02:00:00Z')]).extra[0]).toBe(BACK_280);
  });

  it('SK API without refunds: sin el cuarto dato se lee como sin devoluciones', () => {
    expect(orderStatusText('PAID', 'RETURNED', 'PICKUP')).toEqual(NOTHING_DUE);
    const cancelled = orderStatusText('CANCELLED', undefined, 'PICKUP');
    expect(cancelled).toEqual({ ...ORDER_STATUS_TEXT.CANCELLED, extra: [] });
  });

  it('un estado que no es PAID, CANCELLED ni REJECTED no habla de dinero', () => {
    for (const status of ['RESERVING', 'RESERVED', 'CONFIRMING', 'EXPIRED'] as const) {
      expect(orderStatusText(status, undefined, 'PICKUP', [due]).extra).toEqual([]);
    }
  });
}

function finalWithRefundsCases(): void {
  it.each([
    ['PAID', 'DELIVERED'],
    ['PAID', 'RETURNED'],
    ['PAID', 'SENT'],
    ['CANCELLED', undefined],
    ['REJECTED', undefined],
  ] as const)(
    'SK Refresh stops on a final state: %s %s con una DUE no es final',
    (status, step) => {
      expect(isFinalOrder(status, step, [due])).toBe(false);
    }
  );

  it('SK Money given back with the page open: con todas DONE sigue siendo final', () => {
    expect(isFinalOrder('PAID', 'RETURNED', [done(28000)])).toBe(true);
    expect(isFinalOrder('CANCELLED', undefined, [done(28000)])).toBe(true);
    expect(isFinalOrder('PAID', 'RETURNED', [])).toBe(true);
  });
}

describe('orderStatusText: cerrado con devolución por devolver', returnedDueCases);
describe('orderStatusText: cerrado con devolución devuelta', returnedDoneCases);
describe('orderStatusText: cancelado con pago', cancelledCases);
describe('orderStatusText: rechazado con pago', rejectedCases);
describe('orderStatusText: un PAID que sigue su camino', partialCases);
describe('orderStatusText: varias devoluciones', mixedCases);
describe('orderStatusText: día, API anterior y otros estados', detailsCases);
describe('isFinalOrder: con devoluciones', finalWithRefundsCases);
