import { Section, Group } from './Section';
import { COLORS, RADII, SHADOWS, SPACES, TYPE_SCALE } from './tokens-data';

function Colors() {
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {COLORS.map((color) => (
        <li key={color.name} className="flex items-center gap-3">
          <span className={`${color.bg} border-line size-12 shrink-0 rounded-xl border`} />
          <span className="min-w-0">
            <span className="block font-semibold">
              {color.name} <span className="text-muted font-normal">{color.hex}</span>
            </span>
            <span className="text-muted block text-sm">{color.use}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function Typography() {
  return (
    <ul className="flex flex-col gap-3">
      {TYPE_SCALE.map((step) => (
        <li key={step.cls}>
          <p className={step.cls}>Calzado de moda en Santa Cruz</p>
          <p className="text-muted text-sm">{step.label}</p>
        </li>
      ))}
    </ul>
  );
}

function Spaces() {
  return (
    <ul className="flex flex-col gap-2">
      {SPACES.map((space) => (
        <li key={space.cls} className="flex items-center gap-3">
          <span className={`${space.cls} bg-action h-4 shrink-0 rounded-full`} />
          <span className="text-muted text-sm">{space.label}</span>
        </li>
      ))}
    </ul>
  );
}

function Boxes({ items, kind }: { items: { cls: string; label: string }[]; kind: 'radius' | 'shadow' }) {
  const base = kind === 'radius' ? 'border-action bg-tint border-2' : 'bg-surface border-line border';
  return (
    <ul className="grid grid-cols-2 gap-4 md:grid-cols-3">
      {items.map((item) => (
        <li key={item.cls} className="flex flex-col gap-2">
          <span className={`${item.cls} ${base} h-16`} />
          <span className="text-muted text-sm">{item.label}</span>
        </li>
      ))}
    </ul>
  );
}

export default function TokensSection() {
  return (
    <Section
      id="tokens"
      title="Colores, letra, espacios y sombras"
      description="Los valores del estándar (.ux/standard/tokens.json). Las pantallas no usan colores sueltos."
    >
      <Group title="Colores">
        <Colors />
      </Group>
      <Group title="Letra · Inter">
        <Typography />
      </Group>
      <Group title="Espacios">
        <Spaces />
      </Group>
      <Group title="Radios">
        <Boxes items={RADII} kind="radius" />
      </Group>
      <Group title="Sombras">
        <Boxes items={SHADOWS} kind="shadow" />
      </Group>
    </Section>
  );
}
