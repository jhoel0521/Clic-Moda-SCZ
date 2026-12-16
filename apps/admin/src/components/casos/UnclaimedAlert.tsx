import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { armUnlock, markSounded, playTone, readSounded, soundPreference } from '../../lib/alert-sound';
import { alertKey, alertText, newlyOverdue, overdueCount, type CaseAlerts } from '../../lib/cases';
import { api } from '../../lib/client-api';
import { usePolling } from '../../lib/polling';
import Icon from '../comunes/Icon';
import SoundToggle, { useSoundPreference } from '../comunes/SoundToggle';

const POLL_MS = 3000;
const TAP_TEXT = 'Toca la pantalla para oír los avisos';

// El primer toque deja sonar el audio; si un aviso esperaba, suena entonces.
function useUnlock(pending: RefObject<boolean>, setNeedsTap: (value: boolean) => void): void {
  useEffect(
    () =>
      armUnlock(() => {
        if (pending.current) playTone();
        pending.current = false;
        setNeedsTap(false);
      }),
    [pending, setNeedsTap]
  );
}

// Decide qué casos cruzaron los 5 minutos en este sondeo y suena una vez; los que ya sonaron no vuelven a sonar.
function useAlertSound() {
  const previous = useRef<CaseAlerts | null>(null);
  const pending = useRef(false);
  const [needsTap, setNeedsTap] = useState(false);
  const handle = useCallback((next: CaseAlerts) => {
    const sounded = readSounded();
    const crossed = newlyOverdue(previous.current, next).filter((item) => !sounded.has(alertKey(item)));
    previous.current = next;
    if (crossed.length === 0) return;
    markSounded(crossed.map(alertKey));
    if (!soundPreference()) return;
    if (!playTone()) {
      pending.current = true;
      setNeedsTap(true);
    }
  }, []);
  useUnlock(pending, setNeedsTap);
  return { handle, needsTap };
}

// Pide los avisos cada 3 s con la pestaña visible; un fallo deja lo último y el siguiente sondeo lo reintenta.
function useAlerts() {
  const sound = useAlertSound();
  const [alerts, setAlerts] = useState<CaseAlerts | null>(null);
  const load = useCallback(async () => {
    try {
      const next = await api<CaseAlerts>('GET', 'cases/alerts');
      setAlerts(next);
      sound.handle(next);
    } catch {
      // sin conexión: se mantiene el último aviso
    }
  }, [sound.handle]);
  useEffect(() => {
    void load();
  }, [load]);
  usePolling(() => void load(), POLL_MS);
  return { alerts, needsTap: sound.needsTap };
}

// Ya en «Casos», el enlace no lleva a ningún lado: se oculta (se decide al montar, sin tocar el HTML del servidor).
function useOnCases(): boolean {
  const [onCases, setOnCases] = useState(false);
  useEffect(() => setOnCases(window.location.pathname.startsWith('/casos')), []);
  return onCases;
}

function Details({ needsTap }: { needsTap: boolean }) {
  const on = useSoundPreference();
  const onCases = useOnCases();
  return (
    <>
      {!onCases && (
        <a href="/casos" className="text-link inline-flex min-h-11 items-center font-semibold underline">
          Ver casos
        </a>
      )}
      <SoundToggle />
      {on && needsTap && <p className="font-semibold">{TAP_TEXT}</p>}
    </>
  );
}

// Franja bajo la cabecera de todo el panel: cuántos casos llevan más de 5 minutos sin tomar. La región viva
// siempre está montada y su texto solo cambia cuando cambia ese número.
export default function UnclaimedAlert() {
  const { alerts, needsTap } = useAlerts();
  const count = alerts ? overdueCount(alerts) : 0;
  const style = 'border-warning bg-surface flex flex-col gap-2 border-y-2 px-4 py-2 md:px-8';
  return (
    <div className={count > 0 ? style : 'sr-only'}>
      <p role="status" aria-live="polite" className="text-warning flex items-start gap-2 font-bold">
        {count > 0 && <Icon name="alert" className="mt-0.5 size-5 shrink-0" />}
        {alertText(count)}
      </p>
      {count > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Details needsTap={needsTap} />
        </div>
      )}
    </div>
  );
}
