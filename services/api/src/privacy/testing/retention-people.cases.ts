import {
  CUTOFFS,
  daysAgo,
  expired,
  type RetentionFactory,
  type SeedAccount,
} from './retention-contract-types.js';

function customerCasesPart1(make: RetentionFactory): void {
  // DR «Only never-paid orders»
  it('una clienta con solo un pedido sin pagar fuera del plazo se borra con él', async () => {
    const { repo, seed, read } = await make();
    const customer = await seed.customer({ seenAt: daysAgo(100) });
    const id = await seed.order(expired({ statusSince: daysAgo(100), customer }));

    const purged = await repo.purgeOrders(CUTOFFS);

    expect(purged).toEqual({ ordersDeleted: 1, customersDeleted: 1 });
    expect(await read.orderExists(id)).toBe(false);
    expect(await read.customerExists(customer)).toBe(false);
  });
}

function customerCasesPart2(make: RetentionFactory): void {
  // DR «A paid order keeps the customer»
  it('un pedido PAID conserva a la clienta aunque se borre su pedido cancelado', async () => {
    const { repo, seed, read } = await make();
    const customer = await seed.customer({ seenAt: daysAgo(100) });
    const paid = await seed.order({
      ...{ status: 'PAID', statusSince: daysAgo(100), paid: true, customer },
    });
    const cancelled = await seed.order(expired({ status: 'CANCELLED', customer }));

    const purged = await repo.purgeOrders(CUTOFFS);

    expect(purged).toEqual({ ordersDeleted: 1, customersDeleted: 0 });
    expect(await read.orderExists(cancelled)).toBe(false);
    expect(await read.orderExists(paid)).toBe(true);
    expect(await read.customerExists(customer)).toBe(true);
  });
}

function customerCasesPart3(make: RetentionFactory): void {
  // DR «Customer seen recently»
  it('una clienta sin pedidos registrada hace 2 días sigue igual', async () => {
    const { repo, seed, read } = await make();
    const customer = await seed.customer({ seenAt: daysAgo(2) });

    expect(await repo.purgeCustomers(CUTOFFS)).toBe(0);

    expect(await read.customerExists(customer)).toBe(true);
  });
}

function customerCasesPart4(make: RetentionFactory): void {
  it('una clienta de un pedido borrado, registrada hace 2 días, sigue igual', async () => {
    const { repo, seed, read } = await make();
    const customer = await seed.customer({ seenAt: daysAgo(2) });
    await seed.order(expired({ customer }));

    const purged = await repo.purgeOrders(CUTOFFS);

    expect(purged).toEqual({ ordersDeleted: 1, customersDeleted: 0 });
    expect(await read.customerExists(customer)).toBe(true);
  });
}

function customerCasesPart5(make: RetentionFactory): void {
  it('una clienta que ya no tenía pedidos y no se ve desde hace 100 días se borra', async () => {
    const { repo, seed, read } = await make();
    const customer = await seed.customer({ seenAt: daysAgo(100) });

    expect((await repo.count(CUTOFFS)).customersDeleted).toBe(1);
    expect(await repo.purgeCustomers(CUTOFFS)).toBe(1);

    expect(await read.customerExists(customer)).toBe(false);
  });

  it('con 120 clientas sin pedidos, purgeCustomers las borra todas', async () => {
    const { repo, seed } = await make();
    for (let i = 0; i < 120; i++) await seed.customer({ seenAt: daysAgo(100) });

    expect(await repo.purgeCustomers(CUTOFFS)).toBe(120);
  });
}

export function customerCases(make: RetentionFactory): void {
  customerCasesPart1(make);
  customerCasesPart2(make);
  customerCasesPart3(make);
  customerCasesPart4(make);
  customerCasesPart5(make);
}

function accountCasesPart1(make: RetentionFactory): void {
  // DR «Account idle past the term» (con un pedido PAID, que no la retiene)
  it('una cuenta que entró hace 366 días con un pedido PAID se lista y se cuenta', async () => {
    const { repo, seed } = await make();
    const id = await seed.account({ lastSignInAt: daysAgo(366), orderStatus: 'PAID' });

    expect(await repo.idleAccounts(CUTOFFS, 50)).toEqual([id]);
    expect(await repo.countIdleAccounts(CUTOFFS)).toBe(1);
  });

  // DR «Account used recently»
  it('una cuenta que entró hace 10 días no se lista', async () => {
    const { repo, seed } = await make();
    await seed.account({ lastSignInAt: daysAgo(10) });

    expect(await repo.idleAccounts(CUTOFFS, 50)).toEqual([]);
    expect(await repo.countIdleAccounts(CUTOFFS)).toBe(0);
  });
}

function accountCasesPart2(make: RetentionFactory): void {
  // DR «Account with an open order»
  it.each(['RESERVING', 'RESERVED', 'CONFIRMING'] as const)(
    'una cuenta inactiva con un pedido %s no se lista',
    async (orderStatus) => {
      const { repo, seed } = await make();
      await seed.account({ lastSignInAt: daysAgo(400), orderStatus });

      expect(await repo.idleAccounts(CUTOFFS, 50)).toEqual([]);
      expect(await repo.countIdleAccounts(CUTOFFS)).toBe(0);
    }
  );
}

function accountCasesPart3(make: RetentionFactory): void {
  it('una cuenta inactiva con un pedido cerrado pero con un caso abierto no se lista', async () => {
    const { repo, seed } = await make();
    const held: SeedAccount = {
      ...{ lastSignInAt: daysAgo(400), orderStatus: 'EXPIRED', attention: 'SALE_AFTER_CLOSE' },
    };
    await seed.account(held);

    expect(await repo.countIdleAccounts(CUTOFFS)).toBe(0);
  });

  it('idleAccounts respeta el límite y va de la más vieja a la más nueva', async () => {
    const { repo, seed } = await make();
    const newest = await seed.account({ lastSignInAt: daysAgo(400) });
    const oldest = await seed.account({ lastSignInAt: daysAgo(900) });
    const middle = await seed.account({ lastSignInAt: daysAgo(600) });

    expect(await repo.idleAccounts(CUTOFFS, 2)).toEqual([oldest, middle]);
    expect(await repo.idleAccounts(CUTOFFS, 10)).toEqual([oldest, middle, newest]);
  });
}

function accountCasesPart4(make: RetentionFactory): void {
  // DR «Account with money to give back»
  it('una cuenta inactiva con dinero por devolver en su pedido entregado no se lista', async () => {
    const { repo, seed } = await make();
    await seed.account({ lastSignInAt: daysAgo(400), orderStatus: 'PAID', refund: 'DUE' });

    expect(await repo.idleAccounts(CUTOFFS, 50)).toEqual([]);
    expect(await repo.countIdleAccounts(CUTOFFS)).toBe(0);
  });

  it('con la devolución ya registrada, la cuenta inactiva se lista', async () => {
    const { repo, seed } = await make();
    const settled: SeedAccount = {
      lastSignInAt: daysAgo(400),
      orderStatus: 'PAID',
      refund: 'DONE',
    };
    const id = await seed.account(settled);

    expect(await repo.idleAccounts(CUTOFFS, 50)).toEqual([id]);
    expect(await repo.countIdleAccounts(CUTOFFS)).toBe(1);
  });
}

export function accountCases(make: RetentionFactory): void {
  accountCasesPart1(make);
  accountCasesPart2(make);
  accountCasesPart3(make);
  accountCasesPart4(make);
}
