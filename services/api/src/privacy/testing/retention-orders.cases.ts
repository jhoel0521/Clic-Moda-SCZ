import { CUTOFFS, daysAgo, expired, type RetentionFactory } from './retention-contract-types.js';

function seedAndReadCasesPart1(make: RetentionFactory): void {
  it('un pedido sembrado se lee con su línea, su clienta y su dirección', async () => {
    const { seed, read } = await make();
    const customer = await seed.customer({ seenAt: daysAgo(5) });
    const address = 'Calle Los Pinos 123';
    const id = await seed.order(
      expired({ status: 'CANCELLED', customer, deliveryAddress: address })
    );

    expect(await read.orderExists(id)).toBe(true);
    expect(await read.linesOf(id)).toBe(1);
    expect(await read.customerExists(customer)).toBe(true);
    expect(await read.addressExists(address)).toBe(true);
  });
}

function seedAndReadCasesPart2(make: RetentionFactory): void {
  it('un chat sembrado se lee con sus mensajes, su adjunto y la entrega del simulador', async () => {
    const { seed, read } = await make();
    const id = await seed.conversation({ lastMessageAt: daysAgo(5), attachment: true });
    const delivery = await seed.simulatorDelivery({ createdAt: daysAgo(5) });

    expect(await read.conversationExists(id)).toBe(true);
    expect(await read.messagesOf(id)).toBeGreaterThan(0);
    expect(await read.attachmentsOf(id)).toBe(1);
    expect(await read.deliveryExists(delivery)).toBe(true);
  });

  it('una cuenta sembrada sin uso aparece en idleAccounts', async () => {
    const { repo, seed } = await make();
    const id = await seed.account({ lastSignInAt: daysAgo(400) });

    expect(await repo.idleAccounts(CUTOFFS, 10)).toEqual([id]);
  });
}

export function seedAndReadCases(make: RetentionFactory): void {
  seedAndReadCasesPart1(make);
  seedAndReadCasesPart2(make);
}

export function expiredOrderCases(make: RetentionFactory): void {
  expiredRowCases(make);
  expiredDetailCases(make);
}

function expiredRowCases(make: RetentionFactory): void {
  // DR «Expired order past the term»
  it.each(['EXPIRED', 'CANCELLED', 'REJECTED'] as const)(
    'un pedido %s de 91 días con plazo de 90 se borra con sus líneas',
    async (status) => {
      const { repo, seed, read } = await make();
      const id = await seed.order(expired({ status }));

      expect((await repo.count(CUTOFFS)).ordersDeleted).toBe(1);
      expect((await repo.purgeOrders(CUTOFFS)).ordersDeleted).toBe(1);

      expect(await read.orderExists(id)).toBe(false);
      expect(await read.linesOf(id)).toBe(0);
    }
  );
}

function expiredDetailCases(make: RetentionFactory): void {
  // DR «The delivery address goes with the order»
  it('la dirección de entrega se va con el pedido', async () => {
    const { repo, seed, read } = await make();
    await seed.order(expired({ status: 'CANCELLED', deliveryAddress: 'Calle Los Pinos 123' }));

    await repo.purgeOrders(CUTOFFS);

    expect(await read.addressExists('Calle Los Pinos 123')).toBe(false);
  });

  // OD «Deleted with its order»: el historial de entrega se va con el pedido que nunca se pagó
  it('el historial de entrega se va con el pedido', async () => {
    const { repo, seed, read } = await make();
    const id = await seed.order(expired({ status: 'CANCELLED', deliveryLog: 2 }));
    expect(await read.logOf(id)).toBe(2);

    await repo.purgeOrders(CUTOFFS);

    expect(await read.orderExists(id)).toBe(false);
    expect(await read.logOf(id)).toBe(0);
  });

  // DR «Order inside the term»
  it('un pedido de 89 días con plazo de 90 sigue igual', async () => {
    const { repo, seed, read } = await make();
    const id = await seed.order({ status: 'CANCELLED', statusSince: daysAgo(89) });

    expect((await repo.purgeOrders(CUTOFFS)).ordersDeleted).toBe(0);

    expect(await read.orderExists(id)).toBe(true);
  });
}

