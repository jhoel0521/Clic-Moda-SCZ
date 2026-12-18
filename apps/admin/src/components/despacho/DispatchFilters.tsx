import { useState } from 'react';
import {
  deliveredTodayText,
  DISPATCH_TEXT,
  MODE_FILTERS,
  ORDERS_CLOSED_HREF,
  type Counts,
  type ModeKey,
} from '../../lib/dispatch';
import { Button } from '../ui/button';
import { Checkbox } from '../ui/checkbox';
import { Dialog } from '../ui/dialog';
import { CONTROL } from '../ui/field';

// Buscar y filtrar por modalidad (D8). Casillas, varias a la vez y cada una con su cantidad; nunca un desplegable.
// En el teléfono el filtro es un botón junto a la búsqueda que abre una hoja con las mismas casillas.

export interface FiltersProps {
  q: string;
  modes: readonly ModeKey[];
  counts: Counts<ModeKey>;
  deliveredToday: number;
  onQ: (q: string) => void;
  onModes: (modes: ModeKey[]) => void;
}

const toggled = (modes: readonly ModeKey[], key: ModeKey): ModeKey[] =>
  modes.includes(key) ? modes.filter((mode) => mode !== key) : [...modes, key];

function Search({ q, onQ }: Pick<FiltersProps, 'q' | 'onQ'>) {
  return (
    <input
      type="search"
      value={q}
      maxLength={60}
      autoComplete="off"
      enterKeyHint="search"
      placeholder="Buscar pedido o clienta"
      aria-label={DISPATCH_TEXT.searchLabel}
      onChange={(event) => onQ(event.target.value)}
      className={`${CONTROL} min-w-0 flex-1 lg:max-w-sm lg:flex-none`}
    />
  );
}

interface ChecksProps extends Pick<FiltersProps, 'modes' | 'counts' | 'onModes'> {
  className: string;
}

function ModeChecks({ modes, counts, onModes, className }: ChecksProps) {
  return (
    <div role="group" aria-label="Filtrar por entrega" className={className}>
      {MODE_FILTERS.map((filter) => (
        <Checkbox
          key={filter.key}
          label={`${filter.label} ${counts[filter.key]}`}
          checked={modes.includes(filter.key)}
          onChange={() => onModes(toggled(modes, filter.key))}
        />
      ))}
    </div>
  );
}

const DeliveredLink = ({ count, className }: { count: number; className: string }) => (
  <a href={ORDERS_CLOSED_HREF} className={`${className} text-link font-semibold underline underline-offset-4`}>
    {deliveredTodayText(count)}
  </a>
);

function FilterSheet({ onClose, ...props }: FiltersProps & { onClose: () => void }) {
  return (
    <Dialog variant="sheet" label="Filtrar pedidos" onClose={onClose}>
      <form method="dialog" className="flex flex-col gap-3 p-5">
        <h2 className="text-lg font-bold">Filtrar pedidos</h2>
        <ModeChecks {...props} className="flex flex-col" />
        <DeliveredLink count={props.deliveredToday} className="flex min-h-12 items-center" />
        <Button type="submit" data-safe>
          Listo
        </Button>
      </form>
    </Dialog>
  );
}

export default function DispatchFilters(props: FiltersProps) {
  const [open, setOpen] = useState(false);
  const chosen = props.modes.length;
  return (
    <div className="flex items-center gap-3 px-3 lg:px-0">
      <Search q={props.q} onQ={props.onQ} />
      <ModeChecks {...props} className="hidden items-center gap-4 lg:flex" />
      <DeliveredLink count={props.deliveredToday} className="hidden whitespace-nowrap lg:ml-auto lg:inline" />
      <Button variant="secondary" className="shrink-0 whitespace-nowrap lg:hidden" onClick={() => setOpen(true)}>
        {chosen > 0 ? `Filtro ${chosen}` : 'Filtro'}
      </Button>
      {open && <FilterSheet {...props} onClose={() => setOpen(false)} />}
    </div>
  );
}
