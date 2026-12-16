import { useSyncExternalStore } from 'react';
import { setSoundPreference, soundPreference, SOUND_EVENT, unlockAudio } from '../../lib/alert-sound';
import { Button } from '../ui/button';

function subscribe(onChange: () => void): () => void {
  window.addEventListener(SOUND_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(SOUND_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

// La preferencia de sonido, igual en todas las copias de la isla de la página.
export const useSoundPreference = (): boolean => useSyncExternalStore(subscribe, soundPreference, () => false);

// «Activar sonido»: el toque es el gesto que deja sonar; con el sonido activado dice su estado y se puede apagar.
export default function SoundToggle() {
  const on = useSoundPreference();
  const turnOn = () => {
    setSoundPreference(true);
    void unlockAudio();
  };
  if (!on) {
    return (
      <Button variant="secondary" icon="bell" onClick={turnOn}>
        Activar sonido
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-4">
      <p className="font-semibold">Sonido activado</p>
      <Button variant="ghost" onClick={() => setSoundPreference(false)}>
        Apagar sonido
      </Button>
    </div>
  );
}