function keptOrderCasesPart1(make: RetentionFactory): void {
  // DR «Open order»
  it.each(['RESERVING', 'RESERVED', 'CONFIRMING'] as const)(
    'un pedido %s de 200 días sigue igual',
    async (status) => {
      const { repo, seed, read } = await make();
      const id = await seed.order({ status, statusSince: daysAgo(200) });

      await repo.purgeOrders(CUTOFFS);

      expect(await read.orderExists(id)).toBe(true);
    }
  );
}

function keptOrderCasesPart2(make: RetentionFactory): void {
  // DR «Paid order»
  it('un pedido PAID de 900 días, con sus líneas y su clienta, sigue igual', async () => {
    const { repo, seed, read } = await make();
    const customer = await seed.customer({ seenAt: daysAgo(900) });
    const id = await seed.order({
      ...{ status: 'PAID', statusSince: daysAgo(900), paid: true, customer },
    });

    await repo.purgeOrders(CUTOFFS);
    await repo.purgeCustomers(CUTOFFS);

    expect(await read.orderExists(id)).toBe(true);
    expect(await read.linesOf(id)).toBe(1);
    expect(await read.customerExists(customer)).toBe(true);
  });

  it('el historial de entrega de un pedido PAID sigue con él', async () => {
    const { repo, seed, read } = await make();
    const old = { status: 'PAID' as const, statusSince: daysAgo(900), paid: true, deliveryLog: 3 };
    const id = await seed.order(old);

    await repo.purgeOrders(CUTOFFS);

    expect(await read.logOf(id)).toBe(3);
  });
}

function keptOrderCasesPart3(make: RetentionFactory): void {
  // DR «Expired order with the payment claimed»
  it('un pedido EXPIRED con el pago anotado de 400 días y su clienta siguen igual', async () => {
    const { repo, seed, read } = await make();
    const customer = await seed.customer({ seenAt: daysAgo(400) });
    const claimed = expired({ statusSince: daysAgo(400), claimed: true, customer });
    const id = await seed.order(claimed);

    await repo.purgeOrders(CUTOFFS);
    await repo.purgeCustomers(CUTOFFS);

    expect(await read.orderExists(id)).toBe(true);
    expect(await read.customerExists(customer)).toBe(true);
  });
}

function keptOrderCasesPart4(make: RetentionFactory): void {
  it('un pedido con el pago hecho pero en estado EXPIRED también sigue', async () => {
    const { repo, seed, read } = await make();
    const id = await seed.order(expired({ paid: true }));

    await repo.purgeOrders(CUTOFFS);

    expect(await read.orderExists(id)).toBe(true);
  });
}

export function keptOrderCases(make: RetentionFactory): void {
  keptOrderCasesPart1(make);
  keptOrderCasesPart2(make);
  keptOrderCasesPart3(make);
  keptOrderCasesPart4(make);
}

function caseCasesPart1(make: RetentionFactory): void {
  // DR «Case still open»
  it('un pedido con un caso abierto sigue y se cuenta como retenido por un caso', async () => {
    const { repo, seed, read } = await make();
    const held = expired({ statusSince: daysAgo(120), attention: 'RESERVING_TIMEOUT' });
    const id = await seed.order(held);

    expect(await repo.countHeldByCase(CUTOFFS)).toBe(1);
    expect((await repo.purgeOrders(CUTOFFS)).ordersDeleted).toBe(0);

    expect(await read.orderExists(id)).toBe(true);
    expect(await repo.countHeldByStock(CUTOFFS)).toBe(0);
  });
}

