import type { ReactNode } from 'react';
import { Card } from '../ui/card';

interface SectionProps {
  id: string;
  title: string;
  description: string;
  children: ReactNode;
}

// Bloque de la página de muestra: título, para qué sirve la pieza y sus ejemplos.
export function Section({ id, title, description, children }: SectionProps) {
  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-4">
      <div>
        <h2 id={`${id}-title`} className="text-xl font-bold">
          {title}
        </h2>
        <p className="text-muted">{description}</p>
      </div>
      <Card className="flex flex-col gap-6 p-4 md:p-6">{children}</Card>
    </section>
  );
}

// Subtítulo de un grupo de ejemplos dentro de una sección.
export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-muted text-sm font-semibold tracking-wide uppercase">{title}</h3>
      {children}
    </div>
  );
}
