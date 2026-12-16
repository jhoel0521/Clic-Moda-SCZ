import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export function Card({ className, ...props }: ComponentProps<'div'>) {
  return <div {...props} className={cn('border-line bg-surface shadow-card rounded-2xl border', className)} />;
}
