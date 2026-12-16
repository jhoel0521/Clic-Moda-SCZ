// La foto del banner de la portada, en un solo lugar. Para cambiarla por una foto real (p. ej. fotos verticales
// 3:4 de calzado bajo): generar los archivos con `scripts/hero-images.mjs` (que lee los mismos nombres, anchos y
// recortes) y, si cambia la proporción o el texto alternativo, ajustar esta tabla. Nada más del banner depende de la foto.

export interface HeroCrop {
  /** Prefijo de los archivos en `public/hero/`: `hero-<name>-<ancho>.avif|webp`. */
  name: string;
  /** Anchos generados, de menor a mayor; el último es el ancho propio de la imagen recortada. */
  widths: number[];
  /** Medidas del recorte completo: fijan la proporción reservada (CLS 0). */
  width: number;
  height: number;
}

/** Escritorio: la foto ocupa la mitad derecha del banner y se funde con el fondo a la izquierda. */
export const HERO_WIDE: HeroCrop = {
  name: 'wide',
  widths: [800, 1200, 1610],
  width: 1610,
  height: 1530,
};

/** Teléfono: otro recorte, para ponerla debajo del texto. */
export const HERO_TALL: HeroCrop = {
  name: 'tall',
  widths: [480, 720, 960, 1280],
  width: 1530,
  height: 1280,
};

export const HERO_ALT =
  'Tres pares de sandalias de taco (caramelo, crema y azul noche) sobre bloques de travertino, con cintas de satén';

/** Textos del banner (el nombre de la marca sale de la configuración). */
export const HERO_TITLE = 'Nueva colección';
export const HERO_CTA = 'Comprar ahora';

/** `srcset` de un recorte en un formato. */
export const heroSrcset = (crop: HeroCrop, ext: 'avif' | 'webp'): string =>
  crop.widths.map((w) => `/hero/hero-${crop.name}-${w}.${ext} ${w}w`).join(', ');

/** Archivo de respaldo del `<img>` (un ancho intermedio). */
export const heroFallback = (crop: HeroCrop): string =>
  `/hero/hero-${crop.name}-${crop.widths[Math.floor((crop.widths.length - 1) / 2)] ?? crop.widths[0]}.webp`;
