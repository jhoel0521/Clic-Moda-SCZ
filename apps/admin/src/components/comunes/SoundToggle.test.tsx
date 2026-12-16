import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetAudio } from '../../lib/alert-sound';
import { stubAudio } from '../../test/fake-audio';
import SoundToggle from './SoundToggle';

beforeEach(() => {
  localStorage.clear();
  resetAudio();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('CB Sound not enabled — empieza con «Activar sonido» y no guarda nada', () => {
  render(<SoundToggle />);

  expect(screen.getByRole('button', { name: 'Activar sonido' })).toBeInTheDocument();
  expect(localStorage.getItem('clic.alert-sound')).toBeNull();
});

it('«Activar sonido» guarda la preferencia, reanuda el audio y dice «Sonido activado»', async () => {
  stubAudio('suspended');
  render(<SoundToggle />);

  fireEvent.click(screen.getByRole('button', { name: 'Activar sonido' }));

  expect(await screen.findByText('Sonido activado')).toBeInTheDocument();
  expect(localStorage.getItem('clic.alert-sound')).toBe('on');
});

it('dos copias de la isla en la misma página muestran siempre el mismo estado', async () => {
  stubAudio('suspended');
  render(
    <>
      <SoundToggle />
      <SoundToggle />
    </>
  );

  fireEvent.click(screen.getAllByRole('button', { name: 'Activar sonido' })[0]!);

  expect(await screen.findAllByText('Sonido activado')).toHaveLength(2);
});
