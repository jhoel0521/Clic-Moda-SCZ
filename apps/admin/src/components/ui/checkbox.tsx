import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import Icon from '../comunes/Icon';
import { OptionText } from './option';

interface CheckboxProps extends Omit<ComponentProps<'input'>, 'type'> {
  label: string;
  hint?: string;
}

// Casilla para un sí/no que se guarda con el botón «Guardar» (si el cambio es inmediato, usa el interruptor).
// Toda la fila es tocable (48 px) y el nombre va a la derecha, como pide la guía de formularios.
export function Checkbox({ label, hint, className, ...props }: CheckboxProps) {
  return (
    <label
      className={cn(
        'flex min-h-12 cursor-pointer items-start gap-3 py-2.5 has-disabled:cursor-not-allowed has-disabled:opacity-50',
        className
      )}
    >
      <span className="relative mt-0.5 flex size-6 shrink-0">
        <input
          type="checkbox"
          {...props}
          className="peer border-border bg-surface checked:border-action checked:bg-action shadow-control aria-invalid:border-danger size-6 cursor-[inherit] appearance-none rounded-md border-2 transition-colors"
        />
        <Icon
          name="check"
          className="text-on-action pointer-events-none absolute inset-0 m-auto size-4 opacity-0 transition-opacity peer-checked:opacity-100"
        />
      </span>
      <OptionText label={label} hint={hint} />
    </label>
  );
}
