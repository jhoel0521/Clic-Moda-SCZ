import { randomUUID } from 'node:crypto';
import { FakeOrderAccountLinks } from '../../testing/fake-order-account-links.js';
import { GetOrderAccountLinkUseCase } from './get-order-account-link.use-case.js';

function setup() {
  const links = new FakeOrderAccountLinks();
  const spy = vi.spyOn(links, 'linkStateOf');
  return { links, spy, useCase: new GetOrderAccountLinkUseCase(links) };
}

describe('GetOrderAccountLinkUseCase', () => {
  it('COH «Order without an account» y «Order already mine»: AVAILABLE y MINE', async () => {
    const { links, useCase } = setup();
    const account = randomUUID();
    const free = links.seedOrder({ source: 'WEB' });
    const mine = links.seedOrder({ source: 'WEB', accountId: account });

    expect(await useCase.execute({ accountId: account, orderId: free })).toEqual({
      link: 'AVAILABLE',
    });
    expect(await useCase.execute({ accountId: account, orderId: mine })).toEqual({ link: 'MINE' });
    expect(links.accountOf(free)).toBeNull();
  });

  it('COH «Order that cannot be added»: cuatro respuestas iguales, y abc no llega al puerto', async () => {
    const { links, spy, useCase } = setup();
    const account = randomUUID();
    const foreign = links.seedOrder({ source: 'WEB', accountId: randomUUID() });
    const staff = links.seedOrder({ source: 'STAFF' });

    const answers = [];
    for (const orderId of [foreign, staff, randomUUID(), 'abc']) {
      answers.push(await useCase.execute({ accountId: account, orderId }));
    }

    expect(answers).toEqual(Array(4).fill({ link: 'NONE' }));
    expect(spy).toHaveBeenCalledTimes(3);
  });
});
