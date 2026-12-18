import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import type { IconName } from '@/lib/icons';
import Icon from '../comunes/Icon';

// Botón principal de la interfaz. Objetivo táctil de 48 px, texto de 16 px; un solo botón «primary» por región.
// El tamaño es una variante y no parte de la base: `cn` no deja que una clase anule a otra, así que un botón que
// pasa su propio `className` de tamaño no puede arrastrar el de `default`.
export const buttonVariants = cva(
  'inline-flex select-none items-center justify-center gap-2 rounded-xl font-semibold transition-[background-color,transform,box-shadow] duration-150 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none aria-busy:cursor-progress',
  {
    variants: {
      variant: {
        primary: 'bg-action text-on-action shadow-brand hover:bg-action-hover active:scale-[0.98]',
        secondary: 'border border-border bg-surface text-text shadow-control hover:bg-hover active:bg-hover',
        danger: 'bg-danger text-on-action hover:opacity-90 active:scale-[0.98]',
        ghost: 'text-link underline underline-offset-4 hover:bg-tint active:bg-tint',
      },
      block: { true: 'w-full', false: '' },
      size: {
        default: 'min-h-12 px-5 text-base',
        // El de una tarjeta de una lista: se ve de 36 px, la zona de toque llega a 44 y queda encima del enlace
        // que cubre la tarjeta (`relative z-10`).
        card: 'relative z-10 min-h-9 px-4 text-sm after:absolute after:inset-x-0 after:-inset-y-1',
      },
    },
    defaultVariants: { variant: 'primary', block: false, size: 'default' },
  }
);

type ButtonProps = ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    icon?: IconName;
    // Cargando: bloquea el doble envío, mantiene el ancho y avisa a los lectores de pantalla (`aria-busy`).
    loading?: boolean;
  };

export function Button({ variant, block, size, icon, loading, className, children, disabled, ...props }: ButtonProps) {
  // Un botón que espera sin bloquearse (`aria-disabled`) pasa su propio `aria-busy`: no se pisa.
  const asked = props['aria-busy'] === true || props['aria-busy'] === 'true';
  const busy = loading || asked || undefined;
  return (
    <button
      type="button"
      {...props}
      disabled={disabled || loading}
      aria-busy={busy}
      className={cn(buttonVariants({ variant, block, size }), className)}
    >
      {loading ? <Spinner /> : icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="size-5 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none"
    />
  );
}
