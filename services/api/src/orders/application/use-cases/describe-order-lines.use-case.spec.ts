import { randomUUID } from 'node:crypto';
import { FakeLineDescriptions } from '../../testing/fake-line-descriptions.js';
import type { LineDescription, LineDescriptionsPort } from '../ports/line-descriptions.port.js';
import { DescribeOrderLinesUseCase } from './describe-order-lines.use-case.js';

// Un puerto que cuenta sus llamadas y anota los ids que recibió.
class CountingPort implements LineDescriptionsPort {
  readonly calls: (readonly string[])[] = [];

  constructor(private readonly inner: LineDescriptionsPort) {}

  describe(variantIds: readonly string[]): Promise<Map<string, LineDescription>> {
    this.calls.push(variantIds);
    return this.inner.describe(variantIds);
  }
}

function setup() {
  const fake = new FakeLineDescriptions();
  const port = new CountingPort(fake);
  return { fake, port, useCase: new DescribeOrderLinesUseCase(port) };
}

const sandalia = (variantId: string) => ({
  ...{ variantId, productName: 'Sandalia Mia', slug: 'sandalia-mia', size: '37' },
  ...{ color: 'Beige', photos: [] },
});

function oneCallCases(): void {
  it('llama una sola vez al puerto para dos pedidos con una variante repetida', async () => {
    const { fake, port, useCase } = setup();
    const [first, second] = [randomUUID(), randomUUID()];
    fake.set(sandalia(first));
    fake.set({ ...sandalia(second), productName: 'Bota' });

    const described = await useCase.execute([
      ...[
        { variantId: first, sku: 'SAN-37' },
        { variantId: second, sku: 'BOT-38' },
      ],
      ...[{ variantId: first, sku: 'SAN-37' }],
    ]);

    expect(port.calls).toEqual([[first, second]]);
    expect(described.get(first)?.productName).toBe('Sandalia Mia');
    expect(described.get(second)?.productName).toBe('Bota');
  });
}

function absentCases(): void {
  it('una variante ausente sale con el SKU como nombre y el resto nulo', async () => {
    const { useCase } = setup();
    const variantId = randomUUID();

    const described = await useCase.execute([{ variantId, sku: 'VIEJO-40' }]);

    expect(described.get(variantId)).toEqual({
      ...{ productName: 'VIEJO-40', slug: null, size: null, color: null, photo: null },
    });
  });
}

function privacyCases(): void {
  it('el resultado no tiene claves name ni phone', async () => {
    const { fake, useCase } = setup();
    const variantId = randomUUID();
    fake.set(sandalia(variantId));

    const described = await useCase.execute([{ variantId, sku: 'SAN-37' }]);

    const keys = Object.keys(described.get(variantId) ?? {});
    expect(keys).not.toContain('name');
    expect(keys).not.toContain('phone');
  });
}

describe('DescribeOrderLinesUseCase', () => {
  oneCallCases();
  absentCases();
  privacyCases();
});
