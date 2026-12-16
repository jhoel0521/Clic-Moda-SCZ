import BrandMark from '../comunes/BrandMark';
import { Group, Section } from './Section';

// Zona de marca: el logo sale siempre de `BrandMark`, y los colores y la letra de los tokens de global.css.
function Logos() {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="border-line bg-surface flex items-center justify-center rounded-2xl border p-6">
        <BrandMark variant="horizontal" className="h-16 w-auto" />
      </div>
      <div className="bg-action flex items-center justify-center rounded-2xl p-6">
        <BrandMark variant="horizontal-dark" className="h-16 w-auto" />
      </div>
      <div className="bg-band flex items-center justify-center rounded-2xl p-6">
        <BrandMark variant="vertical" className="h-32 w-auto" />
      </div>
      <div className="flex items-center justify-center gap-6 rounded-2xl p-6">
        <BrandMark className="text-action size-16" />
        <span className="bg-action text-on-action flex size-16 items-center justify-center rounded-2xl">
          <BrandMark className="size-10" />
        </span>
      </div>
    </div>
  );
}

const BRAND_COLORS = [
  { cls: 'bg-action', name: 'action · azul noche' },
  { cls: 'bg-action-hover', name: 'action-hover' },
  { cls: 'bg-brand', name: 'brand · bronce' },
  { cls: 'bg-brand-light', name: 'brand-light · bronce claro' },
  { cls: 'bg-band', name: 'band · beige (solo franjas)' },
  { cls: 'bg-tint', name: 'tint · seleccionado' },
];

function Palette() {
  return (
    <ul className="flex flex-wrap gap-4">
      {BRAND_COLORS.map((color) => (
        <li key={color.name} className="flex items-center gap-2">
          <span className={`${color.cls} border-line size-10 rounded-xl border`} />
          <span className="text-sm">{color.name}</span>
        </li>
      ))}
    </ul>
  );
}

function Fonts() {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div>
        <p className="font-title text-3xl">Nueva colección</p>
        <p className="text-muted text-sm">
          Letra de títulos (font-title, Gilda Display): solo la entrada y el título de cada página, desde 24 px
        </p>
      </div>
      <div>
        <p className="font-sans text-base">Botas de cuero en talla 36 a 40, con envío en Santa Cruz.</p>
        <p className="text-muted text-sm">
          Letra de texto (font-sans, Inter): todo lo demás, incluidos tablas, formularios y botones
        </p>
      </div>
    </div>
  );
}

export default function BrandSection() {
  return (
    <Section
      id="marca"
      title="Marca"
      description="Logo, colores y letras: cambian en un solo lugar (BrandMark y global.css) y esta zona lo muestra de inmediato."
    >
      <Group title="Logo (BrandMark): sobre claro, sobre azul noche, sobre beige y monograma">
        <Logos />
      </Group>
      <Group title="Colores de marca">
        <Palette />
      </Group>
      <Group title="Letra de títulos y de texto">
        <Fonts />
      </Group>
    </Section>
  );
}
