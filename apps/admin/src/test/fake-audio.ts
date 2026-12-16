import { vi } from 'vitest';
import { resetAudio } from '../lib/alert-sound';

// Un `AudioContext` de mentira: cuenta los tonos (cada `start` de un oscilador) y nace suspendido o no.
export interface FakeAudio {
  tones: () => number;
}

const fakeGain = () => ({
  gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
  connect: (to: unknown) => to,
});

export function stubAudio(initial: 'running' | 'suspended'): FakeAudio {
  let tones = 0;
  class Fake {
    state: string = initial;
    currentTime = 0;
    destination = {};
    resume = async () => {
      this.state = 'running';
    };
    createGain = fakeGain;
    createOscillator = () => ({
      frequency: { value: 0 },
      connect: (to: unknown) => to,
      start: () => void (tones += 1),
      stop: vi.fn(),
    });
  }
  resetAudio();
  vi.stubGlobal('AudioContext', Fake);
  return { tones: () => tones };
}
