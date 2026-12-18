import type { MouseEvent } from 'react';
import { money } from '../../lib/orders';
import Icon from '../comunes/Icon';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';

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

// «Volver» cierra el <dialog> de verdad (no solo lo quita), para que el foco regrese a quien lo abrió.
const closeDialog = (event: MouseEvent<HTMLButtonElement>) => event.currentTarget.closest('dialog')?.close();

// Pregunta antes de una acción que mueve dinero o no se deshace: muestra el código y el total. Va sobre `Dialog`
// (<dialog> modal nativo); el foco empieza en «Volver», la opción segura, para que un toque o una tecla de más no confirme.
export default function ConfirmDialog(props: Props) {
  return (
    <Dialog label={props.title} onClose={props.onClose}>
      <div className="flex flex-col gap-4 p-5">
        <h1 className="text-xl font-bold">{props.title}</h1>
        <Figures code={props.code} totalCents={props.totalCents} message={props.message} />
        <ErrorLine text={props.error} />
        <Button variant={props.tone ?? 'primary'} block disabled={props.busy || props.locked} onClick={props.onConfirm}>
          {props.busy ? 'Enviando…' : props.confirmLabel}
        </Button>
        <Button variant="secondary" block data-safe onClick={closeDialog}>
          Volver
        </Button>
      </div>
    </Dialog>
  );
}
