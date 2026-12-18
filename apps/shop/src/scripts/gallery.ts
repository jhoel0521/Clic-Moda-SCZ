// Mejora progresiva de la galería: sin JavaScript las fotos van en columna; con él, un carrusel con botones
// "Foto anterior/siguiente", miniaturas tocables y el anuncio de la posición ("Foto 2 de 4").
import { sameColor } from '../lib/color-photo';

export const clampIndex = (index: number, total: number): number =>
  Math.min(Math.max(index, 0), Math.max(total - 1, 0));

// El texto de la posición: «Foto 2 de 5, beige». El color va en minúsculas, como en el mensaje de WhatsApp.
export const positionText = (position: number, total: number, color: string | null): string => {
  const base = `Foto ${String(position)} de ${String(total)}`;
  return color ? `${base}, ${color.trim().toLowerCase()}` : base;
};

// La primera foto del color elegido; -1 si ninguna lo tiene: entonces la galería no se mueve (D12, D13).
export const indexForColor = (colors: readonly (string | null)[], color: string | null): number =>
  colors.findIndex((candidate) => sameColor(candidate, color));

// «Menos movimiento»: el paso a la foto es inmediato.
export const scrollBehaviorFor = (reducedMotion: boolean): ScrollBehavior =>
  reducedMotion ? 'instant' : 'smooth';

// Foto visible según el desplazamiento del carrusel.
export const indexAt = (scrollLeft: number, width: number, total: number): number =>
  width > 0 ? clampIndex(Math.round(scrollLeft / width), total) : 0;

interface Parts {
  track: HTMLElement;
  total: number;
  colors: (string | null)[];
  status: HTMLElement | null;
  thumbs: HTMLElement[];
  prev: HTMLButtonElement | null;
  next: HTMLButtonElement | null;
}

function partsOf(root: HTMLElement, controls: HTMLElement, track: HTMLElement): Parts {
  const slides = [...root.querySelectorAll<HTMLElement>('[data-slide]')];
  return {
    track,
    total: slides.length,
    colors: slides.map((slide) => slide.dataset.color || null),
    status: controls.querySelector<HTMLElement>('[data-status]'),
    thumbs: [...controls.querySelectorAll<HTMLElement>('[data-thumb]')],
    prev: controls.querySelector<HTMLButtonElement>('[data-prev]'),
    next: controls.querySelector<HTMLButtonElement>('[data-next]'),
  };
}

const currentOf = ({ track, total }: Parts): number =>
  indexAt(track.scrollLeft, track.clientWidth, total);

function render(parts: Parts): void {
  const index = currentOf(parts);
  if (parts.status)
    parts.status.textContent = positionText(index + 1, parts.total, parts.colors[index] ?? null);
  parts.thumbs.forEach((thumb, i) => thumb.setAttribute('aria-current', String(i === index)));
  if (parts.prev) parts.prev.disabled = index === 0;
  if (parts.next) parts.next.disabled = index === parts.total - 1;
}

function wire(parts: Parts): void {
  const goTo = (index: number): void => {
    const left = clampIndex(index, parts.total) * parts.track.clientWidth;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    parts.track.scrollTo({ left, behavior: scrollBehaviorFor(reduced) });
  };
  // Solo se mueve el carrusel, en horizontal: ni foco ni desplazamiento vertical de la página.
  document.addEventListener('color-chosen', (event) => {
    const index = indexForColor(parts.colors, (event as CustomEvent<string | null>).detail);
    if (index >= 0) goTo(index);
  });
  parts.prev?.addEventListener('click', () => goTo(currentOf(parts) - 1));
  parts.next?.addEventListener('click', () => goTo(currentOf(parts) + 1));
  parts.thumbs.forEach((thumb, i) => thumb.addEventListener('click', () => goTo(i)));
  parts.track.addEventListener('scroll', () => requestAnimationFrame(() => render(parts)), {
    passive: true,
  });
}

function initGallery(root: HTMLElement): void {
  const track = root.querySelector<HTMLElement>('[data-track]');
  const controls = root.querySelector<HTMLElement>('[data-controls]');
  if (!track || !controls || root.querySelectorAll('[data-slide]').length < 2) return;
  root.classList.add('is-carousel');
  controls.hidden = false;
  track.tabIndex = 0;
  const parts = partsOf(root, controls, track);
  wire(parts);
  render(parts);
}

export function initGalleries(): void {
  document.querySelectorAll<HTMLElement>('[data-gallery]').forEach(initGallery);
}
