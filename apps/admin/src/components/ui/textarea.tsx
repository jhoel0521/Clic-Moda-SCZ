import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import { CONTROL, FieldFrame, useFieldIds } from './field';

interface TextAreaFieldProps extends ComponentProps<'textarea'> {
  label: string;
  error?: string | null;
  hint?: string;
}

// Igual a Field pero con `textarea`: etiqueta visible, ayuda asociada y error con ícono y texto.
export function TextAreaField({ label, error, hint, className, ...props }: TextAreaFieldProps) {
  const ids = useFieldIds(hint, error);
  return (
    <FieldFrame ids={ids} label={label} hint={hint} error={error}>
      <textarea
        id={ids.id}
        rows={3}
        aria-invalid={error ? true : undefined}
        aria-describedby={ids.describedBy}
        {...props}
        className={cn(CONTROL, 'py-3', className)}
      />
    </FieldFrame>
  );
}
