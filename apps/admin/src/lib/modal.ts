// Abre un <dialog> como modal y deja el foco en la opción segura (`data-safe`): `autoFocus` de React corre
// antes de abrirlo y el foco se pierde, así que se pide después de `showModal()`. El foco no mueve la vista:
// una hoja más alta que la pantalla abre arriba, con su título y su aviso a la vista, y el botón se alcanza
// deslizando.
export function openModal(dialog: HTMLDialogElement | null): void {
  if (!dialog) return;
  dialog.showModal();
  dialog.querySelector<HTMLElement>('[data-safe]')?.focus({ preventScroll: true });
  dialog.scrollTop = 0;
  // WebKit todavía lleva la vista al foco en el cuadro siguiente: se vuelve arriba otra vez.
  requestAnimationFrame(() => {
    dialog.scrollTop = 0;
  });
}
