import { useEffect, useRef, type ReactNode } from 'react';
import { openModal } from '@/lib/modal';
import { cn } from '@/lib/utils';

// Los diálogos del panel son el <dialog> nativo (modal): trae el foco contenido, Escape, la capa superior y el
// regreso del foco a quien lo abrió. Aquí solo viven su aspecto y sus dos formas, para que todos se vean igual.
export const DIALOG_STYLES = {
  // Ventana centrada, para preguntas cortas («¿Confirmar el pago?»).
  center: 'bg-surface m-auto w-[min(92vw,26rem)] rounded-3xl p-0 shadow-popover backdrop:bg-black/40',
  // Hoja inferior en el teléfono y ventana centrada en pantallas anchas, para formularios.
  sheet:
    'bg-surface mt-auto mb-0 max-h-[90dvh] w-full max-w-none overflow-y-auto rounded-t-3xl p-0 shadow-popover backdrop:bg-black/40 md:m-auto md:max-w-md md:rounded-3xl',
} as const;

interface DialogProps {
  // Nombre accesible del diálogo. Si lleva un título visible, usa `labelledBy` con el id del título.
  label?: string;
  variant?: keyof typeof DIALOG_STYLES;
  onClose: () => void;
  children: ReactNode;
}

// Se abre al montarse y avisa con `onClose` al cerrarse (Escape, botón o `dialog.close()`).
// El elemento con `data-safe` recibe el foco primero (la opción que no cambia nada).
export function Dialog({ label, variant = 'center', onClose, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    openModal(ref.current);
  }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-label={label} className={cn(DIALOG_STYLES[variant])}>
      {children}
    </dialog>
  );
}
