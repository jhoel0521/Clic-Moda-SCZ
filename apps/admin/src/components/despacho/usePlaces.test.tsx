import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { placeKey, readPlace } from '../../lib/return-place';
import { SAVE_MS, usePlaces } from './usePlaces';

function Board({ ready }: { ready: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const restored = useRef(false);
  usePlaces(root, ready, restored);
  return (
    <div ref={root}>
      <section data-column="listos" />
    </div>
  );
}

const KEY = placeKey('/despacho', '?filtro=terminal');

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  window.history.replaceState(null, '', '/despacho?columna=listos&filtro=terminal&q=ana');
  vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(1000);
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(200);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('DB Back to the same place — al volver, con los datos ya leídos, la columna recupera su altura', () => {
  sessionStorage.setItem(`place:${KEY}`, JSON.stringify({ listos: 300 }));

  const view = render(<Board ready={false} />);
  const column = view.container.querySelector<HTMLElement>('[data-column="listos"]')!;
  expect(column.scrollTop).toBe(0);
  view.rerender(<Board ready />);

  expect(column.scrollTop).toBe(300);
});

it('DB Back to the same place — la altura se guarda sin la columna ni la búsqueda en la llave', () => {
  const view = render(<Board ready />);
  const column = view.container.querySelector<HTMLElement>('[data-column="listos"]')!;
  column.scrollTop = 240;

  fireEvent.scroll(column);
  act(() => void vi.advanceTimersByTime(SAVE_MS));

  expect(readPlace(KEY, 'listos', 1000)).toBe(240);
  expect(KEY).toBe('/despacho?filtro=terminal');
});

it('DB Back to the same place — una altura mayor que la columna se recorta a lo que hay', () => {
  sessionStorage.setItem(`place:${KEY}`, JSON.stringify({ listos: 5000 }));

  const view = render(<Board ready />);

  expect(view.container.querySelector<HTMLElement>('[data-column="listos"]')!.scrollTop).toBe(800);
});
