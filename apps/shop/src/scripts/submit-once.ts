// Un solo envío por confirmación: al enviar, el botón [data-submit-once] se desactiva y una región
// aria-live anuncia «Confirmando…». Sin JavaScript el servidor sigue aceptando el doble toque con la misma clave.
const BUSY_TEXT = 'Confirmando…';

interface Lockable {
  querySelectorAll(selector: string): Iterable<{ disabled?: boolean }>;
  querySelector(selector: string): { textContent: string | null } | null;
}

export function lockForm(form: Lockable): void {
  for (const button of form.querySelectorAll('[data-submit-once]')) button.disabled = true;
  const status = form.querySelector('[data-submit-status]');
  if (status) status.textContent = BUSY_TEXT;
}

export function unlockForm(form: Lockable): void {
  for (const button of form.querySelectorAll('[data-submit-once]')) button.disabled = false;
  const status = form.querySelector('[data-submit-status]');
  if (status) status.textContent = '';
}

// Un solo grupo de escuchas en el documento. Al volver con «Atrás» (página en caché) el botón se libera.
export function initSubmitOnce(): void {
  document.addEventListener('submit', (event) => {
    const form = (event.target as HTMLElement).closest('form');
    if (form?.querySelector('[data-submit-once]')) lockForm(form);
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) document.querySelectorAll('form').forEach(unlockForm);
  });
}
