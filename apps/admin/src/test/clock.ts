import { act } from '@testing-library/react';
import { vi } from 'vitest';

// Vacía los efectos pendientes. El sondeo registra su `setInterval` en un efecto: si el reloj falso avanza antes,
// el primer disparo se pierde.
export const flushEffects = (): Promise<void> => act(async () => undefined);

// Adelanta el reloj falso `ms` milisegundos, ya con los efectos vaciados.
export async function advance(ms: number): Promise<void> {
  await flushEffects();
  await act(async () => void vi.advanceTimersByTime(ms));
}
