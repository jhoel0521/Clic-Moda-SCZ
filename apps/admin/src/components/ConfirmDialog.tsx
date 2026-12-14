import { useEffect, useRef } from 'react';
import { money } from '../lib/orders';
import { Button } from './ui';

interface Props {
  title: string;
  code: string;
  totalCents: number;
  confirmLabel: string;
  tone?: 'primary' | 'danger';
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

function Figures({ code, totalCents }: { code: string; totalCents: number }) {
  return (
    <>
      <p>
        Pedido <strong>{code}</strong>
      </p>
      <p>
        Total <strong>{money(totalCents)}</strong>
      </p>
    </>
  );
}

// Pregunta antes de una acción que cambia el pedido: muestra el código y el total. <dialog> modal nativo.
export default function ConfirmDialog(props: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const style = 'bg-surface m-auto w-[min(92vw,26rem)] rounded-3xl p-0 backdrop:bg-black/40';
  return (
    <dialog ref={ref} onClose={props.onClose} aria-label={props.title} className={style}>
      <div className="flex flex-col gap-4 p-5">
        <h2 className="text-xl font-bold">{props.title}</h2>
        <Figures code={props.code} totalCents={props.totalCents} />
        <Button variant={props.tone ?? 'primary'} block disabled={props.busy} onClick={props.onConfirm}>
          {props.busy ? 'Enviando…' : props.confirmLabel}
        </Button>
        <Button variant="secondary" block onClick={() => ref.current?.close()}>
          Volver
        </Button>
      </div>
    </dialog>
  );
}
