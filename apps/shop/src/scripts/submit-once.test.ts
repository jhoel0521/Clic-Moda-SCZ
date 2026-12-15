import { describe, expect, it } from 'vitest';
import { lockForm, unlockForm } from './submit-once';

function fakeForm() {
  const button = { disabled: false };
  const status = { textContent: '' as string | null };
  return {
    button,
    status,
    form: {
      querySelectorAll: () => [button],
      querySelector: (selector: string) => (selector === '[data-submit-status]' ? status : null),
    },
  };
}

describe('submit-once', () => {
  it('enviar el formulario desactiva el botón y anuncia Confirmando…', () => {
    const { form, button, status } = fakeForm();
    lockForm(form);
    expect(button.disabled).toBe(true);
    expect(status.textContent).toBe('Confirmando…');
  });

  it('al volver a la página el botón se libera y el anuncio se borra', () => {
    const { form, button, status } = fakeForm();
    lockForm(form);
    unlockForm(form);
    expect(button.disabled).toBe(false);
    expect(status.textContent).toBe('');
  });
});
