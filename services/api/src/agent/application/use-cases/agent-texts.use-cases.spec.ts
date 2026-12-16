import { FakeClock } from '../../../shared/testing/fake-clock.js';
import { UnknownAgentTextError } from '../../domain/agent-text.errors.js';
import { InMemoryAgentTexts } from '../../testing/in-memory-agent-texts.js';
import { ListAgentTextsUseCase } from './list-agent-texts.use-case.js';
import { ResetAgentTextUseCase } from './reset-agent-text.use-case.js';
import { SaveAgentTextUseCase } from './save-agent-text.use-case.js';

function build() {
  const texts = new InMemoryAgentTexts();
  const clock = new FakeClock();
  return {
    texts,
    clock,
    save: new SaveAgentTextUseCase(texts, clock),
    reset: new ResetAgentTextUseCase(texts),
    list: new ListAgentTextsUseCase(texts),
  };
}

describe('guardar y volver al genérico', () => {
  // AT «Save the payment text»
  it('guarda el texto recortado, con la hora del reloj, y la siguiente lectura lo trae', async () => {
    const { save, list, clock } = build();

    const saved = await save.execute({ key: 'PAGOS', body: '  Pagamos por QR  ', by: 'u-1' });

    expect(saved).toEqual({
      ...{ key: 'PAGOS', body: 'Pagamos por QR', isDefault: false },
      updatedAt: clock.now(),
    });
    const stored = (await list.execute()).find((text) => text.key === 'PAGOS');
    expect(stored?.body).toBe('Pagamos por QR');
  });

  // AT «Back to generic»
  it('volver al genérico borra lo guardado', async () => {
    const { save, reset, list } = build();
    await save.execute({ key: 'PAGOS', body: 'Pagamos por QR', by: null });

    const back = await reset.execute({ key: 'PAGOS' });

    expect(back).toMatchObject({ key: 'PAGOS', isDefault: true, updatedAt: null });
    expect((await list.execute()).every((text) => text.isDefault)).toBe(true);
  });
});

describe('guardar: lo que se rechaza', () => {
  // AT «Text too long»
  it.each(['', '   ', 'x'.repeat(4001)])(
    'un texto de %j caracteres da 422 en body',
    async (body) => {
      const { save } = build();

      await expect(
        save.execute({ key: 'PAGOS', body: body.slice(0, 4001), by: null })
      ).rejects.toMatchObject({
        issues: [{ field: 'body' }],
      });
    }
  );

  it('una clave desconocida da 404 al guardar y al borrar', async () => {
    const { save, reset } = build();

    await expect(save.execute({ key: 'OTRA', body: 'x', by: null })).rejects.toBeInstanceOf(
      UnknownAgentTextError
    );
    await expect(reset.execute({ key: 'pagos' })).rejects.toBeInstanceOf(UnknownAgentTextError);
  });
});
