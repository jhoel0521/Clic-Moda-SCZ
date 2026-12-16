// Botón de ojo de los campos de contraseña (components/ui/PasswordInput.astro). La contraseña nunca se guarda ni se
// registra: solo se cambia el `type` del mismo `<input>`.

export const SHOW_LABEL = 'Mostrar contraseña';
export const HIDE_LABEL = 'Ocultar contraseña';

/** Nombre accesible del botón según si la contraseña se ve. */
export const labelFor = (visible: boolean): string => (visible ? HIDE_LABEL : SHOW_LABEL);

function enhance(root: HTMLElement): void {
  const input = root.querySelector<HTMLInputElement>('input');
  const toggle = root.querySelector<HTMLButtonElement>('[data-toggle]');
  const eye = root.querySelector('[data-eye]');
  const eyeOff = root.querySelector('[data-eye-off]');
  if (!input || !toggle || !eye || !eyeOff) return;

  const show = (visible: boolean): void => {
    // El cursor y la selección sobreviven al cambio de tipo.
    const { selectionStart, selectionEnd, selectionDirection } = input;
    input.type = visible ? 'text' : 'password';
    if (selectionStart !== null && selectionEnd !== null)
      input.setSelectionRange(selectionStart, selectionEnd, selectionDirection ?? undefined);
    toggle.setAttribute('aria-label', labelFor(visible));
    eye.classList.toggle('hidden', visible);
    eyeOff.classList.toggle('hidden', !visible);
  };

  // Con el puntero, el campo no pierde el foco al pulsar el botón; con el teclado el foco queda en el botón.
  toggle.addEventListener('pointerdown', (event) => event.preventDefault());
  toggle.addEventListener('click', () => show(input.type === 'password'));
  // Al enviar, y al volver a la página desde el historial, la contraseña vuelve a ocultarse.
  input.form?.addEventListener('submit', () => show(false));
  window.addEventListener('pageshow', () => show(false));
}

export function enhancePasswords(): void {
  document.querySelectorAll<HTMLElement>('[data-password]').forEach(enhance);
}
