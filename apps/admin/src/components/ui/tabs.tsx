import { Tabs as TabsPrimitive } from '@base-ui/react/tabs';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

// Pestañas para cambiar de vista dentro de una misma pantalla (no para navegar entre pantallas).
// Teclado: flechas entre pestañas, Inicio y Fin; la pestaña elegida se marca con color, subrayado y texto en negrita.
export function Tabs({ className, ...props }: TabsPrimitive.Root.Props) {
  return <TabsPrimitive.Root {...props} className={cn('flex flex-col gap-4', className)} />;
}

export function TabsList({ className, ...props }: TabsPrimitive.List.Props) {
  return (
    <TabsPrimitive.List
      {...props}
      className={cn('border-line relative flex gap-1 overflow-x-auto border-b', className)}
    >
      {props.children}
      <TabsPrimitive.Indicator className="bg-brand absolute bottom-0 left-(--active-tab-left) h-0.5 w-(--active-tab-width) rounded-full transition-[left,width] duration-200" />
    </TabsPrimitive.List>
  );
}

export function TabsTab({ className, ...props }: TabsPrimitive.Tab.Props) {
  return (
    <TabsPrimitive.Tab
      {...props}
      className={cn(
        'text-muted hover:text-text data-active:text-action inline-flex min-h-12 shrink-0 cursor-pointer items-center px-4 text-base font-medium whitespace-nowrap transition-colors data-active:font-bold',
        className
      )}
    />
  );
}

export function TabsPanel({ className, ...props }: ComponentProps<typeof TabsPrimitive.Panel>) {
  return <TabsPrimitive.Panel {...props} className={cn('outline-offset-4', className)} />;
}
