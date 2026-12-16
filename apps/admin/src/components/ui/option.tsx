import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface OptionProps extends Omit<ComponentProps<'input'>, 'type'> {
  label: string;
  hint?: string;
}

// Nombre de una casilla u opción, con su ayuda debajo.
export function OptionText({ label, hint }: { label: string; hint?: string }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="font-medium">{label}</span>
      {hint && <span className="text-muted text-sm">{hint}</span>}
    </span>
  );
}

// Opción exclusiva (2 a 5 opciones visibles a la vez; con más, usa el desplegable). Va dentro de un OptionGroup.
export function Option({ label, hint, className, ...props }: OptionProps) {
  return (
    <label
      className={cn(
        'flex min-h-12 cursor-pointer items-start gap-3 py-2.5 has-disabled:cursor-not-allowed has-disabled:opacity-50',
        className
      )}
    >
      <input
        type="radio"
        {...props}
        className="border-border bg-surface checked:border-action checked:bg-action shadow-control mt-0.5 size-6 shrink-0 cursor-[inherit] appearance-none rounded-full border-2 transition-colors checked:shadow-[inset_0_0_0_4px_var(--color-surface)]"
      />
      <OptionText label={label} hint={hint} />
    </label>
  );
}

// Grupo de opciones con su pregunta (`legend`): los lectores de pantalla la leen antes de cada opción.
export function OptionGroup({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col">
      <legend className="mb-1 text-sm font-semibold">{legend}</legend>
      {children}
    </fieldset>
  );
}
