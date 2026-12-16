import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

// Esqueleto de carga con la forma del contenido; se oculta a los lectores (el contenedor lleva `aria-busy`).
export function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      aria-hidden="true"
      {...props}
      className={cn('bg-hover animate-pulse rounded-xl motion-reduce:animate-none', className)}
    />
  );
}
