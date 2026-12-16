// Abre un <dialog> como modal y deja el foco en la opción segura (`data-safe`): `autoFocus` de React corre
// antes de abrirlo y el foco se pierde, así que se pide después de `showModal()`.
export function openModal(dialog: HTMLDialogElement | null): void {
  if (!dialog) return;
  dialog.showModal();
  dialog.querySelector<HTMLElement>('[data-safe]')?.focus();
}
