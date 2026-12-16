import type { ReactNode } from 'react';
import type { IconName } from '@/lib/icons';
import Icon from '../comunes/Icon';
import { Card } from './card';

interface EmptyProps {
  title: string;
  icon?: IconName;
  children?: ReactNode; // explicación y la acción para empezar
}

// Estado vacío: dice qué va aquí y qué hacer (primer uso) o cómo salir (sin resultados).
export function EmptyState({ title, icon = 'inbox', children }: EmptyProps) {
  return (
    <Card className="flex flex-col items-center gap-3 px-6 py-10 text-center">
      <span className="bg-tint text-action flex size-14 items-center justify-center rounded-full">
        <Icon name={icon} className="size-7" />
      </span>
      <p className="text-lg font-semibold">{title}</p>
      {children}
    </Card>
  );
}
