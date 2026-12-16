import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetAudio, setSoundPreference, unlockAudio } from '../../lib/alert-sound';
import type { CaseAlerts } from '../../lib/cases';
import { fakeApi } from '../../test/fake-api';
import { advance, flushEffects } from '../../test/clock';
import { stubAudio } from '../../test/fake-audio';
import UnclaimedAlert from './UnclaimedAlert';

const SINCE = '2026-12-15T14:00:00Z';
const at = (minutes: number, seconds = 0) =>
  new Date(Date.parse(SINCE) + (minutes * 60 + seconds) * 1000).toISOString();

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetAudio();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// Los avisos que da la API a esa hora, con los casos que se indican (sin tomar desde las 10:00).
const alertsAt = (minutes: number, ids = ['c1']): CaseAlerts => ({
  serverNow: at(minutes),
  unclaimed: ids.map((conversationId) => ({ conversationId, waitingSince: SINCE })),
});

function start(clock: { now: CaseAlerts }) {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const calls = fakeApi({ 'GET cases/alerts': () => clock.now });
  render(<UnclaimedAlert />);
  return calls;
}

const poll = () => advance(3000);

const STRIP = 'Hay 1 caso sin tomar hace más de 5 minutos';

it('CB Five minutes without taking — al cruzar los 5 minutos dice «Hay 1 caso…», ofrece «Ver casos» y suena una vez', async () => {
  const audio = stubAudio('running');
  await unlockAudio();
  setSoundPreference(true);
  const clock = { now: alertsAt(4) };
  const calls = start(clock);
  await waitFor(() => expect(calls).toHaveLength(1));
  await flushEffects();
  expect(screen.queryByText(STRIP)).not.toBeInTheDocument();
  expect(audio.tones()).toBe(0);

  clock.now = alertsAt(5);
  await poll();

  expect(await screen.findByText(STRIP)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Ver casos' })).toHaveAttribute('href', '/casos');
  expect(audio.tones()).toBe(1);
  clock.now = alertsAt(6);
  await poll();
  await poll();
  expect(audio.tones()).toBe(1);
});

it('CB Sound not enabled — sin «Activar sonido» el aviso se ve y no suena', async () => {
  const audio = stubAudio('running');
  await unlockAudio();
  start({ now: alertsAt(5) });

  expect(await screen.findByText(STRIP)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Activar sonido' })).toBeInTheDocument();
  expect(audio.tones()).toBe(0);
});

it('CB Alert on another screen — un caso que ya sonó en esta pestaña no suena al montar la isla otra vez', async () => {
  const audio = stubAudio('running');
  await unlockAudio();
  setSoundPreference(true);
  sessionStorage.setItem('clic.alerts-sounded', JSON.stringify([`c1@${SINCE}`]));
  start({ now: alertsAt(7) });

  expect(await screen.findByText(STRIP)).toBeInTheDocument();
  expect(audio.tones()).toBe(0);
});

it('CB Alert on another screen — un caso nuevo ya pasado, con el sonido activado, suena una vez al montar', async () => {
  const audio = stubAudio('running');
  await unlockAudio();
  setSoundPreference(true);
  start({ now: alertsAt(7) });

  await screen.findByText(STRIP);

  expect(audio.tones()).toBe(1);
  expect(JSON.parse(sessionStorage.getItem('clic.alerts-sounded') ?? '[]')).toEqual([`c1@${SINCE}`]);
});

it('con el sonido suspendido dice «Toca la pantalla para oír los avisos» y el primer pointerdown lo reanuda', async () => {
  const audio = stubAudio('suspended');
  setSoundPreference(true);
  start({ now: alertsAt(5) });

  expect(await screen.findByText('Toca la pantalla para oír los avisos')).toBeInTheDocument();
  expect(audio.tones()).toBe(0);
  fireEvent.pointerDown(document.body);

  await waitFor(() => expect(audio.tones()).toBe(1));
  expect(screen.queryByText('Toca la pantalla para oír los avisos')).not.toBeInTheDocument();
});

it('«Activar sonido» pasa a «Sonido activado» y se puede apagar', async () => {
  stubAudio('suspended');
  start({ now: alertsAt(5) });

  fireEvent.click(await screen.findByRole('button', { name: 'Activar sonido' }));

  expect(await screen.findByText('Sonido activado')).toBeInTheDocument();
  expect(localStorage.getItem('clic.alert-sound')).toBe('on');
  fireEvent.click(screen.getByRole('button', { name: 'Apagar sonido' }));
  expect(await screen.findByRole('button', { name: 'Activar sonido' })).toBeInTheDocument();
});

it('la región viva habla solo cuando cambia el número de casos y está montada desde el principio', async () => {
  stubAudio('running');
  const clock = { now: alertsAt(1) };
  start(clock);
  const live = await screen.findByRole('status');
  await waitFor(() => expect(live).toBeEmptyDOMElement());

  clock.now = alertsAt(5, ['c1']);
  await poll();
  await waitFor(() => expect(live).toHaveTextContent(STRIP));
  clock.now = alertsAt(6, ['c1']);
  await poll();
  expect(screen.getByRole('status')).toBe(live);
  expect(live).toHaveTextContent(STRIP);

  clock.now = alertsAt(6, ['c1', 'c2']);
  await poll();
  await waitFor(() => expect(live).toHaveTextContent('Hay 2 casos sin tomar hace más de 5 minutos'));
});

it('un sondeo que falla deja la franja como estaba y el siguiente la actualiza', async () => {
  stubAudio('running');
  let failing = false;
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  fakeApi({ 'GET cases/alerts': () => (failing ? { status: 500, body: {} } : alertsAt(5)) });
  render(<UnclaimedAlert />);
  await screen.findByText(STRIP);

  failing = true;
  await poll();

  expect(screen.getByText(STRIP)).toBeInTheDocument();
});
