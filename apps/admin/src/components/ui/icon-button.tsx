import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import type { IconName } from '@/lib/icons';
import Icon from '../comunes/Icon';

type IconButtonProps = Omit<ComponentProps<'button'>, 'children'> & {
  icon: IconName;
  label: string; // nombre accesible y ayuda al pasar el cursor
  tone?: 'default' | 'danger';
};

// Botón de solo ícono de 48 px: el nombre accesible va en `label`.
export function IconButton({ icon, label, tone = 'default', className, ...props }: IconButtonProps) {
  const color = tone === 'danger' ? 'text-danger hover:bg-danger-soft' : 'text-text hover:bg-hover';
  const style = cn(
    'inline-flex size-12 items-center justify-center rounded-xl transition-colors disabled:opacity-40',
    color
  );
  return (
    <button type="button" aria-label={label} title={label} {...props} className={cn(style, className)}>
      <Icon name={icon} />
    </button>
  );
}
