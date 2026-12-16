import { cva, type VariantProps } from 'class-variance-authority';
import type { ReactNode } from 'react';

// Etiqueta corta de estado. El color nunca va solo: el texto dice el estado.
const badgeVariants = cva('inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold', {
  variants: {
    tone: {
      success: 'bg-success-soft text-success',
      warning: 'bg-warning-soft text-warning',
      danger: 'bg-danger-soft text-danger',
      neutral: 'bg-hover text-muted',
      brand: 'bg-tint text-action',
    },
  },
  defaultVariants: { tone: 'neutral' },
});

export function Badge({ tone, children }: VariantProps<typeof badgeVariants> & { children: ReactNode }) {
  return <span className={badgeVariants({ tone })}>{children}</span>;
}
