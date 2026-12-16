// Monograma «VS» de la marca (de `.ux/standard/brand/monograma-vs.svg`), en una sola tinta para que tome el color
// del texto (`currentColor`). Los logos con nombre se sirven desde `public/brand/`.
export const MONOGRAM_VIEWBOX = '0 0 383.2 383.9';
export const MONOGRAM_PATH =
  'M276.7 362.9 C338.1 356.1 375.3 314 359.7 269.1 C350.4 242.4 339.5 234.2 266 198.7 C210.3 171.8 196.7 143 225.9 114 C262.9 77.2 328 92.7 340.1 141.2 C343.7 155.4 344.7 154.7 349 135.6 C354.6 110.6 354.7 111 339.8 102.6 C278.3 68.2 189.5 102.8 189.9 161 C190 193.4 203 207.2 259.4 235.6 C314.1 263.2 325.8 272.5 332.2 293.3 C342.9 328.6 309.3 359 259.5 359 C206.1 359 172.7 328.8 170.3 278.2 C169.6 263.9 169.2 263.5 165.1 273.5 C156 295.3 153.6 309.8 157.7 318 C172.9 348.5 226 368.6 276.7 362.9Z M160.2 267.8 C163.3 260.5 171.5 240.8 178.5 224 C189 198.9 191.1 193 190.6 190.2 C189.4 182.7 188.5 184 178.9 207 C168.2 232.9 171.6 236.7 144 168.5 C138.6 155.3 126.5 125.4 117 102 C85.3 23.9 85.6 26.4 108.6 24.6 C119.1 23.8 121 23.4 120.8 22.1 C120.3 19.7 21.3 19.2 20.3 21.5 C19.5 23.8 20.3 24.2 27.2 25.2 C48.2 28 45.8 24.1 89 128.5 C114.1 189.2 150.2 275.4 151.6 278.2 C153.8 282.5 154.3 281.9 160.2 267.8Z M220.8 103.6 C225.7 100.5 225.8 100.4 231.4 87 C255.3 30.6 262.3 25 310.4 25 C337.5 25 340.8 24.6 339.7 21.6 C339.1 20.2 335.7 20 309.3 20 C250.4 20.1 249.4 20.8 227.6 75.8 C213.8 110.6 214.5 107.6 220.8 103.6Z';

export type BrandVariant = 'monogram' | 'horizontal' | 'horizontal-dark' | 'vertical' | 'vertical-dark';

// Archivo de cada versión con nombre (el monograma se dibuja en línea).
export const LOGO_FILES: Record<Exclude<BrandVariant, 'monogram'>, string> = {
  horizontal: '/brand/logo-horizontal.svg',
  'horizontal-dark': '/brand/logo-horizontal-oscuro.svg',
  vertical: '/brand/logo-vertical.svg',
  'vertical-dark': '/brand/logo-vertical-oscuro.svg',
};

// Proporción de cada logo (ancho y alto del `viewBox`): se escribe en el `<img>` para reservar el sitio y evitar saltos.
export const LOGO_SIZES: Record<Exclude<BrandVariant, 'monogram'>, { width: number; height: number }> = {
  horizontal: { width: 879, height: 293 },
  'horizontal-dark': { width: 879, height: 293 },
  vertical: { width: 559, height: 619 },
  'vertical-dark': { width: 559, height: 619 },
};
