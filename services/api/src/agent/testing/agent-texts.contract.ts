import type { AgentTextsRepository } from '../domain/agent-texts.repository.port.js';
import { BUSINESS_TEXT_KEYS } from '../domain/agent-values.js';

export type AgentTextsFactory = () => Promise<AgentTextsRepository>;

const NOW = new Date('2026-12-15T15:00:00Z');

function defaultCases(make: AgentTextsFactory): void {
  // BT «Before the partners deliver theirs», lado del repositorio
  it('sin textos guardados devuelve los seis genéricos, en orden y sin un dígito', async () => {
    const texts = await (await make()).all();

    expect(texts.map((text) => text.key)).toEqual([...BUSINESS_TEXT_KEYS]);
    expect(texts.every((text) => text.isDefault && text.updatedAt === null)).toBe(true);
    for (const text of texts) expect(text.body).not.toMatch(/\d/);
  });
}

function saveCases(make: AgentTextsFactory): void {
  it('guardar un texto lo deja sin ser genérico y los otros cinco siguen genéricos', async () => {
    const repository = await make();

    const saved = await repository.save('ENVIOS', 'El envío es gratis desde dos pares', null, NOW);
    const texts = await repository.all();

    expect(saved).toMatchObject({ key: 'ENVIOS', isDefault: false });
    expect(texts.find((text) => text.key === 'ENVIOS')).toMatchObject({
      body: 'El envío es gratis desde dos pares',
      isDefault: false,
    });
    expect(texts.filter((text) => text.isDefault)).toHaveLength(5);
    expect(texts.map((text) => text.key)).toEqual([...BUSINESS_TEXT_KEYS]);
  });

  it('guardar dos veces la misma clave deja el último texto', async () => {
    const repository = await make();
    await repository.save('PAGOS', 'Primero', null, NOW);

    await repository.save('PAGOS', 'Segundo', null, new Date(NOW.getTime() + 1000));

    const pagos = (await repository.all()).find((text) => text.key === 'PAGOS');
    expect(pagos?.body).toBe('Segundo');
    expect(pagos?.updatedAt?.toISOString()).toBe('2026-12-15T15:00:01.000Z');
  });
}

function removeCases(make: AgentTextsFactory): void {
  // AT «Back to generic», lado del repositorio
  it('borrar un texto guardado devuelve el genérico y deja los otros como estaban', async () => {
    const repository = await make();
    await repository.save('PAGOS', 'Pagamos por QR', null, NOW);
    await repository.save('ENVIOS', 'Envío gratis', null, NOW);

    const removed = await repository.remove('PAGOS');

    expect(removed).toMatchObject({ key: 'PAGOS', isDefault: true, updatedAt: null });
    const texts = await repository.all();
    expect(texts.find((text) => text.key === 'PAGOS')).toEqual(removed);
    expect(texts.find((text) => text.key === 'ENVIOS')?.body).toBe('Envío gratis');
  });

  it('borrar uno que nadie guardó no cambia nada y se puede guardar de nuevo', async () => {
    const repository = await make();

    expect((await repository.remove('TALLAS')).isDefault).toBe(true);
    await repository.save('TALLAS', 'Del 35 al 40', null, NOW);

    expect((await repository.all()).find((t) => t.key === 'TALLAS')?.isDefault).toBe(false);
  });
}

export function agentTextsContract(label: string, make: AgentTextsFactory): void {
  describe(`AgentTextsRepository (${label}): genéricos`, () => defaultCases(make));
  describe(`AgentTextsRepository (${label}): guardar`, () => saveCases(make));
  describe(`AgentTextsRepository (${label}): borrar`, () => removeCases(make));
}
