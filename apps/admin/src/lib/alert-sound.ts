// El tono de aviso de casos sin tomar: sin archivo de audio y solo con un gesto de la persona (el navegador lo exige).
export const SOUND_KEY = 'clic.alert-sound';
export const SOUNDED_KEY = 'clic.alerts-sounded';
export const SOUND_EVENT = 'clic:alert-sound';

const TONE_HZ = 880;
const TONE_SECONDS = 0.3;

// El almacenamiento puede estar bloqueado (navegación privada): sin él, la preferencia dura la página.
function store(kind: 'local' | 'session'): Storage | null {
  try {
    return kind === 'local' ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

export const soundPreference = (): boolean => store('local')?.getItem(SOUND_KEY) === 'on';

export function setSoundPreference(on: boolean): void {
  store('local')?.setItem(SOUND_KEY, on ? 'on' : 'off');
  window.dispatchEvent(new Event(SOUND_EVENT));
}

// Los avisos que ya sonaron en esta pestaña: no vuelven a sonar al cambiar de pantalla.
export function readSounded(): Set<string> {
  try {
    const parsed: unknown = JSON.parse(store('session')?.getItem(SOUNDED_KEY) ?? '[]');
    return new Set(Array.isArray(parsed) ? parsed.filter((key): key is string => typeof key === 'string') : []);
  } catch {
    return new Set();
  }
}

export function markSounded(keys: string[]): void {
  const all = readSounded();
  for (const key of keys) all.add(key);
  store('session')?.setItem(SOUNDED_KEY, JSON.stringify([...all]));
}

let context: AudioContext | null = null;

export const audioState = (): 'none' | AudioContextState => context?.state ?? 'none';

// Crea el `AudioContext` (solo dentro de un gesto) y lo reanuda.
export async function unlockAudio(): Promise<void> {
  if (typeof AudioContext === 'undefined') return;
  context ??= new AudioContext();
  if (context.state === 'suspended') await context.resume();
}

// Un tono de 0,3 s. Falso si el navegador todavía no dejó sonar: nada suena y quien llama avisa que se toque la página.
export function playTone(): boolean {
  if (!context || context.state !== 'running') return false;
  const tone = context.createOscillator();
  const volume = context.createGain();
  const now = context.currentTime;
  tone.frequency.value = TONE_HZ;
  volume.gain.setValueAtTime(0.2, now);
  volume.gain.linearRampToValueAtTime(0, now + TONE_SECONDS);
  tone.connect(volume).connect(context.destination);
  tone.start(now);
  tone.stop(now + TONE_SECONDS);
  return true;
}

// Reanuda el sonido en el primer `pointerdown` o `keydown` de la página; devuelve cómo quitar los oyentes.
export function armUnlock(onUnlocked: () => void): () => void {
  const events = ['pointerdown', 'keydown'] as const;
  const stop = () => events.forEach((name) => document.removeEventListener(name, unlock, true));
  function unlock(): void {
    stop();
    void unlockAudio().then(onUnlocked);
  }
  events.forEach((name) => document.addEventListener(name, unlock, true));
  return stop;
}

// Solo para las pruebas: cada una empieza sin contexto.
export function resetAudio(): void {
  context = null;
}
