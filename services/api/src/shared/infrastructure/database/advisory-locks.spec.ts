import {
  NS_ENQUEUE,
  NS_ORDER_CUSTOMER,
  NS_ORDER_IDEMPOTENCY,
  NS_PROCESS,
} from './advisory-locks.js';

describe('espacios de candado consultivo', () => {
  it('tienen los valores fijados', () => {
    expect([NS_ENQUEUE, NS_PROCESS, NS_ORDER_CUSTOMER, NS_ORDER_IDEMPOTENCY]).toEqual([1, 2, 3, 4]);
  });

  it('son distintos entre sí', () => {
    const spaces = [NS_ENQUEUE, NS_PROCESS, NS_ORDER_CUSTOMER, NS_ORDER_IDEMPOTENCY];

    expect(new Set(spaces).size).toBe(4);
  });
});
