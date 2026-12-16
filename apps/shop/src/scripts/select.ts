// Desplegable de la tienda (components/ui/Select.astro): el HTML del botón y de la lista ya viene del servidor; aquí
// solo se conecta. Sigue el patrón «select-only combobox» de la WAI-ARIA: el foco queda en el botón y la opción
// activa se anuncia con `aria-activedescendant`. El valor se escribe en el `<select>` nativo, que es el que viaja
// en el formulario, así la URL del GET no cambia.

/** Índice al que lleva una tecla de movimiento (sin salirse de la lista); `null` si la tecla no mueve. */
export function moveIndex(key: string, current: number, count: number): number | null {
  if (count <= 0) return null;
  const last = count - 1;
  switch (key) {
    case 'ArrowDown':
      return Math.min(current + 1, last);
    case 'ArrowUp':
      return Math.max(current - 1, 0);
    case 'Home':
      return 0;
    case 'End':
      return last;
    case 'PageDown':
      return Math.min(current + 10, last);
    case 'PageUp':
      return Math.max(current - 10, 0);
    default:
      return null;
  }
}

/** Primera opción cuyo texto empieza por lo tecleado, buscando desde la siguiente a la activa. */
export function typeaheadIndex(labels: string[], typed: string, from: number): number {
  const needle = typed.toLowerCase();
  const count = labels.length;
  for (let step = 0; step < count; step++) {
    const index = (from + (typed.length > 1 ? 0 : 1) + step) % count;
    if (labels[index]?.toLowerCase().startsWith(needle)) return index;
  }
  return -1;
}

const MAX_LIST_HEIGHT = 256;

class SelectControl {
  private readonly options: HTMLElement[];
  private readonly labels: string[];
  private active = -1;
  private typed = '';
  private typedTimer = 0;

  constructor(
    private readonly root: HTMLElement,
    private readonly native: HTMLSelectElement,
    private readonly trigger: HTMLButtonElement,
    private readonly list: HTMLElement,
    private readonly valueText: HTMLElement
  ) {
    this.options = [...list.querySelectorAll<HTMLElement>('[role="option"]')];
    this.labels = this.options.map((option) => option.textContent?.trim() ?? '');
  }

  private get isOpen(): boolean {
    return !this.list.hidden;
  }

  private get selected(): number {
    return Math.max(
      this.options.findIndex((o) => o.dataset.value === this.native.value),
      0
    );
  }

  paint = (): void => {
    this.options.forEach((option, i) =>
      option.setAttribute('aria-selected', i === this.selected ? 'true' : 'false')
    );
    this.valueText.textContent = this.labels[this.selected] ?? '';
  };

  private setActive(index: number): void {
    this.options.forEach((option, i) => option.toggleAttribute('data-active', i === index));
    this.active = index;
    const option = this.options[index];
    if (!option) return void this.trigger.removeAttribute('aria-activedescendant');
    this.trigger.setAttribute('aria-activedescendant', option.id);
    option.scrollIntoView({ block: 'nearest' });
  }

  private open(): void {
    if (this.isOpen) return;
    this.list.hidden = false;
    this.trigger.setAttribute('aria-expanded', 'true');
    // Abre hacia arriba si abajo no cabe y arriba hay más sitio.
    const rect = this.trigger.getBoundingClientRect();
    const need = Math.min(this.list.scrollHeight, MAX_LIST_HEIGHT);
    const below = window.innerHeight - rect.bottom;
    this.list.toggleAttribute('data-up', below < need + 8 && rect.top > below);
    this.setActive(this.selected);
  }

  private close(): void {
    if (!this.isOpen) return;
    this.list.hidden = true;
    this.trigger.setAttribute('aria-expanded', 'false');
    this.setActive(-1);
  }

  private choose(index: number): void {
    const value = this.options[index]?.dataset.value;
    if (value === undefined) return;
    const changed = this.native.value !== value;
    this.native.value = value;
    this.paint();
    this.close();
    if (changed) this.native.dispatchEvent(new Event('change', { bubbles: true }));
  }

  private optionAt(event: Event): number {
    const option = (event.target as Element).closest<HTMLElement>('[role="option"]');
    return option ? this.options.indexOf(option) : -1;
  }

  private typeahead(key: string): void {
    this.typed += key;
    window.clearTimeout(this.typedTimer);
    this.typedTimer = window.setTimeout(() => (this.typed = ''), 600);
    const found = typeaheadIndex(this.labels, this.typed, this.active);
    if (found >= 0) this.setActive(found);
  }

  private onKeydown = (event: KeyboardEvent): void => {
    if (event.key === 'Tab') return void (this.isOpen && this.choose(this.active));
    if (this.handle(event)) event.preventDefault();
  };

  /** Atiende la tecla; devuelve si la usó (entonces el navegador no hace lo suyo: desplazar, enviar el formulario). */
  private handle({ key, ctrlKey, metaKey, altKey }: KeyboardEvent): boolean {
    if (!this.isOpen) {
      const opens = ['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(key);
      if (opens) this.open();
      return opens;
    }
    const target = moveIndex(key, this.active, this.options.length);
    if (target !== null) this.setActive(target);
    else if (key === 'Enter' || key === ' ') this.choose(this.active);
    else if (key === 'Escape') this.close();
    else if (key.length === 1 && !ctrlKey && !metaKey && !altKey) this.typeahead(key);
    else return false;
    return true;
  }

  private connectList(): void {
    const { list, trigger } = this;
    // El foco no se va del botón al tocar una opción.
    list.addEventListener('pointerdown', (event) => event.preventDefault());
    list.addEventListener('click', (event) => {
      const index = this.optionAt(event);
      if (index < 0) return;
      this.choose(index);
      trigger.focus();
    });
    list.addEventListener('pointermove', (event) => {
      const index = this.optionAt(event);
      if (index >= 0 && index !== this.active) this.setActive(index);
    });
  }

  connect(): void {
    const { root, native, trigger } = this;
    trigger.addEventListener('click', () => (this.isOpen ? this.close() : this.open()));
    trigger.addEventListener('keydown', this.onKeydown);
    root.querySelector('label')?.addEventListener('click', () => trigger.focus());
    this.connectList();
    root.addEventListener('focusout', (event) => {
      if (!root.contains(event.relatedTarget as Node | null)) this.close();
    });
    document.addEventListener('pointerdown', (event) => {
      if (!root.contains(event.target as Node)) this.close();
    });
    // Restablecer el formulario o volver a la página (el navegador repone los valores): el botón sigue al nativo.
    native.closest('form')?.addEventListener('reset', () => setTimeout(this.paint));
    window.addEventListener('pageshow', this.paint);
    this.paint();
  }
}

function enhance(root: HTMLElement): void {
  const native = root.querySelector<HTMLSelectElement>('select');
  const trigger = root.querySelector<HTMLButtonElement>('[data-trigger]');
  const list = root.querySelector<HTMLElement>('[data-list]');
  const valueText = root.querySelector<HTMLElement>('[data-value]');
  if (native && trigger && list && valueText)
    new SelectControl(root, native, trigger, list, valueText).connect();
}

export function enhanceSelects(): void {
  document.querySelectorAll<HTMLElement>('[data-select]').forEach(enhance);
}
