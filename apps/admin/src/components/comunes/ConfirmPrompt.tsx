import { useEffect, useRef } from 'react';
import { openModal } from '../../lib/modal';
import { Button } from '../ui/button';

interface Props {
  question: string;
  confirmLabel: string;
  busy?: boolean;
  tone?: 'primary' | 'danger';
  onConfirm: () => void;
  onClose: () => void;
}

// Pregunta antes de una acción que no es de un pedido (sin código ni total). <dialog> modal nativo:
// Esc lo cierra y el navegador devuelve el foco a quien lo abrió; el foco empieza en la opción segura.
export default function ConfirmPrompt({ question, confirmLabel, busy = false, tone = 'primary', ...actions }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    openModal(ref.current);
  }, []);
  const style = 'bg-surface m-auto w-[min(92vw,26rem)] rounded-3xl p-0 backdrop:bg-black/40';
  return (
    <dialog ref={ref} onClose={actions.onClose} aria-label={question} className={style}>
      <div className="flex flex-col gap-4 p-5">
        <h1 className="text-xl font-bold">{question}</h1>
        <Button variant={tone} block disabled={busy} onClick={actions.onConfirm}>
          {busy ? 'Enviando…' : confirmLabel}
        </Button>
        <Button variant="secondary" block data-safe onClick={() => ref.current?.close()}>
          Volver
        </Button>
      </div>
    </dialog>
  );
}