function caseCasesPart2(make: RetentionFactory): void {
  it('un caso abierto gana sobre el stock vivo: se cuenta una sola vez', async () => {
    const { repo, seed } = await make();
    await seed.order(expired({ attention: 'SALE_NOT_APPLIED', stockReservation: 'ACTIVE' }));

    expect(await repo.countHeldByCase(CUTOFFS)).toBe(1);
    expect(await repo.countHeldByStock(CUTOFFS)).toBe(0);
  });

  it('un pedido de 89 días con un caso abierto no se cuenta como retenido', async () => {
    const { repo, seed } = await make();
    await seed.order({
      status: 'EXPIRED',
      statusSince: daysAgo(89),
      attention: 'SALE_NOT_APPLIED',
    });

    expect(await repo.countHeldByCase(CUTOFFS)).toBe(0);
  });
}

export function caseCases(make: RetentionFactory): void {
  caseCasesPart1(make);
  caseCasesPart2(make);
}

function stockCasesPart1(make: RetentionFactory): void {
  // DR «Order with a live reservation», más las líneas y los comandos vivos
  it.each([
    ['una reserva ACTIVE', { stockReservation: 'ACTIVE' }],
    ['una reserva FROZEN', { stockReservation: 'FROZEN' }],
    ['una reserva SOLD', { stockReservation: 'SOLD' }],
    ['una línea REQUESTED', { lineReservation: 'REQUESTED' }],
    ['una línea ACTIVE', { lineReservation: 'ACTIVE' }],
    ['una línea SOLD', { lineReservation: 'SOLD' }],
    // DR «Pending stock command»
    ['un comando de stock PENDING', { pendingCommand: true }],
  ] as const)('un pedido con %s sigue y se cuenta como retenido por stock', async (_name, live) => {
    const { repo, seed, read } = await make();
    const id = await seed.order(expired({ statusSince: daysAgo(120), ...live }));

    expect(await repo.countHeldByStock(CUTOFFS)).toBe(1);
    expect((await repo.purgeOrders(CUTOFFS)).ordersDeleted).toBe(0);

    expect(await read.orderExists(id)).toBe(true);
    expect(await read.stockReservationExists(id)).toBe('stockReservation' in live);
    expect(await repo.countHeldByCase(CUTOFFS)).toBe(0);
  });
}

function stockCasesPart2(make: RetentionFactory): void {
  it('una reserva y una línea RELEASED ya no retienen el pedido', async () => {
    const { repo, seed, read } = await make();
    const closed = expired({ lineReservation: 'RELEASED', stockReservation: 'RELEASED' });
    const id = await seed.order(closed);

    expect((await repo.purgeOrders(CUTOFFS)).ordersDeleted).toBe(1);

    expect(await read.orderExists(id)).toBe(false);
  });
}

export function stockCases(make: RetentionFactory): void {
  stockCasesPart1(make);
  stockCasesPart2(make);
}

export function bulkCases(make: RetentionFactory): void {
  it('con 120 pedidos fuera del plazo, purgeOrders los borra todos', async () => {
    const { repo, seed } = await make();
    for (let i = 0; i < 120; i++) await seed.order(expired());

    const purged = await repo.purgeOrders(CUTOFFS);

    expect(purged).toEqual({ ordersDeleted: 120, customersDeleted: 120 });
    expect(await repo.count(CUTOFFS)).toEqual({ ordersDeleted: 0, customersDeleted: 0 });
  });

  it('count da lo mismo que después borran purgeOrders y purgeCustomers, y no borra nada', async () => {
    const { repo, seed, read } = await make();
    const kept = await seed.order(expired({ pendingCommand: true }));
    for (let i = 0; i < 3; i++) await seed.order(expired());
    await seed.customer({ seenAt: daysAgo(100) });

    const counted = await repo.count(CUTOFFS);

    expect(await read.orderExists(kept)).toBe(true);
    const orders = await repo.purgeOrders(CUTOFFS);
    const customers = await repo.purgeCustomers(CUTOFFS);
    expect(counted.ordersDeleted).toBe(orders.ordersDeleted);
    expect(counted.customersDeleted).toBe(orders.customersDeleted + customers);
  });
}
