import type { OrderSettings } from '../ports/order-settings.js';
import { GetCheckoutRulesUseCase } from './get-checkout-rules.use-case.js';

const SETTINGS: OrderSettings = {
  ...{ maxPairsPerCustomer: 3, settleWaitMs: 5000, settlePollMs: 100 },
  ...{ reservingTimeoutSeconds: 120, cartMaxLines: 10, cartMaxUnits: 10, cartTtlSeconds: 86400 },
  ...{ holdSeconds: 900, webHoldPairsLimit: 200 },
};

describe('GetCheckoutRulesUseCase', () => {
  it('devuelve los valores de la configuración', async () => {
    const rules = await new GetCheckoutRulesUseCase(SETTINGS).execute();

    expect(rules).toEqual({ maxPairs: 3, maxLines: 10, holdSeconds: 900 });
  });
});
