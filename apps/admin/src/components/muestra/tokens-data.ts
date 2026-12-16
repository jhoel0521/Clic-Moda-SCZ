// Los tokens que se muestran: coinciden con `.ux/standard/tokens.json` y con `@theme` de global.css.
export interface Swatch {
  name: string;
  hex: string;
  bg: string; // clase de Tailwind del fondo
  use: string;
}

export const COLORS: Swatch[] = [
  { name: 'bg', hex: '#faf9f5', bg: 'bg-bg', use: 'Fondo de la página (marfil)' },
  { name: 'surface', hex: '#ffffff', bg: 'bg-surface', use: 'Tarjetas, campos y listas' },
  { name: 'tint', hex: '#e3e7ee', bg: 'bg-tint', use: 'Seleccionado o resaltado (azul pálido)' },
  { name: 'band', hex: '#e8e6da', bg: 'bg-band', use: 'Franjas de marca (beige), no fondo de trabajo' },
  { name: 'hover', hex: '#f1f0ea', bg: 'bg-hover', use: 'Pasar el cursor, fondos neutros' },
  { name: 'action', hex: '#1f2a3c', bg: 'bg-action', use: 'Botón principal y texto (azul noche)' },
  { name: 'action-hover', hex: '#344662', bg: 'bg-action-hover', use: 'Botón principal al pasar el cursor' },
  { name: 'link / focus / brand', hex: '#8a5a2b', bg: 'bg-brand', use: 'Enlaces subrayados, foco y acento (bronce)' },
  { name: 'brand-light', hex: '#c9995f', bg: 'bg-brand-light', use: 'Bronce claro sobre azul noche' },
  { name: 'text', hex: '#1f2a3c', bg: 'bg-text', use: 'Texto principal' },
  { name: 'muted', hex: '#566073', bg: 'bg-muted', use: 'Texto de apoyo' },
  { name: 'border', hex: '#7a8394', bg: 'bg-border', use: 'Borde de campos (3.6:1)' },
  { name: 'line', hex: '#e2dfd3', bg: 'bg-line', use: 'Separadores y bordes de tarjeta' },
  { name: 'success', hex: '#166534', bg: 'bg-success', use: 'Listo, activo, disponible' },
  { name: 'warning', hex: '#b45309', bg: 'bg-warning', use: 'Atención, pocas unidades' },
  { name: 'danger', hex: '#b91c1c', bg: 'bg-danger', use: 'Error y acciones que borran (siempre rojo)' },
];

export const TYPE_SCALE = [
  { cls: 'font-title text-3xl', label: '3xl · 30 px · Gilda Display · título de pantalla (escritorio)' },
  { cls: 'font-title text-2xl', label: '2xl · 24 px · Gilda Display · título de pantalla (teléfono)' },
  { cls: 'text-xl font-bold', label: 'xl · 20 px · título de sección o diálogo' },
  { cls: 'text-lg font-semibold', label: 'lg · 18 px · título de tarjeta' },
  { cls: 'text-base', label: 'base · 16 px · texto y campos (nunca menos)' },
  { cls: 'text-sm', label: 'sm · 14 px · etiquetas, ayuda y errores' },
  { cls: 'text-xs font-semibold', label: 'xs · 12 px · etiquetas de estado' },
];

export const SPACES = [
  { cls: 'w-1', label: '1 · 4 px' },
  { cls: 'w-2', label: '2 · 8 px · mínimo entre controles' },
  { cls: 'w-3', label: '3 · 12 px · entre campos' },
  { cls: 'w-4', label: '4 · 16 px · margen de pantalla' },
  { cls: 'w-6', label: '6 · 24 px · dentro de tarjetas grandes' },
  { cls: 'w-12', label: '12 · 48 px · objetivo táctil' },
];

export const RADII = [
  { cls: 'rounded-md', label: 'md · 6 px · opciones de una lista' },
  { cls: 'rounded-xl', label: 'xl · 12 px · botones, campos y listas' },
  { cls: 'rounded-2xl', label: '2xl · 16 px · tarjetas' },
  { cls: 'rounded-3xl', label: '3xl · 24 px · diálogos' },
  { cls: 'rounded-full', label: 'full · etiquetas e interruptor' },
];

export const SHADOWS = [
  { cls: 'shadow-control', label: 'control · campos y botones secundarios' },
  { cls: 'shadow-card', label: 'card · tarjetas' },
  { cls: 'shadow-brand', label: 'brand · botón principal' },
  { cls: 'shadow-popover', label: 'popover · listas, menús y mensajes' },
];

export const CATEGORIES = [
  'Botas',
  'Botines',
  'Sandalias',
  'Zapatillas',
  'Tacones',
  'Mocasines',
  'Plataformas',
  'Ballerinas',
  'Chancletas',
  'Alpargatas',
  'Mules',
  'Oxford',
];
