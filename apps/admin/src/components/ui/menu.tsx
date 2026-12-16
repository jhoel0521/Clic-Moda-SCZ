import { Menu as MenuPrimitive } from '@base-ui/react/menu';
import type { ReactNode } from 'react';
import type { IconName } from '@/lib/icons';
import Icon from '../comunes/Icon';
import { ITEM_MENU, ITEM_MENU_DANGER, POPUP_MENU, useDialogContainer } from './popup';

interface MenuProps {
  // Nombre accesible del botón que abre el menú (si solo lleva ícono, dice qué hay dentro: «Más acciones»).
  label: string;
  children: ReactNode;
}

// Menú de acciones («⋯»): Enter o flecha abajo lo abren, flechas recorren, Escape cierra y devuelve el foco.
export function Menu({ label, children }: MenuProps) {
  const { container, ref } = useDialogContainer();
  return (
    <MenuPrimitive.Root>
      <MenuPrimitive.Trigger
        ref={ref}
        aria-label={label}
        title={label}
        className="text-text hover:bg-hover data-popup-open:bg-hover inline-flex size-12 items-center justify-center rounded-xl transition-colors"
      >
        <Icon name="more" />
      </MenuPrimitive.Trigger>
      <MenuPrimitive.Portal container={container ?? undefined}>
        <MenuPrimitive.Positioner align="end" sideOffset={6} positionMethod="fixed" className="z-50">
          <MenuPrimitive.Popup className={POPUP_MENU}>{children}</MenuPrimitive.Popup>
        </MenuPrimitive.Positioner>
      </MenuPrimitive.Portal>
    </MenuPrimitive.Root>
  );
}

interface MenuItemProps extends Omit<MenuPrimitive.Item.Props, 'className'> {
  icon?: IconName;
  tone?: 'default' | 'danger';
}

export function MenuItem({ icon, tone = 'default', children, ...props }: MenuItemProps) {
  return (
    <MenuPrimitive.Item {...props} className={tone === 'danger' ? ITEM_MENU_DANGER : ITEM_MENU}>
      {icon && <Icon name={icon} className="size-5 shrink-0" />}
      {children}
    </MenuPrimitive.Item>
  );
}
