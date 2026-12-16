import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  armUnlock,
  audioState,
  markSounded,
  playTone,
  readSounded,
  resetAudio,
  setSoundPreference,
  soundPreference,
  unlockAudio,
} from './alert-sound';
import { stubAudio } from '../test/fake-audio';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetAudio();
});
afterEach(() => vi.unstubAllGlobals());

it('CB Sound not enabled — la preferencia empieza apagada y se guarda en localStorage', () => {
  expect(soundPreference()).toBe(false);

  setSoundPreference(true);

  expect(soundPreference()).toBe(true);
  expect(localStorage.getItem('clic.alert-sound')).toBe('on');
  setSoundPreference(false);
  expect(soundPreference()).toBe(false);
});

it('los avisos que ya sonaron se guardan en sessionStorage y se suman sin repetirse', () => {
  markSounded(['a@1']);
  markSounded(['a@1', 'b@2']);

  expect([...readSounded()].sort()).toEqual(['a@1', 'b@2']);
  sessionStorage.setItem('clic.alerts-sounded', 'no es json');
  expect(readSounded().size).toBe(0);
});

it('sin gesto no hay contexto y no suena; con el contexto reanudado suena un tono', async () => {
  const audio = stubAudio('suspended');

  expect([audioState(), playTone()]).toEqual(['none', false]);
  await unlockAudio();

  expect(audioState()).toBe('running');
  expect(playTone()).toBe(true);
  expect(audio.tones()).toBe(1);
});

it('CB Sound not enabled — el primer pointerdown o keydown reanuda el sonido una sola vez', async () => {
  stubAudio('suspended');
  const unlocked = vi.fn();
  armUnlock(unlocked);

  document.dispatchEvent(new Event('pointerdown'));
  document.dispatchEvent(new Event('keydown'));
  await vi.waitFor(() => expect(unlocked).toHaveBeenCalledTimes(1));

  expect(audioState()).toBe('running');
});

it('sin AudioContext en el navegador, desbloquear no falla', async () => {
  vi.stubGlobal('AudioContext', undefined);
  resetAudio();

  await expect(unlockAudio()).resolves.toBeUndefined();
  expect(playTone()).toBe(false);
});
