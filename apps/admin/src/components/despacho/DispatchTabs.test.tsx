import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { COLUMNS, type ColumnKey } from '../../lib/dispatch';
import { columnTitleId } from './board-dom';
import DispatchTabs from './DispatchTabs';
import { isInert, mostVisible } from './usePager';

afterEach(cleanup);

const COUNTS = { preparar: 5, listos: 4, camino: 123 };

// Las pestañas y tres secciones, con `inert` en las que no se ven, como las deja el tablero en un teléfono.
function Harness({ active, onSelect }: { active: ColumnKey; onSelect: (column: ColumnKey) => void }) {
  return (
    <>
      <DispatchTabs active={active} counts={COUNTS} onSelect={onSelect} />
      <div>
        {COLUMNS.map((def) => (
          <section key={def.key} data-column={def.key} inert={def.key !== active}>
            <h2 id={columnTitleId(def.key)} tabIndex={-1}>
              {def.title}
            </h2>
          </section>
        ))}
      </div>
    </>
  );
}

it('DB On a phone one column fills the screen — tres pestañas con su número y la activa marcada', () => {
  render(<Harness active="listos" onSelect={vi.fn()} />);

  const tabs = screen.getAllByRole('button').map((tab) => tab.textContent);
  expect(tabs).toEqual(['Preparar 5', 'Listos 4', 'En camino 123']);
  expect(screen.getByRole('button', { name: 'Listos 4' })).toHaveAttribute('aria-current', 'true');
  expect(screen.getByRole('button', { name: 'Preparar 5' })).not.toHaveAttribute('aria-current');
});

it('DB On a phone one column fills the screen — el rótulo se corta con «…» y el número nunca', () => {
  render(<Harness active="camino" onSelect={vi.fn()} />);

  const tab = screen.getByRole('button', { name: 'En camino 123' });
  expect(tab.children[0]?.className).toContain('truncate');
  expect(tab.children[1]?.className).toContain('shrink-0');
});

it('DB Only the visible column is reachable — tocar otra pestaña quita `inert` antes de enfocar su título', () => {
  const onSelect = vi.fn();
  render(<Harness active="preparar" onSelect={onSelect} />);
  const section = document.querySelector('[data-column="listos"]')!;
  const title = document.getElementById(columnTitleId('listos'))!;
  expect(section.hasAttribute('inert')).toBe(true);
  let inertWhenFocused: boolean | null = null;
  vi.spyOn(title, 'focus').mockImplementation(() => {
    inertWhenFocused = section.hasAttribute('inert');
  });

  fireEvent.click(screen.getByRole('button', { name: 'Listos 4' }));

  expect(inertWhenFocused).toBe(false);
  expect(title.focus).toHaveBeenCalledWith({ preventScroll: true });
  expect(onSelect).toHaveBeenCalledWith('listos');
});

it('DB Only the visible column is reachable — solo en el teléfono y con el desplazamiento detenido', () => {
  expect(isInert(true, true, 'listos', 'preparar')).toBe(true);
  expect(isInert(true, true, 'preparar', 'preparar')).toBe(false);
  expect(isInert(true, false, 'listos', 'preparar')).toBe(false); // se desplaza: ninguna lleva `inert`
});

it('DB Computer — a 1024 px o más ninguna columna lleva `inert`', () => {
  for (const column of COLUMNS) expect(isInert(false, true, column.key, 'preparar')).toBe(false);
});

it('DB Swipe to the next column — la columna que ocupa más de la mitad es la que se marca', () => {
  expect(
    mostVisible(
      new Map<ColumnKey, number>([
        ['preparar', 0.3],
        ['listos', 0.7],
      ])
    )
  ).toBe('listos');
  expect(
    mostVisible(
      new Map<ColumnKey, number>([
        ['preparar', 0.4],
        ['listos', 0.4],
      ])
    )
  ).toBeNull();
});
