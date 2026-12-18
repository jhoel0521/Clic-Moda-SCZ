import { COLUMNS, type ColumnKey, type Counts } from '../../lib/dispatch';
import { columnTitleId } from './board-dom';

// Las pestañas del teléfono (D9): botones con `aria-current` dentro de un `nav`. No son `tablist`: las tres columnas
// están siempre en la página. El número nunca se corta; el rótulo, si falta lugar, sí («…»). Cada pestaña parte
// del ancho de su texto y reparte el sobrante: con números de tres cifras los tres rótulos caben enteros a 360 px.

const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Lleva la columna a la vista y el foco a su título. `inert` se quita primero: un elemento `inert` no recibe el foco.
export function revealColumn(column: ColumnKey): void {
  const section = document.querySelector<HTMLElement>(`[data-column="${column}"]`);
  if (!section) return;
  section.removeAttribute('inert');
  section.parentElement?.scrollTo?.({ left: section.offsetLeft, behavior: reducedMotion() ? 'auto' : 'smooth' });
  document.getElementById(columnTitleId(column))?.focus({ preventScroll: true });
}

const TAB_STYLE =
  'border-border bg-surface aria-[current=true]:border-action aria-[current=true]:bg-tint ' +
  'aria-[current=true]:text-action flex min-h-11 w-full items-center justify-center gap-1 rounded-xl border ' +
  'px-2 text-sm font-semibold whitespace-nowrap';

interface Props {
  active: ColumnKey;
  counts: Counts<ColumnKey>;
  onSelect: (column: ColumnKey) => void;
}

export default function DispatchTabs({ active, counts, onSelect }: Props) {
  const select = (column: ColumnKey) => {
    revealColumn(column);
    onSelect(column);
  };
  return (
    <nav aria-label="Columnas del tablero" className="px-3 lg:hidden">
      <ul className="flex gap-2">
        {COLUMNS.map((def) => (
          <li key={def.key} className="min-w-0 flex-auto">
            <button
              type="button"
              aria-current={active === def.key ? 'true' : undefined}
              onClick={() => select(def.key)}
              className={TAB_STYLE}
            >
              <span className="min-w-0 truncate">{def.tab}</span>{' '}
              <span className="shrink-0 tabular-nums">{counts[def.key]}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
