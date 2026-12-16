import { useEffect, useRef } from 'react';
import { openModal } from '../../lib/modal';
import { money } from '../../lib/orders';
import Icon from '../comunes/Icon';
import { Button } from '../ui/button';

interface Props {
  title: string;
  code: string;
  totalCents: number;
  // Párrafos opcionales bajo el total (lo que pasa con el dinero, los pares…).
  message?: string | string[];
  confirmLabel: string;
  tone?: 'primary' | 'danger';
  busy: boolean;
  // El motivo por el que no se pudo (409, 404…): el diálogo sigue abierto con este texto y sin reintentar.
  error?: string | null;
  // Tras ese error, solo queda «Volver».
  locked?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

function Figures({ code, totalCents, message }: Pick<Props, 'code' | 'totalCents' | 'message'>) {
  const paragraphs = message === undefined ? [] : [message].flat();
  return (
    <>
      <p>
        Pedido <strong>{code}</strong>
      </p>
      <p>
        Total <strong>{money(totalCents)}</strong>
      </p>
      {paragraphs.map((text) => (
        <p key={text}>{text}</p>
      ))}
    </>
  );
}

function ErrorLine({ text }: { text?: string | null }) {
  if (!text) return null;
  return (
    <p role="alert" className="text-danger flex items-start gap-2 font-semibold">
      <Icon name="alert" className="mt-0.5 size-5 shrink-0" />
      {text}
    </p>
  );
}

// Pregunta antes de una acción que cambia el pedido: muestra el código y el total. <dialog> modal nativo;
// el foco empieza en «Volver», la opción segura, para que un toque o una tecla de más no confirme.
export default function ConfirmDialog(props: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    openModal(ref.current);
  }, []);
  const style = 'bg-surface m-auto w-[min(92vw,26rem)] rounded-3xl p-0 backdrop:bg-black/40';
  return (
    <dialog ref={ref} onClose={props.onClose} aria-label={props.title} className={style}>
      <div className="flex flex-col gap-4 p-5">
        <h1 className="text-xl font-bold">{props.title}</h1>
        <Figures code={props.code} totalCents={props.totalCents} message={props.message} />
        <ErrorLine text={props.error} />
        <Button variant={props.tone ?? 'primary'} block disabled={props.busy || props.locked} onClick={props.onConfirm}>
          {props.busy ? 'Enviando…' : props.confirmLabel}
        </Button>
        <Button variant="secondary" block data-safe onClick={() => ref.current?.close()}>
          Volver
        </Button>
      </div>
    </dialog>
  );
}
