import { useId, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import Icon from '../comunes/Icon';

// Estilo común de los controles de texto: 48 px de alto, 16 px (Safari no hace zoom al enfocar), borde de 3.9:1.
export const CONTROL =
  'min-h-12 w-full rounded-xl border border-border bg-surface px-4 text-base text-text shadow-control transition-colors placeholder:text-muted hover:border-text disabled:cursor-not-allowed disabled:bg-bg-soft disabled:text-muted disabled:hover:border-border aria-invalid:border-danger aria-invalid:shadow-[inset_0_0_0_1px_var(--color-danger)]';

// Disparador de un desplegable: se ve como un campo, con el nombre, la ayuda y el error enlazados.
export const TRIGGER = `${CONTROL} flex cursor-default items-center justify-between gap-3 text-left`;

export interface FieldIds {
  id: string;
  labelId: string;
  hintId: string;
  errorId: string;
  describedBy: string | undefined;
}

// Identificadores de un campo y el `aria-describedby` que une el control con su ayuda y su error.
export function useFieldIds(hint?: string, error?: string | null): FieldIds {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(' ') || undefined;
  return { id, labelId: `${id}-label`, hintId, errorId, describedBy };
}

interface FrameProps {
  ids: FieldIds;
  label: string;
  hint?: string;
  error?: string | null;
  // `label` en lugar de `htmlFor` cuando el control no es un input (el desplegable usa `aria-labelledby`).
  labelFor?: boolean;
  children: ReactNode;
}

// Marco de un campo: etiqueta visible arriba (más cerca de su campo que de otro), ayuda y error debajo.
// El error lleva ícono y texto, nunca solo color.
export function FieldFrame({ ids, label, hint, error, labelFor = true, children }: FrameProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label id={ids.labelId} htmlFor={labelFor ? ids.id : undefined} className="text-sm font-semibold">
        {label}
      </label>
      {children}
      {hint && (
        <p id={ids.hintId} className="text-muted text-sm">
          {hint}
        </p>
      )}
      {error && (
        <p id={ids.errorId} role="alert" className="text-danger flex items-start gap-1.5 text-sm font-medium">
          <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}

interface FieldProps extends ComponentProps<'input'> {
  label: string;
  error?: string | null;
  hint?: string;
}

// Campo de una línea con etiqueta, ayuda y error asociados al input para lectores de pantalla.
export function Field({ label, error, hint, className, ...props }: FieldProps) {
  const ids = useFieldIds(hint, error);
  return (
    <FieldFrame ids={ids} label={label} hint={hint} error={error}>
      <input
        id={ids.id}
        aria-invalid={error ? true : undefined}
        aria-describedby={ids.describedBy}
        {...props}
        className={cn(CONTROL, className)}
      />
    </FieldFrame>
  );
}

// Atributos que enlazan el disparador de un desplegable con su etiqueta, su ayuda y su error.
export function triggerProps(ids: FieldIds, error?: string | null) {
  return {
    id: ids.id,
    'aria-labelledby': ids.labelId,
    'aria-describedby': ids.describedBy,
    'aria-invalid': error ? (true as const) : undefined,
  };
}
