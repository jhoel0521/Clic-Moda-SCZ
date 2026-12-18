import { expect, it, vi } from 'vitest';
import { ReadGate } from './read-gate';

it('DB Old reading — una lectura que empezó antes del último paso guardado está vencida', () => {
  const gate = new ReadGate();
  const started = gate.begin();

  gate.saved();

  expect(gate.isStale(started)).toBe(true);
  expect(gate.isStale(gate.begin())).toBe(false);
});

it('DB Old reading — un paso que no se guardó no vence ninguna lectura', () => {
  const gate = new ReadGate();
  const started = gate.begin();

  gate.hold();
  gate.free();

  expect(gate.isStale(started)).toBe(false);
});

it('DB Refresh during a tap — con un paso guardándose hay que esperar, y al terminar avisa', () => {
  const gate = new ReadGate();
  const free = vi.fn();
  gate.onFree = free;

  gate.hold();
  gate.hold();
  gate.free();
  expect(gate.busy).toBe(true);
  gate.free();

  expect(gate.busy).toBe(false);
  expect(free).toHaveBeenCalledTimes(1);
});

it('DB Old reading — una lectura que empezó antes de la última aplicada también está vencida', () => {
  const gate = new ReadGate();
  const slow = gate.begin();
  const fast = gate.begin();

  gate.applied(fast);

  expect(gate.isStale(slow)).toBe(true);
  expect(gate.isStale(fast)).toBe(false);
  expect(gate.isStale(gate.begin())).toBe(false);
});
