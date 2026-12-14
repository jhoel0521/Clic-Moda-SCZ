import { describe, expect, it, vi } from 'vitest';
import { stubApi } from '../test/api-stub';
import {
  RULES_RETRY_AFTER_MS,
  checkoutRules,
  RULES_TTL_MS,
  createRulesStore,
  type CheckoutRules,
} from './checkout-rules';

const RULES: CheckoutRules = { maxPairs: 2, maxLines: 5, holdSeconds: 1800 };

function world() {
  const clock = { t: 1_000_000 };
  const state = { current: RULES, failing: false };
  const load = vi.fn(() =>
    state.failing ? Promise.reject(new Error('API caída')) : Promise.resolve(state.current)
  );
  return { clock, state, load, store: createRulesStore({ load, now: () => clock.t }) };
}

describe('caché de las reglas de compra', () => {
  it('dentro de 15 s no vuelve a pedirlas a la API', async () => {
    const { store, load, clock } = world();
    await store.get();
    clock.t += RULES_TTL_MS - 1;
    expect(await store.get()).toEqual(RULES);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('pasados 15 s vuelve a leerlas', async () => {
    const { store, state, clock } = world();
    await store.get();
    state.current = { ...RULES, maxPairs: 3 };
    clock.t += RULES_TTL_MS;
    expect((await store.get())?.maxPairs).toBe(3);
  });
});

describe('caché de las reglas ante fallos', () => {
  it('si nunca se pudieron leer da null y reintenta a los 5 s', async () => {
    const { store, state, load, clock } = world();
    state.failing = true;
    expect(await store.get()).toBeNull();
    clock.t += RULES_RETRY_AFTER_MS - 1;
    await store.get();
    expect(load).toHaveBeenCalledTimes(1);
    state.failing = false;
    clock.t += 1;
    expect(await store.get()).toEqual(RULES);
  });

  it('ante un fallo entrega la última lectura válida', async () => {
    const { store, state, clock } = world();
    await store.get();
    state.failing = true;
    clock.t += RULES_TTL_MS;
    expect(await store.get()).toEqual(RULES);
  });
});

describe('checkoutRules', () => {
  it('lee GET /public/checkout-rules y se queda con el resultado', async () => {
    const sent = stubApi({ rules: RULES });
    expect(await checkoutRules()).toEqual(RULES);
    await checkoutRules();
    expect(sent.map((request) => request.pathname)).toEqual(['/public/checkout-rules']);
  });

  it('da null si la API no responde', async () => {
    stubApi({ rules: new Error('caída') });
    expect(await checkoutRules()).toBeNull();
  });
});
