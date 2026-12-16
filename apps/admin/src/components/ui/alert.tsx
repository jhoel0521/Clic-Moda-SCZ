import { cva, type VariantProps } from 'class-variance-authority';
import type { ReactNode } from 'react';
import type { IconName } from '@/lib/icons';
import Icon from '../comunes/Icon';

// Aviso dentro de la página (no desaparece solo). `error` y `warning` se anuncian al instante (`role="alert"`).
const alertVariants = cva('flex items-start gap-3 rounded-2xl border p-4 font-medium', {
  variants: {
    tone: {
      error: 'border-danger bg-danger-soft text-danger',
      warning: 'border-warning bg-warning-soft text-warning',
      success: 'border-success bg-success-soft text-success',
      info: 'border-line bg-surface text-text',
    },
  },
  defaultVariants: { tone: 'error' },
});

const ICON: Record<string, IconName> = { error: 'alert', warning: 'alert', success: 'check', info: 'info' };

type AlertProps = VariantProps<typeof alertVariants> & { children: ReactNode };

export function Alert({ tone = 'error', children }: AlertProps) {
  const role = tone === 'info' || tone === 'success' ? 'status' : 'alert';
  return (
    <div role={role} className={alertVariants({ tone })}>
      <Icon name={ICON[tone ?? 'error'] ?? 'alert'} className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

// Atajo del aviso de error que usan las pantallas.
export function ErrorBanner({ children }: { children: ReactNode }) {
  return <Alert tone="error">{children}</Alert>;
}
