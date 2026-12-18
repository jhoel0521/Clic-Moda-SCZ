import type { ReactNode } from 'react';
import type { ColumnDef } from '../../lib/dispatch';
import { columnTitleId } from './board-dom';

// Una columna del tablero (D9). En el teléfono ocupa todo el ancho y se desplaza sola, así conserva su altura; desde
// 1024 px las tres van en una rejilla y la página se desplaza. El final deja sitio al mensaje breve y al menú.

const COLUMN_STYLE =
  'board-end-space flex min-w-0 shrink-0 basis-full snap-start snap-always flex-col gap-3 overflow-y-auto ' +
  'overscroll-y-contain lg:basis-auto lg:snap-align-none lg:overflow-visible lg:overscroll-auto';

interface Props {
  def: ColumnDef;
  count: number;
  inert: boolean; // calculado en `usePager`: solo las columnas que no se ven, en el teléfono
  children: ReactNode;
}

export default function DispatchColumn({ def, count, inert, children }: Props) {
  return (
    <section data-column={def.key} aria-labelledby={columnTitleId(def.key)} inert={inert} className={COLUMN_STYLE}>
      <h2 id={columnTitleId(def.key)} tabIndex={-1} className="sr-only px-3 text-lg font-bold lg:not-sr-only lg:px-0">
        {def.title} <span className="text-muted font-medium tabular-nums">{count}</span>
      </h2>
      <div className="flex flex-col gap-3 px-3 pt-1 lg:px-0 lg:pt-0">{children}</div>
    </section>
  );
}
