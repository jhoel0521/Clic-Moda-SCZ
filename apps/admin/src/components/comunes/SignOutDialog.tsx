import { useState } from 'react';
import { api, ApiError } from '../../lib/client-api';
import { clearPlaces } from '../../lib/return-place';
import { Button } from '../ui/button';
import { ErrorBanner } from '../ui/alert';
import { Dialog } from '../ui/dialog';

const TITLE = '¿Salir del panel?';
export const EVERYWHERE_ERROR = 'No pudimos cerrar tus sesiones. Intenta de nuevo.';
export const PANEL_ERROR = 'No pudimos cerrar la sesión. Revisa tu conexión e intenta de nuevo.';

type Choice = 'device' | 'everywhere';

// 502: la API no confirmó «salir de todos»; cualquier otra falla es que el panel mismo no respondió.
const failureMessage = (failure: unknown): string =>
  failure instanceof ApiError && failure.status === 502 ? EVERYWHERE_ERROR : PANEL_ERROR;

function useSignOut() {
  const [busy, setBusy] = useState<Choice | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function leave(choice: Choice): Promise<void> {
    setBusy(choice);
    setError(null);
    try {
      const result = await api<{ aviso?: string } | null>('POST', 'logout', { everywhere: choice === 'everywhere' });
      // Las alturas guardadas de las listas no deben sobrevivir a quien se fue.
      clearPlaces();
      window.location.assign(result?.aviso ? `/login?aviso=${result.aviso}` : '/login');
    } catch (failure) {
      setError(failureMessage(failure));
      setBusy(null);
    }
  }
  return { busy, error, leave };
}

// Cierra el <dialog> nativo: así el navegador devuelve el foco a «Salir» y `onClose` avisa al botón.
const closeDialog = (button: HTMLElement): void => button.closest('dialog')?.close();

// Diálogo de «Salir»: salir es un paso con consecuencias (la contraseña, y la cuenta puede ser compartida),
// así que pregunta antes. El foco empieza en «Volver», la opción que no cambia nada.
export default function SignOutDialog({ onClose }: { onClose: () => void }) {
  const { busy, error, leave } = useSignOut();
  return (
    <Dialog label={TITLE} onClose={onClose}>
      <div className="flex flex-col gap-4 p-5">
        <h1 className="text-xl font-bold">{TITLE}</h1>
        <div className="flex flex-col gap-2">
          <p>Para volver a entrar vas a necesitar tu contraseña.</p>
          <p className="text-muted">Salir de todos también saca a quien use esta misma cuenta.</p>
        </div>
        {error && <ErrorBanner>{error}</ErrorBanner>}
        <Button variant="secondary" block disabled={busy !== null} onClick={() => void leave('device')}>
          {busy === 'device' ? 'Saliendo…' : 'Salir de este dispositivo'}
        </Button>
        <Button variant="danger" block disabled={busy !== null} onClick={() => void leave('everywhere')}>
          {busy === 'everywhere' ? 'Saliendo…' : 'Salir de todos mis dispositivos'}
        </Button>
        <Button variant="secondary" block data-safe onClick={(event) => closeDialog(event.currentTarget)}>
          Volver
        </Button>
      </div>
    </Dialog>
  );
}
