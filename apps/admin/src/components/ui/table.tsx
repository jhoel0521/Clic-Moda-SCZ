import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

// Tabla de datos: encabezados reales (`th`), texto a la izquierda y cifras a la derecha con dígitos de ancho fijo.
// En el teléfono se desplaza dentro de su caja, no la página. Para pocas columnas en pantallas angostas, usa tarjetas.
export function Table({ className, ...props }: ComponentProps<'table'>) {
  return (
    <div className="border-line bg-surface shadow-card overflow-x-auto rounded-2xl border">
      <table {...props} className={cn('w-full border-collapse text-left text-base', className)} />
    </div>
  );
}

export function Th({ className, numeric, ...props }: ComponentProps<'th'> & { numeric?: boolean }) {
  const align = numeric ? 'text-right' : 'text-left';
  return <th {...props} className={cn('bg-bg-soft text-muted px-4 py-3 text-sm font-semibold', align, className)} />;
}

export function Td({ className, numeric, ...props }: ComponentProps<'td'> & { numeric?: boolean }) {
  const align = numeric ? 'text-right tabular-nums' : 'text-left';
  return <td {...props} className={cn('border-line min-h-12 border-t px-4 py-3', align, className)} />;
}
