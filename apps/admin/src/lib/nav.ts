import type { IconName } from './icons';
import { can, type Permission, type Session } from './session';

// Menú inferior del teléfono: cuántos enlaces caben y cuáles pasan a «Más».
export const MOBILE_NAV_MAX = 5;

interface Prioritized {
  priority?: number; // menor = más a la vista; sin valor, al final y en su orden
}

export interface NavSplit<T> {
  visible: T[];
  more: T[];
}

// Hasta `max` enlaces van todos, en su orden. Con más, se ordenan por prioridad (estable): los `max - 1`
// primeros quedan a la vista y el resto va dentro de «Más». No depende de cuántos enlaces haya.
export function splitNav<T extends Prioritized>(links: T[], max: number = MOBILE_NAV_MAX): NavSplit<T> {
  if (links.length <= max) return { visible: links, more: [] };
  const rank = (link: T): number => link.priority ?? Number.POSITIVE_INFINITY;
  const sorted = links
    .map((link, index) => ({ link, index }))
    .sort((a, b) => rank(a.link) - rank(b.link) || a.index - b.index)
    .map(({ link }) => link);
  return { visible: sorted.slice(0, max - 1), more: sorted.slice(max - 1) };
}

export interface NavLink {
  href: string;
  label: string;
  icon: IconName;
  managerOnly?: boolean;
  permission?: Permission;
  priority?: number; // orden en el menú del teléfono cuando hay «Más»
}

// Todos los enlaces del panel. Atención y el Gerente ven «Casos», «Pedidos», «Inventario» y «Clientas» en el teléfono.
export const NAV_LINKS: NavLink[] = [
  { href: '/', label: 'Inicio', icon: 'home' },
  { href: '/casos', label: 'Casos', icon: 'inbox', permission: 'chats:work', priority: 1 },
  { href: '/pedidos', label: 'Pedidos', icon: 'receipt', priority: 2 },
  { href: '/productos', label: 'Inventario', icon: 'warehouse', priority: 3 },
  { href: '/clientas', label: 'Clientas', icon: 'users', permission: 'chats:work', priority: 4 },
  { href: '/categorias', label: 'Categorías', icon: 'tag', priority: 5 },
  { href: '/cuentas', label: 'Cuentas', icon: 'key', permission: 'accounts:manage', priority: 6 },
  { href: '/agente', label: 'Agente', icon: 'bot', permission: 'texts:edit' },
  { href: '/simulador', label: 'Simulador', icon: 'chat', permission: 'chats:simulate' },
  { href: '/imagenes', label: 'Imágenes', icon: 'image', managerOnly: true },
  { href: '/configuracion', label: 'Configuración', icon: 'settings', managerOnly: true },
];

// Imágenes y configuración las administra solo el Gerente; lo que trae `permission` exige ese permiso.
export const linksFor = (session: Session | null): NavLink[] =>
  NAV_LINKS.filter(
    (link) =>
      (!link.managerOnly || can(session, 'catalog:write')) && (!link.permission || can(session, link.permission))
  );
